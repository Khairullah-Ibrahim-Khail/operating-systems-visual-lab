/**
 * How kernels hand out physical memory, on a zone of 16 pages (4 KiB each).
 *
 * Linux
 *   Pages: the buddy allocator (mm/page_alloc.c). Free blocks of 2^order pages sit on
 *   free_area[order]. A request for order k takes the smallest free block of order ≥ k and splits
 *   it in halves ("buddies") until it has the size asked for. A freed block merges with its buddy
 *   (start address XOR block size) whenever the buddy is free too, so large blocks come back.
 *   Objects: SLUB (mm/slub.c). Each cache (kmalloc-512, kmalloc-1k…) gets whole pages — slabs —
 *   from the buddy allocator and cuts them into equal objects; a slab with no objects left in use
 *   goes back to the buddy allocator.
 *
 * Windows
 *   Pages: the PFN database keeps free pages on lists — no buddy system. The zero page thread
 *   clears pages from the free list and moves them to the zeroed list; allocations prefer zeroed
 *   pages. A request for physically contiguous memory (a DMA buffer, MmAllocateContiguousMemory)
 *   must find a run of neighbouring free pages.
 *   Objects: since Windows 10 version 1903 (19H1) kernel pool allocations (ExAllocatePoolWithTag,
 *   ExAllocatePool2, with a pool tag) go to the segment heap. Until a size has been requested many
 *   times in a row (exploit research reports 16), small requests are served by the VS
 *   (variable-size) allocator, which packs chunks of different sizes into the same pages. Only then
 *   does a kLFH bucket of equal-size blocks take over; this short workload never gets there.
 *   Each VS chunk also carries a small header; this model leaves it out.
 *
 * Simplified: one zone, no per-CPU page lists, no migrate types; each SLUB slab is one page (real
 * SLUB picks 1–8 pages per slab, see pagesperslab in /proc/slabinfo); SLUB frees an empty slab at
 * once (the real one keeps a few as partial slabs).
 */

export type AllocOs = "linux" | "windows";

export type AllocOp =
  | { op: "pages"; n: number; who: string; contiguous?: boolean }
  | { op: "obj"; size: 512 | 1024; who: string }
  | { op: "freePages"; who: string }
  | { op: "freeObj"; who: string };

export interface PageState {
  /** free · used by a page allocation · a slab / bucket page holding objects. */
  kind: "free" | "zeroed" | "page" | "slab";
  owner?: string;
  /** Start page of the block this page belongs to. */
  block?: number;
}

export interface SlabState {
  pfn: number;
  used: string[];
  /** Linux: objects per slab. Windows VS page: bytes per page (4096). */
  total: number;
  /** Windows VS page: bytes in use (chunks of different sizes share the page). */
  bytes?: number;
  /** Linux: the object in each fixed slot of the slab (null = free). Objects never move. */
  slots?: (string | null)[];
  /** Linux: SLUB's freelist, head first. A freed slot goes to the head and is handed out next (LIFO). */
  freelist?: number[];
}
export interface CacheState {
  name: string;
  size: number;
  slabs: SlabState[];
}

export type AllocKind =
  | "request"
  | "split"
  | "alloc"
  | "free"
  | "merge"
  | "fail"
  | "newSlab"
  | "objAlloc"
  | "objFree"
  | "slabFree"
  | "scan"
  | "take"
  | "zero";

export interface AllocStep {
  kind: AllocKind;
  /** Index of the operation in the workload. */
  i: number;
  op: AllocOp;
  /** Block involved: first page and number of pages (or order for the buddy allocator). */
  start?: number;
  pages?: number;
  order?: number;
  cache?: string;
  data: Record<string, string | number>;
  frames: PageState[];
  /** Linux: free_area[order] → block starts. */
  freeArea: number[][];
  /** Windows: page lists. */
  lists: { free: number[]; zeroed: number[] };
  caches: CacheState[];
}

export const ZONE_PAGES = 16;
const MAX_ORDER = 4;

