/**
 * A small instrument chart: one curve of a formula and live dots showing where the current run
 * sits on it. Every point comes from the caller (the engine or a formula), never invented here.
 */
export interface LiveChartProps {
  title: string;
  xLabel: string;
  yLabel: string;
  /** Curve points in data units. */
  curve: Array<[number, number]>;
  dots: Array<{ x: number; y: number; label: string; color: string }>;
  xDomain: [number, number];
  yDomain: [number, number];
  xTicks: Array<{ v: number; label: string }>;
  yTicks: Array<{ v: number; label: string }>;
  curveLabel: string;
}

export function LiveChart({ title, xLabel, yLabel, curve, dots, xDomain, yDomain, xTicks, yTicks, curveLabel }: LiveChartProps) {
  const W = 260;
  const H = 150;
  const L = 34;
  const R = 10;
  const T = 14;
  const B = 26;
  const sx = (x: number) => L + ((x - xDomain[0]) / (xDomain[1] - xDomain[0])) * (W - L - R);
  const sy = (y: number) => H - B - ((Math.min(yDomain[1], Math.max(yDomain[0], y)) - yDomain[0]) / (yDomain[1] - yDomain[0])) * (H - T - B);
  const d = curve.map(([x, y], i) => `${i ? 'L' : 'M'} ${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`).join(' ');
  const last = curve[Math.floor(curve.length * 0.25)];
  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-[12px] font-semibold text-ink">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={title}>
        {yTicks.map((t) => (
          <g key={t.label}>
            <line x1={L} x2={W - R} y1={sy(t.v)} y2={sy(t.v)} stroke="var(--hair)" strokeWidth={0.8} />
            <text x={L - 4} y={sy(t.v)} fontSize={8.5} fill="var(--ink-soft)" textAnchor="end" dominantBaseline="middle">
              {t.label}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t.label} x={sx(t.v)} y={H - B + 12} fontSize={8.5} fill="var(--ink-soft)" textAnchor="middle">
            {t.label}
          </text>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--ink)" strokeWidth={1} />
        <line x1={L} x2={L} y1={T} y2={H - B} stroke="var(--ink)" strokeWidth={1} />
        <path d={d} fill="none" stroke="var(--ink)" strokeWidth={1.4} strokeDasharray="4 3" />
        {last && (
          <text x={sx(last[0]) + 4} y={sy(last[1]) - 6} fontSize={8.5} fill="var(--ink-soft)">
            {curveLabel}
          </text>
        )}
        {dots.map((p) => (
          <g key={p.label} style={{ transition: 'transform 400ms ease' }}>
            <circle cx={sx(p.x)} cy={sy(p.y)} r={4.5} fill="var(--panel)" stroke={p.color} strokeWidth={2} />
            <text x={sx(p.x) - 7} y={sy(p.y) - 8} fontSize={8.5} fill={p.color} textAnchor="end" fontWeight={600}>
              {p.label}
            </text>
          </g>
        ))}
        <text x={(L + W - R) / 2} y={H - 2} fontSize={8.5} fill="var(--ink-soft)" textAnchor="middle">
          {xLabel}
        </text>
        <text x={8} y={(T + H - B) / 2} fontSize={8.5} fill="var(--ink-soft)" textAnchor="middle" transform={`rotate(-90 8 ${(T + H - B) / 2})`}>
          {yLabel}
        </text>
      </svg>
    </figure>
  );
}
