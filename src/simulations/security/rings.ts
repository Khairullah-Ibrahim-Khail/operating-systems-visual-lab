/**
 * User mode, kernel mode and memory protection on real hardware (Intel SDM Vol. 3A §5 “Protection”, §4.7
 * “Page-fault exceptions”, §6 “Interrupt and exception handling”, SYSCALL/SYSRET in Vol. 2B; Arm ARM D1
 * “The AArch64 exception model”; Linux arch/x86/entry/entry_64.S, arch/arm64/kernel/entry.S; Windows
 * Internals 7th ed., ch. 8 “System service handling”).
 *
 * x86-64: the current privilege level (CPL) is the low two bits of CS. Linux and Windows use only ring 3 (user,
 * CS = 0x33) and ring 0 (kernel, CS = 0x10). The SYSCALL instruction saves the return address in RCX and RFLAGS
 * in R11, loads CS from the STAR MSR, jumps to the address in the LSTAR MSR and clears the RFLAGS bits named in
 * SFMASK (the kernel puts IF there). SYSRET does the reverse. A privileged instruction (HLT, MOV CR3, …) at CPL 3
 * raises #GP (vector 13). A page access is checked against the page-table bits: U/S (user may touch it), R/W
 * (may be written) and XD/NX (may not be executed); a violation raises #PF (vector 14) with CR2 = the address
 * and an error code: bit 0 P (page present), bit 1 W (write), bit 2 U (user mode), bit 4 I (instruction fetch).
 * Each process has its own page tables; CR3 holds the physical address of the top table.
 *
 * arm64 (Linux): EL0 is user, EL1 the kernel (EL2 hypervisor, EL3 secure monitor). SVC #0 takes a synchronous
 * exception to EL1: ELR_EL1 = the return address, SPSR_EL1 = the old PSTATE, ESR_EL1 = the cause (EC 0x15 = SVC
 * from AArch64), PC = VBAR_EL1 + 0x400. ERET returns. The system-call number is in X8.
 */

export type RingStory = "syscall" | "priv" | "pages" | "isolation" | "arm";
export type RingOs = "linux" | "windows";
export const RING_STORIES: RingStory[] = ["syscall", "priv", "pages", "isolation", "arm"];
/** Stories that exist for this system (arm64 is shown for Linux only). */
export const storiesFor = (os: RingOs): RingStory[] => RING_STORIES.filter((s) => os === "linux" || s !== "arm");

export interface Page {
  /** First virtual address of the page. */
  va: number;
  /** code, data, stack, kernel. */
  name: string;
  present: boolean;
  /** U/S = 1: user mode may use it. */
  u: boolean;
  /** R/W = 1: it may be written. */
  w: boolean;
  /** XD/NX = 1: no instruction may be fetched from it. */
  nx: boolean;
  /** Physical frame number (an example value). */
  frame: number;
}
export type Op = "read" | "write" | "fetch";

/** The x86-64 page-fault error code bits. */
export const PF = { P: 1, W: 2, U: 4, I: 16 } as const;

/**
 * The MMU's check of one access (Intel SDM §4.6 and §4.7). Returns ok, or the #PF error code. Assumes
 * EFER.NXE = 1 (no-execute on) and CR0.WP = 1 (the kernel also obeys read-only pages), as Linux and Windows set.
 */
export function mmuCheck(page: Page | undefined, op: Op, cpl: 0 | 3): { ok: true } | { ok: false; err: number; why: "notPresent" | "user" | "readOnly" | "noExec" } {
  const bits = (op === "write" ? PF.W : 0) | (cpl === 3 ? PF.U : 0) | (op === "fetch" ? PF.I : 0);
  if (!page || !page.present) return { ok: false, err: bits, why: "notPresent" };
  if (cpl === 3 && !page.u) return { ok: false, err: PF.P | bits, why: "user" };
  if (op === "write" && !page.w) return { ok: false, err: PF.P | bits, why: "readOnly" };
  if (op === "fetch" && page.nx) return { ok: false, err: PF.P | bits, why: "noExec" };
  return { ok: true };
}

export const hex = (n: number, pad = 0) => `0x${n.toString(16).padStart(pad, "0")}`;
export const pageOf = (pages: Page[], va: number) => pages.find((p) => va >= p.va && va < p.va + 0x1000);

