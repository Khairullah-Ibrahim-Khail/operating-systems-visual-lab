/**
 * A small, exact teaching CPU for the instruction cycle (Hamacher / Stallings style datapath).
 *
 * Registers: R0–R3 (general purpose), PC, IR, MAR, MDR, SP and FLAGS (Z zero, N negative,
 * C carry, V overflow). Memory has 64 words: user code 0–19, user data 20–27, user stack 28–31,
 * kernel code 32–55 (handlers), kernel stack 56–63. Separate L1 instruction and data caches with
 * 4-word lines; a miss fills the line from RAM.
 *
 * Every instruction goes through micro-steps — fetch, decode, execute, memory, write-back — and
 * every micro-step lists the register transfers it performs (from → to, value), so the views can
 * animate exactly what the datapath does. Events:
 *   - exception: DIV by zero raises a divide error; the CPU saves PC and FLAGS on the kernel
 *     stack, switches to kernel mode and jumps to the handler.
 *   - interrupt: the timer raises an IRQ through the interrupt controller; the CPU finishes the
 *     current instruction first, then saves PC/FLAGS and runs the timer ISR; IRET returns.
 *   - system call: SYSCALL switches to kernel mode at the system-call entry; SYSRET returns.
 */

export type Reg = 'R0' | 'R1' | 'R2' | 'R3';
export type Op = 'MOV' | 'LOAD' | 'STORE' | 'ADD' | 'SUB' | 'MUL' | 'DIV' | 'CMP' | 'JMP' | 'JZ' | 'JNZ' | 'JLT' | 'PUSH' | 'POP' | 'SYSCALL' | 'SYSRET' | 'IRET' | 'HLT' | 'NOP' | 'TICK' | 'SAVE' | 'SCHED' | 'RESTORE';

export interface Instr {
  op: Op;
  rd?: Reg;
  rs?: Reg;
  imm?: number;
  addr?: number;
  text: string;
}

export type Stage = 'fetch' | 'decode' | 'execute' | 'memory' | 'writeback' | 'event';
export type Part = 'PC' | 'IR' | 'MAR' | 'MDR' | 'SP' | 'FLAGS' | Reg | 'CU' | 'ALU' | 'L1I' | 'L1D' | 'RAM' | 'PIC' | 'TIMER' | 'BUS' | 'CR3';

export interface Transfer {
  from: Part;
  to: Part;
  value: string;
}

export interface Flags {
  Z: boolean;
  N: boolean;
  C: boolean;
  V: boolean;
}

export interface CpuState {
  regs: Record<Reg, number>;
  PC: number;
  IR: string;
  MAR: number;
  MDR: number;
  SP: number;
  flags: Flags;
  mode: 'user' | 'kernel';
  mem: number[];
  /** Cache lines present (line index = address >> 2). */
  l1i: number[];
  l1d: number[];
  halted: boolean;
  cycle: number;
  /** Context-switch scenario: the running process, the page-table base and the saved contexts. */
  current?: 'A' | 'B';
  cr3?: string;
  pcb?: Record<'A' | 'B', SavedContext>;
}

export interface SavedContext {
  regs: Record<Reg, number>;
  PC: number;
  SP: number;
  flags: Flags;
  state: 'running' | 'ready';
}

export interface CpuStep {
  /** Index of the instruction (in execution order). */
  n: number;
  stage: Stage;
  /** Message key for the explanation and its values. */
  key: string;
  data: Record<string, string | number>;
  transfers: Transfer[];
  /** Cache result for this step's memory access, if any. */
  cache?: { which: 'L1I' | 'L1D'; hit: boolean; addr: number };
  event?: 'exception' | 'interrupt' | 'syscall' | 'return';
  instr?: string;
  state: CpuState;
}

export const MEM_SIZE = 64;
export const DATA = 20;
export const USER_SP = 32;
export const KERNEL_SP = 64;
export const VEC = { divide: 32, timer: 40, syscall: 48 };

