import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { ThrMachine3D, type ThrPartId } from "@/visualizations/three/ThrMachine3D";
import { THREAD_SCENARIOS, amdahl, runThreads, type Model, type TEvent, type TEventKind, type ThreadsSetup, type ThreadsStep, type UThread } from "@/simulations/threads/engine";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { LiveChart } from "@/visualizations/sheet/LiveChart";
import { processHue } from "@/visualizations/processes/processColors";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;
const MODELS: Model[] = ["one-to-one", "many-to-one", "many-to-many"];
export const PHASES = ["create", "run", "wait", "end"] as const;
type Phase = (typeof PHASES)[number];

/** The event a tick is about: the most telling one when several happen in the same tick. */
const PRIORITY: TEventKind[] = ["block", "wake", "create", "exit", "join", "joined", "switchUser", "preempt", "task", "taskDone", "run"];
export function mainEvent(s: ThreadsStep): TEvent | null {
  for (const k of PRIORITY) {
    const e = s.events.find((x) => x.kind === k);
    if (e) return e;
  }
  return null;
}
export const phaseOf = (e: TEvent | null): Phase =>
  !e ? "run" : e.kind === "create" ? "create" : e.kind === "block" || e.kind === "wake" || e.kind === "join" || e.kind === "joined" ? "wait" : e.kind === "exit" ? "end" : "run";

