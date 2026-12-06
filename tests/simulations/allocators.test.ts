import { describe, expect, it } from "vitest";
import { runAllocators, ZONE_PAGES } from "@/simulations/memory/allocators";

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

describe("Windows page lists and pool buckets", () => {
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
