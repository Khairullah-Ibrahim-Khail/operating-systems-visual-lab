/**
 * How a file system places a file's blocks on the disk, and how it finds free blocks.
 *
 * Allocation methods (Silberschatz ch. 14.4):
 *   contiguous — a file is one run of blocks (start, length); block i is start + i.
 *   linked     — every block keeps a pointer to the next one; the directory keeps the first and
 *                the last. To reach block i the kernel must read blocks 0 … i.
 *   fat        — the pointers live in one table (the File Allocation Table, kept in RAM);
 *                fat[b] = next block, or EOF. Block i costs i table lookups in RAM and one disk read.
 *   indexed    — every file has an index block listing its blocks; block i costs two reads
 *                (the index block, then the data block).
 *
 * Free-space management (ch. 14.5):
 *   bitmap — one bit per block, kept in RAM; finding a free block is a scan of the bits.
 *   list   — the free blocks are chained: each free block holds the number of the next free block,
 *            and the superblock holds the first. Taking a block means reading it to learn the next
 *            head; freeing a block means writing the old head into it.
 *
 * Blocks 0 and 1 belong to the file system (block 0: superblock + directory; block 1: the FAT, or
 * the bitmap). One step = one thing the file system does; every step records the full state.
 */

export type AllocMethod = "contiguous" | "linked" | "fat" | "indexed";
export type FreeMethod = "bitmap" | "list";
export const EOF = -1;
export const RESERVED = 2;

export interface AllocFile {
  name: string;
  /** The file's data blocks in order. */
  blocks: number[];
  /** Indexed allocation: the index block. */
  index: number | null;
}
export interface AllocState {
  n: number;
  /** Who owns each block: a file name, "fs" for the file system's own blocks, or null if free. */
  owner: Array<string | null>;
  /** What each used block holds. */
  kind: Array<"fs" | "data" | "index" | "free">;
  /** linked: the pointer stored at the end of each data block; list: the free-list pointer inside each free block. */
  next: number[];
  /** FAT (RAM copy): fat[b] = next block, EOF, or 0 = free. */
  fat: number[];
  /** Free list head (in the superblock). */
  freeHead: number;
  files: AllocFile[];
}

export type AllocKind =
  | "op"
  | "lookup"
  | "scanBitmap"
  | "takeHead"
  | "take"
  | "noSpace"
  | "writePointer"
  | "writeFat"
  | "writeIndex"
  | "readPointer"
  | "readFat"
  | "readIndex"
  | "readData"
  | "release"
  | "pushFree"
  | "done";

export interface AllocStep {
  kind: AllocKind;
  /** Disk block read or written in this step (null = work in RAM only). */
  block: number | null;
  io: "read" | "write" | null;
  file?: string;
  data: Record<string, string | number>;
  state: AllocState;
}

export type AllocOp = { op: "create"; name: string; blocks: number } | { op: "delete"; name: string } | { op: "read"; name: string; i: number };

export interface AllocSetup {
  n: number;
  method: AllocMethod;
  free: FreeMethod;
  /** Blocks kept by the file system at the start of the disk (default 2). Textbook figures use 0. */
  reserved?: number;
  /** Files that already exist, with their exact blocks (for textbook figures). */
  preset?: Array<{ name: string; blocks: number[]; index?: number }>;
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Free runs of a bitmap as (start, count) pairs: the "counting" form of the same free set. */
export function freeRuns(owner: Array<string | null>): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  for (let b = 0; b < owner.length; b++) {
    if (owner[b] !== null) continue;
    if (runs.length && runs[runs.length - 1][0] + runs[runs.length - 1][1] === b) runs[runs.length - 1][1]++;
    else runs.push([b, 1]);
  }
  return runs;
}
/** The bitmap as text, Silberschatz style: 1 = free, 0 = allocated. */
export const bitmapText = (owner: Array<string | null>) => owner.map((o) => (o === null ? "1" : "0")).join("");

