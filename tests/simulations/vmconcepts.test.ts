import { describe, expect, it } from "vitest";
import {
  conceptTrace,
  runPff,
  runReadahead,
  workingSets,
} from "@/simulations/memory/vmconcepts";

const trace = conceptTrace();

describe("working set", () => {
  it("WS(t, Δ) holds exactly the distinct pages of the last Δ references", () => {
    const ws = workingSets(trace, 6);
    const t = 40;
    expect(ws[t].ws).toEqual(
      [...new Set(trace.slice(t - 5, t + 1))].sort((a, b) => a - b),
    );
    expect(ws[t].size).toBeLessThanOrEqual(6);
  });
  it("a larger window gives a working set at least as large", () => {
    const a = workingSets(trace, 4);
    const b = workingSets(trace, 10);
    a.forEach((x, i) => expect(b[i].size).toBeGreaterThanOrEqual(x.size));
  });
});

describe("page-fault frequency", () => {
  it("a high fault rate adds frames; a low one removes them", () => {
    const st = runPff(trace, 0.1, 0.3);
    expect(st.some((s) => s.event === "grow")).toBe(true);
    for (const s of st) expect(s.resident.length).toBeLessThanOrEqual(s.frames);
  });
});

describe("prepaging", () => {
  it("readahead needs far fewer faults and requests than demand paging, and finishes sooner", () => {
    const d = runReadahead("demand").at(-1)!.stats;
    const l = runReadahead("linux").at(-1)!.stats;
    const w = runReadahead("windows").at(-1)!.stats;
    expect(d.requests).toBe(32);
    expect(l.requests).toBeLessThan(8);
    expect(w.requests).toBe(4);
    expect(l.ticks).toBeLessThan(d.ticks);
    expect(l.faults).toBeLessThan(d.faults);
  });
  it("Linux starts the next, larger window asynchronously when the marked page is reached", () => {
    const st = runReadahead("linux");
    const asyncs = st.filter((s) => s.event === "asyncRa");
    expect(asyncs.length).toBeGreaterThan(0);
    expect(asyncs[0].io!.sync).toBe(false);
    expect(asyncs[0].io!.n).toBe(8);
  });
});
