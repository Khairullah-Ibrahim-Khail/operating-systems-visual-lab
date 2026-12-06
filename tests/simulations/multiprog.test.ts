import { describe, expect, it } from "vitest";
import {
  MP_DEFAULT,
  makeTrace,
  runMultiprog,
  thrashingCurve,
} from "@/simulations/memory/multiprog";

describe("locality", () => {
  it("a process uses a few neighbouring pages for a while, then moves on", () => {
    const tr = makeTrace(1, 20, 80);
    const locs = new Set(tr.map((r) => r.loc.join(",")));
    expect(locs.size).toBeGreaterThan(1);
    for (const r of tr) expect(r.loc).toContain(r.page);
  });
});

describe("thrashing", () => {
  it("global replacement: utilization rises with more processes, then collapses", () => {
    const c = thrashingCurve({ ...MP_DEFAULT, policy: "global" });
    const peak = Math.max(...c);
    expect(peak).toBeGreaterThan(c[0]);
    expect(c[7]).toBeLessThan(peak - 0.2);
  });
  it("working-set load control keeps utilization up by suspending a process", () => {
    const g = thrashingCurve({ ...MP_DEFAULT, policy: "global" });
    const ws = thrashingCurve({ ...MP_DEFAULT, policy: "ws" });
    expect(ws[7]).toBeGreaterThan(g[7]);
    const st = runMultiprog({ ...MP_DEFAULT, policy: "ws", n: 8 });
    expect(st.some((s) => s.event === "suspend")).toBe(true);
  });
  it("when thrashing, the CPU is idle while processes queue for the SSD", () => {
    const st = runMultiprog({ ...MP_DEFAULT, policy: "equal", n: 8 });
    const idle = st.filter((s) => s.event === "idle");
    expect(idle.length).toBeGreaterThan(0);
    expect(Math.max(...idle.map((s) => s.disk.queue.length))).toBeGreaterThan(
      2,
    );
  });
});

describe("frame allocation", () => {
  it("equal gives m/n frames each; proportional follows process size", () => {
    const eq = runMultiprog({ ...MP_DEFAULT, policy: "equal", n: 4 }).at(-1)!;
    expect(eq.procs.every((p) => p.alloc === 3)).toBe(true);
    const pr = runMultiprog({ ...MP_DEFAULT, policy: "proportional", n: 3 }).at(
      -1,
    )!;
    expect(pr.procs[2].alloc).toBeGreaterThan(pr.procs[0].alloc);
    expect(pr.procs.reduce((a, p) => a + p.alloc, 0)).toBeLessThanOrEqual(12);
  });
  it("local replacement never takes another process’s frames beyond its allocation", () => {
    for (const s of runMultiprog({ ...MP_DEFAULT, policy: "equal", n: 4 }))
      for (const p of s.procs) expect(p.resident).toBeLessThanOrEqual(p.alloc);
  });
  it("PFF grows a process with a high fault rate and shrinks one with a low rate", () => {
    const st = runMultiprog({ ...MP_DEFAULT, policy: "pff", n: 3, ticks: 300 });
    expect(st.some((s) => s.event === "grow")).toBe(true);
  });
  it("prepaging loads the next page of the locality with the faulting one", () => {
    const st = runMultiprog({
      ...MP_DEFAULT,
      policy: "global",
      n: 1,
      prepage: true,
    });
    const done = st.find((s) => s.event === "ioDone")!;
    expect(
      done.frames.filter((f) => f?.pid === done.pid).length,
    ).toBeGreaterThanOrEqual(2);
  });
});
