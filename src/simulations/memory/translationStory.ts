/**
 * The address-translation lab tells one story: follow one virtual address to RAM.
 *
 * This module is pure: it reads the steps of the x86-64 virtual-memory engine (`runVm` in vm.ts)
 * and groups them into the four phases the lab shows, and it adds real-world timings. It never
 * changes what the engine decided; it only describes it.
 *
 *   1. Split   – the core forms the virtual address and splits it into 4 table indexes + offset.
 *   2. Look up – the MMU searches the L1 TLB, then the second-level TLB (STLB), for the page.
 *   3. Walk    – on a miss the MMU reads PML4 → PDPT → PD → PT in RAM (and on a page fault the
 *                kernel fixes the tables and brings the page in).
 *   4. Access  – the physical address goes out and the byte is read or written.
 */
import { CACHE_CYCLES, type VmKind, type VmStep } from './vm';

export type Phase = 'split' | 'lookup' | 'walk' | 'access';
export const PHASES: readonly Phase[] = ['split', 'lookup', 'walk', 'access'];

const PHASE_OF: Record<VmKind, Phase> = {
  access: 'split',
  tlbHit: 'lookup',
  tlbMiss: 'lookup',
  stlbHit: 'lookup',
  stlbMiss: 'lookup',
  adSet: 'walk',
  nvmeSubmit: 'walk',
  irq: 'walk',
  pwcHit: 'walk',
  walk: 'walk',
  fault: 'walk',
  allocTable: 'walk',
  reclaim: 'walk',
  zeroFill: 'walk',
  readFile: 'walk',
  mapCache: 'walk',
  swapIn: 'walk',
  pteSet: 'walk',
  tlbFill: 'walk',
  physical: 'access',
};

export const phaseOf = (kind: VmKind): Phase => PHASE_OF[kind];

/** Clock of the simulated core. Cycle counts from the engine become nanoseconds with it. */
export const CPU_GHZ = 4;

/**
 * Typical costs of the kernel's page-fault work (Linux and Windows are close at this level of
 * detail). Sources: measured minor-fault cost of about 0.5–1 µs on current x86-64; a 4 KiB random
 * read from an NVMe SSD of about 60–100 µs; a 4 KiB write of about 20 µs.
 */
export const KERNEL_NS = {
  /** Exception entry, saving state, finding the VMA. */
  fault: 400,
  /** Zeroing a fresh 4 KiB table frame and linking it. */
  allocTable: 300,
  /** Zeroing a fresh 4 KiB data page. */
  zeroFill: 500,
  /** Mapping a page that is already in the page cache. */
  mapCache: 200,
  /** Building the NVMe command and writing the SSD's doorbell register over PCIe. */
  nvmeSubmit: 1_500,
  /** The SSD reads 4 KiB from flash and copies it into RAM by DMA (the process sleeps meanwhile). */
  readFile: 75_000,
  swapIn: 75_000,
  /** The SSD copies a dirty anonymous page from RAM by DMA and writes it to flash. */
  swapOut: 15_000,
  /** MSI-X interrupt, the completion handler, and waking the sleeping process. */
  irq: 3_500,
  /** Dropping a clean page (it can be re-read from its file). */
  drop: 300,
  /** Writing the page-table entry. */
  pteSet: 50,
} as const;

/** One cycle for an L1 TLB probe (it is searched in parallel with the L1 lookup). */
export const TLB_CYCLES = 1;
/** Extra cycles for a second-level TLB lookup after an L1 TLB miss (about 7–9 on current x86-64). */
export const STLB_CYCLES = 8;

