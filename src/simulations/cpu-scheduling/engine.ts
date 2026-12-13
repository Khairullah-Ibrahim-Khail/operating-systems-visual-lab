import { msg, type Msg, type SimEvent, type SimulationRun, type SimulationStep } from '../core/types';
import { RbTree } from './rbtree';
import { createRng } from '../../shared/utilities/random';
import { PREEMPTIVE, burstsOf, osOf, weightOfNice, type CpuResult, type CpuState, type GanttSegment, type ProcessMetrics, type ProcessSpec, type SceneState, type SchedulerConfig, type TraceStep } from './types';

/**
 * Discrete-time CPU scheduling engine.
 *
 * Time advances in whole units. At the start of every unit t the engine, in
 * this fixed order:
 *   1. admits processes arriving at t into the ready queue (input order breaks ties);
 *   2. handles quantum expiry (RR / MLQ-RR / MLFQ): the expired process joins
 *      the queue tail *after* processes that arrived at t (the common textbook
 *      convention), or is demoted (MLFQ);
 *   3. evaluates preemption for preemptive policies (strictly better only);
 *   4. if the CPU is free, asks the policy for the next process, starting a
 *      context switch first when `contextSwitch > 0` and the process differs
 *      from the last one that ran (the very first dispatch is free);
 *   5. executes the unit: switch, run (remaining −1) or idle.
 *
 * Ties between equally good candidates are broken by earlier arrival, then by
 * position in the input table. Every unit produces one recorded step.
 */

interface Proc extends ProcessSpec {
  index: number;
  cpu: number[];
  io: number[];
}

interface Engine {
  t: number;
  /** Core number (multi-core runs); 0 for a single CPU. */
  cpu: number;
  procs: Proc[];
  byId: Map<string, Proc>;
  pending: Proc[];
  queues: string[][];
  running: string | null;
  slice: number;
  switching: { to: string; left: number } | null;
  lastRan: string | null;
  /** Remaining time of the current CPU burst. */
  remaining: Record<string, number>;
  /** Index of the current CPU burst. */
  burstIdx: Record<string, number>;
  /** Time spent in the ready queue since the process last became ready (HRRN). */
  waitedNow: Record<string, number>;
  deviceQueue: string[];
  ioLeft: Record<string, number>;
  /** Processes whose I/O finished; they become ready at the start of the next time unit. */
  wakeNext: string[];
  ioGantt: GanttSegment[];
  // Linux fair class (CFS / EEVDF)
  vr: Record<string, number>;
  vd: Record<string, number>;
  lag: Record<string, number>;
  minVr: number;
  lastV: number;
  rb: RbTree;
  // Windows dynamic priority (base + boost)
  dyn: Record<string, number>;
  /** SCHED_DEADLINE: absolute deadline of each task's current job. */
  dl: Record<string, number>;
  /** Lottery scheduling: seeded random numbers, so every run is reproducible. */
  rng: ReturnType<typeof createRng>;
  firstRun: Record<string, number>;
  completion: Record<string, number>;
  level: Record<string, number>;
  waited: Record<string, number>;
  gantt: GanttSegment[];
  preemptions: number;
  switchCount: number;
  migrations: number;
}

const MAX_TIME = 20000;

function cmpTie(a: Proc, b: Proc) {
  return a.arrival - b.arrival || a.index - b.index;
}

/** Lower key = better. */
function priorityKey(e: Engine, p: Proc, cfg: SchedulerConfig) {
  const base = cfg.priorityOrder === 'low-is-high' ? p.priority : -p.priority;
  const boost = cfg.agingInterval > 0 ? Math.floor(e.waited[p.id] / cfg.agingInterval) : 0;
  return base - boost;
}

/** The value shown to students for a priority (in the user's convention). */
function displayPriority(e: Engine, p: Proc, cfg: SchedulerConfig) {
  if (isRtLike(cfg)) return rtValue(e, cfg, p);
  const key = priorityKey(e, p, cfg);
  return cfg.priorityOrder === 'low-is-high' ? key : -key;
}

const curBurst = (e: Engine, p: Proc) => p.cpu[e.burstIdx[p.id]];
const responseRatio = (e: Engine, p: Proc) => (e.waitedNow[p.id] + curBurst(e, p)) / curBurst(e, p);

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---- Linux and Windows policies ----
const isFair = (cfg: SchedulerConfig) => cfg.algorithm === 'cfs' || cfg.algorithm === 'eevdf';
const isRtLike = (cfg: SchedulerConfig) => cfg.algorithm === 'linux-fifo' || cfg.algorithm === 'linux-rr' || cfg.algorithm === 'win-priority';
const weight = (p: Proc) => weightOfNice(p.priority);
const runnableIds = (e: Engine) => [...e.queues[0], ...(e.running ? [e.running] : [])];

/** EEVDF: weighted average virtual runtime V of all runnable tasks (including the running one). */
function avgV(e: Engine): number {
  const ids = runnableIds(e);
  if (!ids.length) return e.lastV;
  let sw = 0;
  let sv = 0;
  for (const id of ids) {
    const w = weight(e.byId.get(id)!);
    sw += w;
    sv += w * e.vr[id];
  }
  e.lastV = sv / sw;
  return e.lastV;
}

const fairKey = (e: Engine, cfg: SchedulerConfig, pid: string) => (cfg.algorithm === 'cfs' ? e.vr[pid] : e.vd[pid]);
const syncFairQueue = (e: Engine) => {
  e.queues[0] = e.rb.inOrder();
};
/** Real-time priority (Linux, higher = better) or Windows dynamic priority. */
const rtValue = (e: Engine, cfg: SchedulerConfig, p: Proc) => (cfg.algorithm === 'win-priority' ? e.dyn[p.id] : p.priority);

/** Highest real-time / dynamic priority; equal priorities are served in queue (FIFO) order. */
function bestRt(e: Engine, cfg: SchedulerConfig, ids: string[]): string | undefined {
  let best: string | undefined;
  for (const id of ids) if (best === undefined || rtValue(e, cfg, e.byId.get(id)!) > rtValue(e, cfg, e.byId.get(best)!)) best = id;
  return best;
}

/** EEVDF pick: among eligible tasks (vruntime ≤ V) the earliest virtual deadline. */
function bestEevdf(e: Engine, ids: string[], V: number): string | undefined {
  const eligible = ids.filter((id) => e.vr[id] <= V + 1e-9);
  const pool = eligible.length ? eligible : ids;
  let best: string | undefined;
  for (const id of pool) if (best === undefined || e.vd[id] < e.vd[best] - 1e-9) best = id;
  return best;
}

function queueIndexFor(p: Proc, e: Engine, cfg: SchedulerConfig) {
  if (cfg.algorithm === 'mlq') return p.queue;
  if (cfg.algorithm === 'mlfq') return e.level[p.id];
  return 0;
}

function quantumFor(pid: string, e: Engine, cfg: SchedulerConfig): number | null {
  switch (cfg.algorithm) {
    case 'rr':
    case 'linux-rr':
    case 'win-priority':
    case 'lottery':
      return cfg.quantum;
    case 'mlq': {
      const q = cfg.mlqQueues[e.byId.get(pid)!.queue];
      return q.policy === 'rr' ? q.quantum : null;
    }
    case 'mlfq': {
      const lv = e.level[pid];
      return lv < cfg.mlfqQuanta.length ? cfg.mlfqQuanta[lv] : null;
    }
    default:
      return null;
  }
}

