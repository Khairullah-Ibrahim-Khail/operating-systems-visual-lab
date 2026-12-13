import { describe, expect, it } from 'vitest';
import { LOOKUPS, PT_NS, STRUCTURES, anchorOf, hashBucket, layoutFor, runStructure } from '@/simulations/memory/ptstruct';

/*
 * Hand-worked values. Pages: P1 0x08048→0xC00, 0x08049→0xC01, 0xB7C48→0xC02, 0xBFFFF→0xC03;
 * P2 0x08048→0xC04, 0xB7F48→0xC05, 0xBFFFF→0xC06. Lookups: P1 0x08048A10, P1 0xB7C48004,
 * P2 0xB7F48020, P1 0x0804F000 (not mapped).
 */
describe('page-table structures', () => {
  it('splits a 32-bit address into a 20-bit page number and a 12-bit offset', () => {
    const s = runStructure('linear').steps[0];
    expect(s.kind).toBe('split');
    expect(s.page).toBe(0x08048);
    expect(s.offset).toBe(0xa10);
  });

  it('single-level: one read per lookup, 4 MiB per process (2^20 × 4 B)', () => {
    const r = runStructure('linear');
    expect(r.readsPer).toEqual([1, 1, 1, 1]);
    expect(r.tableBytes).toBe(2 * 4 * 1024 * 1024);
    // P1's table starts at 2 MiB: entry 0x08048 is at 0x200000 + 0x08048 × 4 = 0x220120.
    expect(r.steps.find((s) => s.kind === 'read')!.read!.addr).toBe(0x220120);
  });

  it('two-level (10|10|12): two reads; 4 KiB outer + 3 inner tables per process = 32 KiB', () => {
    const r = runStructure('twoLevel');
    expect(r.readsPer).toEqual([2, 2, 2, 2]);
    expect(r.tableBytes).toBe(8 * 4096);
    const reads = r.steps.filter((s) => s.lookup === 0 && s.kind === 'read').map((s) => s.read!);
    // outer index 0x08048 >> 10 = 0x20 → 0x200000 + 0x80; inner index 0x048 → 0x201000 + 0x120.
    expect(reads.map((x) => x.addr)).toEqual([0x200080, 0x201120]);
    // The unmapped page: outer entry present, inner entry P=0.
    const last = r.steps.filter((s) => s.lookup === 3 && s.kind === 'read').map((s) => s.read!.result);
    expect(last).toEqual(['next', 'absent']);
  });

  it('hashed (h = page & 0x3FF): the code and libc pages of P1 share bucket 0x048', () => {
    expect(hashBucket(0x08048)).toBe(0x048);
    expect(hashBucket(0xb7c48)).toBe(0x048);
    const r = runStructure('hashed');
    // head + 1 element; head + 2 elements (collision); head + 1; empty bucket → 1 read.
    expect(r.readsPer).toEqual([2, 3, 2, 1]);
    // 1024 heads × 4 B per process + 4 + 3 elements × 12 B.
    expect(r.tableBytes).toBe(2 * 4096 + 7 * 12);
    const lib = r.steps.filter((s) => s.lookup === 1 && s.kind === 'read').map((s) => s.read!.result);
    expect(lib).toEqual(['next', 'noMatch', 'match']);
  });

  it('inverted: one table for all processes, one entry per frame; P1 and P2 libc collide', () => {
    // (0xB7C48 XOR 0x100) & 0xFFF = 0xD48 and (0xB7F48 XOR 0x200) & 0xFFF = 0xD48.
    expect(anchorOf(1, 0xb7c48)).toBe(0xd48);
    expect(anchorOf(2, 0xb7f48)).toBe(0xd48);
    const r = runStructure('inverted');
    expect(r.readsPer).toEqual([2, 2, 3, 1]);
    // 4096 anchors × 4 B + 4096 entries × 12 B = 64 KiB, however many processes run.
    expect(r.tableBytes).toBe(65536);
    const p2 = r.steps.filter((s) => s.lookup === 2 && s.kind === 'read').map((s) => s.read!);
    expect(p2.map((x) => x.entry)).toEqual(['anchor[0xD48]', 'IPT[0xC02]', 'IPT[0xC05]']);
    expect(p2.map((x) => x.result)).toEqual(['next', 'noMatch', 'match']);
    // IPT[0xC00] sits at 0x204000 + 0xC00 × 12 = 0x20D000.
    const first = r.steps.filter((s) => s.lookup === 0 && s.kind === 'read')[1].read!;
    expect(first.addr).toBe(0x20d000);
  });

  it('every structure finds the same frames and faults on the same page', () => {
    for (const st of STRUCTURES) {
      const r = runStructure(st);
      const ends = r.steps.filter((s) => s.kind === 'access' || s.kind === 'fault');
      expect(ends.map((s) => s.kind)).toEqual(['access', 'access', 'access', 'fault']);
      expect(ends.slice(0, 3).map((s) => s.physical)).toEqual([0xc00a10, 0xc02004, 0xc05020]);
    }
  });

  it('times: one DRAM access per table read plus the data access', () => {
    const r = runStructure('inverted');
    const l2 = r.steps.filter((s) => s.lookup === 2);
    // split 1 + hash 1 + 3 reads × 62.5 + access 62.5
    expect(l2.reduce((a, s) => a + s.ns, 0)).toBe(2 * PT_NS.cpu + 4 * PT_NS.read);
  });

  it('layouts cover all 16 MiB with no overlap; runs are deterministic', () => {
    for (const st of STRUCTURES) {
      const { regions } = layoutFor(st);
      let at = 0;
      for (const g of regions) {
        expect(g.start).toBe(at);
        at += g.size;
      }
      expect(at).toBe(16 * 1024 * 1024);
      expect(runStructure(st)).toEqual(runStructure(st));
    }
    expect(LOOKUPS).toHaveLength(4);
  });
});
