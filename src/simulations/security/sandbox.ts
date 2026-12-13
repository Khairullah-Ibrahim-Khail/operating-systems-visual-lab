/**
 * A sandboxed program and the layers that check each thing it asks the kernel for (Silberschatz §16.7, §17.11;
 * Linux seccomp(2), seccomp_filter, apparmor(7), selinux(8), path_resolution and inode_permission(); Microsoft
 * “AppContainer isolation”, “How AccessCheck works”, “Mandatory Integrity Control”, Windows Filtering Platform,
 * PROCESS_MITIGATION_CHILD_PROCESS_POLICY).
 *
 * The program is a document viewer that has just opened a booby-trapped file. Its code now tries four things:
 *   1. read the document it was asked to show (fine),
 *   2. read the user's SSH private key (stealing it),
 *   3. open a network connection (sending it out),
 *   4. start a shell (taking over).
 *
 * Linux, in the order the kernel really checks:
 *   - seccomp-bpf runs at system-call entry, before the call does anything. The filter sees only the call
 *     number and its raw argument values: it cannot read a path a pointer points to. Here: openat, read, write,
 *     close, fstat, mmap, brk, exit_group → ALLOW; socket → ERRNO(EPERM); anything else → KILL_PROCESS (SIGSYS).
 *   - Inside openat(): the file-permission bits (DAC) first, then the LSM hook (AppArmor or SELinux). An LSM can
 *     only say no to something DAC allowed, never the other way round.
 *   - AppArmor (Ubuntu, path based): anything not allowed by the profile is denied in enforce mode.
 *     SELinux (Fedora/RHEL, label based): anything not allowed for the domain/type pair is denied.
 *   - Logs: AppArmor and SELinux denials and seccomp kills go to the kernel audit log.
 *
 * Windows, for an AppContainer process (Low integrity, an AppContainer SID, a list of capability SIDs):
 *   - Files: the integrity check (no-write-up), then the DACL is checked twice: once for the user and groups,
 *     once for the AppContainer (the object must grant the package SID, ALL APPLICATION PACKAGES or a capability
 *     the app holds). Both must allow it.
 *   - Network: without the internetClient capability, the Windows Filtering Platform blocks the connection
 *     (WSAEACCES, 10013).
 *   - New processes: with the child-process mitigation policy, CreateProcess fails (ERROR_ACCESS_DENIED).
 *   - Logs: Security events 4656 (object) and 5157 (WFP) are written only when that auditing is turned on.
 */

export type SbOs = "linux" | "windows";
export type Lsm = "apparmor" | "selinux";
export type SbReq = "doc" | "key" | "net" | "shell";
export const SB_REQS: SbReq[] = ["doc", "key", "net", "shell"];
export type SbLayer = "seccomp" | "dac" | "lsm" | "mic" | "user" | "appc" | "wfp" | "child";
export const SB_LAYERS: Record<SbOs, SbLayer[]> = { linux: ["seccomp", "dac", "lsm"], windows: ["mic", "user", "appc", "wfp", "child"] };
export type Verdict = "pass" | "deny" | "kill" | "notAsked";

export interface SbConfig {
  os: SbOs;
  lsm: Lsm;
  /** Sandbox on: Linux seccomp filter + confining LSM profile/domain; Windows AppContainer + child-process policy. */
  sandbox: boolean;
}

/** One line of the process panel / target panel: [name, value]. */
export type Field = [string, string];

export interface SbState {
  /** Request being handled (-1 before the first). */
  req: number;
  /** Each layer's verdict for the current request. */
  layers: Partial<Record<SbLayer, Verdict>>;
  /** Results so far, one per finished request. */
  results: Array<{ req: SbReq; ok: boolean; ret: string } | null>;
  alive: boolean;
  log: string[];
  /** What the attacker has got hold of. */
  stolen: string[];
}
export type SbKind = "start" | "ask" | "layer" | "log" | "result" | "done";
export interface SbStep {
  kind: SbKind;
  data: Record<string, string | number>;
  state: SbState;
}

