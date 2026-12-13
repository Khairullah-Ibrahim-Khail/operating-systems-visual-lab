/**
 * How a hypervisor keeps control of the CPU while a guest kernel runs (Popek & Goldberg 1974; Robin & Irvine
 * 2000; Adams & Agesen 2006 “A Comparison of Software and Hardware Techniques for x86 Virtualization”;
 * Barham et al. 2003 “Xen and the Art of Virtualization”; Intel SDM vol. 3C ch. 25–28, Appendix C).
 *
 * One guest kernel runs the same six instructions under four techniques:
 *
 *  trap   Classic trap-and-emulate on 32-bit x86: the guest kernel is moved from ring 0 to ring 1. Privileged
 *         instructions fault (#GP) into the hypervisor at ring 0, which emulates them. POPF is sensitive but
 *         not privileged: at CPL > IOPL it silently leaves IF unchanged and does not fault. So x86 broke the
 *         Popek–Goldberg condition (sensitive ⊆ privileged) and pure trap-and-emulate gives a wrong result.
 *  bt     Binary translation (VMware, 1999): before the guest kernel's code runs, the VMM rewrites each block,
 *         replacing sensitive instructions with safe code that works on the virtual CPU state or calls the VMM.
 *  para   Paravirtualization (Xen): the guest kernel source is changed. Interrupt masking is a flag in a page
 *         shared with Xen; page-table base changes, I/O and idling are hypercalls (mmuext_op, console_io,
 *         sched_op). Linux supports this through paravirt_ops.
 *  hw     Intel VT-x with EPT: the guest kernel runs at ring 0 in VMX non-root mode. CLI, POPF and MOV CR3 run
 *         natively (with EPT the hypervisor need not intercept CR3 loads). OUT exits (basic exit reason 30,
 *         I/O instruction) and HLT exits (reason 12). What the host does next differs:
 *           Linux:   KVM (kvm.ko) handles the exit; port I/O goes up to QEMU in user space (KVM_EXIT_IO), which
 *                    emulates the serial port and re-enters with ioctl(KVM_RUN). HLT is handled inside KVM.
 *           Windows: Hyper-V (hvix64.exe) handles the exit; port I/O is sent to the VM worker process
 *                    vmwp.exe in the root partition, which emulates the device. HLT is handled by the hypervisor.
 */

export type VTech = "trap" | "bt" | "para" | "hw";
export const V_TECHS: VTech[] = ["trap", "bt", "para", "hw"];
export type VHost = "linux" | "windows";
export interface VConfig {
  tech: VTech;
  /** Only used by hw: who handles the VM exits. */
  host: VHost;
}

export type InstrId = "add" | "cli" | "cr3" | "popf" | "out" | "hlt";
export interface Instr {
  id: InstrId;
  rip: number;
  /** Faults when run outside ring 0 (CPL > 0, IOPL = 0). */
  privileged: boolean;
  /** Reads or changes state that belongs to the machine, not the program (Popek–Goldberg). */
  sensitive: boolean;
}
/** The guest kernel's code: the same in every technique. */
export const GUEST: Instr[] = [
  { id: "add", rip: 0xc0101000, privileged: false, sensitive: false },
  { id: "cli", rip: 0xc0101002, privileged: true, sensitive: true },
  { id: "cr3", rip: 0xc0101003, privileged: true, sensitive: true },
  { id: "popf", rip: 0xc0101006, privileged: false, sensitive: true },
  { id: "out", rip: 0xc0101007, privileged: true, sensitive: true },
  { id: "hlt", rip: 0xc0101009, privileged: true, sensitive: true },
];
export const NEW_CR3 = 0x00356000;
export const PORT = 0x3f8;
export const CHAR = 0x41;
/** POPF restores flags 0x246: bit 9 (IF, 0x200) is 1, so the guest expects interrupts back on. */
export const POPPED_FLAGS = 0x246;

/** Popek–Goldberg: trap-and-emulate works only if every sensitive instruction is privileged. */
export const popekGoldberg = (set: Instr[]) => {
  const bad = set.filter((i) => i.sensitive && !i.privileged).map((i) => i.id);
  return { ok: bad.length === 0, bad };
};

export type VKind = "start" | "translate" | "native" | "inline" | "shared" | "trap" | "emulate" | "silent" | "vmmCall" | "hypercall" | "handled" | "exit" | "user" | "halt" | "entry" | "done";
export interface VState {
  /** The privilege level the CPU runs at now. */
  level: "hyp" | "kernel" | "user";
  /** VT-x: VMX root (hypervisor) or non-root (guest). Null without VT-x. */
  vmx: "root" | "nonroot" | null;
  /** The real IF bit in the CPU. */
  realIF: 0 | 1;
  /** The interrupt flag the guest believes it has (kept by the hypervisor or in the shared page). */
  guestIF: 0 | 1;
  /** The page-table base the guest asked for. */
  guestCr3: number;
  serial: string;
  traps: number;
  exits: number;
  hypercalls: number;
  vmmCalls: number;
  /** The guest's view differs from what it asked for. */
  wrong: boolean;
  /** Last exit (VT-x) or hypervisor action. */
  last: Array<[string, string]>;
  /** The instruction being run. */
  at: InstrId | null;
}
export interface VStep {
  kind: VKind;
  data: Record<string, string | number>;
  state: VState;
}

