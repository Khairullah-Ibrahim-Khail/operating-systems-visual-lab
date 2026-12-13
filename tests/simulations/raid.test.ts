import { describe, expect, it } from 'vitest';
import { FILE, gfDiv, gfMul, layout, mttdl, runRaid, RAID_LEVELS, RAID_STORIES, type RaidStep } from '@/simulations/disk/raid';

const hex = (v: number | null) => (v === null ? null : v.toString(16).toUpperCase().padStart(2, '0'));
const disk = (s: RaidStep, d: number) => s.state.disks[d].strips.map((x) => `${x.role === 'data' || x.role === 'mirror' ? `D${x.block}` : x.role}=${hex(x.value)}`);
const last = (r: RaidStep[]) => r[r.length - 1];
const kinds = (r: RaidStep[]) => r.map((s) => s.kind);

describe('GF(2^8) with 0x11D (Linux raid6)', () => {
  it('multiplies by hand-worked values', () => {
    expect(gfMul(2, 0x53)).toBe(0xa6); // no overflow: just a shift
    expect(gfMul(2, 0x80)).toBe(0x1d); // 0x100 ^ 0x11D
    expect(gfMul(3, 0x4f)).toBe(0xd1); // 4F ^ 9E
    expect(gfDiv(0xd1, 3)).toBe(0x4f);
  });
});

describe('RAID layouts (Linux md)', () => {
  it('RAID 5, 4 disks, left-symmetric: P on disk 3, then disk 2; data follows P round the disks', () => {
    expect(layout('raid5').map((S) => S.cells.map((c) => (c.role === 'P' ? 'P' : `D${c.block}`)))).toEqual([
      ['D0', 'D1', 'D2', 'P'],
      ['D4', 'D5', 'P', 'D3'],
    ]);
  });
  it('RAID 6, 4 disks: P, then Q on the next disk, then the data', () => {
    expect(layout('raid6').map((S) => S.cells.map((c) => (c.role === 'P' || c.role === 'Q' ? c.role : `D${c.block}`)))).toEqual([
      ['Q', 'D0', 'D1', 'P'],
      ['D2', 'D3', 'P', 'Q'],
      ['D5', 'P', 'Q', 'D4'],
    ]);
  });
  it('RAID 10 near-2: each block on a pair of disks', () => {
    expect(layout('raid10').map((S) => S.cells.map((c) => `${c.disk}:D${c.block}`))).toEqual([
      ['0:D0', '1:D0', '2:D1', '3:D1'],
      ['0:D2', '1:D2', '2:D3', '3:D3'],
      ['0:D4', '1:D4', '2:D5', '3:D5'],
    ]);
  });
});

describe('RAID 5, story one (hand-worked)', () => {
  const r = runRaid('raid5', 'one');
  it('parity: P0 = 4F ⊕ 53 ⊕ 20 = 3C, P1 = 6C ⊕ 61 ⊕ 62 = 6F', () => {
    const w = r.filter((s) => s.kind === 'writeStripe');
    expect(w.map((s) => s.data.p)).toEqual(['3C', '6F']);
  });
  it('small write: 2 reads + 2 writes; P = 3C ⊕ 53 ⊕ 73 = 1C', () => {
    const rd = r.find((s) => s.kind === 'updRead')!;
    const wr = r.find((s) => s.kind === 'updWrite')!;
    expect(rd.ops.map((o) => `${o.op}${o.disk}`)).toEqual(['r1', 'r3']);
    expect(wr.data.np).toBe('1C');
    expect(wr.data.total).toBe(4);
  });
  it('disk 1 fails; D1 is read back as 4F ⊕ 20 ⊕ 1C = 73 from disks 0, 2, 3', () => {
    const dg = r.find((s) => s.kind === 'degraded')!;
    expect(dg.data.block).toBe(1);
    expect(dg.data.v).toBe('73');
    expect(dg.ops.map((o) => o.disk)).toEqual([0, 2, 3]);
  });
  it('rebuild writes D1 = 73 and D5 = 6C ⊕ 61 ⊕ 6F = 62 to the new disk; the file is whole', () => {
    const rb = r.filter((s) => s.kind === 'rebuild');
    expect(rb.map((s) => `${s.data.what}=${s.data.vals}`)).toEqual(['D1=73', 'D5=62']);
    expect(disk(last(r), 1)).toEqual(['D1=73', 'D5=62']);
    expect(last(r).state.file).toEqual([0x4f, 0x73, 0x20, 0x6c, 0x61, 0x62]);
  });
  it('story two: a second failure loses data', () => {
    const t = runRaid('raid5', 'two');
    expect(kinds(t).slice(-3)).toEqual(['fail2', 'lost', 'done']);
    expect(last(t).data.survived).toBe(0);
  });
});

