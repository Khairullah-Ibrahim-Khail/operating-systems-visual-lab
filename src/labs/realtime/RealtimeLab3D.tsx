import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Pause, Play, RotateCcw, SkipBack, SkipForward, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { RunqMachine3D, type RunqPartId, type RunqStep } from "@/visualizations/three/RunqMachine3D";
import { analyze, simulateRt, validateRt, type RtAlgorithm, type RtEventKind, type RtRun, type RtStep, type RtTask } from "@/simulations/realtime/engine";
import { RT_PRESETS, getRtPreset } from "@/labs/realtime-scheduling/presets";
import { RtTimeline } from "@/labs/realtime-scheduling/RtTimeline";
import { RtTaskDialog } from "@/labs/realtime-scheduling/RtTaskDialog";
import { colorMap } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1500;
const PARTS: RunqPartId[] = ["core", "apic", "regs", "imc", "ring", "bus", "ram", "kernel", "spreader"];
const PHASES = ["release", "check", "decide", "finish"] as const;
type Phase = (typeof PHASES)[number];
export const phaseOfRt = (k: RtEventKind): Phase => (k === "release" ? "release" : k === "miss" ? "check" : k === "preempt" || k === "run" ? "decide" : "finish");

/**
 * The machine draws one card per periodic task and, in the run queue, every released job that is not
 * finished, highest priority first (the running job included, as in the engine's state).
 */
export function toRunqStep(s: RtStep, ids: string[]): RunqStep {
  const queued = new Set(s.state.ready.map((j) => j.task));
  const pid = (s.data.task as string | undefined) ?? null;
  return {
    kind: s.kind === "run" ? "run" : s.kind,
    time: s.time,
    data: { ...s.data, ...(pid ? { pid } : {}), ...(s.kind === "run" ? { pick: 1 } : {}) },
    state: {
      cpu: { pid: s.kind === "complete" || s.kind === "idle" ? null : (s.state.running?.task ?? null) },
      readyQueues: [s.state.ready.map((j) => j.task)],
      deviceQueue: [],
      // Tasks with no released job wait for their next period: drawn like a finished process (grey).
      completed: ids.filter((id) => !queued.has(id)),
      ioRemaining: {},
    },
  };
}

/** The time of the task's next job release that has not happened by step `upTo` (null = none left in the run). */
export function nextRelease(run: RtRun, task: string, upTo: number) {
  const done = new Set(run.steps.slice(0, upTo + 1).filter((s) => s.kind === "release").map((s) => `${s.data.task}#${s.data.k}`));
  const r = run.releases.find((x) => x.task === task && !done.has(`${x.task}#${x.k}`));
  return r ? r.time : null;
}

