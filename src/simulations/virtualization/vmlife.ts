/**
 * A virtual machine's life, and moving it to another host while it runs (live migration).
 *
 *  Lifecycle. Linux (libvirt + QEMU/KVM): `virsh define` registers the VM ("shut off"); `virsh start` starts a
 *    QEMU process and gives it RAM; `virsh suspend` stops the vCPUs ("paused", RAM kept); `virsh resume`;
 *    `virsh save` writes the RAM and device state to a file and ends the process; `virsh restore` reads it back;
 *    `virsh shutdown` asks the guest to power off (ACPI). Windows (Hyper-V): New-VM ("Off"), Start-VM (a vmwp.exe
 *    worker process per VM), Suspend-VM ("Paused"), Resume-VM, Save-VM ("Saved", state in the .vmrs file),
 *    Start-VM again to restore, Stop-VM (shuts the guest down through its integration services).
 *  Live migration (pre-copy, both QEMU and Hyper-V): copy all RAM while the VM keeps running; then copy again
 *    the pages it dirtied meanwhile, round after round; when the rest is small enough, pause, copy the rest and
 *    the CPU/device state, and resume on the new host. QEMU stops when the rest can be sent within its downtime
 *    limit (default 300 ms). Hyper-V's own rule is not published; this lab uses the same 300 ms for both.
 *    If the guest dirties memory faster than the link can send it, pre-copy never shrinks. QEMU can then switch
 *    to post-copy: the VM runs on the new host at once, and pages it has not got yet are fetched over the
 *    network when touched (userfaultfd). Hyper-V has no post-copy.
 *
 * Model: a fixed rate of new dirty pages per second, never more than the VM's RAM; the link's speed is constant.
 */

export type VlOs = "linux" | "windows";
export type VlScen = "lifecycle" | "migrate";
export interface VlConfig {
  os: VlOs;
  scen: VlScen;
  /** MiB of new dirty pages per second (migrate only). */
  dirty: number;
}
export const RAM_MIB = 4096;
export const LINK_MIBS = 1000;
export const LIMIT_MS = 300;
export const DIRTY_RATES = [200, 1200] as const;
/** Pre-copy rounds shown before the lab stops one that does not shrink. */
export const MAX_ROUNDS = 5;

export type VlVmState = "none" | "off" | "running" | "paused" | "saved";
export interface VlRound {
  n: number;
  sent: number;
  secs: number;
  dirtied: number;
}
export interface VlState {
  /** The VM on host A (source) and on host B (migration target). */
  a: { state: VlVmState; ram: number };
  b: { state: VlVmState; ram: number };
  file: number;
  rounds: VlRound[];
  /** MiB still to send. */
  left: number;
  secs: number;
  downtimeMs: number | null;
  where: "A" | "B";
}
export type VlKind =
  | "define"
  | "start"
  | "suspend"
  | "resume"
  | "save"
  | "restore"
  | "shutdown"
  | "begin"
  | "round"
  | "check"
  | "pause"
  | "last"
  | "switch"
  | "postcopy"
  | "pull"
  | "giveup"
  | "done";
export interface VlStep {
  kind: VlKind;
  data: Record<string, string | number>;
  state: VlState;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function runVmLife(cfg: VlConfig): VlStep[] {
  const steps: VlStep[] = [];
  const st: VlState = { a: { state: "none", ram: 0 }, b: { state: "none", ram: 0 }, file: 0, rounds: [], left: 0, secs: 0, downtimeMs: null, where: "A" };
  const push = (kind: VlKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as VlState });

  if (cfg.scen === "lifecycle") {
    st.a.state = "off";
    push("define");
    st.a = { state: "running", ram: RAM_MIB };
    push("start");
    st.a.state = "paused";
    push("suspend");
    st.a.state = "running";
    push("resume");
    st.a = { state: "saved", ram: 0 };
    st.file = RAM_MIB;
    push("save", { mib: RAM_MIB });
    st.a = { state: "running", ram: RAM_MIB };
    push("restore", { mib: st.file });
    st.file = 0;
    st.a = { state: "off", ram: 0 };
    push("shutdown");
    push("done");
    return steps;
  }

  // ---- Live migration from host A to host B ----
  st.a = { state: "running", ram: RAM_MIB };
  st.b = { state: "paused", ram: 0 };
  st.left = RAM_MIB;
  // Exact values here; the state only keeps rounded copies for display.
  let left = RAM_MIB;
  let total = 0;
  push("begin", { ram: RAM_MIB, link: LINK_MIBS });
  for (let n = 0; ; n++) {
    const sent = left;
    const secs = sent / LINK_MIBS;
    const dirtied = Math.min(RAM_MIB, cfg.dirty * secs);
    st.rounds.push({ n, sent: r2(sent), secs: r3(secs), dirtied: r2(dirtied) });
    st.b.ram = RAM_MIB;
    total += secs;
    st.secs = r3(total);
    left = dirtied;
    st.left = r2(left);
    push("round", { n, sent: r2(sent), secs: r3(secs), dirtied: r2(dirtied) });
    const ms = r2((left / LINK_MIBS) * 1000);
    const ok = ms <= LIMIT_MS;
    push("check", { ms, ok: ok ? 1 : 0, limit: LIMIT_MS });
    if (ok) break;
    const shrinking = left < sent;
    if (!shrinking || n + 1 >= MAX_ROUNDS) {
      if (cfg.os === "linux") {
        // Post-copy: run on B now; B fetches the pages it lacks on first touch and A pushes the rest.
        st.a.state = "paused";
        push("pause", { mib: 0 });
        st.where = "B";
        st.a = { state: "paused", ram: RAM_MIB };
        st.b.state = "running";
        push("postcopy", { mib: st.left });
        const pullSecs = left / LINK_MIBS;
        total += pullSecs;
        st.secs = r3(total);
        const pulled = st.left;
        st.left = 0;
        push("pull", { mib: pulled, secs: r3(pullSecs) });
        st.a = { state: "none", ram: 0 };
        push("done", { secs: st.secs, rounds: st.rounds.length, mode: "post" });
      } else {
        push("giveup", { rounds: st.rounds.length, left: st.left });
      }
      return steps;
    }
  }
  st.a.state = "paused";
  push("pause", { mib: st.left });
  const lastSecs = left / LINK_MIBS;
  st.downtimeMs = r2(lastSecs * 1000);
  total += lastSecs;
  st.secs = r3(total);
  const last = st.left;
  st.left = 0;
  push("last", { mib: last, ms: st.downtimeMs });
  st.where = "B";
  st.b.state = "running";
  st.a = { state: "none", ram: 0 };
  push("switch");
  push("done", { secs: st.secs, rounds: st.rounds.length, downtime: st.downtimeMs ?? 0, mode: "pre" });
  return steps;
}
