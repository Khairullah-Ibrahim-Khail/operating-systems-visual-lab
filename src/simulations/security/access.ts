/**
 * Access control as the kernels really decide it (Silberschatz §17.4–17.6; Linux acl(5) “ACCESS CHECK
 * ALGORITHM”, credentials(7), capabilities(7); Microsoft “How DACLs Control Access to an Object” and
 * “Mandatory Integrity Control”).
 *
 * Linux (POSIX): a process has a real and an effective user ID, a group ID and supplementary groups. On open()
 * the kernel checks, in this order, and stops at the first class that matches:
 *   1. effective UID 0 (CAP_DAC_OVERRIDE): read and write are allowed (execute needs at least one x bit);
 *   2. the file’s owner: the owner bits;
 *   3. a named-user ACL entry: that entry, AND the ACL mask;
 *   4. the owning group or a named-group entry the process is in: allowed if one of them grants it (AND mask);
 *      if some match but none grants it, denied;
 *   5. everyone else: the “other” bits.
 * The rights are checked once, at open(); the file descriptor then carries them (like a capability).
 * Running a set-user-ID program changes the effective UID to the program file’s owner: a domain switch.
 *
 * Windows: a process has an access token (user SID, group SIDs, integrity level). An object has a security
 * descriptor (owner, DACL, integrity label). First the integrity check: a process may not write to an object
 * with a higher integrity level (no-write-up). Then the DACL is walked in order: an access-denied ACE that
 * matches a SID in the token and any requested right → denied at once; an access-allowed ACE adds its rights;
 * when every requested right is granted → allowed; at the end of the list → denied. Windows puts explicit deny
 * ACEs first. The granted rights are stored in the handle.
 */

export type Right = "r" | "w" | "x";
export type AccessStory = "perm" | "acl" | "setuid" | "handle" | "dacl" | "mic";
export const ACCESS_STORIES: AccessStory[] = ["perm", "acl", "setuid", "handle", "dacl", "mic"];
export const STORY_OS: Record<AccessStory, "linux" | "windows"> = { perm: "linux", acl: "linux", setuid: "linux", handle: "linux", dacl: "windows", mic: "windows" };

// ---- Linux ---------------------------------------------------------------------------------------------------
export interface LinuxUser {
  name: string;
  uid: number;
  gid: number;
  groups: number[];
}
export const GROUPS: Record<number, string> = { 0: "root", 42: "shadow", 50: "staff", 1000: "alice", 1001: "bob", 1002: "carol", 1003: "dave" };
export const USERS: Record<string, LinuxUser> = {
  root: { name: "root", uid: 0, gid: 0, groups: [0] },
  alice: { name: "alice", uid: 1000, gid: 1000, groups: [1000, 50] },
  bob: { name: "bob", uid: 1001, gid: 1001, groups: [1001, 50] },
  carol: { name: "carol", uid: 1002, gid: 1002, groups: [1002] },
  dave: { name: "dave", uid: 1003, gid: 1003, groups: [1003] },
};
export interface PosixAcl {
  users: Array<{ uid: number; perm: string }>;
  groups: Array<{ gid: number; perm: string }>;
  mask: string;
}
export interface LinuxFile {
  path: string;
  uid: number;
  gid: number;
  /** Octal mode including the set-user-ID bit (04000). */
  mode: number;
  acl?: PosixAcl;
}
export interface LinuxProc {
  pid: number;
  comm: string;
  ruid: number;
  euid: number;
  gid: number;
  groups: number[];
  /** Open file descriptors and the rights each was opened with. */
  fds: Array<{ fd: number; path: string; rights: string }>;
}

const bitsOf = (mode: number, shift: number) => ((mode >> shift) & 7);
export const rwx = (b: number) => `${b & 4 ? "r" : "-"}${b & 2 ? "w" : "-"}${b & 1 ? "x" : "-"}`;
export const modeString = (m: number) => `${rwx(bitsOf(m, 6)).replace(/x$/, m & 0o4000 ? "s" : "x").replace(/-$/, m & 0o4000 ? "S" : "-")}${rwx(bitsOf(m, 3))}${rwx(bitsOf(m, 0))}`;
const permHas = (perm: string, want: string) => [...want].every((c) => perm.includes(c));
const andMask = (perm: string, mask: string) => [...perm].map((c, i) => (c !== "-" && mask[i] === c ? c : "-")).join("");