const R = /^R[0-3]$/;

/** Assembles one line, e.g. "ADD R1, R2", "MOV R1, #5", "LOAD R1, [20]", "JNZ 3". */
export function asm(line: string): Instr {
  const [opRaw, rest = ''] = line.trim().split(/\s+(.*)/);
  const op = opRaw.toUpperCase() as Op;
  const args = rest.split(',').map((x) => x.trim()).filter(Boolean);
  const ins: Instr = { op, text: line.trim() };
  for (const [i, a] of args.entries()) {
    if (R.test(a)) {
      if (i === 0 && op !== 'PUSH' && op !== 'STORE') ins.rd = a as Reg;
      else if (op === 'STORE' && i === 0) ins.rs = a as Reg;
      else if (op === 'PUSH') ins.rs = a as Reg;
      else ins.rs = a as Reg;
    } else if (a.startsWith('#')) ins.imm = Number(a.slice(1));
    else if (a.startsWith('[')) ins.addr = Number(a.slice(1, -1));
    else ins.addr = Number(a);
  }
  return ins;
}

export interface Program {
  code: string[];
  data?: Record<number, number>;
  /** Timer interrupt fires after this many completed user instructions. */
  timerAfter?: number;
  /** Context switch: a second process B starts at this address; the timer ISR switches to it. */
  switchTo?: number;
}

/** Kernel handlers at their vectors. */
const KERNEL: Record<number, string[]> = {
  [VEC.divide]: ['MOV R3, #0', 'HLT'],
  [VEC.timer]: ['TICK', 'IRET'],
  // Used instead of the plain timer ISR when a program has a second process to switch to.
  [VEC.timer + 4]: ['SAVE', 'SCHED', 'RESTORE'],
  [VEC.syscall]: ['STORE R1, [27]', 'SYSRET'],
};

const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const wrap16 = (v: number) => ((((v + 32768) % 65536) + 65536) % 65536) - 32768;

