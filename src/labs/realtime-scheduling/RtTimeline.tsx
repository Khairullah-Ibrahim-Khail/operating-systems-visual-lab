import { useEffect, useRef, useState } from 'react';
import type { RtRun, RtTask } from '@/simulations/realtime/engine';
import type { ProcessColorMap } from '@/visualizations/processes/processColors';

/**
 * Real-time schedule as a timeline: one row per task with its releases (↑), deadlines (↓),
 * executed jobs and deadline misses (✕), plus a CPU row. Releases and deadlines of a periodic
 * task are known in advance and drawn for the whole hyperperiod; execution fills in up to `now`.
 */
export function RtTimeline({ tasks, run, now, colors, focusTask, onSeek, labels, minRow = 42 }: {
  tasks: RtTask[];
  run: RtRun;
  now: number;
  colors: ProcessColorMap;
  focusTask: string | null;
  onSeek: (t: number) => void;
  labels: { cpu: string; idle: string; release: string; deadline: string; miss: string };
  /** Smallest row height in px (a compact card can pass less). */
  minRow?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [h, setH] = useState(300);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      setW(e.contentRect.width);
      setH(e.contentRect.height);
    });
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const H = run.horizon;
  const labelW = 54;
  const padR = 14;
  const unit = Math.max(4, (w - labelW - padR) / H);
  const rows = [...tasks.map((t) => t.id), '__cpu'];
  const top = 10;
  // Rows share the panel's height (within limits), so the timeline fills its area.
  const rowH = Math.max(minRow, Math.min(84, (h - top - 30) / rows.length));
  const barH = Math.min(28, rowH * 0.45);
  const height = top + rows.length * rowH + 26;
  const x = (t: number) => labelW + t * unit;
  const rowY = (i: number) => top + i * rowH;
  const tickEvery = H > 120 ? 20 : H > 60 ? 10 : H > 24 ? 5 : H > 12 ? 2 : 1;

  const seek = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) * (labelW + H * unit + padR)) / r.width;
    onSeek(Math.max(0, Math.min(H, (px - labelW) / unit)));
  };

  return (
    <div ref={box} className="h-full w-full overflow-auto">
      <svg width="100%" height={height} viewBox={`0 0 ${labelW + H * unit + padR} ${height}`} className="block cursor-pointer select-none font-mono" onPointerDown={seek} role="img" aria-label="Real-time schedule">
        <defs>
          <pattern id="rt-idle" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--idle)" strokeWidth="1.5" opacity="0.55" />
          </pattern>
        </defs>
        {rows.map((id, i) => {
          const y = rowY(i);
          const isCpu = id === '__cpu';
          const dim = focusTask && !isCpu && focusTask !== id;
          return (
            <g key={id} opacity={dim ? 0.45 : 1}>
              <text x={6} y={y + rowH / 2 + 4} fontSize={12} fontWeight={700} fill="var(--ink)">
                {isCpu ? labels.cpu : id}
              </text>
              <line x1={x(0)} x2={x(H)} y1={y + rowH - 8} y2={y + rowH - 8} stroke="var(--hair)" />
              {/* Executed jobs (CPU row: everything) */}
              {run.segments
                .filter((s) => s.start < now && (isCpu || s.task === id))
                .map((s, k) => {
                  const end = Math.min(s.end, now);
                  const sx = x(s.start);
                  const sw = (end - s.start) * unit;
                  const fill = s.task ? colors[s.task]?.fill : undefined;
                  return s.task ? (
                    <g key={k}>
                      <rect x={sx + 0.5} y={y + rowH - 8 - barH} width={Math.max(sw - 1, 0)} height={barH} rx={2} fill={fill} />
                      {sw >= 26 && (
                        <text x={sx + sw / 2} y={y + rowH - 8 - barH / 2 + 4} textAnchor="middle" fontSize={10} fontWeight={700} fill={colors[s.task]?.text ?? '#111'}>
                          {isCpu ? `${s.task}#${s.k}` : `#${s.k}`}
                        </text>
                      )}
                    </g>
                  ) : isCpu ? (
                    <rect key={k} x={sx} y={y + rowH - 8 - barH} width={sw} height={barH} fill="url(#rt-idle)" />
                  ) : null;
                })}
              {/* Releases (↑) and deadlines (↓) of this task, over the whole hyperperiod */}
              {!isCpu &&
                run.releases
                  .filter((r) => r.task === id)
                  .map((r) => (
                    <g key={`r${r.k}`} opacity={r.time <= now ? 1 : 0.35}>
                      <line x1={x(r.time)} x2={x(r.time)} y1={y + rowH - 8} y2={y + 6} stroke="var(--ink)" strokeWidth={1.4} />
                      <path d={`M${x(r.time) - 4} ${y + 12} L${x(r.time)} ${y + 5} L${x(r.time) + 4} ${y + 12} Z`} fill="var(--ink)">
                        <title>{`${labels.release} ${id}#${r.k} · t = ${r.time}`}</title>
                      </path>
                    </g>
                  ))}
              {!isCpu &&
                run.deadlines
                  .filter((d) => d.task === id && d.time <= H)
                  .map((d) => {
                    const missed = run.misses.some((m) => m.task === id && m.k === d.k && m.time <= now);
                    return (
                      <g key={`d${d.k}`} opacity={d.time <= now ? 1 : 0.35}>
                        <line x1={x(d.time)} x2={x(d.time)} y1={y + 4} y2={y + rowH - 8} stroke={missed ? 'var(--danger)' : 'var(--ink-soft)'} strokeWidth={1.2} strokeDasharray="3 2" />
                        <path d={`M${x(d.time) - 4} ${y + rowH - 15} L${x(d.time)} ${y + rowH - 8} L${x(d.time) + 4} ${y + rowH - 15} Z`} fill={missed ? 'var(--danger)' : 'var(--ink-soft)'}>
                          <title>{`${labels.deadline} ${id}#${d.k} · t = ${d.time}`}</title>
                        </path>
                        {missed && (
                          <text x={x(d.time)} y={y + 14} textAnchor="middle" fontSize={14} fontWeight={800} fill="var(--danger)">
                            ✕<title>{`${labels.miss} ${id}#${d.k}`}</title>
                          </text>
                        )}
                      </g>
                    );
                  })}
            </g>
          );
        })}
        {/* Axis */}
        {Array.from({ length: Math.floor(H / tickEvery) + 1 }, (_, i) => i * tickEvery).map((tm) => (
          <g key={tm}>
            <line x1={x(tm)} x2={x(tm)} y1={height - 24} y2={height - 20} stroke="var(--muted)" />
            <text x={x(tm)} y={height - 8} textAnchor="middle" fontSize={10} fill="var(--muted)">
              {tm}
            </text>
          </g>
        ))}
        {/* Current time */}
        {now < H && <line x1={x(now)} x2={x(now)} y1={top - 6} y2={height - 20} stroke="var(--active)" strokeWidth={2} />}
      </svg>
    </div>
  );
}