/** Key-based selection among all queued processes (SJF, SRTF, priority, HRRN). */
function bestBy(e: Engine, ids: string[], better: (a: Proc, b: Proc) => number): Proc | undefined {
  return ids
    .map((id) => e.byId.get(id)!)
    .sort((a, b) => better(a, b) || cmpTie(a, b))[0];
}

interface Selection {
  pid: string;
  why: Msg;
}

function candidatesText(e: Engine, ids: string[], value: (p: Proc) => number | string) {
  return ids.map((id) => `${id}=${value(e.byId.get(id)!)}`).join(', ');
}

function select(e: Engine, cfg: SchedulerConfig): Selection | null {
  const q0 = e.queues[0];
  switch (cfg.algorithm) {
    case 'fcfs':
    case 'rr': {
      const pid = q0.shift();
      if (!pid) return null;
      return { pid, why: msg(cfg.algorithm === 'fcfs' ? 'sim.cpu.why.fcfs' : 'sim.cpu.why.rr', { pid }) };
    }
    case 'sjf':
    case 'srtf': {
      if (!q0.length) return null;
      const key = (p: Proc) => (cfg.algorithm === 'sjf' ? curBurst(e, p) : e.remaining[p.id]);
      const cands = candidatesText(e, q0, key);
      const best = bestBy(e, q0, (a, b) => key(a) - key(b))!;
      q0.splice(q0.indexOf(best.id), 1);
      return { pid: best.id, why: msg(`sim.cpu.why.${cfg.algorithm}`, { pid: best.id, value: key(best), candidates: cands }) };
    }
    case 'priority-np':
    case 'priority-p': {
      if (!q0.length) return null;
      const cands = candidatesText(e, q0, (p) => displayPriority(e, p, cfg));
      const best = bestBy(e, q0, (a, b) => priorityKey(e, a, cfg) - priorityKey(e, b, cfg))!;
      q0.splice(q0.indexOf(best.id), 1);
      return {
        pid: best.id,
        why: msg(cfg.priorityOrder === 'low-is-high' ? 'sim.cpu.why.priorityLow' : 'sim.cpu.why.priorityHigh', {
          pid: best.id,
          value: displayPriority(e, best, cfg),
          candidates: cands,
        }),
      };
    }
    case 'hrrn': {
      if (!q0.length) return null;
      const cands = candidatesText(e, q0, (p) => round2(responseRatio(e, p)));
      const best = bestBy(e, q0, (a, b) => responseRatio(e, b) - responseRatio(e, a))!;
      q0.splice(q0.indexOf(best.id), 1);
      return { pid: best.id, why: msg('sim.cpu.why.hrrn', { pid: best.id, value: round2(responseRatio(e, best)), candidates: cands }) };
    }
    case 'mlq':
    case 'mlfq': {
      const lv = e.queues.findIndex((q) => q.length > 0);
      if (lv < 0) return null;
      const pid = e.queues[lv].shift()!;
      return { pid, why: msg(`sim.cpu.why.${cfg.algorithm}`, { pid, level: lv }) };
    }
    case 'cfs': {
      if (!q0.length) return null;
      const cands = candidatesText(e, q0, (p) => round1(e.vr[p.id]));
      const pid = e.rb.leftmost()!;
      e.rb.delete(pid);
      syncFairQueue(e);
      return { pid, why: msg('sim.cpu.why.cfs', { pid, value: round1(e.vr[pid]), candidates: cands }) };
    }
    case 'eevdf': {
      if (!q0.length) return null;
      const V = avgV(e);
      const cands = q0.map((id) => `${id}: vd ${round1(e.vd[id])}${e.vr[id] <= V + 1e-9 ? '' : ' ✗'}`).join(', ');
      const pid = bestEevdf(e, q0, V)!;
      e.rb.delete(pid);
      syncFairQueue(e);
      return { pid, why: msg('sim.cpu.why.eevdf', { pid, value: round1(e.vd[pid]), avg: round1(V), candidates: cands }) };
    }
    case 'linux-trace':
      return null; // recorded traces are replayed (traceReplay.ts), never simulated
    case 'lottery': {
      if (!q0.length) return null;
      // Draw one ticket among all tickets held by ready processes; its holder runs.
      const total = q0.reduce((n, id) => n + e.byId.get(id)!.priority, 0);
      const ticket = 1 + Math.floor(e.rng.next() * total);
      let acc = 0;
      let pid = q0[0];
      for (const id of q0) {
        acc += e.byId.get(id)!.priority;
        if (ticket <= acc) {
          pid = id;
          break;
        }
      }
      const cands = candidatesText(e, q0, (p) => p.priority);
      q0.splice(q0.indexOf(pid), 1);
      return { pid, why: msg('sim.cpu.why.lottery', { pid, ticket, total, candidates: cands }) };
    }
    case 'linux-deadline': {
      if (!q0.length) return null;
      const cands = candidatesText(e, q0, (p) => e.dl[p.id]);
      const pid = bestDeadline(e, q0)!;
      q0.splice(q0.indexOf(pid), 1);
      return { pid, why: msg('sim.cpu.why.deadline', { pid, value: e.dl[pid], candidates: cands }) };
    }
    case 'linux-fifo':
    case 'linux-rr':
    case 'win-priority': {
      if (!q0.length) return null;
      const cands = candidatesText(e, q0, (p) => rtValue(e, cfg, p));
      const pid = bestRt(e, cfg, q0)!;
      q0.splice(q0.indexOf(pid), 1);
      return { pid, why: msg(cfg.algorithm === 'win-priority' ? 'sim.cpu.why.win' : 'sim.cpu.why.linuxRt', { pid, value: rtValue(e, cfg, e.byId.get(pid)!), candidates: cands }) };
    }
  }
}

function enqueue(e: Engine, pid: string, cfg: SchedulerConfig, atFront = false, reason: 'new' | 'wake' | 'requeue' = 'requeue') {
  if (isFair(cfg)) {
    const p = e.byId.get(pid)!;
    if (cfg.algorithm === 'cfs') {
      // New tasks start at min_vruntime; waking tasks get at most half a latency of sleeper credit.
      if (reason === 'new') e.vr[pid] = e.minVr;
      else if (reason === 'wake') e.vr[pid] = Math.max(e.vr[pid], e.minVr - cfg.cfsLatency / 2);
    } else {
      // EEVDF: place at the average V, keeping the lag a task had when it went to sleep.
      const V = avgV(e);
      if (reason === 'new') e.vr[pid] = V;
      else if (reason === 'wake') e.vr[pid] = V - (e.lag[pid] ?? 0);
      if (reason !== 'requeue' || e.vd[pid] === undefined) e.vd[pid] = e.vr[pid] + (cfg.eevdfSlice * 1024) / weight(p);
    }
    e.rb.insert(pid, fairKey(e, cfg, pid), p.index);
    syncFairQueue(e);
    return;
  }
  // SCHED_DEADLINE: every new CPU burst is a job; its absolute deadline = ready time + relative deadline.
  if (cfg.algorithm === 'linux-deadline' && reason !== 'requeue') e.dl[pid] = e.t + e.byId.get(pid)!.priority;
  const qi = queueIndexFor(e.byId.get(pid)!, e, cfg);
  if (atFront) e.queues[qi].unshift(pid);
  else e.queues[qi].push(pid);
}

