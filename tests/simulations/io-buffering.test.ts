import { describe, expect, it } from 'vitest';
import { BUF_MODES, bufTotals, planBuffering, runBuffering } from '@/simulations/io/buffering';

// Hand-worked, T = 100 µs (SSD read), M = 20 µs (copy to the program), C = 80 µs (process), 4 blocks.
//  Direct:  4 × (100 + 80) = 720.
//  Single:  read 0–100, copy 100–120, read b1 120–220 while b0 is processed 120–200; copy b1 220–240 …
//           = T + M + 3 × (max(T, C) + M) + C = 100 + 20 + 3 × 120 + 80 = 560.
//  Double:  reads back to back 0–400; copy b3 400–420, process 420–500 = N·T + M + C = 500.
//  Cached:  4 × (20 + 80) = 400, no SSD read.
describe('buffering and caching', () => {
  it('totals match the hand calculation', () => {
    expect(bufTotals('direct', 4).total).toBe(720);
    expect(bufTotals('single', 4).total).toBe(560);
    expect(bufTotals('double', 4).total).toBe(500);
    expect(bufTotals('cached', 4).total).toBe(400);
    expect(bufTotals('cached', 4).ssdReads).toBe(0);
    expect(bufTotals('direct', 4).copies).toBe(0);
  });

  it('single buffer: the next read waits for the copy out; double: the SSD never stops', () => {
    expect(planBuffering('single', 4).map((p) => p.read!.from)).toEqual([0, 120, 240, 360]);
    expect(planBuffering('double', 4).map((p) => p.read!.from)).toEqual([0, 100, 200, 300]);
    expect(planBuffering('double', 4).map((p) => p.buf)).toEqual([0, 1, 0, 1]);
    // Double: the SSD is busy the whole 400 µs it is needed.
    expect(bufTotals('double', 4).ssdBusy).toBe(400);
  });

  it('circular buffer: four buffers used in turn; with steady speeds it is no faster than double', () => {
    // 6 blocks: the SSD reads back to back (6 × 100 = 600), then the last copy and compute: 600 + 20 + 80 = 700.
    expect(planBuffering('circular', 6).map((p) => p.buf)).toEqual([0, 1, 2, 3, 0, 1]);
    expect(planBuffering('circular', 6).map((p) => p.read!.from)).toEqual([0, 100, 200, 300, 400, 500]);
    expect(bufTotals('circular', 6).total).toBe(700);
    expect(bufTotals('double', 6).total).toBe(700);
    const s = runBuffering('circular', 6).filter((x) => x.t <= 350).pop()!.state;
    // Block 0 copied 100–120, block 1 copied 200–220, block 2 copied 300–320: all buffers free again except b3 (arriving 300–400).
    expect(s.bufs.map((x) => x.b)).toEqual([null, null, null, 3]);
    expect(s.bufs[3].filling).toBe(true);
  });

  it('the state at a moment: double buffering, t = 150 µs', () => {
    const s = runBuffering('double', 4).filter((x) => x.t <= 150).pop()!.state;
    // At 120 the program started processing b0 (copied 100–120); b1 is arriving in buffer 1 (100–200).
    expect(s.cpu).toEqual({ what: 'compute', b: 0 });
    expect(s.ssd).toEqual({ b: 1, buf: 1 });
    expect(s.bufs).toEqual([{ b: null, filling: false }, { b: 1, filling: true }]);
    expect(s.user).toBe(0);
  });

  it('the program waits only when data is late', () => {
    const waits = (m: 'single' | 'double') => runBuffering(m, 4).filter((x) => x.kind === 'wait').map((x) => [x.t, x.us]);
    // Single: at 0 (the first read, 100 µs), then 200→220, 320→340, 440→460 (20 µs each, waiting for a read).
    expect(waits('single')).toEqual([[0, 120 - 20], [200, 20], [320, 20], [440, 20]]);
    // Double: only the first block.
    expect(waits('double')).toEqual([[0, 100]]);
  });

  it('invariants: each block is read, copied and processed once, in order, and time never goes back', () => {
    for (const mode of BUF_MODES)
      for (const n of [1, 3, 6]) {
        const steps = runBuffering(mode, n);
        for (let i = 1; i < steps.length; i++) expect(steps[i].t).toBeGreaterThanOrEqual(steps[i - 1].t);
        expect(steps.filter((s) => s.kind === 'compute').map((s) => s.b)).toEqual(Array.from({ length: n }, (_, i) => i));
        const last = steps[steps.length - 1].state;
        expect(last.processed).toBe(n);
        expect(last.ssdReads).toBe(mode === 'cached' ? 0 : n);
        // A kernel buffer never holds two blocks, and the CPU does one thing at a time.
        const plans = planBuffering(mode, n);
        for (let i = 1; i < n; i++) expect(plans[i].compute.from).toBeGreaterThanOrEqual(plans[i - 1].compute.to);
        expect(runBuffering(mode, n)).toEqual(steps);
      }
    expect(() => runBuffering('double', 0)).toThrow();
    expect(() => runBuffering('double', 7)).toThrow();
  });
});
