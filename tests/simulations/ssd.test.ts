import { describe, expect, it } from 'vitest';
import { BLOCKS, LBAS, PAGES, runSsd, where, writeAmp, type SsdStep } from '@/simulations/disk/ssd';

const last = (r: SsdStep[]) => r[r.length - 1].state;
const blockText = (s: SsdStep['state'], b: number) => s.blocks[b].pages.map((p) => (p.state === 'free' ? '.' : `${p.state === 'valid' ? '' : 'x'}${p.lba}`)).join(' ');

describe('SSD flash translation layer (hand-worked)', () => {
  const noTrim = runSsd(false);
  const trim = runSsd(true);

  it('files A and B written together share blocks: B0 = 0 4 1 5, B1 = 2 6 3 7', () => {
    const s = noTrim.filter((x) => x.kind === 'write')[7].state;
    expect(blockText(s, 0)).toBe('0 4 1 5');
    expect(blockText(s, 1)).toBe('2 6 3 7');
  });

  it('erase-before-write: overwriting LBA 0 writes a new page in B3 and marks B0·0 invalid', () => {
    const w = noTrim.find((x) => x.kind === 'write' && x.data.lba === 0 && x.data.ver === 2)!;
    expect(w.data.to).toBe('B3·0');
    expect(w.data.old).toBe('B0·0');
    expect(w.state.blocks[0].pages[0].state).toBe('invalid');
  });

  it('without TRIM, GC copies the 4 pages of the deleted file B: 28 flash writes for 24 host writes (WA 1.17), 3 erases', () => {
    const copies = noTrim.filter((x) => x.kind === 'copy');
    expect(copies.map((c) => c.data.lba)).toEqual([4, 5, 6, 7]);
    expect(copies.every((c) => c.data.live === 0)).toBe(true);
    const end = last(noTrim);
    expect([end.hostWrites, end.nandWrites, end.copies, end.erases]).toEqual([24, 28, 4, 3]);
    expect(writeAmp(end)).toBeCloseTo(28 / 24, 10);
    // Time: 28 programs × 500 µs + 4 reads × 50 µs + 3 erases × 3 ms = 23.2 ms.
    expect(end.t).toBe(23_200);
  });

  it('with TRIM, nothing is copied: WA 1.00, 2 erases, 18 ms', () => {
    const end = last(trim);
    expect([end.hostWrites, end.nandWrites, end.copies, end.erases]).toEqual([24, 24, 0, 2]);
    expect(end.t).toBe(18_000);
    const t = trim.find((x) => x.kind === 'trim')!;
    expect(t.pages.map((p) => `B${where(p).b}·${where(p).p}`)).toEqual(['B0·1', 'B0·3', 'B1·1', 'B1·3']);
  });

  it('GC picks the block with the fewest valid pages; wear levelling opens the free block with the fewest erases', () => {
    const gc = noTrim.filter((x) => x.kind === 'gcStart').map((x) => `${x.data.victim}:${x.data.valid}→${x.data.dest}`);
    expect(gc).toEqual(['0:2→4', '1:2→0', '2:0→1']);
    const opens = noTrim.filter((x) => x.kind === 'open').map((x) => x.data.b);
    expect(opens).toEqual([0, 1, 2, 3]);
  });

  it('the final mapping table points every live LBA at a valid page holding it', () => {
    for (const r of [noTrim, trim]) {
      const end = last(r);
      for (const lba of end.used) {
        const p = end.map[lba]!;
        const pg = end.blocks[where(p).b].pages[where(p).p];
        expect(pg.state).toBe('valid');
        expect(pg.lba).toBe(lba);
      }
    }
  });
});

describe('invariants', () => {
  for (const trim of [false, true])
    it(`trim=${trim}: no page is valid twice for one LBA; free pages only at the end of a block; counts add up`, () => {
      const r = runSsd(trim);
      for (const s of r) {
        const st = s.state;
        const validLbas = st.blocks.flatMap((b) => b.pages.filter((p) => p.state === 'valid').map((p) => p.lba));
        expect(new Set(validLbas).size).toBe(validLbas.length);
        expect(validLbas.length).toBeLessThanOrEqual(LBAS);
        for (const b of st.blocks) {
          const firstFree = b.pages.findIndex((p) => p.state === 'free');
          if (firstFree >= 0) expect(b.pages.slice(firstFree).every((p) => p.state === 'free')).toBe(true);
        }
        expect(st.nandWrites).toBe(st.hostWrites + st.copies);
      }
      expect(r[0].state.blocks.length * PAGES).toBe(BLOCKS * PAGES);
      expect(runSsd(trim)).toEqual(r);
    });
});
