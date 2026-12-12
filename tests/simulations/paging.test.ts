import { describe, expect, it } from 'vitest';
import {
  BELADY_STRING,
  PAGING_ALGOS,
  PAGING_NS,
  PAGING_REFS,
  pagingStories,
  parsePagingRefs,
  runPaging,
  validatePaging,
  type PagingAlgo,
} from '@/simulations/memory/paging';
import { replace, type ReplAlgo } from '@/simulations/memory/replacement';

const refs = parsePagingRefs(PAGING_REFS);
const run = (algo: PagingAlgo, text = PAGING_REFS, frames = 3, tlbSize = 2) =>
  runPaging({ refs: parsePagingRefs(text), frames, algo, tlbSize });
const faults = (algo: PagingAlgo, text = PAGING_REFS, frames = 3) => run(algo, text, frames).at(-1)!.state.stats.faults;

describe('paging engine: textbook fault counts', () => {
  // Silberschatz Fig. 10.12–10.16, reference string 7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1, 3 frames.
  it('FIFO 15, OPT 9, LRU 12 (writes do not change the counts)', () => {
    expect(faults('fifo')).toBe(15);
    expect(faults('opt')).toBe(9);
    expect(faults('lru')).toBe(12);
  });
  it("Belady's anomaly: FIFO makes 9 faults with 3 frames and 10 with 4", () => {
    expect(faults('fifo', BELADY_STRING, 3)).toBe(9);
    expect(faults('fifo', BELADY_STRING, 4)).toBe(10);
    // LRU is a stack algorithm: more frames never mean more faults.
    expect(faults('lru', BELADY_STRING, 4)).toBeLessThanOrEqual(faults('lru', BELADY_STRING, 3));
  });
  it('OPT is the lower bound for every algorithm', () => {
    for (const a of PAGING_ALGOS) expect(faults(a)).toBeGreaterThanOrEqual(9);
  });
});

describe('paging engine: same victims as the tested replace()', () => {
  const victims = (steps: ReturnType<typeof runPaging>) => pagingStories(steps).map((s) => s.victim);
  for (const a of ['fifo', 'lru', 'opt', 'clock', 'lfu', 'mfu'] as const) {
    it(a, () => {
      const r = replace(refs.map((x) => x.page), 3, a as ReplAlgo);
      expect(victims(run(a))).toEqual(r.map((s) => s.victim));
      expect(pagingStories(run(a)).map((s) => s.fault)).toEqual(r.map((s) => !s.hit));
    });
  }
  it('second chance picks the same victims as the clock (same policy, a queue instead of a circle)', () => {
    expect(victims(run('second'))).toEqual(victims(run('clock')));
    expect(victims(run('second', BELADY_STRING, 4))).toEqual(victims(run('clock', BELADY_STRING, 4)));
  });
});

describe('enhanced clock (R, D classes)', () => {
  // Hand calculation, 3 frames, "1w 2 3w 4":
  // after 3 faults: f0 = page 1 (R1 D1), f1 = page 2 (R1 D0), f2 = page 3 (R1 D1), hand at f0.
  // Page 4 faults. Pass 1 looks for (0,0): none (3 skips). Pass 2 looks for (0,1) and clears R:
  // f0 → (0,1), f1 → (0,0), f2 → (0,1), none found while passing (3 clears). Pass 1 again: f0 is
  // (0,1) skip, f1 is (0,0) → victim page 2, clean, so nothing is written. Hand ends at f2.
  it('prefers a clean page and so avoids a write to the SSD', () => {
    const s = run('enhanced', '1w 2 3w 4');
    const story = pagingStories(s).at(-1)!;
    expect(story.victim).toBe(2);
    expect(story.dirtyVictim).toBe(false);
    const scans = s.filter((x) => x.t === 3 && x.kind === 'scan');
    expect(scans.map((x) => `${x.data.pass}${x.data.action}${x.frame}`)).toEqual(['1skip0', '1skip1', '1skip2', '2clear0', '2clear1', '2clear2', '1skip0']);
    expect(s.at(-1)!.state.hand).toBe(2);
  });
  it('the plain clock on the same string evicts the dirty page 1 and writes it back', () => {
    // Hand at f0, every R is 1: clear f0, f1, f2, back to f0 (R 0) → victim page 1, dirty.
    const story = pagingStories(run('clock', '1w 2 3w 4')).at(-1)!;
    expect(story.victim).toBe(1);
    expect(story.dirtyVictim).toBe(true);
  });
});

