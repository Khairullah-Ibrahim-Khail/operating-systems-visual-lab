/**
 * Classic 5-stage in-order pipeline (Patterson & Hennessy): IF → ID → EX → MEM → WB.
 *
 * Timing rules
 *   - The register file is written in the first half of a cycle and read in the second, so an
 *     instruction in ID can read a value being written back in WB without waiting.
 *   - Data hazards (read-after-write): without forwarding, an instruction in ID waits while an
 *     earlier instruction that writes one of its source registers is in EX or MEM. With
 *     forwarding, results go from the EX/MEM and MEM/WB latches straight to the ALU inputs; only a
 *     LOAD followed at once by a use of its result still costs one stall (load-use hazard).
 *   - Control hazards: a branch is resolved in EX. Fetch follows the prediction (always "not
 *     taken", or a 2-bit saturating counter per branch); a wrong prediction flushes the two
 *     younger instructions in IF and ID.
 *   - Structural hazard (optional): with one memory port shared by instructions and data, IF
 *     cannot fetch in a cycle in which a LOAD or STORE is in MEM.
 * The run is exact: branch outcomes and register values come from executing the program in
 * order; wrong-path instructions are fetched, shown, and flushed.
 */

export type POp = 'ADD' | 'SUB' | 'ADDI' | 'LOAD' | 'STORE' | 'BNE' | 'BEQ' | 'NOP';
export type PReg = `R${number}`;

export interface PInstr {
  op: POp;
  rd?: PReg;
  rs?: PReg;
  rt?: PReg;
  imm?: number;
  addr?: number;
  target?: number;
  text: string;
}

export type StageName = 'IF' | 'ID' | 'EX' | 'MEM' | 'WB';
export const STAGES: StageName[] = ['IF', 'ID', 'EX', 'MEM', 'WB'];

export interface Slot {
  /** Dynamic sequence number of the fetched instruction. */
  seq: number;
  pc: number;
  text: string;
  wrong: boolean;
}

export interface Forward {
  from: 'EX/MEM' | 'MEM/WB';
  operand: 'A' | 'B';
  reg: PReg;
  by: number;
  to: number;
}

export interface PipeCycle {
  t: number;
  stages: Record<StageName, Slot | null>;
  stall: { reason: 'raw' | 'loaduse' | 'struct'; seq: number; reg?: PReg } | null;
  forwards: Forward[];
  flush: { branch: number; flushed: number[]; slots: Slot[]; target: number } | null;
  predict: { seq: number; pc: number; taken: boolean } | null;
  resolve: { seq: number; taken: boolean; correct: boolean } | null;
  retired: number | null;
  regs: Record<string, number>;
  counters: Record<number, number>;
  stats: { cycles: number; retired: number; stalls: number; flushes: number };
}

export interface PipeOptions {
  forwarding: boolean;
  predictor: 'not-taken' | '2bit';
  unifiedMemory: boolean;
}

export interface PipeProgram {
  code: string[];
  regs?: Record<string, number>;
  mem?: Record<number, number>;
}

/** "ADD R1, R2, R3", "ADDI R1, R1, #-1", "LOAD R1, [4]", "STORE R1, [4]", "BNE R1, R0, 2". */
export function pasm(line: string): PInstr {
  const [o, rest = ''] = line.trim().split(/\s+(.*)/);
  const op = o.toUpperCase() as POp;
  const a = rest.split(',').map((x) => x.trim()).filter(Boolean);
  const reg = (x: string) => x as PReg;
  const text = line.trim();
  switch (op) {
    case 'ADD':
    case 'SUB':
      return { op, rd: reg(a[0]), rs: reg(a[1]), rt: reg(a[2]), text };
    case 'ADDI':
      return { op, rd: reg(a[0]), rs: reg(a[1]), imm: Number(a[2].replace('#', '')), text };
    case 'LOAD':
      return { op, rd: reg(a[0]), addr: Number(a[1].slice(1, -1)), text };
    case 'STORE':
      return { op, rs: reg(a[0]), addr: Number(a[1].slice(1, -1)), text };
    case 'BNE':
    case 'BEQ':
      return { op, rs: reg(a[0]), rt: reg(a[1]), target: Number(a[2]), text };
    default:
      return { op: 'NOP', text: 'NOP' };
  }
}

