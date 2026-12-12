import { describe, expect, it } from "vitest";
import { processLayout, runVm, splitVa } from "@/simulations/memory/vm";

const run = (os: "linux" | "windows") => {
  const L = processLayout(os);
  return runVm({
    os,
    vmas: L.vmas,
    frames: L.frames,
    tlbSize: 4,
    accesses: L.accesses,
  });
};

describe("x86-64 address split (9 | 9 | 9 | 9 | 12)", () => {
  it("splits a canonical user address into four table indexes and an offset", () => {
    const { idx, offset } = splitVa(0x7ffffffdef00);
    expect(idx[0]).toBe(255); // top of the lower half: PML4 entry 255
    expect(offset).toBe(0xf00);
    const v = 0x555555554040;
    const s = splitVa(v);
    expect(
      ((s.idx[0] * 512 + s.idx[1]) * 512 + s.idx[2]) * 512 + s.idx[3],
    ).toBe(Math.floor(v / 4096));
  });
});

describe("Linux virtual memory", () => {
  const st = run("linux");
  const at = (n: number) => st.filter((s) => s.n === n);

  it("first code fetch: TLB miss, walk stops at PML4, major fault reads the program file", () => {
    // L1 iTLB miss, then the second-level TLB (STLB) misses too; the major fault is an NVMe read:
    // the kernel rings the SSD's doorbell, the SSD copies the page by DMA, an MSI-X interrupt says done.
    expect(at(0).map((s) => s.kind)).toEqual([
      "access",
      "tlbMiss",
      "stlbMiss",
      "walk",
      "fault",
      "allocTable",
      "allocTable",
      "allocTable",
      "nvmeSubmit",
      "readFile",
      "irq",
      "pteSet",
      "tlbFill",
      "physical",
    ]);
    expect(at(0)[4].data).toMatchObject({ type: "readFile", major: 1 });
    expect(
      at(0)
        .filter((s) => s.kind === "allocTable")
        .map((s) => s.level),
    ).toEqual([3, 2, 1]);
  });

  it("the same page again is a TLB hit; physical = frame × 4096 + offset", () => {
    const s = at(1);
    expect(s.map((x) => x.kind)).toEqual(["access", "tlbHit", "physical"]);
    expect(s[2].pa).toBe(s[2].frame! * 4096 + 0x100);
  });

  it("minor faults: zeroed heap page, library mapped from the page cache, zeroed stack page", () => {
    expect(at(2).find((s) => s.kind === "fault")!.data).toMatchObject({
      type: "zeroFill",
      major: 0,
    });
    expect(at(2).some((s) => s.kind === "readFile")).toBe(false);
    expect(at(3).find((s) => s.kind === "mapCache")!.frame).toBe(4);
    expect(at(4).find((s) => s.kind === "fault")!.data.type).toBe("zeroFill");
  });

  it("memory pressure: the heap page is written to swap and its TLB entry invalidated", () => {
    const r = at(6).find((s) => s.kind === "reclaim")!;
    expect(r.data).toMatchObject({ action: "swapOut", region: "heap" });
    expect(
      r.pages.find((p) => p.region === "heap" && p.state === "swap"),
    ).toBeTruthy();
    expect(r.tlb.some((e) => e.vpn === Number(r.data.victim) / 4096)).toBe(
      false,
    );
  });

  it("reading the heap again: major fault from swap; a clean code page is dropped, not written", () => {
    const f = at(8);
    expect(f.find((s) => s.kind === "fault")!.data).toMatchObject({
      type: "swapIn",
      major: 1,
    });
    expect(f.find((s) => s.kind === "reclaim")!.data).toMatchObject({
      action: "drop",
      region: "code",
    });
    expect(st.at(-1)!.stats).toMatchObject({
      accesses: 9,
      tlbHits: 3,
      stlbHits: 1,
      minor: 3,
      major: 3,
      swapOuts: 1,
    });
  });

  it("page tables are real frames: every frame has one use at a time", () => {
    for (const s of st) {
      const userFrames = s.pages
        .filter((p) => p.state === "ram")
        .map((p) => p.frame);
      for (const f of userFrames)
        expect(["user", "cache"]).toContain(s.frames[f!].kind);
      expect(s.frames[s.cr3]).toMatchObject({ kind: "table", level: 4 });
    }
  });
});

describe("Windows uses the same hardware walk with its own layout", () => {
  it("produces the same kinds of faults at Windows addresses", () => {
    const st = run("windows");
    expect(
      st.filter((s) => s.kind === "fault").map((s) => s.data.type),
    ).toEqual([
      "readFile",
      "zeroFill",
      "mapCache",
      "zeroFill",
      "readFile",
      "swapIn",
    ]);
    expect(st[0].va).toBe(0x7ff6a1b21040);
  });
});

