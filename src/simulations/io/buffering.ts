/**
 * Buffering and caching (Silberschatz §12.4.2–12.4.3; Stallings §11.4 “I/O buffering”).
 *
 * A program reads a file of N blocks (64 KiB each) from the SSD and processes each block in turn.
 *   T = 100 µs  the SSD reads one block into RAM (by DMA);
 *   M = 20 µs   the CPU copies one block from a kernel buffer into the program's buffer (about 3.3 GB/s);
 *   C = 80 µs   the program processes one block.
 * Four ways:
 *   direct  — no kernel buffer: the SSD writes straight into the program's buffer (Linux O_DIRECT,
 *             Windows FILE_FLAG_NO_BUFFERING). No copy, but the program waits for every read: N·(T + C).
 *   single  — one kernel buffer: the block is read into it, copied to the program, and only then can the next
 *             read start, while the program processes. Per block max(T, C) + M once things are running.
 *   double  — two kernel buffers: while the program uses one, the SSD fills the other (the kernel reads ahead).
 *             With T ≥ C + M the SSD never stops: N·T + M + C.
 *   circular— four kernel buffers used in turn (a ring). With steady speeds, as here, it gives the same time as
 *             double buffering: the SSD is already never idle. More buffers only help when the speeds vary, so
 *             the SSD can run further ahead while the program is slow, and the program can catch up later.
 *   cached  — the file was read before and every block is still in the page cache: no SSD read at all,
 *             N·(M + C). A cache keeps a copy of data that also lives on the disk; a buffer holds data on its way.
 * Rules: the SSD reads blocks in order, one at a time, into a free buffer; a buffer is free again once its block
 * has been copied out; the program copies block i once it has arrived and block i − 1 is processed.
 * Each step is the start of one activity (or a block arriving); every step records the full state at its time.
 */

export type BufMode = "direct" | "single" | "double" | "circular" | "cached";
export const BUF_MODES: BufMode[] = ["direct", "single", "double", "circular", "cached"];
/** Number of kernel buffers each way uses. */
export const BUFFERS: Record<BufMode, number> = { direct: 0, single: 1, double: 2, circular: 4, cached: 0 };
export const BUF_US = { T: 100, M: 20, C: 80 } as const;
export const BLOCK_KIB = 64;
export const BUF_LIMITS = { blocks: 6 } as const;

export interface Interval {
  from: number;
  to: number;
}
export interface BlockPlan {
  b: number;
  /** Kernel buffer index (single/double), or null (direct, cached). */
  buf: number | null;
  read: Interval | null;
  copy: Interval | null;
  compute: Interval;
}

/** When each activity happens, from the rules above. */
export function planBuffering(mode: BufMode, n: number): BlockPlan[] {
  const { T, M, C } = BUF_US;
  const plans: BlockPlan[] = [];
  let deviceFree = 0;
  let procFree = 0;
  for (let i = 0; i < n; i++) {
    if (mode === "direct") {
      const read = { from: procFree, to: procFree + T };
      const compute = { from: read.to, to: read.to + C };
      procFree = compute.to;
      plans.push({ b: i, buf: null, read, copy: null, compute });
    } else if (mode === "cached") {
      const copy = { from: procFree, to: procFree + M };
      const compute = { from: copy.to, to: copy.to + C };
      procFree = compute.to;
      plans.push({ b: i, buf: null, read: null, copy, compute });
    } else {
      const nbuf = BUFFERS[mode];
      const buf = i % nbuf;
      const bufFree = i >= nbuf ? plans[i - nbuf].copy!.to : 0;
      const read = { from: Math.max(deviceFree, bufFree), to: 0 };
      read.to = read.from + T;
      deviceFree = read.to;
      const copy = { from: Math.max(read.to, procFree), to: 0 };
      copy.to = copy.from + M;
      const compute = { from: copy.to, to: copy.to + C };
      procFree = compute.to;
      plans.push({ b: i, buf, read, copy, compute });
    }
  }
  return plans;
}

export type BufKind = "start" | "read" | "arrive" | "copy" | "hit" | "compute" | "wait" | "done";

export interface BufState {
  t: number;
  /** What the SSD and the CPU are doing at this moment. */
  ssd: { b: number; buf: number | null } | null;
  cpu: { what: "copy" | "compute"; b: number } | null;
  /** Kernel buffers: the block in each and whether it is still arriving. */
  bufs: Array<{ b: number | null; filling: boolean }>;
  /** The block in the program's own buffer (arriving, or being processed). */
  user: number | null;
  processed: number;
  ssdReads: number;
  /** Time the SSD and the CPU have been busy so far. */
  ssdBusy: number;
  cpuBusy: number;
}