const sources = (i: PInstr): PReg[] => [i.rs, i.rt].filter(Boolean) as PReg[];
const writes = (i: PInstr): PReg | undefined => (i.op === 'STORE' || i.op === 'BNE' || i.op === 'BEQ' || i.op === 'NOP' ? undefined : i.rd);
const isBranch = (i: PInstr) => i.op === 'BNE' || i.op === 'BEQ';
const isMem = (i: PInstr) => i.op === 'LOAD' || i.op === 'STORE';

/** In-order functional run: the exact sequence of correct-path instructions and their results. */
function functional(prog: PInstr[], regs0: Record<string, number>, mem0: Record<number, number>, max = 200) {
  const regs = { ...regs0 };
  const mem = { ...mem0 };
  const out: Array<{ pc: number; taken?: boolean; result?: { reg: PReg; value: number } }> = [];
  let pc = 0;
  const r = (x?: PReg) => (x ? (regs[x] ?? 0) : 0);
  while (pc < prog.length && out.length < max) {
    const i = prog[pc];
    const e: (typeof out)[number] = { pc };
    if (i.op === 'ADD') e.result = { reg: i.rd!, value: r(i.rs) + r(i.rt) };
    else if (i.op === 'SUB') e.result = { reg: i.rd!, value: r(i.rs) - r(i.rt) };
    else if (i.op === 'ADDI') e.result = { reg: i.rd!, value: r(i.rs) + (i.imm ?? 0) };
    else if (i.op === 'LOAD') e.result = { reg: i.rd!, value: mem[i.addr!] ?? 0 };
    else if (i.op === 'STORE') mem[i.addr!] = r(i.rs);
    if (e.result) regs[e.result.reg] = e.result.value;
    if (isBranch(i)) e.taken = i.op === 'BNE' ? r(i.rs) !== r(i.rt) : r(i.rs) === r(i.rt);
    out.push(e);
    pc = e.taken ? i.target! : pc + 1;
  }
  return { trace: out, regs, mem };
}