export interface Decision {
  ok: boolean;
  /** The rules looked at, in order; the last one decided. */
  trace: Array<{ rule: string; vars: Record<string, string | number>; hit: boolean }>;
  /** Linux errno or the Windows error, when denied. */
  err?: string;
}

/** The Linux permission check for a process opening a file with the wanted rights (“r”, “w”, “rw”, “x”). */
export function linuxCheck(p: LinuxProc, f: LinuxFile, want: string): Decision {
  const trace: Decision["trace"] = [];
  const mode = f.mode;
  if (p.euid === 0) {
    const anyX = (mode & 0o111) !== 0;
    const ok = !want.includes("x") || anyX;
    trace.push({ rule: "root", vars: { want }, hit: true });
    return { ok, trace, err: ok ? undefined : "EACCES" };
  }
  trace.push({ rule: "notRoot", vars: { euid: p.euid }, hit: false });
  if (p.euid === f.uid) {
    const perm = rwx(bitsOf(mode, 6));
    const ok = permHas(perm, want);
    trace.push({ rule: "owner", vars: { perm, want }, hit: true });
    return { ok, trace, err: ok ? undefined : "EACCES" };
  }
  trace.push({ rule: "notOwner", vars: { owner: f.uid }, hit: false });
  const acl = f.acl;
  if (acl) {
    const named = acl.users.find((u) => u.uid === p.euid);
    if (named) {
      const eff = andMask(named.perm, acl.mask);
      const ok = permHas(eff, want);
      trace.push({ rule: "namedUser", vars: { perm: named.perm, mask: acl.mask, eff, want }, hit: true });
      return { ok, trace, err: ok ? undefined : "EACCES" };
    }
  }
  // Group class: the owning group (bits 3–5, or with an ACL the owning-group entry masked) and named groups.
  const inGroup = (g: number) => p.gid === g || p.groups.includes(g);
  const matches: Array<{ who: string; perm: string }> = [];
  if (inGroup(f.gid)) matches.push({ who: GROUPS[f.gid] ?? String(f.gid), perm: acl ? andMask(rwx(bitsOf(mode, 3)), acl.mask) : rwx(bitsOf(mode, 3)) });
  for (const g of acl?.groups ?? []) if (inGroup(g.gid)) matches.push({ who: GROUPS[g.gid] ?? String(g.gid), perm: andMask(g.perm, acl!.mask) });
  if (matches.length) {
    const good = matches.find((m) => permHas(m.perm, want));
    trace.push({ rule: "group", vars: { who: (good ?? matches[0]).who, perm: (good ?? matches[0]).perm, want }, hit: true });
    return { ok: !!good, trace, err: good ? undefined : "EACCES" };
  }
  trace.push({ rule: "notGroup", vars: { group: GROUPS[f.gid] ?? f.gid }, hit: false });
  const perm = rwx(bitsOf(mode, 0));
  const ok = permHas(perm, want);
  trace.push({ rule: "other", vars: { perm, want }, hit: true });
  return { ok, trace, err: ok ? undefined : "EACCES" };
}

