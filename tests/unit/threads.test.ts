import { describe, expect, it } from 'vitest';
import { THREAD_SCENARIOS, amdahl, runThreads } from '@/simulations/threads/engine';

const S = (id: string) => THREAD_SCENARIOS.find((s) => s.id === id)!.setup;
const run = (id: string) => runThreads(S(id));
const busyCores = (steps: ReturnType<typeof run>) => steps.map((s) => s.state.cores.filter((c) => c.kt !== null).length);
const doneAt = (steps: ReturnType<typeof run>, u: string) => steps.find((s) => s.events.some((e) => e.kind === 'exit' && e.ut === u))!.t;

describe('threads engine', () => {
  it('one-to-one: while T2 waits for the disk, T1 and T3 run on both cores; every thread finishes', () => {
    const steps = run('one-to-one');
    const during = steps.filter((s, i) => i > 0 && s.state.users.find((u) => u.id === 'T2')!.state === 'blocked' && steps[i - 1].state.users.find((u) => u.id === 'T2')!.state === 'blocked');
    expect(during.length).toBeGreaterThan(1);
    for (const s of during) expect(s.state.cores.map((c) => c.ut).sort()).toEqual(['T1', 'T3']);
    expect(steps.at(-1)!.state.users.every((u) => u.state === 'done')).toBe(true);
  });

  it('many-to-one: at most one core is ever used, and T2’s disk read blocks all threads', () => {
    const steps = run('many-to-one');
    expect(Math.max(...busyCores(steps))).toBe(1);
    const t2Blocked = steps.filter((s) => s.state.users.find((u) => u.id === 'T2')!.state === 'blocked');
    expect(t2Blocked.length).toBeGreaterThan(0);
    expect(t2Blocked.every((s) => s.state.cores.every((c) => c.kt === null))).toBe(true);
  });

  it('one-to-one finishes sooner than many-to-one on two cores', () => {
    expect(run('one-to-one').length).toBeLessThan(run('many-to-one').length);
  });

  it('many-to-many: a blocked user thread keeps its kernel thread; the other kernel thread keeps running', () => {
    const steps = run('many-to-many');
    const s = steps.find((x) => x.state.users.find((u) => u.id === 'T2')!.state === 'blocked')!;
    const k = s.state.kernels.find((x) => x.ut === 'T2')!;
    expect(k.state).toBe('blocked');
    expect(s.state.cores.some((c) => c.kt !== null && c.kt !== k.id)).toBe(true);
    expect(steps.at(-1)!.state.users.every((u) => u.state === 'done')).toBe(true);
  });

  it('thread pool: 3 workers take all 7 tasks from the queue', () => {
    const steps = run('pool');
    const end = steps.at(-1)!.state;
    expect(end.tasksDone.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(end.taskQueue).toEqual([]);
    expect(Math.max(...busyCores(steps))).toBe(2);
  });

  it('concurrency on one core takes twice as long as parallelism on two', () => {
    const one = run('concurrency');
    const two = run('parallelism');
    expect(one.length).toBe(12);
    expect(two.length).toBe(6);
    // On one core the threads alternate in turns of 2 ticks.
    expect(one.slice(0, 4).map((s) => s.state.cores[0].ut)).toEqual(['T1', 'T1', 'T2', 'T2']);
  });

  it('join: main waits until both workers have exited', () => {
    const steps = run('join');
    expect(doneAt(steps, 'main')).toBeGreaterThan(doneAt(steps, 'W2'));
    expect(steps.some((s) => s.events.some((e) => e.kind === 'join' && e.ut === 'main'))).toBe(true);
  });

  it('every thread keeps its own thread-local counter; the shared counter is the sum', () => {
    const end = run('parallelism').at(-1)!.state;
    expect(end.users.map((u) => u.tls)).toEqual([6, 6]);
    expect(end.sharedCounter).toBe(12);
  });

  it('Amdahl: 90% parallel on 4 cores gives about 3.08×; never more than 1/(1−p)', () => {
    expect(amdahl(0.9, 4)).toBeCloseTo(3.077, 2);
    expect(amdahl(0.9, 1000)).toBeLessThan(10);
  });
});
