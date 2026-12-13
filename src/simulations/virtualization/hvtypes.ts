/**
 * Type 1 and type 2 hypervisors, compared on one thing they all must do: a guest reads one block from its disk.
 * The path below each guest is the real one, layer by layer.
 *
 *  Hyper-V (type 1). The hypervisor runs on the hardware; Windows itself runs on top of it as the root partition,
 *    which owns the real drivers. A guest's storvsc driver puts the request in a VMBus ring (shared memory) and
 *    signals through the hypervisor; storvsp.sys in the root partition's kernel serves it from the VHDX file.
 *    The root partition is not in VMX root mode: only the hypervisor is.
 *  VMware ESXi (type 1). The vmkernel is the hypervisor and also holds the drivers; there is no general host OS.
 *    The guest's pvscsi driver rings a doorbell, the VM exits into the vmkernel, which reads the .vmdk on VMFS.
 *  KVM (Linux). kvm.ko turns the Linux kernel into the hypervisor (Red Hat calls KVM type 1; some books call it
 *    type 2, because Linux is a full OS). A virtio-blk kick exits into kvm.ko, which wakes QEMU's I/O thread
 *    (ioeventfd); QEMU, in user space, reads the image file through the host kernel, then interrupts the guest
 *    (irqfd).
 *  VirtualBox (type 2). It runs on a host OS (Windows or Linux) as a kernel driver plus a user process. A guest
 *    write to the emulated disk controller exits into VirtualBox's ring-0 code; most device work is done in the
 *    VirtualBox process in user space, which reads the .vdi file with ordinary file calls to the host OS.
 *
 * Counted per read: VM exits (the CPU leaves the guest), steps through host user space, and layers passed.
 */

export type HvId = "hyperv" | "esxi" | "kvm" | "vbox";
export const HVS: HvId[] = ["hyperv", "esxi", "kvm", "vbox"];
/** Where a hop runs: the guest, the hypervisor, the host or root kernel, host user space, or the device. */
export type HvAt = "guest" | "hyp" | "hostK" | "hostU" | "disk";
export interface HvHop {
  id: string;
  at: HvAt;
  /** The CPU's mode for this hop (VMX = Intel's virtualization modes). */
  mode: "nonroot" | "root0" | "root3" | "dma";
  who: string;
}
export const HV: Record<HvId, { type: 1 | 2; host: string; hops: HvHop[] }> = {
  hyperv: {
    type: 1,
    host: "Windows (root partition)",
    hops: [
      { id: "ring", at: "guest", mode: "nonroot", who: "storvsc (guest)" },
      { id: "signal", at: "hyp", mode: "root0", who: "Hyper-V hypervisor" },
      { id: "serve", at: "hostK", mode: "nonroot", who: "storvsp.sys (root partition)" },
      { id: "read", at: "disk", mode: "dma", who: "NVMe SSD" },
      { id: "complete", at: "hostK", mode: "nonroot", who: "storvsp.sys (root partition)" },
      { id: "back", at: "hyp", mode: "root0", who: "Hyper-V hypervisor" },
      { id: "done", at: "guest", mode: "nonroot", who: "storvsc (guest)" },
    ],
  },
  esxi: {
    type: 1,
    host: "none: the vmkernel holds the drivers",
    hops: [
      { id: "kick", at: "guest", mode: "nonroot", who: "pvscsi (guest)" },
      { id: "exit", at: "hyp", mode: "root0", who: "vmkernel" },
      { id: "read", at: "disk", mode: "dma", who: "NVMe SSD" },
      { id: "inject", at: "hyp", mode: "root0", who: "vmkernel" },
      { id: "done", at: "guest", mode: "nonroot", who: "pvscsi (guest)" },
    ],
  },
  kvm: {
    type: 1,
    host: "Linux (it is the hypervisor)",
    hops: [
      { id: "kick", at: "guest", mode: "nonroot", who: "virtio-blk (guest)" },
      { id: "exit", at: "hyp", mode: "root0", who: "kvm.ko in Linux" },
      { id: "qemu", at: "hostU", mode: "root3", who: "QEMU I/O thread" },
      { id: "file", at: "hostK", mode: "root0", who: "Linux block layer, NVMe driver" },
      { id: "read", at: "disk", mode: "dma", who: "NVMe SSD" },
      { id: "reply", at: "hostU", mode: "root3", who: "QEMU I/O thread" },
      { id: "inject", at: "hyp", mode: "root0", who: "kvm.ko in Linux" },
      { id: "done", at: "guest", mode: "nonroot", who: "virtio-blk (guest)" },
    ],
  },
  vbox: {
    type: 2,
    host: "Windows or Linux (a normal host OS)",
    hops: [
      { id: "write", at: "guest", mode: "nonroot", who: "AHCI driver (guest)" },
      { id: "exit", at: "hyp", mode: "root0", who: "VirtualBox ring-0 driver" },
      { id: "emulate", at: "hostU", mode: "root3", who: "VirtualBox VM process" },
      { id: "file", at: "hostK", mode: "root0", who: "host OS file system and driver" },
      { id: "read", at: "disk", mode: "dma", who: "NVMe SSD" },
      { id: "reply", at: "hostU", mode: "root3", who: "VirtualBox VM process" },
      { id: "inject", at: "hyp", mode: "root0", who: "VirtualBox ring-0 driver" },
      { id: "done", at: "guest", mode: "nonroot", who: "AHCI driver (guest)" },
    ],
  },
};

export interface HvState {
  hop: number;
  at: HvAt | null;
  exits: number;
  userSteps: number;
  layers: HvAt[];
}
export interface HvStep {
  kind: "start" | "hop" | "done";
  data: Record<string, string | number>;
  state: HvState;
}

export function runHvTypes(hv: HvId): HvStep[] {
  const { hops } = HV[hv];
  const steps: HvStep[] = [];
  const st: HvState = { hop: -1, at: null, exits: 0, userSteps: 0, layers: [] };
  const push = (kind: HvStep["kind"], data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as HvState });
  push("start", { type: HV[hv].type });
  hops.forEach((h, i) => {
    const prev = hops[i - 1];
    // A VM exit: the CPU was running the guest and now runs something else.
    if (prev && prev.at === "guest" && h.at !== "guest") st.exits++;
    if (h.at === "hostU") st.userSteps++;
    if (!st.layers.includes(h.at)) st.layers.push(h.at);
    st.hop = i;
    st.at = h.at;
    push("hop", { id: h.id, who: h.who, mode: h.mode, n: i + 1 });
  });
  st.at = null;
  push("done", { exits: st.exits, user: st.userSteps, hops: hops.length });
  return steps;
}