// ---- Windows -------------------------------------------------------------------------------------------------
export type Integrity = "Low" | "Medium" | "High" | "System";
const LEVEL: Record<Integrity, number> = { Low: 1, Medium: 2, High: 3, System: 4 };
export interface Token {
  user: string;
  groups: string[];
  integrity: Integrity;
}
export interface Ace {
  type: "deny" | "allow";
  sid: string;
  /** R read, W write, X execute (simplified access mask). */
  mask: string;
}
export interface WinObject {
  path: string;
  owner: string;
  dacl: Ace[];
  label: Integrity;
}
export function windowsCheck(t: Token, o: WinObject, want: string): Decision {
  const trace: Decision["trace"] = [];
  const sids = [t.user, ...t.groups];
  // Mandatory Integrity Control first: no-write-up.
  if (want.includes("W") && LEVEL[t.integrity] < LEVEL[o.label]) {
    trace.push({ rule: "micDeny", vars: { mine: t.integrity, its: o.label }, hit: true });
    return { ok: false, trace, err: "ERROR_ACCESS_DENIED" };
  }
  trace.push({ rule: "micOk", vars: { mine: t.integrity, its: o.label }, hit: false });
  let granted = "";
  for (let i = 0; i < o.dacl.length; i++) {
    const a = o.dacl[i];
    const mine = sids.includes(a.sid);
    const overlap = [...want].filter((c) => a.mask.includes(c)).join("");
    if (!mine) {
      trace.push({ rule: "aceSkip", vars: { i: i + 1, type: a.type, sid: a.sid, mask: a.mask, why: "notMine" }, hit: false });
      continue;
    }
    if (a.type === "deny") {
      if (overlap) {
        trace.push({ rule: "aceDeny", vars: { i: i + 1, sid: a.sid, mask: a.mask, bits: overlap }, hit: true });
        return { ok: false, trace, err: "ERROR_ACCESS_DENIED" };
      }
      trace.push({ rule: "aceSkip", vars: { i: i + 1, type: a.type, sid: a.sid, mask: a.mask, why: "otherRights" }, hit: false });
      continue;
    }
    granted = [...new Set([...granted, ...overlap])].join("");
    const all = [...want].every((c) => granted.includes(c));
    trace.push({ rule: all ? "aceAllowAll" : "aceAllow", vars: { i: i + 1, sid: a.sid, mask: a.mask, got: granted || "—" }, hit: all });
    if (all) return { ok: true, trace };
  }
  trace.push({ rule: "aceEnd", vars: { got: granted || "—", want }, hit: true });
  return { ok: false, trace, err: "ERROR_ACCESS_DENIED" };
}

