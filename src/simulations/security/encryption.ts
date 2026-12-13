import { aesRounds, block16, hexBytes, RSA, rsaDecrypt, rsaEncrypt, rsaSign, rsaVerify } from "./crypto";
import { sha256 } from "./hashes";

/**
 * Where an OS uses encryption, with the real algorithms on tiny inputs (Silberschatz §16.4).
 *  - disk: full-disk encryption. Linux dm-crypt/LUKS2 and Windows BitLocker encrypt every sector with AES; the
 *    key sits in RAM once unlocked (passphrase, or released by the TPM). Real disks use AES-XTS, which also
 *    mixes in the sector number; this lab encrypts one 16-byte block with plain AES-128 so each round can be seen.
 *  - public: public-key encryption. Anyone may encrypt with alice's public key (n, e); only her private key d
 *    decrypts. Textbook RSA with n = 61 × 53; real keys are 2048+ bits, where factoring n is out of reach.
 *  - sign: a digital signature. The vendor signs the hash of a kernel module / driver with its private key; the
 *    kernel checks it with the public key built into it before loading the code. Here the hash is cut down to a
 *    number below n so the tiny key can sign it; real signatures sign the full SHA-256 hash with a big key.
 */

export type EncStory = "disk" | "public" | "sign";
export const ENC_STORIES: EncStory[] = ["disk", "public", "sign"];
export type EncOs = "linux" | "windows";
export interface EncConfig {
  story: EncStory;
  os: EncOs;
  /** sign story: the module was changed after it was signed. */
  tampered: boolean;
}

export interface EncState {
  /** Values held in RAM (key material and data), as [name, value]. */
  ram: Array<[string, string]>;
  /** What is on the SSD / on the wire. */
  disk: Array<[string, string]>;
  /** The CPU's current work. */
  cpu: Array<[string, string]>;
  ok: boolean | null;
}
export type EncKind = "start" | "unlock" | "plain" | "round" | "rounds" | "write" | "steal" | "read" | "publish" | "encrypt" | "send" | "eve" | "decrypt" | "hash" | "signIt" | "ship" | "tamper" | "verify" | "load" | "done";
export interface EncStep {
  kind: EncKind;
  data: Record<string, string | number>;
  state: EncState;
}

export const DISK_KEY = "2b7e151628aed2a6abf7158809cf4f3c";
export const SECTOR_TEXT = "salary: 90,000";
export const MESSAGE = 65;
export const MODULE = { linux: "wifi.ko", windows: "wifi.sys" } as const;
export const MODULE_BYTES = { linux: "ELF … wifi driver code v1.0", windows: "MZ … wifi driver code v1.0" } as const;
export const toyHash = (bytes: string) => parseInt(sha256(Array.from(new TextEncoder().encode(bytes))).slice(0, 4), 16) % RSA.n;

export function runEncryption(cfg: EncConfig): EncStep[] {
  const steps: EncStep[] = [];
  const st: EncState = { ram: [], disk: [], cpu: [], ok: null };
  const push = (kind: EncKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as EncState });
  const set = (list: Array<[string, string]>, name: string, value: string) => {
    const i = list.findIndex(([n]) => n === name);
    if (i >= 0) list[i] = [name, value];
    else list.push([name, value]);
  };
  push("start", { story: cfg.story, os: cfg.os });

  if (cfg.story === "disk") {
    const key = Array.from({ length: 16 }, (_, i) => parseInt(DISK_KEY.slice(2 * i, 2 * i + 2), 16));
    const pt = block16(SECTOR_TEXT);
    st.disk = [["sector", "(encrypted)"]];
    set(st.ram, "key", DISK_KEY);
    push("unlock", { by: cfg.os === "linux" ? "passphrase / TPM" : "TPM" });
    set(st.ram, "data", SECTOR_TEXT);
    push("plain", { hex: hexBytes(pt) });
    const rounds = aesRounds(key, pt);
    for (const r of [0, 1, 2]) {
      st.cpu = [["round", String(r)], ["state", hexBytes(rounds[r].state)]];
      push("round", { r, hex: hexBytes(rounds[r].state) });
    }
    st.cpu = [["rounds", "3–9"], ["state", hexBytes(rounds[9].state)]];
    push("rounds", { hex: hexBytes(rounds[9].state) });
    const ct = hexBytes(rounds[10].state);
    st.cpu = [["round", "10"], ["state", ct]];
    push("round", { r: 10, hex: ct });
    st.disk = [["sector", ct]];
    st.cpu = [];
    push("write", { hex: ct });
    // A thief takes the SSD to another PC: no key there.
    push("steal", { hex: ct });
    // Back on alice's PC, reading decrypts with the same key (AES is symmetric: one key both ways).
    st.ok = true;
    push("read", { text: SECTOR_TEXT });
    push("done", {});
    return steps;
  }

  if (cfg.story === "public") {
    set(st.ram, "alice: private d", String(RSA.d));
    st.disk = [["alice's public key", `n = ${RSA.n}, e = ${RSA.e}`]];
    push("publish", { n: RSA.n, e: RSA.e });
    set(st.ram, "bob: message", String(MESSAGE));
    const c = rsaEncrypt(MESSAGE);
    st.cpu = [["bob computes", `${MESSAGE}^${RSA.e} mod ${RSA.n}`], ["result", String(c)]];
    push("encrypt", { m: MESSAGE, c });
    st.disk.push(["on the network", String(c)]);
    st.cpu = [];
    push("send", { c });
    // eve sees n, e and c. To find d she must factor n.
    push("eve", { n: RSA.n, p: RSA.p, q: RSA.q, c });
    const m = rsaDecrypt(c);
    st.cpu = [["alice computes", `${c}^${RSA.d} mod ${RSA.n}`], ["result", String(m)]];
    st.ok = m === MESSAGE;
    push("decrypt", { c, m });
    push("done", {});
    return steps;
  }

  // ---- sign ----
  const mod = MODULE[cfg.os];
  const h = toyHash(MODULE_BYTES[cfg.os]);
  st.cpu = [["hash", `SHA-256 → ${h}`]];
  push("hash", { h, file: mod });
  const s = rsaSign(h);
  set(st.ram, "vendor: private d", String(RSA.d));
  st.cpu = [["vendor signs", `${h}^${RSA.d} mod ${RSA.n}`], ["signature", String(s)]];
  push("signIt", { h, s });
  st.ram = [["kernel: public key", `n = ${RSA.n}, e = ${RSA.e}`]];
  st.disk = [[mod, MODULE_BYTES[cfg.os]], ["signature", String(s)]];
  st.cpu = [];
  push("ship", { file: mod, s });
  let bytes: string = MODULE_BYTES[cfg.os];
  if (cfg.tampered) {
    bytes = bytes.replace("v1.0", "v1.0 + backdoor");
    st.disk[0] = [mod, bytes];
    push("tamper", { file: mod });
  }
  const h2 = toyHash(bytes);
  const back = rsaVerify(s);
  st.cpu = [["hash of the file", String(h2)], ["signature^e mod n", String(back)]];
  st.ok = h2 === back;
  push("verify", { h2, back, ok: st.ok ? 1 : 0 });
  push("load", { ok: st.ok ? 1 : 0, file: mod });
  push("done", {});
  return steps;
}
