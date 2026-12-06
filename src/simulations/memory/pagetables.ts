/**
 * Page-table designs.
 *
 * Multilevel (x86-64, used by Linux and Windows): a 48-bit virtual address space with 4 KiB pages
 * has 2^36 pages; a flat table of 8-byte entries would need 512 GiB per process. Four levels of
 * 512-entry tables (PML4 → PDPT → PD → PT, each one 4 KiB page) are allocated only where the
 * address space is used. Linux supports a fifth level (LA57, 57-bit addresses).
 *
 * Hashed (IBM POWER's hashed page table, used by Linux on POWER before radix mode): the virtual
 * page number is hashed to a bucket (PTE group); the entries in the bucket are searched for the
 * page. Collisions share a bucket.
 *
 * Inverted: one entry per physical frame, holding (process id, virtual page). Memory for the
 * table is fixed by the size of RAM, not by the address spaces; a lookup hashes (pid, vpn) into a
 * hash anchor table and follows a chain through the frame entries.
 */
import type { Vma } from "./vm";

export const ENTRIES = 512;
export const PAGE = 4096;

export interface TableNode {
  level: 4 | 3 | 2 | 1;
  /** Index path from the PML4 down to this table. */
  path: number[];
  /** Entries in use in this table. */
  used: number[];
}

/** The tables a process with these regions really needs, and the comparison with a flat table. */
export function multilevel(vmas: Vma[]) {
  const nodes = new Map<string, TableNode>();
  const get = (level: TableNode["level"], path: number[]) => {
    const key = `${level}:${path.join(".")}`;
    if (!nodes.has(key)) nodes.set(key, { level, path, used: [] });
    return nodes.get(key)!;
  };
  get(4, []);
  let pages = 0;
  for (const v of vmas)
    for (let p = 0; p < v.pages; p++) {
      const va = v.start + p * PAGE;
      const idx = [
        Math.floor(va / 2 ** 39) % 512,
        Math.floor(va / 2 ** 30) % 512,
        Math.floor(va / 2 ** 21) % 512,
        Math.floor(va / 2 ** 12) % 512,
      ];
      pages++;
      const add = (n: TableNode, i: number) => {
        if (!n.used.includes(i)) n.used.push(i);
      };
      add(get(4, []), idx[0]);
      add(get(3, [idx[0]]), idx[1]);
      add(get(2, [idx[0], idx[1]]), idx[2]);
      add(get(1, [idx[0], idx[1], idx[2]]), idx[3]);
    }
  const tables = [...nodes.values()].sort(
    (a, b) =>
      b.level - a.level || a.path.join(".").localeCompare(b.path.join(".")),
  );
  return {
    tables,
    mappedPages: pages,
    multilevelBytes: tables.length * PAGE,
    flatBytes: 2 ** 36 * 8,
  };
}

/** A small hash for a demo table of `buckets` buckets. */
/** 32-bit multiplicative hash of a page number (folded to 32 bits first: JS numbers lose low bits above 2^53). */
export const hashVpn = (vpn: number, buckets: number) => {
  const folded = (vpn % 2 ** 32) ^ Math.floor(vpn / 2 ** 32);
  return (Math.imul(folded, 0x9e3779b1) >>> 16) % buckets;
};

export interface HashStep {
  op: "insert" | "lookup";
  vpn: number;
  bucket: number;
  /** Entries compared in the bucket before the result. */
  probes: number;
  found: boolean;
  frame: number | null;
  buckets: Array<Array<{ vpn: number; frame: number }>>;
}

/** Insert some pages of one address space, then look some up (one present, one absent). */
export function hashedTable(
  vpns: number[],
  lookups: number[],
  buckets = 8,
): HashStep[] {
  const table: Array<Array<{ vpn: number; frame: number }>> = Array.from(
    { length: buckets },
    () => [],
  );
  const out: HashStep[] = [];
  vpns.forEach((vpn, i) => {
    const b = hashVpn(vpn, buckets);
    table[b].push({ vpn, frame: 10 + i });
    out.push({
      op: "insert",
      vpn,
      bucket: b,
      probes: table[b].length - 1,
      found: true,
      frame: 10 + i,
      buckets: table.map((x) => [...x]),
    });
  });
  for (const vpn of lookups) {
    const b = hashVpn(vpn, buckets);
    const k = table[b].findIndex((e) => e.vpn === vpn);
    out.push({
      op: "lookup",
      vpn,
      bucket: b,
      probes: k >= 0 ? k + 1 : table[b].length,
      found: k >= 0,
      frame: k >= 0 ? table[b][k].frame : null,
      buckets: table.map((x) => [...x]),
    });
  }
  return out;
}

export interface InvStep {
  pid: number;
  vpn: number;
  anchor: number;
  /** Frames visited along the chain. */
  chain: number[];
  frame: number | null;
  frames: Array<{ pid: number; vpn: number; next: number | null } | null>;
  anchors: Array<number | null>;
}

/** An inverted table for 8 frames shared by two processes, then lookups by (pid, vpn). */
export function invertedTable(
  pages: Array<[number, number]>,
  lookups: Array<[number, number]>,
  nFrames = 8,
  nAnchors = 4,
): InvStep[] {
  const frames: Array<{
    pid: number;
    vpn: number;
    next: number | null;
  } | null> = Array.from({ length: nFrames }, () => null);
  const anchors: Array<number | null> = Array.from(
    { length: nAnchors },
    () => null,
  );
  const h = (pid: number, vpn: number) =>
    (((pid * 31 + vpn) * 2654435761) >>> 0) % nAnchors;
  pages.forEach(([pid, vpn], f) => {
    const a = h(pid, vpn);
    frames[f] = { pid, vpn, next: anchors[a] };
    anchors[a] = f;
  });
  return lookups.map(([pid, vpn]) => {
    const a = h(pid, vpn);
    const chain: number[] = [];
    let f = anchors[a];
    let hit: number | null = null;
    while (f !== null) {
      chain.push(f);
      if (frames[f]!.pid === pid && frames[f]!.vpn === vpn) {
        hit = f;
        break;
      }
      f = frames[f]!.next;
    }
    return {
      pid,
      vpn,
      anchor: a,
      chain,
      frame: hit,
      frames: frames.map((x) => (x ? { ...x } : null)),
      anchors: [...anchors],
    };
  });
}
