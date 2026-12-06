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
 *   Objects: kernel pool allocations (ExAllocatePool2, with a pool tag) go to the segment heap;
 *   small sizes are served by low-fragmentation buckets — pages cut into equal blocks of one size.
 *
 * Simplified: one zone, no per-CPU page lists, no migrate types; SLUB frees an empty slab at once
 * (the real one keeps a few as partial slabs).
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
  total: number;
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
  const caches: CacheState[] = [
    {
      name: os === "linux" ? "kmalloc-512" : "bucket 512",
      size: 512,
      slabs: [],
    },
    {
      name: os === "linux" ? "kmalloc-1k" : "bucket 1024",
      size: 1024,
      slabs: [],
    },
  ];
  const blocks = new Map<
    string,
    { start: number; pages: number; order: number }
  >();
  const steps: AllocStep[] = [];
  let i = 0;
  let slabSeq = 0;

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
        slabs: c.slabs.map((s) => ({ ...s, used: [...s.used] })),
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
      const c = caches.find((x) => x.size === op.size)!;
      let slab = c.slabs.find((s) => s.used.length < s.total);
      if (!slab) {
        const owner = `${c.name}#${slabSeq++}`;
        const pfn = pageAlloc(1, owner, "slab", false);
        if (pfn === null) return;
        slab = { pfn, used: [], total: 4096 / c.size };
        c.slabs.push(slab);
        push("newSlab", { cache: c.name, start: pfn, pages: 1 });
      }
      slab.used.push(op.who);
      push("objAlloc", {
        cache: c.name,
        start: slab.pfn,
        data: { who: op.who, n: slab.used.length, total: slab.total },
      });
    } else {
      const c = caches.find((x) =>
        x.slabs.some((s) => s.used.includes(op.who)),
      )!;
      const slab = c.slabs.find((s) => s.used.includes(op.who))!;
      slab.used = slab.used.filter((x) => x !== op.who);
      push("objFree", {
        cache: c.name,
        start: slab.pfn,
        data: { who: op.who, n: slab.used.length, total: slab.total },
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
