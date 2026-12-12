import type { ReactNode } from 'react';

/** Phase colours, defined as theme tokens in styles/index.css. */
export const PHASE_VARS = ['var(--ph1)', 'var(--ph2)', 'var(--ph3)', 'var(--ph4)'] as const;

/** A lettered card of a lab sheet (A: the phase, B: instruments, C: the cycle). */
export function SheetCard({ letter, title, children, className = '' }: { letter: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-md border border-hair bg-panel p-4 shadow-[0_1px_2px_rgba(15,27,45,0.06)] ${className}`} aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-ink">
        <span className="grid h-5 w-5 place-items-center rounded-sm bg-ink text-[11px] text-panel" aria-hidden>
          {letter}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Rows of live values: label on the left, value on the right. */
export function ValueRows({ rows }: { rows: Array<{ label: string; value: ReactNode; tone?: string }> }) {
  return (
    <dl className="divide-y divide-hair text-[13px]">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-ink-soft">{r.label}</dt>
          <dd className="text-right font-semibold text-ink" style={r.tone ? { color: r.tone } : undefined}>
            {r.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A checkbox chip for the layer toggles in the top bar. */
export function LayerToggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-[13px] text-ink">
      <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--ink)]" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Segmented choice (speed presets, OS switch). */
export function Segmented<T extends string | number>({ options, value, onChange, label }: { options: Array<{ value: T; label: string }>; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded-md border border-hair">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex-1 px-2 py-1.5 text-[12px] font-semibold transition-colors ${on ? 'bg-ink text-panel' : 'text-ink hover:bg-hair/40'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
