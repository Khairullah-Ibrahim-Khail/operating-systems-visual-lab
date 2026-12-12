/**
 * Contiguous memory allocation, step by step (Silberschatz §9.2).
 *
 * The placement decisions come from `allocate()` in allocation.ts (first, best, worst and next fit;
 * fixed or variable partitions; merging; compaction), which is tested against the textbook. This file
 * expands each decision into the events a learner should see, with real times:
 *
 *   request   a program asks for memory (exec / the loader); its image is on the SSD
 *   examine   the allocator reads one hole from its free list: start, size, big enough?
 *   place     the chosen hole is split (variable) or the whole partition is taken (fixed)
 *   load      the SSD copies the program into its place in RAM (DMA)
 *   dispatch  the dispatcher loads the relocation (base) and limit registers
 *   check     the first memory access: the MMU checks  logical < limit, then adds base
 *   fail      no hole is big enough: the program waits in the input queue
 *   exit      a program ends; its block becomes a hole
 *   merge     the new hole joins the holes next to it
 *   move      compaction: the CPU copies one block down and its base register changes
 *
 * Contiguous allocation is how early systems (IBM OS/360 MFT and MVT) placed whole programs, and how
 * systems without an MMU still work. Modern Linux and Windows give each process pages instead.
 * Sizes are in KB, as in the textbook. Times are typical for a modern PC, in nanoseconds.
 */
import {
  allocate,
  type AllocOp,
  type AllocStep,
  type Block,
  type FitAlgo,
  type Partitioning,
} from "./allocation";

export type CtKind =
  | "request"
  | "examine"
  | "place"
  | "load"
  | "dispatch"
  | "check"
  | "fail"
  | "exit"
  | "merge"
  | "move"
  | "compactDone"
  | "queueEmpty"
  | "done";

export interface CtStats {
  freeTotal: number;
  largestHole: number;
  holes: number;
  /** Fixed partitions: KB inside partitions that their program does not use. */
  internal: number;
  placed: number;
  failed: number;
  /** Failed although the free memory added up was enough (external fragmentation). */
  failedExternal: number;
  examined: number;
  movedKB: number;
}

export interface CtStep {
  kind: CtKind;
  /** Index of the operation this step belongs to. */
  op: number;
  p: string | null;
  size: number | null;
  /** The hole being examined, or the hole that was chosen. */
  hole: { start: number; size: number } | null;
  fits: boolean | null;
  /** Relocation (base) and limit registers, once the program is dispatched. */
  regs: { base: number; limit: number } | null;
  check: { logical: number; physical: number } | null;
  move: { from: number; to: number; size: number } | null;
  externalFrag: boolean;
  /** The request came from the input queue (a retry). */
  retry: boolean;
  /** Next fit: where the next search starts. */
  rover: number;
  ns: number;
  /** Time since the start, ns. */
  t: number;
  blocks: Block[];
  waiting: string[];
  stats: CtStats;
}

/** Real times, nanoseconds (or bytes per nanosecond), typical for a desktop PC. */
export const CT_NS = {
  /** exec / the loader asks the kernel for memory. */
  request: 2_000,
  /** Read one hole descriptor from the free list (about one cache miss). */
  examine: 100,
  /** Split the hole, update the free list. */
  place: 200,
  /** NVMe read: command, flash read, first data. */
  ssdLatency: 80_000,
  /** NVMe sequential read, 3 GB/s = 3 bytes per ns. */
  ssdBytesPerNs: 3,
  /** Context switch, including loading base and limit (privileged instructions). */
  dispatch: 2_000,
  /** One memory access: the limit check and the add happen in the MMU, in parallel with the access. */
  access: 62.5,
  /** Decide that no hole fits; put the program in the input queue. */
  fail: 100,
  /** Tear down an exiting program. */
  exit: 20_000,
  /** Join a hole with its neighbours in the free list. */
  merge: 200,
  /** memmove inside RAM: about 10 GB/s = 10 bytes per ns. */
  copyBytesPerNs: 10,
  /** Change one process's base register (in its saved state). */
  rebase: 100,
  /** Look at an empty input queue. */
  queueEmpty: 100,
} as const;

export const KB = 1024;
export const CT_LIMITS = { ops: 40, size: 4096, name: 6 } as const;

/** Time to load a program of `kb` KB from the SSD. */
export const loadNs = (kb: number) =>
  CT_NS.ssdLatency + (kb * KB) / CT_NS.ssdBytesPerNs;
/** Time to move a block of `kb` KB during compaction. */
export const moveNs = (kb: number) =>
  (kb * KB) / CT_NS.copyBytesPerNs + CT_NS.rebase;

export interface CtScenario {
  id: string;
  part: Partitioning;
  initial: () => Block[];
  ops: AllocOp[];
}

/** The textbook's memory: OS, then holes of 100, 500, 200, 300 and 600 KB between four running jobs. */
export function textbookMemory(): Block[] {
  const sizes = [100, 500, 200, 300, 600];
  const out: Block[] = [{ start: 0, size: 100, owner: "OS" }];
  let at = 100;
  sizes.forEach((s, i) => {
    out.push({ start: at, size: s, owner: null });
    at += s;
    if (i < sizes.length - 1) {
      out.push({ start: at, size: 50, owner: `J${i + 1}` });
      at += 50;
    }
  });
  return out;
}