export function runPipeline(program: PipeProgram, opt: PipeOptions, maxCycles = 120): PipeCycle[] {
  const prog = program.code.map(pasm);
  const regs0 = { R0: 0, ...(program.regs ?? {}) };
  const { trace } = functional(prog, regs0, program.mem ?? {});
  const regs: Record<string, number> = { ...regs0 };
  const counters: Record<number, number> = {};
  type Live = Slot & { ins: PInstr; predictedTaken?: boolean; result?: { reg: PReg; value: number } };
  const st: Record<StageName, Live | null> = { IF: null, ID: null, EX: null, MEM: null, WB: null };
  let pc = 0;
  let seq = 0;
  let traceAt = 0; // next correct-path dynamic instruction to reach EX
  let fetchDone = false;
  const stats = { cycles: 0, retired: 0, stalls: 0, flushes: 0 };
  const out: PipeCycle[] = [];

  for (let t = 1; t <= maxCycles; t++) {
    const cyc: PipeCycle = { t, stages: { IF: null, ID: null, EX: null, MEM: null, WB: null }, stall: null, forwards: [], flush: null, predict: null, resolve: null, retired: null, regs: {}, counters: {}, stats };

    // ---- Hazard check on the instruction now in ID (against EX and MEM) ----
    let stall: PipeCycle['stall'] = null;
    if (st.ID && !st.ID.wrong) {
      const src = sources(st.ID.ins);
      for (const s of src) {
        const inEx = st.EX && writes(st.EX.ins) === s && s !== 'R0' ? st.EX : null;
        const inMem = st.MEM && writes(st.MEM.ins) === s && s !== 'R0' ? st.MEM : null;
        if (opt.forwarding) {
          if (inEx && inEx.ins.op === 'LOAD') stall = { reason: 'loaduse', seq: st.ID.seq, reg: s };
        } else if (inEx || inMem) stall = { reason: 'raw', seq: st.ID.seq, reg: s };
        if (stall) break;
      }
    }

    // ---- Advance one cycle ----
    const retiring = st.MEM;
    if (st.WB) {
      // (already written last cycle)
    }
    st.WB = retiring;
    if (st.WB && !st.WB.wrong) {
      if (st.WB.result) regs[st.WB.result.reg] = st.WB.result.value;
      stats.retired++;
      cyc.retired = st.WB.seq;
    }
    st.MEM = st.EX;
    if (stall) {
      st.EX = null; // bubble
      stats.stalls++;
    } else {
      st.EX = st.ID;
      st.ID = st.IF;
      st.IF = null;
      // Fetch, unless the single memory port is busy with a load/store in MEM.
      const portBusy = opt.unifiedMemory && st.MEM && !st.MEM.wrong && isMem(st.MEM.ins);
      if (portBusy && !fetchDone) {
        stall = { reason: 'struct', seq: seq, reg: undefined };
        stats.stalls++;
      } else if (!fetchDone && pc < prog.length) {
        const ins = prog[pc];
        const slot: Live = { seq: seq++, pc, text: ins.text, wrong: false, ins };
        if (isBranch(ins)) {
          const taken = opt.predictor === '2bit' ? (counters[pc] ?? 1) >= 2 : false;
          slot.predictedTaken = taken;
          cyc.predict = { seq: slot.seq, pc, taken };
          pc = taken ? ins.target! : pc + 1;
        } else pc++;
        st.IF = slot;
      } else if (pc >= prog.length) fetchDone = true;
    }

    // ---- The instruction that entered EX: forwarding, its result, and branch resolution ----
    const ex = st.EX;
    if (ex && !ex.wrong) {
      const e = trace[traceAt++];
      if (e?.result) ex.result = e.result;
      if (opt.forwarding) {
        sources(ex.ins).forEach((s, k) => {
          if (s === 'R0') return;
          const fromMem = st.MEM && !st.MEM.wrong && writes(st.MEM.ins) === s ? st.MEM : null;
          const fromWb = !fromMem && st.WB && !st.WB.wrong && writes(st.WB.ins) === s ? st.WB : null;
          if (fromMem) cyc.forwards.push({ from: 'EX/MEM', operand: k ? 'B' : 'A', reg: s, by: fromMem.seq, to: ex.seq });
          else if (fromWb && st.WB!.ins.op !== 'NOP') cyc.forwards.push({ from: 'MEM/WB', operand: k ? 'B' : 'A', reg: s, by: fromWb.seq, to: ex.seq });
        });
      }
      if (isBranch(ex.ins)) {
        const taken = !!e?.taken;
        const correct = taken === !!ex.predictedTaken;
        cyc.resolve = { seq: ex.seq, taken, correct };
        if (opt.predictor === '2bit') counters[ex.pc] = Math.max(0, Math.min(3, (counters[ex.pc] ?? 1) + (taken ? 1 : -1)));
        if (!correct) {
          const gone = [st.ID, st.IF].filter(Boolean) as Live[];
          const flushed = gone.map((x) => x.seq);
          [st.ID, st.IF].forEach((x) => x && (x.wrong = true));
          st.ID = null;
          st.IF = null;
          pc = taken ? ex.ins.target! : ex.pc + 1;
          fetchDone = false;
          stats.flushes++;
          cyc.flush = { branch: ex.seq, flushed, slots: gone.map((x) => ({ seq: x.seq, pc: x.pc, text: x.text, wrong: true })), target: pc };
        }
      }
    }

    // The cycle after the last instruction left WB is not part of the run.
    if (fetchDone && STAGES.every((x) => !st[x]) && !cyc.retired) break;
    cyc.stall = stall;
    for (const s of STAGES) cyc.stages[s] = st[s] ? { seq: st[s]!.seq, pc: st[s]!.pc, text: st[s]!.text, wrong: st[s]!.wrong } : null;
    cyc.regs = { ...regs };
    cyc.counters = { ...counters };
    stats.cycles = t;
    cyc.stats = { ...stats };
    out.push(cyc);
    if (fetchDone && STAGES.every((s) => !st[s])) break;
  }
  return out;
}

