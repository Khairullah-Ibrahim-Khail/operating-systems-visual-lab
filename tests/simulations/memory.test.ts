import { describe, expect, it } from 'vitest';
import { BELADY_REFS, SILBERSCHATZ_REFS, replace } from '@/simulations/memory/replacement';
import { translate } from '@/simulations/memory/translation';

const faults = (refs: number[], n: number, a: Parameters<typeof replace>[2]) => replace(refs, n, a).at(-1)!.faults;

describe('page replacement (Silberschatz §10.4, 3 frames)', () => {
  it('FIFO: 15 faults', () => expect(faults(SILBERSCHATZ_REFS, 3, 'fifo')).toBe(15));
  it('OPT: 9 faults', () => expect(faults(SILBERSCHATZ_REFS, 3, 'opt')).toBe(9));
  it('LRU: 12 faults', () => expect(faults(SILBERSCHATZ_REFS, 3, 'lru')).toBe(12));
  it('FIFO frames after reference 4 match the textbook figure', () => {
    const st = replace(SILBERSCHATZ_REFS, 3, 'fifo');
    expect(st[3].frames).toEqual([2, 0, 1]);
    expect(st[3].victim).toBe(7);
  });
  it('Clock never faults more than FIFO here, and OPT is the minimum', () => {
    const c = faults(SILBERSCHATZ_REFS, 3, 'clock');
    expect(c).toBeGreaterThanOrEqual(9);
    expect(c).toBeLessThanOrEqual(15);
    for (const a of ['fifo', 'lru', 'clock', 'lfu', 'mfu'] as const) expect(faults(SILBERSCHATZ_REFS, 3, a)).toBeGreaterThanOrEqual(9);
  });
  it("Belady's anomaly: FIFO has 9 faults with 3 frames and 10 with 4; LRU does not get worse", () => {
    expect(faults(BELADY_REFS, 3, 'fifo')).toBe(9);
    expect(faults(BELADY_REFS, 4, 'fifo')).toBe(10);
    expect(faults(BELADY_REFS, 4, 'lru')).toBeLessThanOrEqual(faults(BELADY_REFS, 3, 'lru'));
  });
});

describe('address translation with a TLB', () => {
  const cfg = { pageSize: 4096, frames: 3, tlbSize: 2 };
  it('splits the address, faults on first use, then hits in the TLB', () => {
    const st = translate([0x1234, 0x1ff0], cfg);
    expect(st[0]).toMatchObject({ kind: 'split', page: 1, offset: 0x234 });
    expect(st.map((s) => s.kind)).toEqual(['split', 'tlbMiss', 'fault', 'load', 'physical', 'split', 'tlbHit', 'physical']);
    expect(st[4].pa).toBe(0x0234); // page 1 loaded into frame 0
    expect(st.at(-1)!.stats).toEqual({ accesses: 2, tlbHits: 1, faults: 1 });
  });
  it('evicts the least recently used page when memory is full', () => {
    const st = translate([0x0000, 0x1000, 0x2000, 0x0004, 0x3000], cfg);
    const ev = st.find((s) => s.kind === 'evict')!;
    expect(ev.victim).toBe(1); // page 0 was used again, so page 1 is the least recently used
    expect(st.at(-1)!.pageTable[1].valid).toBe(false);
  });
});
