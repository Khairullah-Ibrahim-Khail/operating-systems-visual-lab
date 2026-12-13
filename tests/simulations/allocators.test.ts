import { describe, expect, it } from "vitest";
import { runAllocators, zoneRegions, ZONE_PAGES } from "@/simulations/memory/allocators";

describe("Linux buddy allocator and SLUB", () => {
  const st = runAllocators("linux");
  it("free blocks are always aligned to their size and never overlap used pages", () => {
    for (const s of st) {
      s.freeArea.forEach((list, order) => {
        for (const b of list) {
          expect(b % (1 << order)).toBe(0);
          for (let p = b; p < b + (1 << order); p++)
            expect(s.frames[p].kind).toBe("free");
        }
      });
      const free = s.freeArea.reduce((a, l, o) => a + l.length * (1 << o), 0);
      expect(free).toBe(s.frames.filter((f) => f.kind === "free").length);
    }
  });
  it("the first request splits the 16-page block down to one page", () => {
    const splits = st.filter((s) => s.i === 0 && s.kind === "split");
    expect(splits.map((s) => s.order)).toEqual([4, 3, 2, 1]);
  });
  it("a freed block merges with its buddy (address XOR size); in the end all 16 pages are one block again", () => {
    const m = st.find((s) => s.kind === "merge")!;
    expect(Number(m.data.a) ^ Number(m.data.b)).toBe(1 << (m.order! - 1));
    expect(st.at(-1)!.freeArea[4]).toEqual([0]);
  });
  it("a slab page holds 4 objects of 1 KiB; a full slab makes the cache take a new page; an empty one is returned", () => {
    const news = st.filter(
      (s) => s.kind === "newSlab" && s.cache === "kmalloc-1k",
    );
    expect(news.length).toBe(2);
    const back = st.filter((s) => s.kind === "slabFree");
    expect(back.length).toBeGreaterThan(0);
  });
});

describe("hand-worked placement (16-page zone)", () => {
  // Linux: A (1 page) splits 16 → 8 + 4 + 2 + 1 + 1 and takes page 0. DMA (order 2) takes the free
  // 4-page block at 4. kmalloc-1k's first slab takes the free page 1. kmalloc-512 splits the
  // 2-page block at 2: slab at 2, buddy 3 free. C (order 1) splits 8 → 8 (4) → 8 (2): pages 8–9.
  // o5 fills slab 1 (4 × 1 KiB), so o6 needs a new slab: the last free single page, 3.
  it("Linux: pages taken where the buddy allocator says", () => {
    const st = runAllocators("linux");
    const at = (who: string) => st.find((s) => s.kind === "alloc" && s.data.who === who)!.start;
    expect(at("A")).toBe(0);
    expect(at("DMA")).toBe(4);
    expect(at("C")).toBe(8);
    const slabs = st.filter((s) => s.kind === "newSlab").map((s) => [s.cache, s.start]);
    expect(slabs).toEqual([
      ["kmalloc-1k", 1],
      ["kmalloc-512", 2],
      ["kmalloc-1k", 3],
    ]);
  });
  // Windows: A takes zeroed page 0; the DMA scan finds the run 1–4; the first VS page is 5 and
  // holds o1 + o2 + o3 = 1024 + 1024 + 512 = 2560 bytes; C takes 6–7; o4 makes it 3584; o5 would
  // make 4608 > 4096, so a second VS page (8) holds o5 and o6. Linux needed 3 slab pages.
  it("Windows: VS pages mix sizes, so the same objects need 2 pages instead of 3", () => {
    const st = runAllocators("windows");
    const scan = st.find((s) => s.kind === "scan")!;
    expect(scan.start).toBe(1);
    const vs = st.filter((s) => s.kind === "newSlab").map((s) => s.start);
    expect(vs).toEqual([5, 8]);
    const o4 = st.find((s) => s.kind === "objAlloc" && s.data.who === "o4")!;
    expect(o4.data.n).toBe(3584);
    const o6 = st.find((s) => s.kind === "objAlloc" && s.data.who === "o6")!;
    expect(o6.start).toBe(8);
    expect(o6.data.n).toBe(2048);
    expect(st.at(-1)!.caches[0].slabs).toEqual([]);
  });
});

describe("Windows page lists and the pool's VS allocator", () => {
  const st = runAllocators("windows");
  it("pages come from the zeroed list; a DMA buffer needs a contiguous run found by a scan", () => {
    const scan = st.find((s) => s.kind === "scan")!;
    expect(scan.data.found).toBe(1);
    expect(st.some((s) => s.kind === "split" || s.kind === "merge")).toBe(
      false,
    );
  });
  it("freed pages go to the free list and the zero page thread moves them to the zeroed list", () => {
    const fr = st.find((s) => s.kind === "free")!;
    expect(fr.lists.free.length).toBeGreaterThan(0);
    const z = st[st.indexOf(fr) + 1];
    expect(z.kind).toBe("zero");
    expect(z.lists.free.length).toBe(0);
    expect(st.at(-1)!.lists.zeroed.length).toBe(ZONE_PAGES);
  });
});

describe("zone regions for the map", () => {
  it("cover every page exactly once; Linux free regions are whole buddy blocks", () => {
    for (const os of ["linux", "windows"] as const)
      for (const s of runAllocators(os)) {
        const r = zoneRegions(s, os);
        expect(r.reduce((a, x) => a + x.pages, 0)).toBe(ZONE_PAGES);
        let at = 0;
        for (const x of r) {
          expect(x.start).toBe(at);
          at += x.pages;
          if (os === "linux" && x.kind === "free") expect(s.freeArea[x.order!]).toContain(x.start);
        }
      }
  });
  it("after the first Linux split the free blocks are 1 + 2 + 4 + 8 pages", () => {
    const s = runAllocators("linux").find((x) => x.kind === "alloc")!;
    const free = zoneRegions(s, "linux").filter((x) => x.kind === "free").map((x) => [x.start, x.pages]);
    expect(free).toEqual([[1, 1], [2, 2], [4, 4], [8, 8]]);
  });
});

describe("SLUB slots", () => {
  it("objects keep their slot when others are freed; a freed slot is reused first (LIFO)", () => {
    const st = runAllocators("linux", [
      { op: "obj", size: 1024, who: "a" },
      { op: "obj", size: 1024, who: "b" },
      { op: "obj", size: 1024, who: "c" },
      { op: "freeObj", who: "a" },
      { op: "obj", size: 1024, who: "d" },
    ]);
    const slab = (i: number) => st.filter((s) => s.i === i).at(-1)!.caches[1].slabs[0];
    expect(slab(2).slots).toEqual(["a", "b", "c", null]);
    expect(slab(3).slots).toEqual([null, "b", "c", null]);
    expect(slab(3).freelist).toEqual([0, 3]);
    // d takes the freelist head: slot 0, the one a just left.
    expect(slab(4).slots).toEqual(["d", "b", "c", null]);
  });
});
