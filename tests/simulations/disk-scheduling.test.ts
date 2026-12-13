import { describe, expect, it } from 'vitest';
import { DISK_ALGOS, GEOM, ROT_MS, SECTOR_MS, TEXTBOOK, chsOf, diskTotals, lbaOf, runDisk, seekMs } from '@/simulations/disk/scheduling';

// Silberschatz Fig. 11.6–11.9: queue 98, 183, 37, 122, 14, 124, 65, 67; head at cylinder 53; cylinders 0–199.
// Hand-worked head movement (cylinders):
//  FCFS        45+85+146+85+108+110+59+2 = 640
//  SSTF        53→65→67→37→14→98→122→124→183: 12+2+30+23+84+24+2+59 = 236
//  SCAN down   53→37→14→0, then 65…183: 53 + 183 = 236          SCAN up    53→183→199→37→14: 146 + 185 = 331
//  C-SCAN up   53→199 (146), return 199→0 (199), 0→37 (37) = 382
//  C-SCAN down 53→0 (53), return 0→199 (199), 199→65 (134) = 386
//  LOOK down   53→14 (39), 14→183 (169) = 208                     LOOK up    53→183 (130), 183→14 (169) = 299
//  C-LOOK up   53→183 (130), jump 183→14 (169), 14→37 (23) = 322  C-LOOK down 53→14 (39), jump 14→183 (169), 183→65 (118) = 326
describe('disk scheduling', () => {
  it('head movement matches the textbook', () => {
    expect(diskTotals('fcfs').moved).toBe(640);
    expect(diskTotals('sstf').moved).toBe(236);
    expect(diskTotals('scan', 'down').moved).toBe(236);
    expect(diskTotals('scan', 'up').moved).toBe(331);
    expect(diskTotals('cscan', 'up').moved).toBe(382);
    expect(diskTotals('cscan', 'down').moved).toBe(386);
    expect(diskTotals('look', 'down').moved).toBe(208);
    expect(diskTotals('look', 'up').moved).toBe(299);
    expect(diskTotals('clook', 'up').moved).toBe(322);
    expect(diskTotals('clook', 'down').moved).toBe(326);
  });

  it('service order', () => {
    expect(diskTotals('sstf').order).toEqual([65, 67, 37, 14, 98, 122, 124, 183]);
    expect(diskTotals('scan', 'down').path).toEqual([53, 37, 14, 0, 65, 67, 98, 122, 124, 183]);
    expect(diskTotals('cscan', 'up').path).toEqual([53, 65, 67, 98, 122, 124, 183, 199, 0, 14, 37]);
    expect(diskTotals('clook', 'up').path).toEqual([53, 65, 67, 98, 122, 124, 183, 14, 37]);
  });

  it('LBA ↔ cylinder, head, sector', () => {
    // LBA = (C × 4 + H) × 63 + (S − 1). Cylinder 98, head 1, sector 11: (392 + 1) × 63 + 10 = 24,769.
    expect(lbaOf({ c: 98, h: 1, s: 11 })).toBe(24769);
    expect(chsOf(24769)).toEqual({ c: 98, h: 1, s: 11 });
    for (const r of TEXTBOOK) expect(chsOf(lbaOf(r))).toEqual(r);
    expect(GEOM.cylinders * GEOM.heads * GEOM.spt * GEOM.sectorBytes).toBe(25804800);
  });

  it('access time = seek + rotational latency + transfer, for the first FCFS request', () => {
    // Seek 53 → 98: 45 cylinders → 1 + 45 × 0.05 = 3.25 ms.
    expect(seekMs(45)).toBeCloseTo(3.25, 10);
    // One turn = 60,000 / 7,200 = 8.333 ms. Sector 11 starts 10 sectors after sector 1, at 10 × 8.333/63 = 1.3228 ms
    // into each turn; the arm arrives at 3.25 ms, so it waits until 1.3228 + 8.3333 = 9.6561 ms: 6.4061 ms.
    const run = runDisk('fcfs');
    const rot = run.find((s) => s.kind === 'rotate')!;
    expect(rot.t).toBeCloseTo(3.25, 10);
    expect(Number(rot.data.ms)).toBeCloseTo(10 * SECTOR_MS + ROT_MS - 3.25, 10);
    expect(Number(rot.data.ms)).toBeCloseTo(6.4061, 4);
    // Transfer 8 sectors = 8 × 8.333 / 63 = 1.0582 ms; done at 10.7143 ms.
    const xfer = run.find((s) => s.kind === 'transfer')!;
    expect(Number(xfer.data.ms)).toBeCloseTo(1.0582, 4);
    expect(run.find((s) => s.kind === 'complete')!.t).toBeCloseTo(3.25 + 6.40608 + 1.05820, 4);
  });

  it('invariants: every request served once, time and movement add up', () => {
    for (const a of DISK_ALGOS)
      for (const dir of ['up', 'down'] as const) {
        const run = runDisk(a, dir);
        const end = run[run.length - 1].state;
        expect([...end.served].sort()).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8']);
        const moves = end.path.slice(1).reduce((s, c, i) => s + Math.abs(c - end.path[i]), 0);
        expect(moves).toBe(end.moved);
        let t = 0;
        for (const s of run) {
          expect(s.t).toBeGreaterThanOrEqual(t - 1e-9);
          t = s.t;
        }
        expect(runDisk(a, dir)).toEqual(run);
      }
  });

  it('rejects bad input', () => {
    expect(() => runDisk('fcfs', 'up', [{ c: 200, h: 0, s: 1 }])).toThrow();
    expect(() => runDisk('fcfs', 'up', [{ c: 10, h: 0, s: 60 }])).toThrow();
    expect(() => runDisk('fcfs', 'up', TEXTBOOK, -1)).toThrow();
  });
});
