/**
 * Real encryption, small enough to follow (Silberschatz §16.4; FIPS-197 AES; RSA as in Rivest–Shamir–Adleman 1978).
 *  - AES-128 on one 16-byte block, round by round. Checked against FIPS-197 Appendix C.1.
 *  - Textbook RSA with tiny primes (p = 61, q = 53): the classic worked example. Real keys are 2048 bits or more
 *    and use padding (OAEP for encryption, PSS or PKCS#1 v1.5 for signatures); the arithmetic is the same.
 */

// ---- AES-128 ----------------------------------------------------------------------------------------------------
const SBOX: number[] = (() => {
  // Build the S-box from its definition: the multiplicative inverse in GF(2^8), then the affine transform.
  const s = new Array<number>(256);
  let p = 1;
  let q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0); // p × 3
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 0xff;
    if (q & 0x80) q ^= 0x09; // q ÷ 3
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    s[p] = (x ^ 0x63) & 0xff;
  } while (p !== 1);
  s[0] = 0x63;
  return s;
})();
const xtime = (b: number) => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;

/** The 11 round keys (16 bytes each) of an AES-128 key. */
export function expandKey(key: number[]): number[][] {
  const w: number[][] = [];
  for (let i = 0; i < 4; i++) w.push(key.slice(4 * i, 4 * i + 4));
  let rcon = 1;
  for (let i = 4; i < 44; i++) {
    let t = [...w[i - 1]];
    if (i % 4 === 0) {
      t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
      rcon = xtime(rcon);
    }
    w.push(w[i - 4].map((b, j) => b ^ t[j]));
  }
  return Array.from({ length: 11 }, (_, r) => w.slice(4 * r, 4 * r + 4).flat());
}

export interface AesRound {
  round: number;
  /** The state after this round (16 bytes, column by column as in FIPS-197). */
  state: number[];
}

/** Encrypt one block; returns the state after the first AddRoundKey and after each of the 10 rounds. */
export function aesRounds(key: number[], block: number[]): AesRound[] {
  const rk = expandKey(key);
  let s = block.map((b, i) => b ^ rk[0][i]);
  const out: AesRound[] = [{ round: 0, state: [...s] }];
  for (let r = 1; r <= 10; r++) {
    s = s.map((b) => SBOX[b]); // SubBytes
    s = [0, 5, 10, 15, 4, 9, 14, 3, 8, 13, 2, 7, 12, 1, 6, 11].map((i) => s[i]); // ShiftRows
    if (r < 10) {
      // MixColumns
      const m: number[] = [];
      for (let c = 0; c < 4; c++) {
        const [a0, a1, a2, a3] = s.slice(4 * c, 4 * c + 4);
        m.push(xtime(a0) ^ xtime(a1) ^ a1 ^ a2 ^ a3, a0 ^ xtime(a1) ^ xtime(a2) ^ a2 ^ a3, a0 ^ a1 ^ xtime(a2) ^ xtime(a3) ^ a3, xtime(a0) ^ a0 ^ a1 ^ a2 ^ xtime(a3));
      }
      s = m;
    }
    s = s.map((b, i) => b ^ rk[r][i]); // AddRoundKey
    out.push({ round: r, state: [...s] });
  }
  return out;
}
export const aesEncrypt = (key: number[], block: number[]) => aesRounds(key, block)[10].state;

export const hexBytes = (b: number[]) => b.map((x) => x.toString(16).padStart(2, "0")).join("");
export const fromHex = (h: string) => Array.from({ length: h.length / 2 }, (_, i) => parseInt(h.slice(2 * i, 2 * i + 2), 16));
/** Text to exactly 16 bytes (padded with zeros). */
export const block16 = (s: string) => {
  const b = Array.from(new TextEncoder().encode(s)).slice(0, 16);
  while (b.length < 16) b.push(0);
  return b;
};

// ---- Textbook RSA --------------------------------------------------------------------------------------------
export const RSA = { p: 61, q: 53, n: 3233, phi: 3120, e: 17, d: 2753 } as const;
/** base^exp mod m, by square-and-multiply. */
export function modPow(base: number, exp: number, m: number): number {
  let r = 1;
  let b = base % m;
  let e = exp;
  while (e > 0) {
    if (e & 1) r = (r * b) % m;
    b = (b * b) % m;
    e = Math.floor(e / 2);
  }
  return r;
}
export const rsaEncrypt = (m: number) => modPow(m, RSA.e, RSA.n);
export const rsaDecrypt = (c: number) => modPow(c, RSA.d, RSA.n);
export const rsaSign = (h: number) => modPow(h, RSA.d, RSA.n);
export const rsaVerify = (sig: number) => modPow(sig, RSA.e, RSA.n);
