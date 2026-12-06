/**
 * Periodic real-time scheduling on one processor (Liu & Layland task model).
 *
 * Each task i releases a job every T_i time units (first release at its phase); the job
 * needs C_i units of CPU time and must finish by release + D_i. At every time unit the
 * highest-priority released, unfinished job runs (preemptive):
 *   RMS  — fixed priorities: the shorter the period, the higher the priority;
 *   EDF  — dynamic priorities: the job with the earliest absolute deadline.
 * A job still unfinished at its deadline is a deadline miss; it keeps running late (its
 * lateness is recorded) — the model does not abort jobs.
 */

export type RtAlgorithm = 'rms' | 'edf';

export interface RtTask {
  id: string;
  /** Worst-case execution time per job. */
  c: number;
  /** Period. */
  t: number;
  /** Relative deadline (defaults to the period). */
  d?: number;
  /** Release time of the first job. */
  phase?: number;
}

export interface RtJob {
  task: string;
  /** Job number of its task (1, 2, …). */
  k: number;
  release: number;
  deadline: number;
  remaining: number;
}

export type RtEventKind = 'release' | 'run' | 'preempt' | 'complete' | 'miss' | 'idle';

export interface RtState {
  time: number;
  /** Released, unfinished jobs, highest priority first (the running job included). */
  ready: RtJob[];
  running: RtJob | null;
  /** Per task: finished jobs, misses, worst response time so far. */
  stats: Record<string, { done: number; missed: number; worstResponse: number }>;
}

export interface RtStep {
  kind: RtEventKind;
  time: number;
  /** End of a run/idle span. */
  end?: number;
  data: Record<string, string | number>;
  state: RtState;
}

export interface RtSegment {
  task: string | null;
  k?: number;
  start: number;
  end: number;
}

export interface RtMark {
  task: string;
  k: number;
  time: number;
}

