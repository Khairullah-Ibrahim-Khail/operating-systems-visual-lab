/**
 * Resource-allocation graph (Silberschatz §8.3) with requests, releases, aborts, and the
 * detection algorithm for resources with several instances (§8.7.2). With one instance per
 * resource, a cycle means deadlock; with several, a cycle is necessary but not sufficient.
 */

export interface RagSetup {
  processes: string[];
  resources: Array<{ id: string; instances: number }>;
}

export type RagOp =
  | { op: 'request'; p: string; r: string }
  | { op: 'release'; p: string; r: string }
  /** Resource preemption: the OS takes one instance of r from p, rolls p back and makes it request r again. */
  | { op: 'preempt'; p: string; r: string }
  | { op: 'abort'; p: string }
  | { op: 'finish'; p: string }
  /** The processes are created (New) and admitted to the ready queue (Ready). */
  | { op: 'create' }
  /** Nothing changes: the state is observed (used to show that the system is stuck). */
  | { op: 'stall' }
  /** The OS runs the detection algorithm on the current state. */
  | { op: 'detect' };

export interface RagState {
  processes: string[];
  resources: Array<{ id: string; instances: number }>;
  /** held[r][p] = instances of r held by p */
  held: Record<string, Record<string, number>>;
  /** Pending requests, oldest first. */
  waiting: Array<{ p: string; r: string }>;
  finished: string[];
}

export type RagKind = 'create' | 'grant' | 'wait' | 'release' | 'preempt' | 'abort' | 'finish' | 'stall' | 'detect';

export interface RagStep {
  kind: RagKind;
  p: string;
  r?: string;
  /** A waiting request that a release satisfied. */
  granted?: Array<{ p: string; r: string }>;
  state: RagState;
  /** Processes in a cycle of the graph (empty if none). */
  cycle: string[];
  /** Deadlocked processes according to the detection algorithm. */
  deadlocked: string[];
}

const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const free = (s: RagState, r: string) => s.resources.find((x) => x.id === r)!.instances - Object.values(s.held[r]).reduce((a, b) => a + b, 0);

/** Detection algorithm: Work = Available; a process can finish if its pending requests fit. */
export function detect(s: RagState): string[] {
  const live = s.processes.filter((p) => !s.finished.includes(p));
  const work: Record<string, number> = Object.fromEntries(s.resources.map((r) => [r.id, free(s, r.id)]));
  const done = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    for (const p of live) {
      if (done.has(p)) continue;
      const req: Record<string, number> = {};
      for (const w of s.waiting) if (w.p === p) req[w.r] = (req[w.r] ?? 0) + 1;
      if (Object.entries(req).every(([r, n]) => n <= work[r])) {
        for (const r of s.resources) work[r.id] += s.held[r.id][p] ?? 0;
        done.add(p);
        progress = true;
      }
    }
  }
  return live.filter((p) => !done.has(p));
}

/** Processes on a cycle P → R → P … (requests to resources held by others). */
export function cycleOf(s: RagState): string[] {
  const waitsFor = new Map<string, string[]>();
  for (const w of s.waiting) for (const [p, n] of Object.entries(s.held[w.r])) if (n > 0 && p !== w.p) waitsFor.set(w.p, [...(waitsFor.get(w.p) ?? []), p]);
  const onCycle = new Set<string>();
  const dfs = (start: string, cur: string, path: string[]) => {
    for (const nx of waitsFor.get(cur) ?? []) {
      if (nx === start) path.forEach((x) => onCycle.add(x));
      else if (!path.includes(nx)) dfs(start, nx, [...path, nx]);
    }
  };
  for (const p of waitsFor.keys()) dfs(p, p, [p]);
  return s.processes.filter((p) => onCycle.has(p));
}

export function runRag(setup: RagSetup, script: RagOp[]): RagStep[] {
  const s: RagState = { processes: [...setup.processes], resources: setup.resources.map((r) => ({ ...r })), held: Object.fromEntries(setup.resources.map((r) => [r.id, {}])), waiting: [], finished: [] };
  const steps: RagStep[] = [];
  const push = (kind: RagKind, p: string, extra: Partial<RagStep> = {}) => steps.push({ kind, p, state: copy(s), cycle: cycleOf(s), deadlocked: detect(s), ...extra });
  const hold = (p: string, r: string) => (s.held[r][p] = (s.held[r][p] ?? 0) + 1);
  /** After resources come free, grant waiting requests in arrival order. */
  const grantWaiting = () => {
    const granted: Array<{ p: string; r: string }> = [];
    for (const w of [...s.waiting])
      if (free(s, w.r) > 0) {
        hold(w.p, w.r);
        s.waiting.splice(s.waiting.indexOf(w), 1);
        granted.push(w);
      }
    return granted;
  };
  const dropAll = (p: string) => {
    for (const r of s.resources) delete s.held[r.id][p];
    s.waiting = s.waiting.filter((w) => w.p !== p);
  };
  for (const o of script) {
    if (o.op === 'create') {
      push('create', s.processes.join(', '));
    } else if (o.op === 'detect' || o.op === 'stall') {
      push(o.op, '');
    } else if (o.op === 'request') {
      if (free(s, o.r) > 0) {
        hold(o.p, o.r);
        push('grant', o.p, { r: o.r });
      } else {
        s.waiting.push({ p: o.p, r: o.r });
        push('wait', o.p, { r: o.r });
      }
    } else if (o.op === 'release') {
      s.held[o.r][o.p] = Math.max(0, (s.held[o.r][o.p] ?? 0) - 1);
      if (!s.held[o.r][o.p]) delete s.held[o.r][o.p];
      const granted = grantWaiting();
      push('release', o.p, { r: o.r, granted });
    } else if (o.op === 'preempt') {
      s.held[o.r][o.p] = Math.max(0, (s.held[o.r][o.p] ?? 0) - 1);
      if (!s.held[o.r][o.p]) delete s.held[o.r][o.p];
      const granted = grantWaiting();
      // The victim is rolled back to before it got r, so it must ask for r again (at the end of the queue).
      s.waiting.push({ p: o.p, r: o.r });
      push('preempt', o.p, { r: o.r, granted });
    } else {
      dropAll(o.p);
      s.finished.push(o.p);
      const granted = grantWaiting();
      push(o.op, o.p, { granted });
    }
  }
  return steps;
}
