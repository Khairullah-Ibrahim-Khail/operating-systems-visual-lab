/**
 * Banker's algorithm (Dijkstra; Silberschatz §8.6.3): safety check and resource requests.
 * Need = Max − Allocation. A state is safe if some order lets every process obtain its
 * remaining need, finish, and return everything it holds.
 */

export type Vec = number[];

export interface BankerState {
  names: string[];
  resources: string[];
  allocation: Vec[];
  max: Vec[];
  available: Vec;
}

export type SafetyKind = 'start' | 'check' | 'finish' | 'safe' | 'unsafe';

export interface SafetyStep {
  kind: SafetyKind;
  /** Process examined (index), if any. */
  i: number | null;
  work: Vec;
  finish: boolean[];
  sequence: number[];
  /** Did Need[i] ≤ Work hold? */
  fits?: boolean;
}

export const need = (s: BankerState): Vec[] => s.max.map((m, i) => m.map((x, j) => x - s.allocation[i][j]));
const le = (a: Vec, b: Vec) => a.every((x, j) => x <= b[j]);
const add = (a: Vec, b: Vec) => a.map((x, j) => x + b[j]);
const sub = (a: Vec, b: Vec) => a.map((x, j) => x - b[j]);

/** Safety algorithm: scans the processes in order, repeatedly, recording every check. */
export function safety(s: BankerState): SafetyStep[] {
  const n = s.names.length;
  const nd = need(s);
  let work = [...s.available];
  const finish = Array.from({ length: n }, () => false);
  const sequence: number[] = [];
  const steps: SafetyStep[] = [{ kind: 'start', i: null, work: [...work], finish: [...finish], sequence: [] }];
  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (finish[i]) continue;
      const fits = le(nd[i], work);
      steps.push({ kind: 'check', i, work: [...work], finish: [...finish], sequence: [...sequence], fits });
      if (fits) {
        work = add(work, s.allocation[i]);
        finish[i] = true;
        sequence.push(i);
        progress = true;
        steps.push({ kind: 'finish', i, work: [...work], finish: [...finish], sequence: [...sequence] });
      }
    }
  }
  steps.push({ kind: finish.every(Boolean) ? 'safe' : 'unsafe', i: null, work: [...work], finish: [...finish], sequence: [...sequence] });
  return steps;
}

export type RequestOutcome = 'exceedsNeed' | 'wait' | 'granted' | 'denied';

export interface RequestResult {
  outcome: RequestOutcome;
  /** State tried (granted: the new state). */
  trial: BankerState | null;
  safetySteps: SafetyStep[];
}

/** Resource-request algorithm for process i asking for `req`. */
export function request(s: BankerState, i: number, req: Vec): RequestResult {
  const nd = need(s);
  if (!le(req, nd[i])) return { outcome: 'exceedsNeed', trial: null, safetySteps: [] };
  if (!le(req, s.available)) return { outcome: 'wait', trial: null, safetySteps: [] };
  const trial: BankerState = {
    ...s,
    available: sub(s.available, req),
    allocation: s.allocation.map((a, k) => (k === i ? add(a, req) : [...a])),
    max: s.max.map((m) => [...m]),
  };
  const steps = safety(trial);
  return { outcome: steps[steps.length - 1].kind === 'safe' ? 'granted' : 'denied', trial, safetySteps: steps };
}

/** Silberschatz §8.6.3.3: five processes, resources A (10), B (5), C (7). */
export const SILBERSCHATZ: BankerState = {
  names: ['P0', 'P1', 'P2', 'P3', 'P4'],
  resources: ['A', 'B', 'C'],
  allocation: [
    [0, 1, 0],
    [2, 0, 0],
    [3, 0, 2],
    [2, 1, 1],
    [0, 0, 2],
  ],
  max: [
    [7, 5, 3],
    [3, 2, 2],
    [9, 0, 2],
    [2, 2, 2],
    [4, 3, 3],
  ],
  available: [3, 3, 2],
};