export function run(prog: Program, maxInstr = 60): CpuStep[] {
  const text: Array<Instr | null> = Array(MEM_SIZE).fill(null);
  prog.code.forEach((l, i) => (text[i] = asm(l)));
  for (const [v, lines] of Object.entries(KERNEL)) lines.forEach((l, i) => (text[Number(v) + i] = asm(l)));
  const mem = Array(MEM_SIZE).fill(0);
  text.forEach((ins, i) => ins && (mem[i] = 1)); // non-zero marks an instruction word
  for (const [a, v] of Object.entries(prog.data ?? {})) mem[Number(a)] = v;
  const s: CpuState = { regs: { R0: 0, R1: 0, R2: 0, R3: 0 }, PC: 0, IR: '', MAR: 0, MDR: 0, SP: USER_SP, flags: { Z: false, N: false, C: false, V: false }, mode: 'user', mem, l1i: [], l1d: [], halted: false, cycle: 0 };
  if (prog.switchTo !== undefined) {
    s.current = 'A';
    s.cr3 = 'page tables of A';
    const fresh = (pc: number): SavedContext => ({ regs: { R0: 0, R1: 0, R2: 0, R3: 0 }, PC: pc, SP: USER_SP - 2, flags: { Z: false, N: false, C: false, V: false }, state: 'ready' });
    s.pcb = { A: { ...fresh(0), state: 'running' }, B: fresh(prog.switchTo) };
  }
  const steps: CpuStep[] = [];
  let n = 0;
  let userDone = 0;
  let timerFired = false;
  const push = (stage: Stage, key: string, data: CpuStep['data'], transfers: Transfer[], extra: Partial<CpuStep> = {}) => {
    s.cycle++;
    steps.push({ n, stage, key, data, transfers, state: copy(s), ...extra });
  };
  const cacheAccess = (which: 'L1I' | 'L1D', addr: number) => {
    const list = which === 'L1I' ? s.l1i : s.l1d;
    const line = addr >> 2;
    const hit = list.includes(line);
    if (!hit) list.push(line);
    return { which, hit, addr };
  };
  const setFlags = (res: number, raw: number, a: number, b: number, sub: boolean) => {
    s.flags.Z = res === 0;
    s.flags.N = res < 0;
    s.flags.C = sub ? a < b : raw > 32767;
    s.flags.V = raw !== res;
  };
  const kernelPushes = (savePc: number) => {
    // The CPU saves the return address and FLAGS on the kernel stack.
    const flagsWord = (s.flags.Z ? 1 : 0) | (s.flags.N ? 2 : 0) | (s.flags.C ? 4 : 0) | (s.flags.V ? 8 : 0);
    const userSp = s.SP;
    s.SP = KERNEL_SP;
    s.SP--;
    s.mem[s.SP] = savePc;
    s.SP--;
    s.mem[s.SP] = flagsWord;
    s.SP--;
    s.mem[s.SP] = userSp;
    s.mode = 'kernel';
  };
  const kernelPops = () => {
    const userSp = s.mem[s.SP++];
    const f = s.mem[s.SP++];
    const pc = s.mem[s.SP++];
    s.flags = { Z: !!(f & 1), N: !!(f & 2), C: !!(f & 4), V: !!(f & 8) };
    s.SP = userSp;
    s.PC = pc;
    s.mode = 'user';
  };

  while (!s.halted && n < maxInstr) {
    // An interrupt is taken only between instructions, and only in user mode here.
    if (prog.timerAfter !== undefined && !timerFired && userDone >= prog.timerAfter && s.mode === 'user') {
      timerFired = true;
      push('event', 'irq', {}, [{ from: 'TIMER', to: 'PIC', value: 'IRQ 0' }, { from: 'PIC', to: 'CU', value: 'INTR' }], { event: 'interrupt' });
      const ret = s.PC;
      kernelPushes(ret);
      const vec = prog.switchTo !== undefined ? VEC.timer + 4 : VEC.timer;
      s.PC = vec;
      push('event', 'enterIsr', { ret, vec }, [{ from: 'PC', to: 'RAM', value: `ret ${ret}` }, { from: 'FLAGS', to: 'RAM', value: 'FLAGS' }, { from: 'CU', to: 'PC', value: String(vec) }], { event: 'interrupt' });
    }
    const pc = s.PC;
    const ins = text[pc];
    // ---- Fetch ----
    s.MAR = pc;
    const c = cacheAccess('L1I', pc);
    s.MDR = mem[pc];
    s.IR = ins ? ins.text : '???';
    s.PC = pc + 1;
    push('fetch', 'fetch', { pc, ins: s.IR, next: s.PC }, [{ from: 'PC', to: 'MAR', value: String(pc) }, ...(c.hit ? [] : [{ from: 'RAM' as Part, to: 'L1I' as Part, value: `line ${pc >> 2}` }]), { from: 'L1I', to: 'MDR', value: s.IR }, { from: 'MDR', to: 'IR', value: s.IR }, { from: 'ALU', to: 'PC', value: String(s.PC) }], { cache: c, instr: s.IR });
    if (!ins) {
      s.halted = true;
      push('decode', 'invalid', { pc }, [{ from: 'IR', to: 'CU', value: '???' }], { instr: '???' });
      break;
    }
    // ---- Decode ----
    push('decode', 'decode', { op: ins.op, rd: ins.rd ?? '', rs: ins.rs ?? '', imm: ins.imm ?? '', addr: ins.addr ?? '' }, [{ from: 'IR', to: 'CU', value: ins.op }], { instr: ins.text });
    const src = ins.rs !== undefined ? s.regs[ins.rs] : ins.imm ?? 0;
    const srcPart: Part = ins.rs ?? 'IR';
    switch (ins.op) {
      case 'MOV':
        s.regs[ins.rd!] = src;
        push('writeback', 'mov', { rd: ins.rd!, v: src }, [{ from: srcPart, to: ins.rd!, value: String(src) }], { instr: ins.text });
        break;
      case 'LOAD': {
        s.MAR = ins.addr!;
        const cd = cacheAccess('L1D', ins.addr!);
        s.MDR = s.mem[ins.addr!];
        push('memory', 'load', { addr: ins.addr!, v: s.MDR, hit: cd.hit ? 'hit' : 'miss' }, [{ from: 'IR', to: 'MAR', value: String(ins.addr) }, ...(cd.hit ? [] : [{ from: 'RAM' as Part, to: 'L1D' as Part, value: `line ${ins.addr! >> 2}` }]), { from: 'L1D', to: 'MDR', value: String(s.MDR) }], { cache: cd, instr: ins.text });
        s.regs[ins.rd!] = s.MDR;
        push('writeback', 'wb', { rd: ins.rd!, v: s.MDR }, [{ from: 'MDR', to: ins.rd!, value: String(s.MDR) }], { instr: ins.text });
        break;
      }
      case 'STORE': {
        s.MAR = ins.addr!;
        s.MDR = s.regs[ins.rs!];
        const cd = cacheAccess('L1D', ins.addr!);
        s.mem[ins.addr!] = s.MDR;
        push('memory', 'store', { addr: ins.addr!, v: s.MDR, rs: ins.rs!, hit: cd.hit ? 'hit' : 'miss' }, [{ from: ins.rs!, to: 'MDR', value: String(s.MDR) }, { from: 'IR', to: 'MAR', value: String(ins.addr) }, { from: 'MDR', to: 'L1D', value: String(s.MDR) }, { from: 'L1D', to: 'RAM', value: String(s.MDR) }], { cache: cd, instr: ins.text });
        break;
      }
      case 'ADD':
      case 'SUB':
      case 'MUL':
      case 'CMP': {
        const a = s.regs[ins.rd!];
        const raw = ins.op === 'ADD' ? a + src : ins.op === 'MUL' ? a * src : a - src;
        const res = wrap16(raw);
        setFlags(res, raw, a, src, ins.op === 'SUB' || ins.op === 'CMP');
        const f = `Z=${+s.flags.Z} N=${+s.flags.N} C=${+s.flags.C} V=${+s.flags.V}`;
        push('execute', ins.op === 'CMP' ? 'cmp' : 'alu', { op: ins.op, a, b: src, res, flags: f }, [{ from: ins.rd!, to: 'ALU', value: String(a) }, { from: srcPart, to: 'ALU', value: String(src) }, { from: 'ALU', to: 'FLAGS', value: f }], { instr: ins.text });
        if (ins.op !== 'CMP') {
          s.regs[ins.rd!] = res;
          push('writeback', 'wb', { rd: ins.rd!, v: res }, [{ from: 'ALU', to: ins.rd!, value: String(res) }], { instr: ins.text });
        }
        break;
      }
      case 'DIV': {
        const a = s.regs[ins.rd!];
        if (src === 0) {
          // Divide error: a fault, so the saved PC points at the DIV itself.
          push('execute', 'divzero', { a }, [{ from: ins.rd!, to: 'ALU', value: String(a) }, { from: srcPart, to: 'ALU', value: '0' }, { from: 'ALU', to: 'CU', value: '#DE' }], { event: 'exception', instr: ins.text });
          kernelPushes(pc);
          s.PC = VEC.divide;
          push('event', 'enterHandler', { ret: pc, vec: VEC.divide }, [{ from: 'PC', to: 'RAM', value: `ret ${pc}` }, { from: 'FLAGS', to: 'RAM', value: 'FLAGS' }, { from: 'CU', to: 'PC', value: String(VEC.divide) }], { event: 'exception', instr: ins.text });
          break;
        }
        const res = Math.trunc(a / src);
        setFlags(res, res, a, src, false);
        push('execute', 'alu', { op: 'DIV', a, b: src, res, flags: `Z=${+s.flags.Z} N=${+s.flags.N} C=${+s.flags.C} V=${+s.flags.V}` }, [{ from: ins.rd!, to: 'ALU', value: String(a) }, { from: srcPart, to: 'ALU', value: String(src) }], { instr: ins.text });
        s.regs[ins.rd!] = res;
        push('writeback', 'wb', { rd: ins.rd!, v: res }, [{ from: 'ALU', to: ins.rd!, value: String(res) }], { instr: ins.text });
        break;
      }
      case 'JMP':
      case 'JZ':
      case 'JNZ':
      case 'JLT': {
        const take = ins.op === 'JMP' || (ins.op === 'JZ' && s.flags.Z) || (ins.op === 'JNZ' && !s.flags.Z) || (ins.op === 'JLT' && s.flags.N);
        if (take) s.PC = ins.addr!;
        push('execute', take ? 'jump' : 'noJump', { op: ins.op, target: ins.addr!, pc: s.PC }, take ? [{ from: 'FLAGS', to: 'CU', value: ins.op }, { from: 'IR', to: 'PC', value: String(ins.addr) }] : [{ from: 'FLAGS', to: 'CU', value: ins.op }], { instr: ins.text });
        break;
      }
      case 'PUSH':
        s.SP--;
        s.mem[s.SP] = s.regs[ins.rs!];
        push('memory', 'push', { v: s.regs[ins.rs!], sp: s.SP }, [{ from: 'SP', to: 'MAR', value: String(s.SP) }, { from: ins.rs!, to: 'RAM', value: String(s.regs[ins.rs!]) }], { instr: ins.text });
        break;
      case 'POP':
        s.regs[ins.rd!] = s.mem[s.SP];
        push('memory', 'pop', { v: s.mem[s.SP], sp: s.SP + 1 }, [{ from: 'SP', to: 'MAR', value: String(s.SP) }, { from: 'RAM', to: ins.rd!, value: String(s.mem[s.SP]) }], { instr: ins.text });
        s.SP++;
        break;
      case 'SYSCALL':
        kernelPushes(s.PC);
        s.PC = VEC.syscall;
        push('event', 'syscall', { nr: s.regs.R0, ret: s.mem[s.SP + 2], vec: VEC.syscall }, [{ from: 'PC', to: 'RAM', value: 'ret' }, { from: 'CU', to: 'PC', value: String(VEC.syscall) }], { event: 'syscall', instr: ins.text });
        break;
      case 'SYSRET':
      case 'IRET':
        kernelPops();
        push('event', ins.op === 'IRET' ? 'iret' : 'sysret', { pc: s.PC }, [{ from: 'RAM', to: 'PC', value: String(s.PC) }, { from: 'RAM', to: 'FLAGS', value: 'FLAGS' }], { event: 'return', instr: ins.text });
        break;
      case 'SAVE': {
        // The interrupted process's context: the return PC and FLAGS saved by the CPU on the kernel
        // stack, and the registers, which the kernel copies itself.
        const cur = s.current!;
        const userSp = s.mem[s.SP];
        const f = s.mem[s.SP + 1];
        const pcRet = s.mem[s.SP + 2];
        s.pcb![cur] = { regs: { ...s.regs }, PC: pcRet, SP: userSp, flags: { Z: !!(f & 1), N: !!(f & 2), C: !!(f & 4), V: !!(f & 8) }, state: 'ready' };
        push('execute', 'save', { p: cur, pc: pcRet, r0: s.regs.R0, r1: s.regs.R1, r2: s.regs.R2, r3: s.regs.R3 }, [...(['R0', 'R1', 'R2', 'R3'] as Reg[]).map((r) => ({ from: r as Part, to: 'RAM' as Part, value: `PCB ${cur}.${r} = ${s.regs[r]}` })), { from: 'CU', to: 'RAM', value: `PCB ${cur}.PC = ${pcRet}` }], { instr: ins.text });
        break;
      }
      case 'SCHED': {
        const next = s.current === 'A' ? 'B' : 'A';
        push('execute', 'sched', { from: s.current!, to: next }, [{ from: 'RAM', to: 'CU', value: `pick ${next}` }], { instr: ins.text });
        s.current = next;
        break;
      }
      case 'RESTORE': {
        const cur = s.current!;
        const c = s.pcb![cur];
        s.cr3 = `page tables of ${cur}`;
        s.regs = { ...c.regs };
        s.flags = { ...c.flags };
        s.SP = c.SP;
        s.PC = c.PC;
        s.mode = 'user';
        s.pcb![cur] = { ...c, state: 'running' };
        push('event', 'restore', { p: cur, pc: c.PC }, [{ from: 'RAM', to: 'CR3', value: `tables of ${cur}` }, ...(['R0', 'R1', 'R2', 'R3'] as Reg[]).map((r) => ({ from: 'RAM' as Part, to: r as Part, value: String(c.regs[r]) })), { from: 'RAM', to: 'PC', value: String(c.PC) }, { from: 'RAM', to: 'FLAGS', value: 'FLAGS' }], { event: 'return', instr: ins.text });
        break;
      }
      case 'TICK':
        s.mem[26] += 1;
        push('execute', 'tick', { ticks: s.mem[26] }, [{ from: 'CU', to: 'PIC', value: 'EOI' }], { instr: ins.text });
        break;
      case 'HLT':
        s.halted = true;
        push('execute', s.mode === 'kernel' ? 'kill' : 'hlt', {}, [], { instr: ins.text });
        break;
      case 'NOP':
        break;
    }
    if (s.mode === 'user' && !['SYSRET', 'IRET', 'RESTORE'].includes(ins.op)) userDone++;
    n++;
  }
  return steps;
}

