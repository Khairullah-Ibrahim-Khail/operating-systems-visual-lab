import { describe, expect, it } from "vitest";
import { allocate, silberschatzHoles } from "@/simulations/memory/allocation";
import {
  CT_NS,
  CT_SCENARIOS,
  loadNs,
  moveNs,
  runContiguous,
  validateContiguous,
  type CtStep,
} from "@/simulations/memory/contiguous";
import type { FitAlgo } from "@/simulations/memory/allocation";

const sc = (id: string) => CT_SCENARIOS.find((s) => s.id === id)!;
const opSteps = (steps: CtStep[], op: number) =>
  steps.filter((s) => s.op === op);
const kinds = (steps: CtStep[]) => steps.map((s) => s.kind);
const placedAt = (steps: CtStep[], p: string) =>
  steps.find((s) => s.kind === "place" && s.p === p)?.hole?.start ?? null;

describe("contiguous allocation, step by step (textbook memory: OS 100 KB, holes 100, 500, 200, 300, 600 KB)", () => {
  it("first fit, P1 212 KB: two holes examined (100 is too small, 500 fits), then place, load, dispatch, check", () => {
    const s = opSteps(runContiguous(sc("textbook"), "first"), 0);
    expect(kinds(s)).toEqual([
      "request",
      "examine",
      "examine",
      "place",
      "load",
      "dispatch",
      "check",
    ]);
    expect(s[1]).toMatchObject({
      hole: { start: 100, size: 100 },
      fits: false,
    });
    expect(s[2]).toMatchObject({ hole: { start: 250, size: 500 }, fits: true });
    // base = 250 (start of the 500 KB hole), limit = 212; logical 106 → physical 250 + 106 = 356
    expect(s[6]).toMatchObject({
      regs: { base: 250, limit: 212 },
      check: { logical: 106, physical: 356 },
    });
  });

  it("P1 takes 156.8 µs: request 2 µs + 2 holes × 100 ns + place 200 ns + SSD read + dispatch 2 µs + access 62.5 ns", () => {
    const s = opSteps(runContiguous(sc("textbook"), "first"), 0);
    // SSD read of 212 KB: 80 µs + 217 088 B ÷ 3 B/ns = 80 000 + 72 362.67 = 152 362.67 ns
    expect(loadNs(212)).toBeCloseTo(152_362.667, 2);
    const total = s.reduce((a, x) => a + x.ns, 0);
    expect(total).toBeCloseTo(
      2_000 + 200 + 200 + 152_362.667 + 2_000 + 62.5,
      2,
    );
  });

  it("first fit places P2 in 600 (5 holes examined), P3 in the 288 KB rest of 500, and P4 must wait", () => {
    const st = runContiguous(sc("textbook"), "first");
    expect(opSteps(st, 1).filter((s) => s.kind === "examine")).toHaveLength(5);
    expect(placedAt(st, "P2")).toBe(1400);
    expect(opSteps(st, 2).find((s) => s.kind === "place")!.hole).toEqual({
      start: 462,
      size: 288,
    });
    const fail = opSteps(st, 3).find((s) => s.kind === "fail")!;
    // free holes 100 + 176 + 200 + 300 + 183 = 959 KB ≥ 426, but the largest is 300: external fragmentation
    expect(fail).toMatchObject({
      p: "P4",
      externalFrag: true,
      waiting: ["P4"],
    });
    expect(fail.stats).toMatchObject({
      freeTotal: 959,
      largestHole: 300,
      holes: 5,
    });
  });

  it("compaction moves 7 blocks (941 KB) down, leaves one 959 KB hole, and the retry places P4 there", () => {
    const st = runContiguous(sc("textbook"), "first");
    const moves = opSteps(st, 4).filter((s) => s.kind === "move");
    expect(moves.map((m) => [m.p, m.move!.from, m.move!.to])).toEqual([
      ["J1", 200, 100],
      ["P1", 250, 150],
      ["P3", 462, 362],
      ["J2", 750, 474],
      ["J3", 1000, 524],
      ["J4", 1350, 574],
      ["P2", 1400, 624],
    ]);
    expect(moves.at(-1)!.stats.movedKB).toBe(
      50 + 212 + 112 + 50 + 50 + 50 + 417,
    );
    // Copying 212 KB at 10 B/ns = 21 708.8 ns, plus 100 ns to change the base register
    expect(moves[1].ns).toBeCloseTo(21_808.8, 3);
    expect(moveNs(50)).toBe(5_220);
    const done = opSteps(st, 4).at(-1)!;
    expect(done.kind).toBe("compactDone");
    expect(done.blocks.filter((b) => b.owner === null)).toEqual([
      { start: 1041, size: 959, owner: null },
    ]);
    const retry = opSteps(st, 5);
    expect(retry[0]).toMatchObject({ kind: "request", p: "P4", retry: true });
    expect(retry.find((s) => s.kind === "dispatch")!.regs).toEqual({
      base: 1041,
      limit: 426,
    });
    expect(retry.at(-1)!.waiting).toEqual([]);
  });

  it("best fit examines every hole and fits all four (300, 500, 200, 600): the retry finds an empty queue", () => {
    const st = runContiguous(sc("textbook"), "best");
    expect(opSteps(st, 0).filter((s) => s.kind === "examine")).toHaveLength(5);
    expect(["P1", "P2", "P3", "P4"].map((p) => placedAt(st, p))).toEqual([
      1050, 250, 800, 1400,
    ]);
    expect(kinds(opSteps(st, 5))).toEqual(["queueEmpty"]);
  });

  it("worst fit: P1 → 600, P2 → 500, P3 → the 388 KB rest, P4 waits", () => {
    const st = runContiguous(sc("textbook"), "worst");
    expect(["P1", "P2", "P3"].map((p) => placedAt(st, p))).toEqual([
      1400, 250, 1612,
    ]);
    expect(opSteps(st, 3).find((s) => s.kind === "fail")).toMatchObject({
      externalFrag: true,
    });
  });

  it("next fit starts where the last search stopped: P2 looks at 4 holes from 462, P3 at one from 1817", () => {
    const st = runContiguous(sc("textbook"), "next");
    expect(
      opSteps(st, 1)
        .filter((s) => s.kind === "examine")
        .map((s) => s.hole!.start),
    ).toEqual([462, 800, 1050, 1400]);
    expect(
      opSteps(st, 2)
        .filter((s) => s.kind === "examine")
        .map((s) => s.hole!.start),
    ).toEqual([1817]);
    expect(opSteps(st, 2).at(-1)!.rover).toBe(1817 + 112);
    // P4 wraps round: 1929 (71 KB), then 100, 462, 800, 1050 — none is 426 KB
    expect(
      opSteps(st, 3)
        .filter((s) => s.kind === "examine")
        .map((s) => s.hole!.start),
    ).toEqual([1929, 100, 462, 800, 1050]);
  });

  it("agrees with allocate() on every placement, for every fit rule and scenario", () => {
    for (const s of CT_SCENARIOS)
      for (const algo of ["first", "best", "worst", "next"] as FitAlgo[]) {
        const decisions = allocate(s.initial(), s.ops, algo, s.part);
        const st = runContiguous(s, algo);
        const places = st
          .filter((x) => x.kind === "place")
          .map((x) => [x.p, x.hole!.start]);
        expect(places).toEqual(
          decisions
            .filter((d) => d.kind === "alloc")
            .map((d) => [d.p, d.chosen]),
        );
      }
  });
});

