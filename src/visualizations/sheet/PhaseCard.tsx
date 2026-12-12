import type { ReactNode } from 'react';
import { PHASE_VARS, SheetCard, ValueRows } from './Card';

/**
 * Card A: the phase being shown. A big phase number and name, a one-word tag, a short plain
 * paragraph, the four phase tabs (click to jump), and live values from the engine state.
 */
export interface PhaseCardProps {
  letter?: string;
  title: string;
  phase: number;
  names: string[];
  tags: string[];
  body: ReactNode;
  /** Small notice above the body, e.g. "Page fault: the kernel takes over". */
  alert?: string;
  rows: Array<{ label: string; value: ReactNode; tone?: string }>;
  onPhase: (i: number) => void;
  /** Phases that do not happen in this story (e.g. no walk on a TLB hit). */
  skipped?: boolean[];
}

export function PhaseCard({ letter = 'A', title, phase, names, tags, body, alert, rows, onPhase, skipped = [] }: PhaseCardProps) {
  const color = PHASE_VARS[phase];
  return (
    <SheetCard letter={letter} title={title}>
      <div className="flex items-start gap-3">
        <div className="font-[Georgia,serif] text-[52px] font-semibold leading-none tabular-nums" style={{ color }} aria-hidden>
          {String(phase + 1).padStart(2, '0')}
        </div>
        <div className="pt-1">
          <h3 className="font-[Georgia,serif] text-[26px] font-semibold leading-tight text-ink">{names[phase]}</h3>
          <p className="text-[12px]" style={{ color }}>
            “{tags[phase]}”
          </p>
        </div>
      </div>
      {alert && (
        <p className="mt-3 rounded-sm border-l-[3px] bg-xbg px-2.5 py-1.5 text-[12.5px] font-semibold text-ink" style={{ borderColor: 'var(--ph3)' }} role="status">
          {alert}
        </p>
      )}
      <div className="mt-3 text-[13px] leading-relaxed text-ink" aria-live="polite">
        {body}
      </div>
      <div className="mt-3 grid grid-cols-4 overflow-hidden rounded-md border border-hair" role="tablist" aria-label={title}>
        {names.map((n, i) => {
          const on = i === phase;
          return (
            <button
              key={n}
              role="tab"
              aria-selected={on}
              disabled={skipped[i]}
              onClick={() => onPhase(i)}
              className={`flex items-center justify-center gap-1.5 border-r border-hair px-1 py-1.5 text-[11.5px] last:border-r-0 disabled:opacity-35 ${on ? 'bg-ink font-semibold text-panel' : 'text-ink hover:bg-hair/40'}`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PHASE_VARS[i] }} aria-hidden />
              <span className="truncate">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3">
        <ValueRows rows={rows} />
      </div>
    </SheetCard>
  );
}
