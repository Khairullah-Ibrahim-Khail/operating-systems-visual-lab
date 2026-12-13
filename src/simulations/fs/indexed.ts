/**
 * Access methods for a file of records (Silberschatz §13.2): sequential, direct, and indexed.
 *
 * products.dat holds 32 records sorted by key (keys 1000, 1005, …, 1155), 4 records per block, in
 * data blocks 20–27. Two index files exist next to it:
 *   one-level index (block 12): the first key of each data block → that block (8 entries);
 *   two-level index (ISAM style): a master block (13) with 2 entries → 2 secondary index blocks
 *     (14, 15), each with 4 entries → the data blocks.
 * A lookup finds the record with a given key:
 *   sequential — read the data blocks from the start, comparing every record, until the key appears;
 *   direct     — the record number follows from the key ((key − 1000) / 5), so read its block at once;
 *   index      — read the index block, binary-search it in RAM, read the one data block;
 *   twoLevel   — read the master block, then one secondary block, then the one data block.
 * Every block read stays in the page cache, so a later lookup may find it in RAM (as in a real kernel).
 * One step = one block read or one search in RAM; every step records the full state.
 */

export type Method = "sequential" | "direct" | "index" | "twoLevel";
export const METHODS: Method[] = ["sequential", "direct", "index", "twoLevel"];

export const RECORDS = 32;
export const PER_BLOCK = 4;
export const DATA0 = 20;
export const INDEX_BLOCK = 12;
export const MASTER_BLOCK = 13;
export const SECONDARY_BLOCKS = [14, 15];
export const keyOf = (i: number) => 1000 + 5 * i;
export const DATA_BLOCKS = Array.from({ length: RECORDS / PER_BLOCK }, (_, i) => DATA0 + i);

export type BlockRole = "data" | "index" | "master" | "secondary";
export const roleOf = (b: number): BlockRole | null =>
  b === INDEX_BLOCK ? "index" : b === MASTER_BLOCK ? "master" : SECONDARY_BLOCKS.includes(b) ? "secondary" : DATA_BLOCKS.includes(b) ? "data" : null;

/** The entries stored in an index block: (first key covered, block it points to). */
export function indexEntries(b: number): Array<{ key: number; to: number }> {
  if (b === INDEX_BLOCK) return DATA_BLOCKS.map((d, i) => ({ key: keyOf(i * PER_BLOCK), to: d }));
  if (b === MASTER_BLOCK) return SECONDARY_BLOCKS.map((s, i) => ({ key: keyOf(i * 4 * PER_BLOCK), to: s }));
  const j = SECONDARY_BLOCKS.indexOf(b);
  if (j < 0) return [];
  return DATA_BLOCKS.slice(j * 4, j * 4 + 4).map((d, i) => ({ key: keyOf((j * 4 + i) * PER_BLOCK), to: d }));
}
/** The keys stored in a data block. */
export const dataKeys = (b: number) => Array.from({ length: PER_BLOCK }, (_, i) => keyOf((b - DATA0) * PER_BLOCK + i));

export interface IdxState {
  /** Blocks in the page cache, in the order they were read. */
  cached: number[];
  /** Totals for the current lookup and for the whole run. */
  diskReads: number;
  ramReads: number;
  compares: number;
  totalDisk: number;
  totalCompares: number;
  key: number | null;
}

export type IdxKind = "lookup" | "compute" | "readBlock" | "searchIndex" | "searchData" | "found";

export interface IdxStep {
  kind: IdxKind;
  block: number | null;
  io: "read" | "cached" | null;
  data: Record<string, string | number>;
  state: IdxState;
}

/**
 * Binary search for the last entry whose key is ≤ the key. Returns the entry and the keys compared,
 * in order. (Standard lower-bound search over a sorted array.)
 */
export function binarySearch(entries: Array<{ key: number; to: number }>, key: number): { at: number; compared: number[] } {
  let lo = 0;
  let hi = entries.length - 1;
  let at = -1;
  const compared: number[] = [];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    compared.push(entries[mid].key);
    if (entries[mid].key <= key) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return { at, compared };
}

export function validateKey(key: number): boolean {
  return Number.isInteger(key) && key >= keyOf(0) && key <= keyOf(RECORDS - 1) && (key - 1000) % 5 === 0;
}

