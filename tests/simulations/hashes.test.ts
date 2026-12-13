import { describe, expect, it } from 'vitest';
import { md4, ntHash, sha256, utf16le, utf8 } from '@/simulations/security/hashes';

describe('SHA-256 (FIPS 180-4 test vectors)', () => {
  it('"" , "abc" and the two-block message', () => {
    expect(sha256(utf8(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256(utf8('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256(utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
});

describe('MD4 (RFC 1320 test suite)', () => {
  it('the published values', () => {
    expect(md4(utf8(''))).toBe('31d6cfe0d16ae931b73c59d7e0c089c0');
    expect(md4(utf8('a'))).toBe('bde52cb31de33e46245e05fbdbd6fb24');
    expect(md4(utf8('abc'))).toBe('a448017aaf21d8525fc10ae87aa6729d');
    expect(md4(utf8('message digest'))).toBe('d9130a8164549fe818874806e1c7014b');
    expect(md4(utf8('12345678901234567890123456789012345678901234567890123456789012345678901234567890'))).toBe('e33b4ddc9c38f2199c3e7b164fcc0536');
  });
  it('the NT hash is MD4 of UTF-16LE: "password" → 8846f7ea…, the well-known value', () => {
    expect(utf16le('ab')).toEqual([0x61, 0, 0x62, 0]);
    expect(ntHash('password')).toBe('8846f7eaee8fb117ad06bdd830b7586c');
  });
});