describe("external fragmentation and merging", () => {
  it("after B and D leave, 300 KB is free in two 150 KB holes: E (250 KB) cannot fit", () => {
    const st = runContiguous(sc("fragmentation"), "first");
    const fail = st.find((s) => s.kind === "fail")!;
    expect(fail).toMatchObject({ p: "E", externalFrag: true });
    expect(fail.stats).toMatchObject({ freeTotal: 300, largestHole: 150 });
    // compaction moves C (450 → 300) and F (850 → 300 + 250 = 550); E then goes into the 300 KB hole at 700
    expect(
      st
        .filter((s) => s.kind === "move")
        .map((s) => [s.p, s.move!.from, s.move!.to]),
    ).toEqual([
      ["C", 450, 300],
      ["F", 850, 550],
    ]);
    expect(placedAt(st, "E")).toBe(700);
  });

  it("freeing a block between two holes merges all three into one", () => {
    const st = runContiguous(
      {
        part: "variable",
        initial: () => [
          { start: 0, size: 100, owner: "OS" },
          { start: 100, size: 900, owner: null },
        ],
        ops: [
          { op: "alloc", p: "A", size: 200 },
          { op: "alloc", p: "B", size: 200 },
          { op: "free", p: "A" },
          { op: "free", p: "B" },
        ],
      },
      "first",
    );
    expect(kinds(opSteps(st, 2))).toEqual(["exit"]); // A's neighbours are the OS and B: nothing to merge
    const last = opSteps(st, 3);
    expect(kinds(last)).toEqual(["exit", "merge"]);
    expect(last[0].stats.holes).toBe(3); // 100–300, 300–500 and 500–1000 before merging
    expect(last[1].hole).toEqual({ start: 100, size: 900 });
    expect(last[1].stats.holes).toBe(1);
  });
});