export const CT_SCENARIOS: CtScenario[] = [
  {
    // Silberschatz, Operating System Concepts, exercise on first, best and worst fit:
    // holes 100, 500, 200, 300, 600 KB; requests 212, 417, 112, 426 KB.
    id: "textbook",
    part: "variable",
    initial: textbookMemory,
    ops: [
      { op: "alloc", p: "P1", size: 212 },
      { op: "alloc", p: "P2", size: 417 },
      { op: "alloc", p: "P3", size: 112 },
      { op: "alloc", p: "P4", size: 426 },
      { op: "compact" },
      { op: "retry" },
    ],
  },
  {
    id: "fragmentation",
    part: "variable",
    initial: () => [
      { start: 0, size: 100, owner: "OS" },
      { start: 100, size: 900, owner: null },
    ],
    ops: [
      { op: "alloc", p: "A", size: 200 },
      { op: "alloc", p: "B", size: 150 },
      { op: "alloc", p: "C", size: 250 },
      { op: "alloc", p: "D", size: 150 },
      { op: "alloc", p: "F", size: 150 },
      { op: "free", p: "B" },
      { op: "free", p: "D" },
      { op: "alloc", p: "E", size: 250 },
      { op: "compact" },
      { op: "retry" },
    ],
  },
  {
    id: "fixed",
    part: "fixed",
    initial: () => [
      { start: 0, size: 100, owner: "OS" },
      { start: 100, size: 200, owner: null },
      { start: 300, size: 200, owner: null },
      { start: 500, size: 400, owner: null },
      { start: 900, size: 600, owner: null },
    ],
    ops: [
      { op: "alloc", p: "P1", size: 150 },
      { op: "alloc", p: "P2", size: 350 },
      { op: "alloc", p: "P3", size: 90 },
      { op: "alloc", p: "P4", size: 500 },
      { op: "alloc", p: "P5", size: 180 },
      { op: "free", p: "P3" },
      { op: "retry" },
    ],
  },
];

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const memSize = (blocks: Block[]) =>
  blocks.reduce((a, b) => Math.max(a, b.start + b.size), 0);

/** Problems with a list of operations; empty when it can run. */
export function validateContiguous(initial: Block[], ops: AllocOp[]): string[] {
  const issues: string[] = [];
  if (ops.length > CT_LIMITS.ops)
    issues.push(`at most ${CT_LIMITS.ops} operations`);
  const total = memSize(initial);
  const known = new Set(
    initial.filter((b) => b.owner !== null).map((b) => b.owner!),
  );
  ops.forEach((o, i) => {
    if (o.op === "alloc") {
      if (!o.p || o.p.length > CT_LIMITS.name)
        issues.push(`op ${i}: a name of 1–${CT_LIMITS.name} characters`);
      if (!Number.isInteger(o.size) || o.size <= 0)
        issues.push(`op ${i}: size must be a whole number of KB above 0`);
      else if (o.size > Math.min(total, CT_LIMITS.size))
        issues.push(`op ${i}: ${o.size} KB is more than the whole memory`);
      if (known.has(o.p))
        issues.push(
          `op ${i}: ${o.p} is already in memory or waiting; use retry`,
        );
      known.add(o.p);
    } else if (o.op === "free") {
      if (o.p === "OS") issues.push(`op ${i}: the OS cannot be freed`);
      else if (!known.has(o.p)) issues.push(`op ${i}: ${o.p} is not in memory`);
      known.delete(o.p);
    }
  });
  return issues;
}

