/**
 * Inside an SSD: the flash translation layer (FTL) (Silberschatz §11.1.2; Agrawal et al., “Design tradeoffs
 * for SSD performance”, USENIX ATC 2008).
 *
 * The flash: 5 erase blocks of 4 pages (4 KiB each) — tiny, so every page can be seen. The host may use
 * 12 logical blocks (LBA 0–11); the other 8 pages are over-provisioning, space the host never sees.
 * NAND rules: a page can be written (programmed) only when it is erased, and erasing works only on a whole
 * block. So the FTL never writes in place: it writes the new data to a free page, points the LBA there in its
 * mapping table, and marks the old page invalid.
 * Garbage collection (GC): before opening a new block, if only one free block is left (the reserve), the FTL
 * takes the full block with the fewest valid pages (greedy), copies its valid pages to the free block, and
 * erases it. Wear levelling (dynamic): a new block is always the free block with the fewest erases.
 * TRIM: when a file is deleted, the OS can tell the SSD which LBAs are no longer used; their pages become
 * invalid at once, so GC need not copy them.
 * Times (typical TLC NAND): read a page 50 µs, program a page 500 µs, erase a block 3 ms; one plane, one at
 * a time (a real SSD works on many dies in parallel).
 */

export const BLOCKS = 5;
export const PAGES = 4;
export const LBAS = 12;
export const NAND_US = { read: 50, program: 500, erase: 3000 } as const;

export type FileId = "A" | "B" | "C";
export const FILES: Record<FileId, number[]> = { A: [0, 1, 2, 3], B: [4, 5, 6, 7], C: [8, 9, 10, 11] };
export const fileOf = (lba: number): FileId => (lba < 4 ? "A" : lba < 8 ? "B" : "C");

export type HostCmd = { op: "write"; lbas: number[]; label: string } | { op: "delete"; file: FileId; label: string };
/** The workload: files A and B are written at the same time (their pages mix in the same blocks). */
export const WORKLOAD: HostCmd[] = [
  { op: "write", lbas: [0, 4, 1, 5, 2, 6, 3, 7], label: "writeAB" },
  { op: "write", lbas: [8, 9, 10, 11], label: "writeC" },
  { op: "delete", file: "B", label: "deleteB" },
  { op: "write", lbas: [0, 1, 2, 3], label: "updateA" },
  { op: "write", lbas: [8, 9, 10, 11], label: "updateC" },
  { op: "write", lbas: [0, 1, 2, 3], label: "updateA2" },
];

