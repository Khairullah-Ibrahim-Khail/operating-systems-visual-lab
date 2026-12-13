import { ntHash, sha256, utf8 } from "./hashes";

/**
 * Checking a password, and what a salt changes (Silberschatz §16.5.1; Linux shadow(5), crypt(5), pam_unix(8);
 * Microsoft “Passwords technical overview”, “Security Accounts Manager”).
 *
 * The system never stores the password. It stores a hash of it. At login the program hashes what was typed and
 * compares the two hashes.
 *
 * Linux: /etc/shadow (readable only by root) holds, per user, a random salt and the hash of salt + password.
 *   In this lab the hash is one SHA-256 of salt‖password, so every byte can be followed. Real systems use a slow
 *   password hash that repeats its work thousands of times on purpose: yescrypt ("$y$", Debian 11+, Ubuntu 22.04+,
 *   Fedora 35+) or SHA-512-crypt ("$6$", RHEL). The “salt off” switch shows what would go wrong without a salt;
 *   no real Linux system works that way.
 * Windows: a local account's password is stored in the SAM (encrypted on disk with the boot key) as the NT hash:
 *   MD4 of the password in UTF-16LE. It has no salt, so the same password gives the same NT hash on every PC.
 *   LSASS computes the NT hash of what was typed and compares it. (Domain accounts are checked by a domain
 *   controller with Kerberos; not shown here.)
 */

export type AuthOs = "linux" | "windows";
export interface AuthConfig {
  os: AuthOs;
  /** Did alice type her real password? */
  right: boolean;
  /** Linux only: salt the hashes (always on in real Linux; Windows NT hashes have none). */
  salt: boolean;
}

export interface Account {
  user: string;
  password: string;
  salt: string;
  rid: number;
}
export const ACCOUNTS: Account[] = [
  { user: "alice", password: "sunflower", salt: "Qw7rT2", rid: 1001 },
  { user: "bob", password: "letmein", salt: "x9LmP4", rid: 1002 },
  { user: "carol", password: "letmein", salt: "Hb3sK8", rid: 1003 },
];
export const WRONG = "sunflowr";
/** The attacker's list of common passwords. */
export const WORDLIST = ["123456", "password", "letmein", "qwerty"];

/** The stored hash of a password for an account, as the system computes it. */
export function storedHash(cfg: AuthConfig, a: Account, password = a.password): string {
  if (cfg.os === "windows") return ntHash(password);
  return sha256(utf8((cfg.salt ? a.salt : "") + password));
}
/** The record the system keeps on disk. */
export function recordOf(cfg: AuthConfig, a: Account): string {
  if (cfg.os === "windows") return `${a.user}:${a.rid}:aad3b435b51404eeaad3b435b51404ee:${storedHash(cfg, a)}:::`;
  return cfg.salt ? `${a.user}:$demo$${a.salt}$${storedHash(cfg, a)}:20000:0:99999:7:::` : `${a.user}:$demo$$${storedHash(cfg, a)}:20000:0:99999:7:::`;
}

export interface AuthState {
  typed: string;
  computed: string;
  stored: string;
  match: boolean | null;
  loggedIn: boolean;
  /** Attack phase. */
  stolen: boolean;
  word: string;
  hashesDone: number;
  cracked: Array<{ user: string; password: string }>;
}
export type AuthKind = "start" | "type" | "read" | "salt" | "hash" | "compare" | "result" | "steal" | "guess" | "done";
export interface AuthStep {
  kind: AuthKind;
  data: Record<string, string | number>;
  state: AuthState;
}

export function runAuth(cfg: AuthConfig): AuthStep[] {
  const salted = cfg.os === "linux" && cfg.salt;
  const c: AuthConfig = { ...cfg, salt: salted };
  const steps: AuthStep[] = [];
  const st: AuthState = { typed: "", computed: "", stored: "", match: null, loggedIn: false, stolen: false, word: "", hashesDone: 0, cracked: [] };
  const push = (kind: AuthKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as AuthState });
  const alice = ACCOUNTS[0];

  push("start", { os: c.os });
  // 1. alice types her name and a password.
  st.typed = cfg.right ? alice.password : WRONG;
  push("type", { user: alice.user, len: st.typed.length });
  // 2. Read her record from /etc/shadow or the SAM.
  st.stored = storedHash(c, alice);
  push("read", { user: alice.user, record: recordOf(c, alice), salt: salted ? alice.salt : "" });
  // 3. Put the salt in front (Linux).
  if (salted) push("salt", { salt: alice.salt, input: alice.salt + st.typed });
  // 4. Hash what was typed.
  st.computed = c.os === "windows" ? ntHash(st.typed) : sha256(utf8((salted ? alice.salt : "") + st.typed));
  push("hash", { fn: c.os === "windows" ? "MD4(UTF-16LE(password))" : salted ? "SHA-256(salt + password)" : "SHA-256(password)", out: st.computed });
  // 5. Compare.
  st.match = st.computed === st.stored;
  push("compare", { match: st.match ? 1 : 0 });
  st.loggedIn = st.match;
  push("result", { ok: st.match ? 1 : 0 });

  // ---- An attacker copies the file (this needs root or admin) and tries common passwords. ----
  st.stolen = true;
  st.typed = "";
  st.computed = "";
  st.match = null;
  push("steal", { file: c.os === "windows" ? "SAM" : "/etc/shadow" });
  const left = ACCOUNTS.map((a) => ({ a, hash: storedHash(c, a) }));
  for (const word of WORDLIST) {
    st.word = word;
    const found: string[] = [];
    if (salted) {
      // Each user has a different salt, so each guess must be hashed once per user.
      for (const { a, hash } of left) {
        st.hashesDone++;
        if (storedHash(c, a, word) === hash && !st.cracked.some((x) => x.user === a.user)) {
          st.cracked.push({ user: a.user, password: word });
          found.push(a.user);
        }
      }
    } else {
      // No salt: one hash of the guess is compared with every stored hash at once.
      st.hashesDone++;
      const h = storedHash(c, ACCOUNTS[0], word);
      for (const { a, hash } of left)
        if (h === hash && !st.cracked.some((x) => x.user === a.user)) {
          st.cracked.push({ user: a.user, password: word });
          found.push(a.user);
        }
    }
    push("guess", { word, hash: salted ? "" : storedHash(c, ACCOUNTS[0], word), found: found.join(", "), n: found.length });
  }
  st.word = "";
  push("done", { cracked: st.cracked.length, hashes: st.hashesDone });
  return steps;
}

/** Do two accounts with the same password have the same stored hash? */
export const sameHash = (cfg: AuthConfig, a: Account, b: Account) => storedHash({ ...cfg, salt: cfg.os === "linux" && cfg.salt }, a) === storedHash({ ...cfg, salt: cfg.os === "linux" && cfg.salt }, b);
