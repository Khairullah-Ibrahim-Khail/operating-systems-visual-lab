import { describe, expect, it } from 'vitest';
import { COHERENCE_SCENARIOS, coherentValue, runCoherence } from '@/simulations/cpu-arch/coherence';

const S = (id: string) => COHERENCE_SCENARIOS.find((s) => s.id === id)!;
const run = (id: string) => runCoherence(S(id).cores, S(id).ops, S(id).memory);
const states = (s: ReturnType<typeof run>[number], a: string) => s.state.caches.map((c) => c[a]?.state ?? 'I').join('');

describe('MESI coherence', () => {
  const steps = run('mesi');
  it('first reader gets the line Exclusive, a second reader makes both Shared', () => {
    expect(states(steps[0], 'x')).toBe('EII');
    expect(steps[0].bus.map((b) => b.kind)).toEqual(['BusRd']);
    expect(states(steps[1], 'x')).toBe('SSI');
  });
  it('a write to a Shared line invalidates the other copy (BusUpgr)', () => {
    expect(states(steps[3], 'x')).toBe('IMI');
    expect(steps[3].bus.map((b) => b.kind)).toEqual(['BusUpgr', 'Invalidate']);
    expect(steps[3].state.memory.x).toBe(10); // write-back cache: memory is stale for now
    expect(coherentValue(steps[3].state, 'x')).toBe(15);
  });
  it('reading a line that another core holds Modified forces a flush; both end Shared', () => {
    expect(steps[4].bus.map((b) => b.kind)).toEqual(['BusRd', 'Flush']);
    expect(states(steps[4], 'x')).toBe('SSI');
    expect(steps[4].state.memory.x).toBe(15);
    expect(steps[4].state.regs[0]).toBe(15);
  });
  it('write hits on a Modified line cause no bus traffic', () => {
    expect(steps[8].bus).toEqual([]);
    expect(steps[8].hit).toBe(true);
  });
  it('never more than one Modified or Exclusive copy, and never M/E together with S', () => {
    for (const s of steps) {
      const st = states(s, 'x');
      const owners = [...st].filter((c) => c === 'M' || c === 'E').length;
      expect(owners).toBeLessThanOrEqual(1);
      if (owners) expect(st.includes('S')).toBe(false);
    }
  });
  it('race: two non-atomic increments lose one update (counter = 1)', () => {
    const r = run('race');
    expect(coherentValue(r.at(-1)!.state, 'counter')).toBe(1);
  });
  it('atomic increments both count (counter = 2)', () => {
    const r = run('atomic');
    expect(coherentValue(r.at(-1)!.state, 'counter')).toBe(2);
    expect(r[1].bus.map((b) => b.kind)).toEqual(['BusRdX', 'Flush', 'Invalidate']);
  });

  it('store buffers: both loads read 0, which no interleaving of program order allows', () => {
    const sc = COHERENCE_SCENARIOS.find((x) => x.id === 'reorder')!;
    const st = runCoherence(sc.cores, sc.ops, sc.memory);
    expect(st[0].key).toBe('bufferStore');
    expect(st[0].state.caches[0].x).toBeUndefined();
    expect(st[3].state.regs).toEqual([0, 0]);
    const end = st.at(-1)!.state;
    expect(end.sb).toEqual([[], []]);
    expect(end.caches[0].x).toEqual({ state: 'M', value: 1 });
    expect(end.caches[1].y).toEqual({ state: 'M', value: 1 });
  });

  it('MFENCE empties the store buffer before the load, so each core sees the other store', () => {
    const sc = COHERENCE_SCENARIOS.find((x) => x.id === 'fence')!;
    const st = runCoherence(sc.cores, sc.ops, sc.memory);
    expect(st[2].key).toBe('fence');
    expect(st[2].bus.map((b) => b.kind)).toEqual(['BusRdX']);
    expect(st.at(-1)!.state.regs).toEqual([1, 1]);
    expect(st[4].bus.map((b) => b.kind)).toEqual(['BusRd', 'Flush']);
  });

  it('a core reads its own buffered store (store forwarding)', () => {
    const st = runCoherence(1, [{ core: 0, op: 'set', addr: 'x', n: 7 }, { core: 0, op: 'load', addr: 'x' }], { x: 0 });
    expect(st[1].key).toBe('readForward');
    expect(st[1].state.regs[0]).toBe(7);
    expect(st[1].bus).toEqual([]);
  });
});
