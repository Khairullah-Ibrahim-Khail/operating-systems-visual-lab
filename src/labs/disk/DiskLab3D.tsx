import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { DISK_ALGOS, GEOM, ROT_MS, START_HEAD, TEXTBOOK, diskTotals, makeQueue, runDisk, type DiskAlgo, type DiskKind, type DiskStep, type Dir } from "@/simulations/disk/scheduling";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { HddPc3D, type HddFlow, type HddPartId } from "@/visualizations/three/HddPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;
export const PHASES = ["choose", "seek", "spin", "read"] as const;
type Phase = (typeof PHASES)[number];

const SEEK: DiskKind[] = ["seek", "sweep", "return"];
export function phaseOf(s: DiskStep | null): Phase {
  if (!s || s.kind === "start" || s.kind === "pick") return "choose";
  if (SEEK.includes(s.kind)) return "seek";
  if (s.kind === "rotate") return "spin";
  return "read";
}
export function flowOf(s: DiskStep | null): HddFlow {
  if (!s) return null;
  switch (s.kind) {
    case "pick":
      return s.req ? "pick" : null;
    case "seek":
      return "seek";
    case "sweep":
    case "return":
      return "move";
    case "rotate":
      return "rotate";
    case "transfer":
      return "transfer";
    case "complete":
      return "irq";
    default:
      return null;
  }
}
/** Engine time at the start and end of a step (the platter turns all the time). */
export function spanOf(s: DiskStep): { from: number; to: number } {
  if (SEEK.includes(s.kind)) return { from: s.t, to: s.state.t };
  if (s.kind === "rotate" || s.kind === "transfer") return { from: s.t, to: s.t + Number(s.data.ms) };
  return { from: s.state.t, to: s.state.t };
}

const SEEK_C = "#2563eb";
const MOVE_C = "#94a3b8";
const WAIT_C = "#d97706";
const ms2 = (x: number) => x.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ms1 = (x: number) => x.toLocaleString("en", { maximumFractionDigits: 1 });
const angle = (t: number) => (2 * Math.PI * t) / ROT_MS;

