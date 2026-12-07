/**
 * Advanced execution on one core, cycle by cycle (dataflow model).
 *
 * Every instruction has a destination, source registers and a latency. Each cycle the core issues
 * up to `width` instructions to execution units:
 *   in-order       — from the front of the program; it stops at the first instruction whose sources
 *                    are not ready (a superscalar in-order core when width > 1).
 *   out-of-order   — any ready instruction among the next `window` not yet issued (Tomasulo-style
 *                    scheduling with register renaming; false dependences are ignored).
 * Results are committed in program order through a reorder buffer, at most `width` per cycle, so
 * the program's visible order never changes. Speculation: after a predicted branch, younger
 * instructions issue before the branch is resolved; if the prediction was wrong they are squashed
 * and never commit. SMT: two hardware threads share the issue slots; each thread is in order.
 */

export interface AInstr {
  id: number;
  text: string;
  thread: number;
  dst?: string;
  srcs: string[];
  lat: number;
  /** A branch: its real outcome and the prediction. */
  branch?: { taken: boolean; predicted: boolean };
  /** Wrong-path instruction (fetched because of a wrong prediction). */
  wrongPath?: boolean;
  /** Micro-op of a CISC instruction (shared label). */
  uop?: string;
}

export interface AConfig {
  width: number;
  ooo: boolean;
  window: number;
}

export interface ACycle {
  t: number;
  issued: number[];
  completed: number[];
  committed: number[];
  squashed: number[];
  /** Why the front instruction could not issue (in-order). */
  stall: { id: number; waitsFor: string } | null;
}

export interface ARun {
  cycles: ACycle[];
  /** For each instruction: issue cycle, completion cycle, commit cycle (or squash cycle). */
  timing: Record<number, { issue?: number; done?: number; commit?: number; squash?: number }>;
  stats: { cycles: number; committed: number; ipc: number };
}