/** Real-time scheduling lab (Module 4 / 16): periodic tasks under RMS or EDF on the PC. */
export default function RealtimeLab3D() {
  const { t, formatNumber } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`rx.${key}` as MessageKey, p);
  const ks = (key: string, p?: Record<string, string | number>) => t(`sx.${key}` as MessageKey, p);
  const kr = (key: string, p?: Record<string, string | number>) => t(`rt.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();

  const initial = getRtPreset(params.get("preset")) ?? RT_PRESETS[0];
  const [tasks, setTasks] = useState<RtTask[]>(initial.tasks);
  const [presetId, setPresetId] = useState(initial.id);
  const [algo, setAlgo] = useState<RtAlgorithm>(() => (params.get("algo") === "edf" ? "edf" : params.get("algo") === "rms" ? "rms" : initial.algo));
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    follow: params.get("follow") === "1" || (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const run = useMemo(() => simulateRt(tasks, algo), [tasks, algo]);
  const an = useMemo(() => analyze(tasks), [tasks]);
  const steps = run.steps;
  const ids = useMemo(() => tasks.map((x) => x.id), [tasks]);
  const cmap = useMemo(() => colorMap(ids), [ids]);
  const colours = useMemo(() => Object.fromEntries(ids.map((id) => [id, cmap[id].stroke])), [ids, cmap]);
  const period = (id: string) => tasks.find((x) => x.id === id)?.t ?? 0;

  const player = useStepPlayer(steps.length, INTERVAL, `${algo}|${JSON.stringify(tasks)}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const first = at === "end" ? steps.length - 1 : at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step.state;
  const phase = phaseOfRt(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const round = steps.filter((s) => s.time === step.time);
  const d = step.data;
  const job = d.task ? `${d.task}#${d.k}` : "";
  const keyOf = (j: { task: string; deadline: number }) => (algo === "rms" ? period(j.task) : j.deadline);
  const keyText = (j: { task: string; deadline: number }) => (algo === "rms" ? `T ${period(j.task)}` : `d ${j.deadline}`);

  const text = (() => {
    switch (step.kind) {
      case "release":
        return { title: kr("step.release.title"), body: [kr("step.release.body", { job, c: d.c, deadline: d.deadline }), k("how.release")] };
      case "run":
        return { title: kr("step.run.title"), body: [kr(`step.run.${algo}`, { job, key: d.key, candidates: d.candidates })] };
      case "preempt":
        return { title: kr("step.preempt.title"), body: [kr(`step.preempt.${algo}`, { job, by: `${d.by}#${d.byK}`, key: d.key }), k("how.preempt")] };
      case "complete":
        return {
          title: kr("step.complete.title"),
          body: [kr(Number(d.late) > 0 ? "step.complete.late" : "step.complete.ok", { job, time: step.time, response: d.response, deadline: d.deadline, late: d.late }), k("how.complete")],
        };
      case "miss":
        return { title: kr("step.miss.title"), body: [kr("step.miss.body", { job, remaining: d.remaining, time: step.time }), k("how.miss")] };
      default:
        return { title: kr("step.idle.title"), body: [kr("step.idle.body", { time: step.time, end: step.end ?? step.time })] };
    }
  })();
  const bodyText = text.body.join("\n\n");

  const jobOf = (id: string) => st.ready.find((j) => j.task === id) ?? null;
  const pcbLabel = (id: string) => {
    const j = jobOf(id);
    if (st.running?.task === id && step.kind !== "complete") return { top: id.slice(0, 7), sub: k("pcb.run", { k: st.running.k }) };
    if (j) return { top: id.slice(0, 7), sub: k("pcb.ready", { k: j.k }) };
    const next = nextRelease(run, id, idx);
    return { top: id.slice(0, 7), sub: next === null ? k("pcb.end") : k("pcb.sleep", { t: next }) };
  };
  const chipLabel = (_id: string, i: number) => {
    const j = st.ready[i];
    return j ? { top: `${j.task}#${j.k}`.slice(0, 7), sub: keyText(j) } : { top: _id, sub: "" };
  };
  const flowTag = (s: RunqStep): { out: string; back?: string } | null => {
    const p = (s.data.pid as string | undefined) ?? "";
    const jb = p ? `${p}#${s.data.k}` : "";
    switch (s.kind) {
      case "release":
        return { out: k("wire.release", { job: jb }) };
      case "run":
        return { out: k("wire.pick"), back: jb };
      case "preempt":
        return { out: k("wire.preempt", { job: jb }) };
      case "complete":
        return { out: k("wire.complete", { job: jb }) };
      default:
        return null;
    }
  };
  const machineStep = useMemo(() => toRunqStep(step, ids), [step, ids]);

  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: ks(`callout.${id}`) }));
  const jumpToPhase = (i: number) => {
    const target = round.find((s) => phaseOfRt(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const missedSoFar = run.misses.filter((x) => x.time <= step.time).length;
  const cardA = (
    <PhaseCard
      title={k("cardA", { t: step.time }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={text.title}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !round.some((s) => phaseOfRt(s.kind) === p))}
      rows={[
        { label: k("row.algo"), value: kr(`algo.${algo}`) },
        { label: k("row.cpu"), value: st.running && step.kind !== "complete" ? <span style={{ color: colours[st.running.task] }}>{`${st.running.task}#${st.running.k}`}</span> : k("row.idle") },
        { label: k("row.ready"), value: st.ready.map((j) => `${j.task}#${j.k}`).join(" → ") || "—" },
        { label: k("row.missed"), value: <span className={missedSoFar ? "font-bold text-danger" : ""}>{missedSoFar}</span> },
      ]}
    />
  );

  const controls = (
    <div className="flex items-center gap-2">
      <button onClick={player.prev} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={ks("prev")}>
        <SkipBack size={16} />
      </button>
      <button onClick={player.playing ? player.pause : player.play} className="rounded-full bg-ink p-2.5 text-panel" aria-label={player.playing ? ks("pause") : ks("play")}>
        {player.playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button onClick={player.next} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={ks("next")}>
        <SkipForward size={16} />
      </button>
      <button onClick={player.reset} className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40" aria-label={ks("restart")}>
        <RotateCcw size={16} />
      </button>
      <span className="ml-1 pr-1 text-[12px] tabular-nums text-ink-soft">
        {idx + 1} / {steps.length}
      </span>
    </div>
  );

  const verdict = (ok: boolean) => (ok ? <Check size={14} className="text-success" aria-label={k("yes")} /> : <X size={14} className="text-danger" aria-label={k("no")} />);
  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
  const nextOf = (kinds: RtEventKind[]) => {
    const j = steps.findIndex((s, i) => i > idx && kinds.includes(s.kind));
    return j >= 0 ? j : steps.findIndex((s) => kinds.includes(s.kind));
  };

  const cardB = (
    <SheetCard letter="B" title={ks("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1 text-[13px] text-ink">{kr("algoSwitch")}</div>
          <Segmented label={kr("algoSwitch")} value={algo} onChange={(v: RtAlgorithm) => setAlgo(v)} options={(["rms", "edf"] as const).map((a) => ({ value: a, label: a.toUpperCase() }))} />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{kr(`about.${algo}`)}</p>
        </div>
        <div>
          <label className="mb-1 block text-[13px] text-ink" htmlFor="rx-preset">
            {kr("examples")}
          </label>
          <select
            id="rx-preset"
            value={presetId}
            onChange={(e) => {
              const p = getRtPreset(e.target.value);
              if (!p) return;
              setPresetId(p.id);
              setTasks(p.tasks);
            }}
            className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] text-ink"
          >
            {presetId === "" && <option value="">{k("custom")}</option>}
            {RT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {kr(`preset.${p.id}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="mb-1 flex items-baseline justify-between text-[13px] text-ink">
            <span>{kr("taskSet")}</span>
            <button onClick={() => setEditing(true)} className="text-[12px] font-semibold text-ink underline underline-offset-2">
              {kr("editTasks")}
            </button>
          </div>
          <table className="w-full text-[12px] text-ink" aria-label={kr("taskSet")}>
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal">{kr("col.task")}</th>
                <th className="text-right font-normal">C</th>
                <th className="text-right font-normal">T</th>
                <th className="text-right font-normal">D</th>
                <th className="text-right font-normal">C/T</th>
                <th className="text-right font-normal">{k("col.missed")}</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((x) => (
                <tr key={x.id} className="border-t border-hair">
                  <td className="py-0.5 font-semibold" style={{ color: colours[x.id] }}>
                    {x.id}
                  </td>
                  <td className="py-0.5 text-right tabular-nums">{x.c}</td>
                  <td className="py-0.5 text-right tabular-nums">{x.t}</td>
                  <td className="py-0.5 text-right tabular-nums">{x.d ?? x.t}</td>
                  <td className="py-0.5 text-right tabular-nums">{formatNumber(x.c / x.t, 3)}</td>
                  <td className={`py-0.5 text-right tabular-nums ${st.stats[x.id]?.missed ? "font-bold text-danger" : ""}`}>{st.stats[x.id]?.missed ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div role="group" aria-label={kr("tests")}>
          <div className="mb-1 text-[13px] text-ink">{kr("tests")}</div>
          <dl className="text-[12px] text-ink">
            <div className="flex justify-between border-b border-hair py-1">
              <dt>{kr("utilization")}</dt>
              <dd className="font-semibold tabular-nums">U = {formatNumber(an.utilization, 3)}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-hair py-1">
              <dt title={kr("boundHint")}>{kr("rmsBound", { n: tasks.length })}</dt>
              <dd className="flex items-center gap-1.5 tabular-nums">
                {formatNumber(an.rmsBound, 3)} {an.implicitDeadlines && verdict(an.rmsBoundPasses)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-hair py-1">
              <dt title={kr("rtaHint")}>{kr("rmsExact")}</dt>
              <dd>{verdict(an.rmsExact)}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-1">
              <dt>{kr("edfTest")}</dt>
              <dd>{an.implicitDeadlines ? verdict(an.edfPasses) : <span className="text-ink-soft">—</span>}</dd>
            </div>
          </dl>
          <p className="mt-1 text-[11px] leading-snug text-ink-soft">
            {kr("responseTimes")}: {tasks.map((x) => `${x.id} ${an.responseTimes[x.id] ?? "✕"}`).join(" · ")}
          </p>
        </div>
        <div role="group" aria-label={k("real.linuxTitle")}>
          <div className="mb-1 text-[13px] text-ink">{k("real.linuxTitle")}</div>
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`real.linux.${algo}`)}</p>
        </div>
        <div role="group" aria-label={k("real.windowsTitle")}>
          <div className="mb-1 text-[13px] text-ink">{k("real.windowsTitle")}</div>
          <p className="text-[11.5px] leading-snug text-ink-soft">{k("real.windows")}</p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{ks("speed")}</div>
          <Segmented
            label={ks("speed")}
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
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{ks("whatIf").toUpperCase()}</span>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, nextOf(["release"])))}>
            {k("to.release")}
          </button>
          <button className={whatBtn} disabled={!steps.some((s) => s.kind === "preempt")} onClick={() => player.seek(Math.max(0, nextOf(["preempt"])))}>
            {k("to.preempt")}
          </button>
          <button className={whatBtn} disabled={!steps.some((s) => s.kind === "miss")} onClick={() => player.seek(Math.max(0, nextOf(["miss"])))}>
            {k("to.miss")}
          </button>
          <button className={whatBtn} onClick={() => setAlgo(algo === "rms" ? "edf" : "rms")}>
            {k(`to.${algo === "rms" ? "edf" : "rms"}`)}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const seekTime = (tm: number) => {
    let best = 0;
    for (let i = 0; i < steps.length; i++) if (steps[i].time <= tm) best = i;
    player.seek(best);
  };
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="h-[150px]">
        <RtTimeline
          tasks={tasks}
          run={run}
          now={step.end ?? step.time}
          colors={cmap}
          focusTask={(d.task as string | undefined) ?? null}
          onSeek={seekTime}
          labels={{ cpu: "CPU", idle: kr("idle"), release: kr("release"), deadline: kr("deadline"), miss: kr("miss") }}
          minRow={26}
        />
      </div>
      <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("timelineNote")}</p>
    </SheetCard>
  );

  // Detail A: the jobs the scheduler compares, with the key it compares them by.
  const candidates = step.kind === "run" ? st.ready : step.kind === "preempt" ? st.ready : [];
  const detail = (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail.title").toUpperCase()}</div>
      <div className="flex min-h-[72px] flex-wrap items-start gap-4">
        <div className="min-w-[200px] max-w-[340px] flex-1" role="group" aria-label={k("detail.decision")}>
          <div className="mb-1 text-[11px] text-ink-soft">{k(`detail.rule.${algo}`)}</div>
          {candidates.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {[...candidates]
                .sort((a, b) => keyOf(a) - keyOf(b))
                .map((j) => {
                  const chosen = step.kind === "run" ? j.task === d.task && j.k === d.k : j.task === d.by && j.k === d.byK;
                  return (
                    <span key={`${j.task}#${j.k}`} className="rounded-md px-2 py-0.5 font-mono text-[11.5px] text-ink" style={{ border: `2px solid ${chosen ? colours[j.task] : "var(--hair)"}`, fontWeight: chosen ? 700 : 400 }}>
                      {j.task}#{j.k} <span className="text-ink-soft">{keyText(j)}</span>
                      {chosen ? " ✓" : ""}
                    </span>
                  );
                })}
            </div>
          ) : step.kind === "miss" ? (
            <p className="text-[11.5px] font-semibold text-danger">{k("detail.miss", { job, time: step.time, left: d.remaining })}</p>
          ) : (
            <p className="text-[11.5px] text-ink-soft">{k("detail.noDecision")}</p>
          )}
        </div>
        <div className="min-w-[240px] flex-[2]" role="group" aria-label={k("detail.ready")}>
          <div className="mb-1 text-[11px] text-ink-soft">{k("detail.ready")}</div>
          {st.ready.length === 0 ? (
            <p className="text-[11.5px] text-ink-soft">{kr("emptyQueue")}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              {st.ready.map((j, i) => {
                const onCpu = st.running && st.running.task === j.task && st.running.k === j.k && step.kind !== "complete";
                const late = j.deadline <= step.time;
                return (
                  <span key={`${j.task}#${j.k}`} className="flex items-center">
                    {i > 0 && <span className="px-0.5 text-ink-soft">→</span>}
                    <span className="rounded-md px-1.5 py-0.5 font-mono text-[11.5px] text-white" style={{ background: colours[j.task], outline: onCpu ? "2px solid var(--ink)" : late ? "2px solid var(--danger)" : undefined }}>
                      {j.task}#{j.k}
                      <span className="ml-1 opacity-90">
                        {keyText(j)} · {kr("left", { n: j.remaining })}
                      </span>
                      {onCpu && <span className="ml-1 font-bold">CPU</span>}
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <RunqMachine3D
        step={machineStep}
        ids={ids}
        colours={colours}
        pcbLabel={pcbLabel}
        chipLabel={chipLabel}
        callouts={callouts}
        flowTag={flowTag}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((id) => [id, ks(`callout.${id}`)])),
          about: Object.fromEntries(PARTS.map((id) => [id, id === "kernel" ? k("kernelAbout") : ks(`partAbout.${id}`)])),
          busy: ks("hover.busy"),
          idle: ks("hover.idle"),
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
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), ks("crumbs.lab")]}
        lessonTo="/topic/m04-realtime-fundamentals"
        lessonLabel={ks("lesson")}
        fig={k("fig")}
        figText={k("figText")}
        views={{
          label: ks("view.label"),
          value: view,
          options: (["3d", "2d"] as const).map((v) => ({ id: v, label: ks(`view.${v}`) })),
          onChange: (v) => setView(v as "3d" | "2d"),
        }}
        showLabel={ks("show")}
        toggles={layerIds.map((l) => ({ id: l, label: ks(`layer.${l}`), on: layers[l] }))}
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
          start: ks("present.start"),
          stop: ks("present.stop"),
          play: ks("play"),
          pause: ks("pause"),
          player,
          caption: {
            badge: phaseNames[phIdx],
            badgeColor: `var(--ph${phIdx + 1})`,
            heading: text.title,
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
      {editing && (
        <RtTaskDialog
          tasks={tasks}
          onClose={() => setEditing(false)}
          onApply={(next) => {
            setTasks(next);
            setPresetId("");
            setEditing(false);
          }}
          validate={validateRt}
        />
      )}
    </MotionBudget.Provider>
  );
}
