import { describe, expect, it } from 'vitest';
import { decodeSelector, runSegmentation, SEG_DEFS, type SgStep } from '@/simulations/memory/segmentation';

const of = (steps: SgStep[], lookup: number) => steps.filter((s) => s.lookup === lookup);
const kinds = (steps: SgStep[]) => steps.map((s) => s.kind);

describe('pure segmentation, Silberschatz example', () => {
  const steps = runSegmentation('textbook');

  it('(2, 53) → 4300 + 53 = 4353; the table entry for s=2 is at STBR 1000 + 2×8', () => {
    const l = of(steps, 0);
    expect(kinds(l)).toEqual(['split', 'tableCheck', 'readDesc', 'limit', 'add', 'access']);
    expect(l[2].readAddr).toBe(1016);
    expect(l[3].ok).toBe(true);
    expect(l.at(-1)!.physical).toBe(4353);
  });

  it('(3, 852) → 3200 + 852 = 4052', () => {
    const l = of(steps, 1);
    expect(l[2].readAddr).toBe(1024);
    expect(l.at(-1)!.physical).toBe(4052);
  });

  it('(0, 1222) traps: segment 0 is only 1000 bytes long', () => {
    const l = of(steps, 2);
    expect(kinds(l)).toEqual(['split', 'tableCheck', 'readDesc', 'limit', 'trap']);
    expect(l[3].ok).toBe(false);
    expect(l.some((s) => s.physical !== null)).toBe(false);
  });

  it('segments in the memory map sit exactly at their bases', () => {
    const def = SEG_DEFS.textbook;
    for (const d of def.descriptors) {
      const r = def.regions.find((x) => x.seg === d.index)!;
      expect(r.start).toBe(d.base);
      expect(r.size).toBe(d.limit + 1);
    }
  });
});

describe('IA-32 selectors', () => {
  it('decodes index, table indicator and privilege level', () => {
    // 0x7B = 0111 1011: index 15, TI 0 (GDT), RPL 3.
    expect(decodeSelector(0x7b)).toEqual({ index: 15, ti: 0, rpl: 3 });
    expect(decodeSelector(0x33)).toEqual({ index: 6, ti: 0, rpl: 3 });
    expect(decodeSelector(0x23)).toEqual({ index: 4, ti: 0, rpl: 3 });
    expect(decodeSelector(0x3b)).toEqual({ index: 7, ti: 0, rpl: 3 });
  });
});

describe('Linux i386 (no PAE, 10 | 10 | 12)', () => {
  const steps = runSegmentation('linux');

  it('loading DS reads GDT entry 15 once (GDT 0xA10000 + 15×8)', () => {
    const l = of(steps, 0);
    expect(kinds(l)).toEqual(['split', 'tableCheck', 'readDesc']);
    expect(l[2].readAddr).toBe(0xa10078);
  });

  it('a DS access uses the hidden copy: no GDT read, then a 2-level walk', () => {
    const l = of(steps, 1);
    expect(kinds(l)).toEqual(['split', 'cached', 'limit', 'add', 'walk', 'walk', 'access']);
    expect(l[3].linear).toBe(0x0804a010);
    // PDE index 0x0804A010 >> 22 = 0x20 → CR3 0xB0C000 + 0x20×4.
    expect(l[4].readAddr).toBe(0xb0c080);
    // PTE index 0x04A → 0xB21000 + 0x4A×4.
    expect(l[5].readAddr).toBe(0xb21128);
    expect(l[6].physical).toBe(0xd3f010);
  });

  it('second DS access: same page directory entry, next PTE', () => {
    const l = of(steps, 2);
    expect(l[4].readAddr).toBe(0xb0c080);
    expect(l[5].readAddr).toBe(0xb2112c);
    expect(l[6].physical).toBe(0xd40200);
  });

  it('GS = 0x33 is GDT entry 6 (TLS); gs:[0] → base 0xB7D856C0', () => {
    const load = of(steps, 3);
    expect(load[2].readAddr).toBe(0xa10030);
    const l = of(steps, 4);
    expect(l[3].linear).toBe(0xb7d856c0);
    // PDE 0x2DF → 0xB0C000 + 0xB7C; PTE 0x185 → 0xB22000 + 0x614.
    expect(l[4].readAddr).toBe(0xb0cb7c);
    expect(l[5].readAddr).toBe(0xb22614);
    expect(l[6].physical).toBe(0xe116c0);
  });
});

describe('Windows x86 (PAE, 2 | 9 | 9 | 12)', () => {
  const steps = runSegmentation('windows');

  it('a DS access walks three levels with 8-byte entries', () => {
    expect(of(steps, 0)[2].readAddr).toBe(0xa10020);
    const l = of(steps, 1);
    expect(kinds(l)).toEqual(['split', 'cached', 'limit', 'add', 'walk', 'walk', 'walk', 'access']);
    // 0x0040A010: PDPTE 0, PDE 2, PTE 0x0A.
    expect(l[4].readAddr).toBe(0xb00020);
    expect(l[5].readAddr).toBe(0xb01010);
    expect(l[6].readAddr).toBe(0xb03050);
    expect(l[7].physical).toBe(0xd3f010);
  });

  it('fs:[0x18] reads the TEB Self field: base 0x7FFDF000 + 0x18', () => {
    expect(of(steps, 3)[2].readAddr).toBe(0xa10038);
    const l = of(steps, 4);
    expect(l[3].linear).toBe(0x7ffdf018);
    // PDPTE 1 → 0xB00028; PDE 511 → 0xB02000 + 0xFF8; PTE 0x1DF → 0xB04000 + 0xEF8.
    expect(l[4].readAddr).toBe(0xb00028);
    expect(l[5].readAddr).toBe(0xb02ff8);
    expect(l[6].readAddr).toBe(0xb04ef8);
    expect(l[7].physical).toBe(0xe20018);
  });
});

describe('invariants', () => {
  for (const id of ['textbook', 'linux', 'windows'] as const) {
    it(`${id}: time never goes back, deterministic, ends with done`, () => {
      const a = runSegmentation(id);
      expect(a).toEqual(runSegmentation(id));
      for (let i = 1; i < a.length; i++) expect(a[i].t).toBeGreaterThanOrEqual(a[i - 1].t);
      expect(a.at(-1)!.kind).toBe('done');
      for (const s of a) if (s.physical !== null) expect(s.physical).toBeLessThan(SEG_DEFS[id].memSize);
    });
  }
});
