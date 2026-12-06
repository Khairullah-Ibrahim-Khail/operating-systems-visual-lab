/**
 * Shared simulation contracts (CLAUDE.md §6).
 *
 * Engines are pure, deterministic functions: same input → same steps and
 * results. They never produce display text directly; they emit message keys
 * with parameters so the UI can render explanations in any language.
 */

/** A translatable message: a key under the UI messages plus parameters. */
export interface Msg {
  key: string;
  params?: Record<string, string | number>;
}

export const msg = (key: string, params?: Msg['params']): Msg => ({ key, params });

export interface ValidationIssue {
  /** Field name, e.g. `burst`. */
  field: string;
  /** Zero-based row for table inputs. */
  row?: number;
  message: Msg;
}

export type Validated<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] };

/** Answers to the five questions of CLAUDE.md §5.4 for one step. */
export interface StepExplanation {
  what: Msg[];
  why: Msg[];
  who: Msg;
  changed: Msg[];
  next: Msg[];
}

export interface SimEvent {
  time: number;
  kind: string;
  message: Msg;
}

export interface SimulationStep<S> {
  index: number;
  state: S;
  events: SimEvent[];
  explanation: StepExplanation;
}

export interface SimulationRun<S, R> {
  steps: SimulationStep<S>[];
  result: R;
}