/** SCHED_DEADLINE pick: earliest absolute deadline (ties: queue order). */
function bestDeadline(e: Engine, ids: string[]): string | undefined {
  let best: string | undefined;
  for (const id of ids) if (best === undefined || e.dl[id] < e.dl[best]) best = id;
  return best;
}

function appendGantt(e: Engine, kind: GanttSegment['kind'], pid?: string) {
  const last = e.gantt[e.gantt.length - 1];
  if (last && last.kind === kind && last.pid === pid && last.end === e.t) last.end = e.t + 1;
  else e.gantt.push({ start: e.t, end: e.t + 1, kind, pid });
}

/**
 * Ready queues as shown. Linux RT and Windows keep one FIFO list per priority level; they are
 * shown as one queue in dispatch order (highest priority first, FIFO within a level), so the
 * head is always the task that runs next.
 */
function queuesForDisplay(e: Engine, cfg: SchedulerConfig): string[][] {
  if (cfg.algorithm === 'linux-deadline') return e.queues.map((q) => [...q].sort((x, y) => e.dl[x] - e.dl[y]));
  if (!isRtLike(cfg)) return e.queues.map((q) => [...q]);
  const v = (id: string) => rtValue(e, cfg, e.byId.get(id)!);
  return e.queues.map((q) => [...q].sort((x, y) => v(y) - v(x)));
}

function snapshot(e: Engine, cfg: SchedulerConfig, tick: CpuState['tick'], slice = 0): CpuState {
  const finished: Record<string, ProcessMetrics> = {};
  for (const p of e.procs) if (e.completion[p.id] !== undefined) finished[p.id] = metricsFor(e, p);
  const effectivePriority: Record<string, number> = {};
  for (const p of e.procs) effectivePriority[p.id] = displayPriority(e, p, cfg);
  return {
    time: e.t,
    tick,
    readyQueues: queuesForDisplay(e, cfg),
    pending: e.pending.map((p) => p.id),
    completed: e.procs.filter((p) => e.completion[p.id] !== undefined).map((p) => p.id),
    remaining: { ...e.remaining },
    level: { ...e.level },
    effectivePriority,
    waited: { ...e.waited },
    finished,
    deviceQueue: [...e.deviceQueue],
    cpu: {
      mode: tick === null ? null : tick.kind === 'run' ? 'user' : tick.kind === 'switch' ? 'kernel' : 'idle',
      slice,
      quantum: tick?.kind === 'run' && tick.pid ? quantumFor(tick.pid, e, cfg) : null,
    },
  };
}

function metricsFor(e: Engine, p: Proc): ProcessMetrics {
  const completion = e.completion[p.id];
  const turnaround = completion - p.arrival;
  const cpu = p.cpu.reduce((a, b) => a + b, 0);
  const io = p.io.reduce((a, b) => a + b, 0);
  return {
    id: p.id,
    arrival: p.arrival,
    burst: cpu,
    io,
    priority: p.priority,
    firstRun: e.firstRun[p.id],
    completion,
    turnaround,
    waiting: turnaround - cpu - io,
    response: e.firstRun[p.id] - p.arrival,
  };
}

function cpuLeftOf(e: Engine): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of e.procs) out[p.id] = e.remaining[p.id] + p.cpu.slice(e.burstIdx[p.id] + 1).reduce((a, b) => a + b, 0);
  return out;
}

/** What a core is doing right now: loading a context, running a task, or idle. */
function coreNow(c: Engine): [string | null, SceneState['cpu']['mode']] {
  return c.switching ? [c.switching.to, 'kernel'] : c.running ? [c.running, 'user'] : [null, 'idle'];
}

/**
 * Snapshot of the whole system for one trace step. `ci` is the core the step is about; its CPU
 * slot shows `cpuPid`/`mode`. Single core: exactly the classic one-CPU picture.
 */
function scene(all: Engine[], cfg: SchedulerConfig, ci: number, cpuPid: string | null, mode: SceneState['cpu']['mode']): SceneState {
  const e = all[ci];
  const finished: Record<string, ProcessMetrics> = {};
  for (const p of e.procs) if (e.completion[p.id] !== undefined) finished[p.id] = metricsFor(e, p);
  const effectivePriority: Record<string, number> = {};
  for (const p of e.procs) effectivePriority[p.id] = displayPriority(e, p, cfg);
  let fair: SceneState['fair'];
  if (isFair(cfg)) {
    const V = avgV(e);
    // Eligibility is judged against the average V of the task's own runqueue.
    const vOf: Record<string, number> = {};
    for (const c of all) {
      const cv = c === e ? V : avgV(c);
      for (const id of runnableIds(c)) vOf[id] = cv;
    }
    fair = {
      vruntime: Object.fromEntries(e.procs.map((p) => [p.id, round1(e.vr[p.id])])),
      deadline: Object.fromEntries(e.procs.map((p) => [p.id, round1(e.vd[p.id] ?? 0)])),
      eligible: Object.fromEntries(e.procs.map((p) => [p.id, e.vr[p.id] <= (vOf[p.id] ?? V) + 1e-9])),
      weight: Object.fromEntries(e.procs.map((p) => [p.id, weight(p)])),
      avg: round1(V),
      tree: e.rb.snapshot(),
      keyedBy: cfg.algorithm === 'cfs' ? 'vruntime' : 'deadline',
    };
  }
  const slot = (c: Engine, pid: string | null, m: SceneState['cpu']['mode']) => ({ pid, mode: m, slice: c.slice, quantum: pid ? quantumFor(pid, c, cfg) : null });
  return {
    fair,
    time: e.t,
    pending: e.pending.map((p) => p.id),
    // Multi-core: one ready queue per core (lane i = CPU i's runqueue).
    readyQueues: all.length === 1 ? queuesForDisplay(e, cfg) : all.map((c) => queuesForDisplay(c, cfg).flat()),
    cpu: slot(e, cpuPid, mode),
    completed: e.procs.filter((p) => e.completion[p.id] !== undefined).map((p) => p.id),
    remaining: { ...e.remaining },
    waited: { ...e.waited },
    effectivePriority,
    level: { ...e.level },
    finished,
    deviceQueue: [...e.deviceQueue],
    ioRemaining: { ...e.ioLeft },
    cpuLeft: cpuLeftOf(e),
    ...(all.length > 1
      ? { cpuIndex: ci, cores: all.map((c, i) => (i === ci ? slot(c, cpuPid, mode) : slot(c, ...coreNow(c)))) }
      : {}),
  };
}

