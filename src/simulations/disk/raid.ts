/**
 * RAID: one file spread over several disks (Silberschatz §11.8; Patterson, Gibson & Katz 1988).
 *
 * The file is six blocks, "OS lab" (one byte stands for each block, so the parity sums can be read).
 * Layouts (as Linux md lays them out):
 *   raid0  — striping: block i on disk i mod n. No copy, no parity.
 *   raid1  — mirroring: every block on both disks.
 *   raid10 — “near 2”: a stripe of mirrors. Block i on the pair i mod (n/2): disks 2p and 2p+1.
 *   raid5  — striping with one parity block P per stripe, rotating (md's default “left-symmetric”):
 *            P on disk n−1−(s mod n), the data blocks follow it round the disks. P = XOR of the data.
 *   raid6  — two check blocks per stripe: P (XOR) on disk n−1−(s mod n), Q on the next disk, data after Q.
 *            Q = Σ gᵏ·Dₖ in the Galois field GF(2⁸) with the polynomial x⁸+x⁴+x³+x²+1 (0x11D, as Linux raid6),
 *            g = 2, k = the data block's place in its stripe. P and Q together can rebuild any two lost blocks.
 *
 * Story “one”: write the file, read a block, change one block (a small write), disk 1 fails, read a lost block
 * (a degraded read), replace the disk and rebuild it stripe by stripe.
 * Story “two”: the same, but a second disk fails before the rebuild: who survives?
 */

export type RaidLevel = "raid0" | "raid1" | "raid5" | "raid6" | "raid10";
export const RAID_LEVELS: RaidLevel[] = ["raid0", "raid1", "raid5", "raid6", "raid10"];
export type RaidStory = "one" | "two";
export const RAID_STORIES: RaidStory[] = ["one", "two"];
export const DISKS: Record<RaidLevel, number> = { raid0: 4, raid1: 2, raid5: 4, raid6: 4, raid10: 4 };
/** "OS lab" in ASCII. */
export const FILE = [0x4f, 0x53, 0x20, 0x6c, 0x61, 0x62];
/** The small write: block 1 changes from 'S' to 's' ("Os lab"). */
export const UPDATE = { block: 1, value: 0x73 } as const;
export const DISK_TB = 4;

// ---- GF(2⁸) with 0x11D -----------------------------------------------------------------------------------
export function gfMul(a: number, b: number): number {
  let r = 0;
  let x = a & 0xff;
  let y = b & 0xff;
  while (y) {
    if (y & 1) r ^= x;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
    y >>= 1;
  }
  return r;
}
export const gfPow2 = (k: number) => {
  let r = 1;
  for (let i = 0; i < k; i++) r = gfMul(r, 2);
  return r;
};
export function gfInv(a: number): number {
  if (!a) throw new Error("no inverse of 0");
  for (let x = 1; x < 256; x++) if (gfMul(a, x) === 1) return x;
  throw new Error("unreachable");
}
export const gfDiv = (a: number, b: number) => gfMul(a, gfInv(b));

// ---- Layout --------------------------------------------------------------------------------------------------
export type Role = "data" | "mirror" | "P" | "Q";
export interface Cell {
  disk: number;
  role: Role;
  /** The file block this cell holds (data or mirror), or null for P and Q. */
  block: number | null;
  /** Place of the data block in its stripe (for Q). */
  k: number | null;
}
export interface Stripe {
  s: number;
  cells: Cell[];
}
export const dataPerStripe = (level: RaidLevel, n = DISKS[level]) =>
  level === "raid0" ? n : level === "raid1" ? 1 : level === "raid10" ? n / 2 : level === "raid5" ? n - 1 : n - 2;

export function layout(level: RaidLevel, n = DISKS[level], blocks = FILE.length): Stripe[] {
  const per = dataPerStripe(level, n);
  const out: Stripe[] = [];
  for (let s = 0; s * per < blocks; s++) {
    const cells: Cell[] = [];
    const blk = (k: number) => (s * per + k < blocks ? s * per + k : null);
    if (level === "raid0") {
      for (let d = 0; d < n; d++) if (blk(d) !== null) cells.push({ disk: d, role: "data", block: blk(d), k: d });
    } else if (level === "raid1") {
      for (let d = 0; d < n; d++) cells.push({ disk: d, role: d === 0 ? "data" : "mirror", block: s, k: 0 });
    } else if (level === "raid10") {
      for (let p = 0; p < n / 2; p++)
        if (blk(p) !== null) {
          cells.push({ disk: 2 * p, role: "data", block: blk(p), k: p });
          cells.push({ disk: 2 * p + 1, role: "mirror", block: blk(p), k: p });
        }
    } else {
      const pd = n - 1 - (s % n);
      cells.push({ disk: pd, role: "P", block: null, k: null });
      let first = (pd + 1) % n;
      if (level === "raid6") {
        cells.push({ disk: first, role: "Q", block: null, k: null });
        first = (pd + 2) % n;
      }
      for (let k = 0; k < per; k++) if (blk(k) !== null) cells.push({ disk: (first + k) % n, role: "data", block: blk(k), k });
    }
    out.push({ s, cells: cells.sort((a, b) => a.disk - b.disk) });
  }
  return out;
}

