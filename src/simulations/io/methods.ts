/**
 * Three ways to move data from a device into RAM (Silberschatz §12.2): programmed I/O with polling,
 * interrupt-driven I/O, and DMA — on one real device that supports all three, an ATA (IDE) disk on the
 * primary channel (ports 0x1F0–0x1F7 and 0x3F6, IRQ 14), as on older PCs and in QEMU's default PC.
 *
 * A program reads `sectors` sectors (512 bytes each) starting at LBA 2048 into a buffer at physical
 * address 0x0010_0000. The register writes are the real ATA sequence (OSDev "ATA PIO Mode" and
 * "ATA/ATAPI using DMA"; ATA/ATAPI-6 for the commands and status bits):
 *   PIO   — 0x3F6 ← nIEN, 0x1F6 ← 0xE0 (LBA mode), 0x1F2 ← count, 0x1F3/4/5 ← LBA, 0x1F7 ← 0x20 READ SECTORS.
 *           For each sector the host waits for BSY = 0 and DRQ = 1, then reads 256 words from 0x1F0.
 *           Polling: interrupts are off (nIEN = 1) and the CPU keeps reading the status register.
 *           Interrupts: the drive raises INTRQ (IRQ 14) when a sector is ready; the handler reads the
 *           status register (which clears INTRQ) and copies the 256 words.
 *   DMA   — the driver writes a PRD table in RAM (buffer address, byte count, end bit), gives its address to
 *           the bus-master registers, clears their status, sets the direction, sends 0xC8 READ DMA and sets
 *           Start. The bus-master engine moves every sector into RAM on its own and the drive interrupts once.
 *
 * Timing (teaching model, in ns; the same assumptions for every method, so the comparison is fair):
 *   one ATA register access = 120 (PIO mode 4 cycle time); copying one sector by PIO = 256 × 120;
 *   one interrupt (save state, run the handler's register reads, EOI, return) = 2,000;
 *   one sector by Ultra DMA mode 5 (100 MB/s) = 5,120; the drive needs `driveUs` to bring each sector
 *   into its buffer, and starts the next sector only after the host has taken the previous one.
 *   Waking the program at the end costs the same in every method, so it is not timed.
 *   DMA's few stolen memory-bus cycles are not charged to the CPU.
 * One step = one thing a learner should see; every step records the full state.
 */

export type IoMode = "polling" | "interrupt" | "dma";
export const IO_MODES: IoMode[] = ["polling", "interrupt", "dma"];

export const IO_NS = { reg: 120, irq: 2000, dmaSector: 5120 } as const;
export const SECTOR_BYTES = 512;
export const WORDS = 256;
export const PIO_SECTOR_NS = WORDS * IO_NS.reg;
export const LBA = 2048;
export const BUF_ADDR = 0x0010_0000;
export const PRDT_ADDR = 0x0020_0000;
export const DRIVE_US = [6, 60, 600] as const;
export const IO_LIMITS = { sectors: 8 } as const;

const hex = (n: number, w = 2) => `0x${n.toString(16).toUpperCase().padStart(w, "0")}`;
export const hex8 = (n: number) => `0x${n.toString(16).toUpperCase().padStart(8, "0")}`;

/** Status register bits (ATA/ATAPI-6 §7.15): BSY 0x80, DRDY 0x40, DRQ 0x08, ERR 0x01. */
export const STATUS = { busy: 0x80, ready: 0x40, dataReady: 0x48 } as const;

/** Register names, as the lab shows them. BM = the controller's bus-master registers (PCI BAR4). */
export type RegId = "data" | "count" | "lbaLo" | "lbaMid" | "lbaHi" | "drive" | "cmdStatus" | "control" | "bmCmd" | "bmStatus" | "bmPrdt";
export const REG_PORT: Record<RegId, string> = {
  data: "0x1F0",
  count: "0x1F2",
  lbaLo: "0x1F3",
  lbaMid: "0x1F4",
  lbaHi: "0x1F5",
  drive: "0x1F6",
  cmdStatus: "0x1F7",
  control: "0x3F6",
  bmCmd: "BM+0",
  bmStatus: "BM+2",
  bmPrdt: "BM+4",
};
export const TASK_REGS: RegId[] = ["data", "count", "lbaLo", "lbaMid", "lbaHi", "drive", "cmdStatus", "control"];
export const BM_REGS: RegId[] = ["bmCmd", "bmStatus", "bmPrdt"];

export interface RegAccess {
  reg: RegId;
  dir: "out" | "in";
  value: string;
  /** How many times in a row (a polling loop reads the status register many times). */
  times?: number;
}

export type Lane = "cpu" | "drive" | "bus";
export type SegKind = "cmd" | "spin" | "copy" | "irq" | "other" | "work" | "pio" | "dma";
export interface Seg {
  lane: Lane;
  from: number;
  to: number;
  kind: SegKind;
}

