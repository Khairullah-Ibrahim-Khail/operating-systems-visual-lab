import { describe, expect, it } from 'vitest';
import { runRag, type RagOp, type RagSetup } from '@/simulations/deadlock/rag';

const TWO: RagSetup = { processes: ['P1', 'P2'], resources: [{ id: 'R1', instances: 1 }, { id: 'R2', instances: 1 }] };
const BASE: RagOp[] = [
  { op: 'create' },
  { op: 'request', p: 'P1', r: 'R1' },
  { op: 'request', p: 'P2', r: 'R2' },
  { op: 'request', p: 'P1', r: 'R2' },
  { op: 'request', p: 'P2', r: 'R1' },
  { op: 'stall' },
  { op: 'detect' },
];

describe('deadlock with one instance of each resource', () => {
  const steps = runRag(TWO, BASE);
  it('follows the six textbook steps', () => {
    expect(steps.map((s) => s.kind)).toEqual(['create', 'grant', 'grant', 'wait', 'wait', 'stall', 'detect']);
    expect(steps[1].state.held.R1).toEqual({ P1: 1 });
    expect(steps[2].state.held.R2).toEqual({ P2: 1 });
    expect(steps[3].state.waiting).toEqual([{ p: 'P1', r: 'R2' }]);
    expect(steps[3].deadlocked).toEqual([]);
  });
  it('has the circular wait P1 → R2 → P2 → R1 → P1 after step 5', () => {
    expect(steps[4].state.waiting).toEqual([{ p: 'P1', r: 'R2' }, { p: 'P2', r: 'R1' }]);
    expect(steps[4].cycle).toEqual(['P1', 'P2']);
    expect(steps[5].deadlocked).toEqual(['P1', 'P2']);
    expect(steps[6].deadlocked).toEqual(['P1', 'P2']);
  });
  it('recovers by aborting P1: P2 gets the printer and finishes', () => {
    const r = runRag(TWO, [...BASE, { op: 'abort', p: 'P1' }, { op: 'finish', p: 'P2' }]);
    expect(r[7].granted).toEqual([{ p: 'P2', r: 'R1' }]);
    expect(r[7].state.held).toEqual({ R1: { P2: 1 }, R2: { P2: 1 } });
    expect(r[7].deadlocked).toEqual([]);
    expect(r[8].state.held).toEqual({ R1: {}, R2: {} });
  });
  it('recovers by preempting the scanner from P2: P1 finishes, then P2', () => {
    const r = runRag(TWO, [...BASE, { op: 'preempt', p: 'P2', r: 'R2' }, { op: 'finish', p: 'P1' }, { op: 'finish', p: 'P2' }]);
    expect(r[7].state.held).toEqual({ R1: { P1: 1 }, R2: { P1: 1 } });
    expect(r[7].state.waiting).toEqual([{ p: 'P2', r: 'R1' }, { p: 'P2', r: 'R2' }]);
    expect(r[8].state.held).toEqual({ R1: { P2: 1 }, R2: { P2: 1 } });
    expect(r[9].state.finished).toEqual(['P1', 'P2']);
  });
});