export function runIndexed(method: Method, keys: number[]): IdxStep[] {
  for (const k of keys) if (!validateKey(k)) throw new Error(`no record with key ${k}`);
  const st: IdxState = { cached: [], diskReads: 0, ramReads: 0, compares: 0, totalDisk: 0, totalCompares: 0, key: null };
  const steps: IdxStep[] = [];
  const copy = (): IdxState => ({ ...st, cached: [...st.cached] });
  const push = (kind: IdxKind, block: number | null, io: IdxStep["io"], data: Record<string, string | number> = {}) => steps.push({ kind, block, io, data, state: copy() });
  const read = (b: number) => {
    const io = st.cached.includes(b) ? "cached" : "read";
    if (io === "read") {
      st.cached.push(b);
      st.diskReads++;
      st.totalDisk++;
    } else st.ramReads++;
    push("readBlock", b, io, { role: roleOf(b)! });
  };
  const compare = (n: number) => {
    st.compares += n;
    st.totalCompares += n;
  };
  /** Searches a data block for the key, record by record. Returns true if found. */
  const searchData = (b: number, key: number, from = 0) => {
    const ks = dataKeys(b).slice(from);
    const pos = ks.indexOf(key);
    const n = pos >= 0 ? pos + 1 : ks.length;
    compare(n);
    push("searchData", b, null, { found: pos >= 0 ? 1 : 0, n, last: ks[n - 1] });
    return pos >= 0;
  };
  const searchIndex = (b: number, key: number) => {
    const { at, compared } = binarySearch(indexEntries(b), key);
    compare(compared.length);
    const to = indexEntries(b)[at].to;
    push("searchIndex", b, null, { n: compared.length, compared: compared.join(" "), to, from: indexEntries(b)[at].key });
    return to;
  };

  for (const key of keys) {
    st.key = key;
    st.diskReads = 0;
    st.ramReads = 0;
    st.compares = 0;
    push("lookup", null, null, { key, method });
    if (method === "sequential") {
      for (const b of DATA_BLOCKS) {
        read(b);
        if (searchData(b, key)) break;
      }
    } else if (method === "direct") {
      const rec = (key - 1000) / 5;
      const b = DATA0 + Math.floor(rec / PER_BLOCK);
      push("compute", b, null, { rec, b, slot: rec % PER_BLOCK });
      read(b);
      // The record's place in the block is known too: one look, no search.
      compare(1);
      push("searchData", b, null, { found: 1, n: 1, last: key, direct: 1 });
    } else if (method === "index") {
      read(INDEX_BLOCK);
      const b = searchIndex(INDEX_BLOCK, key);
      read(b);
      searchData(b, key);
    } else {
      read(MASTER_BLOCK);
      const sec = searchIndex(MASTER_BLOCK, key);
      read(sec);
      const b = searchIndex(sec, key);
      read(b);
      searchData(b, key);
    }
    const rec = (key - 1000) / 5;
    push("found", DATA0 + Math.floor(rec / PER_BLOCK), null, { key, rec, disk: st.diskReads, ram: st.ramReads, compares: st.compares });
  }
  st.key = null;
  return steps;
}

/**
 * The same methods on a big file, worked out with the textbook's numbers: 120,000 records of 16 bytes
 * in 1 KiB blocks (64 records per block), index entries of 16 bytes (64 per index block).
 * Index blocks and the master block are read once and then kept in RAM; data and secondary blocks
 * are read from the disk on every lookup.
 */
export function bigFile(records = 120_000, perBlock = 64, perIndexBlock = 64) {
  const dataBlocks = Math.ceil(records / perBlock);
  const indexBlocks = Math.ceil(dataBlocks / perIndexBlock);
  const masterBlocks = Math.ceil(indexBlocks / perIndexBlock);
  return {
    dataBlocks,
    indexBlocks,
    masterBlocks,
    /** Reads for one lookup: the first one (cold), and each later one. */
    sequential: { first: Math.ceil((dataBlocks + 1) / 2), later: Math.ceil((dataBlocks + 1) / 2), worst: dataBlocks },
    direct: { first: 1, later: 1 },
    index: { first: indexBlocks + 1, later: 1 },
    twoLevel: { first: masterBlocks + 2, later: 2 },
  };
}
