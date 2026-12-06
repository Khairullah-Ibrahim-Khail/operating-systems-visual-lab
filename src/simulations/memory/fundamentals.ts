/**
 * Fundamentals.
 *
 * Memory hierarchy: one load is looked up level by level until a level has the data. Sizes and
 * latencies are typical for a 2024 desktop x86-64 CPU (they vary by model).
 *
 * Virtual memory: two processes use the same virtual address; each one's page table maps it to a
 * different physical frame (or to nothing in RAM yet).
 */

export interface Level {
  key: "reg" | "l1" | "l2" | "l3" | "dram" | "ssd";
  size: string;
  /** Typical latency in nanoseconds. */
  ns: number;
}

export const HIERARCHY: Level[] = [
  { key: "reg", size: "16 × 64-bit", ns: 0.25 },
  { key: "l1", size: "48 KiB", ns: 1 },
  { key: "l2", size: "2 MiB", ns: 3.5 },
  { key: "l3", size: "36 MiB", ns: 12 },
  { key: "dram", size: "32 GiB", ns: 80 },
  { key: "ssd", size: "2 TB", ns: 60000 },
];

export interface HierStep {
  /** Which load (0–3) and where it was found. */
  load: number;
  level: Level["key"];
  /** Levels looked at so far for this load. */
  visited: Level["key"][];
  hit: boolean;
  ns: number;
}

/** Four loads: one served by a register, one by L1, one by DRAM and one that page-faults to the SSD. */
export function hierarchySteps(): HierStep[] {
  const found: Level["key"][] = ["reg", "l1", "dram", "ssd"];
  const out: HierStep[] = [];
  found.forEach((target, load) => {
    const visited: Level["key"][] = [];
    let ns = 0;
    for (const lv of HIERARCHY) {
      visited.push(lv.key);
      ns += lv.ns;
      const hit = lv.key === target;
      out.push({ load, level: lv.key, visited: [...visited], hit, ns });
      if (hit) break;
    }
  });
  return out;
}

export interface VaMapping {
  proc: "A" | "B";
  va: number;
  region: string;
  frame: number | null;
  where: "ram" | "disk" | "none";
}

/** Same virtual addresses in two processes, different physical places. */
export function twoProcesses(): VaMapping[] {
  return [
    {
      proc: "A",
      va: 0x555555554000,
      region: "code",
      frame: 0x1a3c,
      where: "ram",
    },
    {
      proc: "B",
      va: 0x555555554000,
      region: "code",
      frame: 0x2b17,
      where: "ram",
    },
    {
      proc: "A",
      va: 0x555555559000,
      region: "heap",
      frame: 0x1a40,
      where: "ram",
    },
    {
      proc: "B",
      va: 0x555555559000,
      region: "heap",
      frame: null,
      where: "disk",
    },
    {
      proc: "A",
      va: 0x7ffffffde000,
      region: "stack",
      frame: 0x1a51,
      where: "ram",
    },
    {
      proc: "B",
      va: 0x7ffffffde000,
      region: "stack",
      frame: 0x2b20,
      where: "ram",
    },
    {
      proc: "A",
      va: 0x7f0000000000,
      region: "unmapped",
      frame: null,
      where: "none",
    },
  ];
}
