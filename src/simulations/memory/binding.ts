/**
 * Where addresses come from and how they are checked.
 *
 * Binding: one variable (`counter`) followed from the compiler to the running program.
 * Protection: base/limit registers (contiguous allocation) and page permissions (paging).
 * Segmentation: an IA-32 selector:offset through the GDT, and what is left of segments in x86-64.
 * Swapping: whole processes moved to the backing store, versus paging.
 */
export type BindOs = "linux" | "windows";

export interface BindStage {
  stage: "compile" | "link" | "load" | "run";
  tool: string;
  /** How `counter` is addressed at this stage. */
  address: string;
  detail: string;
}

/** The address of `counter` at each stage; the strings are what the real tools show. */
export function bindingStages(os: BindOs): BindStage[] {
  return os === "linux"
    ? [
        {
          stage: "compile",
          tool: "gcc -c app.c → app.o",
          address: "counter+0 (unknown)",
          detail: "R_X86_64_PC32 relocation against counter",
        },
        {
          stage: "link",
          tool: "ld → app (PIE)",
          address: "0x4010 (offset in the image)",
          detail:
            "code uses RIP-relative addressing: counter is 0x2f8e bytes after the instruction",
        },
        {
          stage: "load",
          tool: "kernel + ld.so (ASLR)",
          address: "0x555555558010",
          detail:
            "image mapped at a random base 0x555555554000; ld.so applies R_X86_64_RELATIVE fix-ups to pointers in data",
        },
        {
          stage: "run",
          tool: "CPU + MMU",
          address: "VA 0x555555558010 → PA 0x1a3f010",
          detail: "the MMU translates every access through the page tables",
        },
      ]
    : [
        {
          stage: "compile",
          tool: "cl /c app.c → app.obj",
          address: "counter+0 (unknown)",
          detail: "IMAGE_REL_AMD64_REL32 relocation against counter",
        },
        {
          stage: "link",
          tool: "link → app.exe",
          address: "0x140003010 (preferred base 0x140000000)",
          detail:
            "RIP-relative code; absolute pointers listed in the .reloc section",
        },
        {
          stage: "load",
          tool: "Windows loader (ASLR)",
          address: "0x7ff6a1b23010",
          detail:
            "image mapped at 0x7ff6a1b20000 instead; the loader applies IMAGE_REL_BASED_DIR64 fix-ups from .reloc",
        },
        {
          stage: "run",
          tool: "CPU + MMU",
          address: "VA 0x7ff6a1b23010 → PA 0x2c41010",
          detail: "the MMU translates every access through the page tables",
        },
      ];
}

export interface ProtStep {
  scheme: "baselimit" | "paging";
  logical: number;
  op: "read" | "write" | "exec";
  /** For paging: the page's permission bits. */
  perm?: { user: boolean; write: boolean; nx: boolean };
  ok: boolean;
  physical: number | null;
  reason: string;
}

export const BASE = 0x30000;
export const LIMIT = 0x8000;

/** Accesses checked by base/limit registers, then by page permissions. */
export function protection(): ProtStep[] {
  const bl = (logical: number, op: ProtStep["op"]): ProtStep => ({
    scheme: "baselimit",
    logical,
    op,
    ok: logical < LIMIT,
    physical: logical < LIMIT ? BASE + logical : null,
    reason: logical < LIMIT ? "inside" : "limit",
  });
  const pg = (
    logical: number,
    op: ProtStep["op"],
    perm: ProtStep["perm"],
    frame: number,
  ): ProtStep => {
    const reason = !perm!.user
      ? "kernel"
      : op === "write" && !perm!.write
        ? "readonly"
        : op === "exec" && perm!.nx
          ? "nx"
          : "ok";
    return {
      scheme: "paging",
      logical,
      op,
      perm,
      ok: reason === "ok",
      physical: reason === "ok" ? frame * 4096 + (logical % 4096) : null,
      reason,
    };
  };
  return [
    bl(0x1234, "read"),
    bl(0x7ff0, "write"),
    bl(0x9000, "read"),
    pg(0x555555554040, "exec", { user: true, write: false, nx: false }, 0x1a3c),
    pg(
      0x555555554040,
      "write",
      { user: true, write: false, nx: false },
      0x1a3c,
    ),
    pg(0x7ffffffde100, "exec", { user: true, write: true, nx: true }, 0x1a51),
    pg(
      0xffffffff81000000,
      "read",
      { user: false, write: true, nx: false },
      0x1000,
    ),
  ];
}