/** Hard-disk scheduling lab (Module 12): one queue of 8 requests, six orders, the real arm and platter. */
export default function DiskLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`dsk.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [algo, setAlgo] = useState<DiskAlgo>(() => DISK_ALGOS.find((a) => a === params.get("algo")) ?? "fcfs");
  const [dir, setDir] = useState<Dir>(() => (params.get("dir") === "down" ? "down" : "up"));
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runDisk(algo, dir), [algo, dir]);
  const steps = useMemo<Array<DiskStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${algo}:${dir}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const x = Number(params.get("step"));
    const first = at ? steps.findIndex((s) => s?.kind === at) : Number.isInteger(x) && x > 0 && x < steps.length ? x : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const queue = useMemo(() => makeQueue(TEXTBOOK), []);
  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? run[0].state;
  const colorOf = (id: string | null) => (id ? `hsl(${processHue(queue.findIndex((r) => r.id === id))}, 55%, 45%)` : "#475569");
  const R = (id: string | null) => queue.find((r) => r.id === id) ?? null;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const last = run[run.length - 1];
  const directional = algo !== "fcfs" && algo !== "sstf";

  // ---- Text ------------------------------------------------------------------------------------------------
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const req = R(step?.req ?? null);
  const vars: Record<string, string | number> = {
    ...d,
    req: step?.req ?? "",
    algo: k(`algo.${algo}`),
    dir: k(`dirWord.${String(d.dir ?? st.dir)}`),
    old: k(`dirWord.${String(d.dir ?? st.dir) === "up" ? "down" : "up"}`),
    head: START_HEAD,
    ms: d.ms !== undefined ? ms2(Number(d.ms)) : "",
    t: ms2(st.t),
    moved: st.moved,
    lba: req ? req.lba.toLocaleString("en") : "",
    c: req?.c ?? d.c ?? "",
    h: req?.h ?? "",
    s: req?.s ?? "",
    last: req ? req.s + GEOM.reqSectors - 1 : "",
  };
  const text = (() => {
    if (!step) return { title: k("before"), body: [k(`about.${algo}`)] };
    let key: string = step.kind;
    if (step.kind === "pick") key = d.turn ? `pick.turn.${algo}` : `pick.${String(d.why)}`;
    if (step.kind === "return") key = `return.${algo}`;
    if (step.kind === "seek" && Number(d.d) === 0) key = "seek.zero";
    let title: string = step.kind;
    if (step.kind === "pick" && d.turn) title = "turn";
    return { title: k(`title.${title}`), body: [k(`step.${key}`, vars)] };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={step ? text.title : k("start")}
      body={
        <div className="space-y-2">
          {text.body.map((b, i) => (
            <p key={i}>
              <RichText text={b} />
            </p>
          ))}
        </div>
      }
      onPhase={(i) => {
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      rows={[
        { label: k("row.time"), value: `${ms2(st.t)} ms` },
        { label: k("row.head"), value: k("cyl", { c: st.head }) },
        { label: k("row.moved"), value: k("cyls", { n: st.moved }) },
        { label: k("row.done"), value: `${st.served.length} / ${queue.length}` },
      ]}
    />
  );

  const controls = (
    <div className="flex items-center gap-2">
      <button onClick={player.prev} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={k("prev")}>
        <SkipBack size={16} />
      </button>
      <button onClick={player.playing ? player.pause : player.play} className="rounded-full bg-ink p-2.5 text-panel" aria-label={player.playing ? k("pause") : k("play")}>
        {player.playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button onClick={player.next} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={k("next")}>
        <SkipForward size={16} />
      </button>
      <button onClick={player.reset} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={k("restart")}>
        <RotateCcw size={16} />
      </button>
      <span className="ml-1 pr-1 text-[12px] tabular-nums text-ink-soft">
        {idx + 1} / {steps.length}
      </span>
    </div>
  );

  const compare = DISK_ALGOS.map((a) => ({ a, ...diskTotals(a, dir) }));
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("algoLabel")}</div>
          <Segmented label={k("algoLabel")} value={algo} onChange={(a) => setAlgo(a as DiskAlgo)} options={DISK_ALGOS.map((a) => ({ value: a, label: k(`algo.${a}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${algo}`)} />
          </p>
        </div>
        <div className="space-y-2" style={{ opacity: directional ? 1 : 0.45 }}>
          <div className="text-[13px] text-ink">{k("dirLabel")}</div>
          <Segmented label={k("dirLabel")} value={dir} onChange={(x) => setDir(x as Dir)} options={(["up", "down"] as const).map((x) => ({ value: x, label: k(`dirShort.${x}`) }))} />
          {!directional && <p className="text-[11px] text-ink-soft">{k("dirUnused")}</p>}
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("speed")}</div>
          <Segmented
            label={k("speed")}
            value={player.speed}
            onChange={player.setSpeed}
            options={[
              { value: 0.25, label: "1/4" },
              { value: 0.5, label: "1/2" },
              { value: 1, label: "1×" },
              { value: 2, label: "2×" },
            ]}
          />
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.moved")}</th>
              <th className={th}>{k("col.total")}</th>
              <th className="py-0.5 font-semibold">{k("col.avg")}</th>
            </tr>
          </thead>
          <tbody>
            {compare.map((c) => (
              <tr key={c.a} className={`border-t border-hair ${c.a === algo ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`algo.${c.a}`)}</td>
                <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums">{c.moved}</td>
                <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums">{ms1(c.t)} ms</td>
                <td className="whitespace-nowrap py-0.5 tabular-nums">{ms1(c.avgDone)} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">{k("compareNote", { dir: k(`dirWord.${dir}`) })}</p>
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as "linux" | "windows")} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: where the time went, millisecond by millisecond.
  const endT = last.state.t;
  const pct = (x: number) => `${(100 * Math.min(x, endT)) / endT}%`;
  type Seg = { from: number; to: number; color: string; label: string; kind: string };
  const segs = useMemo(() => {
    const out: Seg[] = [];
    for (const s of run) {
      const { from, to } = spanOf(s);
      if (to <= from) continue;
      if (s.kind === "seek") out.push({ from, to, color: SEEK_C, label: "", kind: "seek" });
      else if (s.kind === "sweep" || s.kind === "return") out.push({ from, to, color: MOVE_C, label: "", kind: "move" });
      else if (s.kind === "rotate") out.push({ from, to, color: WAIT_C, label: "", kind: "wait" });
      else if (s.kind === "transfer") out.push({ from, to, color: colorOf(s.req), label: s.req ?? "", kind: "read" });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const sums = { seek: 0, move: 0, wait: 0, read: 0 } as Record<string, number>;
  for (const s of segs) sums[s.kind] += s.to - s.from;
  const every = endT > 120 ? 20 : endT > 60 ? 10 : 5;
  const marks = Array.from({ length: Math.floor(endT / every) + 1 }, (_, i) => i * every);
  const now = step ? spanOf(step).from : 0;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        <div className="relative h-6 rounded-sm bg-hair/40">
          {segs.map((s, i) => (
            <div
              key={i}
              title={`${ms2(s.from)}–${ms2(s.to)} ms`}
              className="absolute top-0.5 flex h-5 items-center justify-center overflow-hidden rounded-[2px] text-[9px] font-semibold text-white"
              style={{ left: pct(s.from), width: `calc(${pct(s.to - s.from)} - 1px)`, background: s.color, opacity: s.from < now || (idx === steps.length - 1) ? 1 : 0.25 }}
            >
              {s.label && s.to - s.from >= endT / 60 ? s.label : ""}
            </div>
          ))}
          <div className="absolute -top-0.5 h-7 w-0.5 bg-ink" style={{ left: pct(now) }} />
        </div>
        <div className="relative h-3 text-[10px] tabular-nums text-ink-soft">
          {marks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m) }}>
              {m}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        {(
          [
            ["seek", SEEK_C],
            ["move", MOVE_C],
            ["wait", WAIT_C],
          ] as const
        )
          .filter(([x]) => x !== "move" || sums.move > 0)
          .map(([x, c]) => (
            <span key={x} className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
              {k(`seg.${x}`, { ms: ms1(sums[x]) })}
            </span>
          ))}
        <span className="flex items-center gap-1">
          {queue.map((r) => (
            <span key={r.id} className="inline-block h-2.5 w-1.5 rounded-sm" style={{ background: colorOf(r.id) }} />
          ))}
          {k("seg.read", { ms: ms1(sums.read) })}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k("axis")}</p>
      <p className="mt-1 text-[11px] text-ink-soft">{k("marksNote")}</p>
    </SheetCard>
  );

  // ---- Detail A: the textbook head-movement chart, drawn from the engine's path.
  const W = 560;
  const H = 112;
  const padL = 10;
  const padR = 10;
  const top0 = 30;
  const path = st.path;
  const allPath = last.state.path;
  const rowH = (H - top0 - 8) / Math.max(1, allPath.length - 1);
  const xOf = (c: number) => padL + (c / (GEOM.cylinders - 1)) * (W - padL - padR);
  const yOf = (i: number) => top0 + i * rowH;
  const ticks = [...new Set([0, ...queue.map((r) => r.c), START_HEAD, GEOM.cylinders - 1])].sort((a, b) => a - b);
  // Close numbers (65 and 67, 122 and 124) go on a second row so they do not overlap.
  const tickRows = ticks.map((c, i) => ({ c, row: i > 0 && c - ticks[i - 1] < 9 ? 1 : 0 }));
  const moving = step && SEEK.includes(step.kind) && Number(d.d) > 0;
  const formula = (() => {
    if (!step) return k("f.none");
    if (step.kind === "seek" || step.kind === "sweep" || step.kind === "return") return Number(d.d) === 0 ? k("f.seek0") : k("f.seek", { d: d.d, ms: ms2(Number(d.ms)) });
    if (step.kind === "rotate") return k("f.rotate", { n: Math.round(Number(d.ms) / (ROT_MS / GEOM.spt)), ms: ms2(Number(d.ms)) });
    if (step.kind === "transfer") return k("f.transfer", { ms: ms2(Number(d.ms)) });
    if (req) return k("f.lba", { c: req.c, h: req.h, s: req.s, lba: req.lba.toLocaleString("en") });
    return k("f.none");
  })();
  const detail = (
    <div className="max-w-[560px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={k("detail")}>
          {tickRows.map(({ c, row }) => (
            <g key={c}>
              <line x1={xOf(c)} x2={xOf(c)} y1={row ? 22 : 12} y2={H - 4} stroke="currentColor" strokeOpacity={0.12} />
              <text x={xOf(c)} y={row ? 21 : 10} fontSize={9.5} textAnchor="middle" fill="currentColor" fillOpacity={c === START_HEAD ? 0.9 : 0.6} fontWeight={c === START_HEAD ? 700 : 400}>
                {c}
              </text>
            </g>
          ))}
          <polyline points={allPath.map((c, i) => `${xOf(c)},${yOf(i)}`).join(" ")} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={1.5} strokeDasharray="3 3" />
          <polyline points={path.map((c, i) => `${xOf(c)},${yOf(i)}`).join(" ")} fill="none" stroke={moving ? colorOf(step?.req ?? null) : "currentColor"} strokeOpacity={0.85} strokeWidth={2} />
          {path.map((c, i) => {
            const r = queue.find((q) => q.c === c && st.served.includes(q.id));
            return <circle key={i} cx={xOf(c)} cy={yOf(i)} r={i === path.length - 1 ? 4.5 : 3} fill={r ? colorOf(r.id) : "#64748b"} stroke="white" strokeWidth={1} />;
          })}
        </svg>
        <p className="mt-0.5 text-[11.5px]">
          <RichText text={formula} />
        </p>
      </div>
    </div>
  );

  // ---- The machine.
  const flow = flowOf(step);
  const color = step?.req ? colorOf(step.req) : flow === "move" ? "#64748b" : "#475569";
  const span = step ? spanOf(step) : { from: 0, to: 0 };
  const arm = step && SEEK.includes(step.kind) ? { from: Number(d.from), to: Number(d.to) } : { from: st.head, to: st.head };
  const rows = queue.map((r) => {
    const done = st.served.includes(r.id);
    const status = done ? k("status.done", { t: ms2(st.doneAt[r.id]) }) : st.current === r.id ? k("status.now") : k("status.wait");
    return { id: r.id, top: k("rowTop", { id: r.id, lba: r.lba.toLocaleString("en") }), sub: `C${r.c} H${r.h} S${r.s} · ${status}`, hot: step?.req === r.id, color: colorOf(r.id), done };
  });
  const marksOn = queue.map((r) => ({ id: r.id, c: r.c, s: r.s, h: r.h, color: colorOf(r.id), done: st.served.includes(r.id), hot: step?.req === r.id }));
  const tag = (() => {
    if (!step || !req) return null;
    switch (step.kind) {
      case "pick":
        return { out: k("wire.cmd", { lba: req.lba.toLocaleString("en") }) };
      case "seek":
        return Number(d.d) > 0 ? { out: k("wire.seek", { c: req.c }) } : null;
      case "transfer":
        return { out: k("wire.data", { id: req.id }) };
      case "complete":
        return { out: k("wire.irq") };
      default:
        return null;
    }
  })();
  const PARTS: HddPartId[] = ["cpu", "ram", "queue", "ahci", "sata", "platter", "spindle", "arm", "head", "vcm", "pcb", "cache"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <HddPc3D
        stepKey={`${algo}:${dir}:${idx}`}
        flow={flow}
        color={color}
        rows={rows}
        marks={marksOn}
        arm={arm}
        spin={{ from: angle(span.from), to: angle(span.to) }}
        headLit={step?.kind === "transfer"}
        flowTag={tag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((x) => [x, k(`callout.${x}`)])),
          about: Object.fromEntries(PARTS.map((x) => [x, k(`aboutPart.${x}`)])),
          busy: k("hover.busy"),
          idle: k("hover.idle"),
        }}
        zoomLabels={{ zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Reset view" }}
      />
    ) : (
      <div className="grid h-full place-items-center text-[13px] text-ink-soft">WebGL is not available in this browser.</div>
    );
  const legend = narrow && layers.labels && (
    <ol className="grid grid-cols-2 gap-x-3 gap-y-1 px-1 text-[12px] text-ink">
      {callouts.map((c) => (
        <li key={c.id} className="flex gap-1.5">
          <span className="font-semibold">{c.n}</span> {c.label}
        </li>
      ))}
    </ol>
  );
  const layerIds = (["flow", "labels", "follow", "orbit"] as const).filter((l) => view === "3d" || l !== "orbit");
  const lesson = { fcfs: "m12-fcfs", sstf: "m12-sstf", scan: "m12-scan", cscan: "m12-c-scan", look: "m12-look", clook: "m12-c-look" }[algo];

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo={`/topic/${lesson}`}
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k("figText")}
        views={{
          label: k("view.label"),
          value: view,
          options: (["3d", "2d"] as const).map((v) => ({ id: v, label: k(`view.${v}`) })),
          onChange: (v) => setView(v as "3d" | "2d"),
        }}
        showLabel={k("show")}
        toggles={layerIds.map((l) => ({ id: l, label: k(`layer.${l}`), on: layers[l] }))}
        onToggle={(x, on) => setLayers((y) => ({ ...y, [x]: on }))}
        narrow={narrow}
        title={title}
        cardA={cardA}
        cardB={cardB}
        cardC={cardC}
        detail={detail}
        controls={controls}
        legend={legend}
        stage={machine}
        present={{
          start: k("present.start"),
          stop: k("present.stop"),
          play: k("play"),
          pause: k("pause"),
          player,
          caption: {
            badge: phaseNames[phIdx],
            badgeColor: `var(--ph${phIdx + 1})`,
            heading: step ? text.title : k("start"),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={text.body.join(" ")} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
