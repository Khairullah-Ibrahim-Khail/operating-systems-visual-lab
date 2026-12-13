import { describe, expect, it } from 'vitest';
import { bigFile, binarySearch, indexEntries, INDEX_BLOCK, runIndexed, validateKey, type IdxStep } from '@/simulations/fs/indexed';

// 32 records, keys 1000, 1005, …, 1155; 4 per block in blocks 20–27. Key 1120 is record 24 → block 26.
const found = (s: IdxStep[]) => s.filter((x) => x.kind === 'found').map((x) => x.data);
const reads = (s: IdxStep[]) => s.filter((x) => x.kind === 'readBlock').map((x) => `${x.block}${x.io === 'cached' ? 'c' : ''}`);

describe('access methods (Silberschatz §13.2)', () => {
  it('sequential: reads blocks 20–26 and compares 24 + 1 = 25 records', () => {
    const s = runIndexed('sequential', [1120]);
    expect(reads(s)).toEqual(['20', '21', '22', '23', '24', '25', '26']);
    expect(found(s)[0]).toMatchObject({ rec: 24, disk: 7, compares: 25 });
  });
  it('direct: record 24 = (1120 − 1000) / 5 is in block 20 + 24 / 4 = 26: one read', () => {
    const s = runIndexed('direct', [1120]);
    expect(s.find((x) => x.kind === 'compute')!.data).toEqual({ rec: 24, b: 26, slot: 0 });
    expect(reads(s)).toEqual(['26']);
    expect(found(s)[0]).toMatchObject({ disk: 1, compares: 1 });
  });
  it('one-level index: binary search compares 1060, 1100, 1120, 1140, then reads block 26', () => {
    const s = runIndexed('index', [1120]);
    expect(reads(s)).toEqual(['12', '26']);
    expect(s.find((x) => x.kind === 'searchIndex')!.data).toMatchObject({ compared: '1060 1100 1120 1140', to: 26 });
    expect(found(s)[0]).toMatchObject({ disk: 2, compares: 5 });
  });
  it('two-level index: master (1000, 1080) → secondary 15 (1100, 1120, 1140) → block 26', () => {
    const s = runIndexed('twoLevel', [1120]);
    expect(reads(s)).toEqual(['13', '15', '26']);
    expect(s.filter((x) => x.kind === 'searchIndex').map((x) => x.data.compared)).toEqual(['1000 1080', '1100 1120 1140']);
    expect(found(s)[0]).toMatchObject({ disk: 3, compares: 6 });
  });
  it('a second lookup (1150, block 27) finds the earlier blocks in RAM: one disk read for every method', () => {
    for (const m of ['sequential', 'index', 'twoLevel'] as const) {
      const f = found(runIndexed(m, [1120, 1150]));
      expect(f[1].disk, m).toBe(1);
    }
    expect(found(runIndexed('sequential', [1120, 1150]))[1]).toMatchObject({ ram: 7, compares: 31 });
    expect(found(runIndexed('index', [1120, 1150]))[1]).toMatchObject({ ram: 1, compares: 7 });
  });
  it('binary search returns the last entry not above the key', () => {
    const e = indexEntries(INDEX_BLOCK);
    expect(binarySearch(e, 1000).at).toBe(0);
    expect(binarySearch(e, 1019 + 1).at).toBe(1);
    expect(binarySearch(e, 1155).at).toBe(7);
  });
  it('rejects keys that are not in the file', () => {
    expect(validateKey(1003)).toBe(false);
    expect(validateKey(1160)).toBe(false);
    expect(() => runIndexed('index', [999])).toThrow();
  });
  it('big file (textbook numbers): 120,000 records, 64 per block → 1,875 blocks; index 30 blocks; master 1', () => {
    const b = bigFile();
    expect(b).toMatchObject({ dataBlocks: 1875, indexBlocks: 30, masterBlocks: 1 });
    expect(b.sequential).toEqual({ first: 938, later: 938, worst: 1875 });
    expect(b.index).toEqual({ first: 31, later: 1 });
    expect(b.twoLevel).toEqual({ first: 3, later: 2 });
  });
  it('is deterministic', () => {
    expect(runIndexed('twoLevel', [1120, 1150])).toEqual(runIndexed('twoLevel', [1120, 1150]));
  });
});
