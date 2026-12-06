/**
 * Virtual memory on x86-64, as Linux and Windows both use it (same hardware, different software).
 *
 * A 48-bit virtual address is split 9 | 9 | 9 | 9 | 12: four table indexes (PML4, PDPT, PD, PT)
 * and the byte offset in a 4 KiB page. On a TLB miss the MMU walks the four tables, starting at
 * the frame in CR3; every table is itself a 4 KiB frame of RAM. A missing entry raises a page fault
 * and the kernel's handler fixes it:
 *   - missing intermediate tables are allocated (zeroed frames);
 *   - anonymous memory (heap, stack) touched for the first time gets a zeroed frame — minor fault;
 *   - a file page already in the page cache is just mapped — minor fault;
 *   - a file page not in memory is read from the file on the SSD — major fault;
 *   - a page that was swapped out is read back from swap — major fault.
 * When no frame is free the kernel reclaims the least recently used process page: a clean file
 * page is dropped (it can be re-read from its file), an anonymous page is written to swap. The TLB
 * entry of an evicted page is invalidated.
 */

export type VmOs = "linux" | "windows";
export type AccessOp = "fetch" | "read" | "write";

export interface Vma {
  name: string;
  start: number;
  pages: number;
  kind: "file" | "anon";
  file?: string;
  perm: string;
  /** A shared library whose page is already in the page cache (used by other processes). */
  shared?: boolean;
}

export type FrameKind = "kernel" | "table" | "user" | "cache" | "free";

export interface Frame {
  kind: FrameKind;
  /** Table level for page-table frames: 4 = PML4 … 1 = PT. */
  level?: number;
  /** Virtual page number mapped here (user / cache frames). */
  vpn?: number;
  /** Region name (code, heap, …) for user frames. */
  region?: string;
  file?: string;
  lastUse: number;
}

export interface Pte {
  present: boolean;
  frame?: number;
  swapSlot?: number;
}

export type VmKind =
  | "access"
  | "tlbHit"
  | "tlbMiss"
  | "walk"
  | "pwcHit"
  | "fault"
  | "allocTable"
  | "reclaim"
  | "zeroFill"
  | "readFile"
  | "mapCache"
  | "swapIn"
  | "pteSet"
  | "tlbFill"
  | "physical";

export interface VmStep {
  kind: VmKind;
  /** Index of the access in the list. */
  n: number;
  va: number;
  op: AccessOp;
  /** Indexes [PML4, PDPT, PD, PT] and offset. */
  idx: [number, number, number, number];
  offset: number;
  /** Walk level (4…1) or table level allocated. */
  level?: number;
  /** Frame involved in this step (table read, frame filled, victim). */
  frame?: number;
  /** Physical address (physical step). */
  pa?: number;
  /** Fault type, reclaim action, region. */
  data: Record<string, string | number>;
  frames: Frame[];
  tlb: Array<{ vpn: number; frame: number }>;
  /** Per page of every region: where it is now. */
  pages: Array<{
    region: string;
    vpn: number;
    state: "none" | "ram" | "swap";
    frame?: number;
  }>;
  swap: number[];
  stats: {
    accesses: number;
    tlbHits: number;
    minor: number;
    major: number;
    swapOuts: number;
    l1: number;
    l2: number;
    l3: number;
    ram: number;
    cycles: number;
  };
  cr3: number;
  /** Frames holding the PML4, PDPT, PD and PT for this address (null = not created yet). */
  path: Array<number | null>;
  /** The cache lookup made in this step (page-table read or the data access). */
  cache?: CacheAccess;
  /** Cache contents after this step, line numbers, most recently used first. */
  caches: CacheState;
  regs: Regs;
}

/** Where a memory read was satisfied. */
export type CacheLevel = "L1" | "L2" | "L3" | "RAM";
export interface CacheAccess {
  pa: number;
  /** 64-byte line number (pa >> 6). */
  line: number;
  /** Instruction fetches use L1i, everything else L1d. */
  kind: "i" | "d";
  level: CacheLevel;
  purpose: "pte" | "data" | "fetch";
  /** Approximate load-to-use latency in CPU cycles. */
  cycles: number;
}
export interface CacheState {
  l1i: number[];
  l1d: number[];
  l2: number[];
  l3: number[];
}
export interface Regs {
  /** Address of the instruction being executed. */
  rip: number;
  /** The instruction, in x86-64 assembly. */
  insn: string;
  /** Base register the address is formed from, and its value. */
  base: { name: "RIP" | "RSP" | "RBX"; value: number };
  /** Physical address of the PML4 (CR3 holds it). */
  cr3: number;
  /** Last page-fault address (set by the CPU on #PF), or null. */
  cr2: number | null;
}