// ---- The stories ----------------------------------------------------------------------------------------------
export type AccessKind = "start" | "request" | "decide" | "exec" | "chmod" | "useFd" | "done";
/** One line of a credential or of a file's metadata: a name and its value, e.g. ["euid", "0 (root)"]. */
export type Field = [string, string];
export interface Subject {
  id: string;
  /** The program, e.g. “bash (pid 2001)” or “winword.exe (Ivan)”. */
  name: string;
  lines: Field[];
}
export interface Obj {
  id: string;
  name: string;
  lines: Field[];
}
export interface AccessState {
  os: "linux" | "windows";
  subjects: Subject[];
  objects: Obj[];
  /** The access matrix: rows = subjects, columns = objects (what each subject may do now). */
  matrix: Record<string, Record<string, string>>;
  results: Array<{ who: string; what: string; on: string; ok: boolean }>;
}
export interface AccessStep {
  kind: AccessKind;
  data: Record<string, string | number>;
  subject: string | null;
  object: string | null;
  decision: Decision | null;
  state: AccessState;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const procOf = (u: LinuxUser, comm: string, pid: number): LinuxProc => ({ pid, comm, ruid: u.uid, euid: u.uid, gid: u.gid, groups: u.groups, fds: [] });
const userName = (uid: number) => Object.values(USERS).find((u) => u.uid === uid)?.name ?? String(uid);
const base = (path: string) => path.split("/").pop() ?? path;
const credLines = (p: LinuxProc): Field[] => [
  ["uid", `${p.ruid} (${userName(p.ruid)})`],
  ["euid", `${p.euid} (${userName(p.euid)})`],
  ["groups", p.groups.map((g) => GROUPS[g]).join(", ")],
  ...p.fds.map((f): Field => [`fd ${f.fd}`, `${base(f.path)} (${f.rights})`]),
];
const fileLines = (f: LinuxFile): Field[] => [
  ["mode", modeString(f.mode)],
  ["owner", userName(f.uid)],
  ["group", GROUPS[f.gid]],
  ...(f.acl ? [...f.acl.users.map((u): Field => [`user:${userName(u.uid)}`, u.perm]), ...f.acl.groups.map((g): Field => [`group:${GROUPS[g.gid]}`, g.perm]), ["mask", f.acl.mask] as Field] : []),
];
const tokenLines = (t: Token): Field[] => [
  ["user", t.user],
  ["groups", t.groups.join(", ")],
  ["integrity", t.integrity],
];
const sdLines = (o: WinObject): Field[] => [["owner", o.owner], ["label", o.label], ...o.dacl.map((a, i): Field => [`${i + 1} ${a.type === "deny" ? "Deny" : "Allow"}`, `${a.sid}: ${a.mask}`])];

export function runAccess(story: AccessStory): AccessStep[] {
  const steps: AccessStep[] = [];
  const os = STORY_OS[story];
  let st: AccessState = { os, subjects: [], objects: [], matrix: {}, results: [] };
  const push = (kind: AccessKind, data: Record<string, string | number>, subject: string | null, object: string | null, decision: Decision | null = null) =>
    steps.push({ kind, data, subject, object, decision, state: clone(st) });

  if (os === "linux") {
    const files: Record<string, LinuxFile> = {
      notes: { path: "/home/alice/notes.txt", uid: 1000, gid: 1000, mode: 0o640 },
      plan: { path: "/srv/project/plan.txt", uid: 1000, gid: 50, mode: 0o660, acl: { users: [{ uid: 1002, perm: "r--" }], groups: [], mask: "rw-" } },
      passwd: { path: "/usr/bin/passwd", uid: 0, gid: 0, mode: 0o4755 },
      shadow: { path: "/etc/shadow", uid: 0, gid: 42, mode: 0o640 },
    };
    const used: Record<AccessStory, string[]> = { perm: ["notes"], acl: ["plan"], setuid: ["passwd", "shadow"], handle: ["notes"], dacl: [], mic: [] };
    const who: Record<AccessStory, string[]> = { perm: ["alice", "bob", "root"], acl: ["alice", "bob", "carol", "dave"], setuid: ["alice"], handle: ["alice", "bob"], dacl: [], mic: [] };
    const procs: Record<string, LinuxProc> = {};
    who[story].forEach((u, i) => (procs[u] = procOf(USERS[u], "bash", 2001 + i)));
    const refresh = () => {
      st.subjects = who[story].map((u) => ({ id: u, name: `${procs[u].comm} (pid ${procs[u].pid})`, lines: credLines(procs[u]) }));
      st.objects = used[story].map((f) => ({ id: f, name: files[f].path, lines: fileLines(files[f]) }));
      st.matrix = {};
      for (const u of who[story]) {
        st.matrix[u] = {};
        for (const f of used[story]) {
          const fx = files[f];
          st.matrix[u][f] = (["r", "w", "x"] as const).map((c) => (linuxCheck(procs[u], fx, c).ok ? c : "-")).join("");
        }
      }
    };
    const open = (u: string, f: string, want: string, sys = "open") => {
      refresh();
      push("request", { who: u, sys, path: files[f].path, want }, u, f);
      const d = linuxCheck(procs[u], files[f], want);
      if (d.ok && sys === "open") procs[u].fds.push({ fd: 3 + procs[u].fds.length, path: files[f].path, rights: want });
      st.results.push({ who: u, what: want, on: f, ok: d.ok });
      refresh();
      push("decide", { who: u, path: files[f].path, want, ok: d.ok ? 1 : 0, err: d.err ?? "", fd: d.ok && sys === "open" ? procs[u].fds[procs[u].fds.length - 1].fd : "" }, u, f, d);
    };
    refresh();
    push("start", { story }, null, null);
    if (story === "perm") {
      open("alice", "notes", "r");
      open("bob", "notes", "r");
      open("alice", "notes", "w");
      open("root", "notes", "r");
      files.notes.mode = 0o644;
      refresh();
      push("chmod", { who: "alice", path: files.notes.path, mode: "644", str: modeString(0o644) }, "alice", "notes");
      open("bob", "notes", "r");
    } else if (story === "acl") {
      open("carol", "plan", "r");
      open("carol", "plan", "w");
      open("bob", "plan", "w");
      open("dave", "plan", "r");
    } else if (story === "setuid") {
      open("alice", "shadow", "r");
      // exec /usr/bin/passwd: the kernel checks x, then (set-user-ID) sets the effective UID to the file's owner.
      refresh();
      push("request", { who: "alice", sys: "execve", path: files.passwd.path, want: "x" }, "alice", "passwd");
      const d = linuxCheck(procs.alice, files.passwd, "x");
      procs.alice.comm = "passwd";
      procs.alice.euid = files.passwd.uid;
      refresh();
      push("exec", { who: "alice", path: files.passwd.path, euid: 0, ruid: 1000 }, "alice", "passwd", d);
      open("alice", "shadow", "rw");
    } else if (story === "handle") {
      open("alice", "notes", "r");
      files.notes.mode = 0o000;
      refresh();
      push("chmod", { who: "alice", path: files.notes.path, mode: "000", str: modeString(0) }, "alice", "notes");
      refresh();
      push("useFd", { who: "alice", fd: 3, path: files.notes.path }, "alice", "notes");
      open("alice", "notes", "r");
    }
  } else {
    const tokens: Record<string, Token> = {
      alice: { user: "Alice", groups: ["Staff", "Users"], integrity: "Medium" },
      ivan: { user: "Ivan", groups: ["Interns", "Staff", "Users"], integrity: "Medium" },
      bob: { user: "Bob", groups: ["Users"], integrity: "Medium" },
      low: { user: "Alice", groups: ["Staff", "Users"], integrity: "Low" },
    };
    const objs: Record<string, WinObject> = {
      plan: {
        path: "C:\\Project\\plan.docx",
        owner: "Alice",
        label: "Medium",
        dacl: [
          { type: "deny", sid: "Interns", mask: "W" },
          { type: "allow", sid: "Staff", mask: "RW" },
          { type: "allow", sid: "Users", mask: "R" },
        ],
      },
      docs: { path: "C:\\Users\\Alice\\Documents\\cv.docx", owner: "Alice", label: "Medium", dacl: [{ type: "allow", sid: "Alice", mask: "RW" }] },
    };
    const who = story === "dacl" ? ["alice", "ivan", "bob"] : ["alice", "low"];
    const names: Record<string, string> = { alice: (story === "dacl" ? "winword.exe (Alice)" : "notepad.exe (Alice)"), ivan: "winword.exe (Ivan)", bob: "winword.exe (Bob)", low: "notepad.exe (Alice, Low)" };
    const used = story === "dacl" ? ["plan"] : ["docs"];
    const refresh = () => {
      st.subjects = who.map((w) => ({ id: w, name: names[w], lines: tokenLines(tokens[w]) }));
      st.objects = used.map((o) => ({ id: o, name: objs[o].path, lines: sdLines(objs[o]) }));
      st.matrix = {};
      for (const w of who) {
        st.matrix[w] = {};
        for (const o of used) st.matrix[w][o] = (["R", "W"] as const).map((c) => (windowsCheck(tokens[w], objs[o], c).ok ? c : "-")).join("");
      }
    };
    const open = (w: string, o: string, want: string) => {
      refresh();
      push("request", { who: w, sys: "CreateFile", path: objs[o].path, want }, w, o);
      const d = windowsCheck(tokens[w], objs[o], want);
      st.results.push({ who: w, what: want, on: o, ok: d.ok });
      refresh();
      push("decide", { who: w, path: objs[o].path, want, ok: d.ok ? 1 : 0, err: d.err ?? "" }, w, o, d);
    };
    refresh();
    push("start", { story }, null, null);
    if (story === "dacl") {
      open("alice", "plan", "W");
      open("ivan", "plan", "W");
      open("ivan", "plan", "R");
      open("bob", "plan", "W");
    } else {
      open("alice", "docs", "W");
      open("low", "docs", "R");
      open("low", "docs", "W");
    }
  }
  push("done", { n: st.results.length, ok: st.results.filter((r) => r.ok).length }, null, null);
  return steps;
}
