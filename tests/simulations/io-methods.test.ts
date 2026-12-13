import { describe, expect, it } from 'vitest';
import { IO_MODES, PIO_SECTOR_NS, ioTotals, runIo, validateIo } from '@/simulations/io/methods';

// Hand-worked values. Assumptions (from the engine): register access 120 ns, PIO sector 256 × 120 = 30,720 ns,
// interrupt 2,000 ns, UDMA-5 sector 5,120 ns, drive 60 µs per sector, 4 sectors.
//  Polling:   7 writes = 840; per sector 60,000 spin + 120 ready read + 30,720 copy = 90,840
//             total 840 + 4 × 90,840 = 364,200; all of it CPU time.
//  Interrupt: 840 + 4 × (60,000 drive + 2,000 irq + 30,720 copy) = 371,720;
//             CPU busy 840 + 4 × 32,720 = 131,720; free 4 × 60,000 = 240,000.
//  DMA:       11 writes = 1,320; 4 × (60,000 + 5,120) = 260,480; one irq 2,000 → 263,800;
//             CPU busy 1,320 + 2,000 = 3,320; free 260,480.
describe('I/O methods on an ATA disk', () => {
  const base = { sectors: 4, driveUs: 60 };

  it('polling keeps the CPU busy the whole time', () => {
    const t = ioTotals({ mode: 'polling', ...base });
    expect(PIO_SECTOR_NS).toBe(30720);
    expect(t.t).toBe(364200);
    expect(t.cpuIo).toBe(364200);
    expect(t.cpuOther).toBe(0);
    expect(t.irqs).toBe(0);
    // 500 busy reads (60,000 / 120) and 1 ready read per sector.
    expect(t.statusReads).toBe(4 * 501);
  });

  it('interrupts free the CPU while the drive works, at 2 µs per sector', () => {
    const t = ioTotals({ mode: 'interrupt', ...base });
    expect(t.t).toBe(371720);
    expect(t.cpuIo).toBe(131720);
    expect(t.cpuOther).toBe(240000);
    expect(t.irqs).toBe(4);
    expect(t.statusReads).toBe(4);
  });

  it('DMA interrupts once and leaves the CPU almost free', () => {
    const t = ioTotals({ mode: 'dma', ...base });
    expect(t.t).toBe(263800);
    expect(t.cpuIo).toBe(3320);
    expect(t.cpuOther).toBe(260480);
    expect(t.irqs).toBe(1);
  });

  it('a fast drive (6 µs) makes polling finish before interrupts', () => {
    // Polling 840 + 4 × (6,000 + 120 + 30,720) = 148,200; interrupt 840 + 4 × (6,000 + 2,000 + 30,720) = 155,720.
    expect(ioTotals({ mode: 'polling', sectors: 4, driveUs: 6 }).t).toBe(148200);
    expect(ioTotals({ mode: 'interrupt', sectors: 4, driveUs: 6 }).t).toBe(155720);
  });

  it('sends the real ATA register sequence', () => {
    const pio = runIo({ mode: 'polling', ...base }).find((s) => s.kind === 'command')!;
    expect(pio.access.map((a) => `${a.reg}=${a.value}`)).toEqual([
      'control=0x02', 'drive=0xE0', 'count=0x04', 'lbaLo=0x00', 'lbaMid=0x08', 'lbaHi=0x00', 'cmdStatus=0x20',
    ]);
    const irq = runIo({ mode: 'interrupt', ...base }).find((s) => s.kind === 'command')!;
    expect(irq.access[0].value).toBe('0x00');
    const dma = runIo({ mode: 'dma', ...base }).find((s) => s.kind === 'command')!;
    expect(dma.access.map((a) => `${a.reg}=${a.value}`)).toEqual([
      'bmPrdt=0x00200000', 'bmStatus=0x06', 'bmCmd=0x08', 'control=0x00',
      'drive=0xE0', 'count=0x04', 'lbaLo=0x00', 'lbaMid=0x08', 'lbaHi=0x00', 'cmdStatus=0xC8', 'bmCmd=0x09',
    ]);
    expect(dma.data.prdBytes).toBe(2048);
  });

  it('keeps time consistent: CPU work + free time = elapsed, and segments tile the CPU lane', () => {
    for (const mode of IO_MODES)
      for (const driveUs of [6, 60, 600])
        for (const sectors of [1, 3, 8]) {
          const steps = runIo({ mode, sectors, driveUs });
          const end = steps[steps.length - 1].state;
          expect(end.cpuIo + end.cpuOther).toBe(end.t);
          expect(end.sectorsDone).toBe(sectors);
          expect(end.buffer.every(Boolean)).toBe(true);
          const cpu = end.segs.filter((s) => s.lane === 'cpu');
          let at = 0;
          for (const s of cpu) {
            expect(s.from).toBe(at);
            at = s.to;
          }
          expect(at).toBe(end.t);
          // Time never goes back, and every step's duration is the change in t.
          for (let i = 1; i < steps.length; i++) expect(steps[i].state.t - steps[i - 1].state.t).toBe(steps[i].ns);
        }
  });

  it('fills the buffer one sector at a time, in order', () => {
    const steps = runIo({ mode: 'interrupt', sectors: 3, driveUs: 60 });
    const fills = steps.filter((s) => s.kind === 'copy').map((s) => s.state.buffer.filter(Boolean).length);
    expect(fills).toEqual([1, 2, 3]);
    const copies = steps.filter((s) => s.kind === 'copy').map((s) => s.data.at);
    expect(copies).toEqual(['0x00100000', '0x00100200', '0x00100400']);
  });

  it('rejects bad input and is deterministic', () => {
    expect(validateIo({ mode: 'dma', sectors: 0, driveUs: 60 })).toContain('sectors');
    expect(validateIo({ mode: 'dma', sectors: 9, driveUs: 60 })).toContain('sectors');
    expect(validateIo({ mode: 'dma', sectors: 2, driveUs: 0.05 })).toContain('driveUs');
    expect(() => runIo({ mode: 'polling', sectors: 2, driveUs: -1 })).toThrow();
    expect(runIo({ mode: 'dma', sectors: 2, driveUs: 60 })).toEqual(runIo({ mode: 'dma', sectors: 2, driveUs: 60 }));
  });
});
