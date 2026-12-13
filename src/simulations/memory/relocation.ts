/**
 * Address binding, relocation, protection and swapping (Silberschatz §9.1–9.2, 9.5), on one tiny program.
 *
 * The program adds 1 to a variable `counter`. Its code (x86, 32-bit) and data are 4 KiB:
 *
 *   0x000  A1 xx xx xx xx   mov eax, [counter]     address field at 0x001
 *   0x005  83 C0 01         add eax, 1
 *   0x008  A3 xx xx xx xx   mov [counter], eax     address field at 0x009
 *   0x040  counter (4 bytes)
 *
 * The two address fields are what binding is about. When are they turned into real addresses?
 *
 *   compile  The compiler is told the program will sit at 0x4000 and writes 0x4040 into both fields
 *            (absolute code, like an MS-DOS .COM file or firmware linked to a fixed address).
 *   load     The fields hold 0x0040 and a relocation table lists where they are. The loader adds the
 *            load address to each field (like Windows applying its .reloc table; Linux PIE code is
 *            not patched this way, it addresses data relative to the instruction pointer).
 *   exec     The fields keep 0x0040, a logical address. The CPU's relocation (base) register adds the
 *            base on every access, after the limit check (Silberschatz Fig. 9.5–9.6). Modern Linux and
 *            Windows bind at execution time too, through paging (see the Module 9 labs).
 *
 * The same story runs in each mode: build, load, run twice, be swapped out to the SSD while another
 * job uses the space, come back, run, then a bug writes 0x1400 bytes past the start of the program.
 * Only execution-time binding can come back at a different address, and only the limit register turns
 * the bug into a trap instead of a silent write into another program.
 *
 * Physical memory is 64 KiB, as on the early machines these schemes come from. Times are typical for
 * a modern PC (ns), except build times, which are typical for a compiler run.
 */
import type { Block } from "./allocation";

export type BindTime = "compile" | "load" | "exec";
export const BIND_TIMES: BindTime[] = ["compile", "load", "exec"];

export const MEM_SIZE = 0x10000;
export const IMAGE_SIZE = 0x1000;
export const COUNTER = 0x40;
/** Where compile-time binding assumes the program will be loaded. */
export const ORIGIN = 0x4000;
/** The bug: a write this many bytes past the start of the program (an array overrun). */
export const STRAY = 0x1400;
/** Offsets of the two address fields in the code: the relocation table of the load-time object. */
export const RELOCS = [0x001, 0x009] as const;

export interface Instr {
  at: number;
  bytes: string;
  text: string;
  /** Offset of its address field, or null. */
  field: number | null;
  access: "read" | "write" | null;
}
export const PROGRAM: Instr[] = [
  {
    at: 0x000,
    bytes: "A1",
    text: "mov eax, [counter]",
    field: 0x001,
    access: "read",
  },
  {
    at: 0x005,
    bytes: "83 C0 01",
    text: "add eax, 1",
    field: null,
    access: null,
  },
  {
    at: 0x008,
    bytes: "A3",
    text: "mov [counter], eax",
    field: 0x009,
    access: "write",
  },
];

export const RB_NS = {
  /** gcc -c on a small file. */
  compile: 40_000_000,
  /** ld on a small program. */
  link: 10_000_000,
  /** Read 4 KiB from the NVMe SSD. */
  ssdRead: 80_000,
  /** Write 4 KiB to the NVMe SSD. */
  ssdWrite: 20_000,
  /** Patch one address field (read, add, write back). */
  patch: 10,
  /** Context switch that loads base and limit (privileged instructions). */
  setRegs: 2_000,
  /** One memory access. The limit check and the add run in parallel with it. */
  access: 62.5,
  /** One add in the ALU. */
  alu: 0.3,
  /** Trap into the OS (addressing error). */
  trap: 400,
  /** The OS ends the faulting program. */
  kill: 20_000,
  /** The job that took the space runs until it ends. */
  otherRuns: 5_000_000,
} as const;

export type RbKind =
  | "compile"
  | "link"
  | "load"
  | "patch"
  | "setRegs"
  | "exec"
  | "swapOut"
  | "otherLoad"
  | "swapWait"
  | "otherExit"
  | "swapIn"
  | "trap"
  | "kill"
  | "corrupt"
  | "done";

