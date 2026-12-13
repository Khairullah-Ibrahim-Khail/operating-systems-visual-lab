/**
 * Page-table structures (Silberschatz §9.4): the same lookups done with four different tables, so the
 * learner can compare how many table entries the CPU must read and how much RAM each table costs.
 *
 * The machine: 32-bit virtual addresses, 4 KiB pages (20-bit page number, 12-bit offset), 16 MiB of
 * RAM (4096 frames), two processes P1 and P2. There is no TLB here, so every lookup walks the table.
 *
 *   linear    One table per process, indexed by page number: 2^20 entries × 4 B = 4 MiB each.
 *   twoLevel  As on 32-bit x86: 10-bit outer index, 10-bit inner index. Only the inner tables that are
 *             used exist (4 KiB each), plus a 4 KiB outer table per process.
 *   hashed    One table per process: 1024 bucket heads (h = page & 0x3FF), each a chain of elements
 *             (page, frame, next). New elements go at the end of their chain.
 *   inverted  ONE table for the whole machine with one entry per frame (pid, page, next). A hash anchor
 *             table (h = (page XOR pid × 0x100) & 0xFFF) points at the first frame of each chain. The
 *             IBM System/38 (1981) was the first machine with an inverted page table.
 *
 * Real use (checked): x86-64 Linux and Windows use multilevel tables (4, or 5 with LA57). PowerPC and
 * IBM POWER CPUs have a hashed page table; Linux uses it on POWER8 and older, and by default the radix
 * tree (a multilevel table) on POWER9 and newer. The hash functions here are simple teaching hashes.
 *
 * Times: each table read and the final data access are one DRAM access (62.5 ns); computing a hash or
 * splitting an address is a few CPU cycles (1 ns).
 */

export type Structure = "linear" | "twoLevel" | "hashed" | "inverted";
export const STRUCTURES: Structure[] = ["linear", "twoLevel", "hashed", "inverted"];

export const PAGE = 4096;
export const FRAMES = 4096;
export const RAM = PAGE * FRAMES;
export const PTE = 4;
/** Hashed table element: page (4 B), frame and bits (4 B), next (4 B). */
export const HASH_ELEM = 12;
export const HASH_BUCKETS = 1024;
/** Inverted table entry: pid (4 B), page (4 B), next (4 B). */
export const IPT_ENTRY = 12;

export const PT_NS = { read: 62.5, access: 62.5, cpu: 1, fault: 400 } as const;

export interface Mapping {
  pid: number;
  page: number;
  frame: number;
  what: string;
}
/** Each process's pages, in the order they were mapped (this decides chain order). */
export const MAPPINGS: Mapping[] = [
  { pid: 1, page: 0x08048, frame: 0xc00, what: "code" },
  { pid: 1, page: 0x08049, frame: 0xc01, what: "data" },
  { pid: 1, page: 0xb7c48, frame: 0xc02, what: "libc" },
  { pid: 1, page: 0xbffff, frame: 0xc03, what: "stack" },
  { pid: 2, page: 0x08048, frame: 0xc04, what: "code" },
  { pid: 2, page: 0xb7f48, frame: 0xc05, what: "libc" },
  { pid: 2, page: 0xbffff, frame: 0xc06, what: "stack" },
];
export interface Lookup {
  pid: number;
  va: number;
}
/** The addresses the CPU translates, in order. The last page is not mapped: a page fault. */
export const LOOKUPS: Lookup[] = [
  { pid: 1, va: 0x08048a10 },
  { pid: 1, va: 0xb7c48004 },
  { pid: 2, va: 0xb7f48020 },
  { pid: 1, va: 0x0804f000 },
];

/** Where the tables sit in RAM: the kernel has the first 2 MiB, the tables come next. */
export const KERNEL_END = 0x200000;

export const hashBucket = (page: number) => page & (HASH_BUCKETS - 1);
export const anchorOf = (pid: number, page: number) => (page ^ (pid * 0x100)) & (FRAMES - 1);

export interface Region {
  start: number;
  size: number;
  /** "kernel", "table" (with an owner pid or 0 for the shared inverted table), "user", or null for free. */
  kind: "kernel" | "table" | "user" | null;
  pid: number;
  label: string;
}

export type PtKind = "split" | "hash" | "read" | "access" | "fault" | "done";

