import { describe, expect, it } from 'vitest';
import { aesEncrypt, aesRounds, expandKey, fromHex, hexBytes, modPow, RSA, rsaDecrypt, rsaEncrypt, rsaSign, rsaVerify } from '@/simulations/security/crypto';

describe('AES-128 (FIPS-197 Appendix C.1)', () => {
  const key = fromHex('000102030405060708090a0b0c0d0e0f');
  const pt = fromHex('00112233445566778899aabbccddeeff');
  it('the ciphertext', () => {
    expect(hexBytes(aesEncrypt(key, pt))).toBe('69c4e0d86a7b0430d8cdb78070b4c55a');
  });
  it('the round-by-round states: round[1].start and round[2].start', () => {
    const r = aesRounds(key, pt);
    expect(hexBytes(r[0].state)).toBe('00102030405060708090a0b0c0d0e0f0');
    expect(hexBytes(r[1].state)).toBe('89d810e8855ace682d1843d8cb128fe4');
  });
  it('the key schedule: the last round key (FIPS-197 C.1 round[10].k_sch)', () => {
    expect(hexBytes(expandKey(key)[10])).toBe('13111d7fe3944a17f307a78b4d2b30c5');
  });
  it('Appendix B example (key 2b7e1516…)', () => {
    expect(hexBytes(aesEncrypt(fromHex('2b7e151628aed2a6abf7158809cf4f3c'), fromHex('3243f6a8885a308d313198a2e0370734')))).toBe('3925841d02dc09fbdc118597196a0b32');
  });
});

describe('textbook RSA: p = 61, q = 53', () => {
  it('n = 3233, φ = 3120, e·d ≡ 1 (mod φ)', () => {
    expect(RSA.p * RSA.q).toBe(RSA.n);
    expect((RSA.p - 1) * (RSA.q - 1)).toBe(RSA.phi);
    expect((RSA.e * RSA.d) % RSA.phi).toBe(1);
  });
  it('encrypt 65 → 2790, decrypt 2790 → 65 (the worked example)', () => {
    expect(rsaEncrypt(65)).toBe(2790);
    expect(rsaDecrypt(2790)).toBe(65);
  });
  it('sign with d, verify with e; every message comes back', () => {
    for (const m of [0, 1, 2, 123, 3232]) {
      expect(rsaVerify(rsaSign(m))).toBe(m);
      expect(rsaDecrypt(rsaEncrypt(m))).toBe(m);
    }
    expect(modPow(4, 13, 497)).toBe(445);
  });
});
