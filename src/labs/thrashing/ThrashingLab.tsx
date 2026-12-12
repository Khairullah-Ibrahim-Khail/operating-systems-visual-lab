import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PROGRAM_COLOURS, ThrashingMachine3D, type ThrashPartId } from "@/visualizations/three/ThrashingMachine3D";
import { MP_DEFAULT, MP_LIMITS, MP_NS, MP_POLICIES, MP_PROGRAMS, runThrashing, thrashingCurve, type MpKind, type MpPolicy, type MpStep } from "@/simulations/memory/thrashing";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { Gauge } from "@/visualizations/sheet/Gauge";
import { LiveChart } from "@/visualizations/sheet/LiveChart";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { ThrashingDetail } from "./ThrashingDetail";

const INTERVAL = 1100;
const PARTS: ThrashPartId[] = ["core", "regs", "mmu", "imc", "io", "ring", "bus", "ram", "frames", "programs", "queue", "ssd", "pcie", "spreader"];
const PHASES = ["run", "fault", "wait", "kernel"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: MpKind): Phase => (k === "run" ? "run" : k === "fault" || k === "readStart" ? "fault" : k === "idle" || k === "readDone" ? "wait" : "kernel");
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Thrashing and frame allocation lab (Module 9): several programs share one CPU, the frames and the SSD. */
export default function ThrashingLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`th.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [policy, setPolicy] = useState<MpPolicy>(() => {
    const p = params.get("policy") as MpPolicy | null;
    return p && MP_POLICIES.includes(p) ? p : "global";
  });
  const [n, setN] = useState(() => clamp(Number(params.get("n")) || 4, 1, MP_LIMITS.programs));
  const [frames, setFrames] = useState(() => clamp(Number(params.get("frames")) || MP_DEFAULT.frames, 6, 24));
  const [delta, setDelta] = useState(() => clamp(Number(params.get("delta")) || MP_DEFAULT.delta, 2, 12));
  const [prepage, setPrepage] = useState(() => params.get("prepage") === "1");
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    follow: params.get("follow") === "1" || (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : clamp(Number(freezeParam), 0, 1);
  // Frames must be at least one per program.
  const m = Math.max(frames, n);

  // ---- Engine (pure) -------------------------------------------------------------------------
  const base = useMemo(() => ({ ...MP_DEFAULT, frames: m, policy, delta, prepage }), [m, policy, delta, prepage]);
  const run = useMemo(() => runThrashing({ ...base, programs: MP_PROGRAMS.slice(0, n) }), [base, n]);
  const steps = run.steps;
  const curve = useMemo(() => thrashingCurve(base).map((u, i) => [i + 1, Math.round(u * 1000) / 10] as [number, number]), [base]);
  const player = useStepPlayer(steps.length, INTERVAL, `${policy}|${n}|${m}|${delta}|${prepage}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const s = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    else if (s > 0) player.seek(s - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step.state;
  const phase = phaseOf(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const P = (p: number | null) => (p === null ? "" : String(p + 1));
  const now = step.t + step.dur;
  const used = st.stats.busy + st.stats.idle;
  const util = used ? st.stats.busy / used : 0;
  const runNs = st.stats.hits * MP_NS.hit;
  const faultNs = st.stats.busy - runNs;

  // ---- Text ----------------------------------------------------------------------------------
  const bodyOf = (s: MpStep): string => {
    const p = { p: P(s.prog), page: s.page ?? "", f: s.frame ?? "" };
    switch (s.kind) {
      case "fault":
        return k("step.fault", {
          ...p,
          victim: s.victim ? (s.victim.prog === s.prog ? k("step.victimOwn", { v: s.victim.page }) : k("step.victimOther", { vp: P(s.victim.prog), v: s.victim.page })) : "",
        });
      case "readStart":
        return k("step.readStart", { ...p, queue: s.state.ssdQueue.length ? k("step.readQueue", { n: s.state.ssdQueue.length }) : "" });
      case "idle":
        return k("step.idle", { d: formatNs(s.dur) });
      case "trim": {
        const prev = steps[steps.indexOf(s) - 1]?.state.frames ?? [];
        return k("step.trim", { ...p, pages: s.freed.map((i) => prev[i]?.page).join(", ") });
      }
      case "suspend":
      case "done":
        return k(`step.${s.kind}`, { ...p, n: s.freed.length });
      case "grow":
      case "shrink": {
        const ps = s.state.progs[s.prog ?? 0];
        return k(`step.${s.kind}`, { ...p, rate: pct(ps.rate ?? 0), a: ps.alloc ?? "" });
      }
      default:
        return k(`step.${s.kind}`, p);
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: MpStep): { out: string; back?: string } | null => {
    const p = { p: P(s.prog), page: s.page ?? "", f: s.frame ?? "" };
    switch (s.kind) {
      case "run":
        return { out: k("wire.run", p) };
      case "fault":
        return { out: k("wire.fault", p) };
      case "readStart":
        return { out: k("wire.doorbell", p) };
      case "readDone":
        return { out: k("wire.readDone", p) };
      case "switch":
        return { out: k("wire.switch", p) };
      case "trim":
      case "suspend":
      case "shrink":
      case "done":
        return s.freed.length ? { out: k("wire.free") } : null;
      default:
        return null;
    }
  };

  // ---- Numbers for the instruments ---------------------------------------------------------------
  const shownMs = INTERVAL / player.speed;
  const nextOf = (kind: MpKind) => steps.findIndex((s, i) => i > idx && s.kind === kind);
  const nextFault = nextOf("fault");
  const nextSuspend = nextOf("suspend");
  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: k(`callout.${id}`) }));
  const jumpToPhase = (i: number) => {
    const target = steps.findIndex((s, j) => j > idx && phaseOf(s.kind) === PHASES[i]);
    if (target >= 0) player.seek(target);
  };
  const progName = (p: number | null) => (p === null ? k("nobody") : k("prog", { p: P(p) }));

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const dot = (p: number) => <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: PROGRAM_COLOURS[p % PROGRAM_COLOURS.length] }} />;
  const cardA = (
    <PhaseCard
      // Upper-case the words only: "µs" must stay "µs".
      title={k("cardA", { t: "\u0000" }).toUpperCase().replace("\u0000", formatNs(step.t))}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      rows={[
        { label: k("row.running"), value: st.cpu === null ? k("nobody") : <>{dot(st.cpu)}{progName(st.cpu)}</>, tone: st.cpu === null ? "var(--ph3)" : undefined },
        { label: k("row.ready"), value: st.ready.length ? st.ready.map((p) => progName(p)).join(", ") : "—" },
        { label: k("row.ssd"), value: st.ssd ? <>{dot(st.ssd.prog)}{k("progPage", { p: P(st.ssd.prog), page: st.ssd.pages.join("+") })}</> : "—" },
        { label: k("row.queue"), value: st.ssdQueue.length ? st.ssdQueue.map((p) => progName(p)).join(", ") : "—", tone: st.ssdQueue.length > 1 ? "var(--ph3)" : undefined },
        { label: k("row.frames"), value: `${st.frames.filter(Boolean).length} / ${m}` },
        { label: k("row.util"), value: pct(util), tone: util < 0.5 && used > 0 ? "var(--ph3)" : undefined },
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

  const slider = (id: string, label: string, value: number, min: number, max: number, set: (v: number) => void, hint: string) => (
    <div>
      <div className="mb-1 flex items-center justify-between text-[13px] text-ink">
        <label htmlFor={id}>{label}</label>
        <span className="font-semibold tabular-nums">{value}</span>
      </div>
      <input id={id} type="range" min={min} max={max} value={value} onChange={(e) => set(Number(e.target.value))} className="w-full accent-[var(--ink)]" />
      <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{hint}</p>
    </div>
  );
  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";

  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <Gauge
          value={util * 100}
          min={0}
          max={100}
          ticks={[
            { v: 25, label: "25%" },
            { v: 50, label: "50%" },
            { v: 75, label: "75%" },
          ]}
          warnFrom={100}
          display={used ? String(Math.round(util * 100)) : "–"}
          unit={used ? "%" : ""}
          caption={k("gauge")}
        />
        <div>
          <label htmlFor="th-policy" className="mb-1 block text-[13px] text-ink">
            {k("policy")}
          </label>
          <select id="th-policy" value={policy} onChange={(e) => setPolicy(e.target.value as MpPolicy)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {MP_POLICIES.map((p) => (
              <option key={p} value={p}>
                {k(`policyName.${p}`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`policyAbout.${policy}`)}</p>
        </div>
        {slider("th-n", k("programs"), n, 1, MP_LIMITS.programs, setN, k("programsHint"))}
        {slider("th-frames", k("frames"), m, Math.max(6, n), 24, setFrames, k("framesHint"))}
        {policy === "ws" && slider("th-delta", k("delta"), delta, 2, 12, setDelta, k("deltaHint"))}
        <label className="flex cursor-pointer items-start gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={prepage} onChange={(e) => setPrepage(e.target.checked)} className="mt-0.5" />
          <span>
            {k("prepage")}
            <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-soft">{k("prepageHint")}</span>
          </span>
        </label>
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
          <p className="text-[11.5px] leading-snug text-ink-soft">{k("slow", { real: step.dur ? formatNs(step.dur) : "0 ns", shown: `${(shownMs / 1000).toFixed(1)} s` })}</p>
        </div>
        <div>
          <LiveChart
            title={k("chartTitle")}
            xLabel={k("chartX")}
            yLabel={k("chartY")}
            curve={curve}
            curveLabel={k("chartCurve")}
            xDomain={[1, MP_LIMITS.programs]}
            yDomain={[0, 100]}
            xTicks={Array.from({ length: MP_LIMITS.programs }, (_, i) => ({ v: i + 1, label: String(i + 1) }))}
            yTicks={[0, 25, 50, 75, 100].map((v) => ({ v, label: String(v) }))}
            dots={[{ x: n, y: Math.round(run.util * 1000) / 10, label: k("chartDot"), color: "var(--ph3)" }]}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("chartNote")}</p>
          <p className="mt-1 text-[11.5px] text-ink">{k("summary", { faults: st.stats.faults, reads: st.stats.reads, idle: formatNs(st.stats.idle) })}</p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button className={whatBtn} disabled={n >= MP_LIMITS.programs} onClick={() => setN((x) => Math.min(MP_LIMITS.programs, x + 1))}>
            {k("addProgram")}
          </button>
          <button className={whatBtn} onClick={() => setPolicy(policy === "ws" ? "global" : "ws")} aria-pressed={policy === "ws"}>
            {policy === "ws" ? k("useGlobal") : k("useWs")}
          </button>
          <button className={whatBtn} disabled={nextFault < 0} onClick={() => player.seek(nextFault)}>
            {k("nextFault")}
          </button>
          {policy === "ws" && (
            <button className={whatBtn} disabled={nextSuspend < 0} onClick={() => player.seek(nextSuspend)}>
              {k("nextSuspend")}
            </button>
          )}
        </div>
      </div>
    </SheetCard>
  );

  const shares = [runNs, faultNs, st.stats.idle, 0];
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <CycleStrip
        rowLabel={k("stripRow")}
        phases={PHASES.map((p, i) => ({ name: k(`phase.${p}`).toUpperCase(), ns: shares[i] }))}
        phase={phIdx}
        progress={1}
        legend={phaseNames}
        caption={k("stripCaption")}
        totalText={k("stripTotal", { t: formatNs(now) })}
        skipped={shares.map((x) => x <= 0)}
        skippedText={k("stripSkipped")}
      />
    </SheetCard>
  );

  const detail = (
    <ThrashingDetail
      steps={steps}
      idx={idx}
      L={{
        title: k("detail.title"),
        cpu: k("detail.cpu"),
        ssd: k("detail.ssd"),
        idle: k("detail.idle"),
        fault: k("detail.fault"),
        frames: k("detail.frames"),
        prog: t("th.prog" as MessageKey, { p: "{p}" }),
        state: { ready: k("state.ready"), running: k("state.running"), waiting: k("state.waiting"), suspended: k("state.suspended"), done: k("state.done") },
        free: k("detail.free"),
        loading: k("detail.loading"),
      }}
    />
  );

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <ThrashingMachine3D
        step={step}
        frames={m}
        programs={n}
        callouts={callouts}
        frameLabel={(s, i) => {
          const f = s.state.frames[i];
          if (!f) return { top: `#${i}`, sub: k("tile.free") };
          return { top: `P${f.prog + 1} p${f.page}`, sub: f.loading ? k("tile.loading") : `#${i}` };
        }}
        programLabel={(s, p) => ({ top: `P${p + 1}`, sub: k(`progTile.${s.state.progs[p].state}`) })}
        flowTag={flowTag}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((id) => [id, k(`callout.${id}`)])),
          about: Object.fromEntries(PARTS.map((id) => [id, k(`about.${id}`)])),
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
        lessonTo="/topic/m09-thrashing"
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
        onToggle={(id, on) => setLayers((x) => ({ ...x, [id]: on }))}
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
            heading: k("cardA", { t: formatNs(step.t) }),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