const hex = (n: number) => `0x${n.toString(16)}`;
export const EXIT_REASON = { out: 30, hlt: 12 } as const;
export const HYPERCALL = { cr3: "mmuext_op (NEW_BASEPTR)", out: "console_io (write)", hlt: "sched_op (block)" } as const;

export function runVcpu(cfg: VConfig): VStep[] {
  const { tech, host } = cfg;
  const hw = tech === "hw";
  const steps: VStep[] = [];
  const st: VState = { level: "kernel", vmx: hw ? "nonroot" : null, realIF: 1, guestIF: 1, guestCr3: 0x00211000, serial: "", traps: 0, exits: 0, hypercalls: 0, vmmCalls: 0, wrong: false, last: [], at: null };
  const push = (kind: VKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as VState });
  push("start", { tech, host });

  if (tech === "bt") {
    // The VMM translates the block once, before it runs, and keeps it in its translation cache.
    st.level = "hyp";
    st.last = GUEST.filter((i) => i.sensitive).map((i) => [i.id, i.id === "cli" || i.id === "popf" ? "→ inline code" : "→ call the VMM"]);
    push("translate", { n: GUEST.length, changed: GUEST.filter((i) => i.sensitive).length });
    st.level = "kernel";
  }

  // What each instruction does to the guest's own (virtual) state when it is done correctly.
  const applyGuest = (i: InstrId) => {
    if (i === "cli") st.guestIF = 0;
    if (i === "popf") st.guestIF = (POPPED_FLAGS & 0x200 ? 1 : 0) as 0 | 1;
    if (i === "cr3") st.guestCr3 = NEW_CR3;
    if (i === "out") st.serial += String.fromCharCode(CHAR);
  };

  for (const ins of GUEST) {
    st.at = ins.id;
    const d = { instr: ins.id, rip: hex(ins.rip) };
    if (ins.id === "add") {
      push("native", d);
      continue;
    }

    if (tech === "trap") {
      if (ins.privileged) {
        st.traps++;
        st.level = "hyp";
        st.realIF = 0;
        push("trap", { ...d, vector: "#GP" });
        applyGuest(ins.id);
        st.last = [["fault", `#GP at ${hex(ins.rip)}`], ["emulated", ins.id]];
        if (ins.id === "cr3") st.last.push(["shadow table", "rebuilt"]);
        if (ins.id === "out") st.last.push(["serial", `"${st.serial}"`]);
        push("emulate", d);
        st.level = "kernel";
        // The hypervisor keeps real interrupts on for itself; the guest's own flag is what it emulates.
        st.realIF = 1;
      } else {
        // POPF at ring 1 with IOPL 0: IF is not changed and nothing faults. The guest's flag stays 0.
        st.wrong = true;
        push("silent", { ...d, flags: hex(POPPED_FLAGS) });
      }
      continue;
    }

    if (tech === "bt") {
      if (ins.id === "cli" || ins.id === "popf") {
        applyGuest(ins.id);
        push("inline", d);
      } else {
        st.vmmCalls++;
        st.level = "hyp";
        applyGuest(ins.id);
        st.last = [["VMM call", ins.id], ["from", "translated code"]];
        push("vmmCall", d);
        st.level = "kernel";
      }
      continue;
    }

    if (tech === "para") {
      if (ins.id === "cli" || ins.id === "popf") {
        applyGuest(ins.id);
        push("shared", { ...d, mask: st.guestIF ? 0 : 1 });
      } else {
        st.hypercalls++;
        st.level = "hyp";
        const call = HYPERCALL[ins.id as "cr3" | "out" | "hlt"];
        push("hypercall", { ...d, call });
        applyGuest(ins.id);
        st.last = [["hypercall", call], ["done", ins.id === "hlt" ? "vCPU blocked" : "ok"]];
        push("handled", { ...d, call });
        st.level = "kernel";
      }
      continue;
    }

    // ---- hw: VT-x with EPT ----
    if (ins.id === "cli" || ins.id === "popf" || ins.id === "cr3") {
      applyGuest(ins.id);
      // In non-root mode the guest's RFLAGS.IF is the CPU's own flag while the guest runs.
      st.realIF = st.guestIF;
      push("native", d);
      continue;
    }
    st.exits++;
    st.vmx = "root";
    st.level = "hyp";
    const reason = EXIT_REASON[ins.id as "out" | "hlt"];
    st.last = [["exit reason", `${reason} (${ins.id === "out" ? "I/O instruction" : "HLT"})`], ["guest RIP", hex(ins.rip)]];
    if (ins.id === "out") st.last.push(["qualification", `port ${hex(PORT)}, 1 byte, out`]);
    push("exit", { ...d, reason });
    if (ins.id === "out") {
      applyGuest("out");
      st.last.push(["emulated by", host === "linux" ? "QEMU" : "vmwp.exe"]);
      push("user", { ...d, who: host === "linux" ? "QEMU" : "vmwp.exe" });
    } else {
      push("halt", d);
    }
    st.vmx = "nonroot";
    st.level = "kernel";
    push("entry", d);
  }
  st.at = null;
  push("done", { tech });
  return steps;
}
