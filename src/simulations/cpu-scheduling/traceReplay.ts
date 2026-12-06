/**
 * Replays a recorded Linux scheduler trace. Accepts the text output of
 *   perf sched script            (perf sched record …)
 *   trace-cmd report             (trace-cmd record -e sched_switch -e sched_wakeup …)
 *   /sys/kernel/tracing/trace    (ftrace, raw key=value format)
 * and turns the sched_switch / sched_wakeup / sched_wakeup_new / sched_migrate_task /
 * sched_process_exit events into the same trace steps the simulator produces, so the
 * explorer can animate what the real kernel did. Nothing is simulated: every step is a
 * recorded event; times are milliseconds from the first event.
 */
import type { CpuResult, GanttSegment, ProcessMetrics, ProcessSpec, SceneState, TraceStep } from './types';

export const TRACE_LIMITS = { maxCpus: 4, maxTasks: 15, maxEvents: 400 } as const;

interface TaskRef {
  comm: string;
  pid: number;
  prio: number;
}

export type TraceEvent =
  | { kind: 'switch'; t: number; cpu: number; prev: TaskRef & { state: string }; next: TaskRef }
  | { kind: 'wakeup' | 'wakeup_new'; t: number; cpu: number; task: TaskRef; target: number }
  | { kind: 'migrate'; t: number; cpu: number; task: TaskRef; from: number; to: number }
  | { kind: 'exit'; t: number; cpu: number; task: TaskRef };

export type TraceError = 'empty' | 'noSwitch' | 'tooManyCpus';

export interface ParsedTrace {
  events: TraceEvent[];
  /** Number of CPUs seen in the trace (highest CPU number + 1). */
  cpus: number;
  /** Events found before the window was cut (by task or event limit). */
  totalEvents: number;
  error?: TraceError;
}

const HEAD = /\[(\d{1,4})\]\s+(?:\S+\s+)?(\d+\.\d+):\s+(?:\S+:)?(sched_\w+):\s*(.*)$/;
const SWITCH_KV = /prev_comm=(.*?) prev_pid=(\d+) prev_prio=(\d+) prev_state=(\S+) ==> next_comm=(.*?) next_pid=(\d+) next_prio=(\d+)/;
const SWITCH_PRETTY = /^(.*?):(\d+) \[(\d+)\] (\S+) ==> (.*?):(\d+) \[(\d+)\]/;
const WAKE_KV = /comm=(.*?) pid=(\d+) prio=(\d+)(?: success=\d+)? target_cpu=(\d+)/;
const WAKE_PRETTY = /^(.*?):(\d+) \[(\d+)\](?: success=\d+)? CPU:(\d+)/;
const MIGRATE_KV = /comm=(.*?) pid=(\d+) prio=(\d+) orig_cpu=(\d+) dest_cpu=(\d+)/;
const EXIT_KV = /comm=(.*?) pid=(\d+) prio=(\d+)/;