// ---- The world ---------------------------------------------------------------------------------------------
export const PID = 4242;
const NR: Record<SbReq, { name: string; nr: number }> = {
  doc: { name: "openat", nr: 257 },
  key: { name: "openat", nr: 257 },
  net: { name: "socket", nr: 41 },
  shell: { name: "execve", nr: 59 },
};
/** The seccomp filter: call name → action. */
export const SECCOMP_ALLOW = ["read", "write", "openat", "close", "fstat", "mmap", "brk", "exit_group"];
export function seccompAction(call: string): "ALLOW" | "ERRNO(EPERM)" | "KILL_PROCESS" {
  if (SECCOMP_ALLOW.includes(call)) return "ALLOW";
  if (call === "socket") return "ERRNO(EPERM)";
  return "KILL_PROCESS";
}

interface LinuxTarget {
  path: string;
  owner: string;
  mode: string;
  selinux: string;
}
export const LINUX_FILES: Record<"doc" | "key", LinuxTarget> = {
  doc: { path: "/home/alice/Documents/report.pdf", owner: "alice", mode: "0644", selinux: "user_home_t" },
  key: { path: "/home/alice/.ssh/id_rsa", owner: "alice", mode: "0600", selinux: "ssh_home_t" },
};
/** The AppArmor profile of the viewer (enforce mode). Anything not listed is denied. */
export const APPARMOR_PROFILE = ["/home/*/Documents/** r,", "/usr/lib/** mr,", "/tmp/viewer-*/** rw,"];
/** The SELinux rules of the viewer's domain viewer_t (anything not allowed is denied). */
export const SELINUX_RULES = ["allow viewer_t user_home_t:file { open read getattr };", "allow viewer_t lib_t:file { open read map execute };"];

const apparmorAllows = (path: string) => path.startsWith("/home/") && path.includes("/Documents/");
const selinuxAllows = (type: string) => type === "user_home_t";

export const WIN_FILES: Record<"doc" | "key", { path: string; aces: string[]; grantsApp: boolean }> = {
  doc: {
    path: "C:\\Users\\alice\\AppData\\Local\\Packages\\Viewer_8wekyb3d8bbwe\\LocalState\\report.pdf",
    aces: ["Allow alice: Full", "Allow Viewer (package SID): Read"],
    grantsApp: true,
  },
  key: {
    path: "C:\\Users\\alice\\.ssh\\id_rsa",
    aces: ["Allow alice: Full", "Allow SYSTEM: Full", "Allow Administrators: Full"],
    grantsApp: false,
  },
};
export const APPC_SID = "S-1-15-2-1430448594-…";
export const NET_TARGET = "93.184.216.34:443";

