import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { CALL_MODES, END_MS, PATTERNS, WANT, callTotals, runCalls, type CallMode, type CallState, type CallStep, type Pattern } from "@/simulations/io/calls";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { NetPc3D, type NetFlow, type NetPartId } from "@/visualizations/three/NetPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;
export const PHASES = ["ask", "data", "draw", "done"] as const;
type Phase = (typeof PHASES)[number];
const PATTERN_IDS = Object.keys(PATTERNS) as Pattern[];

export function phaseOf(s: CallStep | null): Phase {
  if (!s) return "ask";
  if (s.kind === "frame") return "draw";
  if (s.kind === "done") return "done";
  if (s.kind === "arrive" || s.kind === "wake" || s.kind === "read" || s.kind === "kcopy" || s.kind === "cqe") return "data";
  return "ask";
}

export const CALL_COLOR = {
  arrive: "#0d9488",
  read: "#d97706",
  wake: "#d97706",
  eagain: "#dc2626",
  sleep: "#64748b",
  submit: "#2563eb",
  kcopy: "#7c3aed",
  cqe: "#2563eb",
  cqEmpty: "#94a3b8",
  frame: "#16a34a",
  done: "#475569",
  start: "#475569",
} as const;
const P2 = "#64748b";

export function flowOf(s: CallStep | null): NetFlow {
  if (!s) return null;
  switch (s.kind) {
    case "arrive":
      return "arrive";
    case "read":
    case "wake":
    case "kcopy":
      return "copy";
    case "eagain":
    case "sleep":
    case "submit":
    case "cqe":
    case "cqEmpty":
      return "ask";
    case "frame":
      return "frame";
    default:
      return null;
  }
}

/** The RAM row a step starts from (or touches). */
export function rowOf(s: CallStep | null): string | null {
  if (!s) return null;
  switch (s.kind) {
    case "read":
    case "wake":
    case "kcopy":
    case "eagain":
    case "sleep":
      return "sock";
    case "submit":
      return "sq";
    case "cqe":
    case "cqEmpty":
      return "cq";
    default:
      return null;
  }
}

