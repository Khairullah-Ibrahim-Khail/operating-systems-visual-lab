/**
 * Segmentation (Silberschatz §9.x) and segmentation with paging on 32-bit x86 (IA-32).
 *
 * textbook  Pure segmentation, exactly the textbook example: a segment table with five segments
 *           (base, limit); the logical address is (segment s, offset d). The table is read on every
 *           access, as in the textbook figure. (2, 53) → 4353, (3, 852) → 4052, (0, 1222) → trap.
 *
 * linux / windows   IA-32: logical address = selector : offset. The selector picks a descriptor in the
 *           GDT; base + offset = linear address; paging turns the linear address into a physical one.
 *           Real behaviour that the lab shows:
 *           - The CPU reads the GDT only when a segment register is LOADED; it keeps base and limit in
 *             the register's hidden part, so later accesses use that copy (Intel SDM Vol. 3A §3.4.3).
 *           - Both systems use flat code/data segments (base 0, limit 4 GiB).
 *           - Linux: user DS = 0x7B (GDT entry 15, RPL 3). glibc puts a TLS descriptor in GDT entry 6
 *             with set_thread_area and loads it into GS; %gs:0 holds the thread pointer.
 *             Paging here: a kernel built without PAE (two levels, 10 | 10 | 12).
 *           - Windows: user DS = 0x23 (GDT entry 4), FS = 0x3B (GDT entry 7) whose base is the current
 *             thread's TEB; fs:[0x18] is the TEB's Self pointer. Paging: PAE (Windows 8 and later
 *             require it): three levels, 2 | 9 | 9 | 12, 8-byte entries.
 *           Base addresses of the TLS block and TEB, table and frame addresses are EXAMPLES.
 *
 * There is no TLB here: every access walks the page tables, to show the full path.
 */

export type SegScenario = "textbook" | "linux" | "windows";
export const SEG_SCENARIOS: SegScenario[] = ["textbook", "linux", "windows"];

export const SG_NS = { cpu: 1, read: 62.5, access: 62.5, trap: 400 } as const;

export interface Region {
  start: number;
  size: number;
  kind: "os" | "segment" | "tables" | "pages" | null;
  label: string;
  /** Segment number (textbook) for colouring. */
  seg?: number;
}

export interface Descriptor {
  /** Segment number (textbook) or GDT index (IA-32). */
  index: number;
  name: string;
  base: number;
  /** Largest valid offset. */
  limit: number;
}

export interface SgLookup {
  /** load = a segment register is loaded (GDT read); access = a memory access through it. */
  op: "load" | "access";
  /** "s=2" (textbook) or a segment register name. */
  seg: string;
  /** Textbook segment number, or the selector value. */
  selector: number;
  offset: number;
  /** The instruction, for the IA-32 scenarios. */
  instr?: string;
}

export interface SgScenarioDef {
  id: SegScenario;
  memSize: number;
  regions: Region[];
  /** Where the segment table / GDT starts in RAM, and how many entries it has. */
  tableBase: number;
  tableLen: number;
  descriptors: Descriptor[];
  lookups: SgLookup[];
  /** IA-32 only: the paging structures and frames. */
  paging?: { levels: "2" | "pae"; cr3: number; tables: Record<string, number>; frames: Record<number, number> };
}

const KB = 1024;
const MB = 1024 * 1024;

