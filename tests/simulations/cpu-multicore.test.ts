import { describe, expect, it } from 'vitest';
import { simulateCpu } from '@/simulations/cpu-scheduling/engine';
import { validateCpuInput } from '@/simulations/cpu-scheduling/validate';
import { DEFAULT_CONFIG, PRIORITY_RANGE, priorityKind, type CpuAlgorithm, type ProcessSpec, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';
import { createRng } from '@/shared/utilities/random';

const P = (id: string, arrival: number, bursts: number[], priority = 1): ProcessSpec => ({ id, arrival, burst: bursts[0], bursts: bursts.length > 1 ? bursts : undefined, priority, queue: 0 });
const cfg = (over: Partial<SchedulerConfig>): SchedulerConfig => ({ ...DEFAULT_CONFIG, ...over });

describe('multi-core scheduling', () => {
  it('runs independent jobs in parallel on separate cores', () => {
    const r = simulateCpu([P('A', 0, [5]), P('B', 0, [5])], cfg({ algorithm: 'fcfs', cpus: 2 })).result;
    expect(r.processes.map((p) => p.completion)).toEqual([5, 5]);
    expect(r.cpuGantt).toHaveLength(2);
    expect(r.utilization).toBe(1);
  });

  it('places each new task on the least-loaded core', () => {
    const sim = simulateCpu([P('A', 0, [4]), P('B', 0, [4]), P('C', 0, [4]), P('D', 0, [4])], cfg({ algorithm: 'rr', quantum: 2, cpus: 2 }));
    expect(sim.trace[0].data.placed).toBe('A → CPU0, B → CPU1, C → CPU0, D → CPU1');
  });

  it('an idle core pulls a waiting task from a busy core (newidle balance)', () => {
    const sim = simulateCpu([P('S1', 0, [1]), P('L1', 0, [6]), P('S2', 0, [1]), P('L2', 0, [6])], cfg({ algorithm: 'fcfs', cpus: 2 }));
    const m = sim.trace.find((s) => s.kind === 'migrate')!;
    expect(m.data).toMatchObject({ pid: 'L2', from: 1, to: 0, reason: 'idle' });
    expect(sim.result.cpuGantt![0].some((g) => g.pid === 'L2')).toBe(true);
    expect(sim.result.migrations).toBe(1);
  });

  it('one CPU produces no core data and no migrations', () => {
    const sim = simulateCpu([P('A', 0, [3]), P('B', 1, [2])], cfg({ algorithm: 'rr' }));
    expect(sim.result.cpus).toBe(1);
    expect(sim.result.cpuGantt).toBeUndefined();
    expect(sim.trace.every((s) => s.state.cores === undefined && s.data.cpu === undefined)).toBe(true);
  });

  it('every multi-core step describes all cores', () => {
    const sim = simulateCpu([P('A', 0, [3, 2, 2]), P('B', 0, [4]), P('C', 1, [2])], cfg({ algorithm: 'eevdf', cpus: 2 }));
    for (const s of sim.trace) {
      expect(s.state.cores).toHaveLength(2);
      expect(s.state.readyQueues).toHaveLength(2);
    }
  });
});

describe('multi-core invariants for every single-level algorithm', () => {
  const ALGOS: CpuAlgorithm[] = ['fcfs', 'sjf', 'srtf', 'priority-np', 'priority-p', 'rr', 'hrrn', 'eevdf', 'cfs', 'linux-fifo', 'linux-rr', 'win-priority'];
  for (const algorithm of ALGOS) {
    it(algorithm, () => {
      for (let seed = 1; seed <= 30; seed++) {
        const rng = createRng(seed * 131 + algorithm.length);
        const kind = priorityKind(algorithm);
        const [lo, hi] = kind ? PRIORITY_RANGE[kind] : [1, 1];
        const ps = Array.from({ length: rng.int(1, 7) }, (_, i) => {
          const bursts = [rng.int(1, 8)];
          for (let j = rng.int(0, 2); j > 0; j--) bursts.push(rng.int(1, 4), rng.int(1, 6));
          return P(`P${i + 1}`, rng.int(0, 8), bursts, rng.int(lo, hi));
        });
        const c = cfg({ algorithm, quantum: 1 + (seed % 3), contextSwitch: seed % 2, cpus: 2 + (seed % 3) });
        expect(validateCpuInput(ps, c).ok).toBe(true);
        const r = simulateCpu(ps, c).result;
        const rows = r.cpuGantt!;
        // A core runs one thing at a time; a process runs on at most one core at a time.
        const busy = new Map<string, number>();
        for (const row of rows)
          for (const g of row)
            if (g.kind === 'run')
              for (let t = g.start; t < g.end; t++) {
                const key = `${g.pid}@${t}`;
                expect(busy.has(key)).toBe(false);
                busy.set(key, 1);
              }
        for (const p of ps) {
          const cpu = (p.bursts ?? [p.burst]).filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
          const runs = rows.flat().filter((g) => g.kind === 'run' && g.pid === p.id);
          expect(runs.reduce((n, g) => n + g.end - g.start, 0)).toBe(cpu);
          const m = r.processes.find((x) => x.id === p.id)!;
          expect(Math.min(...runs.map((g) => g.start))).toBeGreaterThanOrEqual(p.arrival);
          expect(m.completion).toBe(Math.max(...runs.map((g) => g.end)));
          expect(m.waiting).toBeGreaterThanOrEqual(0);
        }
      }
    });
  }
});

describe('multi-core rules differ per operating system', () => {
  it('Windows: a thread goes to its ideal processor and preempts a lower-priority thread there', () => {
    // Ideal processors are assigned round robin: A→CPU0, B→CPU1, C→CPU0.
    const sim = simulateCpu([P('A', 0, [8], 8), P('B', 0, [8], 8), P('C', 2, [2], 12)], cfg({ algorithm: 'win-priority', quantum: 4, cpus: 2 }));
    expect(sim.trace[0].data.placed).toBe('A → CPU0, B → CPU1');
    const pre = sim.trace.find((s) => s.kind === 'preempt')!;
    expect(pre.data).toMatchObject({ pid: 'A', by: 'C', cpu: 0 });
  });

  it('Windows: an idle processor is used before a busy ideal processor', () => {
    // C's ideal processor is CPU0 (busy with A); CPU1 is idle, so C runs there.
    const sim = simulateCpu([P('A', 0, [6], 8), P('B', 0, [1], 8), P('C', 2, [2], 8)], cfg({ algorithm: 'win-priority', cpus: 2 }));
    const arrival = sim.trace.find((s) => s.kind === 'arrival' && s.data.pid === 'C')!;
    expect(arrival.data).toMatchObject({ placed: 'C → CPU1', placeWhy: 'idle' });
  });

  it('Linux real-time: a task goes to the CPU running the lowest priority and preempts it', () => {
    const sim = simulateCpu([P('A', 0, [8], 10), P('B', 0, [8], 50), P('H', 2, [2], 90)], cfg({ algorithm: 'linux-fifo', cpus: 2 }));
    const arrival = sim.trace.find((s) => s.kind === 'arrival' && s.data.pid === 'H')!;
    expect(arrival.data).toMatchObject({ placeWhy: 'lowest' });
    const pre = sim.trace.find((s) => s.kind === 'preempt')!;
    expect(pre.data).toMatchObject({ pid: 'A', by: 'H' });
  });

  it('Linux fair class: a waking task returns to its previous CPU when that is not busier', () => {
    const sim = simulateCpu([P('A', 0, [2, 2, 2], 0), P('B', 0, [9], 0)], cfg({ algorithm: 'eevdf', cpus: 2 }));
    const wake = sim.trace.find((s) => s.kind === 'wake')!;
    expect(wake.data).toMatchObject({ pid: 'A', cpu: 0, placeWhy: 'affinity' });
  });

  it('only the textbook model and the Linux fair class balance periodically', () => {
    const ps = [P('A', 0, [12], 5), P('B', 0, [12], 5), P('C', 0, [12], 5), P('D', 0, [1, 1, 1], 5), P('E', 3, [9], 5)];
    for (const algorithm of ['win-priority', 'linux-fifo', 'linux-rr'] as const) {
      const sim = simulateCpu(ps, cfg({ algorithm, quantum: 2, cpus: 2 }));
      expect(sim.trace.some((s) => s.kind === 'migrate' && s.data.reason === 'periodic')).toBe(false);
    }
  });
});
