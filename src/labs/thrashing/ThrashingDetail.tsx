import { useMemo } from "react";
import type { MpStep, ProgState } from "@/simulations/memory/thrashing";
import { PROGRAM_COLOURS } from "@/visualizations/three/ThrashingMachine3D";
import { formatNs } from "@/visualizations/sheet/CycleStrip";

export interface ThrashDetailText {
  title: string;
  cpu: string;
  ssd: string;
  idle: string;
  fault: string;
  frames: string;
  /** "{p}" is replaced by the program number. */
  prog: string;
  state: Record<ProgState, string>;
  free: string;
  loading: string;
}

type Seg = { a: number; b: number; prog: number | null; kind: "run" | "fault" | "idle" | ProgState | "read" };

/** All the timeline bars of one run, built once from the engine's steps (nothing is computed here). */
function segments(steps: MpStep[], n: number) {
  const cpu: Seg[] = [];
  const ssd: Seg[] = [];
  const lanes: Seg[][] = Array.from({ length: n }, () => []);
  for (const s of steps) {
    if (s.kind === "run" || s.kind === "fault") cpu.push({ a: s.t, b: s.t + s.dur, prog: s.prog, kind: s.kind });
    else if (s.kind === "idle") cpu.push({ a: s.t, b: s.t + s.dur, prog: null, kind: "idle" });
    if (s.kind === "readStart" && s.state.ssd) ssd.push({ a: s.state.ssd.start, b: s.state.ssd.end, prog: s.state.ssd.prog, kind: "read" });
  }
  // Program states: each holds from one step to the next.
  steps.forEach((s, i) => {
    const b = i + 1 < steps.length ? steps[i + 1].t : s.t + s.dur;
    s.state.progs.forEach((p, k) => {
      const lane = lanes[k];
      const last = lane.at(-1);
      if (last && last.kind === p.state && last.b === s.t) last.b = Math.max(last.b, b);
      else if (b > s.t) lane.push({ a: s.t, b, prog: k, kind: p.state });
    });
  });
  return { cpu, ssd, lanes };
}

const WINDOW = 1_600_000; // 1.6 ms of real time across the strip

/**
 * Detail A of the thrashing lab: a moving timeline in true proportions. Top row: what the CPU does
 * (a program's colour while it works, amber for the fault handler, hatched while it waits). Next row:
 * which program's page the SSD is reading. Then one lane per program with its state. Under it, the
 * frames in RAM right now.
 */
