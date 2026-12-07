import { describe, expect, it } from 'vitest';
import { runSync, type Instr } from '@/simulations/sync/engine';
import { SYNC_SCENARIOS } from '@/labs/sync/scenarios';

const run = (id: string) => {
  const s = SYNC_SCENARIOS.find((x) => x.id === id)!;
  return runSync(s.setup, s.schedule);
};
const final = (st: ReturnType<typeof run>) => st[st.length - 1].state;

describe('synchronization', () => {
  it('race condition: two increments, final value 1 (lost update)', () => {
    expect(final(run('race')).shared.counter).toBe(1);
  });
  it('mutex: the second thread blocks, gets the lock by hand-off, and both updates count', () => {
    const st = run('mutex');
    expect(st.find((s) => s.kind === 'block')).toMatchObject({ thread: 'B', data: { m: 'm', owner: 'A' } });
    expect(st.find((s) => s.kind === 'wake')).toMatchObject({ thread: 'B', data: { by: 'A' } });
    expect(final(st).shared.counter).toBe(2);
    expect(st.some((s) => s.kind === 'violation')).toBe(false);
  });
  it('spinlock: the waiter burns CPU steps spinning instead of sleeping', () => {
    const st = run('spinlock');
    expect(st.filter((s) => s.kind === 'spin' && s.thread === 'B').length).toBeGreaterThanOrEqual(3);
    expect(st.some((s) => s.kind === 'violation')).toBe(false);
  });
  it('Peterson: mutual exclusion holds; the second thread waits its turn', () => {
    const st = run('peterson');
    expect(st.some((s) => s.kind === 'violation')).toBe(false);
    expect(st.some((s) => s.kind === 'spin' && s.thread === 'B')).toBe(true);
    expect(final(st).threads.every((t) => t.state === 'done')).toBe(true);
  });
  it('compare-and-swap: the losing thread retries, nothing is lost', () => {
    const st = run('cas');
    expect(st.some((s) => s.kind === 'retry' && s.thread === 'B')).toBe(true);
    expect(final(st).shared.counter).toBe(2);
  });
  it('counting semaphore: the third thread waits for one of two printers', () => {
    const st = run('semaphore');
    expect(st.find((s) => s.kind === 'block')).toMatchObject({ thread: 'C', data: { value: -1 } });
    expect(st.find((s) => s.kind === 'wake')).toMatchObject({ thread: 'C', data: { by: 'A' } });
  });
  it('producer–consumer: the consumer waits for items, the producer for empty slots; order kept', () => {
    const st = run('producer-consumer');
    expect(st[0]).toMatchObject({ kind: 'block', thread: 'Consumer', data: { s: 'full' } });
    expect(st.some((s) => s.kind === 'block' && s.thread === 'Producer' && s.data.s === 'empty')).toBe(true);
    const got = st.filter((s) => s.thread === 'Consumer' && s.data.item).map((s) => s.data.item);
    expect(got).toEqual(['x1', 'x2', 'x3']);
  });
  it('condition variable: wait releases the mutex; signal wakes the waiter, who re-acquires it', () => {
    const st = run('condvar');
    expect(st.find((s) => s.kind === 'block' && s.thread === 'Waiter')!.state.mutexes.m.owner).toBeNull();
    expect(final(st).threads.every((t) => t.state === 'done')).toBe(true);
  });
  it('dining philosophers: everyone holds the left fork and waits for the right one — deadlock', () => {
    const st = run('philosophers');
    expect(st[st.length - 1].kind).toBe('deadlock');
  });

  it('reader-writer lock: readers share it, a writer waits for all of them (reader preference)', () => {
    const sc = SYNC_SCENARIOS.find((x) => x.id === 'readers-writers')!;
    const steps = runSync(sc.setup, sc.schedule);
    const at = (n: number) => steps[n - 1];
    expect(at(2).kind).toBe('block');
    expect(at(3).state.rwlocks.rw.readers).toEqual(['R1', 'R2']);
    const wake = steps.find((s) => s.kind === 'wake')!;
    expect(wake.thread).toBe('W');
    expect(wake.state.rwlocks.rw.writer).toBe('W');
    expect(steps.at(-1)!.state.shared.data).toBe(1);
    expect(steps.some((s) => s.kind === 'violation')).toBe(false);
  });

  it('reader-writer lock: readers wait while a writer holds it, then all wake together', () => {
    const rd = (name: string) => ({ name, code: [{ k: 'rdlock', rw: 'rw' }, { k: 'rwunlock', rw: 'rw' }] as Instr[] });
    const steps = runSync({ rwlocks: ['rw'], threads: [{ name: 'W', code: [{ k: 'wrlock', rw: 'rw' }, { k: 'rwunlock', rw: 'rw', w: true }] }, rd('R1'), rd('R2')] }, ['W', 'R1', 'R2', 'W']);
    expect(steps.filter((s) => s.kind === 'block').map((s) => s.thread)).toEqual(['R1', 'R2']);
    const woken = steps.filter((s) => s.kind === 'wake');
    expect(woken.map((s) => s.thread)).toEqual(['R1', 'R2']);
    expect(woken[1].state.rwlocks.rw.readers).toEqual(['R1', 'R2']);
  });

  it('binary semaphore guards the counter like a mutex', () => {
    const sc = SYNC_SCENARIOS.find((x) => x.id === 'binary-semaphore')!;
    const steps = runSync(sc.setup, sc.schedule);
    expect(steps.find((s) => s.kind === 'block')!.state.sems.lock.value).toBe(-1);
    expect(steps.at(-1)!.state.shared.counter).toBe(2);
    expect(steps.at(-1)!.state.sems.lock.value).toBe(1);
  });

  it('sleeping barber: C1 is served, C2 waits in the only chair, C3 leaves', () => {
    const steps = run('barber');
    const c3 = steps.find((s) => s.thread === 'C3' && s.data.cond)!;
    expect(c3.data.result).toBe('true');
    expect(steps.filter((s) => s.data.text === 'get a haircut').map((s) => s.thread)).toEqual(['C1', 'C2']);
    expect(steps.some((s) => s.thread === 'C3' && s.data.text === 'get a haircut')).toBe(false);
    const last = steps.at(-1)!.state;
    expect(last.shared.waiting).toBe(0);
    expect(last.threads.every((t) => t.state === 'done')).toBe(true);
  });
});
