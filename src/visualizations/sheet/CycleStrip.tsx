import { PHASE_VARS } from './Card';

/**
 * Card C: the four phases of the current story as one bar. Widths are true time proportions,
 * except that a phase too short to see is widened to a minimum (the caption must say so).
 */
export interface CycleStripProps {
  rowLabel: string;
  phases: Array<{ name: string; ns: number }>;
  /** Current phase index (0–3) and progress inside it (0–1). */
  phase: number;
  progress: number;
  legend: string[];
  caption: string;
  /** Text after the bar, e.g. "Total 81.5 µs". */
  totalText?: string;
  /** Phases this run did not do at all (e.g. the walk after a TLB hit), and the word shown for them. */
  skipped?: boolean[];
  skippedText?: string;
  minShare?: number;
}

export function CycleStrip({ rowLabel, phases, phase, progress, legend, caption, totalText, skipped, skippedText = '—', minShare = 0.1 }: CycleStripProps) {
  const total = phases.reduce((t, p) => t + p.ns, 0) || 1;
  const raw = phases.map((p) => p.ns / total);
  const widened = raw.map((s) => Math.max(minShare, s));
  const sum = widened.reduce((a, b) => a + b, 0);
  const share = widened.map((s) => s / sum);
  const startOf = (i: number) => share.slice(0, i).reduce((a, b) => a + b, 0);
  const head = startOf(phase) + share[phase] * Math.min(1, Math.max(0, progress));
  return (
    <div>
      <div className="-mt-[34px] mb-3 ml-auto flex w-fit flex-wrap items-center justify-end gap-x-4 gap-y-1 text-[12px] text-ink">
        {legend.map((l, i) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-3.5 rounded-[2px]" style={{ background: PHASE_VARS[i] }} aria-hidden />
            {l}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span className="w-12 shrink-0 text-[11px] font-semibold tracking-[0.1em] text-ink">{rowLabel}</span>
        <div className="relative h-9 flex-1">
          <div className="absolute inset-0 flex overflow-hidden rounded-[3px]">
            {phases.map((p, i) => (
              <div
                key={p.name}
                className="flex min-w-0 flex-col justify-center overflow-hidden border-r border-panel px-1.5 leading-tight text-white last:border-r-0"
                style={{
                  width: `${share[i] * 100}%`,
                  background: skipped?.[i] ? `repeating-linear-gradient(135deg, ${PHASE_VARS[i]} 0 4px, transparent 4px 9px)` : PHASE_VARS[i],
                  opacity: skipped?.[i] ? 0.45 : i === phase ? 1 : 0.55,
                  transition: 'width 400ms ease, opacity 300ms',
                }}
                title={`${p.name}: ${formatNs(p.ns)}`}
              >
                <span className="truncate text-[10px] font-bold tracking-[0.08em]">{p.name}</span>
                <span className="truncate text-[11px] tabular-nums">{skipped?.[i] ? skippedText : formatNs(p.ns)}</span>
              </div>
            ))}
          </div>
          <div className="absolute -top-1.5 bottom-[-6px] w-0.5 bg-ink" style={{ left: `${head * 100}%`, transition: 'left 300ms ease' }} aria-hidden>
            <span className="absolute -left-[5px] -top-1 block h-0 w-0 border-x-[6px] border-t-[7px] border-x-transparent border-t-ink" />
          </div>
        </div>
        {totalText && <span className="shrink-0 text-[12px] font-semibold tabular-nums text-ink">{totalText}</span>}
      </div>
      <p className="mt-2 text-[12px] leading-snug text-ink-soft">{caption}</p>
    </div>
  );
}

/** 0.25 ns, 62.5 ns, 1.2 µs, 80 µs, 3.4 ms. */
export function formatNs(ns: number): string {
  if (ns < 10) return `${+ns.toFixed(2)} ns`;
  if (ns < 1000) return `${+ns.toFixed(1)} ns`;
  if (ns < 1e6) return `${+(ns / 1000).toFixed(ns < 1e4 ? 2 : 1)} µs`;
  return `${+(ns / 1e6).toFixed(2)} ms`;
}