/** P and Q of a stripe from its data values. */
export function checks(values: Array<{ k: number; v: number }>) {
  let p = 0;
  let q = 0;
  for (const { k, v } of values) {
    p ^= v;
    q ^= gfMul(gfPow2(k), v);
  }
  return { p, q };
}

// ---- Engine -------------------------------------------------------------------------------------------------
export interface Strip {
  s: number;
  role: Role;
  block: number | null;
  /** null: unreadable (failed disk) or not written yet. */
  value: number | null;
}
export interface DiskState {
  failed: boolean;
  /** A new, empty disk that replaced a failed one. */
  fresh: boolean;
  strips: Strip[];
  reads: number;
  writes: number;
}
export interface RaidState {
  disks: DiskState[];
  /** What the file reads as now (null where a block cannot be read). */
  file: Array<number | null>;
  lost: boolean;
}
export type Op = { disk: number; op: "r" | "w"; s: number; role: Role; block: number | null; value: number };
export type RaidKind = "start" | "writeStripe" | "read" | "updRead" | "updWrite" | "fail" | "degraded" | "lost" | "fail2" | "survive" | "replace" | "rebuild" | "done";
export interface RaidStep {
  kind: RaidKind;
  ops: Op[];
  data: Record<string, string | number>;
  state: RaidState;
}