export function runAdvanced(prog: AInstr[], cfg: AConfig, max = 80): ARun {
  const timing: ARun['timing'] = Object.fromEntries(prog.map((i) => [i.id, {}]));
  const ready = new Map<string, number>(); // register → cycle its value is available
  const cycles: ACycle[] = [];
  const order = prog.map((i) => i.id);
  const byId = new Map(prog.map((i) => [i.id, i]));
  /** A source is ready when the latest older instruction of the same thread that writes it has finished. */
  const producer = (i: AInstr, r: string) => [...prog].reverse().find((p) => p.id < i.id && p.thread === i.thread && p.dst === r && timing[p.id].squash === undefined);
  const readyAt = (i: AInstr, r: string) => {
    const p = producer(i, r);
    if (!p) return 0;
    const tm = timing[p.id];
    return tm.issue === undefined ? Infinity : tm.issue + p.lat;
  };
  const isReady = (i: AInstr, t: number) => i.srcs.every((r) => readyAt(i, r) <= t);
  void ready;
  let commitPtr = 0;
  const threads = [...new Set(prog.map((i) => i.thread))];
  for (let t = 1; t <= max; t++) {
    const cyc: ACycle = { t, issued: [], completed: [], committed: [], squashed: [], stall: null };
    // Completion of instructions whose latency ends now; branch resolution may squash.
    for (const i of prog) {
      const tm = timing[i.id];
      if (tm.issue !== undefined && tm.done === undefined && tm.squash === undefined && tm.issue + i.lat - 1 === t - 1) {
        tm.done = t - 1;
      }
    }
    for (const i of prog) {
      const tm = timing[i.id];
      if (tm.done === t - 1 && tm.squash === undefined) {
        cyc.completed.push(i.id);
        if (i.branch && i.branch.taken !== i.branch.predicted) {
          for (const w of prog) if (w.wrongPath && w.id > i.id && timing[w.id].squash === undefined && timing[w.id].commit === undefined) {
            timing[w.id].squash = t;
            cyc.squashed.push(w.id);
          }
        }
      }
    }
    // Commit in program order (reorder buffer).
    while (commitPtr < order.length && cyc.committed.length < cfg.width) {
      const i = byId.get(order[commitPtr])!;
      const tm = timing[i.id];
      if (tm.squash !== undefined) {
        commitPtr++;
        continue;
      }
      if (tm.done === undefined || tm.done >= t) break;
      tm.commit = t;
      cyc.committed.push(i.id);
      commitPtr++;
    }
    // Issue.
    const pending = prog.filter((i) => timing[i.id].issue === undefined && timing[i.id].squash === undefined);
    // Wrong-path instructions can only issue after their branch has issued (they were fetched after it).
    // Everything has been fetched along the predicted path, so wrong-path instructions may issue too.
    const fetchable = (i: AInstr) => i.id >= 0;
    const slots: AInstr[] = [];
    for (const th of threads) {
      const mine = pending.filter((i) => i.thread === th && fetchable(i));
      if (cfg.ooo) {
        for (const i of mine.slice(0, cfg.window)) if (isReady(i, t)) slots.push(i);
      } else {
        for (const i of mine) {
          if (!isReady(i, t)) {
            if (!cyc.stall && threads.length === 1) cyc.stall = { id: i.id, waitsFor: i.srcs.find((r) => readyAt(i, r) > t)! };
            break;
          }
          slots.push(i);
        }
      }
    }
    // Fill the issue slots: oldest first, alternating threads for SMT.
    const chosen: AInstr[] = [];
    const queues = threads.map((th) => slots.filter((i) => i.thread === th));
    let turn = (t - 1) % Math.max(1, threads.length);
    while (chosen.length < cfg.width && queues.some((q) => q.length)) {
      const q = queues[turn % queues.length];
      if (q.length) chosen.push(q.shift()!);
      turn++;
    }
    for (const i of chosen) {
      timing[i.id].issue = t;
      if (i.dst) ready.set(i.dst, t + i.lat);
      cyc.issued.push(i.id);
    }
    cycles.push(cyc);
    const left = prog.some((i) => timing[i.id].commit === undefined && timing[i.id].squash === undefined);
    if (!left) break;
  }
  const committed = prog.filter((i) => timing[i.id].commit !== undefined).length;
  return { cycles, timing, stats: { cycles: cycles.length, committed, ipc: committed / cycles.length } };
}

const I = (id: number, text: string, dst: string | undefined, srcs: string[], lat = 1, extra: Partial<AInstr> = {}): AInstr => ({ id, text, thread: 0, dst, srcs, lat, ...extra });

export interface AScenario {
  id: string;
  prog: AInstr[];
  configs: Array<{ key: string; cfg: AConfig }>;
}

