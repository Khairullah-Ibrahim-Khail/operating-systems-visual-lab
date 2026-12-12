import { describe, expect, it } from 'vitest';
import { processLayout, runVm, type VmKind } from '@/simulations/memory/vm';
import {
  CPU_GHZ,
  KERNEL_NS,
  PHASES,
  TLB_CYCLES,
  accessStories,
  effectiveAccessNs,
  phaseOf,
  stepNs,
  summarize,
} from '@/simulations/memory/translationStory';

describe('effective access time (Silberschatz §9.3.2)', () => {
  it('matches the textbook example: 10 ns memory, single-level table, TLB time ignored', () => {
    // 0.80 × 10 + 0.20 × 20 = 12 ns; 0.99 × 10 + 0.01 × 20 = 10.1 ns
    expect(effectiveAccessNs(0.8, 0, 10, 1)).toBeCloseTo(12, 10);
    expect(effectiveAccessNs(0.99, 0, 10, 1)).toBeCloseTo(10.1, 10);
  });
  it('extends to a four-level walk', () => {
    // hit: 1 + 100 = 101; miss: 1 + 5 × 100 = 501; 0.98 × 101 + 0.02 × 501 = 98.98 + 10.02 = 109
    expect(effectiveAccessNs(0.98, 1, 100, 4)).toBeCloseTo(109, 10);
  });
  it('clamps the hit ratio and never decreases as hits fall', () => {
    expect(effectiveAccessNs(1.5, 1, 100, 4)).toBe(effectiveAccessNs(1, 1, 100, 4));
    const xs = [1, 0.9, 0.5, 0.1, 0].map((h) => effectiveAccessNs(h, 1, 100, 4));
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
  });
});

describe('phases', () => {
  it('puts every engine step kind into one of the four phases', () => {
    const kinds: VmKind[] = ['access', 'tlbHit', 'tlbMiss', 'stlbHit', 'stlbMiss', 'adSet', 'nvmeSubmit', 'irq', 'walk', 'pwcHit', 'fault', 'allocTable', 'reclaim', 'zeroFill', 'readFile', 'mapCache', 'swapIn', 'pteSet', 'tlbFill', 'physical'];
    for (const k of kinds) expect(PHASES).toContain(phaseOf(k));
    expect(phaseOf('access')).toBe('split');
    expect(phaseOf('tlbMiss')).toBe('lookup');
    expect(phaseOf('walk')).toBe('walk');
    expect(phaseOf('physical')).toBe('access');
  });
});

describe('access stories (hand-traced run)', () => {
  // One fresh anonymous page. Access 0 writes it for the first time; access 1 reads it again.
  // Hand trace:
  //   access 0: TLB miss → walk reads the PML4 (level 4), whose entry is not present → page fault,
  //             zero-fill (minor): the kernel allocates the PDPT, PD and PT, zeroes a frame, sets
  //             the PTE, refills the TLB, and the write completes.
  //   access 1: same page → TLB hit; same 64-byte line (0x10 and 0x20) → L1d hit (4 cycles).
  const steps = runVm({
    os: 'linux',
    vmas: [{ name: 'heap', start: 0x555555559000, pages: 1, kind: 'anon', perm: 'rw-' }],
    frames: 12,
    tlbSize: 2,
    accesses: [
      { va: 0x555555559010, op: 'write' },
      { va: 0x555555559020, op: 'read' },
    ],
  });
  const stories = accessStories(steps);

  it('groups the steps by access, contiguously and completely', () => {
    expect(stories.map((s) => s.n)).toEqual([0, 1]);
    expect(stories[0].from).toBe(0);
    expect(stories[1].from).toBe(stories[0].to + 1);
    expect(stories[1].to).toBe(steps.length - 1);
  });

  it('first access: TLB miss, walk stops at the PML4, minor zero-fill fault', () => {
    const a = stories[0];
    expect(a.tlbHit).toBe(false);
    expect(a.levelsRead).toEqual([4]);
    expect(a.fault).toEqual({ type: 'zeroFill', major: false });
    const kernel = KERNEL_NS.fault + 3 * KERNEL_NS.allocTable + KERNEL_NS.zeroFill + KERNEL_NS.pteSet;
    expect(a.phaseNs.walk).toBeGreaterThanOrEqual(kernel);
  });

  it('second access: TLB hit and an L1 hit = 1 + 4 cycles = 1.25 ns at 4 GHz', () => {
    const a = stories[1];
    expect(a.tlbHit).toBe(true);
    expect(a.fault).toBeNull();
    expect(a.levelsRead).toEqual([]);
    expect(a.ns).toBeCloseTo((TLB_CYCLES + 4) / CPU_GHZ, 10);
  });

  it('summarises hits and faults', () => {
    expect(summarize(stories)).toMatchObject({ accesses: 2, tlbHits: 1, hitRatio: 0.5, minorFaults: 1, majorFaults: 0 });
  });
});

describe('invariants on the full lab scenario', () => {
  for (const os of ['linux', 'windows'] as const) {
    const layout = processLayout(os);
    const steps = runVm({ os, vmas: layout.vmas, frames: layout.frames, tlbSize: 4, accesses: layout.accesses });
    const stories = accessStories(steps);
    const last = steps.at(-1)!.stats;

    it(`${os}: every access has a story and every step belongs to exactly one`, () => {
      expect(stories).toHaveLength(layout.accesses.length);
      expect(stories.reduce((t, s) => t + (s.to - s.from + 1), 0)).toBe(steps.length);
    });
    it(`${os}: phase times add up to the access time; total equals the sum of step costs`, () => {
      for (const s of stories) {
        const parts = PHASES.reduce((t, p) => t + s.phaseNs[p], 0);
        expect(parts).toBeCloseTo(s.ns, 6);
      }
      const total = steps.reduce((t, s) => t + stepNs(s), 0);
      expect(stories.reduce((t, s) => t + s.ns, 0)).toBeCloseTo(total, 6);
    });
    it(`${os}: counts agree with the engine's own statistics`, () => {
      const sum = summarize(stories);
      expect(sum.tlbHits).toBe(last.tlbHits);
      expect(sum.minorFaults).toBe(last.minor);
      expect(sum.majorFaults).toBe(last.major);
    });
    it(`${os}: a TLB hit never reads a page table`, () => {
      for (const s of stories.filter((x) => x.tlbHit)) expect(s.levelsRead).toEqual([]);
    });
  }
});

describe('an SSD read costs about 80 µs in total', () => {
  it('doorbell + DMA + interrupt = 1.5 + 75 + 3.5 = 80 µs (typical NVMe 4 KiB random read)', () => {
    expect(KERNEL_NS.nvmeSubmit + KERNEL_NS.readFile + KERNEL_NS.irq).toBe(80_000);
    // A swap-out write: 1.5 + 15 + 3.5 = 20 µs.
    expect(KERNEL_NS.nvmeSubmit + KERNEL_NS.swapOut + KERNEL_NS.irq).toBe(20_000);
  });
  it('an STLB hit costs 1 + 8 cycles before the data access, and skips the walk', () => {
    const layout = processLayout('linux');
    const steps = runVm({ os: 'linux', vmas: layout.vmas, frames: layout.frames, tlbSize: 4, accesses: layout.accesses });
    const a5 = accessStories(steps)[5];
    expect(a5.tlbHit).toBe(true);
    expect(a5.levelsRead).toEqual([]);
    expect(a5.phaseNs.lookup).toBeCloseTo((TLB_CYCLES + 8) / CPU_GHZ, 10);
  });
});
