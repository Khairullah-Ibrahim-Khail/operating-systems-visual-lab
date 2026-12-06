import { describe, expect, it } from 'vitest';
import { simulateCpu } from '@/simulations/cpu-scheduling/engine';
import { validateCpuInput } from '@/simulations/cpu-scheduling/validate';
import { DEFAULT_CONFIG, OS_ALGORITHMS, weightOfNice, type CpuAlgorithm, type ProcessSpec, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';
import { createRng } from '@/shared/utilities/random';

const P = (id: string, arrival: number, bursts: number[], priority = 0): ProcessSpec => ({ id, arrival, burst: bursts[0], bursts: bursts.length > 1 ? bursts : undefined, priority, queue: 0 });
const cfg = (over: Partial<SchedulerConfig>): SchedulerConfig => ({ ...DEFAULT_CONFIG, ...over });
const ranUntil = (r: ReturnType<typeof simulateCpu>['result'], pid: string, t: number) =>
  r.gantt.filter((g) => g.kind === 'run' && g.pid === pid && g.start < t).reduce((n, g) => n + Math.min(g.end, t) - g.start, 0);

describe('Linux CFS', () => {
  it('shares the CPU in proportion to nice weights (nice 0 vs nice 5 ≈ 1024 : 335)', () => {
    const r = simulateCpu([P('A', 0, [80], 0), P('B', 0, [80], 5)], cfg({ algorithm: 'cfs' })).result;
    const firstDone = Math.min(...r.processes.map((p) => p.completion));
    const ratio = ranUntil(r, 'A', firstDone) / ranUntil(r, 'B', firstDone);
    expect(ratio).toBeGreaterThan(2.5);
    expect(ratio).toBeLessThan(3.7);
    expect(weightOfNice(0) / weightOfNice(5)).toBeCloseTo(3.06, 1);
  });

  it('keeps equal-weight tasks within one slice of each other', () => {
    const sim = simulateCpu([P('A', 0, [40]), P('B', 0, [40]), P('C', 0, [40])], cfg({ algorithm: 'cfs' }));
    for (const s of sim.trace) {
      if (!s.state.fair || s.time > 100) continue;
      const vr = Object.values(s.state.fair.vruntime);
      expect(Math.max(...vr) - Math.min(...vr)).toBeLessThanOrEqual(cfg({}).cfsLatency + 1);
    }
  });

  it('keeps the runqueue as a red-black tree whose order is the ready queue', () => {
    const sim = simulateCpu([P('A', 0, [9]), P('B', 1, [7], 3), P('C', 2, [5], -3)], cfg({ algorithm: 'cfs' }));
    for (const s of sim.trace) {
      const order: string[] = [];
      const walk = (n: typeof s.state.fair extends infer F ? (F extends { tree: infer T } ? T : never) : never) => {
        if (!n) return;
        walk(n.left);
        order.push(n.id);
        walk(n.right);
      };
      walk(s.state.fair!.tree);
      expect(order).toEqual(s.state.readyQueues[0]);
    }
  });
});

describe('Linux EEVDF', () => {
  it('shares the CPU in proportion to weights', () => {
    const r = simulateCpu([P('A', 0, [80], 0), P('B', 0, [80], 5)], cfg({ algorithm: 'eevdf' })).result;
    const firstDone = Math.min(...r.processes.map((p) => p.completion));
    const ratio = ranUntil(r, 'A', firstDone) / ranUntil(r, 'B', firstDone);
    expect(ratio).toBeGreaterThan(2.5);
    expect(ratio).toBeLessThan(3.7);
  });

  it('always runs an eligible task with the earliest deadline among eligible ones', () => {
    const sim = simulateCpu([P('A', 0, [12]), P('B', 0, [9], 2), P('C', 3, [6], -2), P('D', 5, [4])], cfg({ algorithm: 'eevdf' }));
    const selects = sim.trace.filter((s) => s.kind === 'select');
    expect(selects.length).toBeGreaterThan(3);
    for (const s of selects) expect(String(s.data.candidates)).not.toMatch(new RegExp(`(^|, )${s.data.pid}: vd [0-9.]+ ✗`));
  });
});

describe('Linux real-time policies', () => {
  it('SCHED_RR rotates equal priorities every quantum; lower priority waits', () => {
    const r = simulateCpu([P('A', 0, [4], 10), P('B', 0, [4], 10), P('C', 0, [2], 5)], cfg({ algorithm: 'linux-rr', quantum: 2 })).result;
    const runs = r.gantt.filter((g) => g.kind === 'run').map((g) => `${g.pid}:${g.start}-${g.end}`);
    expect(runs).toEqual(['A:0-2', 'B:2-4', 'A:4-6', 'B:6-8', 'C:8-10']);
  });

  it('SCHED_FIFO runs to completion among equals and is preempted by a higher priority', () => {
    const r = simulateCpu([P('A', 0, [4], 10), P('B', 0, [3], 10), P('H', 2, [1], 50)], cfg({ algorithm: 'linux-fifo' })).result;
    const runs = r.gantt.filter((g) => g.kind === 'run').map((g) => `${g.pid}:${g.start}-${g.end}`);
    expect(runs).toEqual(['A:0-2', 'H:2-3', 'A:3-5', 'B:5-8']);
  });
});

describe('Windows priority scheduler', () => {
  it('boosts a thread by 2 after its I/O completes and decays the boost at each quantum end', () => {
    const sim = simulateCpu([P('UI', 0, [1, 2, 6], 8), P('CALC', 0, [12], 8)], cfg({ algorithm: 'win-priority', quantum: 2 }));
    const wake = sim.trace.find((s) => s.kind === 'wake' && s.data.pid === 'UI')!;
    expect(wake.state.effectivePriority.UI).toBe(10);
    const later = sim.trace.find((s) => s.kind === 'timer' && s.data.pid === 'UI' && s.time > wake.time)!;
    expect(later.state.effectivePriority.UI).toBe(9);
  });

  it('a boosted thread preempts the equal-base thread that is running', () => {
    const sim = simulateCpu([P('UI', 0, [1, 2, 3], 8), P('CALC', 0, [12], 8)], cfg({ algorithm: 'win-priority', quantum: 6 }));
    expect(sim.trace.some((s) => s.kind === 'preempt' && s.data.pid === 'CALC' && s.data.by === 'UI')).toBe(true);
  });
});

describe('invariants for every Linux and Windows algorithm, with I/O', () => {
  // 'linux-trace' is replayed from a recording, never simulated (see trace-replay.test.ts).
  const ALGOS: CpuAlgorithm[] = [...OS_ALGORITHMS.linux, ...OS_ALGORITHMS.windows].filter((a) => a !== 'linux-trace');
  const prio = (a: CpuAlgorithm, rng: ReturnType<typeof createRng>) => (a === 'cfs' || a === 'eevdf' ? rng.int(-20, 19) : a === 'win-priority' ? rng.int(1, 31) : rng.int(1, 99));
  for (const algorithm of ALGOS) {
    it(algorithm, () => {
      for (let seed = 1; seed <= 40; seed++) {
        const rng = createRng(seed * 977 + algorithm.length);
        const ps = Array.from({ length: rng.int(1, 6) }, (_, i) => {
          const bursts = [rng.int(1, 8)];
          for (let j = rng.int(0, 2); j > 0; j--) bursts.push(rng.int(1, 4), rng.int(1, 6));
          return P(`P${i + 1}`, rng.int(0, 10), bursts, prio(algorithm, rng));
        });
        const c = cfg({ algorithm, quantum: 1 + (seed % 4), contextSwitch: seed % 2 });
        expect(validateCpuInput(ps, c).ok).toBe(true);
        const r = simulateCpu(ps, c).result;
        for (const p of ps) {
          const all = p.bursts ?? [p.burst];
          const cpu = all.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
          const runs = r.gantt.filter((g) => g.kind === 'run' && g.pid === p.id);
          expect(runs.reduce((n, g) => n + g.end - g.start, 0)).toBe(cpu);
          expect(runs[0].start).toBeGreaterThanOrEqual(p.arrival);
          const m = r.processes.find((x) => x.id === p.id)!;
          expect(m.completion).toBe(runs[runs.length - 1].end);
          expect(m.waiting).toBeGreaterThanOrEqual(0);
        }
      }
    });
  }
});

describe('ready queue display for priority-list schedulers', () => {
  it('shows the queue in dispatch order: highest priority first, FIFO within a level', () => {
    for (const algorithm of ['win-priority', 'linux-fifo', 'linux-rr'] as const) {
      const sim = simulateCpu([P('A', 0, [6], 8), P('B', 1, [5], 6), P('C', 2, [4], 8), P('D', 3, [3], 12)], cfg({ algorithm, quantum: 2 }));
      for (const s of sim.trace) {
        const q = s.state.readyQueues[0];
        for (let i = 1; i < q.length; i++) expect(s.state.effectivePriority[q[i - 1]]).toBeGreaterThanOrEqual(s.state.effectivePriority[q[i]]);
        if (s.kind === 'select') {
          const prev = sim.trace[sim.trace.indexOf(s) - 1];
          if (prev?.state.readyQueues[0].length) expect(String(s.data.pid)).toBe(prev.state.readyQueues[0][0]);
        }
      }
    }
  });
});

describe('Linux need_resched', () => {
  it('in Linux mode every switch away from a running task is first flagged with TIF_NEED_RESCHED', () => {
    for (const algorithm of ['cfs', 'eevdf', 'linux-rr', 'linux-fifo'] as const) {
      const sim = simulateCpu([P('A', 0, [9], 1), P('B', 1, [2, 2, 3], 5), P('C', 2, [6], 1)], cfg({ algorithm, quantum: 2 }));
      sim.trace.forEach((s, i) => {
        const leaves = (s.kind === 'timer' && s.data.action === 'requeue') || s.kind === 'preempt';
        if (leaves) {
          const prev = sim.trace[i - 1];
          expect(prev.kind).toBe('resched');
          expect(prev.data.pid).toBe(s.data.pid);
          // While the flag is set the task is still current, in kernel mode.
          expect(prev.state.cpu).toMatchObject({ pid: s.data.pid, mode: 'kernel' });
        }
        if (s.kind === 'resched') expect(['timer', 'preempt']).toContain(sim.trace[i + 1].kind);
      });
    }
  });

  it('wake-up preemption is labelled as such', () => {
    const sim = simulateCpu([P('A', 0, [9], 50), P('H', 0, [1, 2, 3], 90)], cfg({ algorithm: 'linux-fifo' }));
    const r = sim.trace.find((s) => s.kind === 'resched')!;
    expect(r.data).toMatchObject({ pid: 'A', by: 'H', cause: 'wakeup' });
  });

  it('textbook and Windows modes have no need_resched step', () => {
    for (const algorithm of ['rr', 'priority-p', 'win-priority'] as const) {
      const sim = simulateCpu([P('A', 0, [6], 3), P('B', 1, [2, 2, 3], 5)], cfg({ algorithm, quantum: 2 }));
      expect(sim.trace.some((s) => s.kind === 'resched')).toBe(false);
    }
  });
});

describe('Linux SCHED_DEADLINE (EDF)', () => {
  it('runs the job with the earliest absolute deadline and preempts for an earlier one', () => {
    // Deadlines: A 0+20=20, B 0+8=8, C arrives at 2 with 2+3=5 (earliest) → preempts B.
    const sim = simulateCpu([P('A', 0, [4], 20), P('B', 0, [4], 8), P('C', 2, [2], 3)], cfg({ algorithm: 'linux-deadline' }));
    const runs = sim.result.gantt.filter((g) => g.kind === 'run').map((g) => `${g.pid}:${g.start}-${g.end}`);
    expect(runs).toEqual(['B:0-2', 'C:2-4', 'B:4-6', 'A:6-10']);
    expect(sim.trace.some((s) => s.kind === 'preempt' && s.data.pid === 'B' && s.data.by === 'C')).toBe(true);
  });

  it('reports whether each job met its deadline', () => {
    const sim = simulateCpu([P('A', 0, [5], 4), P('B', 0, [2], 10)], cfg({ algorithm: 'linux-deadline' }));
    const exits = Object.fromEntries(sim.trace.filter((s) => s.kind === 'exit').map((s) => [s.data.pid, s.data]));
    expect(exits.A).toMatchObject({ dl: 4, late: 1 }); // finishes at 5, deadline 4: missed by 1
    expect(exits.B).toMatchObject({ dl: 10, late: 0 });
  });

  it('gives every I/O-separated burst a new deadline', () => {
    const sim = simulateCpu([P('A', 0, [1, 2, 1], 5)], cfg({ algorithm: 'linux-deadline' }));
    const block = sim.trace.find((s) => s.kind === 'block')!;
    const exit = sim.trace.find((s) => s.kind === 'exit')!;
    expect(block.data.dl).toBe(5); // first job: ready at 0
    expect(exit.data.dl).toBe(8); // second job: ready at 3 (after 2 units of I/O)
  });
});
