import { describe, expect, it } from 'vitest';
import { processLayout, runVm, splitVa } from '@/simulations/memory/vm';

const run = (os: 'linux' | 'windows') => {
  const L = processLayout(os);
  return runVm({ os, vmas: L.vmas, frames: L.frames, tlbSize: 4, accesses: L.accesses });
};

describe('x86-64 address split (9 | 9 | 9 | 9 | 12)', () => {
  it('splits a canonical user address into four table indexes and an offset', () => {
    const { idx, offset } = splitVa(0x7ffffffdef00);
    expect(idx[0]).toBe(255); // top of the lower half: PML4 entry 255
    expect(offset).toBe(0xf00);
    const v = 0x555555554040;
    const s = splitVa(v);
    expect(((s.idx[0] * 512 + s.idx[1]) * 512 + s.idx[2]) * 512 + s.idx[3]).toBe(Math.floor(v / 4096));
  });
});

describe('Linux virtual memory', () => {
  const st = run('linux');
  const at = (n: number) => st.filter((s) => s.n === n);

  it('first code fetch: TLB miss, walk stops at PML4, major fault reads the program file', () => {
    expect(at(0).map((s) => s.kind)).toEqual(['access', 'tlbMiss', 'walk', 'fault', 'allocTable', 'allocTable', 'allocTable', 'readFile', 'pteSet', 'tlbFill', 'physical']);
    expect(at(0)[3].data).toMatchObject({ type: 'readFile', major: 1 });
    expect(at(0).filter((s) => s.kind === 'allocTable').map((s) => s.level)).toEqual([3, 2, 1]);
  });

  it('the same page again is a TLB hit; physical = frame × 4096 + offset', () => {
    const s = at(1);
    expect(s.map((x) => x.kind)).toEqual(['access', 'tlbHit', 'physical']);
    expect(s[2].pa).toBe(s[2].frame! * 4096 + 0x100);
  });

  it('minor faults: zeroed heap page, library mapped from the page cache, zeroed stack page', () => {
    expect(at(2).find((s) => s.kind === 'fault')!.data).toMatchObject({ type: 'zeroFill', major: 0 });
    expect(at(2).some((s) => s.kind === 'readFile')).toBe(false);
    expect(at(3).find((s) => s.kind === 'mapCache')!.frame).toBe(4);
    expect(at(4).find((s) => s.kind === 'fault')!.data.type).toBe('zeroFill');
  });

  it('memory pressure: the heap page is written to swap and its TLB entry invalidated', () => {
    const r = at(6).find((s) => s.kind === 'reclaim')!;
    expect(r.data).toMatchObject({ action: 'swapOut', region: 'heap' });
    expect(r.pages.find((p) => p.region === 'heap' && p.state === 'swap')).toBeTruthy();
    expect(r.tlb.some((e) => e.vpn === Number(r.data.victim) / 4096)).toBe(false);
  });

  it('reading the heap again: major fault from swap; a clean code page is dropped, not written', () => {
    const f = at(8);
    expect(f.find((s) => s.kind === 'fault')!.data).toMatchObject({ type: 'swapIn', major: 1 });
    expect(f.find((s) => s.kind === 'reclaim')!.data).toMatchObject({ action: 'drop', region: 'code' });
    expect(st.at(-1)!.stats).toEqual({ accesses: 9, tlbHits: 3, minor: 3, major: 3, swapOuts: 1 });
  });

  it('page tables are real frames: every frame has one use at a time', () => {
    for (const s of st) {
      const userFrames = s.pages.filter((p) => p.state === 'ram').map((p) => p.frame);
      for (const f of userFrames) expect(['user', 'cache']).toContain(s.frames[f!].kind);
      expect(s.frames[s.cr3]).toMatchObject({ kind: 'table', level: 4 });
    }
  });
});

describe('Windows uses the same hardware walk with its own layout', () => {
  it('produces the same kinds of faults at Windows addresses', () => {
    const st = run('windows');
    expect(st.filter((s) => s.kind === 'fault').map((s) => s.data.type)).toEqual(['readFile', 'zeroFill', 'mapCache', 'zeroFill', 'readFile', 'swapIn']);
    expect(st[0].va).toBe(0x7ff6a1b21040);
  });
});
