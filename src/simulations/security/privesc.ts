import { linuxCheck, windowsCheck, type Decision, type LinuxFile, type LinuxProc, type Token, type WinObject } from "./access";

/**
 * Privilege escalation by a misconfiguration (Silberschatz §16.2, §17.1 “principle of least privilege”;
 * crontab(5), cron(8); Microsoft “Services”, LocalSystem account, service binary permissions).
 *
 * A job that runs with the highest privileges (root on Linux, SYSTEM on Windows) starts a file that an ordinary
 * user may change. The ordinary user cannot touch the protected data directly, but can change what the privileged
 * job will run. The next time the job starts, the user's command runs with the job's privileges.
 *
 * Every permission decision below is made by the same functions as the access-control lab (linuxCheck and
 * windowsCheck), so the answers are computed, not written in. The fix is the principle of least privilege: only
 * the job's owner may change the file it runs.
 *
 * Linux:   /etc/cron.d/backup runs `/opt/backup.sh` as root every minute. Misconfigured: the script is 0777.
 * Windows: the service BackupSvc runs C:\Tools\Backup\backup.exe as LocalSystem. Misconfigured: BUILTIN\Users
 *          have Modify (read, write, execute) on it.
 */

export type PeOs = "linux" | "windows";
export interface PeConfig {
  os: PeOs;
  /** The file's permissions are fixed (least privilege). */
  fixed: boolean;
}
export type PeKind = "start" | "try" | "write" | "edit" | "trigger" | "run" | "done";
export interface PeState {
  /** Who is acting now. */
  actor: "user" | "job";
  /** The privileged file's contents (lines). */
  script: string[];
  /** The last permission decision. */
  decision: Decision | null;
  /** What the decision was about. */
  target: "secret" | "jobFile" | null;
  escalated: boolean;
}
export interface PeStep {
  kind: PeKind;
  data: Record<string, string | number>;
  state: PeState;
}

// ---- Linux ---------------------------------------------------------------------------------------------------
export const BOB: LinuxProc = { pid: 3120, comm: "bash", ruid: 1001, euid: 1001, gid: 1001, groups: [1001, 50], fds: [] };
export const CRON_JOB: LinuxProc = { pid: 3377, comm: "sh", ruid: 0, euid: 0, gid: 0, groups: [0], fds: [] };
export const SHADOW: LinuxFile = { path: "/etc/shadow", uid: 0, gid: 42, mode: 0o640 };
export const scriptFile = (fixed: boolean): LinuxFile => ({ path: "/opt/backup.sh", uid: 0, gid: 0, mode: fixed ? 0o755 : 0o777 });
export const CRON_LINE = "* * * * * root /opt/backup.sh";
const SCRIPT = ["#!/bin/sh", "tar czf /var/backups/home.tgz /home"];

// ---- Windows -------------------------------------------------------------------------------------------------
export const BOB_TOKEN: Token = { user: "bob", groups: ["Users", "Everyone", "Authenticated Users"], integrity: "Medium" };
export const SYSTEM_TOKEN: Token = { user: "SYSTEM", groups: ["Administrators", "Everyone", "Authenticated Users"], integrity: "System" };
export const SECRET: WinObject = {
  path: "C:\\Users\\alice\\Documents\\salaries.xlsx",
  owner: "alice",
  dacl: [
    { type: "allow", sid: "alice", mask: "RWX" },
    { type: "allow", sid: "SYSTEM", mask: "RWX" },
    { type: "allow", sid: "Administrators", mask: "RWX" },
  ],
  label: "Medium",
};
export const serviceExe = (fixed: boolean): WinObject => ({
  path: "C:\\Tools\\Backup\\backup.exe",
  owner: "Administrators",
  dacl: [
    { type: "allow", sid: "SYSTEM", mask: "RWX" },
    { type: "allow", sid: "Administrators", mask: "RWX" },
    { type: "allow", sid: "Users", mask: fixed ? "RX" : "RWX" },
  ],
  label: "Medium",
});

export function runPrivesc(cfg: PeConfig): PeStep[] {
  const steps: PeStep[] = [];
  const st: PeState = { actor: "user", script: cfg.os === "linux" ? [...SCRIPT] : ["backup.exe (the real backup program)"], decision: null, target: null, escalated: false };
  const push = (kind: PeKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as PeState });
  const lin = cfg.os === "linux";
  const check = (who: "user" | "job", target: "secret" | "jobFile", want: string) =>
    lin
      ? linuxCheck(who === "user" ? BOB : CRON_JOB, target === "secret" ? SHADOW : scriptFile(cfg.fixed), want)
      : windowsCheck(who === "user" ? BOB_TOKEN : SYSTEM_TOKEN, target === "secret" ? SECRET : serviceExe(cfg.fixed), want);

  push("start", { os: cfg.os });
  // 1. bob tries to read the protected data himself.
  st.decision = check("user", "secret", lin ? "r" : "R");
  st.target = "secret";
  push("try", { ok: st.decision.ok ? 1 : 0, err: st.decision.err ?? "" });
  // 2. bob tries to change the file the privileged job runs.
  st.decision = check("user", "jobFile", lin ? "w" : "W");
  st.target = "jobFile";
  push("write", { ok: st.decision.ok ? 1 : 0, err: st.decision.err ?? "" });
  if (!st.decision.ok) {
    push("done", { escalated: 0 });
    return steps;
  }
  // 3. He adds his own command (Linux) or replaces the program (Windows).
  if (lin) st.script.push("cp /etc/shadow /tmp/s; chmod 644 /tmp/s   # bob's line");
  else st.script = ["backup.exe (now bob's program)"];
  st.decision = null;
  st.target = null;
  push("edit", {});
  // 4. The privileged job starts: cron at the next minute, or the service at the next boot.
  st.actor = "job";
  push("trigger", { who: lin ? "root" : "SYSTEM", pid: lin ? CRON_JOB.pid : 1840 });
  // 5. bob's command runs with the job's rights.
  st.decision = check("job", "secret", lin ? "r" : "R");
  st.target = "secret";
  st.escalated = st.decision.ok;
  push("run", { ok: st.decision.ok ? 1 : 0 });
  push("done", { escalated: st.escalated ? 1 : 0 });
  return steps;
}
