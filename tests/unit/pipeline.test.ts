import { describe, expect, it } from 'vitest';
import { PIPE_PROGRAMS, chart, pasm, runPipeline, type PipeOptions } from '@/simulations/cpu-arch/pipeline';

const P = (id: string) => PIPE_PROGRAMS.find((p) => p.id === id)!;
const run = (id: string, o: Partial<PipeOptions> = {}) => runPipeline(P(id).program, { ...P(id).options, ...o });
const end = (id: string, o: Partial<PipeOptions> = {}) => run(id, o).at(-1)!;

describe('5-stage pipeline', () => {
  it('assembles three-operand instructions', () => {
    expect(pasm('ADD R1, R2, R3')).toMatchObject({ op: 'ADD', rd: 'R1', rs: 'R2', rt: 'R3' });
    expect(pasm('ADDI R1, R1, #-1')).toMatchObject({ op: 'ADDI', rd: 'R1', rs: 'R1', imm: -1 });
    expect(pasm('BNE R1, R0, 1')).toMatchObject({ op: 'BNE', rs: 'R1', rt: 'R0', target: 1 });
  });

  it('without hazards, n instructions take n + 4 cycles', () => {
    const c = runPipeline({ code: ['ADD R1, R2, R3', 'ADD R4, R5, R6', 'ADD R7, R8, R9'] }, { forwarding: false, predictor: 'not-taken', unifiedMemory: false });
    expect(c.at(-1)!.stats).toMatchObject({ cycles: 7, retired: 3, stalls: 0 });
  });

  it('RAW hazards: 4 stalls without forwarding, none with forwarding; same results', () => {
    const slow = end('raw', { forwarding: false });
    const fast = end('raw', { forwarding: true });
    expect(slow.stats).toMatchObject({ retired: 5, stalls: 4, cycles: 13 });
    expect(fast.stats).toMatchObject({ retired: 5, stalls: 0, cycles: 9 });
    expect(slow.regs).toEqual(fast.regs);
    expect(fast.regs.R8).toBe(16);
  });

  it('forwards from EX/MEM and MEM/WB to the ALU inputs', () => {
    const fwd = run('raw', { forwarding: true }).flatMap((c) => c.forwards);
    expect(fwd.some((f) => f.from === 'EX/MEM' && f.reg === 'R1')).toBe(true);
    expect(fwd.some((f) => f.from === 'MEM/WB' && f.reg === 'R1')).toBe(true);
  });

  it('a load-use hazard stalls one cycle even with forwarding', () => {
    const c = run('loaduse');
    expect(c.filter((x) => x.stall?.reason === 'loaduse').length).toBe(1);
    expect(c.at(-1)!.stats).toMatchObject({ retired: 4, stalls: 1, cycles: 9 });
    expect(c.at(-1)!.regs).toMatchObject({ R1: 7, R2: 17, R4: 10 });
  });

  it('branches: predict-not-taken flushes 4 times, a 2-bit predictor only twice', () => {
    const nt = end('branch', { predictor: 'not-taken' });
    const two = end('branch', { predictor: '2bit' });
    expect(nt.stats.flushes).toBe(4);
    expect(two.stats.flushes).toBe(2);
    expect(two.stats.cycles).toBe(nt.stats.cycles - 4);
    expect(nt.regs.R2).toBe(25);
    expect(two.regs.R2).toBe(25);
  });

  it('flushed wrong-path instructions never retire', () => {
    const c = run('branch');
    const flushed = new Set(c.flatMap((x) => x.flush?.flushed ?? []));
    expect(flushed.size).toBe(8);
    expect(c.some((x) => x.retired !== null && flushed.has(x.retired))).toBe(false);
  });

  it('one shared memory port: IF waits while a load or store is in MEM', () => {
    const shared = end('struct', { unifiedMemory: true });
    const split = end('struct', { unifiedMemory: false });
    expect(split.stats.stalls).toBe(0);
    expect(shared.stats.stalls).toBeGreaterThan(0);
    expect(shared.stats.cycles).toBe(split.stats.cycles + shared.stats.stalls);
    expect(shared.regs).toEqual(split.regs);
  });

  it('the chart shows each instruction moving IF → ID → EX → MEM → WB', () => {
    const rows = chart(run('raw', { forwarding: true }));
    expect(Object.values(rows[0].cells)).toEqual(['IF', 'ID', 'EX', 'MEM', 'WB']);
  });
});
