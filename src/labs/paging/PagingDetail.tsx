import type { PagingAlgo, PagingStep, PRef } from "@/simulations/memory/paging";
import { PAGE_COLOURS } from "@/visualizations/three/PagingMachine3D";

export interface PagingDetailText {
  title: string;
  refs: string;
  frames: string;
  fault: string;
  hitMark: string;
  faults: string;
  queue: string;
  queueSecond: string;
  clock: string;
  lru: string;
  opt: string;
  count: string;
  never: string;
  at: string;
  in: string;
  victim: string;
  free: string;
  classes: string;
}

/**
 * Detail A of the paging lab: the reference string with the frames after each reference
 * (the textbook table), and next to it what the replacement algorithm looks at right now.
 * Everything comes from the engine's steps; nothing is computed here except reading them.
 */
export function PagingDetail({
  steps,
  idx,
  refs,
  algo,
  L,
  fmt,
}: {
  steps: PagingStep[];
  idx: number;
  refs: PRef[];
  algo: PagingAlgo;
  L: PagingDetailText;
  fmt: (s: string, p: Record<string, string | number>) => string;
}) {
  const step = steps[idx];
  const st = step.state;
  const n = st.frames.length;
  // Frames after each finished reference (and the current one as it is now).
  const cols = refs.map((_, t) => {
    if (t > step.t) return null;
    const last = t === step.t ? step : [...steps].reverse().find((s) => s.t === t)!;
    const fault = steps.some((s, i) => s.t === t && s.kind === "fault" && i <= idx);
    return { frames: last.state.frames.map((f) => f?.page ?? null), fault };
  });
  const faultsSoFar = st.stats.faults;
  const victimFrame = steps.slice(0, idx + 1).reverse().find((s) => s.t === step.t && s.kind === "victim")?.frame;
  const chip = (p: number | null, extra = "") =>
    p === null ? (
      <span className={`inline-grid h-[22px] w-[22px] place-items-center rounded-[3px] border border-dashed border-hair text-[10px] text-ink-soft ${extra}`}>–</span>
    ) : (
      <span
        className={`inline-grid h-[22px] w-[22px] place-items-center rounded-[3px] text-[12px] font-bold text-[#1e2a4a] ${extra}`}
        style={{ background: PAGE_COLOURS[p % PAGE_COLOURS.length] }}
      >
        {p}
      </span>
    );

  const algoView = (() => {
    const fr = st.frames.map((f, i) => ({ f, i })).filter((x) => x.f);
    const cell = (i: number, body: React.ReactNode, sub: React.ReactNode) => (
      <div
        key={i}
        className={`flex min-w-[54px] flex-col items-center gap-0.5 rounded-md border px-1.5 py-1 ${victimFrame === i ? "border-[var(--ph3)] bg-[color-mix(in_srgb,var(--ph3)_12%,transparent)]" : "border-hair"}`}
      >
        <span className="text-[10px] text-ink-soft">#{i}</span>
        {body}
        <span className="text-[10.5px] tabular-nums text-ink">{sub}</span>
      </div>
    );
    switch (algo) {
      case "fifo":
      case "second":
        return (
          <>
            <div className="mb-1 text-[11px] font-semibold text-ink">{algo === "fifo" ? L.queue : L.queueSecond}</div>
            <div className="flex flex-wrap items-center gap-1">
              {st.queue.map((i, k) => (
                <div key={i} className="flex items-center gap-1">
                  {k > 0 && <span className="text-ink-soft">→</span>}
                  {cell(i, chip(st.frames[i]?.page ?? null), algo === "second" ? `R${st.frames[i]?.r ?? 0}` : fmt(L.at, { t: st.frames[i]?.loaded ?? 0 }))}
                </div>
              ))}
            </div>
          </>
        );
      case "clock":
      case "enhanced": {
        const R = 46;
        const cx = 70;
        const cy = 62;
        const pos = (i: number) => {
          const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
          return [cx + R * Math.cos(a), cy + R * Math.sin(a)] as const;
        };
        const [hx, hy] = pos(st.hand);
        return (
          <>
            <div className="mb-1 text-[11px] font-semibold text-ink">{fmt(L.clock, { h: st.hand })}</div>
            <div className="flex items-start gap-2">
              <svg width="140" height="124" viewBox="0 0 140 124" aria-hidden className="shrink-0">
                <circle cx={cx} cy={cy} r={R} fill="none" stroke="var(--hair)" strokeWidth="1.5" />
                <line x1={cx} y1={cy} x2={cx + (hx - cx) * 0.62} y2={cy + (hy - cy) * 0.62} stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx={cx} cy={cy} r="3.5" fill="var(--ink)" />
                {st.frames.map((f, i) => {
                  const [x, y] = pos(i);
                  return (
                    <g key={i}>
                      <rect
                        x={x - 15}
                        y={y - 13}
                        width="30"
                        height="26"
                        rx="4"
                        fill={f ? PAGE_COLOURS[f.page % PAGE_COLOURS.length] : "var(--panel)"}
                        stroke={victimFrame === i ? "var(--ph3)" : i === st.hand ? "var(--ink)" : "var(--hair)"}
                        strokeWidth={victimFrame === i || i === st.hand ? 2.2 : 1}
                      />
                      <text x={x} y={y - 1} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1e2a4a">
                        {f ? f.page : "–"}
                      </text>
                      <text x={x} y={y + 9} textAnchor="middle" fontSize="8" fill="#1e2a4a">
                        {f ? (algo === "enhanced" ? `${f.r}${f.d}` : `R${f.r}`) : ""}
                      </text>
                    </g>
                  );
                })}
              </svg>
              {algo === "enhanced" && <p className="text-[10.5px] leading-snug text-ink-soft">{L.classes}</p>}
            </div>
          </>
        );
      }
      case "lru":
        return (
          <>
            <div className="mb-1 text-[11px] font-semibold text-ink">{L.lru}</div>
            <div className="flex flex-wrap gap-1">
              {[...fr].sort((a, b) => a.f!.lastUse - b.f!.lastUse).map(({ f, i }) => cell(i, chip(f!.page), fmt(L.at, { t: f!.lastUse })))}
            </div>
          </>
        );
      case "opt": {
        const next = (p: number) => {
          const k = refs.findIndex((r, j) => j > step.t && r.page === p);
          return k < 0 ? Infinity : k;
        };
        return (
          <>
            <div className="mb-1 text-[11px] font-semibold text-ink">{L.opt}</div>
            <div className="flex flex-wrap gap-1">
              {[...fr].sort((a, b) => next(b.f!.page) - next(a.f!.page)).map(({ f, i }) => {
                const k = next(f!.page);
                return cell(i, chip(f!.page), k === Infinity ? L.never : fmt(L.in, { d: k - step.t }));
              })}
            </div>
          </>
        );
      }
      case "lfu":
      case "mfu":
        return (
          <>
            <div className="mb-1 text-[11px] font-semibold text-ink">{L.count}</div>
            <div className="flex flex-wrap gap-1">
              {[...fr].sort((a, b) => (algo === "lfu" ? a.f!.count - b.f!.count : b.f!.count - a.f!.count) || a.f!.loaded - b.f!.loaded).map(({ f, i }) => cell(i, chip(f!.page), `×${f!.count}`))}
            </div>
          </>
        );
    }
  })();

  return (
    <div className="rounded-md border border-ink/70 bg-panel/95 px-3 py-2 shadow-sm">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-bold tracking-[0.1em] text-ink">{L.title}</span>
        <span className="text-[11px] font-semibold text-[var(--ph3)]">{fmt(L.faults, { n: faultsSoFar })}</span>
      </div>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-[2px] text-center" aria-label={L.frames}>
            <thead>
              <tr>
                {refs.map((r, t) => (
                  <th
                    key={t}
                    className={`h-[22px] w-[22px] rounded-[3px] text-[11.5px] font-bold ${t === step.t ? "bg-ink text-panel" : t < step.t ? "text-ink" : "text-ink-soft/60"}`}
                    title={r.write ? "write" : "read"}
                  >
                    {r.page}
                    {r.write && <sub className="text-[8px] font-semibold">w</sub>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: n }, (_, row) => (
                <tr key={row}>
                  {cols.map((c, t) => (
                    <td key={t} className="p-0">
                      {c ? (c.fault || t === step.t ? chip(c.frames[row], t === step.t && step.frame === row && step.phase !== "reference" ? "outline outline-2 outline-[var(--ph3)]" : "") : <span className="inline-block h-[22px] w-[22px]" />) : <span className="inline-block h-[22px] w-[22px]" />}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                {cols.map((c, t) => (
                  <td key={t} className={`text-[10px] font-bold ${c?.fault ? "text-[var(--ph3)]" : "text-ink-soft"}`}>
                    {c ? (c.fault ? L.fault : L.hitMark) : ""}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="min-w-[150px]">{algoView}</div>
      </div>
    </div>
  );
}
