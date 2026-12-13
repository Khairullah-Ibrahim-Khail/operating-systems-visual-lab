import { describe, expect, it } from 'vitest';
import { ACCOUNTS, recordOf, runAuth, sameHash, storedHash, type AuthConfig } from '@/simulations/security/auth';
import { ntHash, sha256, utf8 } from '@/simulations/security/hashes';

const C = (os: AuthConfig['os'], right = true, salt = true): AuthConfig => ({ os, right, salt });
const [alice, bob, carol] = ACCOUNTS;
const last = (c: AuthConfig) => runAuth(c).at(-1)!;

describe('checking a password', () => {
  it('Linux: the right password hashes (with alice’s salt) to the stored hash; a wrong one does not', () => {
    const ok = runAuth(C('linux'));
    expect(ok.find((s) => s.kind === 'hash')!.data.out).toBe(sha256(utf8('Qw7rT2sunflower')));
    expect(ok.find((s) => s.kind === 'compare')!.data.match).toBe(1);
    expect(runAuth(C('linux', false)).find((s) => s.kind === 'compare')!.data.match).toBe(0);
  });
  it('Windows: LSASS computes the NT hash of what was typed; no salt step', () => {
    const run = runAuth(C('windows'));
    expect(run.some((s) => s.kind === 'salt')).toBe(false);
    expect(run.find((s) => s.kind === 'hash')!.data.out).toBe(ntHash('sunflower'));
    expect(run.find((s) => s.kind === 'result')!.data.ok).toBe(1);
  });
  it('the records have the real field layouts (shadow: 9 fields; pwdump: user:RID:LM:NT:::)', () => {
    expect(recordOf(C('linux'), alice).split(':').length).toBe(9);
    expect(recordOf(C('windows'), alice)).toBe(`alice:1001:aad3b435b51404eeaad3b435b51404ee:${ntHash('sunflower')}:::`);
  });
});

describe('what the salt changes', () => {
  it('bob and carol both use "letmein": same hash without salt (and on Windows), different with salt', () => {
    expect(sameHash(C('linux', true, false), bob, carol)).toBe(true);
    expect(sameHash(C('linux', true, true), bob, carol)).toBe(false);
    expect(sameHash(C('windows'), bob, carol)).toBe(true);
    expect(storedHash(C('windows'), bob)).toBe(ntHash('letmein'));
  });
  it('the attack: 4 guesses; without salt 4 hashes find both, with salt 4 × 3 = 12 hashes find the same two', () => {
    const plain = last(C('linux', true, false));
    expect(plain.state.hashesDone).toBe(4);
    expect(plain.state.cracked).toEqual([
      { user: 'bob', password: 'letmein' },
      { user: 'carol', password: 'letmein' },
    ]);
    const salted = last(C('linux', true, true));
    expect(salted.state.hashesDone).toBe(12);
    expect(salted.state.cracked.map((x) => x.user)).toEqual(['bob', 'carol']);
    expect(last(C('windows')).state.hashesDone).toBe(4);
  });
  it('alice’s strong password is never cracked; the run is deterministic', () => {
    for (const c of [C('linux'), C('linux', true, false), C('windows')]) {
      expect(last(c).state.cracked.some((x) => x.user === 'alice')).toBe(false);
      expect(runAuth(c)).toEqual(runAuth(c));
    }
  });
});
