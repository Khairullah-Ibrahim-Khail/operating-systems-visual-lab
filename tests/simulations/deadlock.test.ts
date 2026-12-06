import { describe, expect, it } from 'vitest';
import { SILBERSCHATZ, need, request, safety, type BankerState } from '@/simulations/deadlock/banker';
import { runRag, type RagOp } from '@/simulations/deadlock/rag';

const isSafeSequence = (s: BankerState, seq: number[]) => {
  let work = [...s.available];
  const nd = need(s);
  for (const i of seq) {
    if (!nd[i].every((x, j) => x <= work[j])) return false;
    work = work.map((x, j) => x + s.allocation[i][j]);
  }
  return seq.length === s.names.length;
};

describe("Banker's algorithm (Silberschatz §8.6.3.3)", () => {
  it('computes Need = Max − Allocation', () => {
    expect(need(SILBERSCHATZ)).toEqual([
      [7, 4, 3],
      [1, 2, 2],
      [6, 0, 0],
      [0, 1, 1],
      [4, 3, 1],
    ]);
  });
  it('finds the state safe, with a valid safe sequence starting P1, P3, P4', () => {
    const st = safety(SILBERSCHATZ);
    const last = st[st.length - 1];
    expect(last.kind).toBe('safe');
    expect(last.sequence.slice(0, 3)).toEqual([1, 3, 4]);
    expect(isSafeSequence(SILBERSCHATZ, last.sequence)).toBe(true);
    expect(isSafeSequence(SILBERSCHATZ, [1, 3, 4, 2, 0])).toBe(true); // the textbook's sequence is safe too
    expect(last.work).toEqual([10, 5, 7]);
  });
  it('grants P1 (1,0,2), makes P4 (3,3,0) wait, and denies P0 (0,2,0) as unsafe', () => {
    const r1 = request(SILBERSCHATZ, 1, [1, 0, 2]);
    expect(r1.outcome).toBe('granted');
    expect(r1.trial!.available).toEqual([2, 3, 0]);
    const after = r1.trial!;
    expect(request(after, 4, [3, 3, 0]).outcome).toBe('wait');
    expect(request(after, 0, [0, 2, 0]).outcome).toBe('denied');
  });
  it('refuses a request above the declared maximum', () => {
    expect(request(SILBERSCHATZ, 3, [1, 0, 0]).outcome).toBe('exceedsNeed');
  });
});

describe('resource-allocation graph', () => {
  const two = { processes: ['P1', 'P2'], resources: [{ id: 'R1', instances: 1 }, { id: 'R2', instances: 1 }] };
  const deadlock: RagOp[] = [
    { op: 'request', p: 'P1', r: 'R1' },
    { op: 'request', p: 'P2', r: 'R2' },
    { op: 'request', p: 'P1', r: 'R2' },
    { op: 'request', p: 'P2', r: 'R1' },
  ];
  it('single instances: a cycle is a deadlock', () => {
    const st = runRag(two, deadlock);
    const last = st[st.length - 1];
    expect(last.cycle).toEqual(['P1', 'P2']);
    expect(last.deadlocked).toEqual(['P1', 'P2']);
  });
  it('aborting a process breaks the deadlock and its resources go to the waiter', () => {
    const st = runRag(two, [...deadlock, { op: 'abort', p: 'P2' }]);
    const last = st[st.length - 1];
    expect(last.granted).toEqual([{ p: 'P1', r: 'R2' }]);
    expect(last.deadlocked).toEqual([]);
  });
  it('several instances: a cycle without deadlock (Silberschatz Fig. 8.10)', () => {
    const st = runRag(
      { processes: ['P1', 'P2', 'P3', 'P4'], resources: [{ id: 'R1', instances: 2 }, { id: 'R2', instances: 2 }] },
      [
        { op: 'request', p: 'P2', r: 'R1' },
        { op: 'request', p: 'P3', r: 'R1' },
        { op: 'request', p: 'P1', r: 'R2' },
        { op: 'request', p: 'P4', r: 'R2' },
        { op: 'request', p: 'P1', r: 'R1' },
        { op: 'request', p: 'P3', r: 'R2' },
      ],
    );
    const last = st[st.length - 1];
    expect(last.cycle.length).toBeGreaterThan(0);
    expect(last.deadlocked).toEqual([]);
  });
  it('ordered acquisition (R1 before R2) prevents the cycle', () => {
    const st = runRag(two, [
      { op: 'request', p: 'P1', r: 'R1' },
      { op: 'request', p: 'P2', r: 'R1' },
      { op: 'request', p: 'P1', r: 'R2' },
      { op: 'release', p: 'P1', r: 'R2' },
      { op: 'release', p: 'P1', r: 'R1' },
      { op: 'request', p: 'P2', r: 'R2' },
    ]);
    expect(st.every((s) => s.deadlocked.length === 0)).toBe(true);
    expect(st[4].granted).toEqual([{ p: 'P2', r: 'R1' }]);
  });
});
