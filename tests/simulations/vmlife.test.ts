import { describe, expect, it } from 'vitest';
import { LIMIT_MS, LINK_MIBS, RAM_MIB, runVmLife } from '@/simulations/virtualization/vmlife';

const last = <T,>(a: T[]) => a[a.length - 1];

describe('VM lifecycle', () => {
  for (const os of ['linux', 'windows'] as const) {
    const s = runVmLife({ os, scen: 'lifecycle', dirty: 0 });
    it(`${os}: off → running → paused → running → saved → running → off`, () => {
      expect(s.map((x) => x.state.a.state)).toEqual(['off', 'running', 'paused', 'running', 'saved', 'running', 'off', 'off']);
    });
    it(`${os}: a paused VM keeps its RAM; a saved VM gives it up and keeps it in a file`, () => {
      expect(s.find((x) => x.kind === 'suspend')!.state.a.ram).toBe(RAM_MIB);
      const saved = s.find((x) => x.kind === 'save')!.state;
      expect([saved.a.ram, saved.file]).toEqual([0, RAM_MIB]);
    });
  }
});

describe('live migration, pre-copy that converges (200 MiB/s dirty, 1000 MiB/s link)', () => {
  const s = runVmLife({ os: 'linux', scen: 'migrate', dirty: 200 });
  it('round 0 sends all 4096 MiB in 4.096 s; 819.2 MiB get dirty meanwhile', () => {
    // 4096 / 1000 = 4.096 s; 200 × 4.096 = 819.2 MiB.
    expect(last(s).state.rounds[0]).toEqual({ n: 0, sent: 4096, secs: 4.096, dirtied: 819.2 });
  });
  it('819.2 MiB would take 819.2 ms > 300 ms, so round 1 sends them; 163.84 MiB get dirty', () => {
    const checks = s.filter((x) => x.kind === 'check').map((x) => [x.data.ms, x.data.ok]);
    expect(checks).toEqual([
      [819.2, 0],
      [163.84, 1],
    ]);
    expect(last(s).state.rounds[1]).toEqual({ n: 1, sent: 819.2, secs: 0.819, dirtied: 163.84 });
  });
  it('then pause: 163.84 MiB in 163.84 ms of downtime; total 5.08 s', () => {
    expect(s.find((x) => x.kind === 'last')!.data).toEqual({ mib: 163.84, ms: 163.84 });
    expect(last(s).data).toMatchObject({ rounds: 2, downtime: 163.84, mode: 'pre' });
    // 4.096 + 0.8192 + 0.16384 = 5.07904 → 5.079
    expect(last(s).data.secs).toBe(5.079);
    expect(last(s).state.where).toBe('B');
  });
  it('the downtime is never above the limit', () => {
    expect(Number(last(s).data.downtime)).toBeLessThanOrEqual(LIMIT_MS);
    expect(LINK_MIBS).toBe(1000);
  });
});

describe('live migration that does not converge (1200 MiB/s dirty > 1000 MiB/s link)', () => {
  it('Linux: after round 0 all 4096 MiB are dirty again (no progress), so QEMU switches to post-copy', () => {
    const s = runVmLife({ os: 'linux', scen: 'migrate', dirty: 1200 });
    expect(s.filter((x) => x.kind === 'round').map((x) => x.data.dirtied)).toEqual([4096]);
    expect(s.find((x) => x.kind === 'postcopy')!.data.mib).toBe(4096);
    // 4.096 s of pre-copy + 4.096 s to pull the rest = 8.192 s
    expect(last(s).data).toMatchObject({ mode: 'post', secs: 8.192 });
    expect(last(s).state.b.state).toBe('running');
  });
  it('Windows: Hyper-V has no post-copy; the lab stops without claiming what Hyper-V does next', () => {
    const s = runVmLife({ os: 'windows', scen: 'migrate', dirty: 1200 });
    expect(last(s).kind).toBe('giveup');
    expect(last(s).state.where).toBe('A');
  });
});