export function initAlloc(setup: AllocSetup): AllocState {
  const n = setup.n;
  const R = setup.reserved ?? RESERVED;
  const st: AllocState = {
    n,
    owner: Array.from({ length: n }, (_, b) => (b < R ? "fs" : null)),
    kind: Array.from({ length: n }, (_, b) => (b < R ? "fs" : "free")),
    next: Array(n).fill(EOF),
    fat: Array(n).fill(0),
    freeHead: EOF,
    files: [],
  };
  for (const f of setup.preset ?? []) {
    for (const [i, b] of f.blocks.entries()) {
      st.owner[b] = f.name;
      st.kind[b] = "data";
      const nx = i + 1 < f.blocks.length ? f.blocks[i + 1] : EOF;
      if (setup.method === "linked") st.next[b] = nx;
      if (setup.method === "fat") st.fat[b] = nx;
    }
    if (f.index !== undefined) {
      st.owner[f.index] = f.name;
      st.kind[f.index] = "index";
    }
    st.files.push({ name: f.name, blocks: [...f.blocks], index: f.index ?? null });
  }
  // The free list chains the free blocks in increasing order.
  const free = st.owner.map((o, b) => (o === null ? b : -1)).filter((b) => b >= 0);
  st.freeHead = free.length ? free[0] : EOF;
  free.forEach((b, i) => (st.next[b] = i + 1 < free.length ? free[i + 1] : EOF));
  if (setup.free === "bitmap") for (const b of free) st.next[b] = EOF;
  return st;
}

