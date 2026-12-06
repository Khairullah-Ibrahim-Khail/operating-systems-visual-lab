import { describe, expect, it } from 'vitest';
import { simulateCpu } from '@/simulations/cpu-scheduling/engine';
import { validateCpuInput } from '@/simulations/cpu-scheduling/validate';
import { CPU_ALGORITHMS, DEFAULT_CONFIG, type ProcessSpec, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';
import { createRng } from '@/shared/utilities/random';

const P = (id: string, arrival: number, bursts: number[], priority = 1): ProcessSpec => ({ id, arrival, burst: bursts[0], bursts: bursts.length > 1 ? bursts : undefined, priority, queue: 0 });
const cfg = (over: Partial<SchedulerConfig>): SchedulerConfig => ({ ...DEFAULT_CONFIG, ...over });

describe('CPU and I/O bursts', () => {
  // A: CPU 2, I/O 3, CPU 2.  B: CPU 4.  FCFS, one I/O device.
  //   0–2 A runs · 2 A blocks · 2–5 device serves A while B runs 2–6 · 5 A wakes · 6–8 A runs.
  const sim = simulateCpu([P('A', 0, [2, 3, 2]), P('B', 0, [4])], cfg({ algorithm: 'fcfs' }));
  const outline = sim.trace.map((s) => `${s.kind}${s.data.pid ? `:${s.data.pid}` : ''}@${s.time}${s.end !== undefined ? `-${s.end}` : ''}`);

  it('blocks on I/O, lets another process run, and wakes on completion', () => {
    expect(outline).toEqual([
      'arrival:A@0',
      'select:A@0',
      'dispatch:A@0',
      'run:A@0-2',
      'block:A@2',
      'select:B@2',
      'dispatch:B@2',
      'run:B@2-5',
      'wake:A@5',
      'run:B@5-6',
      'exit:B@6',
      'select:A@6',
      'dispatch:A@6',
      'run:A@6-8',
      'exit:A@8',
    ]);
    expect(sim.result.ioGantt).toEqual([{ start: 2, end: 5, kind: 'run', pid: 'A' }]);
  });

  it('computes metrics with I/O time excluded from waiting', () => {
    const a = sim.result.processes.find((p) => p.id === 'A')!;
    expect(a).toMatchObject({ completion: 8, turnaround: 8, burst: 4, io: 3, waiting: 1, response: 0 });
    const b = sim.result.processes.find((p) => p.id === 'B')!;
    expect(b).toMatchObject({ completion: 6, waiting: 2 });
  });

  it('shows the blocked process in the device queue', () => {
    const blocked = sim.trace.find((s) => s.kind === 'block')!;
    expect(blocked.state.deviceQueue).toEqual(['A']);
    expect(blocked.state.cpuLeft.A).toBe(2);
  });

  it('rejects malformed burst sequences', () => {
    expect(validateCpuInput([P('A', 0, [2, 3])], cfg({ algorithm: 'fcfs' })).ok).toBe(false); // must end with CPU
    expect(validateCpuInput([P('A', 0, [2, 0, 2])], cfg({ algorithm: 'fcfs' })).ok).toBe(false);
    expect(validateCpuInput([P('A', 0, [2, 3, 2])], cfg({ algorithm: 'fcfs' })).ok).toBe(true);
  });

  it('keeps every invariant on random CPU/I-O workloads, for every algorithm', () => {
    for (const algorithm of CPU_ALGORITHMS) {
      for (let seed = 1; seed <= 40; seed++) {
        const rng = createRng(seed * 131 + algorithm.length);
        const n = rng.int(1, 6);
        const ps = Array.from({ length: n }, (_, i) => {
          const k = rng.int(0, 2);
          const bursts = [rng.int(1, 6)];
          for (let j = 0; j < k; j++) bursts.push(rng.int(1, 5), rng.int(1, 6));
          return P(`P${i + 1}`, rng.int(0, 10), bursts, rng.int(1, 6));
        });
        const c = cfg({ algorithm, quantum: 1 + (seed % 3), contextSwitch: seed % 2 });
        expect(validateCpuInput(ps, c).ok).toBe(true);
        const r = simulateCpu(ps, c).result;
        for (const p of ps) {
          const all = p.bursts ?? [p.burst];
          const cpu = all.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
          const io = all.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
          const runs = r.gantt.filter((g) => g.kind === 'run' && g.pid === p.id);
          const ios = r.ioGantt.filter((g) => g.pid === p.id);
          expect(runs.reduce((s, g) => s + g.end - g.start, 0)).toBe(cpu);
          expect(ios.reduce((s, g) => s + g.end - g.start, 0)).toBe(io);
          // A process never runs on the CPU while the device is serving it.
          for (const g of runs) for (const h of ios) expect(g.end <= h.start || h.end <= g.start).toBe(true);
          const m = r.processes.find((x) => x.id === p.id)!;
          expect(m.completion).toBe(runs[runs.length - 1].end);
          expect(m.waiting).toBeGreaterThanOrEqual(0);
        }
        // The device serves one request at a time.
        for (let i = 1; i < r.ioGantt.length; i++) expect(r.ioGantt[i].start).toBeGreaterThanOrEqual(r.ioGantt[i - 1].end);
      }
    }
  });
});
