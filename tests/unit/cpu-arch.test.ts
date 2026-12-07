import { describe, expect, it } from 'vitest';
import { CPU_PROGRAMS, asm, run, VEC, USER_SP } from '@/simulations/cpu-arch/machine';

const prog = (id: string) => CPU_PROGRAMS.find((p) => p.id === id)!.program;
const last = (id: string) => run(prog(id)).at(-1)!.state;

describe('teaching CPU', () => {
  it('assembles operands', () => {
    expect(asm('ADD R1, R2')).toMatchObject({ op: 'ADD', rd: 'R1', rs: 'R2' });
    expect(asm('MOV R1, #5')).toMatchObject({ op: 'MOV', rd: 'R1', imm: 5 });
    expect(asm('LOAD R3, [22]')).toMatchObject({ op: 'LOAD', rd: 'R3', addr: 22 });
    expect(asm('STORE R1, [23]')).toMatchObject({ op: 'STORE', rs: 'R1', addr: 23 });
    expect(asm('JNZ 2')).toMatchObject({ op: 'JNZ', addr: 2 });
  });

  it('computes (7 + 5) × 3 = 36 and stores it', () => {
    const st = last('arith');
    expect(st.mem[23]).toBe(36);
    expect(st.regs.R1).toBe(36);
    expect(st.halted).toBe(true);
  });

  it('goes through fetch, decode, memory and write-back for LOAD, with a cache miss then hits', () => {
    const steps = run(prog('arith'));
    expect(steps.slice(0, 4).map((s) => s.stage)).toEqual(['fetch', 'decode', 'memory', 'writeback']);
    expect(steps[0].cache).toMatchObject({ which: 'L1I', hit: false });
    const secondFetch = steps.find((s) => s.n === 1 && s.stage === 'fetch')!;
    expect(secondFetch.cache!.hit).toBe(true);
    expect(steps[2].cache).toMatchObject({ which: 'L1D', hit: false, addr: 20 });
  });

  it('loops with CMP and JNZ: sum 4+3+2+1 = 10, Z flag set at the end', () => {
    const steps = run(prog('loop'));
    const st = steps.at(-1)!.state;
    expect(st.mem[24]).toBe(10);
    expect(steps.filter((s) => s.key === 'jump').length).toBe(3);
    expect(steps.filter((s) => s.key === 'noJump').length).toBe(1);
    expect(st.flags.Z).toBe(true);
  });

  it('divide by zero raises an exception, saves the faulting PC and enters the kernel handler', () => {
    const steps = run(prog('divzero'));
    const exc = steps.find((s) => s.key === 'enterHandler')!;
    expect(exc.state.mode).toBe('kernel');
    expect(exc.state.PC).toBe(VEC.divide);
    expect(exc.state.mem[63]).toBe(2); // the DIV instruction itself
    expect(steps.at(-1)!.key).toBe('kill');
    expect(steps.at(-1)!.state.mem[23]).toBe(0); // the STORE never ran
  });

  it('timer interrupt is taken between instructions, runs the ISR and returns', () => {
    const steps = run(prog('timer'));
    const irq = steps.findIndex((s) => s.key === 'irq');
    expect(steps[irq - 1].stage).toBe('writeback'); // the previous instruction completed
    const iret = steps.find((s) => s.key === 'iret')!;
    expect(iret.state.mode).toBe('user');
    expect(iret.state.PC).toBe(2);
    expect(iret.state.SP).toBe(USER_SP);
    const st = steps.at(-1)!.state;
    expect(st.mem[23]).toBe(4);
    expect(st.mem[26]).toBe(1);
  });

  it('system call enters kernel mode and returns to the next instruction', () => {
    const steps = run(prog('syscall'));
    const sc = steps.find((s) => s.key === 'syscall')!;
    expect(sc.state.mode).toBe('kernel');
    expect(sc.state.PC).toBe(VEC.syscall);
    const back = steps.find((s) => s.key === 'sysret')!;
    expect(back.state.PC).toBe(3);
    expect(back.state.mode).toBe('user');
    expect(steps.at(-1)!.state.mem[27]).toBe(42);
    expect(steps.at(-1)!.state.regs.R2).toBe(7);
  });
});

