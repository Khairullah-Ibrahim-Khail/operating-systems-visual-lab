/**
 * A stack buffer overflow and the three defences every modern OS uses (Silberschatz §16.2.1 “Code injection”;
 * the x86-64 System V and Microsoft x64 calling conventions; GCC -fstack-protector, MSVC /GS; Linux NX and
 * ASLR; Windows DEP and ASLR).
 *
 * The function is   void greet(const char *input) { char name[16]; strcpy(name, input); }
 * strcpy copies until the terminating zero byte and never looks at the buffer's size. The stack grows down, so
 * the bytes after name[] are, in order: the canary (only with a stack protector), the caller's saved RBP and the
 * return address. When greet returns, RET loads RIP from that last slot.
 *
 * Defences, each checked where the hardware or the compiled code really checks it:
 *  - canary: the prologue copies a random value (Linux: from fs:0x28; Windows /GS: __security_cookie XOR RSP)
 *    below the saved registers; the epilogue compares it and stops the program if it changed.
 *  - NX (Windows: DEP): the stack page has the no-execute bit, so jumping into it raises a page fault.
 *  - ASLR: the stack is somewhere new on every run, so an address the attacker learned earlier is wrong now.
 */

export type OvOs = "linux" | "windows";
export type OvInput = "normal" | "attack";
export interface Protections {
  canary: boolean;
  nx: boolean;
  aslr: boolean;
}

/** One 8-byte stack slot, from the lowest address up. */
export interface Slot {
  addr: number;
  role: "buf0" | "buf8" | "canary" | "rbp" | "pad" | "ret";
  /** What the 8 bytes hold now, as text. */
  value: string;
  /** Who wrote it last. */
  by: "frame" | "input" | "garbage";
}
export interface OvState {
  slots: Slot[];
  rsp: number;
  rip: string;
  copied: number;
  out: string;
  end: string | null;
}
export type OvKind = "start" | "call" | "prologue" | "copy" | "check" | "ret" | "returned" | "hijack" | "fault" | "abort" | "done";
export interface OvStep {
  kind: OvKind;
  data: Record<string, string | number>;
  state: OvState;
}

export const hex = (n: number) => `0x${n.toString(16)}`;
/**
 * Where things are in memory, per OS. `fixed` / `random`: the frame base (the slot just below the return address)
 * with ASLR off and on this run with ASLR on. `ret` / `retAslr`: the return address into main().
 * Linux: a non-PIE program is loaded at 0x400000 and never moves; the stack sits just below 0x7ffffffff000.
 * Windows x64: an EXE's default image base is 0x140000000 and the main thread's stack sits below 0x150000;
 * with ASLR (/DYNAMICBASE, /HIGHENTROPYVA) both the image and the stack move.
 */
export const MAP = {
  linux: { fixed: 0x7fffffffe3e0, random: 0x7ffd5f3e0c40, ret: 0x401196, retAslr: 0x401196 },
  windows: { fixed: 0x14fe50, random: 0xd12a8ff8a0, ret: 0x14000109a, retAslr: 0x7ff6a1b2109a },
} as const;
export const STACK_FIXED = MAP.linux.fixed;
export const STACK_RANDOM = MAP.linux.random;
/** main()'s own frame pointer: main's frame sits 0x30 bytes above greet's, wherever the stack is this run. */
const MAIN_FRAME = 0x30;
const CANARY = "0x9a3c51e07f28d200"; // A real canary's lowest byte is 0 on Linux, so strcpy cannot copy it out.

/**
 * The frame of greet(), from the lowest address up. `base` is the slot just below the return address.
 * Linux (GCC, frame pointer): name[16], [canary], saved RBP = base, return address.
 * Windows (MSVC x64, no frame pointer): `sub rsp, 0x38` leaves name[16] at RSP+0x20, the slot at RSP+0x30 holds
 * the /GS cookie (or is unused alignment padding without /GS), and the return address is at RSP+0x38.
 */
export function frameOf(base: number, canary: boolean, os: OvOs = "linux", ret: number = MAP[os].ret): Slot[] {
  const s: Slot[] = [];
  const bufAt = os === "linux" && canary ? base - 0x18 : base - 0x10;
  s.push({ addr: bufAt, role: "buf0", value: "?? ?? ?? ??", by: "garbage" });
  s.push({ addr: bufAt + 8, role: "buf8", value: "?? ?? ?? ??", by: "garbage" });
  if (os === "linux") {
    if (canary) s.push({ addr: base - 8, role: "canary", value: CANARY, by: "frame" });
    s.push({ addr: base, role: "rbp", value: hex(base + MAIN_FRAME), by: "frame" });
  } else if (canary) s.push({ addr: base, role: "canary", value: CANARY, by: "frame" });
  else s.push({ addr: base, role: "pad", value: "(unused)", by: "frame" });
  s.push({ addr: base + 8, role: "ret", value: hex(ret), by: "frame" });
  return s;
}

