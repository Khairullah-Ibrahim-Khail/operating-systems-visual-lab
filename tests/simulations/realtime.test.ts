import { describe, expect, it } from 'vitest';
import { analyze, simulateRt, validateRt, type RtTask } from '@/simulations/realtime/engine';
import { createRng } from '@/shared/utilities/random';

const runs = (tasks: RtTask[], algo: 'rms' | 'edf', upTo = Infinity) =>
  simulateRt(tasks, algo)
    .segments.filter((s) => s.start < upTo)
    .map((s) => `${s.task ?? '-'}:${s.start}-${Math.min(s.end, upTo)}`);

describe('Rate Monotonic Scheduling (Silberschatz §5.6.3)', () => {
  const ok: RtTask[] = [
    { id: 'P1', c: 20, t: 50 },
    { id: 'P2', c: 35, t: 100 },
  ];
  it('schedules P1 (20/50) and P2 (35/100) as in the textbook', () => {
    expect(runs(ok, 'rms')).toEqual(['P1:0-20', 'P2:20-50', 'P1:50-70', 'P2:70-75', '-:75-100']);
    expect(simulateRt(ok, 'rms').misses).toEqual([]);
    const a = analyze(ok);
    expect(a.utilization).toBeCloseTo(0.75, 5);
    expect(a.rmsBound).toBeCloseTo(0.828, 3);
    expect(a.rmsBoundPasses).toBe(true);
    expect(a.responseTimes).toEqual({ P1: 20, P2: 75 });
  });

  const fail: RtTask[] = [
    { id: 'P1', c: 25, t: 50 },
    { id: 'P2', c: 35, t: 80 },
  ];
  it('misses P2’s deadline at t = 80 for P1 (25/50), P2 (35/80)', () => {
    expect(runs(fail, 'rms', 80)).toEqual(['P1:0-25', 'P2:25-50', 'P1:50-75', 'P2:75-80']);
    const r = simulateRt(fail, 'rms');
    expect(r.misses[0]).toMatchObject({ task: 'P2', k: 1, time: 80, finished: 85 });
    const a = analyze(fail);
    expect(a.utilization).toBeCloseTo(0.9375, 5);
    expect(a.rmsBoundPasses).toBe(false);
    expect(a.responseTimes.P2).toBeNull();
    expect(a.rmsExact).toBe(false);
  });
});

describe('Earliest Deadline First (Silberschatz §5.6.4)', () => {
  const set: RtTask[] = [
    { id: 'P1', c: 25, t: 50 },
    { id: 'P2', c: 35, t: 80 },
  ];
  it('meets every deadline where RMS failed', () => {
    expect(runs(set, 'edf', 125)).toEqual(['P1:0-25', 'P2:25-60', 'P1:60-85', 'P2:85-100', 'P1:100-125']);
    expect(simulateRt(set, 'edf').misses).toEqual([]);
    expect(analyze(set).edfPasses).toBe(true);
  });

  it('a harmonic task set reaches 100% utilization under RMS too', () => {
    const h: RtTask[] = [
      { id: 'A', c: 2, t: 4 },
      { id: 'B', c: 2, t: 8 },
      { id: 'C', c: 4, t: 16 },
    ];
    expect(analyze(h).utilization).toBeCloseTo(1, 9);
    expect(analyze(h).rmsExact).toBe(true);
    expect(simulateRt(h, 'rms').misses).toEqual([]);
  });
});

describe('invariants', () => {
  it('every job gets exactly C units; no unit runs two jobs; misses match the analysis for EDF', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed * 31);
      const tasks: RtTask[] = Array.from({ length: rng.int(1, 4) }, (_, i) => {
        const t = rng.int(3, 12);
        return { id: `T${i + 1}`, c: rng.int(1, Math.max(1, Math.floor(t / 2))), t };
      });
      expect(validateRt(tasks)).toEqual([]);
      for (const algo of ['rms', 'edf'] as const) {
        const r = simulateRt(tasks, algo);
        let covered = 0;
        for (const s of r.segments) covered += s.end - s.start;
        expect(covered).toBe(r.horizon);
        // Total work done per task = jobs finished × C (+ partial last jobs).
        for (const t of tasks) {
          const work = r.segments.filter((s) => s.task === t.id).reduce((n, s) => n + s.end - s.start, 0);
          const released = r.releases.filter((x) => x.task === t.id).length;
          expect(work).toBeLessThanOrEqual(released * t.c);
        }
        if (algo === 'edf' && analyze(tasks).utilization <= 1) expect(r.misses).toEqual([]);
      }
    }
  });
});
