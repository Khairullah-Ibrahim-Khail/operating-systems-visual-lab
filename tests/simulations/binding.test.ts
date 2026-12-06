import { describe, expect, it } from "vitest";
import {
  bindingStages,
  BASE,
  LIMIT,
  protection,
  segmentation,
  swapping,
} from "@/simulations/memory/binding";

describe("address binding", () => {
  it("the address is unknown after compiling and becomes a virtual address at load time (ASLR)", () => {
    for (const os of ["linux", "windows"] as const) {
      const st = bindingStages(os);
      expect(st.map((s) => s.stage)).toEqual([
        "compile",
        "link",
        "load",
        "run",
      ]);
      expect(st[0].address).toMatch(/unknown/);
      expect(st[3].address).toMatch(/VA .* → PA/);
    }
  });
});

describe("protection", () => {
  const st = protection();
  it("base/limit: inside the limit the base is added; outside it traps", () => {
    const ok = st.find((s) => s.scheme === "baselimit" && s.ok)!;
    expect(ok.physical).toBe(BASE + ok.logical);
    expect(
      st.find((s) => s.scheme === "baselimit" && !s.ok)!.logical,
    ).toBeGreaterThanOrEqual(LIMIT);
  });
  it("paging: write to read-only code, execute on the NX stack and user access to kernel pages all fault", () => {
    const reasons = st
      .filter((s) => s.scheme === "paging" && !s.ok)
      .map((s) => s.reason);
    expect(reasons).toEqual(["readonly", "nx", "kernel"]);
  });
});

describe("segmentation", () => {
  it("linear address = segment base + offset; x86-64 uses FS (Linux) / GS (Windows) for per-thread data", () => {
    for (const s of segmentation("linux"))
      expect(s.linear).toBe(s.descriptor.base + s.offset);
    expect(segmentation("linux")[2].instr).toContain("fs:");
    expect(segmentation("windows")[2].instr).toContain("gs:");
  });
});

describe("swapping", () => {
  it("a blocked process is swapped out to admit a new one and later swapped back elsewhere", () => {
    const st = swapping();
    const out = st.find((s) => s.event === "swapOut")!;
    expect(out.backing).toContain("P2");
    const back = st.find((s) => s.event === "swapIn")!;
    expect(back.memory[0]!.name).toBe("P2");
    expect(back.backing).not.toContain("P2");
  });
});
