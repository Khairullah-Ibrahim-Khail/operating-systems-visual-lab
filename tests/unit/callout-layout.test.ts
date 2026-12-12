import { describe, expect, it } from 'vitest';
import { layoutCallouts, type Anchor } from '@/visualizations/sheet/calloutLayout';

const W = 800;
const H = 500;
const ROW = 22;

function check(anchors: Anchor[]) {
  const placed = layoutCallouts(anchors, H, W, ROW);
  expect(placed).toHaveLength(anchors.length);
  for (const side of ['left', 'right'] as const) {
    const ys = placed.filter((p) => p.side === side).map((p) => p.y).sort((a, b) => a - b);
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(H);
    }
    // Labels on one side never overlap (spacing shrinks only when the column is full).
    const n = ys.length;
    const minGap = n > 1 ? Math.min(ROW, (H - 16 - ROW) / (n - 1)) : ROW;
    for (let i = 1; i < n; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(minGap - 1e-9);
  }
  return placed;
}

describe('callout layout', () => {
  it('keeps a lone callout at the height of its part, on the nearer side', () => {
    const [p] = check([{ id: 'a', x: 100, y: 240 }]);
    expect(p).toEqual({ id: 'a', side: 'left', y: 240 });
  });
  it('separates parts that sit at the same height', () => {
    check([
      { id: 'a', x: 600, y: 200 },
      { id: 'b', x: 620, y: 200 },
      { id: 'c', x: 640, y: 201 },
    ]);
  });
  it('keeps labels inside the view at the edges', () => {
    const placed = check([
      { id: 'top', x: 10, y: -50 },
      { id: 'bottom', x: 10, y: 900 },
    ]);
    expect(placed.find((p) => p.id === 'top')!.y).toBeGreaterThan(0);
    expect(placed.find((p) => p.id === 'bottom')!.y).toBeLessThan(H);
  });
  it('fits a crowded column by tightening the spacing, still without overlap', () => {
    check(Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, x: 700, y: 250 })));
  });
  it('respects a preferred side', () => {
    const [p] = check([{ id: 'a', x: 10, y: 100, side: 'right' }]);
    expect(p.side).toBe('right');
  });
});