/** Run a scenario with one fit rule and return every observable step. */
export function runContiguous(
  sc: Pick<CtScenario, "part" | "initial" | "ops">,
  algo: FitAlgo,
): CtStep[] {
  const init = sc.initial();
  const issues = validateContiguous(init, sc.ops);
  if (issues.length)
    throw new Error(`invalid operations: ${issues.join("; ")}`);
  const fixed = sc.part === "fixed";
  const decisions: AllocStep[] = allocate(init, sc.ops, algo, sc.part);

  let blocks: Block[] = copy(init);
  let waiting: string[] = [];
  let rover = 0;
  let t = 0;
  const count = {
    placed: 0,
    failed: 0,
    failedExternal: 0,
    examined: 0,
    movedKB: 0,
  };
  const steps: CtStep[] = [];

  const stats = (bs: Block[]): CtStats => {
    const holes = bs.filter((b) => b.owner === null);
    return {
      freeTotal: holes.reduce((a, b) => a + b.size, 0),
      largestHole: Math.max(0, ...holes.map((b) => b.size)),
      holes: holes.length,
      internal: bs.reduce(
        (a, b) => a + (b.used !== undefined ? b.size - b.used : 0),
        0,
      ),
      ...count,
    };
  };
  const push = (
    kind: CtKind,
    op: number,
    ns: number,
    x: Partial<
      Omit<
        CtStep,
        "kind" | "op" | "ns" | "t" | "blocks" | "waiting" | "stats" | "rover"
      >
    > = {},
    bs = blocks,
  ) => {
    t += ns;
    steps.push({
      kind,
      op,
      p: x.p ?? null,
      size: x.size ?? null,
      hole: x.hole ?? null,
      fits: x.fits ?? null,
      regs: x.regs ?? null,
      check: x.check ?? null,
      move: x.move ?? null,
      externalFrag: x.externalFrag ?? false,
      retry: x.retry ?? false,
      rover,
      ns,
      t,
      blocks: copy(bs),
      waiting: [...waiting],
      stats: stats(bs),
    });
  };

  sc.ops.forEach((o, i) => {
    const own = decisions.filter((d) => d.op === i);
    if (o.op === "retry" && own.length === 0)
      push("queueEmpty", i, CT_NS.queueEmpty);
    for (const d of own) {
      if (d.kind === "alloc" || d.kind === "fail") {
        const retry = o.op === "retry";
        const base = { p: d.p!, size: d.size!, retry };
        push("request", i, CT_NS.request, base);
        for (const start of d.examined) {
          const h = blocks.find((b) => b.start === start && b.owner === null)!;
          count.examined++;
          push("examine", i, CT_NS.examine, {
            ...base,
            hole: { start: h.start, size: h.size },
            fits: h.size >= d.size!,
          });
        }
        if (d.kind === "fail") {
          count.failed++;
          if (d.externalFrag) count.failedExternal++;
          waiting = d.waiting;
          push("fail", i, CT_NS.fail, {
            ...base,
            externalFrag: !!d.externalFrag,
          });
          continue;
        }
        const chosen = blocks.find(
          (b) => b.start === d.chosen && b.owner === null,
        )!;
        const hole = { start: chosen.start, size: chosen.size };
        blocks = copy(d.blocks);
        waiting = d.waiting;
        count.placed++;
        rover = hole.start + (fixed ? hole.size : d.size!);
        push("place", i, CT_NS.place, { ...base, hole });
        push("load", i, loadNs(d.size!), { ...base, hole });
        const regs = { base: hole.start, limit: d.size! };
        push("dispatch", i, CT_NS.dispatch, { ...base, hole, regs });
        // An example access: an address halfway into the program.
        const logical = Math.floor(d.size! / 2);
        push("check", i, CT_NS.access, {
          ...base,
          hole,
          regs,
          check: { logical, physical: regs.base + logical },
        });
      } else if (d.kind === "free") {
        // The block becomes a hole first; then it joins the holes next to it.
        const freed = blocks.map((b) =>
          b.owner === d.p
            ? {
                start: b.start,
                size: b.size,
                owner: null,
                ...(b.fixed ? { fixed: true } : {}),
              }
            : { ...b },
        );
        const was = blocks.find((b) => b.owner === d.p);
        waiting = d.waiting;
        push(
          "exit",
          i,
          CT_NS.exit,
          {
            p: d.p!,
            size: was ? (was.used ?? was.size) : null,
            hole: was ? { start: was.start, size: was.size } : null,
          },
          freed,
        );
        blocks = copy(d.blocks);
        if (
          d.blocks.filter((b) => b.owner === null).length <
          freed.filter((b) => b.owner === null).length
        ) {
          const h = blocks.find(
            (b) =>
              b.owner === null &&
              was &&
              b.start <= was.start &&
              b.start + b.size >= was.start + was.size,
          )!;
          push("merge", i, CT_NS.merge, {
            p: d.p!,
            hole: { start: h.start, size: h.size },
          });
        }
      } else {
        const after = d.blocks;
        if (!fixed) {
          const owned = blocks.filter((b) => b.owner !== null);
          const total = memSize(blocks);
          const at = new Map(owned.map((b) => [b.owner!, b.start]));
          for (const b of owned) {
            const to = after.find((x) => x.owner === b.owner)!.start;
            if (to === b.start) continue;
            at.set(b.owner!, to);
            const layout = layoutOf(owned, at, total);
            count.movedKB += b.size;
            push(
              "move",
              i,
              moveNs(b.size),
              {
                p: b.owner!,
                size: b.size,
                move: { from: b.start, to, size: b.size },
              },
              layout,
            );
          }
        }
        blocks = copy(after);
        waiting = d.waiting;
        push("compactDone", i, 0);
      }
    }
  });
  push("done", sc.ops.length, 0);
  return steps;
}

/** Owned blocks at the given starts, with holes in the gaps. */
function layoutOf(
  owned: Block[],
  at: Map<string, number>,
  total: number,
): Block[] {
  const placed = owned
    .map((b) => ({ ...b, start: at.get(b.owner!)! }))
    .sort((a, b) => a.start - b.start);
  const out: Block[] = [];
  let cur = 0;
  for (const b of placed) {
    if (b.start > cur)
      out.push({ start: cur, size: b.start - cur, owner: null });
    out.push(b);
    cur = b.start + b.size;
  }
  if (total > cur) out.push({ start: cur, size: total - cur, owner: null });
  return out;
}