export interface BufStep {
  kind: BufKind;
  t: number;
  b: number | null;
  buf: number | null;
  /** Duration of the activity this step starts (µs). */
  us: number;
  data: Record<string, string | number>;
  state: BufState;
}

const overlap = (iv: Interval | null, t: number) => (iv ? Math.max(0, Math.min(iv.to, t) - iv.from) : 0);
const inside = (iv: Interval | null, t: number) => !!iv && iv.from <= t && t < iv.to;

export function stateAt(mode: BufMode, plans: BlockPlan[], t: number): BufState {
  const nbuf = BUFFERS[mode];
  const bufs: BufState["bufs"] = Array.from({ length: nbuf }, () => ({ b: null, filling: false }));
  let ssd: BufState["ssd"] = null;
  let cpu: BufState["cpu"] = null;
  let user: number | null = null;
  let processed = 0;
  let ssdReads = 0;
  let ssdBusy = 0;
  let cpuBusy = 0;
  for (const p of plans) {
    if (inside(p.read, t)) ssd = { b: p.b, buf: p.buf };
    if (inside(p.copy, t)) cpu = { what: "copy", b: p.b };
    if (inside(p.compute, t)) cpu = { what: "compute", b: p.b };
    // A kernel buffer holds its block from the start of the read until the copy out is finished.
    if (p.buf !== null && p.read && p.copy && p.read.from <= t && t < p.copy.to) bufs[p.buf] = { b: p.b, filling: t < p.read.to };
    // The program's buffer holds a block from when it starts arriving there until it is processed.
    const userFrom = mode === "direct" ? p.read!.from : p.copy!.from;
    if (userFrom <= t && t < p.compute.to) user = p.b;
    if (p.compute.to <= t) processed += 1;
    if (p.read && p.read.from <= t) ssdReads += 1;
    ssdBusy += overlap(p.read, t);
    cpuBusy += overlap(p.copy, t) + overlap(p.compute, t);
  }
  return { t, ssd, cpu, bufs, user, processed, ssdReads, ssdBusy, cpuBusy };
}

export function runBuffering(mode: BufMode, n: number): BufStep[] {
  if (!BUF_MODES.includes(mode) || !Number.isInteger(n) || n < 1 || n > BUF_LIMITS.blocks) throw new Error("invalid input");
  const { T, M, C } = BUF_US;
  const plans = planBuffering(mode, n);
  type Ev = { t: number; order: number; kind: BufKind; b: number | null; buf: number | null; us: number; data: Record<string, string | number> };
  const ev: Ev[] = [{ t: 0, order: 0, kind: "start", b: null, buf: null, us: 0, data: { n } }];
  let procFree = 0;
  for (const p of plans) {
    if (p.read) {
      ev.push({ t: p.read.from, order: 3, kind: "read", b: p.b, buf: p.buf, us: T, data: { into: p.buf === null ? "user" : `buf${p.buf}` } });
      ev.push({ t: p.read.to, order: 1, kind: "arrive", b: p.b, buf: p.buf, us: 0, data: {} });
    }
    const takeAt = p.copy ? p.copy.from : p.compute.from;
    // The program had nothing to do: it waited for this block.
    if (mode !== "direct" && mode !== "cached" && takeAt > procFree) ev.push({ t: procFree, order: 4, kind: "wait", b: p.b, buf: p.buf, us: takeAt - procFree, data: { us: takeAt - procFree } });
    if (p.copy) ev.push({ t: p.copy.from, order: 2, kind: mode === "cached" ? "hit" : "copy", b: p.b, buf: p.buf, us: M, data: {} });
    ev.push({ t: p.compute.from, order: 2, kind: "compute", b: p.b, buf: p.buf, us: C, data: {} });
    procFree = p.compute.to;
  }
  const end = plans[plans.length - 1].compute.to;
  ev.push({ t: end, order: 9, kind: "done", b: null, buf: null, us: 0, data: { t: end } });
  ev.sort((a, b) => a.t - b.t || a.order - b.order || (a.b ?? -1) - (b.b ?? -1));
  return ev.map((e) => ({ kind: e.kind, t: e.t, b: e.b, buf: e.buf, us: e.us, data: e.data, state: stateAt(mode, plans, e.t) }));
}

/** Totals for the comparison table. */
export function bufTotals(mode: BufMode, n: number) {
  const plans = planBuffering(mode, n);
  const end = plans[plans.length - 1].compute.to;
  const s = stateAt(mode, plans, end);
  return { total: end, ssdReads: s.ssdReads, ssdBusy: s.ssdBusy, cpuBusy: s.cpuBusy, copies: plans.filter((p) => p.copy).length };
}
