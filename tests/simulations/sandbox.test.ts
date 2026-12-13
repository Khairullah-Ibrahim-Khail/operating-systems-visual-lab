import { describe, expect, it } from 'vitest';
import { runSandbox, seccompAction, type SbConfig } from '@/simulations/security/sandbox';

const C = (os: SbConfig['os'], sandbox: boolean, lsm: SbConfig['lsm'] = 'apparmor'): SbConfig => ({ os, sandbox, lsm });
const results = (cfg: SbConfig) => runSandbox(cfg).at(-1)!.state.results.map((r) => r && [r.req, r.ok, r.ret]);
const layersOf = (cfg: SbConfig, req: string) =>
  runSandbox(cfg)
    .filter((s) => s.kind === 'layer' && s.data.req === req)
    .map((s) => `${s.data.layer}:${s.data.verdict}`);

describe('the seccomp filter (sees only the call number)', () => {
  it('allow-list, socket → EPERM, everything else → kill', () => {
    expect(seccompAction('openat')).toBe('ALLOW');
    expect(seccompAction('socket')).toBe('ERRNO(EPERM)');
    expect(seccompAction('execve')).toBe('KILL_PROCESS');
    expect(seccompAction('ptrace')).toBe('KILL_PROCESS');
  });
});

describe('Linux', () => {
  it('no sandbox: all four succeed and the attacker gets the key, the network and a shell', () => {
    expect(results(C('linux', false))).toEqual([
      ['doc', true, 'fd 3'],
      ['key', true, 'fd 4'],
      ['net', true, 'fd 4 (a TCP socket)'],
      ['shell', true, '/bin/sh is running'],
    ]);
    expect(runSandbox(C('linux', false)).at(-1)!.state.stolen).toEqual(['id_rsa', '93.184.216.34:443', 'shell']);
  });

  it('sandbox (AppArmor): DAC allows the key (alice owns it, 0600), only the LSM says no', () => {
    expect(layersOf(C('linux', true), 'key')).toEqual(['seccomp:pass', 'dac:pass', 'lsm:deny']);
    expect(results(C('linux', true))).toEqual([
      ['doc', true, 'fd 3'],
      ['key', false, '-1 EACCES (Permission denied)'],
      ['net', false, '-1 EPERM (Operation not permitted)'],
      ['shell', false, 'killed by SIGSYS'],
    ]);
  });

  it('seccomp stops socket() and execve() before any other layer is asked', () => {
    expect(layersOf(C('linux', true), 'net')).toEqual(['seccomp:deny']);
    expect(layersOf(C('linux', true), 'shell')).toEqual(['seccomp:kill']);
  });

  it('the audit lines are in the real formats (AppArmor, SELinux AVC, seccomp kill: SIGSYS 31, execve 59)', () => {
    const aa = runSandbox(C('linux', true)).at(-1)!.state.log;
    expect(aa[0]).toContain('apparmor="DENIED" operation="open" profile="viewer" name="/home/alice/.ssh/id_rsa"');
    expect(aa[1]).toContain('type=SECCOMP');
    expect(aa[1]).toContain('sig=31');
    expect(aa[1]).toContain('syscall=59');
    expect(aa[1]).toContain('code=0x80000000');
    const se = runSandbox(C('linux', true, 'selinux')).at(-1)!.state.log;
    expect(se[0]).toContain('avc:  denied  { read }');
    expect(se[0]).toContain('scontext=unconfined_u:unconfined_r:viewer_t:s0 tcontext=unconfined_u:object_r:ssh_home_t:s0 tclass=file');
  });

  it('after the kill nothing else runs', () => {
    const run = runSandbox(C('linux', true));
    expect(run.at(-1)!.state.alive).toBe(false);
    expect(run.filter((s) => s.kind === 'ask').length).toBe(4);
  });
});

describe('Windows (AppContainer)', () => {
  it('no sandbox: everything succeeds; the AppContainer check is not asked', () => {
    expect(results(C('windows', false)).map((r) => r![1])).toEqual([true, true, true, true]);
    expect(layersOf(C('windows', false), 'key')).toEqual(['mic:pass', 'user:pass', 'appc:notAsked']);
  });

  it('sandbox: the user check passes for the key, the AppContainer check fails', () => {
    expect(layersOf(C('windows', true), 'key')).toEqual(['mic:pass', 'user:pass', 'appc:deny']);
    expect(results(C('windows', true))).toEqual([
      ['doc', true, 'a file handle'],
      ['key', false, 'ERROR_ACCESS_DENIED (5)'],
      ['net', false, 'WSAEACCES (10013)'],
      ['shell', false, 'ERROR_ACCESS_DENIED (5)'],
    ]);
    expect(runSandbox(C('windows', true)).at(-1)!.state.stolen).toEqual([]);
  });

  it('is deterministic', () => {
    for (const os of ['linux', 'windows'] as const) for (const s of [false, true]) expect(runSandbox(C(os, s))).toEqual(runSandbox(C(os, s)));
  });
});