/** Threads lab (Module 5): one process, several threads, a threading model and 1, 2 or 4 cores. */
export default function ThrLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`tl.${key}` as MessageKey, p);
  const o = (key: string, p?: Record<string, string | number>) => t(`thr.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (THREAD_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? THREAD_SCENARIOS[0]).id);
  const sc = THREAD_SCENARIOS.find((s) => s.id === id)!;
  const [model, setModel] = useState<Model>(() => {
    const m = params.get("model") as Model | null;
    return m && MODELS.includes(m) ? m : sc.setup.model;
  });
  const [cores, setCores] = useState(() => {
    const c = Number(params.get("cores"));
    return [1, 2, 4].includes(c) ? c : sc.setup.cores;
  });
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    follow: params.get("follow") === "1",
  });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const [p, setP] = useState(0.9);

  const choose = (x: string) => {
    const s = THREAD_SCENARIOS.find((y) => y.id === x)!;
    setId(x);
    setModel(s.setup.model);
    setCores(s.setup.cores);
  };

  // ---- Engine (pure) ----------------------------------------------------------------------------
  const setup: ThreadsSetup = useMemo(() => ({ ...sc.setup, model, cores }), [sc, model, cores]);
  const steps = useMemo(() => runThreads(setup), [setup]);
  const oneCore = useMemo(() => runThreads({ ...setup, cores: 1 }).length, [setup]);
  const player = useStepPlayer(steps.length, INTERVAL, JSON.stringify(setup));
  usePlaybackKeys(player);
  useEffect(() => {
    const n = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s.events.some((e) => e.kind === at)) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    else if (n > 1) setTimeout(() => player.seek(Math.min(n, steps.length) - 1), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step.state;
  const main = mainEvent(step);
  const phIdx = PHASES.indexOf(phaseOf(main));
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const threads = sc.setup.threads.map((x) => x.id);
  const colorOf = (ut: string) => `hsl(${processHue(Math.max(0, threads.indexOf(ut)))}, 55%, 46%)`;
  const specOf = (u: UThread) => setup.threads.find((x) => x.id === u.id)!;
  const coreOfUt = (ut: string) => st.cores.findIndex((c) => c.ut === ut);

  // ---- Text ---------------------------------------------------------------------------------------
  const evText = (e: TEvent) => o(`ev.${e.kind}`, { ut: e.ut ?? "", kt: e.kt ?? "", core: e.core ?? "", task: e.task ?? "", other: e.other ?? "" });
  const lines = step.events.filter((e) => e.kind !== "idle").flatMap((e) => (e.kind === "block" && model === "many-to-one" ? [evText(e), o("ev.blockAll")] : [evText(e)]));
  const body = lines.length ? lines.join(" ") : o("ev.none");
  const evTitle = (e: TEvent | null) => (e ? k(`wire.${e.kind}`, { ut: e.ut ?? "", kt: e.kt ?? "", core: e.core ?? Math.max(0, coreOfUt(e.ut ?? "")), task: e.task ?? "" }) : o("ev.none"));
  const utState = (ut: string) => {
    const u = st.users.find((x) => x.id === ut);
    if (!u) return k("ut.new");
    if (u.state === "running") return k("ut.running", { core: Math.max(0, coreOfUt(ut)) });
    if (u.state === "blocked") return specOf(u).code[u.pc]?.k === "join" ? k("ut.blockedJoin") : k("ut.blockedIo");
    return k(`ut.${u.state}`);
  };

  const memRows = [
    { id: "code", top: k("mem.code"), sub: k("mem.codeSub"), thread: null },
    { id: "data", top: k("mem.data"), sub: k("mem.dataSub", { n: st.sharedCounter }), thread: null },
    { id: "heap", top: k("mem.heap"), sub: sc.setup.tasks ? k("mem.heapQueue", { n: st.taskQueue.length }) : k("mem.heapSub"), thread: null },
    { id: "files", top: k("mem.files"), sub: k("mem.filesSub"), thread: null },
    ...threads.map((ut) => ({ id: `stack-${ut}`, top: k("mem.stack", { ut }), sub: k("mem.stackSub", { n: st.users.find((u) => u.id === ut)?.tls ?? 0 }), thread: ut })),
  ];

  const dot = (ut: string) => <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorOf(ut) }} />;
  const names = (xs: UThread[]) =>
    xs.length ? (
      <span>
        {xs.map((u, i) => (
          <span key={u.id}>
            {i > 0 && ", "}
            {dot(u.id)}
            {u.id}
          </span>
        ))}
      </span>
    ) : (
      k("none")
    );

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const nextOf = (kinds: TEventKind[]) => steps.findIndex((s, i) => i > idx && s.events.some((e) => kinds.includes(e.kind)));
  const cardA = (
    <PhaseCard
      title={k("cardA", { t: step.t, i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={evTitle(main)}
      body={<RichText text={body} />}
      onPhase={(i) => {
        const j = steps.findIndex((s, n) => n > idx && phaseOf(mainEvent(s)) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map((x) => !steps.some((s) => phaseOf(mainEvent(s)) === x))}
      rows={[
        ...step.ran.map((ut, i) => ({ label: k("row.core", { i }), value: ut ? <>{dot(ut)}{ut}</> : k("idle"), tone: ut ? undefined : "var(--ph3)" })),
        { label: k("row.ready"), value: names(st.users.filter((u) => u.state === "ready")) },
        { label: k("row.blocked"), value: names(st.users.filter((u) => u.state === "blocked")) },
        sc.setup.tasks ? { label: k("row.tasks"), value: `${st.tasksDone.length} / ${sc.setup.tasks}` } : { label: k("row.counter"), value: String(st.sharedCounter) },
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

  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
  const nextBlock = nextOf(["block"]);
  const nextCreate = nextOf(["create"]);
  const nextExit = nextOf(["exit"]);
  const speedHere = oneCore / steps.length;
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="tl-scenario" className="mb-1 block text-[13px] text-ink">
            {k("scenario")}
          </label>
          <select id="tl-scenario" value={id} onChange={(e) => choose(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {THREAD_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {o(`scenario.${s.id}.title`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{o(`scenario.${id}.about`)}</p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("model")}</div>
          <Segmented label={k("model")} value={model} onChange={(m) => setModel(m as Model)} options={MODELS.map((m) => ({ value: m, label: o(`models.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`modelAbout.${model}`)}</p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("cores")}</div>
          <Segmented label={k("cores")} value={cores} onChange={(c) => setCores(c as number)} options={[1, 2, 4].map((c) => ({ value: c, label: String(c) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">{o("measured", { a: oneCore, b: runThreads({ ...setup, cores: 2 }).length })}</p>
        </div>
        <div>
          <LiveChart
            title={k("amdahlTitle")}
            xLabel={k("amdahlX")}
            yLabel={k("amdahlY")}
            curve={Array.from({ length: 31 }, (_, i) => [1 + (i * 7) / 30, amdahl(p, 1 + (i * 7) / 30)] as [number, number])}
            curveLabel={k("amdahlCurve", { p })}
            xDomain={[1, 8]}
            yDomain={[0, 8]}
            xTicks={[1, 2, 4, 8].map((v) => ({ v, label: String(v) }))}
            yTicks={[0, 2, 4, 6, 8].map((v) => ({ v, label: String(v) }))}
            dots={[{ x: cores, y: Math.round(speedHere * 100) / 100, label: k("amdahlDot"), color: "var(--ph3)" }]}
          />
          <label className="mt-1 flex items-center gap-2 text-[12px] text-ink">
            {o("amdahl.p")} {p.toFixed(2)}
            <input type="range" min={0} max={1} step={0.05} value={p} onChange={(e) => setP(Number(e.target.value))} className="flex-1 accent-[var(--ink)]" aria-label={o("amdahl.p")} />
          </label>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{o("amdahl.result", { s: amdahl(p, cores).toFixed(2), max: p < 1 ? (1 / (1 - p)).toFixed(1) : "∞" })}</p>
        </div>
        <div className="space-y-1 text-[11.5px] leading-snug text-ink-soft">
          <p>{o("real.linux")}</p>
          <p>{o("real.windows")}</p>
          <p>{o("real.history")}</p>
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
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button className={whatBtn} disabled={nextCreate < 0} onClick={() => player.seek(nextCreate)}>
            {k("nextCreate")}
          </button>
          <button className={whatBtn} disabled={nextBlock < 0} onClick={() => player.seek(nextBlock)}>
            {k("nextBlock")}
          </button>
          <button className={whatBtn} disabled={nextExit < 0} onClick={() => player.seek(nextExit)}>
            {k("nextExit")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the cores over time (a Gantt chart drawn from the engine's `ran`).
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="group" aria-label={k("cardC")}>
        {Array.from({ length: cores }, (_, ci) => (
          <div key={ci} className="flex items-center gap-1">
            <span className="w-11 shrink-0 font-mono text-[11px] text-ink-soft">CPU{ci}</span>
            <div className="flex min-w-0 flex-1 gap-px">
              {steps.map((s, i) => {
                const ut = s.ran[ci];
                return (
                  <button
                    key={i}
                    onClick={() => player.seek(i)}
                    title={`t = ${s.t}: ${ut ?? k("idle")}`}
                    aria-label={`t = ${s.t}, CPU${ci}: ${ut ?? k("idle")}`}
                    className={`h-6 min-w-0 flex-1 overflow-hidden rounded-[2px] text-[9px] font-semibold text-white ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-45" : ""}`}
                    style={{ background: ut ? colorOf(ut) : "var(--hair)" }}
                  >
                    {ut ?? ""}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("ganttCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: the thread control blocks.
  const td = "px-1.5 py-0.5";
  const detail = (
    <div className="text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail.title").toUpperCase()}</div>
      <table className="w-full max-w-[640px] border-collapse font-mono text-[11.5px]" aria-label={k("detail.tcb")}>
        <thead className="border-b border-hair text-ink-soft">
          <tr>
            {(["thread", "state", "pc", "kt", "core", "cpu", "tls"] as const).map((c) => (
              <th key={c} className={`${td} text-start font-semibold`}>
                {o(`tcb.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {threads.map((ut) => {
            const u = st.users.find((x) => x.id === ut)!;
            const core = coreOfUt(ut);
            return (
              <tr key={ut} className={main?.ut === ut ? "bg-hair/50 font-semibold" : ""}>
                <td className={td}>
                  {dot(ut)}
                  {ut}
                </td>
                <td className={td}>{utState(ut)}</td>
                <td className={td}>{u.pc}</td>
                <td className={td}>{u.kt >= 0 ? `KT${u.kt}` : "—"}</td>
                <td className={td}>{core >= 0 ? `CPU${core}` : "—"}</td>
                <td className={td}>{u.cpuTicks}</td>
                <td className={td}>{u.tls}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-soft">{k("detail.shared")}</p>
    </div>
  );

  const PARTS: ThrPartId[] = [...(cores > 1 ? (["core0", "core1", "core2", "core3"] as ThrPartId[]).slice(0, cores) : (["core", "regs", "mmu"] as ThrPartId[])), "imc", "ring", "bus", "ram", "mem", "users", "kernels", "library", ...(sc.setup.tasks ? (["queue"] as ThrPartId[]) : []), "ssd", "pcie", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const flowTag = main ? { out: evTitle(main) } : null;
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <ThrMachine3D
        step={step}
        model={model}
        cores={cores}
        threads={threads}
        main={main}
        colorOf={colorOf}
        memRows={memRows}
        utLabel={(ut) => ({ top: ut, sub: utState(ut) })}
        ktLabel={(i) => {
          const kt = st.kernels[i];
          return { top: kt?.ut ? `${k("ktName", { i })} · ${kt.ut}` : k("ktName", { i }), sub: !kt ? "" : kt.state === "running" ? k("kt.running", { core: kt.core ?? 0 }) : k(`kt.${kt.state}`) };
        }}
        libraryLabel={{ top: k("library.top"), sub: k("library.sub") }}
        flowTag={flowTag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((x) => [x, k(`callout.${x}`)])),
          about: Object.fromEntries(PARTS.map((x) => [x, k(`about.${x}`)])),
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
        .filter((c) => (c.id !== "spreader" || layers.spreader) && (c.id !== "library" || model !== "one-to-one"))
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
        lessonTo="/topic/m05-process-vs-thread"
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
            heading: evTitle(main),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={body} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
