/**
 * A dial gauge, like an instrument on a test bench. Values may span many orders of magnitude
 * (1 ns to 100 µs), so the scale can be logarithmic.
 */
export interface GaugeProps {
  value: number;
  min: number;
  max: number;
  ticks: Array<{ v: number; label: string }>;
  /** Formatted value shown under the needle, and its unit. */
  display: string;
  unit: string;
  caption: string;
  log?: boolean;
  /** Values above this are drawn in the warning colour. */
  warnFrom?: number;
}

const START = (-210 * Math.PI) / 180;
const SWEEP = (240 * Math.PI) / 180;

export function Gauge({ value, min, max, ticks, display, unit, caption, log, warnFrom }: GaugeProps) {
  const f = (v: number) => {
    const c = Math.min(max, Math.max(min, v));
    return log ? (Math.log10(c) - Math.log10(min)) / (Math.log10(max) - Math.log10(min)) : (c - min) / (max - min);
  };
  const cx = 110;
  const cy = 100;
  const r = 78;
  const at = (u: number, rr: number) => {
    const a = START + SWEEP * u;
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)] as const;
  };
  const arc = (u0: number, u1: number, rr: number) => {
    const [x0, y0] = at(u0, rr);
    const [x1, y1] = at(u1, rr);
    return `M ${x0} ${y0} A ${rr} ${rr} 0 ${SWEEP * (u1 - u0) > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const u = f(value);
  const [nx, ny] = at(u, r - 12);
  const minor = Array.from({ length: 41 }, (_, i) => i / 40);
  return (
    <figure className="m-0">
      <svg viewBox="0 0 220 150" className="mx-auto block w-full max-w-[260px]" role="img" aria-label={`${caption}: ${display} ${unit}`}>
        <path d={arc(0, 1, r)} fill="none" stroke="var(--ink)" strokeWidth={1.4} />
        {warnFrom !== undefined && <path d={arc(f(warnFrom), 1, r - 3)} fill="none" stroke="var(--ph3)" strokeWidth={5} />}
        {minor.map((m) => {
          const [x0, y0] = at(m, r);
          const [x1, y1] = at(m, r - 5);
          return <line key={m} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--ink)" strokeWidth={0.6} />;
        })}
        {ticks.map((t) => {
          const m = f(t.v);
          const [x0, y0] = at(m, r);
          const [x1, y1] = at(m, r - 11);
          const [lx, ly] = at(m, r - 22);
          return (
            <g key={t.label}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--ink)" strokeWidth={1.4} />
              <text x={lx} y={ly} fontSize={9} fill="var(--ink)" textAnchor="middle" dominantBaseline="middle">
                {t.label}
              </text>
            </g>
          );
        })}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--ph3)" strokeWidth={2} strokeLinecap="round" style={{ transition: 'all 400ms ease' }} />
        <circle cx={cx} cy={cy} r={5} fill="var(--panel)" stroke="var(--ink)" strokeWidth={1.4} />
        <text x={cx} y={cy + 30} fontSize={22} fontWeight={600} fill="var(--ink)" textAnchor="middle">
          {display}
          <tspan fontSize={10} dx={4}>
            {unit}
          </tspan>
        </text>
      </svg>
      <figcaption className="-mt-1 text-center text-[11px] tracking-[0.12em] text-ink-soft">{caption}</figcaption>
    </figure>
  );
}
