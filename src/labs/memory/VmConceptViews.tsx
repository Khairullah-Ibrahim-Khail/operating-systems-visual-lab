import { useMemo, useState } from "react";
import { Box, Network } from "lucide-react";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PageTimeTerrain3D } from "@/visualizations/three/PageTimeTerrain3D";
import {
  TRACE_PAGES,
  workingSets,
  type PffStep,
  type RaStep,
} from "@/simulations/memory/vmconcepts";

type K = (key: string, p?: Record<string, string | number>) => string;

const INK = "var(--ink)";
const SOFT = "var(--ink-soft)";
const HAIR = "var(--hair)";
const PLAY = "var(--play)";
const AMBER = "#d97706";

function Toggle({
  view,
  setView,
  k,
}: {
  view: "3d" | "2d";
  setView: (v: "3d" | "2d") => void;
  k: K;
}) {
  return (
    <div
      className="absolute start-2 top-2 z-10 flex border border-hair bg-panel"
      role="group"
      aria-label={k("vm.view")}
    >
      {(["3d", "2d"] as const).map((v) => (
        <button
          key={v}
          onClick={() => setView(v)}
          aria-pressed={view === v}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] ${view === v ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
        >
          {v === "3d" ? (
            <Box size={13} aria-hidden />
          ) : (
            <Network size={13} aria-hidden />
          )}
          {v === "3d" ? k("vc.view3d") : k("vc.view2d")}
        </button>
      ))}
    </div>
  );
}

/** Pages (rows) against time (columns): every reference is a dot; the current locality is shaded. */
export function LocalityView({
  trace,
  locs,
  t,
  k,
  initialView,
}: {
  trace: number[];
  locs: number[][];
  t: number;
  k: K;
  initialView?: "3d" | "2d";
}) {
  const [view, setView] = useState<"3d" | "2d">(initialView ?? "2d");
  const webgl = canUseWebGL();
  const W = 860;
  const H = 380;
  const pad = { l: 44, r: 14, t: 18, b: 36 };
  const x = (i: number) => pad.l + (i / trace.length) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (p / TRACE_PAGES) * (H - pad.t - pad.b);
  const ch = (H - pad.t - pad.b) / TRACE_PAGES;
  // Phases: stretches with the same locality, up to now.
  const phases: Array<{ from: number; to: number; loc: number[] }> = [];
  locs.slice(0, t + 1).forEach((loc, i) => {
    const last = phases[phases.length - 1];
    if (last && last.loc.join() === loc.join()) last.to = i;
    else phases.push({ from: i, to: i, loc });
  });
  const recent = new Set(trace.slice(Math.max(0, t - 15), t + 1)).size;
  return (
    <div className="relative h-full min-h-0 border border-hair">
      {webgl && <Toggle view={view} setView={setView} k={k} />}
      {view === "3d" && webgl ? (
        <PageTimeTerrain3D
          trace={trace}
          t={t}
          pages={TRACE_PAGES}
          labels={{ time: k("vc.time"), page: k("vc.page") }}
        />
      ) : (
        <div className="flex h-full flex-col p-3 pt-12">
          <div className="font-mono text-[12px] text-ink">
            {k("vc.loc.stats", {
              t,
              page: trace[t] ?? "—",
              n: recent,
              total: new Set(trace.slice(0, t + 1)).size,
            })}
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="mt-1 min-h-0 w-full flex-1"
            role="img"
            aria-label={k("vc.loc.title")}
          >
            {phases.map((ph, i) => {
              const lo = Math.min(...ph.loc);
              const hi = Math.max(...ph.loc);
              return (
                <rect
                  key={i}
                  x={x(ph.from)}
                  y={y(lo)}
                  width={Math.max(2, x(ph.to + 1) - x(ph.from))}
                  height={(hi - lo + 1) * ch}
                  fill={
                    i === phases.length - 1
                      ? "rgba(217,119,6,0.16)"
                      : "rgba(123,156,240,0.10)"
                  }
                  stroke={i === phases.length - 1 ? AMBER : "none"}
                  strokeWidth={1}
                />
              );
            })}
            {Array.from({ length: TRACE_PAGES / 5 + 1 }, (_, i) => (
              <g key={i}>
                <line
                  x1={pad.l}
                  x2={W - pad.r}
                  y1={y(i * 5)}
                  y2={y(i * 5)}
                  stroke={HAIR}
                />
                <text
                  x={pad.l - 6}
                  y={y(i * 5) + ch / 2 + 3}
                  textAnchor="end"
                  fontSize={10}
                  fill={SOFT}
                >
                  p{i * 5}
                </text>
              </g>
            ))}
            {Array.from({ length: trace.length / 16 + 1 }, (_, i) => (
              <text
                key={i}
                x={x(i * 16)}
                y={H - pad.b + 14}
                textAnchor="middle"
                fontSize={10}
                fill={SOFT}
              >
                {i * 16}
              </text>
            ))}
            <text
              x={(pad.l + W - pad.r) / 2}
              y={H - 4}
              textAnchor="middle"
              fontSize={10.5}
              fill={SOFT}
            >
              {k("vc.timeAxis")}
            </text>
            {trace.slice(0, t + 1).map((p, i) => (
              <circle
                key={i}
                cx={x(i) + 3}
                cy={y(p) + ch / 2}
                r={i === t ? 5 : 3.2}
                fill={i === t ? PLAY : "#7b9cf0"}
                stroke={i === t ? "var(--panel)" : "none"}
                strokeWidth={2}
              />
            ))}
            <line
              x1={x(t) + 3}
              x2={x(t) + 3}
              y1={pad.t}
              y2={H - pad.b}
              stroke={PLAY}
              strokeDasharray="3 3"
            />
          </svg>
          <p className="text-[11px] text-ink-soft">{k("vc.loc.legend")}</p>
        </div>
      )}
    </div>
  );
}