describe('RAID 6 (hand-worked in GF(2^8))', () => {
  const r = runRaid('raid6', 'two');
  it('P and Q: stripe 0 P = 4F ⊕ 53 = 1C, Q = 4F ⊕ 2·53 = 4F ⊕ A6 = E9; stripe 1 Q = 20 ⊕ 2·6C = F8; stripe 2 Q = 61 ⊕ 2·62 = A5', () => {
    const w = r.filter((s) => s.kind === 'writeStripe');
    expect(w.map((s) => `${s.data.p}/${s.data.q}`)).toEqual(['1C/E9', '4C/F8', '03/A5']);
  });
  it('small write: 3 reads + 3 writes; Q = E9 ⊕ 2·(53 ⊕ 73) = E9 ⊕ 40 = A9', () => {
    const wr = r.find((s) => s.kind === 'updWrite')!;
    expect(wr.data.np).toBe('3C');
    expect(wr.data.nq).toBe('A9');
    expect(wr.data.total).toBe(6);
  });
  it('survives two failed disks and rebuilds D0 and D1 from P and Q alone', () => {
    expect(kinds(r)).toContain('survive');
    const rb = r.filter((s) => s.kind === 'rebuild');
    // Stripe 0 lost D0 and D1: D0 = (Q ⊕ 2·P) / (1 ⊕ 2) = (A9 ⊕ 78) / 3 = D1 / 3 = 4F.
    expect(rb[0].data.how).toBe('pq');
    expect(rb[0].data.vals).toBe('4F and 73');
    // Stripe 1 lost D3 and P: 2·D3 = Q ⊕ D2 = F8 ⊕ 20 = D8, so D3 = 6C.
    expect(rb[1].data.how).toBe('q');
    expect(rb[1].data.vals).toBe('6C and 4C');
    expect(rb[2].data.how).toBe('recompute');
    expect(last(r).state.file).toEqual([0x4f, 0x73, 0x20, 0x6c, 0x61, 0x62]);
  });
});

describe('RAID 0, 1 and 10', () => {
  it('RAID 0: one failure loses D1 and D5', () => {
    const r = runRaid('raid0', 'one');
    const lost = r.find((s) => s.kind === 'lost')!;
    expect(lost.data.lost).toBe('D1, D5');
    expect(last(r).data.survived).toBe(0);
  });
  it('RAID 1: a failure reads the mirror; two failures lose everything', () => {
    const r = runRaid('raid1', 'one');
    expect(r.find((s) => s.kind === 'degraded')!.ops.map((o) => o.disk)).toEqual([0]);
    expect(r.find((s) => s.kind === 'updWrite')!.data.total).toBe(2);
    const t = runRaid('raid1', 'two');
    expect(last(t).data.survived).toBe(0);
  });
  it('RAID 10: disks 1 and 2 are in different pairs, so it survives', () => {
    const t = runRaid('raid10', 'two');
    expect(kinds(t)).toContain('survive');
    expect(last(t).state.file).toEqual([0x4f, 0x73, 0x20, 0x6c, 0x61, 0x62]);
  });
});

describe('Reliability (Silberschatz §11.8.3)', () => {
  it('mirrored pair, MTTF 100,000 h, repair 10 h: MTTDL = 100,000² / (2 × 10) = 500 × 10^6 h (about 57,000 years)', () => {
    expect(mttdl('raid1', 100_000, 10)).toBe(500e6);
    expect(Math.round(mttdl('raid1', 100_000, 10) / (24 * 365))).toBe(57078);
  });
  it('RAID 0 of 4 disks fails 4 times as often as one disk; RAID 5 of 4: MTTF² / (4·3·MTTR)', () => {
    expect(mttdl('raid0', 100_000, 10)).toBe(25_000);
    expect(mttdl('raid5', 100_000, 10)).toBeCloseTo(1e10 / 120, 3);
  });
});

describe('invariants', () => {
  for (const level of RAID_LEVELS)
    for (const story of RAID_STORIES)
      it(`${level} ${story}: reads/writes only grow; the file is either whole or marked lost`, () => {
        const r = runRaid(level, story);
        for (let i = 1; i < r.length; i++)
          for (let d = 0; d < r[i].state.disks.length; d++) {
            expect(r[i].state.disks[d].reads).toBeGreaterThanOrEqual(r[i - 1].state.disks[d].reads);
            expect(r[i].state.disks[d].writes).toBeGreaterThanOrEqual(r[i - 1].state.disks[d].writes);
          }
        const end = last(r).state;
        if (last(r).data.survived) expect(end.file.length).toBe(FILE.length);
        else expect(end.lost).toBe(true);
        expect(runRaid(level, story)).toEqual(r);
      });
  it('rejects bad input', () => {
    expect(() => runRaid('raid7' as never)).toThrow();
  });
});
