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
});