/** The value each ready process is compared on by the active policy. */
function candidateValues(e: Engine, cfg: SchedulerConfig): Array<{ pid: string; value: number }> {
  const lv = e.queues.findIndex((q) => q.length > 0);
  const ids = cfg.algorithm === 'mlq' || cfg.algorithm === 'mlfq' ? (lv >= 0 ? e.queues[lv] : []) : e.queues[0];
  return ids.map((pid, i) => {
    const p = e.byId.get(pid)!;
    switch (cfg.algorithm) {
      case 'sjf':
        return { pid, value: curBurst(e, p) };
      case 'srtf':
        return { pid, value: e.remaining[pid] };
      case 'priority-np':
      case 'priority-p':
        return { pid, value: displayPriority(e, p, cfg) };
      case 'hrrn':
        return { pid, value: round2(responseRatio(e, p)) };
      case 'cfs':
        return { pid, value: round1(e.vr[pid]) };
      case 'eevdf':
        return { pid, value: round1(e.vd[pid]) };
      case 'linux-fifo':
      case 'linux-rr':
      case 'win-priority':
        return { pid, value: rtValue(e, cfg, p) };
      case 'linux-deadline':
        return { pid, value: e.dl[pid] };
      case 'lottery':
        return { pid, value: p.priority };
      default:
        return { pid, value: i + 1 }; // queue position
    }
  });
}

