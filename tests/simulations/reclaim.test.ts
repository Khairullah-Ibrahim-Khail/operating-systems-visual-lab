import { describe, expect, it } from "vitest";
import {
  parseRefs,
  RECLAIM_REFS,
  runReclaim,
} from "@/simulations/memory/reclaim";

const refs = parseRefs(RECLAIM_REFS);

describe("reference parsing", () => {
  it("reads page numbers and w for writes", () => {
    expect(parseRefs("1w 2 x 33W")).toEqual([
      { page: 1, write: true },
      { page: 2, write: false },
      { page: 33, write: true },
    ]);
  });
});

describe("Linux two-list LRU with kswapd", () => {
  const st = runReclaim("linux", refs, 4);
  it("a first read of never-written memory maps the zero page and uses no frame", () => {
    const z = st.find((s) => s.kind === "zeroPage")!;
    expect(z.page).toBe(3);
    expect(z.frames.some((f) => f?.page === 3)).toBe(false);
    // The first write to it then gets a private zeroed frame.
    const w = st.find((s) => s.kind === "zeroFill" && s.page === 3)!;
    expect(w.frames[w.frame!]).toMatchObject({ page: 3, d: 1 });
  });
  it("kswapd keeps a frame free: after each fault that used the last frame it reclaims one", () => {
    for (const s of st)
      if (s.kind === "kswapd") expect(s.lists.free.length).toBe(0);
    const after = st.filter((_, i) => st[i - 1]?.kind === "kswapd");
    expect(after.length).toBeGreaterThan(0);
  });
  it("a referenced page on the inactive tail gets a second chance, unreferenced pages are evicted", () => {
    const act = st.find((s) => s.kind === "activate")!;
    expect(act.lists.active[0]).toBe(act.page);
    expect(act.frames[act.frame!]!.a).toBe(0);
    const out = st.filter((s) => s.kind === "swapOut" || s.kind === "drop");
    expect(out.length).toBeGreaterThan(0);
  });
  it("dirty or never-swapped pages are written to swap; a clean swapped-in page is dropped", () => {
    for (const s of st.filter((x) => x.kind === "swapOut"))
      expect(s.swap).toContain(s.page);
    const swappedIn = st.filter((s) => s.kind === "swapIn");
    expect(swappedIn.length).toBeGreaterThan(0);
    // Writes counted only for swap-outs.
    expect(st.at(-1)!.stats.writes).toBe(
      st.filter((s) => s.kind === "swapOut").length,
    );
  });
  it("a page is in at most one list and one frame", () => {
    for (const s of st) {
      const onLists = [...s.lists.active, ...s.lists.inactive];
      expect(new Set(onLists).size).toBe(onLists.length);
      const inFrames = s.frames.filter(Boolean).map((f) => f!.page);
      expect(new Set(inFrames).size).toBe(inFrames.length);
      expect(onLists.sort()).toEqual(inFrames.sort());
    }
  });
});

describe("Windows working sets, standby and modified lists", () => {
  const st = runReclaim("windows", refs, 4);
  it("a new private page is demand-zero and starts modified (no copy on disk)", () => {
    const z = st.find((s) => s.kind === "zeroFill" && !s.ref.write)!;
    expect(z.frames[z.frame!]!.d).toBe(1);
  });
  it("trimmed pages stay in RAM; dirty ones are written to pagefile.sys and then sit on standby", () => {
    const trim = st.find((s) => s.kind === "trim")!;
    expect(trim.frames[trim.frame!]!.page).toBe(trim.page);
    const write = st.find((s) => s.kind === "write")!;
    expect(write.swap).toContain(write.page);
    expect(write.lists.standby).toContain(write.page);
  });
  it("a fault on a page still on the standby list is soft: no disk read", () => {
    const soft = st.find((s) => s.kind === "softFault");
    expect(soft).toBeDefined();
    expect(soft!.lists.ws.map((w) => w.page)).toContain(soft!.page);
  });
  it("a repurposed standby frame loses its page; touching it again is a hard fault from pagefile.sys", () => {
    const rep = st.find((s) => s.kind === "repurpose")!;
    expect(rep.swap).toContain(rep.page);
    const hard = st.find(
      (s, i) =>
        i > st.indexOf(rep) && s.kind === "swapIn" && s.page === rep.page,
    );
    if (hard) expect(hard.stats.major).toBeGreaterThan(0);
  });
});