export type AppState = "source" | "built" | "ram" | "swapped" | "killed";

export interface RbState {
  blocks: Block[];
  /** Where the program is in RAM, or null. */
  appAt: number | null;
  /** The two address fields as stored now (in RAM if loaded, else in the file or swap). */
  fields: number[];
  /** Is there a relocation table in the program file? */
  relocTable: boolean;
  regs: { base: number; limit: number } | null;
  counter: number;
  eax: number;
  appState: AppState;
  /** The program file and its swap copy on the SSD. */
  disk: { file: boolean; swap: boolean };
  /** Another program's memory was overwritten by the bug. */
  corrupted: string | null;
}

export interface RbStep {
  kind: RbKind;
  op: number;
  instr: Instr | null;
  /** The address the program used (the field value, or the stray address). */
  logical: number | null;
  /** Where the access really went. */
  physical: number | null;
  /** A patched field: offset, old and new value. */
  patch: { offset: number; from: number; to: number } | null;
  /** The address the program was loaded or swapped in at. */
  at: number | null;
  ns: number;
  t: number;
  state: RbState;
}

export type RbOp = "build" | "load" | "run" | "swapOut" | "swapIn" | "stray";
export const RB_OPS: RbOp[] = [
  "build",
  "load",
  "run",
  "run",
  "swapOut",
  "swapIn",
  "run",
  "stray",
];

/** Memory before the program arrives: the OS, J2 and J4 are running; two holes. */
export function initialMemory(): Block[] {
  return [
    { start: 0x0000, size: 0x4000, owner: "OS" },
    { start: 0x4000, size: 0x1000, owner: null },
    { start: 0x5000, size: 0x3000, owner: "J2" },
    { start: 0x8000, size: 0x3000, owner: null },
    { start: 0xb000, size: 0x5000, owner: "J4" },
  ];
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Put `owner` at `at` (inside a hole), splitting the hole. */
function place(
  blocks: Block[],
  owner: string,
  at: number,
  size: number,
): Block[] {
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.owner === null && b.start <= at && at + size <= b.start + b.size) {
      if (at > b.start)
        out.push({ start: b.start, size: at - b.start, owner: null });
      out.push({ start: at, size, owner });
      if (at + size < b.start + b.size)
        out.push({
          start: at + size,
          size: b.start + b.size - at - size,
          owner: null,
        });
    } else out.push({ ...b });
  }
  if (!out.some((b) => b.owner === owner))
    throw new Error(`no hole for ${owner} at ${at.toString(16)}`);
  return out;
}
/** Free `owner`'s block and merge holes. */
function free(blocks: Block[], owner: string): Block[] {
  const out: Block[] = [];
  for (const b of blocks.map((x) =>
    x.owner === owner ? { ...x, owner: null } : { ...x },
  )) {
    const last = out[out.length - 1];
    if (last && last.owner === null && b.owner === null) last.size += b.size;
    else out.push(b);
  }
  return out;
}
/** First hole that fits, lowest address first. */
function firstFit(blocks: Block[], size: number): number | null {
  return blocks.find((b) => b.owner === null && b.size >= size)?.start ?? null;
}
/** Who owns physical address `a`. */
export function ownerAt(blocks: Block[], a: number): string | null {
  return (
    blocks.find((b) => a >= b.start && a < b.start + b.size)?.owner ?? null
  );
}