/** Parses scheduler events; other lines and events are ignored. */
export function parseTrace(text: string): ParsedTrace {
  const events: TraceEvent[] = [];
  let maxCpu = -1;
  for (const raw of text.split(/\r?\n/)) {
    const h = raw.match(HEAD);
    if (!h) continue;
    const cpu = Number(h[1]);
    const t = Number(h[2]);
    const name = h[3];
    const body = h[4];
    let ev: TraceEvent | null = null;
    if (name === 'sched_switch') {
      const m = body.match(SWITCH_KV) ?? body.match(SWITCH_PRETTY);
      if (m)
        ev = {
          kind: 'switch',
          t,
          cpu,
          prev: { comm: m[1], pid: Number(m[2]), prio: Number(m[3]), state: m[4] },
          next: { comm: m[5], pid: Number(m[6]), prio: Number(m[7]) },
        };
    } else if (name === 'sched_wakeup' || name === 'sched_waking' || name === 'sched_wakeup_new') {
      const m = body.match(WAKE_KV) ?? body.match(WAKE_PRETTY);
      if (m) ev = { kind: name === 'sched_wakeup_new' ? 'wakeup_new' : 'wakeup', t, cpu, task: { comm: m[1], pid: Number(m[2]), prio: Number(m[3]) }, target: Number(m[4]) };
    } else if (name === 'sched_migrate_task') {
      const m = body.match(MIGRATE_KV);
      if (m) ev = { kind: 'migrate', t, cpu, task: { comm: m[1], pid: Number(m[2]), prio: Number(m[3]) }, from: Number(m[4]), to: Number(m[5]) };
    } else if (name === 'sched_process_exit') {
      const m = body.match(EXIT_KV);
      if (m) ev = { kind: 'exit', t, cpu, task: { comm: m[1], pid: Number(m[2]), prio: Number(m[3]) } };
    }
    if (!ev) continue;
    events.push(ev);
    maxCpu = Math.max(maxCpu, cpu, 'target' in ev ? ev.target : -1, ev.kind === 'migrate' ? Math.max(ev.from, ev.to) : -1);
  }
  events.sort((a, b) => a.t - b.t);
  const cpus = maxCpu + 1;
  if (!events.length) return { events, cpus: 0, totalEvents: 0, error: 'empty' };
  if (!events.some((e) => e.kind === 'switch')) return { events, cpus, totalEvents: events.length, error: 'noSwitch' };
  if (cpus > TRACE_LIMITS.maxCpus) return { events, cpus, totalEvents: events.length, error: 'tooManyCpus' };

  // Keep a window that fits the lab: at most maxEvents events and maxTasks tasks.
  const seen = new Set<number>();
  const kept: TraceEvent[] = [];
  for (const ev of events) {
    const pids = ev.kind === 'switch' ? [ev.prev.pid, ev.next.pid] : [ev.task.pid];
    const fresh = pids.filter((p) => p !== 0 && !seen.has(p));
    if (seen.size + fresh.length > TRACE_LIMITS.maxTasks || kept.length >= TRACE_LIMITS.maxEvents) break;
    fresh.forEach((p) => seen.add(p));
    kept.push(ev);
  }
  return { events: kept, cpus, totalEvents: events.length };
}

type TaskState = 'pending' | 'ready' | 'running' | 'sleeping' | 'exited';

