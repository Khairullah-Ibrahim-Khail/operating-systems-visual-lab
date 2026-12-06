import { describe, expect, it } from 'vitest';
import { runSync } from '@/simulations/sync/engine';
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
});