export const SEG_DEFS: Record<SegScenario, SgScenarioDef> = {
  textbook: {
    id: "textbook",
    memSize: 7000,
    tableBase: 1000,
    tableLen: 5,
    descriptors: [
      { index: 0, name: "subroutine", base: 1400, limit: 999 },
      { index: 1, name: "sqrt", base: 6300, limit: 399 },
      { index: 2, name: "main program", base: 4300, limit: 399 },
      { index: 3, name: "stack", base: 3200, limit: 1099 },
      { index: 4, name: "symbol table", base: 4700, limit: 999 },
    ],
    regions: [
      { start: 0, size: 1400, kind: "os", label: "OS" },
      { start: 1400, size: 1000, kind: "segment", label: "segment 0", seg: 0 },
      { start: 2400, size: 800, kind: null, label: "hole" },
      { start: 3200, size: 1100, kind: "segment", label: "segment 3", seg: 3 },
      { start: 4300, size: 400, kind: "segment", label: "segment 2", seg: 2 },
      { start: 4700, size: 1000, kind: "segment", label: "segment 4", seg: 4 },
      { start: 5700, size: 600, kind: null, label: "hole" },
      { start: 6300, size: 400, kind: "segment", label: "segment 1", seg: 1 },
      { start: 6700, size: 300, kind: null, label: "hole" },
    ],
    lookups: [
      { op: "access", seg: "s=2", selector: 2, offset: 53 },
      { op: "access", seg: "s=3", selector: 3, offset: 852 },
      { op: "access", seg: "s=0", selector: 0, offset: 1222 },
    ],
  },
  linux: {
    id: "linux",
    memSize: 16 * MB,
    tableBase: 0xa10000,
    tableLen: 32,
    descriptors: [
      { index: 15, name: "user data (flat)", base: 0, limit: 0xffffffff },
      { index: 6, name: "TLS (glibc)", base: 0xb7d856c0, limit: 0xffffffff },
    ],
    regions: [
      { start: 0, size: 4 * MB, kind: "os", label: "kernel" },
      { start: 4 * MB, size: 6 * MB, kind: null, label: "free" },
      { start: 10 * MB, size: 2 * MB, kind: "tables", label: "GDT, page tables" },
      { start: 12 * MB, size: 3 * MB, kind: "pages", label: "process pages" },
      { start: 15 * MB, size: 1 * MB, kind: null, label: "free" },
    ],
    lookups: [
      { op: "load", seg: "DS", selector: 0x7b, offset: 0, instr: "kernel returns to the program: pop ds" },
      { op: "access", seg: "DS", selector: 0x7b, offset: 0x0804a010, instr: "mov eax, [0x0804A010]" },
      { op: "access", seg: "DS", selector: 0x7b, offset: 0x0804b200, instr: "mov eax, [0x0804B200]" },
      { op: "load", seg: "GS", selector: 0x33, offset: 0, instr: "glibc sets up TLS: mov gs, ax" },
      { op: "access", seg: "GS", selector: 0x33, offset: 0x0, instr: "mov eax, gs:[0x0]" },
    ],
    paging: {
      levels: "2",
      cr3: 0xb0c000,
      tables: { "pt:0x020": 0xb21000, "pt:0x2DF": 0xb22000 },
      frames: { 0x0804a: 0xd3f, 0x0804b: 0xd40, 0xb7d85: 0xe11 },
    },
  },
  windows: {
    id: "windows",
    memSize: 16 * MB,
    tableBase: 0xa10000,
    tableLen: 128,
    descriptors: [
      { index: 4, name: "user data (flat)", base: 0, limit: 0xffffffff },
      { index: 7, name: "TEB", base: 0x7ffdf000, limit: 0xfff },
    ],
    regions: [
      { start: 0, size: 4 * MB, kind: "os", label: "kernel" },
      { start: 4 * MB, size: 6 * MB, kind: null, label: "free" },
      { start: 10 * MB, size: 2 * MB, kind: "tables", label: "GDT, page tables" },
      { start: 12 * MB, size: 3 * MB, kind: "pages", label: "process pages" },
      { start: 15 * MB, size: 1 * MB, kind: null, label: "free" },
    ],
    lookups: [
      { op: "load", seg: "DS", selector: 0x23, offset: 0, instr: "kernel returns to the program: DS = 0x23" },
      { op: "access", seg: "DS", selector: 0x23, offset: 0x0040a010, instr: "mov eax, [0x0040A010]" },
      { op: "access", seg: "DS", selector: 0x23, offset: 0x0040b200, instr: "mov eax, [0x0040B200]" },
      { op: "load", seg: "FS", selector: 0x3b, offset: 0, instr: "kernel returns to the program: FS = 0x3B" },
      { op: "access", seg: "FS", selector: 0x3b, offset: 0x18, instr: "mov eax, fs:[0x18]" },
    ],
    paging: {
      levels: "pae",
      cr3: 0xb00020,
      tables: { "pd:0": 0xb01000, "pd:1": 0xb02000, "pt:0:2": 0xb03000, "pt:1:511": 0xb04000 },
      frames: { 0x0040a: 0xd3f, 0x0040b: 0xd40, 0x7ffdf: 0xe20 },
    },
  },
};

export type SgKind = "split" | "tableCheck" | "readDesc" | "cached" | "limit" | "add" | "walk" | "access" | "trap" | "done";

export interface SgStep {
  kind: SgKind;
  lookup: number;
  seg: string;
  selector: number;
  /** IA-32 selector fields. */
  sel: { index: number; ti: number; rpl: number } | null;
  offset: number;
  desc: Descriptor | null;
  /** Did the limit / table check pass? */
  ok: boolean | null;
  /** Physical address of the table entry read in this step. */
  readAddr: number | null;
  /** Paging: which level and entry. */
  walk: { level: string; index: number; holds: string } | null;
  linear: number | null;
  physical: number | null;
  ns: number;
  t: number;
}

const hx = (v: number, w: number) => `0x${v.toString(16).toUpperCase().padStart(w, "0")}`;

export function decodeSelector(sel: number) {
  return { index: sel >> 3, ti: (sel >> 2) & 1, rpl: sel & 3 };
}

