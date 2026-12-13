import { describe, expect, it } from "vitest";
import {
  BIND_TIMES,
  IMAGE_SIZE,
  MEM_SIZE,
  RB_NS,
  ownerAt,
  runBinding,
  type BindTime,
  type RbStep,
} from "@/simulations/memory/relocation";

const of = (st: RbStep[], kind: RbStep["kind"]) =>
  st.filter((s) => s.kind === kind);
const accesses = (st: RbStep[]) =>
  of(st, "exec").filter((s) => s.logical !== null);

describe("compile-time binding (absolute code for 0x4000)", () => {
  const st = runBinding("compile");
  it("the compiler writes 0x4040 into both address fields; there is no relocation table", () => {
    expect(of(st, "compile")[0].state.fields).toEqual([0x4040, 0x4040]);
    expect(of(st, "link")[0].state.relocTable).toBe(false);
    expect(of(st, "patch")).toHaveLength(0);
  });
  it("logical = physical: the CPU uses 0x4040 as it is", () => {
    for (const a of accesses(st)) expect(a.physical).toBe(a.logical);
    expect(accesses(st)[0]).toMatchObject({
      logical: 0x4040,
      physical: 0x4040,
    });
  });
  it("after the swap it must wait for 0x4000 (J3 is there), then come back to exactly 0x4000", () => {
    expect(of(st, "otherLoad")[0].at).toBe(0x4000);
    expect(of(st, "swapWait")).toHaveLength(1);
    expect(of(st, "swapIn")[0].at).toBe(0x4000);
  });
  it("the bug writes to 0x4000 + 0x1400 = 0x5400, inside J2, and nothing stops it", () => {
    const c = of(st, "corrupt")[0];
    expect(c).toMatchObject({ logical: 0x5400, physical: 0x5400 });
    expect(c.state.corrupted).toBe("J2");
    expect(of(st, "trap")).toHaveLength(0);
  });
});

describe("load-time binding (relocatable code, patched by the loader)", () => {
  const st = runBinding("load");
  it("the object file holds 0x0040 and a relocation table with two entries", () => {
    expect(of(st, "link")[0].state).toMatchObject({
      fields: [0x40, 0x40],
      relocTable: true,
    });
  });
  it("the loader patches both fields: 0x0040 + 0x4000 = 0x4040, in 2 × 10 ns", () => {
    const p = of(st, "patch");
    expect(p.map((x) => x.patch)).toEqual([
      { offset: 0x001, from: 0x40, to: 0x4040 },
      { offset: 0x009, from: 0x40, to: 0x4040 },
    ]);
    expect(p.reduce((a, x) => a + x.ns, 0)).toBe(2 * RB_NS.patch);
  });
  it("after patching, logical = physical, and it also has to come back to 0x4000", () => {
    for (const a of accesses(st)) expect(a.physical).toBe(a.logical);
    expect(of(st, "swapIn")[0].at).toBe(0x4000);
    expect(of(st, "corrupt")[0].state.corrupted).toBe("J2");
  });
});

describe("execution-time binding (base and limit registers)", () => {
  const st = runBinding("exec");
  it("the fields keep the logical address 0x0040; no patching", () => {
    expect(of(st, "link")[0].state.fields).toEqual([0x40, 0x40]);
    expect(of(st, "patch")).toHaveLength(0);
  });
  it("loaded at 0x4000: base 0x4000, limit 0x1000; logical 0x40 → physical 0x4040", () => {
    expect(of(st, "setRegs")[0].state.regs).toEqual({
      base: 0x4000,
      limit: 0x1000,
    });
    expect(accesses(st)[0]).toMatchObject({ logical: 0x40, physical: 0x4040 });
  });
  it("swapped back in at 0x8000 at once (J3 has 0x4000): same logical 0x40 → physical 0x8040", () => {
    expect(of(st, "swapWait")).toHaveLength(0);
    expect(of(st, "swapIn")[0].at).toBe(0x8000);
    expect(of(st, "setRegs")[1].state.regs).toEqual({
      base: 0x8000,
      limit: 0x1000,
    });
    expect(accesses(st).at(-1)).toMatchObject({
      logical: 0x40,
      physical: 0x8040,
    });
  });
  it("the bug uses logical 0x1400 ≥ limit 0x1000: a trap, the program is ended, J2 is safe", () => {
    const tr = of(st, "trap")[0];
    expect(tr).toMatchObject({ logical: 0x1400, physical: null });
    expect(of(st, "kill")[0].state).toMatchObject({
      appState: "killed",
      appAt: null,
      corrupted: null,
    });
    expect(of(st, "corrupt")).toHaveLength(0);
  });
  it("the swap round trip costs 20 µs write + 80 µs read + 2 µs registers, with no 5 ms wait", () => {
    const swap = st.filter(
      (s) =>
        s.kind === "swapOut" ||
        s.kind === "swapIn" ||
        (s.kind === "setRegs" && s.op === 5),
    );
    expect(swap.reduce((a, s) => a + s.ns, 0)).toBe(
      RB_NS.ssdWrite + RB_NS.ssdRead + RB_NS.setRegs,
    );
  });
});

describe("every mode", () => {
  const all = BIND_TIMES.map((m) => [m, runBinding(m)] as [BindTime, RbStep[]]);
  it("counter goes 0 → 1 → 2 before the swap and 3 after it: the data survives the trip", () => {
    for (const [, st] of all) {
      const writes = accesses(st).filter((s) => s.instr!.access === "write");
      expect(writes.map((w) => w.state.counter)).toEqual([1, 2, 3]);
    }
  });
  it("blocks always cover all 64 KiB with no gap, and the program is 4 KiB when in RAM", () => {
    for (const [, st] of all)
      for (const s of st) {
        let at = 0;
        for (const b of s.state.blocks) {
          expect(b.start).toBe(at);
          at += b.size;
        }
        expect(at).toBe(MEM_SIZE);
        const app = s.state.blocks.find((b) => b.owner === "app");
        expect(!!app).toBe(s.state.appAt !== null);
        if (app)
          expect(app).toMatchObject({ start: s.state.appAt, size: IMAGE_SIZE });
      }
  });
  it("every access before the bug lands inside the program’s own block", () => {
    for (const [, st] of all)
      for (const a of accesses(st)) {
        expect(ownerAt(a.state.blocks, a.physical!)).toBe("app");
      }
  });
  it("time only moves forward and is the sum of the step times; runs are repeatable", () => {
    for (const [m, st] of all) {
      let t = 0;
      for (const s of st) {
        t += s.ns;
        expect(s.t).toBeCloseTo(t, 6);
      }
      expect(runBinding(m)).toEqual(st);
    }
  });
});
