import { describe, expect, it } from 'vitest';
import { LBAS, SECTOR_MS, TURN_MS, homeOf, phys, runPrep, sectorOf, trackReadMs, trackOf } from '@/simulations/disk/prep';

const last = <T,>(a: T[]) => a[a.length - 1];

describe('preparing a disk: geometry', () => {
  it('6 tracks × 12 sectors, one spare per track → 66 LBAs; 7,200 rpm → 8.33 ms a turn, 0.694 ms a sector', () => {
    expect(LBAS).toBe(66);
    expect(TURN_MS).toBeCloseTo(8.333, 3);
    expect(SECTOR_MS).toBeCloseTo(0.6944, 4);
    // LBA 16 → track ⌊16/11⌋ = 1, sector 16 mod 11 = 5; LBA 21 is the last data sector of track 1.
    expect([trackOf(homeOf(16)), sectorOf(homeOf(16))]).toEqual([1, 5]);
    expect(homeOf(21)).toBe(phys(1, 10));
    expect(homeOf(22)).toBe(phys(2, 0));
  });
  it('reading sectors 4, 11, 6 of a track costs 1 + 7 + 7 = 15 sector times (the disk turns one way only)', () => {
    expect(trackReadMs([phys(1, 4), phys(1, 5), phys(1, 6)]) / SECTOR_MS).toBeCloseTo(3);
    expect(trackReadMs([phys(1, 4), phys(1, 11), phys(1, 6)]) / SECTOR_MS).toBeCloseTo(15);
    expect(trackReadMs([phys(1, 4), phys(1, 6), phys(1, 7)]) / SECTOR_MS).toBeCloseTo(4);
  });
});

describe('formatting', () => {
  it('low-level format track by track, then LBA numbering, MBR, ext4 structures and the swap header (Linux)', () => {
    const run = runPrep('format', { os: 'linux' });
    expect(run.filter((s) => s.kind === 'lowTrack')).toHaveLength(6);
    const end = last(run).state;
    expect(end.parts.map((p) => [p.type, p.first, p.last])).toEqual([[0x83, 1, 43], [0x82, 44, 65]]);
    const role = (l: number) => end.sectors[end.map[l]!].role;
    expect([0, 1, 2, 3, 4, 5, 8, 9, 10, 44, 45].map(role)).toEqual(['mbr', 'sb', 'gdt', 'bbm', 'ibm', 'itab', 'itab', 'root', 'data', 'swaphdr', 'slot']);
    // The 6 spares are not numbered.
    expect(end.sectors.filter((s) => s.spare && s.lba === null)).toHaveLength(6);
  });
  it('Windows: one NTFS partition; the backup boot sector is the partition’s last sector', () => {
    const end = last(runPrep('format', { os: 'windows' })).state;
    expect(end.parts.map((p) => [p.type, p.first, p.last])).toEqual([[0x07, 1, 65]]);
    const role = (l: number) => end.sectors[end.map[l]!].role;
    expect([1, 2, 5, 12, 13, 14, 17, 18, 65].map(role)).toEqual(['boot', 'boot', 'mft', 'mft', 'mftmirr', 'log', 'log', 'data', 'bootbak']);
  });
});

describe('bad blocks', () => {
  it('sector sparing: LBA 16 moves to the spare (sector 11); reading LBA 15–17 now takes 15 sector times', () => {
    const run = runPrep('bad', { method: 'spare' });
    const sp = run.find((s) => s.kind === 'spare')!;
    expect(sp.state.map[16]).toBe(phys(1, 11));
    expect(sp.state.sectors[phys(1, 5)].bad).toBe(true);
    const r = run.find((s) => s.kind === 'readSeq')!;
    expect(r.data.s).toBe('4, 11, 6');
    // Before: 3 × 0.694 = 2.08 ms. After: 15 × 0.694 = 10.42 ms.
    expect(r.data.before).toBe('2.08');
    expect(r.data.ms).toBe('10.42');
  });
  it('sector slipping: LBA 17–21 are copied one place down (from the last), LBA 16 goes to sector 6; 4 sector times', () => {
    const run = runPrep('bad', { method: 'slip' });
    expect(run.filter((s) => s.kind === 'slipCopy').map((s) => `${s.data.l}:${s.data.from}→${s.data.to}`)).toEqual(['21:10→11', '20:9→10', '19:8→9', '18:7→8', '17:6→7']);
    const end = last(run).state;
    expect([15, 16, 17, 21].map((l) => sectorOf(end.map[l]!))).toEqual([4, 6, 7, 11]);
    expect(run.find((s) => s.kind === 'readSeq')!.data.ms).toBe('2.78');
    // Every LBA still has exactly one sector, and no two LBAs share one.
    expect(new Set(end.map).size).toBe(LBAS);
  });
});

describe('swap space', () => {
  it('Linux swap partition: header in LBA 44, so slot 1 is LBA 45; A out, B out, A back in', () => {
    const run = runPrep('swap', { swap: 'part' });
    expect(run.filter((s) => s.kind === 'pageOut').map((s) => [s.data.page, s.data.slot, s.data.lba])).toEqual([['A', 1, 45], ['B', 2, 46]]);
    const pin = run.find((s) => s.kind === 'pageIn')!;
    expect([pin.data.slot, pin.data.lba]).toEqual([1, 45]);
    expect(pin.state.swap!.slots.slice(0, 3)).toEqual([null, null, 'B']);
    expect(run.find((s) => s.kind === 'swapon')!.data.slots).toBe(21);
  });
  it('Linux swap file: the file’s blocks are LBA 30, 31, 40, 41; slot 2 lands in the second extent (LBA 40)', () => {
    const run = runPrep('swap', { swap: 'file' });
    expect(run.filter((s) => s.kind === 'pageOut').map((s) => s.data.lba)).toEqual([31, 40]);
    expect(last(run).state.parts).toHaveLength(1);
  });
  it('Windows pagefile.sys has no header: A goes to its first cluster (LBA 30)', () => {
    const run = runPrep('swap', { swap: 'pagefile' });
    expect(run.filter((s) => s.kind === 'pageOut').map((s) => [s.data.slot, s.data.lba])).toEqual([[0, 30], [1, 31]]);
    expect(run[0].state.os).toBe('windows');
  });
  it('is deterministic', () => {
    expect(runPrep('bad', { method: 'slip' })).toEqual(runPrep('bad', { method: 'slip' }));
  });
});