export function runBinding(mode: BindTime): RbStep[] {
  const steps: RbStep[] = [];
  let t = 0;
  const s: RbState = {
    blocks: initialMemory(),
    appAt: null,
    fields: [COUNTER, COUNTER],
    relocTable: false,
    regs: null,
    counter: 0,
    eax: 0,
    appState: "source",
    disk: { file: false, swap: false },
    corrupted: null,
  };
  let op = 0;
  const push = (
    kind: RbKind,
    ns: number,
    x: Partial<
      Pick<RbStep, "instr" | "logical" | "physical" | "patch" | "at">
    > = {},
  ) => {
    t += ns;
    steps.push({
      kind,
      op,
      instr: x.instr ?? null,
      logical: x.logical ?? null,
      physical: x.physical ?? null,
      patch: x.patch ?? null,
      at: x.at ?? null,
      ns,
      t,
      state: copy(s),
    });
  };
  const loadAt = (at: number, kind: "load" | "swapIn") => {
    s.blocks = place(s.blocks, "app", at, IMAGE_SIZE);
    s.appAt = at;
    s.appState = "ram";
    if (kind === "swapIn") s.disk.swap = false;
    push(kind, RB_NS.ssdRead, { at });
    if (mode === "exec") {
      s.regs = { base: at, limit: IMAGE_SIZE };
      push("setRegs", RB_NS.setRegs, { at });
    }
  };

  RB_OPS.forEach((o, i) => {
    op = i;
    if (s.appState === "killed") return;
    switch (o) {
      case "build":
        // compile: absolute addresses only when binding at compile time.
        s.fields =
          mode === "compile"
            ? [ORIGIN + COUNTER, ORIGIN + COUNTER]
            : [COUNTER, COUNTER];
        s.relocTable = mode === "load";
        push("compile", RB_NS.compile);
        s.appState = "built";
        s.disk.file = true;
        push("link", RB_NS.link);
        break;
      case "load": {
        // The first hole that fits is at 0x4000 — the address the compile-time code expects.
        const at = firstFit(s.blocks, IMAGE_SIZE)!;
        loadAt(at, "load");
        if (mode === "load")
          RELOCS.forEach((offset, k) => {
            const from = s.fields[k];
            s.fields[k] = from + at;
            push("patch", RB_NS.patch, {
              patch: { offset, from, to: s.fields[k] },
              at,
            });
          });
        break;
      }
      case "run":
        for (const ins of PROGRAM) {
          if (ins.access === null) {
            s.eax += 1;
            push("exec", RB_NS.alu, { instr: ins });
            continue;
          }
          const logical = s.fields[RELOCS.indexOf(ins.field as 0x001 | 0x009)];
          // Compile- and load-time binding: the address in the instruction IS the physical address.
          const physical = mode === "exec" ? s.regs!.base + logical : logical;
          if (ins.access === "read") s.eax = s.counter;
          else s.counter = s.eax;
          push("exec", RB_NS.access, { instr: ins, logical, physical });
        }
        break;
      case "swapOut": {
        // The medium-term scheduler writes the whole image to the swap area and frees its memory.
        const was = s.appAt!;
        s.disk.swap = true;
        s.blocks = free(s.blocks, "app");
        s.appAt = null;
        s.appState = "swapped";
        s.regs = null;
        push("swapOut", RB_NS.ssdWrite, { at: was });
        // Another job arrives and gets the first hole that fits: the program's old place.
        const j3 = firstFit(s.blocks, IMAGE_SIZE)!;
        s.blocks = place(s.blocks, "J3", j3, IMAGE_SIZE);
        push("otherLoad", RB_NS.ssdRead, { at: j3 });
        break;
      }
      case "swapIn": {
        if (mode === "exec") {
          // Any hole will do: the base register will point at it.
          loadAt(firstFit(s.blocks, IMAGE_SIZE)!, "swapIn");
        } else {
          // The addresses inside the program are fixed to ORIGIN: it can only come back there.
          push("swapWait", 0, { at: ORIGIN });
          s.blocks = free(s.blocks, "J3");
          push("otherExit", RB_NS.otherRuns, { at: ORIGIN });
          loadAt(ORIGIN, "swapIn");
        }
        break;
      }
      case "stray": {
        const logical = mode === "exec" ? STRAY : s.appAt! + STRAY;
        const ins: Instr = {
          at: 0x020,
          bytes: "89 03",
          text: "mov [ebx], eax",
          field: null,
          access: "write",
        };
        if (mode === "exec") {
          // The limit check fails before the access is made.
          push("trap", RB_NS.trap, { instr: ins, logical, physical: null });
          s.blocks = free(s.blocks, "app");
          s.appAt = null;
          s.regs = null;
          s.appState = "killed";
          push("kill", RB_NS.kill, { instr: ins, logical });
        } else {
          // No limit register: the write simply lands in whoever owns that address.
          s.corrupted = ownerAt(s.blocks, logical);
          push("corrupt", RB_NS.access, {
            instr: ins,
            logical,
            physical: logical,
          });
        }
        break;
      }
    }
  });
  op = RB_OPS.length;
  push("done", 0);
  return steps;
}