export interface RtRun {
  steps: RtStep[];
  segments: RtSegment[];
  releases: RtMark[];
  deadlines: RtMark[];
  misses: Array<RtMark & { finished: number | null }>;
  horizon: number;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

export const RT_LIMITS = { maxTasks: 6, maxPeriod: 100, maxHorizon: 240 } as const;

/** Hyperperiod (lcm of the periods) plus the largest phase, capped for display. */
export function horizonOf(tasks: RtTask[]): number {
  const h = tasks.reduce((acc, t) => lcm(acc, t.t), 1) + Math.max(0, ...tasks.map((t) => t.phase ?? 0));
  return Math.min(h, RT_LIMITS.maxHorizon);
}

const dOf = (t: RtTask) => t.d ?? t.t;

/** Priority order of two jobs (negative = a runs first). Ties: task order, then release. */
function compare(algo: RtAlgorithm, tasks: RtTask[], a: RtJob, b: RtJob): number {
  const ia = tasks.findIndex((t) => t.id === a.task);
  const ib = tasks.findIndex((t) => t.id === b.task);
  const key = algo === 'rms' ? tasks[ia].t - tasks[ib].t : a.deadline - b.deadline;
  return key || ia - ib || a.release - b.release;
}

/** Simulates the task set over its hyperperiod. Input must be validated (validateRt). */
export function simulateRt(tasks: RtTask[], algo: RtAlgorithm): RtRun {
  const horizon = horizonOf(tasks);
  const steps: RtStep[] = [];
  const segments: RtSegment[] = [];
  const releases: RtMark[] = [];
  const deadlines: RtMark[] = [];
  const misses: Array<RtMark & { finished: number | null }> = [];
  const ready: RtJob[] = [];
  const count: Record<string, number> = Object.fromEntries(tasks.map((t) => [t.id, 0]));
  const stats: RtState['stats'] = Object.fromEntries(tasks.map((t) => [t.id, { done: 0, missed: 0, worstResponse: 0 }]));
  const missedJobs = new Set<string>();
  let running: RtJob | null = null;

  const sorted = () => [...ready].sort((a, b) => compare(algo, tasks, a, b));
  const snap = (time: number): RtState => ({
    time,
    ready: sorted().map((j) => ({ ...j })),
    running: running ? { ...running } : null,
    stats: JSON.parse(JSON.stringify(stats)),
  });
  const push = (kind: RtEventKind, time: number, data: RtStep['data'], extra: Partial<RtStep> = {}) => steps.push({ kind, time, data, state: snap(time), ...extra });
  const jobKey = (j: RtJob) => `${j.task}#${j.k}`;

  for (let time = 0; time < horizon; time++) {
    // 1. Releases
    for (const t of tasks) {
      const ph = t.phase ?? 0;
      if (time >= ph && (time - ph) % t.t === 0) {
        count[t.id] += 1;
        const job: RtJob = { task: t.id, k: count[t.id], release: time, deadline: time + dOf(t), remaining: t.c };
        ready.push(job);
        releases.push({ task: t.id, k: job.k, time });
        deadlines.push({ task: t.id, k: job.k, time: job.deadline });
        push('release', time, { task: t.id, k: job.k, deadline: job.deadline, c: t.c });
      }
    }
    // 2. Deadline misses (an unfinished job whose deadline is now)
    for (const j of ready)
      if (j.deadline === time && !missedJobs.has(jobKey(j))) {
        missedJobs.add(jobKey(j));
        stats[j.task].missed += 1;
        misses.push({ task: j.task, k: j.k, time, finished: null });
        push('miss', time, { task: j.task, k: j.k, remaining: j.remaining });
      }
    // 3. Choose the highest-priority job
    const best = sorted()[0] ?? null;
    if (running && best && best !== running && running.remaining > 0) {
      push('preempt', time, { task: running.task, k: running.k, by: best.task, byK: best.k, key: algo === 'rms' ? tasks.find((x) => x.id === best.task)!.t : best.deadline });
    }
    if (best && best !== running) {
      running = best;
      push('run', time, { task: best.task, k: best.k, key: algo === 'rms' ? tasks.find((x) => x.id === best.task)!.t : best.deadline, candidates: sorted().map((j) => `${j.task}#${j.k}`).join(', ') });
    }
    running = best;
    // 4. Execute one unit
    const last = segments[segments.length - 1];
    const cur = running ? running.task : null;
    if (last && last.task === cur && last.k === running?.k && last.end === time) last.end = time + 1;
    else segments.push({ task: cur, k: running?.k, start: time, end: time + 1 });
    if (!running) {
      const prev = steps[steps.length - 1];
      if (prev && prev.kind === 'idle' && prev.end === time) {
        prev.end = time + 1;
        prev.state = snap(time + 1);
      } else push('idle', time, {}, { end: time + 1 });
      continue;
    }
    running.remaining -= 1;
    if (running.remaining === 0) {
      const j = running;
      ready.splice(ready.indexOf(j), 1);
      running = null;
      const response = time + 1 - j.release;
      stats[j.task].done += 1;
      stats[j.task].worstResponse = Math.max(stats[j.task].worstResponse, response);
      const miss = misses.find((m) => m.task === j.task && m.k === j.k);
      if (miss) miss.finished = time + 1;
      push('complete', time + 1, { task: j.task, k: j.k, response, deadline: j.deadline, late: Math.max(0, time + 1 - j.deadline) });
    }
  }
  return { steps, segments, releases, deadlines, misses, horizon };
}

// ---- Schedulability analysis ----

export interface RtAnalysis {
  utilization: number;
  /** Liu & Layland bound n(2^{1/n} − 1) for RMS. */
  rmsBound: number;
  /** Sufficient RMS test: U ≤ bound (only meaningful for D = T). */
  rmsBoundPasses: boolean;
  /** Exact response time per task under RMS priorities (null = exceeds its deadline). */
  responseTimes: Record<string, number | null>;
  rmsExact: boolean;
  /** EDF with D = T: schedulable iff U ≤ 1. */
  edfPasses: boolean;
  implicitDeadlines: boolean;
}

export function analyze(tasks: RtTask[]): RtAnalysis {
  const n = tasks.length;
  const u = tasks.reduce((s, t) => s + t.c / t.t, 0);
  const bound = n * (Math.pow(2, 1 / n) - 1);
  // Response-time analysis: R = C_i + Σ_{j in hp(i)} ceil(R / T_j) · C_j, iterated to a fixed point.
  const byPrio = tasks.map((t, i) => ({ t, i })).sort((a, b) => a.t.t - b.t.t || a.i - b.i);
  const rt: Record<string, number | null> = {};
  byPrio.forEach(({ t }, idx) => {
    const hp = byPrio.slice(0, idx).map((x) => x.t);
    let r = t.c + hp.reduce((s, h) => s + h.c, 0);
    for (let iter = 0; iter < 1000; iter++) {
      const next = t.c + hp.reduce((s, h) => s + Math.ceil(r / h.t) * h.c, 0);
      if (next === r || next > dOf(t)) {
        r = next;
        break;
      }
      r = next;
    }
    rt[t.id] = r <= dOf(t) ? r : null;
  });
  return {
    utilization: u,
    rmsBound: bound,
    rmsBoundPasses: u <= bound + 1e-12,
    responseTimes: rt,
    rmsExact: Object.values(rt).every((r) => r !== null),
    edfPasses: u <= 1 + 1e-12,
    implicitDeadlines: tasks.every((t) => dOf(t) === t.t),
  };
}

export type RtIssue = { field: 'id' | 'c' | 't' | 'd' | 'phase' | 'tasks'; row?: number; key: string; params?: Record<string, string | number> };

export function validateRt(tasks: RtTask[]): RtIssue[] {
  const issues: RtIssue[] = [];
  const isInt = (n: number) => Number.isInteger(n);
  if (!tasks.length) issues.push({ field: 'tasks', key: 'empty' });
  if (tasks.length > RT_LIMITS.maxTasks) issues.push({ field: 'tasks', key: 'tooMany', params: { max: RT_LIMITS.maxTasks } });
  const seen = new Set<string>();
  tasks.forEach((t, row) => {
    if (!t.id.trim()) issues.push({ field: 'id', row, key: 'idRequired' });
    else if (seen.has(t.id)) issues.push({ field: 'id', row, key: 'idDuplicate', params: { id: t.id } });
    seen.add(t.id);
    if (!isInt(t.t) || t.t < 1 || t.t > RT_LIMITS.maxPeriod) issues.push({ field: 't', row, key: 'period', params: { max: RT_LIMITS.maxPeriod, id: t.id } });
    if (!isInt(t.c) || t.c < 1 || t.c > t.t) issues.push({ field: 'c', row, key: 'exec', params: { id: t.id } });
    if (t.d !== undefined && (!isInt(t.d) || t.d < t.c || t.d > t.t)) issues.push({ field: 'd', row, key: 'deadline', params: { id: t.id } });
    if (t.phase !== undefined && (!isInt(t.phase) || t.phase < 0 || t.phase > RT_LIMITS.maxPeriod)) issues.push({ field: 'phase', row, key: 'phase', params: { id: t.id } });
  });
  return issues;
}