export interface SegStep {
  kind: "ia32" | "x64";
  instr: string;
  selector: string;
  descriptor: { base: number; limit: number; dpl: number; type: string };
  offset: number;
  linear: number;
  physical: number;
  note: string;
}

export function segmentation(os: BindOs): SegStep[] {
  return [
    {
      kind: "ia32",
      instr: "mov eax, [ds:0x1000]",
      selector: "DS = 0x0023 (GDT index 4, RPL 3)",
      descriptor: {
        base: 0x00000000,
        limit: 0xfffff,
        dpl: 3,
        type: "data, read/write",
      },
      offset: 0x1000,
      linear: 0x1000,
      physical: 0x5b3000,
      note: "flat",
    },
    {
      kind: "ia32",
      instr: "mov eax, [es:0x0200]",
      selector: "ES = 0x002b (GDT index 5)",
      descriptor: {
        base: 0x00400000,
        limit: 0x0ffff,
        dpl: 3,
        type: "data, read/write",
      },
      offset: 0x200,
      linear: 0x400200,
      physical: 0x7c1200,
      note: "based",
    },
    os === "linux"
      ? {
          kind: "x64",
          instr: "mov rax, fs:0x28",
          selector: "FS (base from the FS_BASE MSR)",
          descriptor: {
            base: 0x7ffff7d8a740,
            limit: 0,
            dpl: 3,
            type: "thread-local storage of this thread",
          },
          offset: 0x28,
          linear: 0x7ffff7d8a768,
          physical: 0x2a17768,
          note: "canary",
        }
      : {
          kind: "x64",
          instr: "mov rax, gs:[0x30]",
          selector: "GS (base from the GS_BASE MSR)",
          descriptor: {
            base: 0x000000e1f6a3d000,
            limit: 0,
            dpl: 3,
            type: "TEB of this thread",
          },
          offset: 0x30,
          linear: 0xe1f6a3d030,
          physical: 0x3b0e030,
          note: "teb",
        },
  ];
}

export interface SwapStep {
  event: "start" | "arrive" | "swapOut" | "load" | "swapIn" | "run";
  memory: Array<{
    name: string;
    size: number;
    state: "ready" | "blocked" | "running";
  } | null>;
  backing: string[];
  subject: string;
}

/** Whole-process swapping in a 64 KiB memory with room for three 20 KiB images. */
export function swapping(): SwapStep[] {
  const st: SwapStep[] = [];
  const mem: SwapStep["memory"] = [
    { name: "P1", size: 20, state: "running" },
    { name: "P2", size: 20, state: "blocked" },
    { name: "P3", size: 20, state: "ready" },
  ];
  const back: string[] = [];
  const push = (event: SwapStep["event"], subject: string) =>
    st.push({
      event,
      memory: mem.map((m) => (m ? { ...m } : null)),
      backing: [...back],
      subject,
    });
  push("start", "");
  push("arrive", "P4");
  // The medium-term scheduler swaps out the blocked process to make room.
  back.push("P2");
  mem[1] = null;
  push("swapOut", "P2");
  mem[1] = { name: "P4", size: 20, state: "ready" };
  push("load", "P4");
  // P2's I/O finishes; P1 exits; P2 is swapped back in — at another place, so it needs relocation.
  mem[0] = null;
  back.splice(back.indexOf("P2"), 1);
  mem[0] = { name: "P2", size: 20, state: "ready" };
  push("swapIn", "P2");
  mem[0]!.state = "running";
  push("run", "P2");
  return st;
}
