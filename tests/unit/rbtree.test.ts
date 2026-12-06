import { describe, expect, it } from 'vitest';
import { RbTree } from '@/simulations/cpu-scheduling/rbtree';
import { createRng } from '@/shared/utilities/random';

describe('red-black tree (Linux runqueue structure)', () => {
  it('keeps keys in order and the leftmost node is the smallest key', () => {
    const t = new RbTree();
    [5, 3, 8, 1, 4, 7, 9, 2, 6].forEach((k, i) => t.insert(`T${k}`, k, i));
    expect(t.inOrder()).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']);
    expect(t.leftmost()).toBe('T1');
    expect(t.validate()).toBe(true);
  });

  it('breaks equal keys by the tiebreak value', () => {
    const t = new RbTree();
    t.insert('B', 2, 1);
    t.insert('A', 2, 0);
    expect(t.inOrder()).toEqual(['A', 'B']);
  });

  it('stays a valid red-black tree through thousands of random inserts and deletes', () => {
    const rng = createRng(42);
    const t = new RbTree();
    const live = new Map<string, number>();
    for (let i = 0; i < 4000; i++) {
      const id = `T${rng.int(0, 60)}`;
      if (live.has(id) && rng.next() < 0.5) {
        t.delete(id);
        live.delete(id);
      } else {
        const k = rng.int(0, 1000);
        t.insert(id, k, i);
        live.set(id, k);
      }
      expect(t.validate()).toBe(true);
      expect(t.size).toBe(live.size);
    }
    const sorted = [...live.entries()].sort((a, b) => a[1] - b[1]);
    expect(t.inOrder().map((id) => live.get(id))).toEqual(sorted.map(([, k]) => k));
  });
});