// ---- Each system's addresses (examples: ASLR moves them on every run) ----------------------------------------
const LAYOUT = {
  linux: { code: 0x401000, data: 0x404000, stack: 0x7ffd5f3e0000, kernel: 0xffffffff81000000, kstack: "0xffffc90000a3ff58", entry: "entry_SYSCALL_64", gp: "asm_exc_general_protection", pf: "asm_exc_page_fault", timer: "asm_sysvec_apic_timer_interrupt" },
  windows: { code: 0x7ff6a0001000, data: 0x7ff6a0003000, stack: 0xe1a3cff000, kernel: 0xfffff80412000000, kstack: "0xfffff38c1d2c6f70", entry: "KiSystemCall64", gp: "KiGeneralProtectionFault", pf: "KiPageFault", timer: "the clock interrupt handler" },
};
const tablesFor = (os: RingOs, arm = false) => {
  // arm64 Linux (48-bit addresses): user code low, the stack near 0xffff_ffff_ffff, the kernel image in the upper half (TTBR1_EL1).
  const L = { ...LAYOUT[os], ...(arm ? { code: 0x400000, data: 0x411000, stack: 0xfffff2a1c000, kernel: 0xffff800080000000 } : {}) };
  const user = (code: number, data: number, stack: number): Page[] => [
    { va: L.code, name: "code", present: true, u: true, w: false, nx: false, frame: code },
    { va: L.data, name: "data", present: true, u: true, w: true, nx: true, frame: data },
    { va: L.stack, name: "stack", present: true, u: true, w: true, nx: true, frame: stack },
    // The kernel is mapped in every process at the same place, but only for CPL 0 (U/S = 0).
    { va: L.kernel, name: "kernel", present: true, u: false, w: false, nx: false, frame: 0x1000 },
  ];
  return { A: user(0x1a0, 0x1a2, 0x2f7), B: user(0x3c1, 0x3c5, 0x3e9) };
};

export interface RingState {
  arch: "x86" | "arm";
  os: RingOs;
  proc: "A" | "B";
  mode: "user" | "kernel";
  /** x86: CPL 3 or 0; arm: EL 0 or 1. */
  level: number;
  /** Registers in display order. */
  regs: Array<[string, string]>;
  /** Registers written by this step. */
  changed: string[];
  tables: Record<"A" | "B", Page[]>;
  /** The values in each process's data page (to show isolation). */
  mem: Record<"A" | "B", number>;
  out: string;
  /** How the program ended, if it did. */
  end: string | null;
}
export type RingKind = "start" | "user" | "trap" | "kernel" | "return" | "access" | "fault" | "end" | "restart" | "switch" | "done";
export interface RingStep {
  kind: RingKind;
  /** The instruction this step runs, if any. */
  instr: string;
  data: Record<string, string | number>;
  state: RingState;
}