describe("fixed partitions (200, 200, 400, 600 KB)", () => {
  it("best fit wastes 50 + 50 + 110 + 100 = 310 KB inside partitions; P5 waits with no free partition", () => {
    const st = runContiguous(sc("fixed"), "best");
    expect(["P1", "P2", "P3", "P4"].map((p) => placedAt(st, p))).toEqual([
      100, 500, 300, 900,
    ]);
    const fail = st.find((s) => s.kind === "fail")!;
    expect(fail.stats.internal).toBe(310);
    expect(fail).toMatchObject({ p: "P5", externalFrag: false });
    expect(opSteps(st, 4).filter((s) => s.kind === "examine")).toHaveLength(0);
  });

  it("fixed partitions never merge; when P3 leaves, P5 (180 KB) gets its 200 KB partition: waste 220 KB", () => {
    const st = runContiguous(sc("fixed"), "best");
    expect(kinds(opSteps(st, 5))).toEqual(["exit"]);
    expect(placedAt(st, "P5")).toBe(300);
    expect(st.at(-1)!.stats.internal).toBe(50 + 50 + 20 + 100);
  });

  it("the limit register holds the program size, not the partition size", () => {
    const st = runContiguous(sc("fixed"), "best");
    expect(st.find((s) => s.kind === "dispatch" && s.p === "P3")!.regs).toEqual(
      { base: 300, limit: 90 },
    );
  });
});

describe("invariants", () => {
  const all = CT_SCENARIOS.flatMap((s) =>
    (["first", "best", "worst", "next"] as FitAlgo[]).map((a) => ({
      s,
      a,
      st: runContiguous(s, a),
    })),
  );

  it("at every step the blocks cover memory exactly, with no gap and no overlap", () => {
    for (const { s, st } of all) {
      const total = s
        .initial()
        .reduce((a, b) => Math.max(a, b.start + b.size), 0);
      for (const step of st) {
        let at = 0;
        for (const b of step.blocks) {
          expect(b.start).toBe(at);
          expect(b.size).toBeGreaterThan(0);
          at += b.size;
        }
        expect(at).toBe(total);
      }
    }
  });

  it("time only moves forward and is the sum of the step times", () => {
    for (const { st } of all) {
      let t = 0;
      for (const step of st) {
        expect(step.ns).toBeGreaterThanOrEqual(0);
        t += step.ns;
        expect(step.t).toBeCloseTo(t, 6);
      }
    }
  });

  it("a process is never in memory twice, and never both in memory and waiting", () => {
    for (const { st } of all)
      for (const step of st) {
        const owners = step.blocks
          .filter((b) => b.owner !== null)
          .map((b) => b.owner!);
        expect(new Set(owners).size).toBe(owners.length);
        for (const w of step.waiting) expect(owners).not.toContain(w);
      }
  });

  it("the base and limit check is always inside the program", () => {
    for (const { st } of all)
      for (const step of st.filter((x) => x.kind === "check")) {
        expect(step.check!.logical).toBeLessThan(step.regs!.limit);
        expect(step.check!.physical).toBe(
          step.regs!.base + step.check!.logical,
        );
      }
  });

  it("the same input gives the same steps", () => {
    expect(runContiguous(sc("textbook"), "next")).toEqual(
      runContiguous(sc("textbook"), "next"),
    );
  });

  it("every step time matches CT_NS", () => {
    const st = runContiguous(sc("textbook"), "first");
    for (const s of st) {
      if (s.kind === "request") expect(s.ns).toBe(CT_NS.request);
      if (s.kind === "examine") expect(s.ns).toBe(CT_NS.examine);
      if (s.kind === "load") expect(s.ns).toBeCloseTo(loadNs(s.size!), 6);
    }
  });
});

describe("validation", () => {
  const mem = silberschatzHoles();
  it("rejects a size of 0, a size above memory, a duplicate name and freeing an unknown name", () => {
    expect(
      validateContiguous(mem, [{ op: "alloc", p: "X", size: 0 }]),
    ).toHaveLength(1);
    expect(
      validateContiguous(mem, [{ op: "alloc", p: "X", size: 5000 }]),
    ).toHaveLength(1);
    expect(
      validateContiguous(mem, [
        { op: "alloc", p: "X", size: 10 },
        { op: "alloc", p: "X", size: 10 },
      ]),
    ).toHaveLength(1);
    expect(validateContiguous(mem, [{ op: "free", p: "Z" }])).toHaveLength(1);
    expect(validateContiguous(mem, [{ op: "free", p: "OS" }])).toHaveLength(1);
    expect(() =>
      runContiguous(
        { part: "variable", initial: () => mem, ops: [{ op: "free", p: "Z" }] },
        "first",
      ),
    ).toThrow();
  });
  it("accepts every built-in scenario", () => {
    for (const s of CT_SCENARIOS)
      expect(validateContiguous(s.initial(), s.ops)).toEqual([]);
  });
});