/**
 * The input, in 8-byte pieces. The normal one is the name “alice”. The attack is 16 bytes of the attacker's
 * own instructions, then filler up to the return address, then the address where the buffer was on the
 * attacker's own test run (ASLR off: the same place every time).
 */
export function inputOf(kind: OvInput, canary: boolean, os: OvOs = "linux"): Array<{ text: string; note: string }> {
  if (kind === "normal") return [{ text: '"alice\\0"', note: "name" }];
  const fixed = MAP[os].fixed;
  if (os === "windows")
    return [
      { text: "attacker code", note: "code" },
      { text: "attacker code", note: "code" },
      { text: "AAAAAAAA", note: "fill" },
      { text: hex(fixed - 0x10), note: "addr" },
    ];
  const target = canary ? fixed - 0x18 : fixed - 0x10;
  return [
    { text: "attacker code", note: "code" },
    { text: "attacker code", note: "code" },
    ...(canary ? [{ text: "AAAAAAAA", note: "fill" }] : []),
    { text: "BBBBBBBB", note: "fill" },
    { text: hex(target), note: "addr" },
  ];
}

export function runOverflow(input: OvInput, prot: Protections, os: OvOs = "linux"): OvStep[] {
  const steps: OvStep[] = [];
  const m = MAP[os];
  const rbp = prot.aslr ? m.random : m.fixed;
  const retToMain = prot.aslr ? m.retAslr : m.ret;
  const st: OvState = { slots: frameOf(rbp, prot.canary, os, retToMain), rsp: rbp + 16, rip: "main", copied: 0, out: "", end: null };
  const push = (kind: OvKind, data: Record<string, string | number> = {}) => steps.push({ kind, data, state: JSON.parse(JSON.stringify(st)) as OvState });
  const slot = (r: Slot["role"]) => st.slots.find((x) => x.role === r)!;
  const fault = os === "linux" ? "Segmentation fault (core dumped)" : "0xC0000005 STATUS_ACCESS_VIOLATION";

  push("start", { input });
  // call greet: pushes the return address (main's next instruction).
  st.rsp = rbp + 8;
  st.rip = "greet";
  push("call", { ret: hex(retToMain), at: hex(rbp + 8) });
  // Prologue. Linux: push rbp; mov rbp, rsp; sub rsp, …  Windows: sub rsp, 0x38 (32 bytes of home space for
  // strcpy below name[]). With a protector, the canary / cookie is stored.
  st.rsp = os === "linux" ? slot("buf0").addr : slot("buf0").addr - 0x20;
  push("prologue", { rbp: hex(rbp), canary: prot.canary ? CANARY : "", buf: hex(slot("buf0").addr) });
  // strcpy: copy the input, 8 bytes at a time (the zero byte at the end stops it).
  const pieces = inputOf(input, prot.canary, os);
  pieces.forEach((p, i) => {
    const s = st.slots[i];
    s.value = p.text;
    s.by = "input";
    st.copied += input === "normal" ? 6 : 8;
    push("copy", { i, text: p.text, role: s.role, addr: hex(s.addr), note: p.note });
  });
  // Epilogue.
  if (prot.canary) {
    const c = slot("canary");
    const ok = c.value === CANARY;
    push("check", { ok: ok ? 1 : 0, found: c.value, want: CANARY });
    if (!ok) {
      st.end = os === "linux" ? "*** stack smashing detected ***: terminated" : "0xC0000409 STATUS_STACK_BUFFER_OVERRUN";
      push("abort", { end: st.end });
      push("done", { result: "stopped" });
      return steps;
    }
  }
  const ret = slot("ret").value;
  st.rip = ret;
  st.rsp = slot("ret").addr + 8;
  push("ret", { to: ret });
  if (ret === hex(retToMain)) {
    st.rip = "main";
    st.out = "Hello, alice";
    push("returned", {});
    push("done", { result: "normal" });
    return steps;
  }
  const target = parseInt(ret, 16);
  const onStack = st.slots.some((s) => target >= s.addr && target < s.addr + 8);
  if (!onStack) {
    // ASLR: the stack moved; the guessed address is not mapped in this run.
    st.end = fault;
    push("fault", { why: "unmapped", va: ret, err: "0x14" });
    push("done", { result: "stopped" });
    return steps;
  }
  if (prot.nx) {
    st.end = fault;
    push("fault", { why: "nx", va: ret, err: "0x15" });
    push("done", { result: "stopped" });
    return steps;
  }
  st.rip = "attacker code";
  push("hijack", { va: ret });
  push("done", { result: "hijacked" });
  return steps;
}
