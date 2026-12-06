/**
 * Paged address translation with a TLB (Silberschatz §9.3): virtual address → page number and
 * offset → TLB lookup → page table → frame → physical address. A page that is not present
 * causes a page fault: the OS loads it from disk into a free frame (or evicts the least recently
 * used page), updates the page table and TLB, and the access is repeated.
 */

export interface TransConfig {
  /** Page size in bytes (power of two). */
  pageSize: number;
  frames: number;
  tlbSize: number;
}

export type TransKind = 'split' | 'tlbHit' | 'tlbMiss' | 'ptHit' | 'fault' | 'evict' | 'load' | 'physical';

export interface PageEntry {
  frame: number | null;
  valid: boolean;
  lastUse: number;
}

export interface TransStep {
  kind: TransKind;
  /** Index of the address in the access list. */
  n: number;
  va: number;
  page: number;
  offset: number;
  frame: number | null;
  pa: number | null;
  victim?: number;
  tlb: Array<{ page: number; frame: number }>;
  pageTable: Record<number, PageEntry>;
  memory: Array<number | null>;
  stats: { accesses: number; tlbHits: number; faults: number };
}

const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function translate(addresses: number[], cfg: TransConfig, preload: Record<number, number> = {}): TransStep[] {
  const pt: Record<number, PageEntry> = {};
  const memory: Array<number | null> = Array.from({ length: cfg.frames }, () => null);
  for (const [p, f] of Object.entries(preload)) {
    pt[Number(p)] = { frame: f, valid: true, lastUse: -1 };
    memory[f] = Number(p);
  }
  const tlb: Array<{ page: number; frame: number }> = [];
  const stats = { accesses: 0, tlbHits: 0, faults: 0 };
  const steps: TransStep[] = [];
  let clock = 0;
  addresses.forEach((va, n) => {
    const page = Math.floor(va / cfg.pageSize);
    const offset = va % cfg.pageSize;
    stats.accesses++;
    const push = (kind: TransKind, frame: number | null, extra: Partial<TransStep> = {}) =>
      steps.push({ kind, n, va, page, offset, frame, pa: frame === null ? null : frame * cfg.pageSize + offset, tlb: copy(tlb), pageTable: copy(pt), memory: [...memory], stats: { ...stats }, ...extra });
    push('split', null, { pa: null });
    clock++;
    const hit = tlb.find((e) => e.page === page);
    if (hit) {
      stats.tlbHits++;
      pt[page].lastUse = clock;
      // Most recently used TLB entry moves to the front.
      tlb.splice(tlb.indexOf(hit), 1);
      tlb.unshift(hit);
      push('tlbHit', hit.frame);
      push('physical', hit.frame);
      return;
    }
    push('tlbMiss', null, { pa: null });
    let e = pt[page];
    if (!e || !e.valid) {
      stats.faults++;
      push('fault', null, { pa: null });
      let f = memory.indexOf(null);
      if (f < 0) {
        // Evict the least recently used resident page.
        const resident = Object.entries(pt).filter(([, x]) => x.valid);
        const [vp] = resident.reduce((a, b) => (b[1].lastUse < a[1].lastUse ? b : a));
        f = pt[Number(vp)].frame!;
        pt[Number(vp)] = { frame: null, valid: false, lastUse: pt[Number(vp)].lastUse };
        const ti = tlb.findIndex((x) => x.page === Number(vp));
        if (ti >= 0) tlb.splice(ti, 1);
        memory[f] = null;
        push('evict', f, { victim: Number(vp), pa: null });
      }
      memory[f] = page;
      pt[page] = { frame: f, valid: true, lastUse: clock };
      e = pt[page];
      push('load', f, { pa: null });
    } else {
      e.lastUse = clock;
      push('ptHit', e.frame);
    }
    tlb.unshift({ page, frame: e.frame! });
    if (tlb.length > cfg.tlbSize) tlb.pop();
    push('physical', e.frame);
  });
  return steps;
}