describe("caches and registers", () => {
  const l = processLayout("linux");
  const steps = runVm({
    os: "linux",
    vmas: l.vmas,
    frames: l.frames,
    tlbSize: 4,
    accesses: l.accesses,
  });

  it("every page-table read and every access looks up the caches", () => {
    for (const s of steps) {
      if (s.kind === "walk") expect(s.cache?.purpose).toBe("pte");
      if (s.kind === "physical")
        expect(s.cache?.purpose).toBe(s.op === "fetch" ? "fetch" : "data");
    }
  });

  it("the first read of a line comes from RAM, a repeat read of the same line hits L1", () => {
    const walks = steps.filter((s) => s.kind === "walk");
    expect(walks[0].cache!.level).toBe("RAM");
    const pml4Again = walks.find(
      (w, i) =>
        i > 0 && w.cache!.line === walks[0].cache!.line && w.n === walks[0].n,
    );
    if (pml4Again) expect(pml4Again.cache!.level).toBe("L1");
    // Instruction fetches use L1i, data uses L1d.
    const fetch = steps.find((s) => s.kind === "physical" && s.op === "fetch")!;
    expect(fetch.caches.l1i).toContain(fetch.cache!.line);
    expect(fetch.caches.l1d).not.toContain(fetch.cache!.line);
  });

  it("caches never exceed their size and a reused frame has no stale lines", () => {
    for (const s of steps) {
      expect(s.caches.l1d.length).toBeLessThanOrEqual(4);
      expect(s.caches.l3.length).toBeLessThanOrEqual(16);
      if (
        s.kind === "readFile" ||
        s.kind === "swapIn" ||
        s.kind === "zeroFill"
      ) {
        const stale = s.caches.l3.filter(
          (line) => Math.floor((line * 64) / 4096) === s.frame,
        );
        expect(stale).toEqual([]);
      }
    }
  });

  it("registers: CR2 is set by the fault, CR3 holds the PML4 address, stack accesses use RSP", () => {
    const fault = steps.find((s) => s.kind === "fault")!;
    expect(fault.regs.cr2).toBe(fault.va);
    expect(steps[0].regs.cr2).toBeNull();
    expect(steps[0].regs.cr3).toBe(3 * 4096);
    const stack = steps.find((s) => s.data.region === "stack")!;
    expect(stack.regs.base.name).toBe("RSP");
    expect(stack.regs.insn).toBe("mov [rsp], rax");
  });
});

describe("TLB levels: L1 iTLB, L1 dTLB, second-level STLB", () => {
  // Hand trace of the Linux scenario with 1-entry L1 TLBs and a 4-entry STLB (LRU, filled on a walk
  // into the STLB and the L1 of the access's kind; an STLB hit refills the L1):
  //   0 code p0 fetch  iTLB miss, STLB miss → walk           iTLB [c0]    STLB [c0]
  //   1 code p0 fetch  iTLB hit
  //   2 heap p0 write  dTLB miss, STLB miss → walk           dTLB [h0]    STLB [h0 c0]
  //   3 libc    fetch  iTLB miss, STLB miss → walk           iTLB [lib]   STLB [lib h0 c0]
  //   4 stack   write  dTLB miss, STLB miss → walk           dTLB [st]    STLB [st lib h0 c0]
  //   5 code p0 fetch  iTLB miss (holds lib), STLB HIT → no walk; iTLB [c0]
  //   6 code p1 fetch  miss, miss; heap p0 is swapped out → invalidated everywhere
  //   7 stack   write  dTLB hit
  //   8 heap p0 read   dTLB miss, STLB miss → walk → swap-in
  const st = run("linux");
  const at = (n: number) => st.filter((s) => s.n === n);

  it("an STLB hit skips the walk and refills the L1 TLB", () => {
    expect(at(5).map((s) => s.kind)).toEqual(["access", "tlbMiss", "stlbHit", "physical"]);
    expect(at(5)[1].data.tlb).toBe("L1i");
    const hit = at(5)[2];
    expect(hit.itlb.map((e) => e.vpn)).toEqual([0x555555554]);
  });

  it("L1 hits use the TLB of the access's kind", () => {
    expect(at(1)[1]).toMatchObject({ kind: "tlbHit", data: { tlb: "L1i" } });
    expect(at(7)[1]).toMatchObject({ kind: "tlbHit", data: { tlb: "L1d" } });
  });

  it("sizes are kept and an evicted page is gone from every TLB", () => {
    for (const s of st) {
      expect(s.itlb.length).toBeLessThanOrEqual(1);
      expect(s.dtlb.length).toBeLessThanOrEqual(1);
      expect(s.tlb.length).toBeLessThanOrEqual(4);
    }
    const r = at(6).find((s) => s.kind === "reclaim")!;
    const victim = Number(r.data.victim) / 4096;
    for (const t of [r.itlb, r.dtlb, r.tlb]) expect(t.some((e) => e.vpn === victim)).toBe(false);
  });
});