export interface CpuScenario {
  id: string;
  program: Program;
}

/** Programs, one idea each. Data words live at 20–27. */
export const CPU_PROGRAMS: CpuScenario[] = [
  {
    id: 'arith',
    // result = (a + b) × c with a = 7, b = 5, c = 3
    program: { code: ['LOAD R1, [20]', 'LOAD R2, [21]', 'ADD R1, R2', 'LOAD R3, [22]', 'MUL R1, R3', 'STORE R1, [23]', 'HLT'], data: { 20: 7, 21: 5, 22: 3 } },
  },
  {
    id: 'loop',
    // sum = 4 + 3 + 2 + 1 with CMP and a conditional branch
    program: { code: ['MOV R1, #0', 'MOV R2, #4', 'ADD R1, R2', 'SUB R2, #1', 'CMP R2, #0', 'JNZ 2', 'STORE R1, [24]', 'HLT'] },
  },
  {
    id: 'divzero',
    program: { code: ['MOV R1, #10', 'MOV R2, #0', 'DIV R1, R2', 'STORE R1, [23]', 'HLT'] },
  },
  {
    id: 'timer',
    program: { code: ['MOV R1, #1', 'ADD R1, #1', 'ADD R1, #1', 'ADD R1, #1', 'STORE R1, [23]', 'HLT'], timerAfter: 2 },
  },
  {
    id: 'switch',
    // Process A counts in R1; the timer interrupts it and the kernel switches to process B.
    program: { code: ['MOV R1, #10', 'ADD R1, #1', 'ADD R1, #1', 'ADD R1, #1', 'HLT', 'NOP', 'NOP', 'NOP', 'NOP', 'NOP', 'MOV R1, #500', 'MOV R2, #7', 'ADD R1, R2', 'STORE R1, [25]', 'HLT'], timerAfter: 3, switchTo: 10 },
  },
  {
    id: 'syscall',
    // write(): the system-call number goes in R0, the value in R1; the kernel stores it at 27.
    program: { code: ['MOV R0, #1', 'MOV R1, #42', 'SYSCALL', 'MOV R2, #7', 'HLT'] },
  },
];