const hex = (v: number) => v.toString(16).toUpperCase().padStart(2, "0");
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function runRaid(level: RaidLevel, story: RaidStory = "one"): RaidStep[] {
  if (!RAID_LEVELS.includes(level) || !RAID_STORIES.includes(story)) throw new Error("invalid input");
  const n = DISKS[level];
  const stripes = layout(level, n);
  const values = [...FILE];
  const st: RaidState = {
    disks: Array.from({ length: n }, (_, d) => ({
      failed: false,
      fresh: false,
      strips: stripes.flatMap((S) => S.cells.filter((c) => c.disk === d).map((c) => ({ s: S.s, role: c.role, block: c.block, value: null as number | null }))),
      reads: 0,
      writes: 0,
    })),
    file: FILE.map(() => null),
    lost: false,
  };
  const steps: RaidStep[] = [];
  const strip = (d: number, s: number) => st.disks[d].strips.find((x) => x.s === s)!;
  const doOps = (ops: Op[]) => {
    for (const o of ops) {
      if (o.op === "r") st.disks[o.disk].reads++;
      else {
        st.disks[o.disk].writes++;
        strip(o.disk, o.s).value = o.value;
      }
    }
  };
  const push = (kind: RaidKind, ops: Op[] = [], data: Record<string, string | number> = {}) => steps.push({ kind, ops, data, state: clone(st) });
  const readable = (d: number) => !st.disks[d].failed && !st.disks[d].fresh;
  const stripeChecks = (s: number) => checks(stripes[s].cells.filter((c) => c.role === "data").map((c) => ({ k: c.k!, v: values[c.block!] })));
  const cellValue = (s: number, c: Cell) => (c.role === "P" ? stripeChecks(s).p : c.role === "Q" ? stripeChecks(s).q : values[c.block!]);
  /** Which file blocks can still be read from the disks that work. */
  const recoverable = (): boolean[] =>
    FILE.map((_, b) => {
      const S = stripes.find((x) => x.cells.some((c) => c.block === b))!;
      const copies = S.cells.filter((c) => c.block === b);
      if (copies.some((c) => readable(c.disk))) return true;
      if (level === "raid0" || level === "raid1" || level === "raid10") return false;
      const missing = S.cells.filter((c) => !readable(c.disk)).length;
      return level === "raid5" ? missing <= 1 : missing <= 2;
    });

  push("start", [], { n, per: dataPerStripe(level, n) });

  // 1. Write the file, one full stripe at a time (all disks of the stripe in parallel).
  for (const S of stripes) {
    const ops: Op[] = S.cells.map((c) => ({ disk: c.disk, op: "w", s: S.s, role: c.role, block: c.block, value: cellValue(S.s, c) }));
    doOps(ops);
    for (const c of S.cells) if (c.block !== null) st.file[c.block] = values[c.block];
    const { p, q } = stripeChecks(S.s);
    const data = S.cells.filter((c) => c.role === "data");
    push("writeStripe", ops, {
      s: S.s,
      blocks: data.map((c) => `D${c.block}`).join(", "),
      sum: data.map((c) => hex(values[c.block!])).join(" ⊕ "),
      qsum: data.map((c) => `${gfPow2(c.k!)}·${hex(values[c.block!])}`).join(" ⊕ "),
      p: hex(p),
      q: hex(q),
    });
  }

  // 2. A normal read of block 4: one disk is enough.
  {
    const S = stripes.find((x) => x.cells.some((c) => c.block === 4))!;
    const c = S.cells.find((x) => x.block === 4)!;
    const ops: Op[] = [{ disk: c.disk, op: "r", s: S.s, role: c.role, block: 4, value: values[4] }];
    doOps(ops);
    push("read", ops, { block: 4, disk: c.disk, v: hex(values[4]) });
  }

  // 3. A small write: block 1 changes.
  {
    const b = UPDATE.block;
    const S = stripes.find((x) => x.cells.some((c) => c.block === b))!;
    const old = values[b];
    const nv = UPDATE.value;
    const dataCell = S.cells.find((c) => c.role === "data" && c.block === b)!;
    if (level === "raid5" || level === "raid6") {
      // Read-modify-write: read the old block and the old check blocks; the other data blocks are not needed.
      const checkCells = S.cells.filter((c) => c.role === "P" || c.role === "Q");
      const reads: Op[] = [dataCell, ...checkCells].map((c) => ({ disk: c.disk, op: "r", s: S.s, role: c.role, block: c.block, value: cellValue(S.s, c) }));
      doOps(reads);
      const { p, q } = stripeChecks(S.s);
      push("updRead", reads, { block: b, old: hex(old), new: hex(nv), p: hex(p), q: hex(q), n: reads.length });
      values[b] = nv;
      const np = stripeChecks(S.s);
      const writes: Op[] = [dataCell, ...checkCells].map((c) => ({ disk: c.disk, op: "w", s: S.s, role: c.role, block: c.block, value: cellValue(S.s, c) }));
      doOps(writes);
      st.file[b] = nv;
      push("updWrite", writes, { block: b, old: hex(old), new: hex(nv), p: hex(p), np: hex(np.p), q: hex(q), nq: hex(np.q), k: dataCell.k!, g: gfPow2(dataCell.k!), delta: hex(old ^ nv), total: reads.length + writes.length });
    } else {
      values[b] = nv;
      const writes: Op[] = S.cells.filter((c) => c.block === b).map((c) => ({ disk: c.disk, op: "w", s: S.s, role: c.role, block: b, value: nv }));
      doOps(writes);
      st.file[b] = nv;
      push("updWrite", writes, { block: b, old: hex(old), new: hex(nv), total: writes.length });
    }
  }

  // 4. Disk 1 fails: its blocks can no longer be read.
  const fail = (d: number) => {
    st.disks[d].failed = true;
    for (const x of st.disks[d].strips) x.value = null;
    const ok = recoverable();
    st.file = FILE.map((_, b) => (ok[b] ? values[b] : null));
    st.lost = ok.some((x) => !x);
  };
  fail(1);
  push("fail", [], { disk: 1, blocks: st.disks[1].strips.map((x) => (x.role === "P" || x.role === "Q" ? `${x.role}${x.s}` : `D${x.block}`)).join(", ") });

  // 5. Read a block that was on disk 1.
  const onDisk1 = st.disks[1].strips.find((x) => x.block !== null)!;
  const rebuildOps = (s: number, lostDisks: number[]) => {
    const S = stripes[s];
    const survivors = S.cells.filter((c) => !lostDisks.includes(c.disk) && readable(c.disk));
    return survivors.map((c) => ({ disk: c.disk, op: "r" as const, s, role: c.role, block: c.block, value: cellValue(s, c) }));
  };
  if (level === "raid0") {
    push("lost", [], { block: onDisk1.block!, disk: 1, lost: st.file.map((v, i) => (v === null ? `D${i}` : "")).filter(Boolean).join(", ") });
    push("done", [], { survived: 0 });
    return steps;
  }
  {
    const b = onDisk1.block!;
    const S = stripes[onDisk1.s];
    let ops: Op[];
    let how = "mirror";
    if (level === "raid1" || level === "raid10") {
      const copy = S.cells.find((c) => c.block === b && c.disk !== 1)!;
      ops = [{ disk: copy.disk, op: "r", s: S.s, role: copy.role, block: b, value: values[b] }];
    } else {
      // XOR of everything else in the stripe (P included) gives the lost data block back.
      ops = rebuildOps(S.s, [1]).filter((o) => o.role !== "Q");
      how = "xor";
    }
    doOps(ops);
    push("degraded", ops, { block: b, how, v: hex(values[b]), sum: ops.map((o) => hex(o.value)).join(" ⊕ "), n: ops.length, from: ops.map((o) => o.disk).join(", ") });
  }

  // 6 (story two). A second disk fails before the rebuild.
  const failed = [1];
  if (story === "two") {
    const d2 = level === "raid1" ? 0 : 2;
    fail(d2);
    failed.push(d2);
    push("fail2", [], { disk: d2, blocks: st.disks[d2].strips.map((x) => (x.role === "P" || x.role === "Q" ? `${x.role}${x.s}` : `D${x.block}`)).join(", ") });
    if (st.lost) {
      push("lost", [], { disk: d2, lost: st.file.map((v, i) => (v === null ? `D${i}` : "")).filter(Boolean).join(", ") });
      push("done", [], { survived: 0 });
      return steps;
    }
    push("survive", [], { disk: d2 });
  }

  // 7. New disks replace the failed ones and are rebuilt, stripe by stripe.
  for (const d of failed) {
    st.disks[d].failed = false;
    st.disks[d].fresh = true;
  }
  push("replace", [], { disks: failed.join(" and "), n: failed.length });
  for (const S of stripes) {
    const lostCells = S.cells.filter((c) => failed.includes(c.disk));
    if (!lostCells.length) continue;
    const reads = rebuildOps(S.s, failed);
    // RAID 5 and one lost block of RAID 6 need only P (XOR); RAID 6 with two lost blocks needs P and Q.
    const lostData = lostCells.filter((c) => c.role === "data");
    const needQ = level === "raid6" && (lostData.length === 2 || (lostData.length === 1 && lostCells.some((c) => c.role === "P")));
    const usedReads = level === "raid6" && !needQ ? reads.filter((o) => o.role !== "Q") : reads;
    doOps(usedReads);
    const writes: Op[] = lostCells.map((c) => ({ disk: c.disk, op: "w", s: S.s, role: c.role, block: c.block, value: cellValue(S.s, c) }));
    doOps(writes);
    let how = level === "raid1" || level === "raid10" ? "copy" : "xor";
    if (needQ) how = lostData.length === 2 ? "pq" : "q";
    else if (level === "raid6" && lostData.length === 0) how = "recompute";
    push("rebuild", [...usedReads, ...writes], { s: S.s, how, what: writes.map((w) => (w.role === "P" || w.role === "Q" ? w.role : `D${w.block}`)).join(" and "), vals: writes.map((w) => hex(w.value)).join(" and "), to: writes.map((w) => w.disk).join(" and ") });
  }
  for (const d of failed) st.disks[d].fresh = false;
  st.file = [...values];
  st.lost = false;
  push("done", [], { survived: 1 });
  return steps;
}

