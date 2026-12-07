import { describe, expect, it } from 'vitest';
import { ADV_SCENARIOS, programFor, runAdvanced } from '@/simulations/cpu-arch/advanced';

const S = (id: string) => ADV_SCENARIOS.find((s) => s.id === id)!;
const run = (id: string, key: string) => {
  const sc = S(id);
  return runAdvanced(programFor(sc, key), sc.configs.find((c) => c.key === key)!.cfg);
};

describe('advanced execution', () => {
  it('superscalar: two-wide issue needs fewer cycles than scalar; dependences still serialize', () => {
    const one = run('superscalar', 'scalar');
    const two = run('superscalar', 'wide2');
    expect(two.stats.cycles).toBeLessThan(one.stats.cycles);
    expect(two.stats.ipc).toBeGreaterThan(one.stats.ipc);
    // SUB R7 needs R1 and R4: it cannot issue in the same cycle as them.
    expect(two.timing[2].issue!).toBeGreaterThan(two.timing[0].issue!);
    expect(two.cycles[0].issued).toEqual([0, 1]);
  });

  it('out-of-order runs independent work during the load miss; in-order waits', () => {
    const io = run('ooo', 'inorder');
    const oo = run('ooo', 'outoforder');
    expect(oo.stats.cycles).toBeLessThan(io.stats.cycles);
    expect(oo.timing[2].issue!).toBeLessThan(oo.timing[1].issue!); // ADD R3 issues before ADD R2
    expect(io.timing[2].issue!).toBeGreaterThanOrEqual(io.timing[1].issue!); // in order: never before ADD R2
    expect(io.cycles.some((c) => c.stall?.waitsFor === 'R1')).toBe(true);
  });

  it('commit is always in program order', () => {
    for (const sc of ADV_SCENARIOS)
      for (const c of sc.configs) {
        const r = runAdvanced(programFor(sc, c.key), c.cfg);
        const commits = programFor(sc, c.key).filter((i) => r.timing[i.id].commit !== undefined).map((i) => r.timing[i.id].commit!);
        expect([...commits].sort((a, b) => a - b)).toEqual(commits);
      }
  });

  it('speculation: wrong-path instructions issue early but are squashed and never commit', () => {
    const r = run('speculation', 'speculative');
    expect(r.timing[2].issue).toBeDefined();
    expect(r.timing[2].squash).toBeDefined();
    expect(r.timing[2].commit).toBeUndefined();
    expect(r.timing[4].commit).toBeDefined();
    expect(r.stats.committed).toBe(3);
  });

  it('SMT: the second thread uses the slots the first thread leaves empty', () => {
    const smt = run('smt', 'smt');
    const seq = run('smt', 'onethread');
    expect(smt.stats.cycles).toBeLessThan(seq.stats.cycles);
    expect(smt.timing[3].issue!).toBeLessThan(smt.timing[1].issue!); // thread 1 runs during thread 0's miss
  });

  it('SIMD: one vector instruction replaces eight scalar ones', () => {
    expect(run('simd', 'scalarloop').stats).toMatchObject({ committed: 8 });
    expect(run('simd', 'vector').stats).toMatchObject({ committed: 1 });
    expect(run('simd', 'vector').stats.cycles).toBeLessThan(run('simd', 'scalarloop').stats.cycles);
  });
});