export function runRings(story: RingStory, os: RingOs = "linux"): RingStep[] {
  if (story === "arm") os = "linux";
  const L = LAYOUT[os];
  const arm = story === "arm";
  const steps: RingStep[] = [];
  const reg: Record<string, string> = arm
    ? { "PSTATE.EL": "0 (EL0)", PC: "0x400680", SP: "0xfffff2a1c3d0", X8: "0", X0: "0", ELR_EL1: "—", SPSR_EL1: "—", ESR_EL1: "—" }
    : { CS: "0x33 (CPL 3)", RIP: hex(L.code), RSP: hex(L.stack + 0xf28), RAX: "0", RCX: "0", R11: "0", CR2: "—", CR3: "A’s tables" };
  const order = Object.keys(reg);
  let changed: string[] = [];
  const set = (r: string, v: string) => {
    reg[r] = v;
    changed.push(r);
  };
  const st: RingState = { arch: arm ? "arm" : "x86", os, proc: "A", mode: "user", level: arm ? 0 : 3, regs: [], changed: [], tables: tablesFor(os, arm), mem: { A: 111, B: 222 }, out: "", end: null };
  const push = (kind: RingKind, instr: string, data: Record<string, string | number> = {}) => {
    st.regs = order.map((r) => [r, reg[r]]);
    st.changed = changed;
    steps.push({ kind, instr, data, state: JSON.parse(JSON.stringify(st)) as RingState });
    changed = [];
  };
  const toKernel = () => {
    st.mode = "kernel";
    st.level = 0;
    set("CS", "0x10 (CPL 0)");
  };
  const toUser = () => {
    st.mode = "user";
    st.level = 3;
    set("CS", "0x33 (CPL 3)");
  };
  let rip = L.code;
  const user = (instr: string, data: Record<string, string | number> = {}, len = 5) => {
    rip += len;
    set("RIP", hex(rip));
    push("user", instr, data);
  };
  /** An exception or interrupt from user mode: the CPU switches to the kernel stack and jumps through the IDT. */
  const exception = (vector: number, name: string, handler: string, err: number | null, instr: string, extra: Record<string, string | number> = {}) => {
    toKernel();
    set("RSP", L.kstack);
    set("RIP", handler);
    push("trap", instr, { vector, name, handler, err: err === null ? "" : hex(err), ...extra });
  };
  /** The program is ended by the kernel (Linux: a signal; Windows: an unhandled exception). */
  const kill = (cause: "gp" | "pf", access = "") => {
    const end =
      os === "linux" ? "Segmentation fault (core dumped)" : cause === "gp" ? "0xC0000096 STATUS_PRIVILEGED_INSTRUCTION" : "0xC0000005 STATUS_ACCESS_VIOLATION";
    push("kernel", "", { cause, access, what: os === "linux" ? "SIGSEGV" : end.split(" ")[1] });
    st.end = end;
    push("end", "", { end });
  };
  const access = (op: Op, va: number, instr: string) => {
    const page = pageOf(st.tables[st.proc], va);
    const r = mmuCheck(page, op, st.level === 0 ? 0 : 3);
    if (r.ok) {
      if (op === "read" && page?.name === "data") set("RAX", String(st.mem[st.proc]));
      rip += 7;
      set("RIP", hex(rip));
      push("access", instr, { op, va: hex(va), page: page!.name, frame: hex(page!.frame), value: op === "read" && page?.name === "data" ? st.mem[st.proc] : "" });
      return true;
    }
    set("CR2", hex(va));
    push("fault", instr, { op, va: hex(va), page: page?.name ?? "none", why: r.why, err: hex(r.err) });
    exception(14, "#PF", L.pf, r.err, instr, { va: hex(va), why: r.why });
    kill("pf", op);
    return false;
  };
  const restart = (what: string) => {
    st.end = null;
    st.mode = "user";
    st.level = 3;
    rip = what === "stack" ? L.stack + 0x100 : L.code;
    set("CS", "0x33 (CPL 3)");
    set("RIP", hex(rip));
    set("RSP", hex(L.stack + 0xf28));
    set("CR2", "—");
    push("restart", "", { what });
  };

  push("start", "", { story });

  if (story === "syscall" && os === "linux") {
    // write(1, "hello\n", 6): number 1 in RAX, arguments in RDI, RSI, RDX.
    set("RAX", "1");
    user("mov eax, 1", { what: "nr" });
    user("mov edi, 1", { what: "fd" });
    user("lea rsi, [rip+msg]", { what: "buf" }, 7);
    user("mov edx, 6", { what: "len" });
    rip += 2;
    set("RCX", hex(rip));
    set("R11", "0x246 (IF=1)");
    toKernel();
    set("RIP", L.entry);
    push("trap", "syscall", { lstar: L.entry });
    set("RSP", L.kstack);
    push("kernel", "", { what: "entry" });
    st.out = "hello\n";
    set("RAX", "6");
    push("kernel", "", { what: "write", nr: 1, ret: 6 });
    set("RIP", reg.RCX);
    set("RSP", hex(L.stack + 0xf28));
    set("R11", reg.R11);
    toUser();
    push("return", "sysretq", { to: reg.RCX });
  } else if (story === "syscall") {
    // WriteFile → ntdll!NtWriteFile → syscall. Windows keeps the service numbers private; they change between builds.
    set("RIP", "KernelBase!WriteFile");
    push("user", "call WriteFile", { what: "api" });
    set("RIP", "ntdll!NtWriteFile");
    push("user", "(KernelBase calls NtWriteFile)", { what: "ntdll" });
    set("RAX", "NtWriteFile’s number");
    push("user", "mov r10, rcx ; mov eax, <number>", { what: "nr" });
    set("RCX", "ntdll!NtWriteFile+0x14");
    set("R11", "0x246 (IF=1)");
    toKernel();
    set("RIP", L.entry);
    push("trap", "syscall", { lstar: L.entry });
    set("RSP", L.kstack);
    push("kernel", "", { what: "entry" });
    st.out = "hello\n";
    set("RAX", "0 (STATUS_SUCCESS)");
    push("kernel", "", { what: "write", ret: 0 });
    set("RIP", reg.RCX);
    set("RSP", hex(L.stack + 0xf28));
    toUser();
    push("return", "sysretq", { to: reg.RCX });
  } else if (story === "priv") {
    set("RAX", "5");
    user("mov eax, 5");
    exception(13, "#GP", L.gp, 0, "hlt");
    kill("gp");
  } else if (story === "pages") {
    // 1. Read the data page: allowed. 2. Write to the code page. 3. Run code on the stack. 4. Read the kernel.
    access("read", L.data, `mov eax, [${hex(L.data)}]`);
    access("write", L.code, `mov [${hex(L.code)}], eax`);
    restart("code");
    access("fetch", L.stack + 0x100, `jmp ${hex(L.stack + 0x100)}`);
    restart("code");
    access("read", L.kernel, `mov rax, [${hex(L.kernel)}]`);
  } else if (story === "isolation") {
    access("read", L.data, `mov eax, [${hex(L.data)}]`);
    // The timer interrupt (an external interrupt: no error code) enters the kernel; the scheduler picks B.
    toKernel();
    set("RSP", L.kstack);
    set("RIP", L.timer);
    push("trap", "", { vector: os === "linux" ? 236 : "", name: "timer", handler: L.timer, err: "" });
    st.proc = "B";
    set("CR3", "B’s tables");
    push("switch", "mov cr3, rax", { from: "A", to: "B" });
    toUser();
    rip = L.code + 0x40;
    set("RIP", hex(rip));
    set("RSP", hex(L.stack + 0xe10));
    push("return", "iretq", { to: "B" });
    access("read", L.data, `mov eax, [${hex(L.data)}]`);
    // B tries the physical address of A's data frame as an address: B's tables have no such page.
    access("read", st.tables.A[1].frame * 0x1000, `mov eax, [${hex(st.tables.A[1].frame * 0x1000)}]`);
  } else {
    // arm64 Linux: write(1, "hello\n", 6) with SVC #0. X8 = 64 (__NR_write on arm64).
    let pc = 0x400680;
    const a = (instr: string, r: string | null, v: string) => {
      if (r) {
        reg[r] = v;
        changed.push(r);
      }
      pc += 4;
      reg.PC = hex(pc);
      changed.push("PC");
      push("user", instr, { r: r ?? "", v });
    };
    a("mov x8, #64", "X8", "64");
    a("mov x0, #1", "X0", "1");
    a("adr x1, msg", null, "");
    a("mov x2, #6", null, "");
    const ret = hex(pc + 4);
    for (const [r, v] of [
      ["ELR_EL1", ret],
      ["SPSR_EL1", "0x0 (EL0t)"],
      ["ESR_EL1", "0x56000000 (SVC64)"],
      ["PC", "VBAR_EL1 + 0x400"],
      ["PSTATE.EL", "1 (EL1)"],
    ]) {
      reg[r] = v;
      changed.push(r);
    }
    st.mode = "kernel";
    st.level = 1;
    push("trap", "svc #0", { vector: "0x400", name: "SVC", handler: "el0t_64_sync" });
    reg.SP = "0xffff800082a3be50";
    changed.push("SP");
    push("kernel", "", { what: "entry" });
    st.out = "hello\n";
    reg.X0 = "6";
    changed.push("X0");
    push("kernel", "", { what: "write", nr: 64, ret: 6 });
    for (const [r, v] of [
      ["PC", ret],
      ["SP", "0xfffff2a1c3d0"],
      ["PSTATE.EL", "0 (EL0)"],
    ]) {
      reg[r] = v;
      changed.push(r);
    }
    st.mode = "user";
    st.level = 0;
    push("return", "eret", { to: ret });
  }
  push("done", "", { story });
  return steps;
}
