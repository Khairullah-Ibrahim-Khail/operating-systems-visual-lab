import { describe, expect, it } from 'vitest';
import { allocate, silberschatzHoles, type AllocOp } from '@/simulations/memory/allocation';

const REQS: AllocOp[] = [
  { op: 'alloc', p: 'P1', size: 212 },
  { op: 'alloc', p: 'P2', size: 417 },
  { op: 'alloc', p: 'P3', size: 112 },
  { op: 'alloc', p: 'P4', size: 426 },
];
/** Size of the hole each request went into (before splitting), or null. */
const holeSizes = (algo: Parameters<typeof allocate>[2]) => {
  const before = silberschatzHoles();
  const st = allocate(before, REQS, algo, 'variable');
  let blocks = before;
  return st.map((s) => {
    const h = s.chosen === null ? null : blocks.find((b) => b.start === s.chosen && b.owner === null)!.size;
    blocks = s.blocks;
    return h;
  });
};

describe('contiguous allocation (Silberschatz exercise: holes 100, 500, 200, 300, 600)', () => {
  it('first fit: 212→500, 417→600, 112→288 (rest of 500), 426 must wait', () => expect(holeSizes('first')).toEqual([500, 600, 288, null]));
  it('best fit: 212→300, 417→500, 112→200, 426→600', () => expect(holeSizes('best')).toEqual([300, 500, 200, 600]));
  it('worst fit: 212→600, 417→500, 112→388, 426 must wait', () => expect(holeSizes('worst')).toEqual([600, 500, 388, null]));
  // Next fit resumes where 417 was placed: the 183 KB rest of the 600 hole comes first, and 112 fits.
  it('next fit continues after the last placement: 112→183', () => expect(holeSizes('next')).toEqual([500, 600, 183, null]));
  it('a failed request with enough total free memory is external fragmentation', () => {
    const st = allocate(silberschatzHoles(), REQS, 'first', 'variable');
    expect(st[3]).toMatchObject({ kind: 'fail', externalFrag: true });
    expect(st[3].largestHole).toBeLessThan(426);
  });
  it('compaction makes one hole that fits the request', () => {
    const st = allocate(silberschatzHoles(), [...REQS, { op: 'compact' }, { op: 'alloc', p: 'P4', size: 426 }], 'first', 'variable');
    expect(st[4].blocks.filter((b) => b.owner === null)).toHaveLength(1);
    expect(st[5].kind).toBe('alloc');
  });
  it('freeing merges neighbouring holes', () => {
    const mem = [{ start: 0, size: 300, owner: null }];
    const st = allocate(mem, [{ op: 'alloc', p: 'A', size: 100 }, { op: 'alloc', p: 'B', size: 100 }, { op: 'free', p: 'A' }, { op: 'free', p: 'B' }], 'first', 'variable');
    expect(st.at(-1)!.blocks).toEqual([{ start: 0, size: 300, owner: null }]);
  });
  it('fixed partitions waste the rest of the partition (internal fragmentation)', () => {
    const st = allocate(silberschatzHoles(), REQS.slice(0, 1), 'best', 'fixed');
    expect(st[0].internal).toBe(300 - 212);
  });
});