/** A kernel workload: page allocations, small objects, then everything freed again. */
export const ALLOC_WORKLOAD: AllocOp[] = [
  { op: "pages", n: 1, who: "A" },
  { op: "pages", n: 4, who: "DMA", contiguous: true },
  { op: "obj", size: 1024, who: "o1" },
  { op: "obj", size: 1024, who: "o2" },
  { op: "obj", size: 512, who: "o3" },
  { op: "pages", n: 2, who: "C" },
  { op: "obj", size: 1024, who: "o4" },
  { op: "obj", size: 1024, who: "o5" },
  { op: "obj", size: 1024, who: "o6" },
  { op: "freePages", who: "DMA" },
  { op: "freeObj", who: "o1" },
  { op: "freeObj", who: "o2" },
  { op: "freeObj", who: "o4" },
  { op: "freeObj", who: "o5" },
  { op: "freePages", who: "C" },
  { op: "freeObj", who: "o6" },
  { op: "freeObj", who: "o3" },
  { op: "freePages", who: "A" },
];

export function runAllocators(
  os: AllocOs,
  ops: AllocOp[] = ALLOC_WORKLOAD,
): AllocStep[] {
  const frames: PageState[] = Array.from({ length: ZONE_PAGES }, () => ({
    kind: os === "windows" ? "zeroed" : "free",
  }));
  const freeArea: number[][] = Array.from({ length: MAX_ORDER + 1 }, () => []);
  freeArea[MAX_ORDER] = [0];
  const lists = { free: [] as number[], zeroed: frames.map((_, i) => i) };
  const caches: CacheState[] =
    os === "linux"
      ? [
          { name: "kmalloc-512", size: 512, slabs: [] },
          { name: "kmalloc-1k", size: 1024, slabs: [] },
        ]
      : [{ name: "VS", size: 0, slabs: [] }];
  const blocks = new Map<
    string,
    { start: number; pages: number; order: number }
  >();
  const steps: AllocStep[] = [];
  let i = 0;
  let slabSeq = 0;
  const sizes = new Map<string, number>();

  const push = (kind: AllocKind, extra: Partial<AllocStep> = {}) =>
    steps.push({
      kind,
      i,
      op: ops[i],
      data: {},
      frames: frames.map((f) => ({ ...f })),
      freeArea: freeArea.map((l) => [...l].sort((a, b) => a - b)),
      lists: { free: [...lists.free], zeroed: [...lists.zeroed] },
      caches: caches.map((c) => ({
        ...c,
        slabs: c.slabs.map((s) => ({
          ...s,
          used: [...s.used],
          ...(s.slots ? { slots: [...s.slots], freelist: [...s.freelist!] } : {}),
        })),
      })),
      ...extra,
    });
  const mark = (start: number, n: number, st: PageState) => {
    for (let p = start; p < start + n; p++) frames[p] = { ...st, block: start };
  };

  // ---- Linux buddy allocator ----
  const buddyAlloc = (
    order: number,
    owner: string,
    kind: "page" | "slab",
  ): number | null => {
    let o = order;
    while (o <= MAX_ORDER && !freeArea[o].length) o++;
    if (o > MAX_ORDER) {
      push("fail", { order });
      return null;
    }
    freeArea[o].sort((a, b) => a - b);
    const b = freeArea[o].shift()!;
    while (o > order) {
      o--;
      // The block splits into two buddies; the upper one goes on free_area[o].
      freeArea[o].push(b + (1 << o));
      freeArea[o].push(b);
      push("split", {
        start: b,
        order: o + 1,
        pages: 1 << (o + 1),
        data: { buddy: b + (1 << o) },
      });
      freeArea[o].splice(freeArea[o].indexOf(b), 1);
    }
    mark(b, 1 << order, { kind, owner });
    push("alloc", { start: b, order, pages: 1 << order, data: { who: owner } });
    return b;
  };
  const buddyFree = (start: number, order: number) => {
    mark(start, 1 << order, { kind: "free" });
    for (let p = start; p < start + (1 << order); p++) delete frames[p].block;
    let b = start;
    let o = order;
    freeArea[o].push(b);
    push("free", { start, order, pages: 1 << order });
    while (o < MAX_ORDER) {
      const buddy = b ^ (1 << o);
      const k = freeArea[o].indexOf(buddy);
      if (k < 0) break;
      // Both halves leave free_area[o]; the merged block joins free_area[o + 1].
      freeArea[o].splice(k, 1);
      freeArea[o].splice(freeArea[o].indexOf(b), 1);
      const was = b;
      b = Math.min(b, buddy);
      o++;
      freeArea[o].push(b);
      push("merge", {
        start: b,
        order: o,
        pages: 1 << o,
        data: { a: was, b: buddy },
      });
    }
  };

  // ---- Windows page lists ----
  const winAlloc = (
    n: number,
    owner: string,
    kind: "page" | "slab",
    contiguous: boolean,
  ): number | null => {
    const freeNow = () =>
      frames
        .map((f, p) => (f.kind === "free" || f.kind === "zeroed" ? p : -1))
        .filter((p) => p >= 0);
    let pages: number[];
    if (contiguous) {
      const fr = new Set(freeNow());
      let run = -1;
      for (let s = 0; s + n <= ZONE_PAGES && run < 0; s++)
        if (Array.from({ length: n }, (_, k) => fr.has(s + k)).every(Boolean))
          run = s;
      push("scan", {
        pages: n,
        start: run >= 0 ? run : undefined,
        data: { found: run >= 0 ? 1 : 0 },
      });
      if (run < 0) {
        push("fail", { pages: n });
        return null;
      }
      pages = Array.from({ length: n }, (_, k) => run + k);
    } else {
      // Zeroed pages first, then free pages (which must be zeroed before use).
      const pool = [...lists.zeroed, ...lists.free];
      if (pool.length < n) {
        push("fail", { pages: n });
        return null;
      }
      pages = pool.slice(0, n);
    }
    for (const p of pages) {
      lists.zeroed = lists.zeroed.filter((x) => x !== p);
      lists.free = lists.free.filter((x) => x !== p);
      frames[p] = { kind, owner, block: pages[0] };
    }
    push("take", {
      start: pages[0],
      pages: n,
      data: { who: owner, list: contiguous ? "run" : "zeroed" },
    });
    return pages[0];
  };
  const winFree = (owner: string) => {
    const mine = frames
      .map((f, p) =>
        f.owner === owner && (f.kind === "page" || f.kind === "slab") ? p : -1,
      )
      .filter((p) => p >= 0);
    for (const p of mine) {
      frames[p] = { kind: "free" };
      lists.free.push(p);
    }
    push("free", { start: mine[0], pages: mine.length });
    // The zero page thread clears freed pages in the background.
    for (const p of mine) {
      lists.free = lists.free.filter((x) => x !== p);
      lists.zeroed.push(p);
      frames[p] = { kind: "zeroed" };
    }
    push("zero", { start: mine[0], pages: mine.length });
  };

  const pageAlloc = (
    n: number,
    owner: string,
    kind: "page" | "slab",
    contiguous: boolean,
  ) => {
    if (os === "linux") {
      const order = Math.ceil(Math.log2(n));
      const b = buddyAlloc(order, owner, kind);
      if (b !== null) blocks.set(owner, { start: b, pages: 1 << order, order });
      return b;
    }
    const b = winAlloc(n, owner, kind, contiguous);
    if (b !== null) blocks.set(owner, { start: b, pages: n, order: 0 });
    return b;
  };
  const pageFree = (owner: string) => {
    const blk = blocks.get(owner)!;
    blocks.delete(owner);
    if (os === "linux") buddyFree(blk.start, blk.order);
    else winFree(owner);
  };

  ops.forEach((op, k) => {
    i = k;
    push("request");
    if (op.op === "pages") pageAlloc(op.n, op.who, "page", !!op.contiguous);
    else if (op.op === "freePages") pageFree(op.who);
    else if (op.op === "obj") {
      const vs = os === "windows";
      const c = vs ? caches[0] : caches.find((x) => x.size === op.size)!;
      const fits = (sl: SlabState) => (vs ? sl.bytes! + op.size <= sl.total : sl.used.length < sl.total);
      let slab = c.slabs.find(fits);
      if (!slab) {
        const owner = `${c.name}#${slabSeq++}`;
        const pfn = pageAlloc(1, owner, "slab", false);
        if (pfn === null) return;
        const n = 4096 / c.size;
        slab = vs
          ? { pfn, used: [], total: 4096, bytes: 0 }
          : { pfn, used: [], total: n, slots: Array.from({ length: n }, () => null), freelist: Array.from({ length: n }, (_, j) => j) };
        c.slabs.push(slab);
        push("newSlab", { cache: c.name, start: pfn, pages: 1, data: { total: slab.total } });
      }
      slab.used.push(op.who);
      if (vs) slab.bytes! += op.size;
      let slot: number | undefined;
      if (slab.slots) {
        slot = slab.freelist!.shift()!;
        slab.slots[slot] = op.who;
      }
      sizes.set(op.who, op.size);
      push("objAlloc", {
        cache: c.name,
        start: slab.pfn,
        data: { who: op.who, n: vs ? slab.bytes! : slab.used.length, total: slab.total, size: op.size, ...(slot !== undefined ? { slot } : {}) },
      });
    } else {
      const c = caches.find((x) =>
        x.slabs.some((s) => s.used.includes(op.who)),
      )!;
      const slab = c.slabs.find((s) => s.used.includes(op.who))!;
      slab.used = slab.used.filter((x) => x !== op.who);
      if (slab.bytes !== undefined) slab.bytes -= sizes.get(op.who)!;
      if (slab.slots) {
        const j = slab.slots.indexOf(op.who);
        slab.slots[j] = null;
        slab.freelist!.unshift(j);
      }
      push("objFree", {
        cache: c.name,
        start: slab.pfn,
        data: { who: op.who, n: slab.bytes ?? slab.used.length, total: slab.total, size: sizes.get(op.who)! },
      });
      if (!slab.used.length) {
        c.slabs = c.slabs.filter((s) => s !== slab);
        const owner = frames[slab.pfn].owner!;
        push("slabFree", { cache: c.name, start: slab.pfn, pages: 1 });
        pageFree(owner);
      }
    }
  });
  return steps;
}

