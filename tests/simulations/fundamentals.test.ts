import { describe, expect, it } from "vitest";
import {
  HIERARCHY,
  hierarchySteps,
  twoProcesses,
} from "@/simulations/memory/fundamentals";

describe("memory hierarchy", () => {
  it("each level is larger and slower than the one above; a page fault costs far more than a DRAM read", () => {
    for (let i = 1; i < HIERARCHY.length; i++)
      expect(HIERARCHY[i].ns).toBeGreaterThan(HIERARCHY[i - 1].ns);
    const st = hierarchySteps();
    const total = (l: number) => st.filter((s) => s.load === l).at(-1)!.ns;
    expect(total(3) / total(2)).toBeGreaterThan(500);
    expect(st.filter((s) => s.load === 2).map((s) => s.hit)).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });
});

describe("virtual memory basics", () => {
  it("the same virtual address maps to different places in different processes", () => {
    const rows = twoProcesses();
    const a = rows.find((r) => r.proc === "A" && r.region === "code")!;
    const b = rows.find((r) => r.proc === "B" && r.region === "code")!;
    expect(a.va).toBe(b.va);
    expect(a.frame).not.toBe(b.frame);
    expect(rows.some((r) => r.where === "disk")).toBe(true);
  });
});
