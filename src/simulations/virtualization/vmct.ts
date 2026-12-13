/**
 * A VM and a container start the same app on the same host. Each step is a real step of starting it; the lab
 * counts steps, not seconds, so nothing here is a measured time.
 *
 *  Linux VM (QEMU/KVM): a QEMU process starts with its guest RAM; the guest's firmware (SeaBIOS or OVMF) runs;
 *    a boot loader loads the guest kernel; the guest kernel starts and finds its virtual devices; the guest's init
 *    (systemd) starts services; then the app. The app's system calls go to the guest's own kernel.
 *  Linux container (runc): clone() into new namespaces; cgroup limits written; the image layers mounted as the
 *    root file system (overlayfs); execve() of the app. Its system calls go straight to the host kernel.
 *  Windows VM (Hyper-V, generation 2): vmwp.exe starts; UEFI firmware; Windows Boot Manager and winload; the
 *    guest's kernel (ntoskrnl.exe); smss.exe and services; then the app.
 *  Windows container, process isolation: a silo (a job object with its own namespace) is made; limits set on
 *    the job; the container's file system is presented by the wcifs filter driver; the container starts its own
 *    copy of the system processes (smss.exe, csrss.exe, lsass.exe and others); then the app. They share the
 *    host's kernel. (With Hyper-V isolation, each container gets a small utility VM with its own kernel.)
 *
 * Density: how many copies of the app fit in the host's RAM, for sizes the learner picks. A VM also holds a
 * whole guest OS; a container holds only the app (on Windows, plus its own system processes).
 */

export type VcOs = "linux" | "windows";
export interface VcConfig {
  os: VcOs;
}
export const VC_STEPS: Record<VcOs, { vm: string[]; ct: string[] }> = {
  linux: { vm: ["qemu", "firmware", "loader", "kernel", "init", "app", "syscall"], ct: ["clone", "cgroup", "rootfs", "exec", "syscall"] },
  windows: { vm: ["worker", "firmware", "loader", "kernel", "services", "app", "syscall"], ct: ["silo", "limits", "rootfs", "services", "app", "syscall"] },
};

export interface VcState {
  vm: number;
  ct: number;
  /** Kernels running on the host: the host's own, plus one per running VM guest. */
  kernels: number;
  vmUp: boolean;
  ctUp: boolean;
}
export interface VcStep {
  kind: "start" | "tick" | "done";
  data: Record<string, string | number>;
  state: VcState;
}

/** Both start together; each tick both take their next step, until both are done. */
export function runVmCt(cfg: VcConfig): VcStep[] {
  const { vm, ct } = VC_STEPS[cfg.os];
  const steps: VcStep[] = [];
  const st: VcState = { vm: -1, ct: -1, kernels: 1, vmUp: false, ctUp: false };
  const push = (kind: VcStep["kind"], data: Record<string, string | number> = {}) => steps.push({ kind, data, state: { ...st } });
  push("start");
  for (let i = 0; i < Math.max(vm.length, ct.length); i++) {
    const vmId = vm[i] ?? "";
    const ctId = ct[i] ?? "";
    if (vmId) st.vm = i;
    if (ctId) st.ct = i;
    if (vmId === "kernel") st.kernels = 2;
    if (vmId === "app") st.vmUp = true;
    if (ctId === "exec" || ctId === "app") st.ctUp = true;
    push("tick", { i, vm: vmId, ct: ctId });
  }
  push("done", { vmSteps: vm.length, ctSteps: ct.length });
  return steps;
}

export const HOST_MIB = 65536;
export const HOST_RESERVE_MIB = 4096;
export const GUEST_OS_CHOICES = [512, 1024, 2048] as const;
export const APP_CHOICES = [128, 256, 512] as const;
/** How many copies fit, and how many kernels run. Windows containers' own system processes have no fixed size. */
export function density(guestMiB: number, appMiB: number) {
  const free = HOST_MIB - HOST_RESERVE_MIB;
  const vms = Math.floor(free / (guestMiB + appMiB));
  const cts = Math.floor(free / appMiB);
  return { free, vms, cts, vmKernels: vms + 1, ctKernels: 1 };
}