describe('context switch', () => {
  const steps = run(CPU_PROGRAMS.find((p) => p.id === 'switch')!.program);
  it('saves A’s registers and PC into its PCB, picks B, switches CR3 and restores B', () => {
    const save = steps.find((s) => s.key === 'save')!;
    expect(save.state.pcb!.A).toMatchObject({ PC: 3, state: 'ready' });
    expect(save.state.pcb!.A.regs.R1).toBe(12);
    const sched = steps.find((s) => s.key === 'sched')!;
    expect(sched.data).toMatchObject({ from: 'A', to: 'B' });
    const restore = steps.find((s) => s.key === 'restore')!;
    expect(restore.state).toMatchObject({ PC: 10, mode: 'user', current: 'B', cr3: 'page tables of B' });
    expect(restore.state.regs.R1).toBe(0);
  });
  it('B runs with its own values; A’s saved context is untouched', () => {
    const end = steps.at(-1)!.state;
    expect(end.mem[25]).toBe(507);
    expect(end.pcb!.A.regs.R1).toBe(12);
    expect(end.pcb!.A.PC).toBe(3);
  });
  it('the switch costs kernel steps in which no user instruction runs', () => {
    const from = steps.findIndex((s) => s.key === 'irq');
    const to = steps.findIndex((s) => s.key === 'restore');
    expect(to - from).toBeGreaterThanOrEqual(8);
    expect(steps.slice(from + 2, to).every((s) => s.state.mode === 'kernel')).toBe(true);
  });
});

describe('interrupt control and more exceptions', () => {
  const P = (id: string) => run(CPU_PROGRAMS.find((p) => p.id === id)!.program);
  it('masking: the timer request waits while IF = 0 and is taken right after STI', () => {
    const steps = P('masking');
    const masked = steps.findIndex((s) => s.key === 'masked');
    const sti = steps.findIndex((s) => s.key === 'sti');
    const take = steps.findIndex((s) => s.key === 'irqTake');
    expect(masked).toBeGreaterThan(0);
    expect(take).toBeGreaterThan(sti);
    expect(steps.filter((s) => s.key === 'masked').length).toBe(1);
    expect(steps.at(-1)!.state.regs.R1).toBe(3);
    expect(steps.at(-1)!.state.mem[26]).toBe(1);
  });
  it('nested: the urgent timer interrupts the disk ISR, then both return in order', () => {
    const steps = P('nested');
    const keys = steps.filter((s) => ['enterIsrX', 'enterNested', 'iret'].includes(s.key)).map((s) => `${s.key}:${s.data.src ?? ''}`);
    expect(keys).toEqual(['enterIsrX:DISK', 'enterNested:TIMER', 'iret:', 'iret:']);
    const inner = steps.find((s) => s.key === 'enterNested')!;
    expect(inner.state.isr).toEqual(['DISK', 'TIMER']);
    const end = steps.at(-1)!.state;
    expect(end.mode).toBe('user');
    expect(end.regs.R1).toBe(4);
    expect(end.mem[25]).toBe(1);
    expect(end.mem[26]).toBe(1);
  });
  it('a less urgent request waits while a more urgent ISR runs', () => {
    const steps = run({ code: ['MOV R1, #1', 'ADD R1, #1', 'ADD R1, #1', 'HLT'], irqs: [{ after: 1, src: 'TIMER' }, { after: 1, src: 'DISK' }] });
    const order = steps.filter((s) => s.key === 'enterIsrX' || s.key === 'enterNested').map((s) => s.data.src);
    expect(order).toEqual(['TIMER', 'DISK']);
  });
  it('invalid opcode and privileged instruction in user mode both enter the kernel handler', () => {
    expect(P('invalid').some((s) => s.key === 'enterUd' && s.state.mode === 'kernel')).toBe(true);
    const gp = P('protection');
    expect(gp.some((s) => s.key === 'enterGp')).toBe(true);
    expect(gp.at(-1)!.state.regs.R1).toBe(5);
  });
  it('overflow wraps to −32768 and sets V and N, without an exception', () => {
    const steps = P('overflow');
    const end = steps.at(-1)!.state;
    expect(end.regs.R1).toBe(-32768);
    expect(end.flags).toMatchObject({ V: true, N: true });
    expect(steps.some((s) => s.event === 'exception')).toBe(false);
  });
});
