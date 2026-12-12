import { describe, expect, it } from 'vitest';
import {
  MP_DEFAULT,
  MP_NS,
  MP_PROGRAMS,
  initialAlloc,
  runThrashing,
  thrashingCurve,
  validateThrash,
  type ThrashSetup,
} from '@/simulations/memory/thrashing';

const setup = (over: Partial<ThrashSetup>): ThrashSetup => ({ ...MP_DEFAULT, programs: MP_PROGRAMS.slice(0, 1), ...over });

describe('frame allocation (Silberschatz §10.5.2)', () => {
  it('equal: 93 frames among 5 programs gives 18 each (3 left over)', () => {
    expect(initialAlloc('equal', [1, 1, 1, 1, 1], 93)).toEqual([18, 18, 18, 18, 18]);
  });
  it('proportional: 62 frames, sizes 10 and 127 → 4 and 57', () => {
    // 10/137 × 62 = 4.53 → 4;  127/137 × 62 = 57.47 → 57
    expect(initialAlloc('proportional', [10, 127], 62)).toEqual([4, 57]);
  });
  it('global and working-set policies give no fixed share', () => {
    expect(initialAlloc('global', [5, 5], 8)).toEqual([null, null]);
    expect(initialAlloc('ws', [5, 5], 8)).toEqual([null, null]);
  });
});

describe('timing, by hand', () => {
  it('one program, refs 0 1 0 1, two frames', () => {
    // One reference = 20 µs of work. fault 0: 0 → 0.4 µs, SSD 0.4 → 80.4; idle; hit 0: 80.4 → 100.4;
    // fault 1: 100.4 → 100.8, SSD → 180.8; idle; hits 1, 0, 1: → 240.8 µs.
    const r = runThrashing(setup({ programs: [{ size: 2, refs: [0, 1, 0, 1] }], frames: 2 }));
    expect(r.total).toBe(240_800);
    expect(r.faults).toBe(2);
    // busy = 2 × 0.4 + 4 × 20 = 80.8 µs
    expect(r.util).toBeCloseTo(80_800 / 240_800, 12);
    expect(r.steps.map((s) => s.kind)).toEqual([
      'switch', 'fault', 'readStart', 'idle', 'readDone', 'switch', 'run',
      'fault', 'readStart', 'idle', 'readDone', 'switch', 'run', 'run', 'run', 'done',
    ]);
  });

  it('two programs: the second waits in the SSD queue, the CPU idles', () => {
    // P0 fault 0 → 0.4, SSD 0.4 → 80.4. P1 fault → 0.8, queued. Idle 0.8 → 80.4.
    // P0 ready, SSD starts P1: 80.4 → 160.4. P0 hits 80.4 → 120.4, done. Idle → 160.4. P1 hits → 200.4.
    const r = runThrashing(
      setup({ programs: [{ size: 1, refs: [0, 0] }, { size: 1, refs: [0, 0] }], frames: 2 }),
    );
    expect(r.total).toBe(200_400);
    const idle = r.steps.filter((s) => s.kind === 'idle');
    expect(idle.map((s) => [s.t, s.dur])).toEqual([[800, 79_600], [120_400, 40_000]]);
    const queued = r.steps.find((s) => s.kind === 'fault' && s.prog === 1)!;
    expect(queued.state.ssdQueue).toEqual([1]);
    expect(queued.state.ssd?.prog).toBe(0);
  });

  it('prepaging brings page + 1 in the same read, so the next reference hits', () => {
    const prog = { size: 2, refs: [0, 1] };
    const off = runThrashing(setup({ programs: [prog], frames: 2 }));
    const on = runThrashing(setup({ programs: [prog], frames: 2, prepage: true }));
    expect(off.faults).toBe(2);
    expect(on.faults).toBe(1);
    // one read of 2 pages: 0.4 + 80 + 1.2 + 2 hits = 83.6 µs
    expect(on.total).toBe(MP_NS.fault + MP_NS.read + MP_NS.extraPage + 2 * MP_NS.hit);
  });
});