/** Tiny caches so that hits, misses and evictions are visible (real: L1 32–48 KiB, L2 1–2 MiB, L3 tens of MiB). */
export const CACHE_LINES = { l1i: 4, l1d: 4, l2: 8, l3: 16 } as const;
export const CACHE_CYCLES: Record<CacheLevel, number> = {
  L1: 4,
  L2: 14,
  L3: 50,
  RAM: 250,
};

export interface VmSetup {
  os: VmOs;
  vmas: Vma[];
  frames: number;
  tlbSize: number;
  accesses: Array<{ va: number; op: AccessOp }>;
}

const PAGE = 4096;
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
export const splitVa = (
  va: number,
): { idx: [number, number, number, number]; offset: number } => ({
  idx: [
    Math.floor(va / 2 ** 39) % 512,
    Math.floor(va / 2 ** 30) % 512,
    Math.floor(va / 2 ** 21) % 512,
    Math.floor(va / 2 ** 12) % 512,
  ],
  offset: va % PAGE,
});

export function runVm(setup: VmSetup): VmStep[] {
  // Frames 0–2: kernel; frame 3: the process's PML4 (CR3); frame 4: a shared library page that is
  // already in the page cache (another process used it). Everything else starts free.
  const frames: Frame[] = Array.from({ length: setup.frames }, (): Frame => ({
    kind: "free",
    lastUse: -1,
  }));
  for (const f of [0, 1, 2]) frames[f] = { kind: "kernel", lastUse: -1 };
  const cr3 = 3;
  frames[cr3] = { kind: "table", level: 4, lastUse: -1 };
  const shared = setup.vmas.find((v) => v.shared);
  const cached = new Map<number, number>(); // vpn → page-cache frame
  if (shared) {
    frames[4] = {
      kind: "cache",
      vpn: shared.start / PAGE,
      file: shared.file,
      region: shared.name,
      lastUse: -1,
    };
    cached.set(shared.start / PAGE, 4);
  }
  const tables: Record<number, Record<number, Pte>> = { [cr3]: {} };
  const swap: number[] = []; // vpn per swap slot
  const tlb: Array<{ vpn: number; frame: number }> = [];
  const touched = new Set<number>(); // anonymous pages that have contents (in RAM or swap)
  const stats = {
    accesses: 0,
    tlbHits: 0,
    minor: 0,
    major: 0,
    swapOuts: 0,
    l1: 0,
    l2: 0,
    l3: 0,
    ram: 0,
    cycles: 0,
  };
  // Physically tagged caches, LRU, filled on the way back (a line found in L3 is copied into L2 and L1).
  const caches: CacheState = { l1i: [], l1d: [], l2: [], l3: [] };
  const touch = (list: number[], line: number, max: number) => {
    const i = list.indexOf(line);
    if (i >= 0) list.splice(i, 1);
    list.unshift(line);
    if (list.length > max) list.pop();
  };
  const lookup = (
    pa: number,
    kind: "i" | "d",
    purpose: CacheAccess["purpose"],
  ): CacheAccess => {
    const line = Math.floor(pa / 64);
    const l1 = kind === "i" ? caches.l1i : caches.l1d;
    const level: CacheLevel = l1.includes(line)
      ? "L1"
      : caches.l2.includes(line)
        ? "L2"
        : caches.l3.includes(line)
          ? "L3"
          : "RAM";
    touch(caches.l3, line, CACHE_LINES.l3);
    touch(caches.l2, line, CACHE_LINES.l2);
    touch(l1, line, kind === "i" ? CACHE_LINES.l1i : CACHE_LINES.l1d);
    stats[
      level === "RAM" ? "ram" : (level.toLowerCase() as "l1" | "l2" | "l3")
    ]++;
    stats.cycles += CACHE_CYCLES[level];
    return { pa, line, kind, level, purpose, cycles: CACHE_CYCLES[level] };
  };
  /** A frame gets new contents (DMA from disk, zeroing, reuse): its old lines are invalidated in every cache. */
  const invalidate = (frame: number) => {
    for (const k of ["l1i", "l1d", "l2", "l3"] as const)
      caches[k] = caches[k].filter(
        (l) => Math.floor((l * 64) / PAGE) !== frame,
      );
  };
  let rip = setup.accesses.find((a) => a.op === "fetch")?.va ?? 0;
  let cr2: number | null = null;
  // Paging-structure caches in the MMU: upper-level entries (PML4E, PDPTE, PDE) → next table's frame.
  const pwc = new Map<string, number>();
  const pwcKey = (level: number, idx: number[]) =>
    `${level}:${idx.slice(0, 5 - level).join(".")}`;
  const steps: VmStep[] = [];
  let clock = 0;

  const vmaOf = (vpn: number) =>
    setup.vmas.find(
      (v) => vpn >= v.start / PAGE && vpn < v.start / PAGE + v.pages,
    );
  const leafOf = (vpn: number): Pte | undefined => {
    const { idx } = splitVa(vpn * PAGE);
    let t = cr3;
    for (let l = 0; l < 3; l++) {
      const e = tables[t]?.[idx[l]];
      if (!e?.present) return undefined;
      t = e.frame!;
    }
    return tables[t]?.[idx[3]];
  };
  const pagesView = () =>
    setup.vmas.flatMap((v) =>
      Array.from({ length: v.pages }, (_, i) => {
        const vpn = v.start / PAGE + i;
        const pte = leafOf(vpn);
        return {
          region: v.name,
          vpn,
          state: pte?.present
            ? ("ram" as const)
            : pte?.swapSlot !== undefined
              ? ("swap" as const)
              : ("none" as const),
          frame: pte?.present ? pte.frame : undefined,
        };
      }),
    );

  setup.accesses.forEach(({ va, op }, n) => {
    const { idx, offset } = splitVa(va);
    const vpn = Math.floor(va / PAGE);
    const vma = vmaOf(vpn)!;
    stats.accesses++;
    clock++;
    /** Which frame holds each level's table on this address's path, as far as it exists. */
    const pathNow = () => {
      const out: Array<number | null> = [cr3, null, null, null];
      let t = cr3;
      for (let l = 0; l < 3; l++) {
        const e = tables[t]?.[idx[l]];
        if (!e?.present) break;
        t = e.frame!;
        out[l + 1] = t;
      }
      return out;
    };
    if (op === "fetch") rip = va;
    const base: Regs["base"] =
      op === "fetch"
        ? { name: "RIP", value: va }
        : vma.name === "stack"
          ? { name: "RSP", value: va }
          : { name: "RBX", value: va };
    const insn =
      op === "fetch"
        ? "instruction fetch"
        : op === "read"
          ? `mov rax, [${base.name.toLowerCase()}]`
          : `mov [${base.name.toLowerCase()}], rax`;
    const push = (kind: VmKind, extra: Partial<VmStep> = {}) =>
      steps.push({
        kind,
        n,
        va,
        op,
        idx,
        offset,
        data: {},
        frames: copy(frames),
        tlb: copy(tlb),
        pages: pagesView(),
        swap: [...swap],
        stats: { ...stats },
        cr3,
        path: pathNow(),
        caches: copy(caches),
        regs: { rip, insn, base, cr3: cr3 * PAGE, cr2 },
        ...extra,
      });

    /** A free frame, reclaiming the least recently used process page if memory is full. */
    const freeFrame = (): number => {
      let f = frames.findIndex((x) => x.kind === "free");
      if (f >= 0) return f;
      const victims = frames
        .map((x, i) => ({ x, i }))
        .filter(({ x }) => x.kind === "user" && x.vpn !== vpn);
      const { x: v, i } = victims.reduce((a, b) =>
        b.x.lastUse < a.x.lastUse ? b : a,
      );
      const vv = vmaOf(v.vpn!)!;
      const pte = leafOf(v.vpn!)!;
      pte.present = false;
      delete pte.frame;
      const ti = tlb.findIndex((e) => e.vpn === v.vpn);
      if (ti >= 0) tlb.splice(ti, 1);
      // A dropped file page leaves the page cache too; it will be read from its file again.
      cached.delete(v.vpn!);
      let action: "drop" | "swapOut" = "drop";
      if (vv.kind === "anon") {
        action = "swapOut";
        swap.push(v.vpn!);
        pte.swapSlot = swap.length - 1;
        stats.swapOuts++;
      }
      frames[i] = { kind: "free", lastUse: -1 };
      invalidate(i);
      // INVLPG for the victim also flushes the paging-structure caches (Intel SDM, vol. 3A §4.10.4.1).
      pwc.clear();
      push("reclaim", {
        frame: i,
        data: { action, victim: v.vpn! * PAGE, region: vv.name },
      });
      f = i;
      return f;
    };

    push("access", { data: { region: vma.name } });
    const hit = tlb.find((e) => e.vpn === vpn);
    if (hit) {
      stats.tlbHits++;
      tlb.splice(tlb.indexOf(hit), 1);
      tlb.unshift(hit);
      frames[hit.frame].lastUse = clock;
      push("tlbHit", { frame: hit.frame });
      {
        const pa = hit.frame * PAGE + offset;
        const c = lookup(
          pa,
          op === "fetch" ? "i" : "d",
          op === "fetch" ? "fetch" : "data",
        );
        push("physical", { frame: hit.frame, pa, cache: c });
      }
      return;
    }
    push("tlbMiss");

    // Hardware page walk
    let t = cr3;
    let faultLevel = 0;
    let start = 0;
    // Deepest cached upper-level entry first: a PDE hit skips straight to the PT.
    for (const lv of [2, 3, 4]) {
      const hitFrame = pwc.get(pwcKey(lv, idx));
      if (hitFrame !== undefined) {
        start = 5 - lv;
        t = hitFrame;
        push("pwcHit", {
          level: lv - 1,
          frame: t,
          data: { cached: ["", "", "PDE", "PDPTE", "PML4E"][lv] },
        });
        break;
      }
    }
    for (let l = start; l < 4; l++) {
      const level = 4 - l;
      const e = tables[t]?.[idx[l]];
      const c = lookup(t * PAGE + idx[l] * 8, "d", "pte");
      push("walk", {
        level,
        frame: t,
        data: { index: idx[l], present: e?.present ? 1 : 0 },
        cache: c,
      });
      if (!e?.present) {
        faultLevel = level;
        break;
      }
      if (level > 1) pwc.set(pwcKey(level, idx), e.frame!);
      t = e.frame!;
    }

    if (faultLevel) {
      // Page fault: the kernel creates missing tables, then provides the page.
      const pte = leafOf(vpn);
      const swapped = pte?.swapSlot !== undefined;
      const cacheFrame = vma.kind === "file" ? cached.get(vpn) : undefined;
      const type = swapped
        ? "swapIn"
        : vma.kind === "anon"
          ? touched.has(vpn)
            ? "swapIn"
            : "zeroFill"
          : cacheFrame !== undefined
            ? "mapCache"
            : "readFile";
      const major = type === "swapIn" || type === "readFile";
      if (major) stats.major++;
      else stats.minor++;
      cr2 = va;
      push("fault", {
        level: faultLevel,
        data: { type, major: major ? 1 : 0, region: vma.name },
      });
      let table = cr3;
      for (let l = 0; l < 3; l++) {
        const level = 4 - l;
        let e = tables[table][idx[l]];
        if (!e?.present) {
          const f = freeFrame();
          frames[f] = { kind: "table", level: level - 1, lastUse: clock };
          tables[f] = {};
          invalidate(f);
          e = { present: true, frame: f };
          tables[table][idx[l]] = e;
          push("allocTable", { level: level - 1, frame: f });
        }
        table = e.frame!;
      }
      let frame: number;
      if (type === "mapCache") {
        frame = cacheFrame!;
        frames[frame].lastUse = clock;
        push("mapCache", { frame, data: { file: vma.file ?? "" } });
      } else {
        frame = freeFrame();
        frames[frame] = {
          kind: "user",
          vpn,
          region: vma.name,
          file: vma.file,
          lastUse: clock,
        };
        invalidate(frame);
        if (type === "zeroFill") push("zeroFill", { frame });
        else if (type === "readFile") {
          cached.set(vpn, frame);
          push("readFile", { frame, data: { file: vma.file ?? "" } });
        } else {
          const slot = tables[table][idx[3]]?.swapSlot ?? swap.indexOf(vpn);
          if (slot >= 0) swap[slot] = -1;
          push("swapIn", { frame, data: { slot } });
        }
      }
      if (vma.kind === "anon") touched.add(vpn);
      tables[table][idx[3]] = { present: true, frame };
      push("pteSet", { frame });
      // The faulting instruction is restarted; this time the walk succeeds.
      tlb.unshift({ vpn, frame });
      if (tlb.length > setup.tlbSize) tlb.pop();
      push("tlbFill", { frame });
      {
        const pa = frame * PAGE + offset;
        push("physical", {
          frame,
          pa,
          cache: lookup(
            pa,
            op === "fetch" ? "i" : "d",
            op === "fetch" ? "fetch" : "data",
          ),
        });
      }
      return;
    }
    frames[t].lastUse = clock;
    tlb.unshift({ vpn, frame: t });
    if (tlb.length > setup.tlbSize) tlb.pop();
    push("tlbFill", { frame: t });
    {
      const pa = t * PAGE + offset;
      push("physical", {
        frame: t,
        pa,
        cache: lookup(
          pa,
          op === "fetch" ? "i" : "d",
          op === "fetch" ? "fetch" : "data",
        ),
      });
    }
  });
  return steps;
}