export function runAlloc(setup: AllocSetup, script: AllocOp[]): AllocStep[] {
  const st = initAlloc(setup);
  const steps: AllocStep[] = [];
  const push = (kind: AllocKind, block: number | null, io: AllocStep["io"], data: Record<string, string | number> = {}, file?: string) =>
    steps.push({ kind, block, io, file, data, state: copy(st) });
  const list = setup.free === "list" && setup.method !== "contiguous";

  /** Takes one free block for `owner` (bitmap scan in RAM, or the head of the free list). */
  const takeOne = (file: string, kind: "data" | "index", attach: (b: number) => void): number | null => {
    let b: number;
    if (list) {
      if (st.freeHead === EOF) return null;
      b = st.freeHead;
      // The new head is stored inside the block itself: the file system must read it.
      st.freeHead = st.next[b];
      st.next[b] = EOF;
      st.owner[b] = file;
      st.kind[b] = kind;
      attach(b);
      push("takeHead", b, "read", { block: b, head: st.freeHead }, file);
      return b;
    } else {
      b = st.owner.findIndex((o) => o === null);
      if (b < 0) return null;
      push("scanBitmap", null, null, { block: b }, file);
    }
    st.owner[b] = file;
    st.kind[b] = kind;
    attach(b);
    return b;
  };
  const freeBlocks = () => st.owner.filter((o) => o === null).length;

  for (const o of script) {
    push("op", null, null, { op: o.op, name: o.name, ...(o.op === "create" ? { blocks: o.blocks } : o.op === "read" ? { i: o.i } : {}) });
    if (o.op === "create") {
      if (setup.method === "contiguous") {
        // First fit: the first run of free blocks that is long enough.
        const runs = freeRuns(st.owner);
        const run = runs.find(([, c]) => c >= o.blocks);
        if (!run) {
          const largest = runs.reduce((m, [, c]) => Math.max(m, c), 0);
          push("noSpace", null, null, { name: o.name, need: o.blocks, free: freeBlocks(), largest });
          continue;
        }
        const blocks = Array.from({ length: o.blocks }, (_, i) => run[0] + i);
        for (const b of blocks) {
          st.owner[b] = o.name;
          st.kind[b] = "data";
        }
        st.files.push({ name: o.name, blocks, index: null });
        push("take", null, null, { name: o.name, start: run[0], length: o.blocks, holes: runs.length }, o.name);
      } else {
        if (freeBlocks() < o.blocks + (setup.method === "indexed" ? 1 : 0)) {
          push("noSpace", null, null, { name: o.name, need: o.blocks, free: freeBlocks(), largest: 0 });
          continue;
        }
        const f: AllocFile = { name: o.name, blocks: [], index: null };
        st.files.push(f);
        if (setup.method === "indexed") {
          takeOne(o.name, "index", (b) => (f.index = b));
          push("take", null, null, { name: o.name, block: f.index!, role: "index" }, o.name);
        }
        for (let i = 0; i < o.blocks; i++) {
          const prev = f.blocks[f.blocks.length - 1];
          const b = takeOne(o.name, "data", (x) => f.blocks.push(x))!;
          push("take", null, null, { name: o.name, block: b, i, role: "data" }, o.name);
          if (setup.method === "linked" && prev !== undefined) {
            st.next[prev] = b;
            // The pointer sits in the last bytes of the data block and is written together with it.
            push("writePointer", null, null, { from: prev, to: b }, o.name);
          }
          if (setup.method === "fat") {
            if (prev !== undefined) st.fat[prev] = b;
            st.fat[b] = EOF;
            push("writeFat", null, null, { from: prev ?? -1, to: b }, o.name);
          }
        }
        if (setup.method === "linked") push("writePointer", null, null, { from: f.blocks[f.blocks.length - 1], to: EOF }, o.name);
        if (setup.method === "indexed") push("writeIndex", f.index!, "write", { block: f.index!, list: f.blocks.join(", ") }, o.name);
      }
    } else if (o.op === "read") {
      const f = st.files.find((x) => x.name === o.name);
      push("lookup", 0, "read", { name: o.name, start: f ? f.blocks[0] : -1, ...(f && f.index !== null ? { index: f.index } : {}) }, o.name);
      if (!f || o.i >= f.blocks.length) continue;
      let reads = 1; // the directory block
      let ram = 0;
      if (setup.method === "contiguous") {
        // start + i: one computation, one read.
      } else if (setup.method === "linked") {
        // Follow the chain: every block before i must be read for its pointer.
        let b = f.blocks[0];
        for (let k = 0; k < o.i; k++) {
          reads++;
          push("readPointer", b, "read", { k, block: b, next: st.next[b] }, o.name);
          b = st.next[b];
        }
      } else if (setup.method === "fat") {
        let b = f.blocks[0];
        for (let k = 0; k < o.i; k++) {
          ram++;
          push("readFat", null, null, { k, block: b, next: st.fat[b] }, o.name);
          b = st.fat[b];
        }
      } else {
        reads++;
        push("readIndex", f.index, "read", { block: f.index!, slot: o.i, target: f.blocks[o.i] }, o.name);
      }
      reads++;
      push("readData", f.blocks[o.i], "read", { i: o.i, block: f.blocks[o.i], reads, ram }, o.name);
    } else {
      const f = st.files.find((x) => x.name === o.name);
      if (!f) continue;
      const all = [...(f.index !== null ? [f.index] : []), ...f.blocks];
      for (const b of all) {
        st.owner[b] = null;
        st.kind[b] = "free";
        st.fat[b] = 0;
        if (f.index === b) f.index = null;
        else f.blocks = f.blocks.filter((x) => x !== b);
        if (list) {
          // Push on the free list: write the old head into the block, the block becomes the head.
          st.next[b] = st.freeHead;
          st.freeHead = b;
          push("pushFree", b, "write", { block: b, next: st.next[b] }, o.name);
        } else st.next[b] = EOF;
      }
      st.files = st.files.filter((x) => x !== f);
      push("release", null, null, { name: o.name, blocks: all.join(", "), n: all.length }, o.name);
    }
  }
  push("done", null, null, { free: freeBlocks() });
  return steps;
}

/** Disk reads to reach data block i (directory block not counted), per method — for comparisons. */
export function readsToBlock(method: AllocMethod, i: number): number {
  return method === "linked" ? i + 1 : method === "indexed" ? 2 : 1;
}
