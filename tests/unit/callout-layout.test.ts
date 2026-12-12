import { describe, expect, it } from 'vitest';
import { balanceSides, columnCapacity, layoutCallouts, type Anchor } from '@/visualizations/sheet/calloutLayout';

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

describe('balanceSides', () => {
  const right = (id: string, x: number, y: number) => ({ id, x, y, side: 'right' as const });
  it('moves extra labels from a full column to the one with room, nearest parts first', () => {
    const a = [right('a', 500, 10), right('b', 300, 20), right('c', 400, 30), right('d', 600, 40)];
    const out = balanceSides(a, 3);
    expect(out.filter((x) => x.side === 'right')).toHaveLength(3);
    // b has the smallest x, so it is nearest the left column.
    expect(out.find((x) => x.id === 'b')!.side).toBe('left');
  });
  it('leaves the sides alone when they fit, and never overfills the other column', () => {
    const a = [right('a', 500, 10), right('b', 300, 20)];
    expect(balanceSides(a, 3).every((x) => x.side === 'right')).toBe(true);
    const full = [...[1, 2].map((i) => ({ id: 'l' + i, x: 10, y: i, side: 'left' as const })), ...[1, 2, 3, 4].map((i) => right('r' + i, 400 + i, i))];
    const out = balanceSides(full, 2);
    expect(out.filter((x) => x.side === 'left')).toHaveLength(2);
  });
  it('labels placed after balancing never overlap when both columns have room', () => {
    const many = Array.from({ length: 15 }, (_, i) => right('p' + i, 300 + i * 10, 300 + i * 4));
    const height = 520;
    const top = 300;
    const cap = columnCapacity(height, 24, 8, top + 8);
    expect(cap * 2).toBeGreaterThanOrEqual(15);
    const placed = layoutCallouts(balanceSides(many, cap), height, 800, 24, 8, top + 8);
    for (const side of ['left', 'right'] as const) {
      const ys = placed.filter((p) => p.side === side).map((p) => p.y).sort((x, y) => x - y);
      for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(24 - 1e-9);
    }
  });
});