/** Address-space layouts at realistic addresses (x86-64, 4 KiB pages). */
export function processLayout(os: VmOs): {
  vmas: Vma[];
  accesses: Array<{ va: number; op: AccessOp }>;
  frames: number;
} {
  const vmas: Vma[] =
    os === "linux"
      ? [
          {
            name: "code",
            start: 0x555555554000,
            pages: 2,
            kind: "file",
            file: "/usr/bin/app",
            perm: "r-x",
          },
          {
            name: "heap",
            start: 0x555555559000,
            pages: 2,
            kind: "anon",
            perm: "rw-",
          },
          {
            name: "libc",
            start: 0x7ffff7dc0000,
            pages: 1,
            kind: "file",
            file: "/usr/lib/libc.so.6",
            perm: "r-x",
            shared: true,
          },
          {
            name: "stack",
            start: 0x7ffffffde000,
            pages: 1,
            kind: "anon",
            perm: "rw-",
          },
        ]
      : [
          {
            name: "code",
            start: 0x7ff6a1b21000,
            pages: 2,
            kind: "file",
            file: "C:\\app\\app.exe",
            perm: "r-x",
          },
          {
            name: "heap",
            start: 0x1f3a2c10000,
            pages: 2,
            kind: "anon",
            perm: "rw-",
          },
          {
            name: "ntdll",
            start: 0x7ffc3d2a1000,
            pages: 1,
            kind: "file",
            file: "C:\\Windows\\System32\\ntdll.dll",
            perm: "r-x",
            shared: true,
          },
          {
            name: "stack",
            start: 0x3c8e8fe000,
            pages: 1,
            kind: "anon",
            perm: "rw-",
          },
        ];
  const at = (name: string, off: number) =>
    vmas.find((v) => v.name === name)!.start + off;
  const lib = os === "linux" ? "libc" : "ntdll";
  return {
    vmas,
    // Small RAM so that memory runs out at the 7th access: the heap page goes to swap; later the
    // clean code page is dropped to make room when the heap page is read back.
    frames: os === "linux" ? 15 : 19,
    accesses: [
      { va: at("code", 0x040), op: "fetch" },
      { va: at("code", 0x100), op: "fetch" },
      { va: at("heap", 0x010), op: "write" },
      { va: at(lib, 0x120), op: "fetch" },
      { va: at("stack", 0xf00), op: "write" },
      { va: at("code", 0x200), op: "fetch" },
      { va: at("code", 0x1010), op: "fetch" },
      { va: at("stack", 0xe00), op: "write" },
      { va: at("heap", 0x020), op: "read" },
    ],
  };
}
