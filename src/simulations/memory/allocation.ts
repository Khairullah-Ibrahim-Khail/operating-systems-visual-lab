/**
 * Contiguous memory allocation (Silberschatz §9.2). Memory is a list of blocks, each free (a hole)
 * or owned. A request picks a hole by
 *   first fit — the first hole large enough;   best fit — the smallest hole large enough;
 *   worst fit — the largest hole;               next fit — first fit, starting after the last placement.
 * Variable partitions split the hole (the rest stays a smaller hole); fixed partitions give the
 * whole partition to the process (the unused part is internal fragmentation). Freeing a block
 * merges it with free neighbours; compaction moves every owned block to the start of memory.
 */

export type FitAlgo = 'first' | 'best' | 'worst' | 'next';
export type Partitioning = 'variable' | 'fixed';

export interface Block {
  start: number;
  size: number;
  /** Owner (process name), 'OS' / reserved, or null for a hole. */
  owner: string | null;
  /** Fixed partitions: size of the process inside (the rest is internal fragmentation). */
  used?: number;
  /** Fixed partitions never merge or split. */
  fixed?: boolean;
}

export type AllocOp = { op: 'alloc'; p: string; size: number } | { op: 'free'; p: string } | { op: 'compact' };

export type AllocKind = 'alloc' | 'fail' | 'free' | 'compact';

export interface AllocStep {
  kind: AllocKind;
  p?: string;
  size?: number;
  /** Start of every hole that was large enough, and the chosen one. */
  candidates: number[];
  chosen: number | null;
  /** Holes examined in order (next fit / first fit stop early). */
  examined: number[];
  blocks: Block[];
  freeTotal: number;
  largestHole: number;
  internal: number;
  /** A failed request although the free total would have been enough. */
  externalFrag?: boolean;
}

const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function allocate(initial: Block[], ops: AllocOp[], algo: FitAlgo, part: Partitioning): AllocStep[] {
  let blocks: Block[] = copy(initial).map((b) => ({ ...b, fixed: part === 'fixed' ? true : b.fixed }));
  let nextFrom = 0;
  const steps: AllocStep[] = [];
  const stats = () => {
    const holes = blocks.filter((b) => b.owner === null);
    return {
      freeTotal: holes.reduce((a, b) => a + b.size, 0),
      largestHole: Math.max(0, ...holes.map((b) => b.size)),
      internal: blocks.reduce((a, b) => a + (b.used !== undefined ? b.size - b.used : 0), 0),
    };
  };
  const merge = () => {
    const out: Block[] = [];
    for (const b of blocks) {
      const last = out[out.length - 1];
      if (last && last.owner === null && b.owner === null && !last.fixed && !b.fixed) last.size += b.size;
      else out.push({ ...b });
    }
    blocks = out;
  };

  for (const o of ops) {
    if (o.op === 'alloc') {
      const holes = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.owner === null);
      const fits = holes.filter((x) => x.b.size >= o.size);
      let pick: (typeof holes)[number] | undefined;
      let examined: number[] = [];
      if (algo === 'first') {
        for (const h of holes) {
          examined.push(h.b.start);
          if (h.b.size >= o.size) {
            pick = h;
            break;
          }
        }
      } else if (algo === 'next') {
        const order = [...holes.filter((h) => h.b.start >= nextFrom), ...holes.filter((h) => h.b.start < nextFrom)];
        for (const h of order) {
          examined.push(h.b.start);
          if (h.b.size >= o.size) {
            pick = h;
            break;
          }
        }
      } else {
        examined = holes.map((h) => h.b.start);
        pick = fits.reduce<(typeof holes)[number] | undefined>((a, h) => (!a ? h : algo === 'best' ? (h.b.size < a.b.size ? h : a) : h.b.size > a.b.size ? h : a), undefined);
      }
      const candidates = fits.map((h) => h.b.start);
      if (!pick) {
        const s = stats();
        steps.push({ kind: 'fail', p: o.p, size: o.size, candidates, chosen: null, examined, blocks: copy(blocks), ...s, externalFrag: s.freeTotal >= o.size });
        continue;
      }
      const hole = pick.b;
      const chosen = hole.start;
      if (part === 'fixed') {
        hole.owner = o.p;
        hole.used = o.size;
        nextFrom = hole.start + hole.size;
      } else {
        const rest = hole.size - o.size;
        const placed: Block = { start: hole.start, size: o.size, owner: o.p };
        blocks.splice(pick.i, 1, placed, ...(rest > 0 ? [{ start: hole.start + o.size, size: rest, owner: null }] : []));
        nextFrom = hole.start + o.size;
      }
      steps.push({ kind: 'alloc', p: o.p, size: o.size, candidates, chosen, examined, blocks: copy(blocks), ...stats() });
    } else if (o.op === 'free') {
      for (const b of blocks)
        if (b.owner === o.p) {
          b.owner = null;
          delete b.used;
        }
      merge();
      steps.push({ kind: 'free', p: o.p, candidates: [], chosen: null, examined: [], blocks: copy(blocks), ...stats() });
    } else {
      // Compaction: slide owned blocks down, leaving one hole at the end (fixed partitions cannot move).
      if (part === 'variable') {
        let at = 0;
        const owned = blocks.filter((b) => b.owner !== null).map((b) => ({ ...b }));
        for (const b of owned) {
          b.start = at;
          at += b.size;
        }
        const end = blocks.reduce((a, b) => Math.max(a, b.start + b.size), 0);
        blocks = [...owned, ...(end > at ? [{ start: at, size: end - at, owner: null }] : [])];
      }
      steps.push({ kind: 'compact', candidates: [], chosen: null, examined: [], blocks: copy(blocks), ...stats() });
    }
  }
  return steps;
}

/** Silberschatz exercise: holes of 100, 500, 200, 300, 600 KB, separated by used memory. */
export function silberschatzHoles(): Block[] {
  const sizes = [100, 500, 200, 300, 600];
  const out: Block[] = [{ start: 0, size: 100, owner: 'OS' }];
  let at = 100;
  sizes.forEach((s, i) => {
    out.push({ start: at, size: s, owner: null });
    at += s;
    if (i < sizes.length - 1) {
      out.push({ start: at, size: 50, owner: 'used' });
      at += 50;
    }
  });
  return out;
}