/** The reference string with a window of Δ references; the pages inside are the working set. */
export function WorkingSetView({
  trace,
  t,
  delta,
  k,
  initialView,
}: {
  trace: number[];
  t: number;
  delta: number;
  k: K;
  initialView?: "3d" | "2d";
}) {
  const [view, setView] = useState<"3d" | "2d">(initialView ?? "2d");
  const webgl = canUseWebGL();
  const series = useMemo(() => workingSets(trace, delta), [trace, delta]);
  const cur = series[Math.max(0, t)];
  const from = Math.max(0, t - 27);
  const strip = trace.slice(from, t + 1);
  const W = 860;
  const CH = 150;
  const pad = { l: 40, r: 14, t: 12, b: 28 };
  const cx = (i: number) =>
    pad.l + (i / (trace.length - 1)) * (W - pad.l - pad.r);
  const cy = (v: number) => pad.t + (1 - v / 12) * (CH - pad.t - pad.b);
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="relative h-full min-h-0 border border-hair">
      {webgl && <Toggle view={view} setView={setView} k={k} />}
      {view === "3d" && webgl ? (
        <PageTimeTerrain3D
          trace={trace}
          t={t}
          pages={TRACE_PAGES}
          delta={delta}
          ws={cur?.ws}
          labels={{ time: k("vc.time"), page: k("vc.page") }}
        />
      ) : (
        <div className="flex h-full flex-col gap-3 overflow-auto p-3 pt-12">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
              {k("vc.ws.strip", { d: delta })}
            </div>
            <div className="mt-1 flex items-end gap-1">
              {strip.map((p, i) => {
                const idx = from + i;
                const inside = idx > t - delta;
                return (
                  <span
                    key={idx}
                    className={`flex w-7 flex-col items-center border py-0.5 font-mono text-[12px] ${idx === t ? "border-active bg-play/15 font-bold" : inside ? "border-[#d97706] bg-[#d97706]/10" : "border-hair text-ink-soft"}`}
                  >
                    {p}
                    <span className="text-[8.5px] text-ink-soft">{idx}</span>
                  </span>
                );
              })}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
              {k("vc.ws.set", { t, d: delta, n: cur?.size ?? 0 })}
            </div>
            <div className="mt-1 flex gap-1">
              {Array.from({ length: TRACE_PAGES }, (_, p) => {
                const on = cur?.ws.includes(p);
                return (
                  <span
                    key={p}
                    className={`flex h-9 w-9 items-center justify-center border font-mono text-[11px] ${on ? "border-[#d97706] bg-[#fde68a] font-bold text-ink" : "border-hair text-ink-soft"}`}
                  >
                    p{p}
                  </span>
                );
              })}
            </div>
          </div>
          <figure>
            <figcaption className="text-[12px] font-bold text-ink">
              {k("vc.ws.chart", { d: delta })}
            </figcaption>
            <svg
              viewBox={`0 0 ${W} ${CH}`}
              className="w-full"
              role="img"
              aria-label={k("vc.ws.chart", { d: delta })}
              onMouseLeave={() => setHover(null)}
            >
              {[0, 4, 8, 12].map((v) => (
                <g key={v}>
                  <line
                    x1={pad.l}
                    x2={W - pad.r}
                    y1={cy(v)}
                    y2={cy(v)}
                    stroke={HAIR}
                  />
                  <text
                    x={pad.l - 6}
                    y={cy(v) + 3.5}
                    textAnchor="end"
                    fontSize={10}
                    fill={SOFT}
                  >
                    {v}
                  </text>
                </g>
              ))}
              <path
                d={series
                  .slice(0, t + 1)
                  .map(
                    (s, i) =>
                      `${i ? "L" : "M"}${cx(i).toFixed(1)},${cy(s.size).toFixed(1)}`,
                  )
                  .join("")}
                fill="none"
                stroke={PLAY}
                strokeWidth={2}
              />
              <circle
                cx={cx(t)}
                cy={cy(cur?.size ?? 0)}
                r={5}
                fill={PLAY}
                stroke="var(--panel)"
                strokeWidth={2}
              />
              {series.slice(0, t + 1).map((_, i) => (
                <rect
                  key={i}
                  x={cx(i) - 4}
                  y={pad.t}
                  width={8}
                  height={CH - pad.t - pad.b}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              ))}
              {hover !== null && (
                <g pointerEvents="none">
                  <line
                    x1={cx(hover)}
                    x2={cx(hover)}
                    y1={pad.t}
                    y2={CH - pad.b}
                    stroke={SOFT}
                    strokeDasharray="2 2"
                  />
                  <text
                    x={Math.min(cx(hover) + 6, W - 150)}
                    y={pad.t + 12}
                    fontSize={10.5}
                    fill={INK}
                  >
                    {k("vc.ws.tip", { t: hover, n: series[hover].size })}
                  </text>
                </g>
              )}
              <text
                x={(pad.l + W - pad.r) / 2}
                y={CH - 4}
                textAnchor="middle"
                fontSize={10.5}
                fill={SOFT}
              >
                {k("vc.timeAxis")}
              </text>
            </svg>
          </figure>
        </div>
      )}
    </div>
  );
}

