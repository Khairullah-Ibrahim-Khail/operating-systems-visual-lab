import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/I18nProvider';
import type { GanttSegment } from '@/simulations/cpu-scheduling/types';
import type { ProcessColorMap } from '../processes/processColors';

interface Props {
  segments: GanttSegment[];
  colors: ProcessColorMap;
  /** Total length of the schedule (axis end). */
  total: number;
  /** Show only what has happened up to this time; omit for the full chart. */
  upTo?: number;
  /** Arrival markers shown under the axis. */
  arrivals?: Array<{ pid: string; time: number }>;
  compact?: boolean;
  /** Stretch the time axis to the container's width. */
  fit?: boolean;
  title?: string;
  /** Click or drag on the chart to jump to a time. */
  onSeek?: (time: number) => void;
  /** Text shown while hovering a time (e.g. what happens then). */
  describe?: (time: number) => string;
  /** Work of the I/O device, drawn as a second, thinner row. */
  ioSegments?: GanttSegment[];
  /** Several rows (e.g. one per CPU core), each with a label; replaces `segments`. */
  rows?: Array<{ label: string; segments: GanttSegment[] }>;
}

/**
 * SVG Gantt chart. Width scales with schedule length (with a minimum unit
 * width) and scrolls horizontally on narrow screens. Segments are clipped to
 * `upTo`, so during playback the chart grows exactly as the engine's timeline.
 */