export interface PtRead {
  /** Which table and entry: for example "outer[0x020]", "bucket[0x048]", "elem 2", "IPT[0xC02]". */
  entry: string;
  /** Physical address of the entry. */
  addr: number;
  /** What the entry holds, in words the view can show. */
  holds: string;
  /** Did this read end the search (found, or proved absent)? */
  result: "next" | "match" | "noMatch" | "absent";
}

export interface PtStep {
  kind: PtKind;
  lookup: number;
  pid: number;
  va: number;
  page: number;
  offset: number;
  /** Hash value, when one is computed. */
  hash: number | null;
  read: PtRead | null;
  /** Table reads in this lookup so far. */
  reads: number;
  frame: number | null;
  physical: number | null;
  ns: number;
  t: number;
}

export interface PtRun {
  structure: Structure;
  steps: PtStep[];
  /** RAM used by the page tables, in bytes. */
  tableBytes: number;
  regions: Region[];
  /** Table reads per lookup. */
  readsPer: number[];
}

/** RAM layout for a structure: kernel, then the tables, then the user pages, then free. */
export function layoutFor(structure: Structure): { regions: Region[]; base: Record<string, number>; tableBytes: number } {
  const pids = [1, 2];
  const tables: Array<{ key: string; pid: number; size: number; label: string }> = [];
  if (structure === "linear")
    for (const pid of pids) tables.push({ key: `lin${pid}`, pid, size: (1 << 20) * PTE, label: `P${pid} table` });
  if (structure === "twoLevel")
    for (const pid of pids) {
      const outers = new Set(MAPPINGS.filter((m) => m.pid === pid).map((m) => m.page >> 10));
      tables.push({ key: `outer${pid}`, pid, size: PAGE, label: `P${pid} outer` });
      for (const o of outers) tables.push({ key: `inner${pid}:${o}`, pid, size: PAGE, label: `P${pid} inner` });
    }
  if (structure === "hashed")
    for (const pid of pids) {
      const n = MAPPINGS.filter((m) => m.pid === pid).length;
      tables.push({ key: `heads${pid}`, pid, size: HASH_BUCKETS * 4, label: `P${pid} buckets` });
      tables.push({ key: `elems${pid}`, pid, size: n * HASH_ELEM, label: `P${pid} chains` });
    }
  if (structure === "inverted") {
    tables.push({ key: "anchor", pid: 0, size: FRAMES * 4, label: "anchor" });
    tables.push({ key: "ipt", pid: 0, size: FRAMES * IPT_ENTRY, label: "inverted" });
  }
  const base: Record<string, number> = {};
  const regions: Region[] = [{ start: 0, size: KERNEL_END, kind: "kernel", pid: 0, label: "kernel" }];
  let at = KERNEL_END;
  for (const t of tables) {
    base[t.key] = at;
    regions.push({ start: at, size: t.size, kind: "table", pid: t.pid, label: t.label });
    at += t.size;
  }
  const tableBytes = at - KERNEL_END;
  // User pages: frames 0xC00…0xC06 (12 MiB…), shown as one region per process.
  if (at > 0xc00 * PAGE) throw new Error("tables overlap the user pages");
  if (at < 0xc00 * PAGE) regions.push({ start: at, size: 0xc00 * PAGE - at, kind: null, pid: 0, label: "free" });
  regions.push({ start: 0xc00 * PAGE, size: 4 * PAGE, kind: "user", pid: 1, label: "P1 pages" });
  regions.push({ start: 0xc04 * PAGE, size: 3 * PAGE, kind: "user", pid: 2, label: "P2 pages" });
  regions.push({ start: 0xc07 * PAGE, size: RAM - 0xc07 * PAGE, kind: null, pid: 0, label: "free" });
  return { regions, base, tableBytes };
}

const hx = (v: number, w: number) => `0x${v.toString(16).toUpperCase().padStart(w, "0")}`;

