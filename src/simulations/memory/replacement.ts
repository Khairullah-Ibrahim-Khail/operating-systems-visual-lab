/**
 * Page replacement on a reference string (Silberschatz §10.4). Every reference is a hit (page
 * already in a frame) or a fault (page loaded; a victim is evicted when all frames are full).
 *   FIFO   — evict the page that was loaded first
 *   OPT    — evict the page used furthest in the future (or never again)
 *   LRU    — evict the page whose last use is oldest
 *   Clock  — second chance: a hand sweeps the frames; a page with reference bit 1 gets the bit
 *            cleared and is skipped; the first page with bit 0 is evicted
 *   LFU / MFU — evict the least / most frequently used page (ties: FIFO order)
 */

export type ReplAlgo = 'fifo' | 'opt' | 'lru' | 'clock' | 'lfu' | 'mfu';

export interface ReplStep {
  /** Position in the reference string. */
  t: number;
  page: number;
  hit: boolean;
  /** Frame that received the page (fault) or held it (hit). */
  frame: number;
  /** Page evicted, if any. */
  victim: number | null;
  /** Frames after this reference (null = empty). */
  frames: Array<number | null>;
  /** Per-frame data the algorithm used: load time, last use, next use, reference bit, count. */
  meta: Array<{ loaded: number; lastUse: number; nextUse: number | null; ref: 0 | 1; count: number } | null>;
  /** Clock hand position after the step. */
  hand: number;
  faults: number;
}

export function replace(refs: number[], nFrames: number, algo: ReplAlgo): ReplStep[] {
  const frames: Array<number | null> = Array.from({ length: nFrames }, () => null);
  const loaded: number[] = Array(nFrames).fill(-1);
  const lastUse: number[] = Array(nFrames).fill(-1);
  const ref: Array<0 | 1> = Array(nFrames).fill(0);
  const count: number[] = Array(nFrames).fill(0);
  let hand = 0;
  let faults = 0;
  const steps: ReplStep[] = [];
  const nextUse = (page: number, t: number) => {
    const k = refs.indexOf(page, t + 1);
    return k < 0 ? null : k;
  };
  refs.forEach((page, t) => {
    let f = frames.indexOf(page);
    let victim: number | null = null;
    const hit = f >= 0;
    if (hit) {
      lastUse[f] = t;
      ref[f] = 1;
      count[f]++;
    } else {
      faults++;
      f = frames.indexOf(null);
      if (f < 0) {
        const idx = frames.map((_, i) => i);
        if (algo === 'fifo') f = idx.reduce((a, b) => (loaded[b] < loaded[a] ? b : a));
        else if (algo === 'lru') f = idx.reduce((a, b) => (lastUse[b] < lastUse[a] ? b : a));
        else if (algo === 'opt') {
          // Never used again counts as infinitely far; ties: the earliest loaded.
          const far = (i: number) => nextUse(frames[i]!, t) ?? Infinity;
          f = idx.reduce((a, b) => (far(b) > far(a) || (far(b) === far(a) && loaded[b] < loaded[a]) ? b : a));
        } else if (algo === 'lfu' || algo === 'mfu') {
          const better = (b: number, a: number) => (algo === 'lfu' ? count[b] < count[a] : count[b] > count[a]) || (count[b] === count[a] && loaded[b] < loaded[a]);
          f = idx.reduce((a, b) => (better(b, a) ? b : a));
        } else {
          // Clock: skip (and clear) pages with the reference bit set.
          while (ref[hand] === 1) {
            ref[hand] = 0;
            hand = (hand + 1) % nFrames;
          }
          f = hand;
          hand = (hand + 1) % nFrames;
        }
        victim = frames[f];
      } else if (algo === 'clock') hand = (f + 1) % nFrames;
      frames[f] = page;
      loaded[f] = t;
      lastUse[f] = t;
      // A newly loaded page starts with its reference bit set (it was just used).
      ref[f] = 1;
      count[f] = 1;
    }
    steps.push({
      t,
      page,
      hit,
      frame: f,
      victim,
      frames: [...frames],
      meta: frames.map((p, i) => (p === null ? null : { loaded: loaded[i], lastUse: lastUse[i], nextUse: nextUse(p, t), ref: ref[i], count: count[i] })),
      hand,
      faults,
    });
  });
  return steps;
}

/** Silberschatz Fig. 10.12: the reference string used for FIFO, OPT and LRU. */
export const SILBERSCHATZ_REFS = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];
/** Belady's anomaly: FIFO has more faults with 4 frames than with 3. */
export const BELADY_REFS = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];
