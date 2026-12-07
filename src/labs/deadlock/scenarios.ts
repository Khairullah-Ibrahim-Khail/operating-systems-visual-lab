import { SILBERSCHATZ, request, safety, type BankerState, type RequestOutcome, type SafetyStep, type Vec } from '@/simulations/deadlock/banker';
import { runRag, type RagOp, type RagSetup, type RagStep } from '@/simulations/deadlock/rag';

export type DlScenario =
  | { id: string; kind: 'rag'; setup: RagSetup; script: RagOp[]; interactive?: boolean }
  | { id: string; kind: 'banker'; state: BankerState; req?: { i: number; v: Vec } };

const TWO: RagSetup = { processes: ['P1', 'P2'], resources: [{ id: 'R1', instances: 1 }, { id: 'R2', instances: 1 }] };
const DEADLOCK: RagOp[] = [
  { op: 'create' },
  { op: 'request', p: 'P1', r: 'R1' },
  { op: 'request', p: 'P2', r: 'R2' },
  { op: 'request', p: 'P1', r: 'R2' },
  { op: 'request', p: 'P2', r: 'R1' },
];
const afterP1 = request(SILBERSCHATZ, 1, [1, 0, 2]).trial!;

export const DL_SCENARIOS: DlScenario[] = [
  // Interactive: after the deadlock the learner runs detection and chooses a recovery.
  { id: 'deadlock', kind: 'rag', setup: TWO, script: [...DEADLOCK, { op: 'stall' }], interactive: true },
  { id: 'recovery', kind: 'rag', setup: TWO, script: [...DEADLOCK, { op: 'abort', p: 'P2' }, { op: 'finish', p: 'P1' }] },
  {
    id: 'preemption',
    kind: 'rag',
    setup: TWO,
    // Recovery by preemption: R2 is taken from P2, so P1 can finish; then P2 gets both and finishes.
    script: [...DEADLOCK, { op: 'preempt', p: 'P2', r: 'R2' }, { op: 'finish', p: 'P1' }, { op: 'finish', p: 'P2' }],
  },
  {
    id: 'cycle-no-deadlock',
    kind: 'rag',
    setup: { processes: ['P1', 'P2', 'P3', 'P4'], resources: [{ id: 'R1', instances: 2 }, { id: 'R2', instances: 2 }] },
    script: [
      { op: 'request', p: 'P2', r: 'R1' },
      { op: 'request', p: 'P3', r: 'R1' },
      { op: 'request', p: 'P1', r: 'R2' },
      { op: 'request', p: 'P4', r: 'R2' },
      { op: 'request', p: 'P1', r: 'R1' },
      { op: 'request', p: 'P3', r: 'R2' },
      { op: 'finish', p: 'P4' },
    ],
  },
  {
    id: 'prevention',
    kind: 'rag',
    setup: TWO,
    script: [
      { op: 'request', p: 'P1', r: 'R1' },
      { op: 'request', p: 'P2', r: 'R1' },
      { op: 'request', p: 'P1', r: 'R2' },
      { op: 'release', p: 'P1', r: 'R2' },
      { op: 'release', p: 'P1', r: 'R1' },
      { op: 'request', p: 'P2', r: 'R2' },
    ],
  },
  { id: 'banker-safety', kind: 'banker', state: SILBERSCHATZ },
  { id: 'banker-grant', kind: 'banker', state: SILBERSCHATZ, req: { i: 1, v: [1, 0, 2] } },
  { id: 'banker-wait', kind: 'banker', state: afterP1, req: { i: 4, v: [3, 3, 0] } },
  { id: 'banker-deny', kind: 'banker', state: afterP1, req: { i: 0, v: [0, 2, 0] } },
];

/** Steps of a Banker's scenario: (request →) safety check → result. */
export type BankerStep = { kind: 'request'; outcome: RequestOutcome; state: BankerState } | { kind: 'safety'; state: BankerState; s: SafetyStep } | { kind: 'outcome'; outcome: RequestOutcome; state: BankerState };

export function bankerSteps(sc: Extract<DlScenario, { kind: 'banker' }>): BankerStep[] {
  if (!sc.req) return safety(sc.state).map((s) => ({ kind: 'safety', state: sc.state, s }));
  const r = request(sc.state, sc.req.i, sc.req.v);
  const steps: BankerStep[] = [{ kind: 'request', outcome: r.outcome, state: sc.state }];
  if (r.trial) steps.push(...r.safetySteps.map((s) => ({ kind: 'safety' as const, state: r.trial!, s })));
  steps.push({ kind: 'outcome', outcome: r.outcome, state: r.outcome === 'granted' ? r.trial! : sc.state });
  return steps;
}

export const ragSteps = (sc: Extract<DlScenario, { kind: 'rag' }>): RagStep[] => runRag(sc.setup, sc.script);