describe('replacement', () => {
  it('global LRU: the victim is the least recently used page in all of RAM, often another program’s', () => {
    const r = runThrashing(setup({ programs: MP_PROGRAMS.slice(0, 6), policy: 'global' }));
    let other = 0;
    r.steps.forEach((s, i) => {
      if (s.kind !== 'fault' || !s.victim) return;
      const before = r.steps[i - 1].state.frames;
      const live = before.filter((f) => f && !f.loading);
      const oldest = Math.min(...live.map((f) => f!.last));
      const v = before[s.frame!]!;
      expect(v).toMatchObject({ prog: s.victim.prog, page: s.victim.page });
      expect(v.last).toBe(oldest);
      if (s.victim.prog !== s.prog) other++;
    });
    // Six programs taking turns: each one's own page is always the oldest, and every reference faults.
    expect(other).toBe(0);
    expect(r.faults).toBe(r.steps.at(-1)!.state.stats.hits);
  });

  it('global takes another program’s page when that one is older; local never does', () => {
    // 3 frames. P0 faults 0 (frame 0); P1 faults 0 (frame 1, queued). At 80.4 µs P0 uses page 0,
    // then at 100.4 µs faults 1 into free frame 2. At 160.4 µs P1 uses its page 0, then at 180.4 µs
    // faults page 1: the oldest page not being loaded is P0's page 0 (last used at 80.4 µs).
    const programs = [{ size: 2, refs: [0, 1] }, { size: 3, refs: [0, 1] }];
    const g = runThrashing(setup({ programs, frames: 3, policy: 'global' }));
    const fg = g.steps.find((s) => s.kind === 'fault' && s.prog === 1 && s.page === 1)!;
    expect(fg.t).toBe(180_400);
    expect(fg.victim).toEqual({ prog: 0, page: 0 });
    expect(fg.frame).toBe(0);
    const l = runThrashing(setup({ programs, frames: 3, policy: 'equal' }));
    const fl = l.steps.find((s) => s.kind === 'fault' && s.prog === 1 && s.page === 1)!;
    expect(fl.victim).toEqual({ prog: 1, page: 0 });
  });

  it('local (equal) replacement never takes another program’s frames', () => {
    const r = runThrashing(setup({ programs: MP_PROGRAMS.slice(0, 4), policy: 'equal' }));
    for (const s of r.steps) {
      if (s.kind === 'fault' && s.victim) expect(s.victim.prog).toBe(s.prog);
      s.state.progs.forEach((p) => expect(p.resident).toBeLessThanOrEqual(p.alloc!));
    }
  });
});

describe('thrashing', () => {
  it('global: CPU use rises with more programs, then collapses', () => {
    const c = thrashingCurve({ ...MP_DEFAULT, policy: 'global' });
    const peak = Math.max(...c);
    expect(peak).toBeGreaterThan(c[0]);
    expect(c.at(-1)!).toBeLessThan(peak * 0.6);
  });

  it('the collapse comes exactly when the working sets stop fitting: 4 × 3 pages fit 12 frames, 5 × 3 do not', () => {
    const c = thrashingCurve({ ...MP_DEFAULT, frames: 12, policy: 'equal' });
    expect(c[3]).toBeGreaterThan(0.8);
    expect(c[4]).toBeLessThan(0.4);
  });

  it('working-set load control suspends a program and keeps CPU use higher', () => {
    const g = thrashingCurve({ ...MP_DEFAULT, policy: 'global' });
    const ws = thrashingCurve({ ...MP_DEFAULT, policy: 'ws' });
    expect(ws.at(-1)!).toBeGreaterThan(g.at(-1)!);
    const r = runThrashing(setup({ programs: MP_PROGRAMS, policy: 'ws' }));
    expect(r.steps.some((s) => s.kind === 'suspend')).toBe(true);
    expect(r.steps.some((s) => s.kind === 'resume')).toBe(true);
  });

  it('working set: a program never keeps a page it has not used in its last Δ references', () => {
    const r = runThrashing(setup({ programs: MP_PROGRAMS.slice(0, 3), policy: 'ws' }));
    for (const s of r.steps)
      s.state.frames.forEach((f) => {
        if (f && !f.loading && s.state.progs[f.prog].state !== 'suspended')
          expect(s.state.progs[f.prog].ws).toContain(f.page);
      });
  });

  it('PFF gives frames to a program that faults often', () => {
    const r = runThrashing(setup({ programs: MP_PROGRAMS.slice(0, 3), policy: 'pff', frames: 12 }));
    expect(r.steps.some((s) => s.kind === 'grow')).toBe(true);
    for (const s of r.steps) expect(s.state.progs.reduce((a, p) => a + (p.alloc ?? 0), 0)).toBeLessThanOrEqual(12);
  });
});

describe('invariants', () => {
  for (const policy of ['global', 'equal', 'proportional', 'ws', 'pff'] as const)
    it(`${policy}: time never goes back, a page is in at most one frame, busy + idle = total`, () => {
      const r = runThrashing(setup({ programs: MP_PROGRAMS.slice(0, 6), policy, prepage: policy === 'global' }));
      let last = 0;
      for (const s of r.steps) {
        expect(s.t).toBeGreaterThanOrEqual(last);
        last = s.t;
        const keys = s.state.frames.filter(Boolean).map((f) => `${f!.prog}:${f!.page}`);
        expect(new Set(keys).size).toBe(keys.length);
      }
      const end = r.steps.at(-1)!.state.stats;
      expect(end.busy + end.idle).toBe(r.total);
      // A fault retries the same reference, so every reference ends as one hit.
      expect(end.hits).toBe(MP_PROGRAMS.slice(0, 6).reduce((a, p) => a + p.refs.length, 0));
    });

  it('is deterministic', () => {
    const a = runThrashing(setup({ programs: MP_PROGRAMS, policy: 'pff' }));
    const b = runThrashing(setup({ programs: MP_PROGRAMS, policy: 'pff' }));
    expect(a).toEqual(b);
  });

  it('rejects bad setups', () => {
    expect(validateThrash(setup({ frames: 0 })).length).toBeGreaterThan(0);
    expect(validateThrash(setup({ programs: [{ size: 2, refs: [0, 5] }] })).length).toBeGreaterThan(0);
    expect(() => runThrashing(setup({ pffLow: 0.5, pffHigh: 0.2 }))).toThrow();
  });
});