export function GanttChart({ segments, colors, total, upTo, arrivals = [], compact = false, fit = false, title, onSeek, describe, ioSegments, rows }: Props) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(0);
  useEffect(() => {
    if (!fit || !box.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setAvail(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [fit]);
  const lanes = rows ?? [{ label: '', segments }];
  const labelW = rows ? 40 : 0;
  const baseUnit = compact ? 14 : 30;
  const unit = fit && avail > 0 ? Math.max(baseUnit, (avail - 24 - labelW) / Math.max(total, 1)) : baseUnit;
  const barH = compact ? (lanes.length > 2 ? 18 : 24) : 40;
  const laneGap = 3;
  const padX = 12;
  const top = compact ? 4 : 8;
  const lanesH = lanes.length * barH + (lanes.length - 1) * laneGap;
  const hasIo = !!ioSegments && ioSegments.length > 0;
  const ioH = compact ? 10 : 16;
  const ioTop = top + lanesH + 3;
  const axisY = top + lanesH + (hasIo ? ioH + 3 : 0);
  const height = axisY + (compact ? 16 : arrivals.length ? 44 : 26);
  const width = padX * 2 + labelW + Math.max(total, 1) * unit;
  const now = upTo ?? total;
  const x = (time: number) => padX + labelW + time * unit;
  const tickEvery = total > 60 ? 10 : total > 30 ? 5 : total > 15 ? 2 : 1;

  const clip = (list: GanttSegment[]) => list.filter((s) => s.start < now).map((s) => ({ ...s, end: Math.min(s.end, now) }));

  const label = (s: GanttSegment) => (s.kind === 'run' ? s.pid! : s.kind === 'switch' ? 'CS' : '');

  // Scrubbing: click or drag to jump; hover to see what happens at that moment.
  const [hover, setHover] = useState<number | null>(null);
  const dragging = useRef(false);
  const timeAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) * width) / Math.max(r.width, 1);
    return Math.max(0, Math.min(total, (px - padX - labelW) / unit));
  };
  const interactive = !!onSeek;
  const svgHandlers = interactive
    ? {
        onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onSeek!(timeAt(e));
        },
        onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
          const tm = timeAt(e);
          setHover(tm);
          if (dragging.current) onSeek!(tm);
        },
        onPointerUp: () => (dragging.current = false),
        onPointerLeave: () => {
          setHover(null);
          dragging.current = false;
        },
      }
    : {};
  const hoverText = hover !== null && describe ? describe(hover) : null;

  return (
    <div ref={box} className="w-full overflow-x-auto" role="img" aria-label={title ?? t('lab.cpu.gantt')}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={`block min-w-full font-mono ${interactive ? 'cursor-pointer touch-none' : ''}`} {...svgHandlers}>
        {lanes.map((lane, li) => {
          const y0 = top + li * (barH + laneGap);
          return (
            <g key={`lane-${li}`}>
              {lane.label && (
                <text x={padX} y={y0 + barH / 2 + 4} fontSize={compact ? 10 : 12} fontWeight={700} fill="var(--ink)">
                  {lane.label}
                </text>
              )}
              {/* track */}
              <rect x={x(0)} y={y0} width={total * unit} height={barH} rx={4} fill="var(--surface-2)" stroke="var(--border)" />
              {clip(lane.segments).map((s, i) => {
                const w = (s.end - s.start) * unit;
                const c = s.pid ? colors[s.pid] : undefined;
                const fill = s.kind === 'run' ? c?.fill : s.kind === 'switch' ? 'var(--switch)' : 'transparent';
                return (
                  <g key={`${s.start}-${i}`}>
                    {s.kind === 'idle' ? (
                      <rect x={x(s.start)} y={y0} width={w} height={barH} fill="url(#idle-hatch)" stroke="var(--border)" />
                    ) : (
                      <rect x={x(s.start) + 0.5} y={y0 + 0.5} width={Math.max(w - 1, 0)} height={barH - 1} rx={3} fill={fill} opacity={s.kind === 'switch' ? 0.75 : 1} />
                    )}
                    {w >= (compact ? 14 : 22) && label(s) && (
                      <text x={x(s.start) + w / 2} y={y0 + barH / 2 + (compact ? 4 : 5)} textAnchor="middle" fontSize={compact ? 11 : 13} fontWeight={700} fill={s.kind === 'run' && c ? c.text : '#fff'}>
                        {label(s)}
                      </text>
                    )}
                    {s.kind === 'idle' && w >= 34 && !compact && (
                      <text x={x(s.start) + w / 2} y={y0 + barH / 2 + 4} textAnchor="middle" fontSize={11} fill="var(--muted)">
                        {t('lab.cpu.idle')}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* I/O device row */}
        {hasIo && (
          <g>
            <rect x={x(0)} y={ioTop} width={total * unit} height={ioH} rx={2} fill="var(--surface-2)" stroke="var(--border)" />
            {ioSegments!
              .filter((g) => g.start < now)
              .map((g, i) => {
                const end = Math.min(g.end, now);
                const w = (end - g.start) * unit;
                return (
                  <g key={`io-${i}`}>
                    <rect x={x(g.start) + 0.5} y={ioTop + 0.5} width={Math.max(w - 1, 0)} height={ioH - 1} rx={2} fill={g.pid ? colors[g.pid]?.fill : 'var(--idle)'} stroke="#0891b2" strokeWidth={1} />
                    {w >= 18 && (
                      <text x={x(g.start) + w / 2} y={ioTop + ioH / 2 + 3} textAnchor="middle" fontSize={compact ? 8 : 10} fontWeight={700} fill={g.pid ? colors[g.pid]?.text : '#fff'}>
                        {g.pid}
                      </text>
                    )}
                  </g>
                );
              })}
            <text x={rows ? padX : 2} y={ioTop + ioH / 2 + 3} fontSize={compact ? 7 : 9} fill="#0891b2" fontWeight={700}>
              I/O
            </text>
          </g>
        )}

        {/* axis ticks */}
        {Array.from({ length: Math.floor(total / tickEvery) + 1 }, (_, i) => i * tickEvery).map((tm) => (
          <g key={tm}>
            <line x1={x(tm)} x2={x(tm)} y1={axisY} y2={axisY + 4} stroke="var(--muted)" />
            <text x={x(tm)} y={axisY + (compact ? 13 : 16)} textAnchor="middle" fontSize={compact ? 9 : 11} fill="var(--muted)">
              {tm}
            </text>
          </g>
        ))}
        {total % tickEvery !== 0 && (
          <text x={x(total)} y={axisY + (compact ? 13 : 16)} textAnchor="middle" fontSize={compact ? 9 : 11} fill="var(--muted)">
            {total}
          </text>
        )}

        {/* arrival markers */}
        {!compact &&
          arrivals.map((a, i) => (
            <g key={`${a.pid}-${i}`} transform={`translate(${x(a.time)}, ${axisY + 22})`}>
              <path d="M0 0 L-4 7 L4 7 Z" fill={colors[a.pid]?.fill} />
              <text y={18} textAnchor="middle" fontSize={9} fill="var(--muted)">
                {a.pid}
              </text>
            </g>
          ))}

        {/* current time cursor */}
        {upTo !== undefined && upTo < total && (
          <g>
            <line x1={x(now)} x2={x(now)} y1={top - 4} y2={axisY + 4} stroke="var(--active)" strokeWidth={2} />
            <circle cx={x(now)} cy={top - 4} r={3} fill="var(--active)" />
          </g>
        )}

        {/* hover readout */}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={top - 2} y2={axisY + 2} stroke="var(--ink)" strokeDasharray="3 2" strokeWidth={1} />
            {hoverText && (
              <g transform={`translate(${Math.min(x(hover) + 6, width - 230)}, ${top + 1})`}>
                <rect width={Math.min(224, hoverText.length * 6.2 + 12)} height={barH - 2} fill="var(--panel)" stroke="var(--hair)" />
                <text x={6} y={barH / 2 + 3} fontSize={10.5} fill="var(--ink)">
                  {hoverText}
                </text>
              </g>
            )}
          </g>
        )}

        <defs>
          <pattern id="idle-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--idle)" strokeWidth="1.5" opacity="0.6" />
          </pattern>
        </defs>
      </svg>
    </div>
  );
}
