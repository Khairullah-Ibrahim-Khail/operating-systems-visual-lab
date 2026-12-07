import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import type { CpuResult } from "@/simulations/cpu-scheduling/types";
import { processHue } from "@/visualizations/processes/processColors";

export const METRICS = [
  "arrival",
  "burst",
  "completion",
  "turnaround",
  "waiting",
  "response",
  "utilization",
  "throughput",
  "latency",
] as const;
export type Metric = (typeof METRICS)[number];

/**
 * Scheduling criteria drawn on the schedule itself: one row per process with its arrival,
 * CPU bursts, I/O, waiting gaps, first run and completion; a bracket shows the selected measure
 * and its formula. Everything is cut at the current time, so the values build up as it plays.
 */
export function MetricsView({
  result,
  time,
  metric,
  onMetric,
}: {
  result: CpuResult;
  time: number;
  metric: Metric;
  onMetric: (m: Metric) => void;
}) {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`explorer.metrics.${key}` as MessageKey, p);
  const procs = result.processes;
  const ids = procs.map((p) => p.id);
  const end = Math.max(result.makespan, 1);
  const W = 860;
  const L = 70;
  const R = 20;
  const ROW = 42;
  const top = 56;
  const H = top + procs.length * ROW + 70;
  const x = (v: number) => L + (Math.min(v, end) / end) * (W - L - R);
  const now = Math.min(time, end);
  const col = (id: string) =>
    `hsl(${processHue(Math.max(0, ids.indexOf(id)))} 58% 72%)`;
  const runs = result.gantt.filter((g) => g.kind === "run" && g.start < now);
  const ios = result.ioGantt.filter((g) => g.start < now);
  const clip = (a: number, b: number) =>
    [Math.max(0, a), Math.min(b, now)] as const;
  // Busy / idle up to now.
  const first = result.firstArrival;
  const busyNow = result.gantt
    .filter((g) => g.kind !== "idle" && g.start < now)
    .reduce((n, g) => n + Math.min(g.end, now) - g.start, 0);
  const spanNow = Math.max(0, now - first);
  const doneNow = procs.filter((p) => p.completion <= now);
  const val = (id: string) => {
    const p = procs.find((q) => q.id === id)!;
    if (metric === "arrival") return p.arrival;
    if (metric === "burst") return p.burst;
    if (metric === "completion") return p.completion;
    if (metric === "turnaround") return p.turnaround;
    if (metric === "waiting") return p.waiting;
    if (metric === "response") return p.response;
    return null;
  };
  const known = (id: string) => {
    const p = procs.find((q) => q.id === id)!;
    if (metric === "arrival" || metric === "burst") return p.arrival <= now;
    if (metric === "response") return p.firstRun <= now;
    return p.completion <= now;
  };
  const shown = procs.filter((p) => known(p.id) && val(p.id) !== null);
  const avg = shown.length
    ? shown.reduce((n, p) => n + (val(p.id) as number), 0) / shown.length
    : null;
  const bracket = (y: number, a: number, b: number, label: string) => (
    <g>
      <path
        d={`M${x(a)},${y - 4} V${y} H${x(b)} V${y - 4}`}
        fill="none"
        stroke="var(--play)"
        strokeWidth={1.8}
      />
      <text
        x={(x(a) + x(b)) / 2}
        y={y + 12}
        textAnchor="middle"
        fontSize={10.5}
        fontWeight={700}
        fill="var(--play)"
      >
        {label}
      </text>
    </g>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto p-3 pt-[6.3rem]">
      <div
        className="flex flex-wrap gap-1"
        role="radiogroup"
        aria-label={k("pick")}
      >
        {METRICS.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={metric === m}
            onClick={() => onMetric(m)}
            className={`border px-2 py-1 text-[11px] font-bold uppercase tracking-[0.06em] ${metric === m ? "border-active bg-play text-white" : "border-hair text-ink hover:bg-xbg"}`}
          >
            {k(`name.${m}`)}
          </button>
        ))}
      </div>
      <div className="text-[12.5px] text-ink">
        <b>{k(`name.${metric}`)}</b> — {k(`def.${metric}`)}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="min-w-[36rem] flex-1"
          role="img"
          aria-label={k(`name.${metric}`)}
        >
          <defs>
            <pattern
              id="mio"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="#0891b2"
                strokeWidth="2"
              />
            </pattern>
            <pattern
              id="midle"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="#dc2626"
                strokeWidth="1.5"
                opacity="0.6"
              />
            </pattern>
          </defs>
          {/* CPU row: busy vs idle */}
          <text
            x={L - 8}
            y={24}
            textAnchor="end"
            fontSize={11}
            fontWeight={700}
            fill="var(--ink)"
          >
            CPU
          </text>
          {result.gantt
            .filter((g) => g.start < now)
            .map((g, i) => {
              const [a, b] = clip(g.start, g.end);
              return (
                <rect
                  key={i}
                  x={x(a)}
                  y={14}
                  width={Math.max(0.5, x(b) - x(a))}
                  height={16}
                  fill={
                    g.kind === "idle"
                      ? "url(#midle)"
                      : g.kind === "switch"
                        ? "var(--ink-soft)"
                        : g.pid
                          ? col(g.pid)
                          : "var(--hair)"
                  }
                  stroke={
                    (metric === "utilization" && g.kind === "idle") ||
                    (metric === "latency" && g.kind === "switch")
                      ? g.kind === "switch"
                        ? "var(--play)"
                        : "#dc2626"
                      : "none"
                  }
                  strokeWidth={
                    metric === "latency" && g.kind === "switch" ? 2.5 : 1
                  }
                />
              );
            })}
          {metric === "utilization" &&
            spanNow > 0 &&
            bracket(
              44,
              first,
              now,
              k("utilNow", {
                b: Math.round(busyNow * 10) / 10,
                s: Math.round(spanNow * 10) / 10,
                u: Math.round((busyNow / spanNow) * 100),
              }),
            )}
          {/* Process rows */}
          {procs.map((p, i) => {
            const y = top + i * ROW;
            if (p.arrival > now) {
              return (
                <text
                  key={p.id}
                  x={L - 8}
                  y={y + 14}
                  textAnchor="end"
                  fontSize={11}
                  fill="var(--ink-soft)"
                >
                  {p.id}
                </text>
              );
            }
            const lifeEnd = Math.min(p.completion, now);
            const mine = runs.filter((g) => g.pid === p.id);
            const myIo = ios.filter((g) => g.pid === p.id);
            // Waiting = alive, not running and not in I/O.
            const busy = [...mine, ...myIo]
              .map((g) => clip(g.start, g.end))
              .sort((a, b) => a[0] - b[0]);
            const gaps: Array<[number, number]> = [];
            let c = p.arrival;
            for (const [a, b] of busy) {
              if (a > c) gaps.push([c, Math.min(a, lifeEnd)]);
              c = Math.max(c, b);
            }
            if (c < lifeEnd) gaps.push([c, lifeEnd]);
            const hot = metric !== "utilization" && metric !== "throughput";
            return (
              <g key={p.id}>
                <text
                  x={L - 8}
                  y={y + 14}
                  textAnchor="end"
                  fontSize={11}
                  fontWeight={700}
                  fill="var(--ink)"
                >
                  {p.id}
                </text>
                <line
                  x1={x(p.arrival)}
                  x2={x(lifeEnd)}
                  y1={y + 10}
                  y2={y + 10}
                  stroke="var(--hair)"
                  strokeWidth={1}
                />
                {gaps.map(([a, b], j) => (
                  <rect
                    key={`g${j}`}
                    x={x(a)}
                    y={y + 7}
                    width={Math.max(0.5, x(b) - x(a))}
                    height={6}
                    fill="#d97706"
                    opacity={metric === "waiting" ? 0.9 : 0.35}
                  />
                ))}
                {mine.map((g, j) => {
                  const [a, b] = clip(g.start, g.end);
                  return (
                    <rect
                      key={`r${j}`}
                      x={x(a)}
                      y={y + 2}
                      width={Math.max(0.5, x(b) - x(a))}
                      height={16}
                      fill={col(p.id)}
                      stroke={metric === "burst" ? "var(--play)" : "none"}
                      strokeWidth={1.5}
                    />
                  );
                })}
                {myIo.map((g, j) => {
                  const [a, b] = clip(g.start, g.end);
                  return (
                    <rect
                      key={`i${j}`}
                      x={x(a)}
                      y={y + 4}
                      width={Math.max(0.5, x(b) - x(a))}
                      height={12}
                      fill="url(#mio)"
                    />
                  );
                })}
                <path
                  d={`M${x(p.arrival) - 5},${y - 3} h10 l-5,7 z`}
                  fill={
                    metric === "arrival" ? "var(--play)" : "var(--ink-soft)"
                  }
                />
                {p.firstRun <= now && (
                  <line
                    x1={x(p.firstRun)}
                    x2={x(p.firstRun)}
                    y1={y}
                    y2={y + 20}
                    stroke={
                      metric === "response" ? "var(--play)" : "var(--ink)"
                    }
                    strokeWidth={metric === "response" ? 2.5 : 1}
                  />
                )}
                {p.completion <= now && (
                  <circle
                    cx={x(p.completion)}
                    cy={y + 10}
                    r={4.5}
                    fill={
                      metric === "completion" ? "var(--play)" : "var(--ink)"
                    }
                  />
                )}
                {hot &&
                  metric === "turnaround" &&
                  p.completion <= now &&
                  bracket(
                    y + 26,
                    p.arrival,
                    p.completion,
                    `${p.completion} − ${p.arrival} = ${p.turnaround}`,
                  )}
                {hot &&
                  metric === "response" &&
                  p.firstRun <= now &&
                  bracket(
                    y + 26,
                    p.arrival,
                    p.firstRun,
                    `${p.firstRun} − ${p.arrival} = ${p.response}`,
                  )}
                {hot && metric === "waiting" && p.completion <= now && (
                  <text
                    x={x(p.completion) + 8}
                    y={y + 14}
                    fontSize={10.5}
                    fontWeight={700}
                    fill="#b45309"
                  >
                    {k("waitSum", { n: p.waiting })}
                  </text>
                )}
                {hot && metric === "burst" && p.arrival <= now && (
                  <text
                    x={x(lifeEnd) + 8}
                    y={y + 14}
                    fontSize={10.5}
                    fontWeight={700}
                    fill="var(--play)"
                  >
                    {k("burstSum", { n: p.burst })}
                  </text>
                )}
              </g>
            );
          })}
          {/* Throughput: completions so far on the time axis */}
          {metric === "throughput" &&
            doneNow.map((p, i) => (
              <g key={p.id}>
                <line
                  x1={x(p.completion)}
                  x2={x(p.completion)}
                  y1={top - 6}
                  y2={H - 46}
                  stroke="var(--play)"
                  strokeDasharray="3 3"
                />
                <text
                  x={x(p.completion)}
                  y={H - 34}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="var(--play)"
                >
                  {i + 1}
                </text>
              </g>
            ))}
          {/* Time axis and the current time */}
          {Array.from({ length: Math.min(12, end) + 1 }, (_, i) =>
            Math.round((i * end) / Math.min(12, end)),
          ).map((v) => (
            <text
              key={v}
              x={x(v)}
              y={H - 18}
              textAnchor="middle"
              fontSize={10}
              fill="var(--ink-soft)"
            >
              {v}
            </text>
          ))}
          <line
            x1={x(now)}
            x2={x(now)}
            y1={8}
            y2={H - 26}
            stroke="var(--play)"
            strokeWidth={1.2}
          />
          <text
            x={x(now)}
            y={H - 4}
            textAnchor="middle"
            fontSize={10.5}
            fontWeight={700}
            fill="var(--play)"
          >
            t = {now}
          </text>
        </svg>
        <div className="w-56 shrink-0 text-[12px]">
          {metric === "latency" ? (
            <div className="space-y-1 border border-hair p-2">
              <div className="font-bold text-ink">{k("name.latency")}</div>
              {(() => {
                const sw = result.gantt.filter(
                  (g) => g.kind === "switch" && g.start < now,
                );
                const lost = sw.reduce(
                  (n, g) => n + Math.min(g.end, now) - g.start,
                  0,
                );
                const each = sw.length
                  ? Math.round((sw[0].end - sw[0].start) * 100) / 100
                  : 0;
                return (
                  <>
                    <div className="font-mono text-ink">
                      {k("latVal", {
                        n: sw.length,
                        each,
                        lost: Math.round(lost * 100) / 100,
                      })}
                    </div>
                    <div className="font-mono text-ink">
                      {k("latShare", {
                        p: spanNow
                          ? Math.round((lost / spanNow) * 1000) / 10
                          : 0,
                      })}
                    </div>
                    {sw.length === 0 && (
                      <div className="text-ink-soft">{k("latNone")}</div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : metric === "utilization" || metric === "throughput" ? (
            <div className="space-y-1 border border-hair p-2">
              <div className="font-bold text-ink">{k(`name.${metric}`)}</div>
              <div className="font-mono text-ink">
                {metric === "utilization"
                  ? k("utilVal", {
                      b: Math.round(busyNow * 10) / 10,
                      s: Math.round(spanNow * 10) / 10,
                      u: spanNow ? Math.round((busyNow / spanNow) * 100) : 0,
                    })
                  : k("thrVal", {
                      n: doneNow.length,
                      s: Math.round(spanNow * 10) / 10,
                      r: spanNow ? (doneNow.length / spanNow).toFixed(2) : "0",
                    })}
              </div>
              <div className="text-ink-soft">
                {k(metric === "utilization" ? "utilFinal" : "thrFinal", {
                  v:
                    metric === "utilization"
                      ? Math.round(result.utilization * 100)
                      : result.throughput.toFixed(2),
                })}
              </div>
            </div>
          ) : (
            <table className="w-full border border-hair">
              <thead>
                <tr className="text-[10px] uppercase text-ink-soft">
                  <th className="px-2 py-1 text-start">{k("proc")}</th>
                  <th className="px-2 py-1 text-end">{k(`name.${metric}`)}</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {procs.map((p) => (
                  <tr key={p.id} className="border-t border-hair">
                    <td className="px-2 py-0.5">{p.id}</td>
                    <td className="px-2 py-0.5 text-end">
                      {known(p.id) ? val(p.id) : "…"}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-hair font-bold">
                  <td className="px-2 py-0.5 font-sans">{k("average")}</td>
                  <td className="px-2 py-0.5 text-end">
                    {avg === null
                      ? "…"
                      : (Math.round(avg * 100) / 100).toString()}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[11px] leading-snug text-ink-soft">
            {k("legend")}
          </p>
        </div>
      </div>
    </div>
  );
}