/** Fault rate per window between the two bounds, and the frames the process is given. */
export function PffView({
  steps,
  t,
  low,
  high,
  k,
}: {
  steps: PffStep[];
  t: number;
  low: number;
  high: number;
  k: K;
}) {
  const s = steps[Math.max(0, t)];
  const W = 860;
  const CH = 150;
  const pad = { l: 40, r: 14, t: 12, b: 26 };
  const cx = (i: number) =>
    pad.l + (i / (steps.length - 1)) * (W - pad.l - pad.r);
  const ry = (v: number) => pad.t + (1 - v) * (CH - pad.t - pad.b);
  const maxF = Math.max(6, ...steps.map((x) => x.frames));
  const fy = (v: number) => pad.t + (1 - v / maxF) * (CH - pad.t - pad.b);
  const done = steps.slice(0, t + 1);
  const stepPath = (vals: Array<number | null>, ys: (v: number) => number) => {
    let d = "";
    vals.forEach((v, i) => {
      if (v === null) return;
      d += d
        ? `H${cx(i).toFixed(1)}V${ys(v).toFixed(1)}`
        : `M${cx(i).toFixed(1)},${ys(v).toFixed(1)}`;
    });
    return d;
  };
  return (
    <div className="h-full min-h-0 overflow-auto border border-hair p-3">
      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {k("vc.pff.frames", { n: s?.frames ?? 0 })}
      </div>
      <div className="mt-1 flex gap-1">
        {Array.from({ length: s?.frames ?? 0 }, (_, i) => {
          const p = s?.resident[i];
          const hot = p !== undefined && p === s?.page;
          return (
            <span
              key={i}
              className={`flex h-10 w-14 flex-col items-center justify-center border font-mono text-[11px] ${hot ? (s.hit ? "border-success bg-success/10" : "border-danger bg-danger/10") : "border-hair"}`}
            >
              <b>{p !== undefined ? `p${p}` : "—"}</b>
              <span className="text-[9px] text-ink-soft">#{i}</span>
            </span>
          );
        })}
        <span className="ms-3 self-center font-mono text-[12px] text-ink">
          {s
            ? k(s.hit ? "vc.pff.hit" : "vc.pff.fault", { p: s.page, t: s.t })
            : ""}
        </span>
      </div>
      <figure className="mt-3">
        <figcaption className="text-[12px] font-bold text-ink">
          {k("vc.pff.rateChart")}
        </figcaption>
        <svg
          viewBox={`0 0 ${W} ${CH}`}
          className="w-full"
          role="img"
          aria-label={k("vc.pff.rateChart")}
        >
          <rect
            x={pad.l}
            y={ry(high)}
            width={W - pad.l - pad.r}
            height={ry(low) - ry(high)}
            fill="rgba(5,150,105,0.08)"
          />
          {[low, high].map((v, i) => (
            <g key={i}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={ry(v)}
                y2={ry(v)}
                stroke={SOFT}
                strokeDasharray="4 3"
              />
              <text
                x={W - pad.r - 4}
                y={ry(v) - 4}
                textAnchor="end"
                fontSize={10}
                fill={SOFT}
              >
                {k(i ? "vc.pff.upper" : "vc.pff.lower", { v })}
              </text>
            </g>
          ))}
          {[0, 0.5, 1].map((v) => (
            <text
              key={v}
              x={pad.l - 6}
              y={ry(v) + 3.5}
              textAnchor="end"
              fontSize={10}
              fill={SOFT}
            >
              {v}
            </text>
          ))}
          <path
            d={stepPath(
              done.map((x) => x.rate),
              ry,
            )}
            fill="none"
            stroke={PLAY}
            strokeWidth={2}
          />
          {done.map((x, i) =>
            x.event === "grow" || x.event === "shrink" ? (
              <circle
                key={i}
                cx={cx(i)}
                cy={ry(x.rate ?? 0)}
                r={4.5}
                fill={x.event === "grow" ? "#dc2626" : "#059669"}
                stroke="var(--panel)"
                strokeWidth={2}
              />
            ) : null,
          )}
        </svg>
      </figure>
      <figure className="mt-2">
        <figcaption className="text-[12px] font-bold text-ink">
          {k("vc.pff.framesChart")}
        </figcaption>
        <svg
          viewBox={`0 0 ${W} ${CH}`}
          className="w-full"
          role="img"
          aria-label={k("vc.pff.framesChart")}
        >
          {Array.from({ length: maxF / 2 + 1 }, (_, i) => (
            <g key={i}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={fy(i * 2)}
                y2={fy(i * 2)}
                stroke={HAIR}
              />
              <text
                x={pad.l - 6}
                y={fy(i * 2) + 3.5}
                textAnchor="end"
                fontSize={10}
                fill={SOFT}
              >
                {i * 2}
              </text>
            </g>
          ))}
          <path
            d={stepPath(
              done.map((x) => x.frames),
              fy,
            )}
            fill="none"
            stroke={PLAY}
            strokeWidth={2}
          />
          <circle
            cx={cx(t)}
            cy={fy(s?.frames ?? 0)}
            r={5}
            fill={PLAY}
            stroke="var(--panel)"
            strokeWidth={2}
          />
          <text
            x={(pad.l + W - pad.r) / 2}
            y={CH - 4}
            textAnchor="middle"
            fontSize={10.5}
            fill={SOFT}
          >
            {k("vc.timeAxis")}
          </text>
        </svg>
      </figure>
    </div>
  );
}