export function runStructure(structure: Structure): PtRun {
  const { regions, base, tableBytes } = layoutFor(structure);
  const steps: PtStep[] = [];
  const readsPer: number[] = [];
  let t = 0;
  const mapOf = (pid: number, page: number) => MAPPINGS.find((m) => m.pid === pid && m.page === page) ?? null;

  LOOKUPS.forEach((lk, li) => {
    const page = lk.va >>> 12;
    const offset = lk.va & 0xfff;
    let reads = 0;
    const push = (kind: PtKind, ns: number, x: Partial<Pick<PtStep, "hash" | "read" | "frame" | "physical">> = {}) => {
      t += ns;
      steps.push({
        kind,
        lookup: li,
        pid: lk.pid,
        va: lk.va,
        page,
        offset,
        hash: x.hash ?? null,
        read: x.read ?? null,
        reads,
        frame: x.frame ?? null,
        physical: x.physical ?? null,
        ns,
        t,
      });
    };
    const read = (r: PtRead) => {
      reads++;
      push("read", PT_NS.read, { read: r });
    };
    const finish = (m: Mapping | null) => {
      if (m) {
        const physical = m.frame * PAGE + offset;
        push("access", PT_NS.access, { frame: m.frame, physical });
      } else push("fault", PT_NS.fault);
      readsPer.push(reads);
    };

    push("split", PT_NS.cpu);
    const m = mapOf(lk.pid, page);
    switch (structure) {
      case "linear": {
        read({
          entry: `P${lk.pid}[${hx(page, 5)}]`,
          addr: base[`lin${lk.pid}`] + page * PTE,
          holds: m ? `frame ${hx(m.frame, 3)} · P=1` : "P=0",
          result: m ? "match" : "absent",
        });
        finish(m);
        break;
      }
      case "twoLevel": {
        const o = page >> 10;
        const i = page & 0x3ff;
        const innerKey = `inner${lk.pid}:${o}`;
        const innerExists = innerKey in base;
        read({
          entry: `outer[${hx(o, 3)}]`,
          addr: base[`outer${lk.pid}`] + o * PTE,
          holds: innerExists ? `inner table @${hx(base[innerKey], 6)} · P=1` : "P=0",
          result: innerExists ? "next" : "absent",
        });
        if (innerExists)
          read({
            entry: `inner[${hx(i, 3)}]`,
            addr: base[innerKey] + i * PTE,
            holds: m ? `frame ${hx(m.frame, 3)} · P=1` : "P=0",
            result: m ? "match" : "absent",
          });
        finish(m);
        break;
      }
      case "hashed": {
        const h = hashBucket(page);
        push("hash", PT_NS.cpu, { hash: h });
        const mine = MAPPINGS.filter((x) => x.pid === lk.pid);
        const chain = mine.filter((x) => hashBucket(x.page) === h);
        const elemAddr = (x: Mapping) => base[`elems${lk.pid}`] + mine.indexOf(x) * HASH_ELEM;
        read({
          entry: `bucket[${hx(h, 3)}]`,
          addr: base[`heads${lk.pid}`] + h * 4,
          holds: chain.length ? `→ element @${hx(elemAddr(chain[0]), 6)}` : "empty",
          result: chain.length ? "next" : "absent",
        });
        for (let k = 0; k < chain.length; k++) {
          const x = chain[k];
          const hit = x.page === page;
          const last = k === chain.length - 1;
          read({
            entry: `element ${k + 1}`,
            addr: elemAddr(x),
            holds: `page ${hx(x.page, 5)} · frame ${hx(x.frame, 3)} · next ${last ? "none" : "→"}`,
            result: hit ? "match" : last ? "absent" : "noMatch",
          });
          if (hit) break;
        }
        finish(m);
        break;
      }
      case "inverted": {
        const h = anchorOf(lk.pid, page);
        push("hash", PT_NS.cpu, { hash: h });
        const chain = MAPPINGS.filter((x) => anchorOf(x.pid, x.page) === h).sort((a, b) => a.frame - b.frame);
        read({
          entry: `anchor[${hx(h, 3)}]`,
          addr: base.anchor + h * 4,
          holds: chain.length ? `→ IPT[${hx(chain[0].frame, 3)}]` : "empty",
          result: chain.length ? "next" : "absent",
        });
        for (let k = 0; k < chain.length; k++) {
          const x = chain[k];
          const hit = x.page === page && x.pid === lk.pid;
          const last = k === chain.length - 1;
          read({
            entry: `IPT[${hx(x.frame, 3)}]`,
            addr: base.ipt + x.frame * IPT_ENTRY,
            holds: `pid ${x.pid} · page ${hx(x.page, 5)} · next ${last ? "none" : `IPT[${hx(chain[k + 1].frame, 3)}]`}`,
            result: hit ? "match" : last ? "absent" : "noMatch",
          });
          if (hit) break;
        }
        finish(m);
        break;
      }
    }
  });
  t += 0;
  steps.push({ kind: "done", lookup: LOOKUPS.length, pid: 0, va: 0, page: 0, offset: 0, hash: null, read: null, reads: 0, frame: null, physical: null, ns: 0, t });
  return { structure, steps, tableBytes, regions, readsPer };
}
