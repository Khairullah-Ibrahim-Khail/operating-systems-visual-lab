import { describe, expect, it } from 'vitest';
import { linuxCheck, modeString, runAccess, USERS, windowsCheck, type LinuxFile, type LinuxProc } from '@/simulations/security/access';

const proc = (name: keyof typeof USERS, euid?: number): LinuxProc => {
  const u = USERS[name];
  return { pid: 1, comm: 'bash', ruid: u.uid, euid: euid ?? u.uid, gid: u.gid, groups: u.groups, fds: [] };
};
const notes: LinuxFile = { path: '/home/alice/notes.txt', uid: 1000, gid: 1000, mode: 0o640 };
const plan: LinuxFile = { path: '/srv/project/plan.txt', uid: 1000, gid: 50, mode: 0o660, acl: { users: [{ uid: 1002, perm: 'r--' }], groups: [], mask: 'rw-' } };
const shadow: LinuxFile = { path: '/etc/shadow', uid: 0, gid: 42, mode: 0o640 };

describe('mode strings (ls -l)', () => {
  it('prints rwx triples and the set-user-ID s', () => {
    expect(modeString(0o640)).toBe('rw-r-----');
    expect(modeString(0o4755)).toBe('rwsr-xr-x');
    expect(modeString(0o4644)).toBe('rwSr--r--');
    expect(modeString(0o000)).toBe('---------');
  });
});

describe('Linux check order (acl(5) access check algorithm)', () => {
  it('owner class uses only the owner bits', () => {
    expect(linuxCheck(proc('alice'), notes, 'rw').ok).toBe(true);
    // Owner bits 0 → even the owner is refused (root is not).
    const locked = { ...notes, mode: 0o000 };
    expect(linuxCheck(proc('alice'), locked, 'r')).toMatchObject({ ok: false, err: 'EACCES' });
    expect(linuxCheck(proc('root'), locked, 'r').ok).toBe(true);
  });
  it('a user in no class falls to "other"', () => {
    const d = linuxCheck(proc('bob'), notes, 'r');
    expect(d.ok).toBe(false);
    expect(d.trace.at(-1)).toMatchObject({ rule: 'other', vars: { perm: '---' } });
  });
  it('root may read and write anything, but execute only if some x bit is set', () => {
    expect(linuxCheck(proc('root'), shadow, 'rw').ok).toBe(true);
    expect(linuxCheck(proc('root'), shadow, 'x').ok).toBe(false);
    expect(linuxCheck(proc('root'), { ...shadow, mode: 0o100 }, 'x').ok).toBe(true);
  });
  it('a named-user ACL entry is ANDed with the mask and decides alone', () => {
    // carol: user:carol:r-- & mask rw- = r-- → read yes, write no (other is never looked at).
    expect(linuxCheck(proc('carol'), plan, 'r').ok).toBe(true);
    const w = linuxCheck(proc('carol'), plan, 'w');
    expect(w.ok).toBe(false);
    expect(w.trace.at(-1)).toMatchObject({ rule: 'namedUser', vars: { eff: 'r--' } });
    // A tighter mask cuts the named entry and the group class too.
    const tight = { ...plan, acl: { ...plan.acl!, users: [{ uid: 1002, perm: 'rw-' }], mask: 'r--' } };
    expect(linuxCheck(proc('carol'), tight, 'w').ok).toBe(false);
    expect(linuxCheck(proc('bob'), tight, 'w').ok).toBe(false);
  });
  it('group class: bob is in staff (gid 50) so the group bits apply', () => {
    expect(linuxCheck(proc('bob'), plan, 'rw').ok).toBe(true);
    expect(linuxCheck(proc('dave'), plan, 'r').ok).toBe(false);
  });
  it('setuid: euid 0 opens /etc/shadow that alice herself cannot read', () => {
    expect(linuxCheck(proc('alice'), shadow, 'r').ok).toBe(false);
    expect(linuxCheck(proc('alice', 0), shadow, 'rw').ok).toBe(true);
  });
});