// ---- Numbers for the comparison table ----------------------------------------------------------------------
/** Usable space, in disks' worth. */
export const usableDisks = (level: RaidLevel, n = DISKS[level]) => dataPerStripe(level, n);
/** Disk I/Os for one small write (read-modify-write for parity). */
export const smallWriteIos = (level: RaidLevel) => ({ raid0: 1, raid1: 2, raid10: 2, raid5: 4, raid6: 6 })[level];
/** How many failed disks the array always survives. */
export const survives = (level: RaidLevel) => ({ raid0: 0, raid1: 1, raid10: 1, raid5: 1, raid6: 2 })[level];

/**
 * Mean time to data loss, in hours, assuming independent failures (Patterson et al.; Silberschatz §11.8.3):
 * one disk MTTF, repair (rebuild) time MTTR.
 */
export function mttdl(level: RaidLevel, mttf: number, mttr: number, n = DISKS[level]): number {
  switch (level) {
    case "raid0":
      return mttf / n;
    case "raid1":
      return (mttf * mttf) / (2 * mttr);
    case "raid10":
      return (mttf * mttf) / (n * mttr);
    case "raid5":
      return (mttf * mttf) / (n * (n - 1) * mttr);
    case "raid6":
      return (mttf * mttf * mttf) / (n * (n - 1) * (n - 2) * mttr * mttr);
  }
}
