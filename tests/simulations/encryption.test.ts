import { describe, expect, it } from 'vitest';
import { MODULE_BYTES, runEncryption, toyHash, type EncConfig } from '@/simulations/security/encryption';
import { aesEncrypt, block16, fromHex, hexBytes, RSA } from '@/simulations/security/crypto';

const C = (story: EncConfig['story'], os: EncConfig['os'] = 'linux', tampered = false): EncConfig => ({ story, os, tampered });
const find = (c: EncConfig, kind: string) => runEncryption(c).filter((s) => s.kind === kind);

describe('disk encryption', () => {
  it('the sector written to the SSD is AES-128 of the text with the disk key (computed independently here)', () => {
    const ct = hexBytes(aesEncrypt(fromHex('2b7e151628aed2a6abf7158809cf4f3c'), block16('salary: 90,000')));
    expect(find(C('disk'), 'write')[0].data.hex).toBe(ct);
    expect(find(C('disk'), 'write')[0].state.disk).toEqual([['sector', ct]]);
    expect(find(C('disk'), 'round').map((s) => s.data.r)).toEqual([0, 1, 2, 10]);
  });
  it('the plaintext block is the text padded with zero bytes', () => {
    expect(find(C('disk'), 'plain')[0].data.hex).toBe('73616c6172793a2039302c3030300000');
  });
});

describe('public-key encryption', () => {
  it('bob sends 65^17 mod 3233 = 2790; alice gets 65 back with d = 2753', () => {
    expect(find(C('public'), 'encrypt')[0].data.c).toBe(2790);
    expect(find(C('public'), 'decrypt')[0].data).toMatchObject({ c: 2790, m: 65 });
    expect(find(C('public'), 'eve')[0].data).toMatchObject({ n: 3233, p: 61, q: 53 });
    expect(RSA.p * RSA.q).toBe(3233);
  });
});

describe('signed kernel modules / drivers', () => {
  it('an unchanged module verifies (signature^e mod n = its hash) and loads', () => {
    for (const os of ['linux', 'windows'] as const) {
      const v = find(C('sign', os), 'verify')[0];
      expect(v.data.h2).toBe(toyHash(MODULE_BYTES[os]));
      expect(v.data.ok).toBe(1);
    }
  });
  it('a changed module has a different hash, so the check fails and it is not loaded', () => {
    const run = runEncryption(C('sign', 'linux', true));
    expect(run.some((s) => s.kind === 'tamper')).toBe(true);
    const v = run.find((s) => s.kind === 'verify')!;
    expect(v.data.h2).not.toBe(v.data.back);
    expect(run.find((s) => s.kind === 'load')!.data.ok).toBe(0);
  });
  it('is deterministic', () => {
    for (const c of [C('disk'), C('public'), C('sign'), C('sign', 'windows', true)]) expect(runEncryption(c)).toEqual(runEncryption(c));
  });
});