export type PageState = "free" | "valid" | "invalid";
export interface Page {
  state: PageState;
  lba: number | null;
  /** How many times this LBA's data had been written when this copy was made (v1, v2 …). */
  ver: number;
}
export interface Block {
  pages: Page[];
  erases: number;
}
export interface SsdState {
  blocks: Block[];
  /** The FTL's mapping table: LBA → physical page (block × 4 + page), or null. */
  map: Array<number | null>;
  open: number | null;
  /** Next page to write in the open block. */
  next: number;
  hostWrites: number;
  nandWrites: number;
  copies: number;
  erases: number;
  t: number;
  /** LBAs the file system uses (deleted files are gone from here at once). */
  used: number[];
}
export type SsdKind = "start" | "cmd" | "write" | "trim" | "deleteNoTrim" | "gcStart" | "copy" | "erase" | "open" | "done";
export interface SsdStep {
  kind: SsdKind;
  data: Record<string, string | number>;
  /** Physical pages touched in this step. */
  pages: number[];
  state: SsdState;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
export const where = (p: number) => ({ b: Math.floor(p / PAGES), p: p % PAGES });

export function runSsd(trim: boolean, work: HostCmd[] = WORKLOAD): SsdStep[] {
  const st: SsdState = {
    blocks: Array.from({ length: BLOCKS }, () => ({ pages: Array.from({ length: PAGES }, () => ({ state: "free" as PageState, lba: null, ver: 0 })), erases: 0 })),
    map: Array.from({ length: LBAS }, () => null),
    open: null,
    next: 0,
    hostWrites: 0,
    nandWrites: 0,
    copies: 0,
    erases: 0,
    t: 0,
    used: [],
  };
  const ver: number[] = Array.from({ length: LBAS }, () => 0);
  const steps: SsdStep[] = [];
  const push = (kind: SsdKind, data: Record<string, string | number> = {}, pages: number[] = []) => steps.push({ kind, data, pages, state: clone(st) });
  const isFree = (b: number) => b !== st.open && st.blocks[b].pages.every((p) => p.state === "free");
  const freeBlocks = () => st.blocks.map((_, b) => b).filter(isFree);
  const valid = (b: number) => st.blocks[b].pages.filter((p) => p.state === "valid").length;
  /** Dynamic wear levelling: the free block with the fewest erases (then the lowest number). */
  const pickFree = () => freeBlocks().sort((a, b) => st.blocks[a].erases - st.blocks[b].erases || a - b)[0];
  const program = (lba: number, v: number) => {
    const b = st.open!;
    const p = st.next;
    st.blocks[b].pages[p] = { state: "valid", lba, ver: v };
    st.next++;
    st.nandWrites++;
    st.t += NAND_US.program;
    return b * PAGES + p;
  };
  const invalidate = (phys: number | null) => {
    if (phys === null) return;
    const { b, p } = where(phys);
    st.blocks[b].pages[p].state = "invalid";
  };
  /** Make sure the open block has room; open a new one (after GC if needed). */
  const room = () => {
    if (st.open !== null && st.next < PAGES) return;
    st.open = null;
    while (freeBlocks().length <= 1) {
      // Garbage collection: the full block with the fewest valid pages; a tie goes to the fewest erases.
      const cands = st.blocks.map((_, b) => b).filter((b) => !isFree(b));
      const victim = cands.sort((a, b) => valid(a) - valid(b) || st.blocks[a].erases - st.blocks[b].erases || a - b)[0];
      const dest = pickFree();
      push("gcStart", { victim, valid: valid(victim), invalid: PAGES - valid(victim), dest, free: freeBlocks().length });
      st.open = dest;
      st.next = 0;
      for (let p = 0; p < PAGES; p++) {
        const pg = st.blocks[victim].pages[p];
        if (pg.state !== "valid") continue;
        const lba = pg.lba!;
        st.t += NAND_US.read;
        const to = program(lba, pg.ver);
        st.copies++;
        invalidate(victim * PAGES + p);
        st.map[lba] = to;
        push("copy", { lba, from: `B${victim}·${p}`, to: `B${dest}·${where(to).p}`, file: fileOf(lba), ver: pg.ver, live: st.used.includes(lba) ? 1 : 0 }, [victim * PAGES + p, to]);
      }
      st.blocks[victim].pages = Array.from({ length: PAGES }, () => ({ state: "free" as PageState, lba: null, ver: 0 }));
      st.blocks[victim].erases++;
      st.erases++;
      st.t += NAND_US.erase;
      push("erase", { b: victim, n: st.blocks[victim].erases }, Array.from({ length: PAGES }, (_, p) => victim * PAGES + p));
      if (st.next < PAGES) return;
      st.open = null;
    }
    const b = pickFree();
    st.open = b;
    st.next = 0;
    push("open", { b, erases: st.blocks[b].erases, free: freeBlocks().length });
  };

  push("start", { blocks: BLOCKS, pages: PAGES, lbas: LBAS, trim: trim ? 1 : 0 });
  for (const cmd of work) {
    if (cmd.op === "write") {
      push("cmd", { label: cmd.label, n: cmd.lbas.length });
      for (const lba of cmd.lbas) {
        if (!st.used.includes(lba)) st.used.push(lba);
        room();
        const old = st.map[lba];
        ver[lba]++;
        const to = program(lba, ver[lba]);
        invalidate(old);
        st.map[lba] = to;
        st.hostWrites++;
        push("write", { lba, file: fileOf(lba), ver: ver[lba], to: `B${where(to).b}·${where(to).p}`, old: old === null ? "" : `B${where(old).b}·${where(old).p}` }, old === null ? [to] : [to, old]);
      }
    } else {
      const lbas = FILES[cmd.file];
      st.used = st.used.filter((x) => !lbas.includes(x));
      if (trim) {
        const pages = lbas.map((l) => st.map[l]).filter((x): x is number => x !== null);
        for (const p of pages) invalidate(p);
        for (const l of lbas) st.map[l] = null;
        push("trim", { file: cmd.file, from: lbas[0], to: lbas[lbas.length - 1], n: pages.length }, pages);
      } else {
        push("deleteNoTrim", { file: cmd.file, from: lbas[0], to: lbas[lbas.length - 1] }, lbas.map((l) => st.map[l]).filter((x): x is number => x !== null));
      }
    }
  }
  push("done", { host: st.hostWrites, nand: st.nandWrites, copies: st.copies, erases: st.erases, t: st.t });
  return steps;
}

/** Write amplification = pages written to flash ÷ pages the host asked to write. */
export const writeAmp = (s: SsdState) => (s.hostWrites ? s.nandWrites / s.hostWrites : 0);