/** Time this one engine step costs, in nanoseconds. */
export function stepNs(s: VmStep): number {
  const cyc = (c: number) => c / CPU_GHZ;
  switch (s.kind) {
    case 'access':
      return 0;
    case 'tlbHit':
    case 'tlbMiss':
    case 'tlbFill':
      return cyc(TLB_CYCLES);
    case 'stlbHit':
    case 'stlbMiss':
      return cyc(STLB_CYCLES);
    case 'adSet':
      // A locked read-modify-write of the page-table entry.
      return s.cache ? cyc(s.cache.cycles) : 0;
    case 'nvmeSubmit':
      return KERNEL_NS.nvmeSubmit;
    case 'irq':
      return KERNEL_NS.irq;
    case 'pwcHit':
      // The page-walk cache sits next to the TLB: about as fast as an L1 hit.
      return cyc(CACHE_CYCLES.L1);
    case 'walk':
    case 'physical':
      return s.cache ? cyc(s.cache.cycles) : 0;
    case 'fault':
      return KERNEL_NS.fault;
    case 'allocTable':
      return KERNEL_NS.allocTable;
    case 'zeroFill':
      return KERNEL_NS.zeroFill;
    case 'mapCache':
      return KERNEL_NS.mapCache;
    case 'readFile':
      return KERNEL_NS.readFile;
    case 'swapIn':
      return KERNEL_NS.swapIn;
    case 'reclaim':
      return s.data.action === 'swapOut' ? KERNEL_NS.swapOut : KERNEL_NS.drop;
    case 'pteSet':
      return KERNEL_NS.pteSet;
  }
}

/** What happened to one memory access, summarised from its engine steps. */
export interface AccessStory {
  /** Index of the access (VmStep.n). */
  n: number;
  /** Engine step indexes [first, last] belonging to this access. */
  from: number;
  to: number;
  tlbHit: boolean;
  /** Table levels actually read in RAM or cache (4 = PML4 … 1 = PT). */
  levelsRead: number[];
  /** Upper levels skipped thanks to the page-walk cache. */
  pwc: boolean;
  fault: null | { type: string; major: boolean };
  /** Total time of this access in ns, and per phase. */
  ns: number;
  phaseNs: Record<Phase, number>;
}

export function accessStories(steps: VmStep[]): AccessStory[] {
  const out: AccessStory[] = [];
  steps.forEach((s, i) => {
    let a = out[out.length - 1];
    if (!a || a.n !== s.n) {
      a = { n: s.n, from: i, to: i, tlbHit: false, levelsRead: [], pwc: false, fault: null, ns: 0, phaseNs: { split: 0, lookup: 0, walk: 0, access: 0 } };
      out.push(a);
    }
    a.to = i;
    const ns = stepNs(s);
    a.ns += ns;
    a.phaseNs[phaseOf(s.kind)] += ns;
    if (s.kind === 'tlbHit' || s.kind === 'stlbHit') a.tlbHit = true;
    if (s.kind === 'walk' && s.level) a.levelsRead.push(s.level);
    if (s.kind === 'pwcHit') a.pwc = true;
    if (s.kind === 'fault') a.fault = { type: String(s.data.type), major: Number(s.data.major) === 1 };
  });
  return out;
}

export interface RunSummary {
  accesses: number;
  tlbHits: number;
  /** 0…1 */
  hitRatio: number;
  minorFaults: number;
  majorFaults: number;
  /** Average time per access in ns, including faults. */
  avgNs: number;
  /** Average time of the accesses that did not fault. */
  avgNoFaultNs: number;
}

export function summarize(stories: AccessStory[]): RunSummary {
  const n = stories.length;
  const hits = stories.filter((s) => s.tlbHit).length;
  const clean = stories.filter((s) => !s.fault);
  const sum = (xs: AccessStory[]) => xs.reduce((t, s) => t + s.ns, 0);
  return {
    accesses: n,
    tlbHits: hits,
    hitRatio: n ? hits / n : 0,
    minorFaults: stories.filter((s) => s.fault && !s.fault.major).length,
    majorFaults: stories.filter((s) => s.fault?.major).length,
    avgNs: n ? sum(stories) / n : 0,
    avgNoFaultNs: clean.length ? sum(clean) / clean.length : 0,
  };
}

/**
 * Textbook effective access time with a TLB and an L-level page table, when every table read
 * and the data read go to RAM (no caches): a hit costs one TLB probe and one memory read, a miss
 * costs the probe plus L table reads plus the data read (Silberschatz, Operating System Concepts,
 * 10th ed., §9.3.2, where L = 1).
 */
export function effectiveAccessNs(hitRatio: number, tlbNs: number, memNs: number, levels: number): number {
  const h = Math.min(1, Math.max(0, hitRatio));
  return h * (tlbNs + memNs) + (1 - h) * (tlbNs + (levels + 1) * memNs);
}