describe('Windows access check', () => {
  const t = (user: string, groups: string[], integrity: 'Low' | 'Medium' = 'Medium') => ({ user, groups, integrity });
  const obj = {
    path: 'C:\\Project\\plan.docx',
    owner: 'Alice',
    label: 'Medium' as const,
    dacl: [
      { type: 'deny' as const, sid: 'Interns', mask: 'W' },
      { type: 'allow' as const, sid: 'Staff', mask: 'RW' },
      { type: 'allow' as const, sid: 'Users', mask: 'R' },
    ],
  };
  it('an explicit deny ACE first stops Ivan even though Staff allows write', () => {
    const d = windowsCheck(t('Ivan', ['Interns', 'Staff', 'Users']), obj, 'W');
    expect(d).toMatchObject({ ok: false, err: 'ERROR_ACCESS_DENIED' });
    expect(d.trace.at(-1)).toMatchObject({ rule: 'aceDeny', vars: { i: 1 } });
  });
  it('a deny ACE for other rights is skipped: Ivan may still read', () => {
    expect(windowsCheck(t('Ivan', ['Interns', 'Staff', 'Users']), obj, 'R').ok).toBe(true);
  });
  it('the walk stops at the first ACE that completes the request', () => {
    const d = windowsCheck(t('Alice', ['Staff', 'Users']), obj, 'W');
    expect(d.ok).toBe(true);
    expect(d.trace.at(-1)).toMatchObject({ rule: 'aceAllowAll', vars: { i: 2 } });
  });
  it('reaching the end of the DACL without all rights means denied', () => {
    const d = windowsCheck(t('Bob', ['Users']), obj, 'W');
    expect(d.ok).toBe(false);
    expect(d.trace.at(-1)).toMatchObject({ rule: 'aceEnd' });
  });
  it('an empty DACL denies everyone', () => {
    expect(windowsCheck(t('Alice', ['Staff']), { ...obj, dacl: [] }, 'R').ok).toBe(false);
  });
  it('integrity: Low may read a Medium object but never write it (no-write-up)', () => {
    const cv = { path: 'cv.docx', owner: 'Alice', label: 'Medium' as const, dacl: [{ type: 'allow' as const, sid: 'Alice', mask: 'RW' }] };
    expect(windowsCheck(t('Alice', [], 'Low'), cv, 'R').ok).toBe(true);
    const w = windowsCheck(t('Alice', [], 'Low'), cv, 'W');
    expect(w.ok).toBe(false);
    expect(w.trace).toHaveLength(1);
    expect(w.trace[0].rule).toBe('micDeny');
    expect(windowsCheck(t('Alice', [], 'Medium'), cv, 'W').ok).toBe(true);
  });
});

describe('stories', () => {
  const verdicts = (s: Parameters<typeof runAccess>[0]) => runAccess(s).filter((x) => x.kind === 'decide').map((x) => `${x.data.who}:${x.data.want}:${x.data.ok}`);
  it('perm: alice r ok, bob r no, alice w ok, root r ok, after chmod 644 bob r ok', () => {
    expect(verdicts('perm')).toEqual(['alice:r:1', 'bob:r:0', 'alice:w:1', 'root:r:1', 'bob:r:1']);
    const ch = runAccess('perm').find((x) => x.kind === 'chmod')!;
    expect(ch.state.objects[0].lines.slice(0, 3)).toEqual([['mode', 'rw-r--r--'], ['owner', 'alice'], ['group', 'alice']]);
  });
  it('acl: carol r yes, carol w no, bob w yes, dave r no', () => {
    expect(verdicts('acl')).toEqual(['carol:r:1', 'carol:w:0', 'bob:w:1', 'dave:r:0']);
    const m = runAccess('acl')[0].state.matrix;
    expect(m).toEqual({ alice: { plan: 'rw-' }, bob: { plan: 'rw-' }, carol: { plan: 'r--' }, dave: { plan: '---' } });
  });
  it('setuid: cat shadow refused, exec passwd sets euid 0, then shadow opens rw', () => {
    const run = runAccess('setuid');
    expect(verdicts('setuid')).toEqual(['alice:r:0', 'alice:rw:1']);
    const ex = run.find((x) => x.kind === 'exec')!;
    expect(ex.state.subjects[0].lines.slice(0, 2)).toEqual([['uid', '1000 (alice)'], ['euid', '0 (root)']]);
    expect(ex.state.subjects[0].name).toMatch(/^passwd/);
  });
  it('handle: the open fd keeps its right after chmod 000; a new open fails', () => {
    const run = runAccess('handle');
    expect(verdicts('handle')).toEqual(['alice:r:1', 'alice:r:0']);
    const use = run.find((x) => x.kind === 'useFd')!;
    expect(use.state.subjects[0].lines).toContainEqual(['fd 3', 'notes.txt (r)']);
    expect(use.state.matrix.alice.notes).toBe('---');
  });
  it('dacl and mic verdicts', () => {
    expect(verdicts('dacl')).toEqual(['alice:W:1', 'ivan:W:0', 'ivan:R:1', 'bob:W:0']);
    expect(verdicts('mic')).toEqual(['alice:W:1', 'low:R:1', 'low:W:0']);
    expect(runAccess('mic')[0].state.matrix).toEqual({ alice: { docs: 'RW' }, low: { docs: 'R-' } });
  });
  it('is deterministic and every step is a snapshot', () => {
    for (const s of ['perm', 'acl', 'setuid', 'handle', 'dacl', 'mic'] as const) {
      expect(runAccess(s)).toEqual(runAccess(s));
      const run = runAccess(s);
      expect(run[0].kind).toBe('start');
      expect(run.at(-1)!.kind).toBe('done');
    }
  });
});
