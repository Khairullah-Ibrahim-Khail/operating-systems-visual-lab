/**
 * A Linux container is ordinary processes that the kernel shows a smaller world (namespaces) and holds to limits
 * (cgroups v2), with fewer privileges (capabilities, seccomp). One kernel serves every container.
 * Sources: namespaces(7), pid_namespaces(7), cgroups(7), Documentation/admin-guide/cgroup-v2.rst (cpu.max,
 * cpu.stat, memory.max, memory.events), capabilities(7), Docker's default capability set and seccomp profile.
 *
 *  isolate  runc starts nginx with clone(CLONE_NEWPID | CLONE_NEWNS | CLONE_NEWNET | CLONE_NEWUTS | CLONE_NEWIPC).
 *           Inside, nginx is PID 1; the host sees it as PID 4242. The root file system is an overlay of the
 *           image's layers. The container tries to signal the host's sshd (PID 812) and to mount the host disk.
 *           Default: 14 capabilities and the seccomp profile, so mount fails with EPERM. --privileged keeps
 *           every capability and turns seccomp off, so the mount works and the host disk is open.
 *  cpu      cpu.max = "50000 100000": at most 50 ms of CPU time in every 100 ms period. A busy loop is
 *           throttled for the rest of each period; cpu.stat counts nr_periods, nr_throttled, throttled_usec.
 *  memory   memory.max = 200 MiB. The program touches 64 MiB at a time. Anonymous memory with no swap cannot
 *           be reclaimed, so at 256 MiB the kernel's OOM killer ends it inside the cgroup (memory.events
 *           oom_kill 1). The rest of the machine is not touched.
 */

export type CtScen = "isolate" | "cpu" | "memory";
export const CT_SCENS: CtScen[] = ["isolate", "cpu", "memory"];
export interface CtConfig {
  scen: CtScen;
  /** isolate: --privileged. cpu / memory: the cgroup limit is set. */
  flag: boolean;
}
export type Field = [string, string];
export interface CtState {
  /** What a process inside the container sees. */
  inside: Field[];
  /** The kernel's current decision or accounting. */
  kernel: Field[];
  /** What the host sees. */
  host: Field[];
  /** CPU time used so far and wall time so far (cpu scenario), in ms. */
  usedMs: number;
  wallMs: number;
  throttledMs: number;
  /** Memory charged to the cgroup, MiB. */
  memMiB: number;
  outcome: "contained" | "escaped" | "killed" | "unlimited" | null;
}
export type CtKind = "start" | "clone" | "rootfs" | "net" | "caps" | "ps" | "kill" | "mount" | "limit" | "run" | "throttle" | "alloc" | "reclaim" | "oom" | "done";
export interface CtStep {
  kind: CtKind;
  data: Record<string, string | number>;
  state: CtState;
}

export const HOST_PID = 4242;
export const HOST_SH_PID = 4318;
export const SSHD_PID = 812;
export const CLONE_FLAGS = ["CLONE_NEWPID", "CLONE_NEWNS", "CLONE_NEWNET", "CLONE_NEWUTS", "CLONE_NEWIPC"];
/** Docker's default capability set (14). A --privileged container keeps all 41 (CAP_LAST_CAP = 40 since Linux 5.9). */
export const DEFAULT_CAPS = ["CHOWN", "DAC_OVERRIDE", "FSETID", "FOWNER", "MKNOD", "NET_RAW", "SETGID", "SETUID", "SETFCAP", "SETPCAP", "NET_BIND_SERVICE", "SYS_CHROOT", "KILL", "AUDIT_WRITE"];
export const ALL_CAPS = 41;
export const CPU_MAX = { quota: 50000, period: 100000 } as const;
export const PERIODS = 3;
export const MEM_MAX_MIB = 200;
export const CHUNK_MIB = 64;
export const CHUNKS = 4;