export function ThrashingDetail({ steps, idx, L }: { steps: MpStep[]; idx: number; L: ThrashDetailText }) {
  const n = steps[0]?.state.progs.length ?? 0;
  const segs = useMemo(() => segments(steps, n), [steps, n]);
  const step = steps[idx];
  const now = step.t + step.dur;
  const x0 = Math.max(0, now - WINDOW * 0.85);
  const x1 = x0 + WINDOW;
  const W = 1000;
  const LABEL = 92;
  const X = (t: number) => LABEL + ((Math.min(Math.max(t, x0), x1) - x0) / WINDOW) * (W - LABEL);
  const ROW = 15;
  const rows = 2 + n;
  const H = rows * ROW + 18;
  const visible = (s: Seg) => s.a < Math.min(now, x1) && s.b > x0;
  const clipB = (s: Seg) => Math.min(s.b, now);
  const colour = (p: number | null) => (p === null ? "var(--ink-soft)" : PROGRAM_COLOURS[p % PROGRAM_COLOURS.length]);
  const laneFill = (s: Seg) => {
    const c = colour(s.prog);
    switch (s.kind) {
      case "running":
        return { fill: c, opacity: 1 };
      case "ready":
        return { fill: c, opacity: 0.35 };
      case "waiting":
        return { fill: "url(#th-wait)", opacity: 1 };
      case "suspended":
        return { fill: "var(--hair)", opacity: 1 };
      default:
        return { fill: "none", opacity: 0 };
    }
  };
  const ticks = Array.from({ length: 9 }, (_, i) => Math.ceil(x0 / 200_000) * 200_000 + i * 200_000).filter((t) => t <= x1);
  const st = step.state;

  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{L.title.toUpperCase()}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={L.title}>
        <defs>
          <pattern id="th-wait" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--panel)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink-soft)" strokeWidth="1.6" opacity="0.55" />
          </pattern>
        </defs>
        {[L.cpu, L.ssd, ...Array.from({ length: n }, (_, p) => L.prog.replace("{p}", String(p + 1)))].map((name, r) => (
          <g key={r}>
            <text x={0} y={r * ROW + 11} fontSize={10.5} fill={r < 2 ? "var(--ink)" : colour(r - 2)} fontWeight={r < 2 ? 700 : 600}>
              {name}
            </text>
            <line x1={LABEL} x2={W} y1={r * ROW + ROW - 0.5} y2={r * ROW + ROW - 0.5} stroke="var(--hair)" strokeWidth={0.6} />
          </g>
        ))}
        {segs.cpu.filter(visible).map((s, i) => (
          <rect
            key={`c${i}`}
            x={X(s.a)}
            y={2}
            width={Math.max(0.8, X(clipB(s)) - X(s.a))}
            height={ROW - 4}
            fill={s.kind === "idle" ? "url(#th-wait)" : s.kind === "fault" ? "var(--ph2)" : colour(s.prog)}
          />
        ))}
        {segs.ssd.filter(visible).map((s, i) => (
          <rect key={`s${i}`} x={X(s.a)} y={ROW + 2} width={Math.max(0.8, X(clipB(s)) - X(s.a))} height={ROW - 4} fill={colour(s.prog)} opacity={0.85} />
        ))}
        {segs.lanes.map((lane, p) =>
          lane.filter(visible).map((s, i) => {
            const f = laneFill(s);
            return <rect key={`l${p}-${i}`} x={X(s.a)} y={(2 + p) * ROW + 3} width={Math.max(0.6, X(clipB(s)) - X(s.a))} height={ROW - 6} fill={f.fill} opacity={f.opacity} />;
          }),
        )}
        <line x1={X(now)} x2={X(now)} y1={0} y2={rows * ROW} stroke="var(--ph3)" strokeWidth={1.4} />
        {ticks.map((t) => (
          <text key={t} x={X(t)} y={rows * ROW + 13} fontSize={9.5} fill="var(--ink-soft)" textAnchor="middle">
            {formatNs(t)}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-soft">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-4 rounded-[2px]" style={{ background: "var(--ph2)" }} /> {L.fault}
        </span>
        <span className="inline-flex items-center gap-1">
          <svg width="16" height="10" aria-hidden>
            <rect width="16" height="10" fill="url(#th-wait)" stroke="var(--hair)" />
          </svg>
          {L.idle}
        </span>
        {(Object.keys(L.state) as ProgState[])
          .filter((k) => k !== "done" && k !== "waiting")
          .map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-4 rounded-[2px]" style={{ background: k === "suspended" ? "var(--hair)" : "var(--ink-soft)", opacity: k === "ready" ? 0.35 : 1 }} />
              {L.state[k]}
            </span>
          ))}
        <span className="ml-auto inline-flex flex-wrap items-center gap-1">
          <span className="mr-0.5 font-semibold text-ink">{L.frames}</span>
          {st.frames.map((f, i) => (
            <span
              key={i}
              title={f ? `${L.prog.replace("{p}", String(f.prog + 1))} · p${f.page}${f.loading ? ` · ${L.loading}` : ""}` : L.free}
              className="inline-block h-3 w-3 rounded-[2px] border"
              style={{
                background: f && !f.loading ? colour(f.prog) : "transparent",
                borderColor: f ? colour(f.prog) : "var(--hair)",
                borderStyle: f?.loading ? "dashed" : "solid",
              }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}