/** Runs the simulation. Input must already be validated (see validate.ts). */
export function simulateCpu(processes: ProcessSpec[], cfg: SchedulerConfig): SimulationRun<CpuState, CpuResult> & { trace: TraceStep[] } {
  const procs: Proc[] = processes.map((p, index) => ({ ...p, index, ...burstsOf(p) }));
  const levels = cfg.algorithm === 'mlq' ? cfg.mlqQueues.length : cfg.algorithm === 'mlfq' ? cfg.mlfqQuanta.length + 1 : 1;
  const e: Engine = {
    t: 0,
    cpu: 0,
    procs,
    byId: new Map(procs.map((p) => [p.id, p])),
    pending: [...procs].sort(cmpTie),
    queues: Array.from({ length: levels }, () => []),
    running: null,
    slice: 0,
    switching: null,
    lastRan: null,
    remaining: Object.fromEntries(procs.map((p) => [p.id, p.cpu[0]])),
    burstIdx: Object.fromEntries(procs.map((p) => [p.id, 0])),
    waitedNow: Object.fromEntries(procs.map((p) => [p.id, 0])),
    deviceQueue: [],
    ioLeft: {},
    wakeNext: [],
    ioGantt: [],
    vr: Object.fromEntries(procs.map((p) => [p.id, 0])),
    vd: {},
    lag: {},
    minVr: 0,
    lastV: 0,
    rb: new RbTree(),
    dyn: Object.fromEntries(procs.map((p) => [p.id, p.priority])),
    dl: {},
    rng: createRng(20251),
    firstRun: {},
    completion: {},
    level: Object.fromEntries(procs.map((p) => [p.id, cfg.algorithm === 'mlq' ? p.queue : 0])),
    waited: Object.fromEntries(procs.map((p) => [p.id, 0])),
    gantt: [],
    preemptions: 0,
    switchCount: 0,
    migrations: 0,
  };
  // Multi-core: every core is a view that shares the per-process records (task data lives in
  // memory every CPU can see) but owns its runqueue, current task, slice and context switch.
  const N = Math.max(1, Math.min(4, Math.floor(cfg.cpus ?? 1)));
  const multi = N > 1;
  const cores: Engine[] = [e];
  for (let ci = 1; ci < N; ci++)
    cores.push({ ...e, cpu: ci, queues: Array.from({ length: levels }, () => []), running: null, slice: 0, switching: null, lastRan: null, minVr: 0, lastV: 0, rb: new RbTree(), gantt: [], preemptions: 0, switchCount: 0, migrations: 0 });
  /** Core each task last ran on (cache affinity for wake-ups). */
  const lastCpu: Record<string, number> = {};

  const steps: SimulationStep<CpuState>[] = [];
  const trace: TraceStep[] = [];
  const pushOn = (c: Engine, kind: TraceStep['kind'], data: TraceStep['data'], cpu: [string | null, SceneState['cpu']['mode']] = coreNow(c), extra: Partial<TraceStep> = {}) =>
    trace.push({ kind, time: c.t, data: multi ? { ...data, cpu: c.cpu } : data, state: scene(cores, cfg, c.cpu, cpu[0], cpu[1]), ...extra });
  /**
   * Linux defers the switch: the timer tick or the wake-up path only sets TIF_NEED_RESCHED on the
   * current task (which is still on the CPU, in kernel mode); schedule() runs when the interrupt
   * returns. In Linux mode that first moment is its own step.
   */
  const linuxMode = osOf(cfg.algorithm) === 'linux';
  const reschedOn = (c: Engine, pid: string, cause: 'tick' | 'wakeup', by?: string) => {
    if (linuxMode) pushOn(c, 'resched', { pid, cause, ...(by ? { by } : {}) }, [pid, 'kernel']);
  };
  /** Run/idle units extend the previous step when nothing happened in between (single core). */
  const pushSpan = (kind: 'run' | 'idle', pid: string | null, start: number) => {
    const last = trace[trace.length - 1];
    const st = scene(cores, cfg, 0, pid, kind === 'run' ? 'user' : 'idle');
    if (last && last.kind === kind && last.end === start && (last.data.pid ?? null) === pid) {
      last.end = start + 1;
      last.state = st;
    } else {
      trace.push({ kind, time: start, end: start + 1, data: pid ? { pid } : {}, state: st });
    }
  };
  /** SCHED_DEADLINE: the job's deadline and how late it finished (called when e.t is the finish time). */
  const deadlineInfo = (pid: string, finish: number): Record<string, number> => (cfg.algorithm === 'linux-deadline' ? { dl: e.dl[pid], late: Math.max(0, finish - e.dl[pid]) } : {});
  const preemptive = PREEMPTIVE.has(cfg.algorithm);
  const algoName = msg(`sim.cpu.algo.${cfg.algorithm}`);

  // ---- Multi-core placement and load balancing ----
  const load = (c: Engine) => c.queues.reduce((n, q) => n + q.length, 0) + (c.running || c.switching ? 1 : 0);
  const waiting = (c: Engine) => c.queues.reduce((n, q) => n + q.length, 0);
  /** Least-loaded core; ties go to the preferred core (affinity), then to the lowest number. */
  const pickCpu = (prefer?: number) => {
    let best = cores[prefer ?? 0];
    for (const c of cores) if (load(c) < load(best)) best = c;
    return best;
  };
  /** Task the balancer takes from a runqueue: the least urgent one (RT: the most urgent, as Linux pulls RT tasks). */
  const victim = (src: Engine) => {
    const shown = queuesForDisplay(src, cfg).flat();
    return isRtLike(cfg) ? shown[0] : shown[shown.length - 1];
  };
  const migrate = (src: Engine, dst: Engine, pid: string, reason: 'idle' | 'periodic') => {
    if (isFair(cfg)) {
      const oldVr = e.vr[pid];
      const offset = (e.vd[pid] ?? oldVr) - oldVr;
      const srcV = cfg.algorithm === 'eevdf' ? avgV(src) : 0;
      src.rb.delete(pid);
      syncFairQueue(src);
      // vruntime is relative to its runqueue: CFS re-bases on min_vruntime, EEVDF keeps the lag.
      if (cfg.algorithm === 'cfs') e.vr[pid] = oldVr - src.minVr + dst.minVr;
      else {
        e.vr[pid] = avgV(dst) - (srcV - oldVr);
        e.vd[pid] = e.vr[pid] + offset;
      }
    } else {
      for (const q of src.queues) {
        const i = q.indexOf(pid);
        if (i >= 0) q.splice(i, 1);
      }
    }
    enqueue(dst, pid, cfg, false, 'requeue');
    dst.migrations += 1;
    pushOn(dst, 'migrate', { pid, from: src.cpu, to: dst.cpu, reason });
  };
  /** newidle balance: a core with nothing to run pulls a waiting task from the busiest core. */
  const idleBalance = (c: Engine) => {
    const src = cores.filter((x) => x !== c && waiting(x) > 0).sort((a, b) => load(b) - load(a) || a.cpu - b.cpu)[0];
    if (src && load(src) >= 2) migrate(src, c, victim(src), 'idle');
  };
  const BALANCE_INTERVAL = 4;
  /**
   * Where a task goes when it becomes ready. Each OS has its own rule:
   *  - textbook / Linux fair class: least-loaded core; a waking task prefers its previous core (cache affinity)
   *  - Linux SCHED_FIFO/RR: an idle core, else the core running the lowest priority (find_lowest_rq)
   *  - Windows: the thread's ideal processor if idle, else any idle processor, else the ideal processor
   * In the last two cases the normal preemption check then preempts a lower-priority task on that core.
   */
  type PlaceWhy = 'least' | 'affinity' | 'idle' | 'ideal' | 'lowest';
  const placeRule = cfg.algorithm === 'win-priority' ? 'win' : cfg.algorithm === 'linux-fifo' || cfg.algorithm === 'linux-rr' || cfg.algorithm === 'linux-deadline' ? 'rt' : 'load';
  const isIdle = (c: Engine) => !c.running && !c.switching && waiting(c) === 0;
  const curPrio = (c: Engine) => {
    const id = c.switching?.to ?? c.running;
    if (!id) return -Infinity;
    // Lower = less urgent: RT priority, or for SCHED_DEADLINE the later deadline.
    return cfg.algorithm === 'linux-deadline' ? -e.dl[id] : rtValue(e, cfg, e.byId.get(id)!);
  };
  const place = (pid: string, wake: boolean): [Engine, PlaceWhy] => {
    if (!multi) return [e, 'least'];
    const prev = wake && lastCpu[pid] !== undefined ? cores[lastCpu[pid]] : undefined;
    if (placeRule === 'win') {
      // KiDeferredReadyThread: ideal processor if idle, then the last processor if idle, then any idle one, else the ideal processor.
      const ideal = cores[e.byId.get(pid)!.index % N];
      if (isIdle(ideal)) return [ideal, 'ideal'];
      if (prev && isIdle(prev)) return [prev, 'affinity'];
      const idle = cores.find(isIdle);
      return idle ? [idle, 'idle'] : [ideal, 'ideal'];
    }
    if (placeRule === 'rt') {
      if (prev && isIdle(prev)) return [prev, 'affinity'];
      const idle = cores.find(isIdle);
      if (idle) return [idle, 'idle'];
      return [[...cores].sort((a, b) => curPrio(a) - curPrio(b) || a.cpu - b.cpu)[0], 'lowest'];
    }
    const c = pickCpu(prev?.cpu);
    return [c, prev && c === prev ? 'affinity' : 'least'];
  };

  steps.push({
    index: 0,
    state: snapshot(e, cfg, null),
    events: [],
    explanation: {
      what: [msg('sim.cpu.what.initial', { n: procs.length })],
      why: [msg('sim.cpu.why.initial', { algorithm: `@${algoName.key}` })],
      who: msg('sim.cpu.who.os'),
      changed: [],
      next: e.pending.length ? [msg('sim.cpu.next.arrival', { pid: e.pending[0].id, time: e.pending[0].arrival })] : [],
    },
  });

  while (Object.keys(e.completion).length < procs.length) {
    if (e.t > MAX_TIME) throw new Error('CPU simulation exceeded time limit');
    const events: SimEvent[] = [];
    const ev = (kind: string, key: string, params?: Msg['params'], time = e.t) => events.push({ time, kind, message: msg(key, params) });
    const why: Msg[] = [];
    let who: Msg = msg('sim.cpu.who.cpu');

    // 1. Arrivals (each new task goes to the least-loaded core)
    const arrived: string[] = [];
    const placed: string[] = [];
    let arrivalCore = e;
    let firstWhy: PlaceWhy = 'least';
    /** Tasks that became runnable this tick (fork or I/O wake-up): they can trigger wakeup preemption. */
    const fresh = new Set<string>();
    while (e.pending.length && e.pending[0].arrival === e.t) {
      const p = e.pending.shift()!;
      const [c, why] = place(p.id, false);
      if (!arrived.length) {
        arrivalCore = c;
        firstWhy = why;
      }
      enqueue(c, p.id, cfg, false, 'new');
      arrived.push(p.id);
      placed.push(`${p.id} → CPU${c.cpu}`);
      fresh.add(p.id);
      ev('arrival', 'sim.cpu.event.arrival', { pid: p.id, level: queueIndexFor(p, e, cfg) });
    }
    if (arrived.length) pushOn(arrivalCore, 'arrival', { pids: arrived.join(', '), pid: arrived[0], count: arrived.length, ...(multi ? { placed: placed.join(', '), placeWhy: firstWhy } : {}) });

    // 1b. I/O completions: the device interrupts, the process becomes ready again
    for (const pid of e.wakeNext) {
      if (cfg.algorithm === 'win-priority') {
        // Windows boosts a thread whose I/O completed (variable range only, capped at 15).
        const base = e.byId.get(pid)!.priority;
        e.dyn[pid] = base < 16 ? Math.min(15, base + 2) : base;
      }
      const [c, why] = place(pid, true);
      enqueue(c, pid, cfg, false, 'wake');
      fresh.add(pid);
      e.waitedNow[pid] = 0;
      ev('wake', 'sim.cpu.event.wake', { pid });
      pushOn(c, 'wake', { pid, ...(multi ? { placeWhy: why } : {}) });
    }
    e.wakeNext.length = 0;

    // 1c. Periodic load balancing (multi-core): even out the runqueues.
    // Only the textbook model and the Linux fair class balance periodically (Windows and Linux RT do not).
    if (multi && placeRule === 'load' && e.t > 0 && e.t % BALANCE_INTERVAL === 0) {
      const byLoad = [...cores].sort((a, b) => load(b) - load(a) || a.cpu - b.cpu);
      const hi = byLoad[0];
      const lo = byLoad[byLoad.length - 1];
      if (load(hi) - load(lo) >= 2 && waiting(hi) > 0) migrate(hi, lo, victim(hi), 'periodic');
    }

    // 2–4. Each core runs its own scheduler on its own runqueue.
    const schedule = (e: Engine) => {
      const push = (kind: TraceStep['kind'], data: TraceStep['data'], cpu: [string | null, SceneState['cpu']['mode']] = coreNow(e), extra: Partial<TraceStep> = {}) => pushOn(e, kind, data, cpu, extra);
      const resched = (pid: string, cause: 'tick' | 'wakeup', by?: string) => reschedOn(e, pid, cause, by);
      // 2a. Linux fair class: tick-driven preemption
      if (isFair(cfg) && e.running && !e.switching) {
        const pid = e.running;
        const w = weight(e.byId.get(pid)!);
        if (cfg.algorithm === 'cfs') {
          const W = runnableIds(e).reduce((acc, id) => acc + weight(e.byId.get(id)!), 0);
          const ideal = Math.max(1, (cfg.cfsLatency * w) / W);
          const left = e.rb.leftmost();
          if (e.slice >= ideal && left && e.vr[left] < e.vr[pid]) {
            resched(pid, 'tick');
            enqueue(e, pid, cfg);
            e.running = null;
            e.preemptions += 1;
            ev('quantum', 'sim.cpu.event.quantumExpired', { pid, q: round1(ideal) });
            why.push(msg('sim.cpu.why.cfsTick', { pid, ran: e.slice, ideal: round1(ideal), left, lv: round1(e.vr[left]), v: round1(e.vr[pid]) }));
            who = msg('sim.cpu.who.timer');
            push('timer', { pid, q: round1(ideal), action: 'requeue' }, [null, 'kernel']);
          }
        } else if (e.slice >= cfg.eevdfSlice) {
          e.vd[pid] = e.vr[pid] + (cfg.eevdfSlice * 1024) / w;
          if (e.queues[0].length > 0) {
            resched(pid, 'tick');
            enqueue(e, pid, cfg);
            e.running = null;
            e.preemptions += 1;
            ev('quantum', 'sim.cpu.event.quantumExpired', { pid, q: cfg.eevdfSlice });
            why.push(msg('sim.cpu.why.eevdfTick', { pid, q: cfg.eevdfSlice, vd: round1(e.vd[pid]) }));
            who = msg('sim.cpu.who.timer');
            push('timer', { pid, q: cfg.eevdfSlice, action: 'requeue' }, [null, 'kernel']);
          } else {
            e.slice = 0;
            ev('quantum', 'sim.cpu.event.quantumRenewed', { pid, q: cfg.eevdfSlice });
            why.push(msg('sim.cpu.why.quantumRenewed', { pid }));
            push('timer', { pid, q: cfg.eevdfSlice, action: 'renew' }, [pid, 'kernel']);
          }
        }
      }

      // 2. Quantum expiry
      if (e.running && !e.switching) {
        const q = quantumFor(e.running, e, cfg);
        if (q !== null && e.slice >= q) {
          const pid = e.running;
          if (cfg.algorithm === 'win-priority') {
            // A boosted thread loses one priority level each time it uses up a quantum.
            const base = e.byId.get(pid)!.priority;
            e.dyn[pid] = Math.max(base, e.dyn[pid] - 1);
          }
          if (cfg.algorithm === 'mlfq') {
            const from = e.level[pid];
            const to = Math.min(from + 1, cfg.mlfqQuanta.length);
            e.level[pid] = to;
            enqueue(e, pid, cfg);
            e.running = null;
            e.preemptions += 1;
            ev('demote', 'sim.cpu.event.demote', { pid, from, to, q });
            push('timer', { pid, q, action: 'demote', from, to }, [null, 'kernel']);
            why.push(msg('sim.cpu.why.demote', { pid, q, to }));
            who = msg('sim.cpu.who.timer');
          } else {
            const qi = queueIndexFor(e.byId.get(pid)!, e, cfg);
            // SCHED_RR / Windows rotate only among tasks of equal (or higher) priority.
            const hasPeer = isRtLike(cfg)
              ? e.queues[qi].some((id) => rtValue(e, cfg, e.byId.get(id)!) >= rtValue(e, cfg, e.byId.get(pid)!))
              : e.queues[qi].length > 0;
            if (hasPeer) {
              resched(pid, 'tick');
              enqueue(e, pid, cfg);
              e.running = null;
              e.preemptions += 1;
              ev('quantum', 'sim.cpu.event.quantumExpired', { pid, q });
              push('timer', { pid, q, action: 'requeue' }, [null, 'kernel']);
              why.push(msg('sim.cpu.why.quantumExpired', { pid, q }));
              who = msg('sim.cpu.who.timer');
            } else {
              e.slice = 0;
              ev('quantum', 'sim.cpu.event.quantumRenewed', { pid, q });
              push('timer', { pid, q, action: 'renew' }, [pid, 'kernel']);
              why.push(msg('sim.cpu.why.quantumRenewed', { pid }));
            }
          }
        }
      }

      // 3. Preemption by a strictly better process
      if (preemptive && e.running && !e.switching && cfg.algorithm !== 'rr') {
        const cur = e.byId.get(e.running)!;
        let preemptBy: string | undefined;
        let reason: Msg | undefined;
        if (cfg.algorithm === 'srtf') {
          const best = bestBy(e, e.queues[0], (a, b) => e.remaining[a.id] - e.remaining[b.id]);
          if (best && e.remaining[best.id] < e.remaining[cur.id]) {
            preemptBy = best.id;
            reason = msg('sim.cpu.why.preemptSrtf', { pid: best.id, value: e.remaining[best.id], cur: cur.id, curValue: e.remaining[cur.id] });
          }
        } else if (cfg.algorithm === 'priority-p') {
          const best = bestBy(e, e.queues[0], (a, b) => priorityKey(e, a, cfg) - priorityKey(e, b, cfg));
          if (best && priorityKey(e, best, cfg) < priorityKey(e, cur, cfg)) {
            preemptBy = best.id;
            reason = msg('sim.cpu.why.preemptPriority', { pid: best.id, value: displayPriority(e, best, cfg), cur: cur.id, curValue: displayPriority(e, cur, cfg) });
          }
        } else if (cfg.algorithm === 'cfs') {
          // Wakeup preemption: the leftmost task's vruntime is clearly smaller (granularity 1 ms).
          const left = e.rb.leftmost();
          if (left && e.vr[left] + 1 < e.vr[cur.id]) {
            preemptBy = left;
            reason = msg('sim.cpu.why.preemptCfs', { pid: left, value: round1(e.vr[left]), cur: cur.id, curValue: round1(e.vr[cur.id]) });
          }
        } else if (cfg.algorithm === 'eevdf') {
          const V = avgV(e);
          const best = bestEevdf(e, e.queues[0], V);
          if (best && e.vr[best] <= V + 1e-9 && e.vd[best] < e.vd[cur.id] - 1e-9) {
            preemptBy = best;
            reason = msg('sim.cpu.why.preemptEevdf', { pid: best, value: round1(e.vd[best]), cur: cur.id, curValue: round1(e.vd[cur.id]) });
          }
        } else if (cfg.algorithm === 'linux-deadline') {
          // EDF: a job with an earlier absolute deadline preempts the running one.
          const best = bestDeadline(e, e.queues[0]);
          if (best && e.dl[best] < e.dl[cur.id]) {
            preemptBy = best;
            reason = msg('sim.cpu.why.preemptDeadline', { pid: best, value: e.dl[best], cur: cur.id, curValue: e.dl[cur.id] });
          }
        } else if (isRtLike(cfg)) {
          const best = bestRt(e, cfg, e.queues[0]);
          if (best && rtValue(e, cfg, e.byId.get(best)!) > rtValue(e, cfg, cur)) {
            preemptBy = best;
            reason = msg('sim.cpu.why.preemptRt', { pid: best, value: rtValue(e, cfg, e.byId.get(best)!), cur: cur.id, curValue: rtValue(e, cfg, cur) });
          }
        } else {
          const curLevel = queueIndexFor(cur, e, cfg);
          const higher = e.queues.findIndex((q, i) => i < curLevel && q.length > 0);
          if (higher >= 0) {
            preemptBy = e.queues[higher][0];
            reason = msg('sim.cpu.why.preemptLevel', { pid: preemptBy, level: higher, cur: cur.id, curLevel });
          }
        }
        if (preemptBy && reason) {
          resched(cur.id, fresh.has(preemptBy) ? 'wakeup' : 'tick', preemptBy);
          const front = cfg.algorithm === 'mlq' || cfg.algorithm === 'mlfq' || isRtLike(cfg);
          // Windows readies a preempted thread like any other: an idle processor takes it at once.
          const idleOther = placeRule === 'win' && multi ? cores.find((c) => c !== e && isIdle(c)) : undefined;
          if (idleOther) {
            lastCpu[cur.id] = e.cpu;
            enqueue(idleOther, cur.id, cfg, true);
          } else enqueue(e, cur.id, cfg, front); // interrupted (not expired) → front of its own queue
          ev('preempt', 'sim.cpu.event.preempt', { pid: cur.id, by: preemptBy });
          why.push(reason);
          who = msg('sim.cpu.who.scheduler');
          e.running = null;
          e.preemptions += 1;
          push('preempt', { ...(reason.params ?? {}), reason: reason.key, pid: cur.id, by: preemptBy }, [null, 'kernel']);
        }
      }

      // 4. Dispatch
      if (!e.running && !e.switching) {
        // About to go idle with an empty runqueue: try to pull work from a busier core first.
        if (multi && !e.queues.some((q) => q.length)) idleBalance(e);
        const candidates = candidateValues(e, cfg);
        const fromLevel = e.queues.findIndex((q) => q.length > 0);
        const sel = select(e, cfg);
        if (sel) {
          push('select', { ...(sel.why.params ?? {}), pid: sel.pid, level: fromLevel, reason: sel.why.key }, [null, 'kernel'], { candidates });
          why.push(sel.why);
          who = msg('sim.cpu.who.scheduler');
          if (cfg.contextSwitch > 0 && e.lastRan !== null && e.lastRan !== sel.pid) {
            e.switching = { to: sel.pid, left: cfg.contextSwitch };
            e.switchCount += 1;
            ev('switch', 'sim.cpu.event.switchStart', { pid: sel.pid, from: e.lastRan, cost: cfg.contextSwitch });
            push('switch', { pid: sel.pid, from: e.lastRan, cost: cfg.contextSwitch }, [sel.pid, 'kernel'], { end: e.t + cfg.contextSwitch });
            who = msg('sim.cpu.who.dispatcher');
          } else {
            // A free switch is still a switch: count it whenever the CPU changes process.
            if (e.lastRan !== null && e.lastRan !== sel.pid) e.switchCount += 1;
            e.running = sel.pid;
            e.slice = 0;
            ev('dispatch', 'sim.cpu.event.dispatch', { pid: sel.pid });
            push('dispatch', { pid: sel.pid, first: e.firstRun[sel.pid] === undefined ? 1 : 0, cost: 0 }, [sel.pid, 'user']);
          }
        }
      }
    };
    for (const c of cores) schedule(c);

    // 5. Execute one time unit on every core (the I/O device works in parallel with the CPUs)
    const deviceHead = e.deviceQueue[0];
    const changed: Msg[] = [];
    const readyNow = cores.flatMap((c) => c.queues.flat());
    /** Multi-core: block/exit/dispatch events are recorded after the time unit's run step. */
    const deferred: Array<() => void> = [];
    const later = (fn: () => void) => (multi ? deferred.push(fn) : fn());
    const execute = (e: Engine): { tick: NonNullable<CpuState['tick']>; slice: number } => {
      const push = (kind: TraceStep['kind'], data: TraceStep['data'], cpu: [string | null, SceneState['cpu']['mode']] = coreNow(e), extra: Partial<TraceStep> = {}) => pushOn(e, kind, data, cpu, extra);
      let tick: NonNullable<CpuState['tick']>;
      let sliceAfter = 0;
      if (e.switching) {
          const sw = e.switching;
          appendGantt(e, 'switch', sw.to);
          tick = { kind: 'switch', pid: sw.to };
          sw.left -= 1;
          changed.push(msg('sim.cpu.changed.switching', { pid: sw.to, left: sw.left }));
          if (!why.length) why.push(msg('sim.cpu.why.switching', { pid: sw.to }));
          if (who.key === 'sim.cpu.who.cpu') who = msg('sim.cpu.who.dispatcher');
          if (sw.left === 0) {
            e.running = sw.to;
            e.slice = 0;
            e.switching = null;
            e.lastRan = sw.to; // switch-in completed: this process now owns the CPU
            ev('dispatch', 'sim.cpu.event.dispatch', { pid: sw.to }, e.t + 1);
            const first = e.firstRun[sw.to] === undefined ? 1 : 0;
            later(() => {
              e.t += 1;
              push('dispatch', { pid: sw.to, first, cost: cfg.contextSwitch }, [sw.to, 'user']);
              e.t -= 1;
            });
          }
        } else if (e.running) {
          const pid = e.running;
          if (e.firstRun[pid] === undefined) {
            e.firstRun[pid] = e.t;
            ev('first-run', 'sim.cpu.event.firstRun', { pid, response: e.t - e.byId.get(pid)!.arrival });
          }
          appendGantt(e, 'run', pid);
          tick = { kind: 'run', pid };
          const before = e.remaining[pid];
          e.remaining[pid] -= 1;
          e.slice += 1;
          sliceAfter = e.slice;
          if (isFair(cfg)) e.vr[pid] += 1024 / weight(e.byId.get(pid)!);
          e.lastRan = pid;
          lastCpu[pid] = e.cpu;
          if (!multi) {
            e.t += 1;
            pushSpan('run', pid, e.t - 1);
            e.t -= 1;
          }
          changed.push(msg('sim.cpu.changed.remaining', { pid, from: before, to: e.remaining[pid] }));
          if (!why.length) why.push(msg(preemptive ? 'sim.cpu.why.continuePreemptive' : 'sim.cpu.why.continueNonPreemptive', { pid, algorithm: `@${algoName.key}` }));
          const proc = e.byId.get(pid)!;
          if (e.remaining[pid] === 0 && e.burstIdx[pid] < proc.cpu.length - 1) {
            // End of a CPU burst that is followed by I/O: the process blocks on the device.
            const io = proc.io[e.burstIdx[pid]];
            if (cfg.algorithm === 'eevdf') e.lag[pid] = avgV(e) - e.vr[pid];
            e.burstIdx[pid] += 1;
            e.remaining[pid] = proc.cpu[e.burstIdx[pid]];
            e.ioLeft[pid] = io;
            e.deviceQueue.push(pid);
            e.running = null;
            ev('block', 'sim.cpu.event.block', { pid, io }, e.t + 1);
            later(() => {
              e.t += 1;
              push('block', { pid, io, ...deadlineInfo(pid, e.t) }, [null, 'kernel']);
              e.t -= 1;
            });
          } else if (e.remaining[pid] === 0) {
            e.completion[pid] = e.t + 1;
            const m = metricsFor(e, e.byId.get(pid)!);
            ev('complete', 'sim.cpu.event.complete', { pid, time: e.t + 1, tat: m.turnaround, wt: m.waiting }, e.t + 1);
            e.running = null;
            later(() => {
              e.t += 1;
              push('exit', { pid, time: e.t, tat: m.turnaround, wt: m.waiting, rt: m.response, ...deadlineInfo(pid, e.t) }, [null, 'kernel']);
              e.t -= 1;
            });
          }
        } else {
          appendGantt(e, 'idle');
          tick = { kind: 'idle' };
          if (!multi) {
            e.t += 1;
            pushSpan('idle', null, e.t - 1);
            e.t -= 1;
          }
          if (!why.length) why.push(msg('sim.cpu.why.idle'));
          who = msg('sim.cpu.who.cpu');
        }
      return { tick, slice: sliceAfter };
    };
    const ticks = cores.map((c) => execute(c));
    const { tick, slice: sliceAfter } = ticks[0];

    if (multi) {
      // One run/idle step per time unit for the whole machine; it grows while nothing changes.
      const anyRun = ticks.some((x) => x.tick.kind === 'run');
      const allIdle = ticks.every((x) => x.tick.kind === 'idle');
      if (anyRun || allIdle) {
        const key = ticks.map((x) => (x.tick.kind === 'run' ? x.tick.pid : '-')).join('|');
        const first = ticks.findIndex((x) => x.tick.kind === 'run');
        const kind = anyRun ? 'run' : 'idle';
        for (const c of cores) c.t += 1;
        const st = scene(cores, cfg, Math.max(0, first), first >= 0 ? ticks[first].tick.pid! : null, anyRun ? 'user' : 'idle');
        for (const c of cores) c.t -= 1;
        const last = trace[trace.length - 1];
        if (last && last.kind === kind && last.end === e.t && last.data.on === key) {
          last.end = e.t + 1;
          last.state = st;
        } else {
          trace.push({ kind, time: e.t, end: e.t + 1, data: { ...(first >= 0 ? { pid: ticks[first].tick.pid! } : {}), on: key, cpu: Math.max(0, first) }, state: st });
        }
      }
      for (const fn of deferred) fn();
    }

    // The device serves the head of its queue for this unit.
    if (deviceHead !== undefined) {
      e.ioLeft[deviceHead] -= 1;
      const last = e.ioGantt[e.ioGantt.length - 1];
      if (last && last.pid === deviceHead && last.end === e.t) last.end = e.t + 1;
      else e.ioGantt.push({ start: e.t, end: e.t + 1, kind: 'run', pid: deviceHead });
      if (e.ioLeft[deviceHead] === 0) {
        e.deviceQueue.shift();
        delete e.ioLeft[deviceHead];
        e.wakeNext.push(deviceHead);
      }
    }

    // Processes in a ready queue for this whole unit accumulate waiting time.
    for (const pid of readyNow)
      if (cores.some((c) => c.queues.some((q) => q.includes(pid)))) {
        e.waited[pid] += 1;
        e.waitedNow[pid] += 1;
      }
    if (readyNow.length && tick.kind !== 'idle') changed.push(msg('sim.cpu.changed.waiting', { list: cores.flatMap((c) => c.queues.flat()).join(', ') || '—' }));

    if (isFair(cfg))
      for (const c of cores) {
        const left = c.rb.leftmost();
        const m = Math.min(c.running ? e.vr[c.running] : Infinity, left ? e.vr[left] : Infinity);
        if (Number.isFinite(m)) c.minVr = Math.max(c.minVr, m);
      }

    for (const c of cores) c.t += 1;

    const what: Msg[] =
      tick.kind === 'run'
        ? [msg('sim.cpu.what.run', { pid: tick.pid!, start: e.t - 1, end: e.t })]
        : tick.kind === 'switch'
          ? [msg('sim.cpu.what.switch', { pid: tick.pid!, start: e.t - 1, end: e.t })]
          : [msg('sim.cpu.what.idle', { start: e.t - 1, end: e.t })];

    steps.push({
      index: steps.length,
      state: snapshot(e, cfg, tick, sliceAfter),
      events,
      explanation: { what, why, who, changed, next: predictNext(e, cfg) },
    });
  }

  return { steps, result: buildResult(cores), trace };
}