/** Blocking, non-blocking and asynchronous I/O lab (Module 11): one program, one socket, three ways to read. */
export default function CallsLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ioc.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<CallMode>(() => CALL_MODES.find((m) => m === params.get("mode")) ?? "blocking");
  const [pattern, setPattern] = useState<Pattern>(() => PATTERN_IDS.find((p) => p === params.get("pattern")) ?? "spread");
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const run = useMemo(() => runCalls({ mode, pattern }), [mode, pattern]);
  const steps = useMemo<Array<CallStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${mode}:${pattern}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = at ? steps.findIndex((s) => s?.kind === at) : Number.isInteger(n) && n > 0 && n < steps.length ? n : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const empty: CallState = {
    t: 0,
    queued: 0,
    got: 0,
    complete: false,
    p1: "running",
    cpu: "p1",
    frames: 0,
    frameEnds: [],
    syscalls: 0,
    eagain: 0,
    pending: null,
    cqes: [],
    segs: [],
    arrivals: [],
  };
  const st = step?.state ?? empty;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const color = step ? CALL_COLOR[step.kind] : CALL_COLOR.start;
  const end = run[run.length - 1].state;
  const ms = (x: number) => x.toLocaleString("en", { maximumFractionDigits: 1 });

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const text = (() => {
    if (!step) return { title: k(`mode.${mode}`), body: [k(`about.${mode}`)] };
    const key = step.kind === "start" ? `start.${mode}` : step.kind;
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, { ...d, bytes: step.bytes, t: ms(step.t), from: ms(Number(d.from ?? 0)), to: ms(Number(d.to ?? 0)) })] };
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
        const j = steps.findIndex((s, n) => n > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s) === x))}
      rows={[
        { label: k("row.time"), value: `${ms(st.t)} ms` },
        { label: k("row.got"), value: k("row.gotV", { got: st.got, want: WANT, q: st.queued }) },
        { label: k("row.calls"), value: k("row.callsV", { n: st.syscalls, e: st.eagain }) },
        { label: k("row.frames"), value: String(st.frames) },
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

  const compare = CALL_MODES.map((m) => ({ m, ...callTotals({ mode: m, pattern }) }));
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("modeLabel")}</div>
          <Segmented label={k("modeLabel")} value={mode} onChange={(m) => setMode(m as CallMode)} options={CALL_MODES.map((m) => ({ value: m, label: k(`modeShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${mode}`)} />
          </p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("patternLabel")}</div>
          <Segmented label={k("patternLabel")} value={pattern} onChange={(p) => setPattern(p as Pattern)} options={PATTERN_IDS.map((p) => ({ value: p, label: k(`pattern.${p}`) }))} />
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.frames")}</th>
              <th className={th}>{k("col.data")}</th>
              <th className={th}>{k("col.calls")}</th>
              <th className="py-0.5 font-semibold">{k("col.freeze")}</th>
            </tr>
          </thead>
          <tbody>
            {compare.map((c) => (
              <tr key={c.m} className={`border-t border-hair ${c.m === mode ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`modeShort.${c.m}`)}</td>
                <td className="py-0.5 pr-2 tabular-nums">{c.frames}</td>
                <td className="py-0.5 pr-2 tabular-nums">{c.completeAt === null ? "—" : `${ms(c.completeAt)} ms`}</td>
                <td className="py-0.5 pr-2 tabular-nums">
                  {c.syscalls}
                  {c.eagain ? ` (${c.eagain} EAGAIN)` : ""}
                </td>
                <td className="py-0.5 tabular-nums">{ms(c.freeze)} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">
          <RichText text={k("syncNote")} />
        </p>
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as "linux" | "windows")} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
          <p>
            <RichText text={k(`real.${os}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: 0–12 ms. Network arrivals, what P1 does, and its system calls.
  const pct = (x: number) => `${(100 * x) / END_MS}%`;
  const calls = run.filter((s) => s.kind === "read" || s.kind === "eagain" || s.kind === "sleep" || s.kind === "submit");
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        {(["net", "p1", "calls"] as const).map((lane) => (
          <div key={lane} className="flex items-center gap-2">
            <div className="w-16 shrink-0 text-[11px] text-ink-soft">{k(`lane.${lane}`)}</div>
            <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
              {lane === "net" &&
                end.arrivals.map((a, i) => <div key={i} className="absolute top-0 h-full w-1.5 -translate-x-1/2 rounded-sm" style={{ left: pct(a), background: CALL_COLOR.arrive, opacity: a <= st.t ? 1 : 0.25 }} />)}
              {lane === "p1" &&
                end.segs.map((s, i) => (
                  <div
                    key={i}
                    className="absolute top-0.5 h-3 rounded-[2px]"
                    style={{ left: pct(s.from), width: `calc(${pct(s.to - s.from)} - 2px)`, background: s.kind === "frame" ? CALL_COLOR.frame : CALL_COLOR.sleep, opacity: s.from < st.t || (s.from === st.t && step?.kind === "frame") ? 1 : 0.2 }}
                  />
                ))}
              {lane === "calls" &&
                calls.map((s, i) => (
                  <div key={i} className="absolute top-0 h-full w-1 -translate-x-1/2" style={{ left: pct(s.t), background: CALL_COLOR[s.kind], opacity: run.indexOf(s) < idx ? 1 : 0.25 }} />
                ))}
              <div className="absolute -top-0.5 h-5 w-0.5 bg-ink" style={{ left: pct(st.t) }} />
            </div>
          </div>
        ))}
        <div className="flex justify-between pl-[72px] text-[10px] text-ink-soft">
          {Array.from({ length: END_MS / 2 + 1 }, (_, i) => (
            <span key={i}>{i * 2}</span>
          ))}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        {(["arrive", "frame", "sleep", "read", "eagain", "submit"] as const).map((x) => (
          <span key={x} className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: CALL_COLOR[x] }} />
            {k(`seg.${x}`)}
          </span>
        ))}
      </div>
    </SheetCard>
  );

  // ---- Detail A: the calls and what they returned, up to now.
  const log = steps
    .slice(1, idx + 1)
    .filter((s): s is CallStep => !!s && s.kind !== "frame" && s.kind !== "start" && s.kind !== "done")
    .slice(-7);
  const line = (s: CallStep) => {
    const x = s.data as Record<string, number>;
    switch (s.kind) {
      case "read":
        return `read(fd, buf, ${x.asked}) = ${s.bytes}`;
      case "eagain":
        return `read(fd, buf, ${x.asked}) = -1  EAGAIN`;
      case "sleep":
        return `read(fd, buf, ${x.asked})  … ${k("log.sleeps")}`;
      case "wake":
        return `  … = ${s.bytes}  (${k("log.slept", { n: ms(x.slept) })})`;
      case "submit":
        return `io_uring_enter: recv ${x.asked} B`;
      case "kcopy":
        return `${k("log.kernel")}: ${s.bytes} B → buf, CQE`;
      case "cqe":
        return `CQE: res = ${s.bytes}  (${k("log.noCall")})`;
      case "cqEmpty":
        return `CQ: ${k("log.empty")}  (${k("log.noCall")})`;
      case "arrive":
        return `NIC: ${k("log.packet", { n: s.bytes })}`;
      default:
        return "";
    }
  };
  const detail = (
    <div className="max-w-[520px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        {log.length === 0 && <div className="text-[11px] text-ink-soft">{k("d.none")}</div>}
        {log.map((s, i) => (
          <div key={i} className={`flex gap-2 font-mono text-[10.5px] tabular-nums ${s === step ? "font-semibold text-ink" : "text-ink-soft"}`}>
            <span className="w-14 shrink-0 text-right">{ms(s.t)} ms</span>
            <span className="inline-block h-2 w-2 shrink-0 translate-y-1 rounded-sm" style={{ background: CALL_COLOR[s.kind] }} />
            <span className="truncate">{line(s)}</span>
          </div>
        ))}
      </div>
    </div>
  );

  // ---- The machine.
  const async = mode === "async";
  const rows = [
    { id: "p1", top: k("rowP1"), sub: k(`p1.${st.complete ? "has" : st.p1}`), hot: step?.kind === "start" || step?.kind === "done" },
    { id: "p2", top: k("rowP2"), sub: st.cpu === "p2" ? k("p2.running") : k("p2.ready"), hot: st.cpu === "p2" },
    { id: "rx", top: k("rowRx"), sub: step?.kind === "arrive" ? k("rx.new", { n: step.bytes }) : k("rx.idle"), hot: step?.kind === "arrive" },
    { id: "sock", top: k("rowSock"), sub: k("sock.v", { n: st.queued }), hot: rowOf(step) === "sock" || step?.kind === "arrive" },
    { id: "sq", top: k("rowSq"), sub: async ? (st.pending !== null ? k("sq.pending", { n: st.pending }) : k("sq.empty")) : k("unused"), hot: rowOf(step) === "sq" },
    { id: "cq", top: k("rowCq"), sub: async ? (st.cqes.length ? k("cq.entries", { n: st.cqes.join(", ") }) : k("cq.empty")) : k("unused"), hot: rowOf(step) === "cq" || step?.kind === "kcopy" },
  ];
  const moved = step && (step.kind === "read" || step.kind === "wake" || step.kind === "kcopy") ? step.bytes : 0;
  const buffer = Array.from({ length: WANT / 100 }, (_, i) => ({ full: i < st.got / 100, hot: moved > 0 && i >= (st.got - moved) / 100 && i < st.got / 100 }));
  const frozen = mode === "blocking" && !st.complete;
  const frames = { drawn: st.frames, total: END_MS, title: k("window.title"), sub: frozen ? k("window.frozen") : k("window.frame", { n: st.frames }), frozen };
  const flow = flowOf(step);
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "arrive":
        return { out: k("wire.arrive", { n: step.bytes }) };
      case "read":
      case "wake":
      case "kcopy":
        return { out: k("wire.copy", { n: step.bytes }) };
      case "eagain":
        return { out: "read()", back: "EAGAIN" };
      case "sleep":
        return { out: k("wire.sleep") };
      case "submit":
        return { out: `recv ${step.bytes} B` };
      case "cqe":
        return { out: k("wire.look"), back: `res = ${step.bytes}` };
      case "cqEmpty":
        return { out: k("wire.look"), back: k("wire.empty") };
      case "frame":
        return { out: k("wire.frame", { n: d.i }) };
      default:
        return null;
    }
  })();
  const cpuColor = !step ? null : st.cpu === "p2" ? P2 : st.cpu === "kernel" ? CALL_COLOR.arrive : color;

  const PARTS: NetPartId[] = ["core", "io", "nic", "jack", "switch", "imc", "bus", "ram", "kmem", "window", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <NetPc3D
        stepKey={`${mode}:${pattern}:${idx}`}
        flow={flow}
        color={color}
        cpuColor={cpuColor}
        rows={rows}
        buffer={buffer}
        bufferLabel={k("bufLabel", { got: st.got, want: WANT })}
        frames={frames}
        row={rowOf(step)}
        flowTag={tag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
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
      {callouts
        .filter((c) => c.id !== "spreader" || layers.spreader)
        .map((c) => (
          <li key={c.id} className="flex gap-1.5">
            <span className="font-semibold">{c.n}</span> {c.label}
          </li>
        ))}
    </ol>
  );
  const layerIds = (["spreader", "flow", "labels", "follow", "orbit"] as const).filter((l) => view === "3d" || (l !== "spreader" && l !== "orbit"));

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m11-blocking-io"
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
