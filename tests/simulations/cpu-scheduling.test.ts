import { describe, expect, it } from 'vitest';
import { simulateCpu } from '@/simulations/cpu-scheduling/engine';
import { validateCpuInput } from '@/simulations/cpu-scheduling/validate';
import { CPU_ALGORITHMS, DEFAULT_CONFIG, type CpuAlgorithm, type ProcessSpec, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';
import { createRng } from '@/shared/utilities/random';

const P = (id: string, arrival: number, burst: number, priority = 0, queue = 0): ProcessSpec => ({ id, arrival, burst, priority, queue });
const cfg = (algorithm: CpuAlgorithm, over: Partial<SchedulerConfig> = {}): SchedulerConfig => ({ ...DEFAULT_CONFIG, algorithm, ...over });
const run = (ps: ProcessSpec[], c: SchedulerConfig) => simulateCpu(ps, c).result;
const byId = (r: ReturnType<typeof run>, key: 'completion' | 'waiting' | 'turnaround' | 'response') =>
  Object.fromEntries(r.processes.map((p) => [p.id, p[key]]));
const runs = (r: ReturnType<typeof run>) => r.gantt.filter((g) => g.kind === 'run').map((g) => `${g.pid}:${g.start}-${g.end}`);

// ---------------------------------------------------------------------------
// Published reference results
// Silberschatz, Galvin & Gagne, Operating System Concepts (10th ed.), §5.3
// Stallings, Operating Systems: Internals and Design Principles (9th ed.), Table 9.5
// ---------------------------------------------------------------------------

describe('Silberschatz §5.3 reference examples', () => {
  it('FCFS: P1=24, P2=3, P3=3 → average waiting 17', () => {
    const r = run([P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)], cfg('fcfs'));
    expect(byId(r, 'waiting')).toEqual({ P1: 0, P2: 24, P3: 27 });
    expect(r.averages.waiting).toBe(17);
  });

  it('FCFS convoy effect disappears when short jobs arrive first → average waiting 3', () => {
    const r = run([P('P2', 0, 3), P('P3', 0, 3), P('P1', 0, 24)], cfg('fcfs'));
    expect(r.averages.waiting).toBe(3);
  });

  it('SJF: P1=6, P2=8, P3=7, P4=3 → average waiting 7', () => {
    const r = run([P('P1', 0, 6), P('P2', 0, 8), P('P3', 0, 7), P('P4', 0, 3)], cfg('sjf'));
    expect(runs(r)).toEqual(['P4:0-3', 'P1:3-9', 'P3:9-16', 'P2:16-24']);
    expect(r.averages.waiting).toBe(7);
  });

  it('SRTF: (0,8), (1,4), (2,9), (3,5) → average waiting 6.5', () => {
    const r = run([P('P1', 0, 8), P('P2', 1, 4), P('P3', 2, 9), P('P4', 3, 5)], cfg('srtf'));
    expect(runs(r)).toEqual(['P1:0-1', 'P2:1-5', 'P4:5-10', 'P1:10-17', 'P3:17-26']);
    expect(byId(r, 'waiting')).toEqual({ P1: 9, P2: 0, P3: 15, P4: 2 });
    expect(r.averages.waiting).toBe(6.5);
  });

  it('Non-preemptive priority (low number = high priority) → average waiting 8.2', () => {
    const r = run([P('P1', 0, 10, 3), P('P2', 0, 1, 1), P('P3', 0, 2, 4), P('P4', 0, 1, 5), P('P5', 0, 5, 2)], cfg('priority-np'));
    expect(runs(r)).toEqual(['P2:0-1', 'P5:1-6', 'P1:6-16', 'P3:16-18', 'P4:18-19']);
    expect(r.averages.waiting).toBeCloseTo(8.2, 10);
  });

  it('Round Robin q=4: P1=24, P2=3, P3=3 → average waiting 17/3', () => {
    const r = run([P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)], cfg('rr', { quantum: 4 }));
    expect(runs(r)).toEqual(['P2:4-7', 'P3:7-10', 'P1:0-4', 'P1:10-30'].sort((a, b) => Number(a.split(':')[1].split('-')[0]) - Number(b.split(':')[1].split('-')[0])));
    expect(byId(r, 'waiting')).toEqual({ P1: 6, P2: 4, P3: 7 });
    expect(r.averages.waiting).toBeCloseTo(17 / 3, 10);
  });
});