export function runSegmentation(id: SegScenario): SgStep[] {
  const def = SEG_DEFS[id];
  const steps: SgStep[] = [];
  let t = 0;
  /** Segment registers already loaded (IA-32): their hidden base/limit copy. */
  const loaded = new Map<string, Descriptor>();

  def.lookups.forEach((lk, li) => {
    const ia32 = id !== "textbook";
    const sel = ia32 ? decodeSelector(lk.selector) : null;
    let desc: Descriptor | null = null;
    const push = (kind: SgKind, ns: number, x: Partial<Pick<SgStep, "ok" | "readAddr" | "walk" | "linear" | "physical">> = {}) => {
      t += ns;
      steps.push({
        kind,
        lookup: li,
        seg: lk.seg,
        selector: lk.selector,
        sel,
        offset: lk.offset,
        desc,
        ok: x.ok ?? null,
        readAddr: x.readAddr ?? null,
        walk: x.walk ?? null,
        linear: x.linear ?? null,
        physical: x.physical ?? null,
        ns,
        t,
      });
    };

    push("split", SG_NS.cpu);
    const index = ia32 ? sel!.index : lk.selector;
    if (!ia32 || lk.op === "load") {
      // Textbook: s < STLR. IA-32: index × 8 + 7 ≤ GDTR limit.
      const inTable = index < def.tableLen;
      push("tableCheck", SG_NS.cpu, { ok: inTable });
      if (!inTable) {
        push("trap", SG_NS.trap, { ok: false });
        return;
      }
      desc = def.descriptors.find((d) => d.index === index)!;
      push("readDesc", SG_NS.read, { readAddr: def.tableBase + index * 8 });
      if (lk.op === "load") {
        // The descriptor now sits in the register's hidden part; no memory access yet.
        loaded.set(lk.seg, desc);
        return;
      }
    } else {
      const held = loaded.get(lk.seg);
      if (!held) throw new Error(`${lk.seg} used before it was loaded`);
      desc = held;
      push("cached", 0);
    }
    const inLimit = lk.offset <= desc.limit;
    push("limit", SG_NS.cpu, { ok: inLimit });
    if (!inLimit) {
      push("trap", SG_NS.trap, { ok: false });
      return;
    }
    const addr = (desc.base + lk.offset) >>> 0;
    if (!ia32) {
      push("add", SG_NS.cpu, { physical: addr });
      push("access", SG_NS.access, { physical: addr });
      return;
    }
    push("add", SG_NS.cpu, { linear: addr });
    // Paging.
    const pg = def.paging!;
    const page = addr >>> 12;
    const frame = pg.frames[page];
    if (frame === undefined) throw new Error(`no frame for page ${hx(page, 5)}`);
    if (pg.levels === "2") {
      const pde = addr >>> 22;
      const pte = (addr >>> 12) & 0x3ff;
      const ptAt = pg.tables[`pt:${hx(pde, 3)}`];
      push("walk", SG_NS.read, { linear: addr, readAddr: pg.cr3 + pde * 4, walk: { level: "PDE", index: pde, holds: `page table @${hx(ptAt, 6)}` } });
      push("walk", SG_NS.read, { linear: addr, readAddr: ptAt + pte * 4, walk: { level: "PTE", index: pte, holds: `frame ${hx(frame, 3)}` } });
    } else {
      const pdpt = addr >>> 30;
      const pd = (addr >>> 21) & 0x1ff;
      const pt = (addr >>> 12) & 0x1ff;
      const pdAt = pg.tables[`pd:${pdpt}`];
      const ptAt = pg.tables[`pt:${pdpt}:${pd}`];
      push("walk", SG_NS.read, { linear: addr, readAddr: pg.cr3 + pdpt * 8, walk: { level: "PDPTE", index: pdpt, holds: `page directory @${hx(pdAt, 6)}` } });
      push("walk", SG_NS.read, { linear: addr, readAddr: pdAt + pd * 8, walk: { level: "PDE", index: pd, holds: `page table @${hx(ptAt, 6)}` } });
      push("walk", SG_NS.read, { linear: addr, readAddr: ptAt + pt * 8, walk: { level: "PTE", index: pt, holds: `frame ${hx(frame, 3)}` } });
    }
    const physical = frame * 4096 + (addr & 0xfff);
    push("access", SG_NS.access, { linear: addr, physical });
  });
  steps.push({ kind: "done", lookup: def.lookups.length, seg: "", selector: 0, sel: null, offset: 0, desc: null, ok: null, readAddr: null, walk: null, linear: null, physical: null, ns: 0, t });
  return steps;
}

export const memLabel = (id: SegScenario, a: number) => (id === "textbook" ? String(a) : `${a / MB} MiB`);
export { KB, MB };