/** One region of the zone as the map draws it: a free buddy block, a free/zeroed page, or a used block. */
export interface ZoneRegion {
  /** First page and number of pages. */
  start: number;
  pages: number;
  kind: "free" | "zeroed" | "page" | "slab";
  owner?: string;
  /** Linux free blocks: their order on free_area. */
  order?: number;
}

/**
 * The zone of a step, cut into the regions the allocator itself sees: on Linux each free block of
 * free_area[order] is one region (so the buddy blocks are visible); on Windows each free or zeroed
 * page stands alone (the lists hold single pages). Used blocks are grouped by their allocation.
 */
export function zoneRegions(s: AllocStep, os: AllocOs): ZoneRegion[] {
  const out: ZoneRegion[] = [];
  let p = 0;
  while (p < s.frames.length) {
    const f = s.frames[p];
    if (f.kind === "free" && os === "linux") {
      const order = s.freeArea.findIndex((l) => l.includes(p));
      const n = order >= 0 ? 1 << order : 1;
      out.push({ start: p, pages: n, kind: "free", order: order >= 0 ? order : undefined });
      p += n;
    } else if (f.kind === "free" || f.kind === "zeroed") {
      out.push({ start: p, pages: 1, kind: f.kind });
      p++;
    } else {
      let n = 1;
      while (p + n < s.frames.length && s.frames[p + n].owner === f.owner && s.frames[p + n].block === f.block) n++;
      out.push({ start: p, pages: n, kind: f.kind, owner: f.owner });
      p += n;
    }
  }
  return out;
}