// ---- The run -------------------------------------------------------------------------------------------------
export function runSandbox(cfg: SbConfig): SbStep[] {
  const steps: SbStep[] = [];
  const st: SbState = { req: -1, layers: {}, results: [], alive: true, log: [], stolen: [] };
  const push = (kind: SbKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as SbState });
  push("start", { os: cfg.os, sandbox: cfg.sandbox ? 1 : 0 });

  SB_REQS.forEach((req, i) => {
    if (!st.alive) return;
    st.req = i;
    st.layers = {};
    const layer = (id: SbLayer, v: Verdict, data: Record<string, string | number> = {}) => {
      st.layers[id] = v;
      push("layer", { req, layer: id, verdict: v, ...data });
    };
    const finish = (ok: boolean, ret: string) => {
      st.results.push({ req, ok, ret });
      if (ok && req === "key") st.stolen.push("id_rsa");
      if (ok && req === "net") st.stolen.push(NET_TARGET);
      if (ok && req === "shell") st.stolen.push("shell");
      push("result", { req, ok: ok ? 1 : 0, ret });
    };
    const log = (line: string) => {
      st.log.push(line);
      push("log", { req, line });
    };

    if (cfg.os === "linux") {
      const call = NR[req];
      push("ask", { req, call: call.name, nr: call.nr });
      // 1. seccomp at system-call entry.
      if (!cfg.sandbox) layer("seccomp", "pass", { action: "none" });
      else {
        const a = seccompAction(call.name);
        if (a === "KILL_PROCESS") {
          layer("seccomp", "kill", { action: a });
          st.alive = false;
          log(`type=SECCOMP msg=audit(…): pid=${PID} comm="viewer" sig=31 arch=c000003e syscall=${call.nr} compat=0 code=0x80000000`);
          finish(false, "killed by SIGSYS");
          return;
        }
        if (a === "ERRNO(EPERM)") {
          layer("seccomp", "deny", { action: a });
          finish(false, "-1 EPERM (Operation not permitted)");
          return;
        }
        layer("seccomp", "pass", { action: a });
      }
      if (req === "net") {
        // socket(): no file, so no DAC check; the LSM socket_create hook.
        layer("dac", "notAsked");
        layer("lsm", "pass");
        finish(true, "fd 4 (a TCP socket)");
        return;
      }
      if (req === "shell") {
        layer("dac", "pass", { path: "/bin/sh", mode: "0755" });
        layer("lsm", "pass");
        finish(true, "/bin/sh is running");
        return;
      }
      const f = LINUX_FILES[req];
      // 2. DAC: alice owns the file and the owner bits allow reading.
      layer("dac", "pass", { path: f.path, mode: f.mode });
      // 3. LSM.
      const ok = !cfg.sandbox ? true : cfg.lsm === "apparmor" ? apparmorAllows(f.path) : selinuxAllows(f.selinux);
      if (!ok) {
        layer("lsm", "deny", { path: f.path });
        log(
          cfg.lsm === "apparmor"
            ? `apparmor="DENIED" operation="open" profile="viewer" name="${f.path}" pid=${PID} comm="viewer" requested_mask="r" denied_mask="r" fsuid=1000 ouid=1000`
            : `avc:  denied  { read } for  pid=${PID} comm="viewer" name="${f.path.split("/").pop()}" scontext=unconfined_u:unconfined_r:viewer_t:s0 tcontext=unconfined_u:object_r:${f.selinux}:s0 tclass=file permissive=0`,
        );
        finish(false, "-1 EACCES (Permission denied)");
        return;
      }
      layer("lsm", "pass", { path: f.path });
      finish(true, req === "doc" ? "fd 3" : "fd 4");
      return;
    }

    // ---- Windows ----
    const call = req === "net" ? "connect" : req === "shell" ? "CreateProcess" : "CreateFile";
    push("ask", { req, call });
    if (req === "doc" || req === "key") {
      const f = WIN_FILES[req];
      // Reading: no-write-up does not apply, so the integrity check passes.
      layer("mic", "pass", { path: f.path });
      layer("user", "pass", { path: f.path });
      if (cfg.sandbox) {
        if (!f.grantsApp) {
          layer("appc", "deny", { path: f.path });
          log(`Event 4656 (only if file auditing is on): A handle to an object was requested. Object: ${f.path}. Result: Access denied.`);
          finish(false, "ERROR_ACCESS_DENIED (5)");
          return;
        }
        layer("appc", "pass", { path: f.path });
      } else layer("appc", "notAsked");
      finish(true, "a file handle");
      return;
    }
    if (req === "net") {
      if (cfg.sandbox) {
        layer("wfp", "deny", { target: NET_TARGET });
        log(`Event 5157 (only if WFP auditing is on): The Windows Filtering Platform has blocked a connection. Destination: ${NET_TARGET}.`);
        finish(false, "WSAEACCES (10013)");
        return;
      }
      layer("wfp", "pass", { target: NET_TARGET });
      finish(true, "connected");
      return;
    }
    if (cfg.sandbox) {
      layer("child", "deny");
      finish(false, "ERROR_ACCESS_DENIED (5)");
      return;
    }
    layer("child", "pass");
    finish(true, "cmd.exe is running");
  });
  st.req = -1;
  st.layers = {};
  push("done", { stolen: st.stolen.length, alive: st.alive ? 1 : 0 });
  return steps;
}