describe('Stallings Table 9.5 reference workload: A(0,3) B(2,6) C(4,4) D(6,5) E(8,2)', () => {
  const W = [P('A', 0, 3), P('B', 2, 6), P('C', 4, 4), P('D', 6, 5), P('E', 8, 2)];
  const cases: Array<[string, SchedulerConfig, Record<string, number>]> = [
    ['FCFS', cfg('fcfs'), { A: 3, B: 9, C: 13, D: 18, E: 20 }],
    ['RR q=1', cfg('rr', { quantum: 1 }), { A: 4, B: 18, C: 17, D: 20, E: 15 }],
    ['RR q=4', cfg('rr', { quantum: 4 }), { A: 3, B: 17, C: 11, D: 20, E: 19 }],
    ['SPN (SJF)', cfg('sjf'), { A: 3, B: 9, C: 15, D: 20, E: 11 }],
    ['SRT', cfg('srtf'), { A: 3, B: 15, C: 8, D: 20, E: 10 }],
    ['HRRN', cfg('hrrn'), { A: 3, B: 9, C: 13, D: 20, E: 15 }],
  ];
  it.each(cases)('%s finish times match the published table', (_name, c, expected) => {
    expect(byId(run(W, c), 'completion')).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// Hand-traced cases for behaviour the references do not pin down
// ---------------------------------------------------------------------------

describe('context-switch overhead', () => {
  it('charges the switch between different processes but not the first dispatch', () => {
    const r = run([P('P1', 0, 3), P('P2', 0, 2)], cfg('fcfs', { contextSwitch: 1 }));
    expect(r.gantt).toEqual([
      { start: 0, end: 3, kind: 'run', pid: 'P1' },
      { start: 3, end: 4, kind: 'switch', pid: 'P2' },
      { start: 4, end: 6, kind: 'run', pid: 'P2' },
    ]);
    expect(byId(r, 'waiting')).toEqual({ P1: 0, P2: 4 });
    expect(r.switchTime).toBe(1);
    expect(r.switchCount).toBe(1);
    expect(r.utilization).toBeCloseTo(5 / 6, 10);
  });

  it('counts a context switch whenever a different process is dispatched, even when the switch costs 0', () => {
    // FCFS P1(0,3), P2(0,2): the CPU changes from P1 to P2 once.
    expect(run([P('P1', 0, 3), P('P2', 0, 2)], cfg('fcfs', { contextSwitch: 0 })).switchCount).toBe(1);
    // RR q=2, P1(0,3), P2(0,2): P1 0-2, P2 2-4, P1 4-5 → two changes of process.
    const r = run([P('P1', 0, 3), P('P2', 0, 2)], cfg('rr', { quantum: 2, contextSwitch: 0 }));
    expect(r.switchCount).toBe(2);
    expect(r.switchTime).toBe(0);
  });

  it('does not charge a switch when RR re-dispatches the only ready process', () => {
    const r = run([P('P1', 0, 5)], cfg('rr', { quantum: 2, contextSwitch: 2 }));
    expect(r.switchCount).toBe(0);
    expect(byId(r, 'completion')).toEqual({ P1: 5 });
  });
});

describe('MLFQ', () => {
  it('demotes a process that uses its full quantum and lets a new short job run first', () => {
    const r = run([P('P1', 0, 10), P('P2', 1, 2)], cfg('mlfq', { mlfqQuanta: [2, 4] }));
    expect(runs(r)).toEqual(['P1:0-2', 'P2:2-4', 'P1:4-12']);
    expect(byId(r, 'completion')).toEqual({ P1: 12, P2: 4 });
  });

  it('preempts a lower level when a process arrives in a higher level', () => {
    const r = run([P('P1', 0, 6), P('P2', 3, 1)], cfg('mlfq', { mlfqQuanta: [2, 4] }));
    expect(runs(r)).toEqual(['P1:0-3', 'P2:3-4', 'P1:4-7']);
    expect(r.preemptions).toBeGreaterThanOrEqual(2); // demotion at 2 + preemption at 3
  });
});

describe('MLQ', () => {
  it('serves the higher queue first, preempting the lower queue, with RR inside queue 0', () => {
    const ps = [P('P1', 0, 4, 0, 1), P('P2', 1, 3, 0, 0), P('P3', 2, 2, 0, 0)];
    const r = run(ps, cfg('mlq', { mlqQueues: [{ policy: 'rr', quantum: 2 }, { policy: 'fcfs', quantum: 1 }] }));
    expect(runs(r)).toEqual(['P1:0-1', 'P2:1-3', 'P3:3-5', 'P2:5-6', 'P1:6-9']);
  });
});

describe('priority scheduling options', () => {
  it('supports the "higher number = higher priority" convention', () => {
    const r = run([P('A', 0, 2, 1), P('B', 0, 2, 9)], cfg('priority-np', { priorityOrder: 'high-is-high' }));
    expect(runs(r)).toEqual(['B:0-2', 'A:2-4']);
  });

  it('preemptive priority preempts only for strictly higher priority', () => {
    const r = run([P('A', 0, 4, 2), P('B', 1, 2, 2), P('C', 2, 1, 1)], cfg('priority-p'));
    expect(runs(r)).toEqual(['A:0-2', 'C:2-3', 'A:3-5', 'B:5-7']);
  });

  it('aging lets a starving low-priority process finish earlier', () => {
    const stream = Array.from({ length: 6 }, (_, i) => P(`H${i + 1}`, i * 2, 2, 1));
    const ps = [P('L', 0, 2, 5), ...stream];
    const without = byId(run(ps, cfg('priority-p')), 'completion').L;
    const withAging = byId(run(ps, cfg('priority-p', { agingInterval: 1 })), 'completion').L;
    expect(without).toBe(14); // runs only after every high-priority job
    expect(withAging).toBeLessThan(without);
  });
});

describe('steps and explanations', () => {
  it('records one initial step plus one step per time unit, ending in the final state', () => {
    const sim = simulateCpu([P('P1', 2, 3), P('P2', 3, 1)], cfg('fcfs'));
    expect(sim.steps.length).toBe(sim.result.makespan + 1);
    expect(sim.steps[0].state.time).toBe(0);
    expect(sim.steps[1].state.tick).toEqual({ kind: 'idle' });
    const last = sim.steps[sim.steps.length - 1].state;
    expect(last.completed.sort()).toEqual(['P1', 'P2']);
    expect(Object.keys(last.finished)).toHaveLength(2);
    for (const s of sim.steps.slice(1)) {
      expect(s.explanation.what.length).toBeGreaterThan(0);
      expect(s.explanation.why.length).toBeGreaterThan(0);
    }
  });

  it('is deterministic', () => {
    const ps = [P('A', 0, 5, 2), P('B', 1, 3, 1), P('C', 2, 8, 3)];
    expect(simulateCpu(ps, cfg('rr', { quantum: 2 }))).toEqual(simulateCpu(ps, cfg('rr', { quantum: 2 })));
  });
});

// ---------------------------------------------------------------------------
// Invariants on random workloads (every algorithm, with and without switch cost)
// ---------------------------------------------------------------------------

function randomWorkload(seed: number): ProcessSpec[] {
  const rng = createRng(seed);
  const n = rng.int(1, 8);
  return Array.from({ length: n }, (_, i) => P(`P${i + 1}`, rng.int(0, 15), rng.int(1, 9), rng.int(1, 6), rng.int(0, 1)));
}

const NON_PREEMPTIVE: CpuAlgorithm[] = ['fcfs', 'sjf', 'priority-np', 'hrrn'];

describe('invariants on random workloads', () => {
  for (const algorithm of CPU_ALGORITHMS) {
    for (const contextSwitch of [0, 1]) {
      it(`${algorithm} (switch cost ${contextSwitch})`, () => {
        for (let seed = 1; seed <= 60; seed++) {
          const ps = randomWorkload(seed * 7919 + contextSwitch);
          const c = cfg(algorithm, { contextSwitch, quantum: 1 + (seed % 4), agingInterval: seed % 3 === 0 ? 2 : 0 });
          expect(validateCpuInput(ps, c).ok).toBe(true);
          const sim = simulateCpu(ps, c);
          const r = sim.result;

          // Gantt covers [0, makespan] contiguously.
          r.gantt.forEach((g, i) => {
            expect(g.end).toBeGreaterThan(g.start);
            if (i > 0) expect(g.start).toBe(r.gantt[i - 1].end);
          });
          expect(r.gantt[0].start).toBe(0);
          expect(r.gantt[r.gantt.length - 1].end).toBe(r.makespan);

          for (const p of ps) {
            const segs = r.gantt.filter((g) => g.kind === 'run' && g.pid === p.id);
            const m = r.processes.find((x) => x.id === p.id)!;
            expect(segs.reduce((s, g) => s + g.end - g.start, 0)).toBe(p.burst);
            expect(segs[0].start).toBeGreaterThanOrEqual(p.arrival);
            expect(m.firstRun).toBe(segs[0].start);
            expect(m.completion).toBe(segs[segs.length - 1].end);
            expect(m.turnaround).toBe(m.completion - p.arrival);
            expect(m.waiting).toBe(m.turnaround - p.burst);
            expect(m.waiting).toBeGreaterThanOrEqual(0);
            expect(m.response).toBeGreaterThanOrEqual(0);
            expect(m.response).toBeLessThanOrEqual(m.waiting);
            if (NON_PREEMPTIVE.includes(algorithm)) expect(segs).toHaveLength(1);
          }

          // Work-conserving: with no switch cost the CPU never idles while work is waiting.
          if (contextSwitch === 0) {
            for (const g of r.gantt.filter((x) => x.kind === 'idle')) {
              for (let t = g.start; t < g.end; t++) {
                const waiting = r.processes.some((m) => m.arrival <= t && m.completion > t);
                expect(waiting).toBe(false);
              }
            }
          }

          expect(sim.steps.length).toBe(r.makespan + 1);
          expect(r.busyTime + r.idleTime + r.switchTime).toBe(r.makespan - r.firstArrival);
        }
      });
    }
  }

  it('SJF never has a higher average waiting time than FCFS when all jobs arrive together', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const ps = randomWorkload(seed).map((p) => ({ ...p, arrival: 0 }));
      expect(run(ps, cfg('sjf')).averages.waiting).toBeLessThanOrEqual(run(ps, cfg('fcfs')).averages.waiting + 1e-9);
    }
  });
});

describe('validation', () => {
  it('rejects empty, duplicate, negative and out-of-range inputs with every issue listed', () => {
    const bad = validateCpuInput([P('A', -1, 0), P('a', 0, 3), P('', 0, 2)], cfg('rr', { quantum: 0 }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      const keys = bad.issues.map((i) => i.message.key);
      expect(keys).toContain('sim.validation.arrivalRange');
      expect(keys).toContain('sim.validation.burstRange');
      expect(keys).toContain('sim.validation.idDuplicate');
      expect(keys).toContain('sim.validation.idRequired');
      expect(keys).toContain('sim.validation.quantumRange');
    }
    expect(validateCpuInput([], cfg('fcfs')).ok).toBe(false);
  });

  it('rejects non-integer times and MLQ queue indices that do not exist', () => {
    expect(validateCpuInput([P('A', 0.5, 2)], cfg('fcfs')).ok).toBe(false);
    expect(validateCpuInput([P('A', 0, 2, 0, 5)], cfg('mlq')).ok).toBe(false);
  });
});

describe('Lottery scheduling', () => {
  const ps = [
    { id: 'A', arrival: 0, burst: 200, priority: 75, queue: 0 },
    { id: 'B', arrival: 0, burst: 200, priority: 25, queue: 0 },
  ];
  it('gives each process a CPU share close to its share of the tickets, reproducibly', () => {
    const a = simulateCpu(ps, { ...DEFAULT_CONFIG, algorithm: 'lottery', quantum: 1 }).result;
    const b = simulateCpu(ps, { ...DEFAULT_CONFIG, algorithm: 'lottery', quantum: 1 }).result;
    expect(a.gantt).toEqual(b.gantt); // seeded: same run every time
    const end = Math.min(...a.processes.map((m) => m.completion));
    const ranA = a.gantt.filter((g) => g.pid === 'A' && g.start < end).reduce((n, g) => n + Math.min(g.end, end) - g.start, 0);
    expect(ranA / end).toBeGreaterThan(0.68);
    expect(ranA / end).toBeLessThan(0.82);
  });
});