export interface ReplayResult {
  trace: TraceStep[];
  result: CpuResult;
  processes: ProcessSpec[];
  cpus: number;
  /** Length of the replayed window in ms. */
  windowMs: number;
  /** The system as recorded at the first event (who runs, who waits, who sleeps). */
  initial: SceneState;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Rebuilds the system state event by event and records a step for each scheduler event. */
export function replayTrace(parsed: ParsedTrace): ReplayResult {
  const evs = parsed.events;
  const N = Math.max(1, parsed.cpus);
  const multi = N > 1;
  const t0 = evs[0].t;
  const ms = (t: number) => round3((t - t0) * 1000);
  const end = ms(evs[evs.length - 1].t);

  // ---- Names: short, unique labels (comm, plus #n when two tasks share a name) ----
  const info = new Map<number, TaskRef>();
  for (const ev of evs) {
    const refs = ev.kind === 'switch' ? [ev.prev, ev.next] : [ev.task];
    for (const r of refs) if (r.pid !== 0 && !info.has(r.pid)) info.set(r.pid, r);
  }
  const id = new Map<number, string>();
  const used = new Map<string, number>();
  for (const [pid, r] of info) {
    const base = r.comm.replace(/\s+/g, '_').slice(0, 7) || `pid${pid}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    id.set(pid, n === 1 ? base : `${base.slice(0, 5)}#${n}`);
  }
  const ID = (pid: number) => id.get(pid)!;

  // ---- Initial state, from each task's first event ----
  const state = new Map<string, TaskState>();
  const cpuOf = new Map<string, number>();
  const cur: Array<string | null> = Array.from({ length: N }, () => null);
  const ready: string[][] = Array.from({ length: N }, () => []);
  const firstSwitchSeen = new Set<number>();
  for (const ev of evs) {
    if (ev.kind === 'switch' && !firstSwitchSeen.has(ev.cpu)) {
      firstSwitchSeen.add(ev.cpu);
      if (ev.prev.pid !== 0 && !state.has(ID(ev.prev.pid))) {
        cur[ev.cpu] = ID(ev.prev.pid);
        state.set(ID(ev.prev.pid), 'running');
        cpuOf.set(ID(ev.prev.pid), ev.cpu);
      }
    }
    const refs: Array<[TaskRef, TaskState, number]> =
      ev.kind === 'switch'
        ? [[ev.next, 'ready', ev.cpu]]
        : ev.kind === 'wakeup_new'
          ? [[ev.task, 'pending', ev.target]]
          : ev.kind === 'wakeup'
            ? [[ev.task, 'sleeping', ev.target]]
            : ev.kind === 'migrate'
              ? [[ev.task, 'ready', ev.from]]
              : [[ev.task, 'running', ev.cpu]];
    for (const [r, st, c] of refs) {
      if (r.pid === 0 || state.has(ID(r.pid))) continue;
      state.set(ID(r.pid), st);
      cpuOf.set(ID(r.pid), c);
      if (st === 'ready') ready[c].push(ID(r.pid));
    }
  }

  // ---- Time accounting per task ----
  const since = new Map<string, number>();
  const acc = new Map<string, { run: number; ready: number; sleep: number }>();
  const arrival = new Map<string, number>();
  const firstRun = new Map<string, number>();
  const completion = new Map<string, number>();
  for (const [tid, st] of state) {
    acc.set(tid, { run: 0, ready: 0, sleep: 0 });
    since.set(tid, 0);
    if (st !== 'pending') arrival.set(tid, 0);
    if (st === 'running') firstRun.set(tid, 0);
  }
  const setState = (tid: string, st: TaskState, now: number) => {
    const prev = state.get(tid)!;
    const a = acc.get(tid)!;
    const d = now - (since.get(tid) ?? now);
    if (prev === 'running') a.run += d;
    else if (prev === 'ready') a.ready += d;
    else if (prev === 'sleeping') a.sleep += d;
    state.set(tid, st);
    since.set(tid, now);
    if (st === 'running' && !firstRun.has(tid)) firstRun.set(tid, now);
    if (st !== 'pending' && !arrival.has(tid)) arrival.set(tid, now);
  };

  // ---- Per-CPU Gantt ----
  const gantt: GanttSegment[][] = Array.from({ length: N }, () => []);
  const segStart: number[] = Array.from({ length: N }, () => 0);
  const closeSeg = (c: number, now: number) => {
    if (now > segStart[c]) gantt[c].push({ start: segStart[c], end: now, kind: cur[c] ? 'run' : 'idle', pid: cur[c] ?? undefined, ...(multi ? { cpu: c } : {}) });
    segStart[c] = now;
  };

  // ---- Snapshots ----
  const ids = [...state.keys()];
  const prio = new Map<string, number>();
  for (const [pid, r] of info) prio.set(ID(pid), r.prio);
  const metricsOf = (tid: string, now: number): ProcessMetrics => {
    const a = acc.get(tid)!;
    const st = state.get(tid)!;
    const d = now - (since.get(tid) ?? now);
    const run = a.run + (st === 'running' ? d : 0);
    const rdy = a.ready + (st === 'ready' ? d : 0);
    const slp = a.sleep + (st === 'sleeping' ? d : 0);
    const arr = arrival.get(tid) ?? now;
    const comp = completion.get(tid) ?? now;
    return {
      id: tid,
      arrival: arr,
      burst: round3(run),
      io: round3(slp),
      priority: prio.get(tid) ?? 120,
      firstRun: firstRun.get(tid) ?? comp,
      completion: comp,
      turnaround: round3(comp - arr),
      waiting: round3(rdy),
      response: round3((firstRun.get(tid) ?? comp) - arr),
    };
  };
  const slot = (c: number, mode?: SceneState['cpu']['mode']) => ({ pid: cur[c], mode: mode ?? (cur[c] ? 'user' : 'idle'), slice: 0, quantum: null }) as SceneState['cpu'];
  const scene = (now: number, ci: number, mode?: SceneState['cpu']['mode']): SceneState => {
    const finished: Record<string, ProcessMetrics> = {};
    for (const tid of ids) if (state.get(tid) === 'exited') finished[tid] = metricsOf(tid, now);
    const waited: Record<string, number> = {};
    const cpuLeft: Record<string, number> = {};
    for (const tid of ids) {
      const m = metricsOf(tid, now);
      waited[tid] = m.waiting;
      cpuLeft[tid] = round3(totalRun.get(tid)! - m.burst);
    }
    return {
      time: now,
      pending: ids.filter((tid) => state.get(tid) === 'pending'),
      readyQueues: ready.map((q) => [...q]),
      cpu: slot(ci, mode),
      completed: ids.filter((tid) => state.get(tid) === 'exited'),
      remaining: { ...cpuLeft },
      waited,
      effectivePriority: Object.fromEntries(ids.map((tid) => [tid, prio.get(tid) ?? 120])),
      level: Object.fromEntries(ids.map((tid) => [tid, 0])),
      finished,
      deviceQueue: ids.filter((tid) => state.get(tid) === 'sleeping'),
      ioRemaining: {},
      cpuLeft,
      ...(multi ? { cpuIndex: ci, cores: cur.map((_, c) => (c === ci ? slot(c, mode) : slot(c))) } : {}),
    };
  };

  // Total CPU time per task over the window (needed for "remaining"): a dry run of the same events.
  const totalRun = new Map<string, number>(ids.map((tid) => [tid, 0]));
  {
    const c2: Array<string | null> = [...cur];
    const st2 = new Map(state);
    const since2: number[] = Array.from({ length: N }, () => 0);
    for (const ev of evs) {
      if (ev.kind !== 'switch') continue;
      const now = ms(ev.t);
      const prev = c2[ev.cpu];
      if (prev) totalRun.set(prev, totalRun.get(prev)! + now - since2[ev.cpu]);
      c2[ev.cpu] = ev.next.pid === 0 ? null : ID(ev.next.pid);
      since2[ev.cpu] = now;
      if (prev) st2.set(prev, 'ready');
    }
    c2.forEach((tid, c) => tid && totalRun.set(tid, totalRun.get(tid)! + end - since2[c]));
  }

  const trace: TraceStep[] = [];
  const push = (kind: TraceStep['kind'], now: number, ci: number, data: TraceStep['data'], mode?: SceneState['cpu']['mode']) =>
    trace.push({ kind, time: now, data: multi ? { ...data, cpu: ci } : data, state: scene(now, ci, mode) });
  /** A run/idle step for the time between events (whole machine). */
  const pushSpan = (from: number, to: number) => {
    if (to <= from) return;
    const running = cur.findIndex((x) => x !== null);
    const kind = running >= 0 ? 'run' : 'idle';
    const on = cur.map((x) => x ?? '-').join('|');
    const st = scene(to, Math.max(0, running));
    const data: TraceStep['data'] = { ...(running >= 0 ? { pid: cur[running]! } : {}), ...(multi ? { on, cpu: Math.max(0, running) } : {}) };
    trace.push({ kind, time: from, end: to, data, state: st });
  };
  const removeReady = (tid: string) => ready.forEach((q) => q.includes(tid) && q.splice(q.indexOf(tid), 1));

  const initial = scene(0, 0);
  let last = 0;
  let migrations = 0;
  let preemptions = 0;
  let switches = 0;
  for (const ev of evs) {
    const now = ms(ev.t);
    if (now > last) pushSpan(last, now);
    last = now;
    if (ev.kind === 'wakeup' || ev.kind === 'wakeup_new') {
      const tid = ID(ev.task.pid);
      const st = state.get(tid);
      if (st !== 'sleeping' && st !== 'pending') continue; // already runnable: nothing changes
      setState(tid, 'ready', now);
      cpuOf.set(tid, ev.target);
      ready[ev.target].push(tid);
      if (ev.kind === 'wakeup_new') push('arrival', now, ev.target, { pids: tid, pid: tid, count: 1, ...(multi ? { placed: `${tid} → CPU${ev.target}` } : {}) });
      else push('wake', now, ev.target, { pid: tid });
    } else if (ev.kind === 'migrate') {
      const tid = ID(ev.task.pid);
      cpuOf.set(tid, ev.to);
      if (state.get(tid) === 'ready' && ready[ev.from]?.includes(tid) && ev.to < N) {
        removeReady(tid);
        ready[ev.to].push(tid);
        migrations += 1;
        push('migrate', now, ev.to, { pid: tid, from: ev.from, to: ev.to, reason: 'trace' });
      }
    } else if (ev.kind === 'exit') {
      // The task's last sched_switch (prev_state X/Z) records the exit itself.
    } else if (ev.kind === 'switch') {
      const c = ev.cpu;
      closeSeg(c, now);
      const prev = ev.prev.pid === 0 ? null : ID(ev.prev.pid);
      const next = ev.next.pid === 0 ? null : ID(ev.next.pid);
      switches += 1;
      if (prev) {
        const s0 = ev.prev.state;
        if (/^R/.test(s0)) {
          setState(prev, 'ready', now);
          ready[c].push(prev);
          cur[c] = null;
          preemptions += 1;
          push('preempt', now, c, { pid: prev, by: next ?? 'idle', reason: 'sim.cpu.why.tracePreempt', state: s0 }, 'kernel');
        } else if (/[XZ]/.test(s0)) {
          setState(prev, 'exited', now);
          completion.set(prev, now);
          cur[c] = null;
          const m = metricsOf(prev, now);
          push('exit', now, c, { pid: prev, time: now, tat: m.turnaround, wt: m.waiting, rt: m.response, state: s0 }, 'kernel');
        } else {
          setState(prev, 'sleeping', now);
          cur[c] = null;
          push('block', now, c, { pid: prev, io: 0, state: s0 }, 'kernel');
        }
      }
      if (next) {
        removeReady(next);
        const first = !firstRun.has(next) ? 1 : 0;
        if (state.get(next) !== 'ready') setState(next, 'ready', now);
        push('select', now, c, { pid: next, level: 0, reason: 'sim.cpu.why.trace', cpuNo: c }, 'kernel');
        setState(next, 'running', now);
        cur[c] = next;
        cpuOf.set(next, c);
        push('dispatch', now, c, { pid: next, first, cost: 0 }, 'user');
      } else {
        cur[c] = null;
      }
    }
  }
  if (end > last) pushSpan(last, end);
  for (let c = 0; c < N; c++) closeSeg(c, end);

  const processes: ProcessSpec[] = ids.map((tid) => ({ id: tid, arrival: arrival.get(tid) ?? end, burst: Math.max(totalRun.get(tid)!, 0.001), priority: prio.get(tid) ?? 120, queue: 0 }));
  const metrics = ids.map((tid) => metricsOf(tid, end));
  const flat = multi ? gantt.flat().sort((a, b) => a.start - b.start || (a.cpu ?? 0) - (b.cpu ?? 0)) : gantt[0];
  const busy = flat.filter((g) => g.kind === 'run').reduce((s, g) => s + g.end - g.start, 0);
  const avg = (f: (m: ProcessMetrics) => number) => (metrics.length ? metrics.reduce((s, m) => s + f(m), 0) / metrics.length : 0);
  const result: CpuResult = {
    processes: metrics,
    averages: { waiting: avg((m) => m.waiting), turnaround: avg((m) => m.turnaround), response: avg((m) => m.response) },
    gantt: flat,
    ...(multi ? { cpuGantt: gantt } : {}),
    cpus: N,
    migrations,
    ioGantt: [],
    makespan: end,
    firstArrival: 0,
    busyTime: round3(busy),
    idleTime: round3(end * N - busy),
    switchTime: 0,
    switchCount: switches,
    preemptions,
    utilization: end > 0 ? busy / (end * N) : 1,
    throughput: end > 0 ? metrics.filter((m) => completion.has(m.id)).length / end : 0,
  };
  return { trace, result, processes, cpus: N, windowMs: end, initial };
}