/** The file's pages, the readahead window and every disk request on a timeline. */
export function ReadaheadView({
  steps,
  idx,
  compare,
  k,
}: {
  steps: RaStep[];
  idx: number;
  compare: Record<string, { faults: number; requests: number; ticks: number }>;
  k: K;
}) {
  const s = steps[Math.max(0, idx)];
  // Requests so far, with their start and end tick.
  const reqs: Array<{
    start: number;
    n: number;
    sync: boolean;
    from: number;
    to: number | null;
  }> = [];
  steps.slice(0, idx + 1).forEach((x) => {
    const last = reqs[reqs.length - 1];
    if (x.io && (!last || last.to !== null || last.start !== x.io.start))
      reqs.push({ ...x.io, from: x.t, to: null });
    if (x.event === "ioDone" && last && last.to === null) last.to = x.t;
  });
  const total = steps.at(-1)?.t ?? 1;
  const W = 860;
  const rowH = 20;
  const H = Math.max(80, reqs.length * rowH + 40);
  const pad = { l: 120, r: 14, t: 8 };
  const tx = (v: number) => pad.l + (v / total) * (W - pad.l - pad.r);
  return (
    <div className="h-full min-h-0 overflow-auto border border-hair p-3">
      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {k("vc.ra.file")}
      </div>
      <div className="mt-1 flex flex-wrap gap-[3px]">
        {(s?.cached ?? []).map((c, p) => {
          const flight = s.inflight.includes(p);
          const cur = p === s.cursor;
          return (
            <span
              key={p}
              title={`p${p}`}
              className={`relative flex h-9 w-7 items-center justify-center border font-mono text-[10px] ${cur ? "border-2 border-active" : "border-hair"}`}
              style={{
                background: c
                  ? "#9fb3f0"
                  : flight
                    ? "repeating-linear-gradient(45deg,#fde68a,#fde68a 3px,#fff 3px,#fff 6px)"
                    : "transparent",
              }}
            >
              {p}
              {s.marker === p && (
                <span className="absolute -top-2 text-[9px] text-[#d97706]">
                  ⚑
                </span>
              )}
            </span>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k("vc.ra.legend")}</p>
      <div className="mt-2 font-mono text-[12px] text-ink">
        {s
          ? k(`vc.ra.ev.${s.event}`, {
              p: s.cursor,
              n: s.io?.n ?? 0,
              start: s.io?.start ?? 0,
            })
          : ""}
      </div>
      <figure className="mt-3">
        <figcaption className="text-[12px] font-bold text-ink">
          {k("vc.ra.timeline")}
        </figcaption>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={k("vc.ra.timeline")}
        >
          {reqs.map((r, i) => (
            <g key={i}>
              <text
                x={pad.l - 8}
                y={pad.t + i * rowH + 13}
                textAnchor="end"
                fontSize={10.5}
                fill={INK}
              >
                {k("vc.ra.req", { a: r.start, b: r.start + r.n - 1 })}
              </text>
              <rect
                x={tx(r.from)}
                y={pad.t + i * rowH + 3}
                width={Math.max(3, tx(r.to ?? s.t) - tx(r.from))}
                height={rowH - 7}
                rx={3}
                fill={r.sync ? "#dc2626" : "#059669"}
                opacity={0.75}
              />
              <text
                x={tx(r.to ?? s.t) + 5}
                y={pad.t + i * rowH + 13}
                fontSize={10}
                fill={SOFT}
              >
                {r.sync ? k("vc.ra.sync") : k("vc.ra.async")}
              </text>
            </g>
          ))}
          <line
            x1={tx(s?.t ?? 0)}
            x2={tx(s?.t ?? 0)}
            y1={0}
            y2={H - 22}
            stroke={PLAY}
            strokeDasharray="3 3"
          />
          <text
            x={(pad.l + W - pad.r) / 2}
            y={H - 6}
            textAnchor="middle"
            fontSize={10.5}
            fill={SOFT}
          >
            {k("vc.ra.ticks")}
          </text>
        </svg>
      </figure>
      <table className="mt-3 w-full max-w-xl text-[12px]">
        <thead>
          <tr className="text-[10px] uppercase tracking-[0.08em] text-ink-soft">
            <th className="text-start">{k("vc.ra.mode")}</th>
            <th className="text-end">{k("vc.ra.faults")}</th>
            <th className="text-end">{k("vc.ra.requests")}</th>
            <th className="text-end">{k("vc.ra.time")}</th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {Object.entries(compare).map(([m, c]) => (
            <tr key={m}>
              <td className="font-sans">{k(`vc.ra.modes.${m}`)}</td>
              <td className="text-end">{c.faults}</td>
              <td className="text-end">{c.requests}</td>
              <td className="text-end">{c.ticks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
