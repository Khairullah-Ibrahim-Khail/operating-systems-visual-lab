import { describe, expect, it } from 'vitest';
import { CHUNK_MIB, CT_SCENS, DEFAULT_CAPS, MEM_MAX_MIB, cfsBandwidth, runContainer } from '@/simulations/virtualization/containers';

const last = (s: ReturnType<typeof runContainer>) => s[s.length - 1];

describe('CFS bandwidth control (cpu.max)', () => {
  it('"50000 100000" over 3 periods: 50 ms run + 50 ms throttled each, worked by hand', () => {
    // per period: ran = min(50000, 100000) = 50000 µs, throttled = 100000 − 50000 = 50000 µs
    expect(cfsBandwidth(50000, 100000, 3)).toEqual({
      periods: [
        { ranUs: 50000, throttledUs: 50000 },
        { ranUs: 50000, throttledUs: 50000 },
        { ranUs: 50000, throttledUs: 50000 },
      ],
      nrThrottled: 3,
      throttledUs: 150000,
      usageUs: 150000,
    });
  });
  it('"max": never throttled', () => {
    expect(cfsBandwidth(null, 100000, 3)).toMatchObject({ nrThrottled: 0, throttledUs: 0, usageUs: 300000 });
  });
  it('the lab run ends with 150 ms used in 300 ms of wall time: a 50 % share', () => {
    const d = last(runContainer({ scen: 'cpu', flag: true }));
    expect([d.data.used, d.data.wall, d.data.share]).toEqual([150, 300, 50]);
    expect(d.state.throttledMs).toBe(150);
  });
});

describe('memory.max', () => {
  it('200 MiB, 64 MiB chunks: 64, 128, 192 fit; 256 > 200 ends in the cgroup OOM killer', () => {
    const s = runContainer({ scen: 'memory', flag: true });
    expect(s.filter((x) => x.kind === 'alloc').map((x) => x.data.total)).toEqual([64, 128, 192]);
    expect(s.find((x) => x.kind === 'oom')!.data.at).toBe(4 * CHUNK_MIB);
    expect(4 * CHUNK_MIB).toBeGreaterThan(MEM_MAX_MIB);
    expect(last(s).state.outcome).toBe('killed');
    expect(last(s).state.host).toContainEqual(['memory.events', 'oom 1 · oom_kill 1']);
  });
  it('memory.current is reported in bytes', () => {
    const s = runContainer({ scen: 'memory', flag: true });
    expect(s.find((x) => x.kind === 'alloc')!.state.host).toContainEqual(['memory.current', String(64 * 1024 * 1024)]);
  });
  it('with no limit all 256 MiB are taken', () => {
    expect(last(runContainer({ scen: 'memory', flag: false })).data.total).toBe(256);
  });
});

describe('namespaces and privileges', () => {
  it('Docker keeps 14 capabilities by default, and SYS_ADMIN is not one of them', () => {
    expect(DEFAULT_CAPS).toHaveLength(14);
    expect(DEFAULT_CAPS).not.toContain('SYS_ADMIN');
  });
  it('the host’s sshd is invisible: kill gives ESRCH in both modes', () => {
    for (const flag of [false, true]) expect(runContainer({ scen: 'isolate', flag }).find((x) => x.kind === 'kill')!.data.err).toBe('ESRCH');
  });
  it('mounting the host disk: EPERM by default, works when --privileged', () => {
    const d = runContainer({ scen: 'isolate', flag: false });
    expect(d.find((x) => x.kind === 'mount')!.data.err).toBe('EPERM');
    expect(last(d).state.outcome).toBe('contained');
    const p = runContainer({ scen: 'isolate', flag: true });
    expect(p.find((x) => x.kind === 'mount')!.data.ok).toBe(1);
    expect(last(p).state.outcome).toBe('escaped');
  });
  it('nginx is PID 1 inside and 4242 on the host', () => {
    const ps = runContainer({ scen: 'isolate', flag: false }).find((x) => x.kind === 'ps')!.state;
    expect(ps.inside[0]).toEqual(['PID 1', 'nginx']);
    expect(ps.host[0]).toEqual(['PID 4242', 'nginx (container)']);
  });
});

describe('every run', () => {
  it('is deterministic and ends with an outcome', () => {
    for (const scen of CT_SCENS)
      for (const flag of [false, true]) {
        const a = runContainer({ scen, flag });
        expect(a).toEqual(runContainer({ scen, flag }));
        expect(last(a).state.outcome).not.toBeNull();
      }
  });
});
