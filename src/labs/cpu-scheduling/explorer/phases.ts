import type { ExplorerStep } from './stepView';

export type PhaseOutcome = 'exit' | 'timer' | 'preempt' | 'renew' | 'idle' | 'block' | 'open';

/** One CPU turn: everything from a scheduler decision until the CPU is given up. */
export interface Phase {
  /** Index of the first step of the phase (in the explorer step list). */
  first: number;
  last: number;
  pid: string | null;
  start: number;
  end: number;
  outcome: PhaseOutcome;
  by?: string;
  /** Multi-core runs: the core this turn happened on. */
  cpu?: number;
}

/**
 * Groups the step list into phases for the left-hand step outline. A new
 * phase starts at every scheduler decision and at every idle period; arrivals
 * just before a decision belong to that decision's phase.
 */
export function buildPhases(steps: ExplorerStep[]): Phase[] {
  const phases: Phase[] = [];
  // One open phase per core (single CPU: core 0 only).
  const open = new Map<number, Phase>();
  let pendingFirst: number | null = null;
  const coreOf = (s: ExplorerStep) => ('data' in s && s.data.cpu !== undefined ? Number(s.data.cpu) : 0);

  steps.forEach((s, i) => {
    if (s.kind === 'intro' || s.kind === 'summary') return;
    const core = coreOf(s);
    const cur = open.get(core);
    if ((s.kind === 'arrival' || s.kind === 'wake') && (!cur || cur.outcome !== 'open')) {
      pendingFirst ??= i;
      return;
    }
    if (s.kind === 'select' || (s.kind === 'idle' && s.data.on === undefined)) {
      if (cur && cur.outcome === 'open') cur.last = (pendingFirst ?? i) - 1;
      const next: Phase = {
        first: pendingFirst ?? i,
        last: i,
        pid: s.kind === 'select' ? String(s.data.pid) : null,
        start: s.time,
        end: s.kind === 'idle' ? s.end! : s.time,
        outcome: s.kind === 'idle' ? 'idle' : 'open',
        ...('data' in s && s.data.cpu !== undefined ? { cpu: core } : {}),
      };
      pendingFirst = null;
      phases.push(next);
      open.set(core, next);
      return;
    }
    // Multi-core run step: extend every core's phase whose task is running on that core.
    if (s.kind === 'run' && s.data.on !== undefined) {
      String(s.data.on)
        .split('|')
        .forEach((pid, c) => {
          const ph = open.get(c);
          if (ph && ph.pid === pid) {
            ph.end = s.end!;
            ph.last = i;
          }
        });
      return;
    }
    if (!cur) return;
    cur.last = i;
    if (s.kind === 'run') cur.end = s.end!;
    if (s.kind === 'exit' && s.data.pid === cur.pid) cur.outcome = 'exit';
    if (s.kind === 'block' && s.data.pid === cur.pid) cur.outcome = 'block';
    if (s.kind === 'timer' && s.data.pid === cur.pid) cur.outcome = s.data.action === 'renew' ? 'renew' : 'timer';
    if (s.kind === 'preempt' && s.data.pid === cur.pid) {
      cur.outcome = 'preempt';
      cur.by = String(s.data.by);
    }
  });
  for (const ph of open.values()) if (ph.outcome === 'open' || ph === phases[phases.length - 1]) ph.last = Math.max(ph.last, steps.length - 2);
  return phases;
}

export const phaseOf = (phases: Phase[], index: number) => phases.findIndex((p) => index >= p.first && index <= p.last);