describe("NVMe read and write: doorbell, DMA, interrupt", () => {
  const st = run("linux");
  it("every SSD transfer is submitted, done by DMA and completed by an interrupt", () => {
    st.forEach((s, i) => {
      const dma = s.kind === "readFile" || s.kind === "swapIn" || (s.kind === "reclaim" && s.data.action === "swapOut");
      if (!dma) return;
      expect(st[i - 1]).toMatchObject({ kind: "nvmeSubmit", frame: s.frame, data: { op: s.kind === "reclaim" ? "write" : "read" } });
      expect(st[i + 1]).toMatchObject({ kind: "irq", frame: s.frame, data: { vector: "MSI-X" } });
    });
    // 3 major faults read the SSD, 1 swap-out writes it.
    expect(st.filter((s) => s.kind === "nvmeSubmit")).toHaveLength(4);
    expect(st.filter((s) => s.kind === "irq")).toHaveLength(4);
  });
  it("a dropped clean page needs no I/O", () => {
    const i = st.findIndex((s) => s.kind === "reclaim" && s.data.action === "drop");
    expect(st[i - 1].kind).not.toBe("nvmeSubmit");
    expect(st[i + 1].kind).not.toBe("irq");
  });
});

describe("page-table entry bits and permission checks", () => {
  const heap = { name: "heap", start: 0x555555559000, pages: 1, kind: "anon" as const, perm: "rw-" };
  const code = { name: "code", start: 0x555555554000, pages: 1, kind: "file" as const, file: "/usr/bin/app", perm: "r-x" };
  const go = (accesses: Array<{ va: number; op: "fetch" | "read" | "write" }>) =>
    runVm({ os: "linux", vmas: [code, heap], frames: 12, tlbSize: 4, accesses });

  it("the leaf entry takes its rights from the region: code is read-only and executable, heap is writable and no-execute", () => {
    const st = go([
      { va: 0x555555554000, op: "fetch" },
      { va: 0x555555559000, op: "read" },
    ]);
    const pte = (n: number) => st.filter((s) => s.n === n && s.kind === "pteSet")[0].data;
    expect(pte(0)).toMatchObject({ w: 0, u: 1, nx: 0, a: 1, d: 0 });
    expect(pte(1)).toMatchObject({ w: 1, u: 1, nx: 1, a: 1, d: 0 });
  });

  it("the first write to a clean page sets the Dirty bit, even on a TLB hit", () => {
    const st = go([
      { va: 0x555555559000, op: "read" },
      { va: 0x555555559008, op: "write" },
      { va: 0x555555559010, op: "write" },
    ]);
    expect(st.filter((s) => s.n === 1).map((s) => s.kind)).toEqual(["access", "tlbHit", "adSet", "physical"]);
    expect(st.find((s) => s.kind === "adSet")!.data).toMatchObject({ d: 1 });
    // Once dirty, a later write needs nothing extra.
    expect(st.filter((s) => s.n === 2).map((s) => s.kind)).toEqual(["access", "tlbHit", "physical"]);
  });

  it("writing to read-only code is a protection fault that ends the access (SIGSEGV)", () => {
    const st = go([
      { va: 0x555555554000, op: "fetch" },
      { va: 0x555555554010, op: "write" },
    ]);
    const a1 = st.filter((s) => s.n === 1);
    expect(a1.map((s) => s.kind)).toEqual(["access", "tlbMiss", "stlbHit", "fault"]);
    expect(a1[3].data).toMatchObject({ type: "segv", reason: "write" });
    expect(a1.some((s) => s.kind === "physical")).toBe(false);
    expect(st.at(-1)!.stats.segv).toBe(1);
  });

  it("executing the no-execute heap is a protection fault too", () => {
    const st = go([
      { va: 0x555555559000, op: "write" },
      { va: 0x555555559000, op: "fetch" },
    ]);
    const f = st.filter((s) => s.n === 1 && s.kind === "fault")[0];
    expect(f.data).toMatchObject({ type: "segv", reason: "nx" });
  });

  it("a page never mapped with that right fails before any page is brought in", () => {
    const st = go([{ va: 0x555555554000, op: "write" }]);
    expect(st.map((s) => s.kind)).toEqual(["access", "tlbMiss", "stlbMiss", "walk", "fault"]);
    expect(st.at(-1)!.data).toMatchObject({ type: "segv", reason: "write" });
  });
});
