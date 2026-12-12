import { describe, expect, it } from 'vitest';
import { oneTlbChange } from '../../src/visualizations/three/TranslationMachine3D';

// The 3D TLB animates a step only when it is one real TLB operation of the engine; anything else
// (a jump to another step, the first draw) is drawn in place without movement.
describe('oneTlbChange', () => {
  it('accepts a fill into an empty or a part-full TLB', () => {
    expect(oneTlbChange([], [1])).toBe(true);
    expect(oneTlbChange([1], [2, 1])).toBe(true);
  });
  it('accepts a fill into a full TLB that pushes out the least recently used entry', () => {
    expect(oneTlbChange([1, 2, 3, 4], [5, 1, 2, 3])).toBe(true);
  });
  it('accepts a hit that moves its entry to the front', () => {
    expect(oneTlbChange([4, 1, 2, 3], [2, 4, 1, 3])).toBe(true);
    expect(oneTlbChange([1, 2, 3], [2, 1, 3])).toBe(true);
  });
  it('accepts one invalidated entry', () => {
    expect(oneTlbChange([1, 2, 3], [1, 3])).toBe(true);
  });
  it('rejects no change and any change that is not one operation', () => {
    expect(oneTlbChange([1, 2], [1, 2])).toBe(false);
    expect(oneTlbChange([1, 2, 3], [3, 2, 1])).toBe(false);
    expect(oneTlbChange([], [1, 2])).toBe(false);
    expect(oneTlbChange([1, 2, 3], [5, 6, 1])).toBe(false);
    expect(oneTlbChange([1, 2, 3], [3])).toBe(false);
  });
});