/** For the pipeline chart: the stage of every fetched instruction in every cycle. */
export function chart(cycles: PipeCycle[]) {
  const rows = new Map<number, { seq: number; text: string; pc: number; cells: Record<number, StageName | 'stall' | 'flush'> }>();
  cycles.forEach((c) => {
    for (const s of STAGES) {
      const x = c.stages[s];
      if (!x) continue;
      if (!rows.has(x.seq)) rows.set(x.seq, { seq: x.seq, text: x.text, pc: x.pc, cells: {} });
      rows.get(x.seq)!.cells[c.t] = s;
    }
    if (c.stall && c.stall.reason !== 'struct') {
      const r = rows.get(c.stall.seq);
      if (r) r.cells[c.t] = 'stall';
      const behind = [...rows.values()].find((x) => x.seq === c.stall!.seq + 1 && c.stages.IF?.seq === x.seq);
      if (behind) behind.cells[c.t] = 'stall';
    }
    c.flush?.slots.forEach((x) => {
      if (!rows.has(x.seq)) rows.set(x.seq, { seq: x.seq, text: x.text, pc: x.pc, cells: {} });
      rows.get(x.seq)!.cells[c.t] = 'flush';
    });
  });
  return [...rows.values()].sort((a, b) => a.seq - b.seq);
}

export interface PipeScenario {
  id: string;
  program: PipeProgram;
  options: PipeOptions;
}

export const PIPE_PROGRAMS: PipeScenario[] = [
  {
    id: 'raw',
    // Every instruction needs R1, which the first one produces.
    program: { code: ['ADD R1, R2, R3', 'SUB R4, R1, R5', 'ADD R6, R1, R7', 'ADD R8, R1, R1', 'STORE R8, [0]'], regs: { R2: 5, R3: 3, R5: 1, R7: 2 } },
    options: { forwarding: false, predictor: 'not-taken', unifiedMemory: false },
  },
  {
    id: 'loaduse',
    program: { code: ['LOAD R1, [0]', 'ADD R2, R1, R3', 'SUB R4, R2, R1', 'STORE R4, [1]'], regs: { R3: 10 }, mem: { 0: 7 } },
    options: { forwarding: true, predictor: 'not-taken', unifiedMemory: false },
  },
  {
    id: 'branch',
    // Count R1 down from 5 to 0; BNE jumps back while R1 ≠ 0.
    program: { code: ['ADDI R1, R0, #5', 'ADDI R2, R2, #5', 'ADDI R1, R1, #-1', 'BNE R1, R0, 1', 'STORE R2, [0]', 'ADD R3, R2, R2'] },
    options: { forwarding: true, predictor: 'not-taken', unifiedMemory: false },
  },
  {
    id: 'struct',
    program: { code: ['LOAD R1, [0]', 'LOAD R2, [1]', 'ADD R3, R4, R5', 'ADD R6, R4, R5', 'STORE R3, [2]', 'ADD R7, R4, R4'], regs: { R4: 2, R5: 3 }, mem: { 0: 1, 1: 2 } },
    options: { forwarding: true, predictor: 'not-taken', unifiedMemory: true },
  },
];