describe('paging engine: hardware path and timing', () => {
  it('a TLB hit costs TLB probe + one RAM access', () => {
    // "1 1": the second reference hits the TLB. 0.25 ns + 62.5 ns.
    const st = pagingStories(run('fifo', '1 1'));
    expect(st[1].fault).toBe(false);
    expect(st[1].ns).toBeCloseTo(0.25 + 62.5);
  });
  it('a fault into a free frame: walk, #PF, NVMe read by DMA, interrupt, map, retry', () => {
    const s = run('fifo', '5');
    expect(s.map((x) => x.kind)).toEqual(['ref', 'tlbMiss', 'pteRead', 'fault', 'freeFrame', 'readSubmit', 'readIn', 'readIrq', 'map', 'tlbFill', 'retry']);
    // 0.25 + 62.5 + 400 + 100 + 1500 + 75000 + 3500 + 50 + 0.25 + 62.5
    expect(pagingStories(s)[0].ns).toBeCloseTo(80675.5);
    expect(s[3].state.cr2).toBe(5);
    expect(s.at(-1)!.state.cr2).toBeNull();
  });
  it('a dirty victim is written to the SSD before the new page is read; a clean one is dropped', () => {
    const dirty = run('fifo', '1w 2 3', 2);
    expect(dirty.slice(-11).map((x) => x.kind)).toEqual(['victim', 'unmap', 'writeSubmit', 'writeBack', 'writeIrq', 'readSubmit', 'readIn', 'readIrq', 'map', 'tlbFill', 'retry']);
    const clean = run('fifo', '1 2 3', 2);
    expect(clean.filter((x) => x.kind === 'drop')).toHaveLength(1);
    expect(clean.filter((x) => x.kind === 'writeBack')).toHaveLength(0);
    // The write-back adds 1500 + 15000 + 3500 ns; the drop 300 ns.
    const a = pagingStories(runPaging({ refs: parsePagingRefs('1w 2 3'), frames: 2, algo: 'fifo', tlbSize: 2 })).at(-1)!;
    const b = pagingStories(clean).at(-1)!;
    expect(a.ns - b.ns).toBeCloseTo(1500 + 15000 + 3500 - 300);
  });
  it('the first write sets the Dirty bit once; later writes do not', () => {
    const s = run('fifo', '1w 1w 1');
    expect(s.filter((x) => x.kind === 'dirtySet')).toHaveLength(1);
    expect(s.at(-1)!.state.frames[0]!.d).toBe(1);
  });
  it('clearing a reference bit removes the TLB entry, so the next use walks and sets it again', () => {
    // 2 frames, TLB 2, clock: "1 2 3": fault on 3 clears R of 1 and 2 (both flushed), evicts 1.
    const s = run('clock', '1 2 3 2', 2);
    const scans = s.filter((x) => x.kind === 'scan');
    expect(scans.every((x) => x.data.flushed === 1)).toBe(true);
    const last = pagingStories(s).at(-1)!;
    const kinds = s.slice(last.from, last.to + 1).map((x) => x.kind);
    expect(kinds).toContain('tlbMiss');
    expect(kinds).toContain('pteRead');
    expect(s.at(-1)!.state.frames.find((f) => f?.page === 2)!.r).toBe(1);
  });
});

describe('paging engine: invariants', () => {
  for (const a of PAGING_ALGOS) {
    it(`${a}: one frame per page, TLB only holds resident referenced pages, counts add up, time adds up`, () => {
      for (const [text, n] of [[PAGING_REFS, 3], [PAGING_REFS, 4], [BELADY_STRING, 3], ['0w 1w 2w 3w 0 1 2 3 4w 0', 2]] as const) {
        const s = run(a, text, n, 2);
        let total = 0;
        for (const x of s) {
          total += x.ns;
          expect(x.state.stats.ns).toBeCloseTo(total);
          const pages = x.state.frames.filter(Boolean).map((f) => f!.page);
          expect(new Set(pages).size).toBe(pages.length);
          for (const p of x.state.tlb) {
            const f = x.state.frames.find((q) => q?.page === p);
            expect(f).toBeTruthy();
            expect(f!.r).toBe(1);
          }
          expect(x.state.tlb.length).toBeLessThanOrEqual(2);
          expect(x.ns).toBe(PAGING_NS[x.kind]);
        }
        const end = s.at(-1)!.state.stats;
        expect(end.hits + end.faults).toBe(parsePagingRefs(text).length);
        // Every fault after the frames are full evicts one page: written back or dropped.
        expect(end.writeBacks + end.drops).toBe(Math.max(0, end.faults - n));
      }
    });
  }
  it('is deterministic', () => {
    for (const a of PAGING_ALGOS) expect(run(a)).toEqual(run(a));
  });
});

describe('paging input', () => {
  it('rejects bad setups instead of throwing deep inside', () => {
    expect(validatePaging({ refs: [], frames: 3, algo: 'fifo', tlbSize: 2 }).map((i) => i.field)).toEqual(['refs']);
    expect(validatePaging({ refs, frames: 0, algo: 'fifo', tlbSize: 2 }).map((i) => i.field)).toEqual(['frames']);
    expect(validatePaging({ refs, frames: 9, algo: 'fifo', tlbSize: 0 }).map((i) => i.field)).toEqual(['frames', 'tlbSize']);
    expect(validatePaging({ refs: [{ page: 12, write: false }], frames: 3, algo: 'fifo', tlbSize: 2 })[0].field).toBe('refs');
    expect(() => runPaging({ refs: [], frames: 3, algo: 'fifo', tlbSize: 2 })).toThrow();
  });
  it('parses "7 0w x 12 3W" as 7, 0 written, 3 written', () => {
    expect(parsePagingRefs('7 0w x 12 3W')).toEqual([
      { page: 7, write: false },
      { page: 0, write: true },
      { page: 3, write: true },
    ]);
  });
  it('one frame: every reference to a new page faults', () => {
    expect(faults('lru', '1 2 1 2', 1)).toBe(4);
    expect(faults('clock', '1 1 1', 1)).toBe(1);
  });
});
