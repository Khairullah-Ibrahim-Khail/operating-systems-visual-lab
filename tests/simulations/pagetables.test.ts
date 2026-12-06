import { describe, expect, it } from "vitest";
import {
  hashedTable,
  invertedTable,
  multilevel,
} from "@/simulations/memory/pagetables";
import { processLayout } from "@/simulations/memory/vm";

describe("multilevel page tables", () => {
  it("a process needs a handful of 4 KiB tables instead of a 512 GiB flat table", () => {
    const m = multilevel(processLayout("linux").vmas);
    expect(m.flatBytes).toBe(512 * 2 ** 30);
    expect(m.tables.filter((t) => t.level === 4)).toHaveLength(1);
    expect(m.tables.length).toBeLessThan(12);
    expect(m.multilevelBytes).toBe(m.tables.length * 4096);
    // Every used non-leaf entry has its child table.
    for (const t of m.tables.filter((x) => x.level > 1))
      for (const e of t.used)
        expect(
          m.tables.some(
            (c) =>
              c.level === t.level - 1 &&
              c.path.join() === [...t.path, e].join(),
          ),
        ).toBe(true);
  });
});

describe("hashed page table", () => {
  it("spreads pages over buckets; a present page is found, an absent one is a fault", () => {
    const vpns = [
      0x555555554, 0x555555555, 0x555555559, 0x55555555a, 0x7ffff7dc0,
      0x7ffffffde,
    ];
    const st = hashedTable(vpns, [vpns[2], 0x55555555b]);
    const last = st.at(-1)!;
    expect(
      new Set(vpns.map((v) => st.find((s) => s.vpn === v)!.bucket)).size,
    ).toBeGreaterThan(1);
    expect(st.at(-2)!.found).toBe(true);
    expect(last.found).toBe(false);
  });
});

describe("inverted page table", () => {
  it("finds (pid, vpn) by following the chain; the frame number is where it matched", () => {
    const st = invertedTable(
      [
        [1, 5],
        [2, 5],
        [1, 6],
        [2, 9],
      ],
      [
        [2, 5],
        [1, 9],
      ],
    );
    expect(st[0].frame).toBe(1);
    expect(st[1].frame).toBeNull();
  });
});