export interface IoState {
  /** Time since the read() call, ns. */
  t: number;
  /** CPU time spent on this read, and CPU time left for another program. */
  cpuIo: number;
  cpuOther: number;
  sectorsDone: number;
  /** Which sectors of the buffer hold data. */
  buffer: boolean[];
  /** The sector waiting in the drive's own buffer, if any. */
  driveBuf: number | null;
  statusReads: number;
  regAccesses: number;
  irqs: number;
  /** The status register's value and the interrupt line. */
  status: number;
  intrq: boolean;
  /** Current values of the registers (what the last write put there, or what a read returned). */
  regs: Partial<Record<RegId, string>>;
  bm: { start: boolean; irq: boolean };
  /** Timeline segments up to now. */
  segs: Seg[];
}

export type IoKind = "request" | "command" | "spin" | "ready" | "work" | "irq" | "copy" | "dmaMove" | "complete" | "result";

export interface IoStep {
  kind: IoKind;
  sector: number | null;
  /** Duration of this step, ns. */
  ns: number;
  /** The register accesses this step makes, in order. */
  access: RegAccess[];
  /** Does the CPU work on the read in this step, or is it free for another program? */
  cpu: "io" | "other" | "none";
  data: Record<string, string | number>;
  state: IoState;
}

export interface IoInput {
  mode: IoMode;
  sectors: number;
  driveUs: number;
}

export function validateIo(input: IoInput): string[] {
  const issues: string[] = [];
  if (!IO_MODES.includes(input.mode)) issues.push("mode");
  if (!Number.isInteger(input.sectors) || input.sectors < 1 || input.sectors > IO_LIMITS.sectors) issues.push("sectors");
  // The drive time must be a whole number of register reads, so the polling loop count is exact.
  const ns = input.driveUs * 1000;
  if (!Number.isFinite(ns) || ns <= 0 || Math.round(ns) % IO_NS.reg !== 0) issues.push("driveUs");
  return issues;
}