function predictNext(e: Engine, cfg: SchedulerConfig): Msg[] {
  const out: Msg[] = [];
  if (Object.keys(e.completion).length === e.procs.length) return [msg('sim.cpu.next.done')];
  if (e.switching) out.push(msg('sim.cpu.next.switchDone', { pid: e.switching.to, time: e.t + e.switching.left }));
  if (e.running) {
    const finishAt = e.t + e.remaining[e.running];
    const q = quantumFor(e.running, e, cfg);
    if (q !== null && e.t + (q - e.slice) < finishAt) out.push(msg('sim.cpu.next.quantum', { pid: e.running, time: e.t + (q - e.slice) }));
    else out.push(msg(PREEMPTIVE.has(cfg.algorithm) ? 'sim.cpu.next.finishUnlessPreempted' : 'sim.cpu.next.finish', { pid: e.running, time: finishAt }));
  } else if (!e.switching && e.queues.some((q) => q.length)) {
    out.push(msg('sim.cpu.next.dispatch'));
  }
  if (e.pending.length) out.push(msg('sim.cpu.next.arrival', { pid: e.pending[0].id, time: e.pending[0].arrival }));
  return out;
}

function buildResult(cores: Engine[]): CpuResult {
  const e = cores[0];
  const N = cores.length;
  const processes = e.procs.map((p) => metricsFor(e, p));
  const n = processes.length;
  const avg = (f: (m: ProcessMetrics) => number) => processes.reduce((s, m) => s + f(m), 0) / n;
  const gantt = N === 1 ? e.gantt : cores.flatMap((c) => c.gantt.map((g) => ({ ...g, cpu: c.cpu }))).sort((a, b) => a.start - b.start || a.cpu - b.cpu);
  const sum = (kind: GanttSegment['kind']) => gantt.filter((g) => g.kind === kind).reduce((s, g) => s + g.end - g.start, 0);
  const makespan = Math.max(...processes.map((m) => m.completion));
  const firstArrival = Math.min(...processes.map((m) => m.arrival));
  const span = makespan - firstArrival;
  const busyTime = sum('run');
  const total = (f: (c: Engine) => number) => cores.reduce((s, c) => s + f(c), 0);
  return {
    processes,
    averages: { waiting: avg((m) => m.waiting), turnaround: avg((m) => m.turnaround), response: avg((m) => m.response) },
    gantt,
    ...(N > 1 ? { cpuGantt: cores.map((c) => c.gantt) } : {}),
    cpus: N,
    migrations: total((c) => c.migrations),
    ioGantt: e.ioGantt,
    makespan,
    firstArrival,
    busyTime,
    // Idle time inside the measured window [firstArrival, makespan], summed over all cores.
    idleTime: span * N - busyTime - sum('switch'),
    switchTime: sum('switch'),
    switchCount: total((c) => c.switchCount),
    preemptions: total((c) => c.preemptions),
    utilization: span > 0 ? busyTime / (span * N) : 1,
    throughput: span > 0 ? n / span : n,
  };
}
