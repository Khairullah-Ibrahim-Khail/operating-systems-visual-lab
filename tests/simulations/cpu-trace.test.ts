import { describe, expect, it } from 'vitest';
import { simulateCpu } from '@/simulations/cpu-scheduling/engine';
import { CPU_ALGORITHMS, DEFAULT_CONFIG, type ProcessSpec, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';

const P = (id: string, arrival: number, burst: number, priority = 0): ProcessSpec => ({ id, arrival, burst, priority, queue: 0 });
const cfg = (over: Partial<SchedulerConfig>): SchedulerConfig => ({ ...DEFAULT_CONFIG, ...over });
const outline = (ps: ProcessSpec[], c: SchedulerConfig) =>
  simulateCpu(ps, c).trace.map((s) => `${s.kind}${s.data.pid ? `:${s.data.pid}` : ''}@${s.time}${s.end !== undefined ? `-${s.end}` : ''}`);

describe('OS event trace', () => {
  it('follows the real sequence: arrival → decision → dispatch → run → exit → context switch', () => {
    expect(outline([P('P1', 0, 3), P('P2', 0, 2)], cfg({ algorithm: 'fcfs', contextSwitch: 1 }))).toEqual([
      'arrival:P1@0',
      'select:P1@0',
      'dispatch:P1@0',
      'run:P1@0-3',
      'exit:P1@3',
      'select:P2@3',
      'switch:P2@3-4',
      'dispatch:P2@4',
      'run:P2@4-6',
      'exit:P2@6',
    ]);
  });

  it('records the timer interrupt when a Round Robin quantum expires', () => {
    const tr = simulateCpu([P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)], cfg({ algorithm: 'rr', quantum: 4 })).trace;
    const timer = tr.find((s) => s.kind === 'timer')!;
    expect(timer).toMatchObject({ time: 4, data: { pid: 'P1', q: 4, action: 'requeue' } });
    expect(timer.state.cpu.mode).toBe('kernel');
    expect(timer.state.readyQueues[0]).toEqual(['P2', 'P3', 'P1']);
  });

  it('shows the values the scheduler compared at each decision', () => {
    const tr = simulateCpu([P('P1', 0, 6), P('P2', 0, 8), P('P3', 0, 7), P('P4', 0, 3)], cfg({ algorithm: 'sjf' })).trace;
    const first = tr.find((s) => s.kind === 'select')!;
    expect(first.data.pid).toBe('P4');
    expect(first.candidates).toEqual([
      { pid: 'P1', value: 6 },
      { pid: 'P2', value: 8 },
      { pid: 'P3', value: 7 },
      { pid: 'P4', value: 3 },
    ]);
  });

  it('records preemption with the process that caused it', () => {
    const tr = simulateCpu([P('P1', 0, 8), P('P2', 1, 4)], cfg({ algorithm: 'srtf' })).trace;
    expect(tr.find((s) => s.kind === 'preempt')).toMatchObject({ time: 1, data: { pid: 'P1', by: 'P2' } });
  });

  it('run time in the trace equals each burst, for every algorithm', () => {
    const ps = [P('A', 0, 3, 3), P('B', 2, 6, 2), P('C', 4, 4, 4), P('D', 6, 5, 1), P('E', 8, 2, 5)];
    for (const algorithm of CPU_ALGORITHMS) {
      const tr = simulateCpu(ps, cfg({ algorithm, contextSwitch: 1 })).trace;
      for (const p of ps) {
        const ran = tr.filter((s) => s.kind === 'run' && s.data.pid === p.id).reduce((n, s) => n + (s.end! - s.time), 0);
        expect(ran).toBe(p.burst);
      }
      expect(tr.filter((s) => s.kind === 'exit')).toHaveLength(ps.length);
    }
  });
});