/** CFS bandwidth control for one CPU-bound thread: per period it runs min(quota, period), then waits. */
export function cfsBandwidth(quotaUs: number | null, periodUs: number, periods: number) {
  const out: Array<{ ranUs: number; throttledUs: number }> = [];
  for (let i = 0; i < periods; i++) {
    const ran = quotaUs === null ? periodUs : Math.min(quotaUs, periodUs);
    out.push({ ranUs: ran, throttledUs: periodUs - ran });
  }
  return { periods: out, nrThrottled: out.filter((p) => p.throttledUs > 0).length, throttledUs: out.reduce((a, p) => a + p.throttledUs, 0), usageUs: out.reduce((a, p) => a + p.ranUs, 0) };
}

export function runContainer(cfg: CtConfig): CtStep[] {
  const steps: CtStep[] = [];
  const st: CtState = { inside: [], kernel: [], host: [], usedMs: 0, wallMs: 0, throttledMs: 0, memMiB: 0, outcome: null };
  const push = (kind: CtKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as CtState });
  push("start", { scen: cfg.scen });

  if (cfg.scen === "isolate") {
    const priv = cfg.flag;
    st.kernel = [["clone()", CLONE_FLAGS.map((f) => f.replace("CLONE_NEW", "")).join(" ")], ["new PID namespace", "first process = PID 1"]];
    st.inside = [["PID 1", "nginx"]];
    st.host = [[`PID ${HOST_PID}`, "nginx (container)"], [`PID ${SSHD_PID}`, "sshd"], ["PID 1", "systemd"]];
    push("clone", { hostPid: HOST_PID });
    st.kernel = [["mount namespace", "own mount table"], ["root", "overlay → pivot_root"]];
    st.inside.push(["/", "overlay: image layers + upper"]);
    st.host.push(["/var/lib/docker/overlay2", "layers on the host disk"]);
    push("rootfs", {});
    st.kernel = [["network namespace", "own interfaces"], ["veth pair", "eth0 ↔ vethXXXX on docker0"]];
    st.inside.push(["eth0", "172.17.0.2"]);
    st.host.push(["docker0", "172.17.0.1 (bridge)"]);
    push("net", {});
    st.kernel = priv ? [["capabilities", `all ${ALL_CAPS}`], ["seccomp", "off"]] : [["capabilities", `${DEFAULT_CAPS.length} of ${ALL_CAPS}`], ["seccomp", "default profile"]];
    st.inside.push(["capabilities", priv ? `all ${ALL_CAPS}` : `${DEFAULT_CAPS.length} (no SYS_ADMIN)`]);
    push("caps", { n: priv ? ALL_CAPS : DEFAULT_CAPS.length, priv: priv ? 1 : 0 });
    st.inside = [["PID 1", "nginx"], ["PID 7", "sh"], ...st.inside.slice(1)];
    st.host[0] = [`PID ${HOST_PID}`, "nginx (container)"];
    st.host.splice(1, 0, [`PID ${HOST_SH_PID}`, "sh (container)"]);
    st.kernel = [["ps inside", "PIDs 1 and 7 only"], ["ps on the host", `${HOST_PID}, ${HOST_SH_PID}, ${SSHD_PID}, 1, …`]];
    push("ps", { inner: 7, outer: HOST_SH_PID });
    st.kernel = [[`kill(${SSHD_PID}, SIGKILL)`, "PID not in this namespace"], ["answer", "ESRCH"]];
    push("kill", { pid: SSHD_PID, err: "ESRCH" });
    const ok = priv;
    st.kernel = [["mount(/dev/sda1, /mnt)", ok ? "CAP_SYS_ADMIN: yes" : "CAP_SYS_ADMIN: no"], ["answer", ok ? "mounted" : "EPERM"]];
    if (ok) st.inside.push(["/mnt", "the host's disk!"]);
    st.outcome = ok ? "escaped" : "contained";
    push("mount", { ok: ok ? 1 : 0, err: ok ? "" : "EPERM" });
    push("done", {});
    return steps;
  }

  if (cfg.scen === "cpu") {
    const limited = cfg.flag;
    st.inside = [["PID 1", "busy loop"]];
    st.host = [["cpu.max", limited ? `${CPU_MAX.quota} ${CPU_MAX.period}` : `max ${CPU_MAX.period}`]];
    st.kernel = [["quota", limited ? `${CPU_MAX.quota / 1000} ms every ${CPU_MAX.period / 1000} ms` : "no limit"]];
    push("limit", { quota: limited ? CPU_MAX.quota : 0, period: CPU_MAX.period });
    const bw = cfsBandwidth(limited ? CPU_MAX.quota : null, CPU_MAX.period, PERIODS);
    let nrThrottled = 0;
    bw.periods.forEach((p, i) => {
      st.usedMs += p.ranUs / 1000;
      st.wallMs += p.ranUs / 1000;
      st.kernel = [["period", `${i + 1} of ${PERIODS}`], ["ran", `${p.ranUs / 1000} ms`]];
      st.host = [["cpu.max", limited ? `${CPU_MAX.quota} ${CPU_MAX.period}` : `max ${CPU_MAX.period}`], ["usage_usec", String(st.usedMs * 1000)], ["nr_periods", String(i + 1)], ["nr_throttled", String(nrThrottled)]];
      push("run", { period: i + 1, ran: p.ranUs / 1000 });
      if (p.throttledUs > 0) {
        nrThrottled++;
        st.wallMs += p.throttledUs / 1000;
        st.throttledMs += p.throttledUs / 1000;
        st.kernel = [["quota used up", "throttled"], ["waits", `${p.throttledUs / 1000} ms`]];
        st.host = [["cpu.max", `${CPU_MAX.quota} ${CPU_MAX.period}`], ["usage_usec", String(st.usedMs * 1000)], ["nr_periods", String(i + 1)], ["nr_throttled", String(nrThrottled)], ["throttled_usec", String(st.throttledMs * 1000)]];
        push("throttle", { period: i + 1, wait: p.throttledUs / 1000 });
      }
    });
    st.kernel = [];
    st.outcome = limited ? "contained" : "unlimited";
    push("done", { used: st.usedMs, wall: st.wallMs, share: Math.round((100 * st.usedMs) / st.wallMs) });
    return steps;
  }

  // ---- memory ----
  const limited = cfg.flag;
  st.inside = [["PID 1", "app"]];
  st.host = [["memory.max", limited ? `${MEM_MAX_MIB * 1024 * 1024}` : "max"], ["memory.current", "0"]];
  st.kernel = [["limit", limited ? `${MEM_MAX_MIB} MiB` : "none"]];
  push("limit", { max: limited ? MEM_MAX_MIB : 0 });
  for (let i = 1; i <= CHUNKS; i++) {
    const want = st.memMiB + CHUNK_MIB;
    if (limited && want > MEM_MAX_MIB) {
      st.kernel = [["charge", `${want} MiB > ${MEM_MAX_MIB} MiB`], ["reclaim", "anonymous, no swap: nothing to free"]];
      push("reclaim", { want, max: MEM_MAX_MIB });
      st.inside = [["PID 1", "killed (SIGKILL)"]];
      st.kernel = [["OOM killer", "inside this cgroup only"], ["victim", "PID 1 (app)"]];
      st.memMiB = 0;
      st.host = [["memory.max", `${MEM_MAX_MIB * 1024 * 1024}`], ["memory.current", "0"], ["memory.events", "oom 1 · oom_kill 1"]];
      st.outcome = "killed";
      push("oom", { at: want });
      push("done", { at: want });
      return steps;
    }
    st.memMiB = want;
    st.inside = [["PID 1", "app"], ["touched", `${st.memMiB} MiB`]];
    st.kernel = [["charge", `+${CHUNK_MIB} MiB`], ["cgroup now", `${st.memMiB} MiB${limited ? ` of ${MEM_MAX_MIB}` : ""}`]];
    st.host = [["memory.max", limited ? `${MEM_MAX_MIB * 1024 * 1024}` : "max"], ["memory.current", String(st.memMiB * 1024 * 1024)]];
    push("alloc", { n: i, total: st.memMiB });
  }
  st.kernel = [];
  st.outcome = "unlimited";
  push("done", { total: st.memMiB });
  return steps;
}