export const ADV_SCENARIOS: AScenario[] = [
  {
    id: 'superscalar',
    prog: [I(0, 'ADD R1, R2, R3', 'R1', ['R2', 'R3']), I(1, 'ADD R4, R5, R6', 'R4', ['R5', 'R6']), I(2, 'SUB R7, R1, R4', 'R7', ['R1', 'R4']), I(3, 'ADD R8, R2, R5', 'R8', ['R2', 'R5']), I(4, 'ADD R9, R7, R8', 'R9', ['R7', 'R8']), I(5, 'ADD R10, R3, R6', 'R10', ['R3', 'R6'])],
    configs: [
      { key: 'scalar', cfg: { width: 1, ooo: false, window: 1 } },
      { key: 'wide2', cfg: { width: 2, ooo: false, window: 1 } },
    ],
  },
  {
    id: 'ooo',
    // A load that misses in the cache takes 6 cycles; only the ADD right after it needs its value.
    prog: [I(0, 'LOAD R1, [a]   (cache miss)', 'R1', [], 6), I(1, 'ADD R2, R1, R1', 'R2', ['R1']), I(2, 'ADD R3, R4, R5', 'R3', ['R4', 'R5']), I(3, 'SUB R6, R4, R7', 'R6', ['R4', 'R7']), I(4, 'ADD R8, R5, R7', 'R8', ['R5', 'R7']), I(5, 'MUL R9, R3, R6', 'R9', ['R3', 'R6'], 3)],
    configs: [
      { key: 'inorder', cfg: { width: 2, ooo: false, window: 1 } },
      { key: 'outoforder', cfg: { width: 2, ooo: true, window: 6 } },
    ],
  },
  {
    id: 'speculation',
    // The branch needs R1 from a slow load; the predictor guesses "taken", but it is not taken.
    prog: [I(0, 'LOAD R1, [n]   (cache miss)', 'R1', [], 4), I(1, 'BEQ R1, R0, loop', undefined, ['R1'], 1, { branch: { taken: false, predicted: true } }), I(2, 'ADD R2, R2, R3   (loop body)', 'R2', ['R2', 'R3'], 1, { wrongPath: true }), I(3, 'ADD R4, R4, R3   (loop body)', 'R4', ['R4', 'R3'], 1, { wrongPath: true }), I(4, 'STORE R5, [x]', undefined, ['R5'])],
    configs: [{ key: 'speculative', cfg: { width: 2, ooo: true, window: 5 } }],
  },
  {
    id: 'smt',
    // Two hardware threads on one core. Thread 0 waits for a slow load; thread 1 fills the slots.
    prog: [I(0, 'T0: LOAD R1, [a]   (miss)', 'T0R1', [], 5), I(1, 'T0: ADD R2, R1, R1', 'T0R2', ['T0R1']), I(2, 'T0: ADD R3, R2, R2', 'T0R3', ['T0R2']), I(3, 'T1: ADD R1, R2, R3', 'T1R1', [], 1, { thread: 1 }), I(4, 'T1: ADD R4, R1, R2', 'T1R4', ['T1R1'], 1, { thread: 1 }), I(5, 'T1: SUB R5, R4, R1', 'T1R5', ['T1R4'], 1, { thread: 1 }), I(6, 'T1: ADD R6, R5, R5', 'T1R6', ['T1R5'], 1, { thread: 1 })],
    configs: [
      { key: 'smt', cfg: { width: 2, ooo: false, window: 1 } },
      { key: 'onethread', cfg: { width: 2, ooo: false, window: 1 } },
    ],
  },
  {
    id: 'simd',
    // Adding two arrays of 8 numbers: 8 scalar ADDs, or one 8-lane vector ADD (AVX-style).
    prog: [...Array.from({ length: 8 }, (_, k) => I(k, `ADD c[${k}], a[${k}], b[${k}]`, `c${k}`, [])), I(8, 'VADD c[0..7], a[0..7], b[0..7]   (one SIMD instruction)', 'cv', [], 1)],
    configs: [
      { key: 'scalarloop', cfg: { width: 1, ooo: false, window: 1 } },
      { key: 'vector', cfg: { width: 1, ooo: false, window: 1 } },
    ],
  },
  {
    id: 'cisc',
    // CISC: ADD [x], R1 is one instruction; the decoder splits it into 3 micro-ops (load, add, store).
    // RISC: the same work is written as 3 simple instructions.
    prog: [I(0, 'μop 1: load  t ← [x]', 't', [], 2, { uop: 'ADD [x], R1' }), I(1, 'μop 2: add   t ← t + R1', 't2', ['t'], 1, { uop: 'ADD [x], R1' }), I(2, 'μop 3: store [x] ← t', undefined, ['t2'], 1, { uop: 'ADD [x], R1' })],
    configs: [{ key: 'uops', cfg: { width: 1, ooo: false, window: 1 } }],
  },
];

/** The instructions a configuration really runs (SIMD: scalar loop or the single vector op; SMT: one thread). */
export function programFor(sc: AScenario, key: string): AInstr[] {
  if (sc.id === 'simd') return key === 'vector' ? sc.prog.filter((i) => i.id === 8) : sc.prog.filter((i) => i.id < 8);
  if (sc.id === 'smt' && key === 'onethread') {
    // Without SMT the two threads run one after the other on the core.
    return sc.prog.map((i) => ({ ...i, thread: 0 }));
  }
  return sc.prog;
}