export function runIo(input: IoInput): IoStep[] {
  const issues = validateIo(input);
  if (issues.length) throw new Error(`invalid I/O input: ${issues.join(", ")}`);
  const { mode, sectors } = input;
  const driveNs = Math.round(input.driveUs * 1000);
  const st: IoState = {
    t: 0,
    cpuIo: 0,
    cpuOther: 0,
    sectorsDone: 0,
    buffer: Array.from({ length: sectors }, () => false),
    driveBuf: null,
    statusReads: 0,
    regAccesses: 0,
    irqs: 0,
    status: STATUS.ready,
    intrq: false,
    regs: {},
    bm: { start: false, irq: false },
    segs: [],
  };
  const steps: IoStep[] = [];
  const snap = (): IoState => ({ ...st, buffer: [...st.buffer], regs: { ...st.regs }, bm: { ...st.bm }, segs: st.segs.map((s) => ({ ...s })) });
  /** Advance time by `ns`: the CPU either works on the read or runs another program; other lanes as given. */
  const spend = (ns: number, cpu: "io" | "other" | "none", cpuKind: SegKind | null, lanes: Array<[Lane, SegKind]> = []) => {
    if (ns > 0) {
      if (cpu === "io") st.cpuIo += ns;
      if (cpu === "other") st.cpuOther += ns;
      if (cpuKind) st.segs.push({ lane: "cpu", from: st.t, to: st.t + ns, kind: cpuKind });
      for (const [lane, kind] of lanes) st.segs.push({ lane, from: st.t, to: st.t + ns, kind });
      st.t += ns;
    }
  };
  const apply = (access: RegAccess[]) => {
    for (const a of access) {
      st.regs[a.reg] = a.value;
      const n = a.times ?? 1;
      st.regAccesses += n;
      if (a.reg === "cmdStatus" && a.dir === "in") st.statusReads += n;
    }
  };
  const push = (kind: IoKind, sector: number | null, ns: number, access: RegAccess[], cpu: IoStep["cpu"], data: Record<string, string | number> = {}) =>
    steps.push({ kind, sector, ns, access, cpu, data, state: snap() });

  // 1. The program asks; the request goes down the kernel's layers to the ATA driver (no device time yet).
  push("request", null, 0, [], "none", { sectors, bytes: sectors * SECTOR_BYTES, lba: LBA, buf: hex8(BUF_ADDR) });

  // 2. The driver programs the controller.
  const lbaBytes = [LBA & 0xff, (LBA >> 8) & 0xff, (LBA >> 16) & 0xff];
  const taskFile = (cmd: number): RegAccess[] => [
    { reg: "drive", dir: "out", value: hex(0xe0 | ((LBA >> 24) & 0x0f)) },
    { reg: "count", dir: "out", value: hex(sectors) },
    { reg: "lbaLo", dir: "out", value: hex(lbaBytes[0]) },
    { reg: "lbaMid", dir: "out", value: hex(lbaBytes[1]) },
    { reg: "lbaHi", dir: "out", value: hex(lbaBytes[2]) },
    { reg: "cmdStatus", dir: "out", value: hex(cmd) },
  ];
  let cmd: RegAccess[];
  if (mode === "dma") {
    cmd = [
      { reg: "bmPrdt", dir: "out", value: hex8(PRDT_ADDR) },
      { reg: "bmStatus", dir: "out", value: hex(0x06) },
      { reg: "bmCmd", dir: "out", value: hex(0x08) },
      { reg: "control", dir: "out", value: hex(0x00) },
      ...taskFile(0xc8),
      { reg: "bmCmd", dir: "out", value: hex(0x09) },
    ];
  } else {
    cmd = [{ reg: "control", dir: "out", value: hex(mode === "polling" ? 0x02 : 0x00) }, ...taskFile(0x20)];
  }
  apply(cmd);
  if (mode === "dma") st.bm = { start: true, irq: false };
  st.status = STATUS.busy;
  st.regs.cmdStatus = hex(mode === "dma" ? 0xc8 : 0x20);
  spend(cmd.length * IO_NS.reg, "io", "cmd", [["bus", "pio"]]);
  push("command", null, cmd.length * IO_NS.reg, cmd, "io", {
    writes: cmd.length,
    command: mode === "dma" ? "0xC8" : "0x20",
    prdBase: hex8(BUF_ADDR),
    prdBytes: sectors * SECTOR_BYTES,
  });

  for (let s = 0; s < sectors; s++) {
    // The drive brings sector s into its own buffer.
    if (mode === "polling") {
      const reads = driveNs / IO_NS.reg;
      st.status = STATUS.busy;
      const a: RegAccess[] = [{ reg: "cmdStatus", dir: "in", value: hex(STATUS.busy), times: reads }];
      apply(a);
      spend(driveNs, "io", "spin", [["drive", "work"]]);
      st.driveBuf = s;
      push("spin", s, driveNs, a, "io", { reads });
      st.status = STATUS.dataReady;
      const r: RegAccess[] = [{ reg: "cmdStatus", dir: "in", value: hex(STATUS.dataReady) }];
      apply(r);
      spend(IO_NS.reg, "io", "spin", [["bus", "pio"]]);
      push("ready", s, IO_NS.reg, r, "io");
    } else {
      st.status = STATUS.busy;
      spend(driveNs, "other", "other", [["drive", "work"]]);
      st.driveBuf = s;
      if (mode === "interrupt") {
        st.status = STATUS.dataReady;
        st.intrq = true;
      }
      push("work", s, driveNs, [], "other", { us: input.driveUs });
    }

    if (mode === "interrupt") {
      // IRQ 14: the handler reads the status register, which clears INTRQ.
      const a: RegAccess[] = [{ reg: "cmdStatus", dir: "in", value: hex(STATUS.dataReady) }];
      apply(a);
      st.irqs += 1;
      st.intrq = false;
      spend(IO_NS.irq, "io", "irq", [["bus", "pio"]]);
      push("irq", s, IO_NS.irq, a, "io", { irq: 14 });
    }

    if (mode === "dma") {
      // The bus-master engine moves the sector into RAM by itself; the CPU keeps running the other program.
      const at = BUF_ADDR + s * SECTOR_BYTES;
      spend(IO_NS.dmaSector, "other", "other", [["bus", "dma"]]);
      st.buffer[s] = true;
      st.driveBuf = null;
      st.sectorsDone = s + 1;
      push("dmaMove", s, IO_NS.dmaSector, [], "other", { at: hex8(at), bytes: SECTOR_BYTES });
    } else {
      // The CPU copies 256 words from the data register into the buffer.
      const a: RegAccess[] = [{ reg: "data", dir: "in", value: "16-bit", times: WORDS }];
      apply(a);
      spend(PIO_SECTOR_NS, "io", "copy", [["bus", "pio"]]);
      st.buffer[s] = true;
      st.driveBuf = null;
      st.sectorsDone = s + 1;
      st.status = s + 1 < sectors ? STATUS.busy : STATUS.ready;
      push("copy", s, PIO_SECTOR_NS, a, "io", { at: hex8(BUF_ADDR + s * SECTOR_BYTES), words: WORDS });
    }
  }

  if (mode === "dma") {
    // One interrupt for the whole transfer: read the bus-master status, stop the engine, read the drive status.
    st.bm = { start: true, irq: true };
    st.intrq = true;
    st.status = STATUS.ready;
    const a: RegAccess[] = [
      { reg: "bmStatus", dir: "in", value: hex(0x04) },
      { reg: "bmCmd", dir: "out", value: hex(0x00) },
      { reg: "cmdStatus", dir: "in", value: hex(STATUS.ready) },
    ];
    apply(a);
    st.irqs += 1;
    st.intrq = false;
    st.bm = { start: false, irq: false };
    spend(IO_NS.irq, "io", "irq", [["bus", "pio"]]);
    push("irq", null, IO_NS.irq, a, "io", { irq: 14 });
  }

  st.status = STATUS.ready;
  push("complete", null, 0, [], "none");
  push("result", null, 0, [], "none", { t: st.t, cpuIo: st.cpuIo, cpuOther: st.cpuOther });
  return steps;
}

/** Totals for one method, without the steps (for the comparison table). */
export function ioTotals(input: IoInput) {
  const steps = runIo(input);
  const s = steps[steps.length - 1].state;
  return { t: s.t, cpuIo: s.cpuIo, cpuOther: s.cpuOther, irqs: s.irqs, statusReads: s.statusReads, regAccesses: s.regAccesses };
}
