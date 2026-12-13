import { describe, expect, it } from 'vitest';
import { runPrivesc, type PeConfig } from '@/simulations/security/privesc';

const C = (os: PeConfig['os'], fixed = false): PeConfig => ({ os, fixed });
const at = (c: PeConfig, kind: string) => runPrivesc(c).find((s) => s.kind === kind);
const rules = (c: PeConfig, kind: string) => at(c, kind)!.state.decision!.trace.map((x) => x.rule);

describe('Linux: a root cron job runs a script anyone may write', () => {
  it('bob may not read /etc/shadow (root:shadow 0640, he is “other”: ---)', () => {
    expect(at(C('linux'), 'try')!.data).toMatchObject({ ok: 0, err: 'EACCES' });
    expect(rules(C('linux'), 'try')).toEqual(['notRoot', 'notOwner', 'notGroup', 'other']);
  });
  it('0777: bob may write /opt/backup.sh (other = rwx); cron runs it as root; root reads /etc/shadow', () => {
    expect(at(C('linux'), 'write')!.data.ok).toBe(1);
    expect(at(C('linux'), 'edit')!.state.script.at(-1)).toContain("bob's line");
    expect(at(C('linux'), 'trigger')!.data.who).toBe('root');
    expect(rules(C('linux'), 'run')).toEqual(['root']);
    expect(runPrivesc(C('linux')).at(-1)!.data.escalated).toBe(1);
  });
  it('fixed (0755): the write is refused with EACCES and nothing else happens', () => {
    const run = runPrivesc(C('linux', true));
    expect(at(C('linux', true), 'write')!.data).toMatchObject({ ok: 0, err: 'EACCES' });
    expect(run.map((s) => s.kind)).toEqual(['start', 'try', 'write', 'done']);
    expect(run.at(-1)!.data.escalated).toBe(0);
  });
});

describe('Windows: a LocalSystem service runs an EXE that Users may modify', () => {
  it('bob’s token has no ACE on the salaries file: end of the DACL, access denied', () => {
    expect(at(C('windows'), 'try')!.data).toMatchObject({ ok: 0, err: 'ERROR_ACCESS_DENIED' });
    expect(rules(C('windows'), 'try').at(-1)).toBe('aceEnd');
  });
  it('Users: RWX lets bob replace backup.exe; the service then runs it as SYSTEM, which may read the file', () => {
    expect(rules(C('windows'), 'write').at(-1)).toBe('aceAllowAll');
    expect(at(C('windows'), 'trigger')!.data.who).toBe('SYSTEM');
    expect(at(C('windows'), 'run')!.data.ok).toBe(1);
  });
  it('fixed (Users: RX): the Users ACE grants no W, so the DACL ends without it', () => {
    expect(rules(C('windows', true), 'write').slice(-2)).toEqual(['aceAllow', 'aceEnd']);
    expect(runPrivesc(C('windows', true)).at(-1)!.data.escalated).toBe(0);
  });
  it('is deterministic', () => {
    for (const c of [C('linux'), C('linux', true), C('windows'), C('windows', true)]) expect(runPrivesc(c)).toEqual(runPrivesc(c));
  });
});
