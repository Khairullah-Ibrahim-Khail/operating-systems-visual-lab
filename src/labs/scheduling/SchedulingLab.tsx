import { useEffect, useMemo, useState } from "react";
import { METRICS, MetricsView, type Metric } from "@/labs/cpu-scheduling/explorer/MetricsView";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useMsg } from "@/shared/hooks/useMsg";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { RunqMachine3D, type RunqPartId } from "@/visualizations/three/RunqMachine3D";
import { simulateCpu } from "@/simulations/cpu-scheduling/engine";
import { validateCpuInput } from "@/simulations/cpu-scheduling/validate";
import { DEFAULT_CONFIG, OS_ALGORITHMS, PREEMPTIVE, osOf, priorityKind, type CpuAlgorithm, type OsModel, type SchedulerConfig, type TraceKind, type TraceStep } from "@/simulations/cpu-scheduling/types";
import { CPU_PRESETS, OS_PRESET, getPreset } from "@/labs/cpu-scheduling/presets";
import { buildStepView } from "@/labs/cpu-scheduling/explorer/stepView";
import { GanttChart } from "@/visualizations/charts/GanttChart";
import { colorMap } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1500;
const OSES: OsModel[] = ["textbook", "linux", "windows"];
const PARTS: RunqPartId[] = ["core", "apic", "regs", "imc", "ring", "bus", "ram", "kernel", "ssd", "ioq", "spreader"];
const PHASES = ["event", "decide", "switch", "run"] as const;
type Phase = (typeof PHASES)[number];
export const phaseOfKind = (k: TraceKind): Phase =>
  k === "select" ? "decide" : k === "switch" || k === "dispatch" ? "switch" : k === "run" || k === "idle" || k === "exit" || k === "block" ? "run" : "event";

/** Algorithms this lab offers for each system (the recorded-trace replay stays in the explorer). */
export const LAB_ALGOS: Record<OsModel, CpuAlgorithm[]> = {
  textbook: [...OS_ALGORITHMS.textbook],
  linux: OS_ALGORITHMS.linux.filter((a) => a !== "linux-trace"),
  windows: [...OS_ALGORITHMS.windows],
};
/** Workloads offered for each system. */
const presetsFor = (os: OsModel) =>
  CPU_PRESETS.filter((p) => (os === "textbook" ? !p.id.startsWith("linux") && !p.id.startsWith("windows") && !p.id.startsWith("rms") : p.id.startsWith(os)));

/** The workload to use for this algorithm: the chosen one if its values fit the algorithm (nice, real-time
 *  priority, deadline…), otherwise the first workload of this system whose values do. */
export function fitPreset(os: OsModel, algo: CpuAlgorithm, current: string): string {
  // The priority column means different things: a nice value, a real-time priority, a deadline, a Windows
  // priority. A workload written for one of these must not be read as another, even if the numbers fit.
  const OS_KINDS = ["nice", "rt", "deadline", "win"];
  const want = priorityKind(algo);
  const fits = (id: string) => {
    const p = getPreset(id);
    if (!p) return false;
    const has = p.config?.algorithm ? priorityKind(p.config.algorithm) : null;
    if (want && has && want !== has && OS_KINDS.includes(want) && OS_KINDS.includes(has)) return false;
    return validateCpuInput(p.processes.map((x) => ({ ...x })), { ...DEFAULT_CONFIG, ...p.config, algorithm: algo }).ok;
  };
  if (fits(current)) return current;
  return presetsFor(os).find((p) => fits(p.id))?.id ?? current;
}

/** One "round" of the scheduler: the events up to and including the next run (or idle) span. */
export function roundsOf(steps: TraceStep[]): number[] {
  const out: number[] = [];
  let r = 0;
  for (const s of steps) {
    out.push(r);
    if (s.kind === "run" || s.kind === "idle") r++;
  }
  return out;
}

/** CPU scheduling lab (Module 4) on the PC: textbook algorithms, Linux and Windows schedulers. */
export default function SchedulingLab() {
  const { t, formatNumber } = useI18n();
  const m = useMsg();
  const k = (key: string, p?: Record<string, string | number>) => t(`sx.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();

  const [os, setOs] = useState<OsModel>(() => {
    const a = params.get("algo") as CpuAlgorithm | null;
    if (a && LAB_ALGOS[osOf(a)].includes(a)) return osOf(a);
    const o = params.get("os") as OsModel | null;
    return o && OSES.includes(o) ? o : "textbook";
  });
  const [algo, setAlgo] = useState<CpuAlgorithm>(() => {
    const a = params.get("algo") as CpuAlgorithm | null;
    if (a && LAB_ALGOS[os].includes(a)) return a;
    return (getPreset(params.get("preset"))?.config?.algorithm as CpuAlgorithm | undefined) ?? LAB_ALGOS[os][0];
  });
  const [presetId, setPresetId] = useState<string>(() => {
    const p = getPreset(params.get("preset"));
    return fitPreset(os, algo, p && presetsFor(os).some((x) => x.id === p.id) ? p.id : OS_PRESET[os]);
  });
  const [quantum, setQuantum] = useState<number>(() => Number(params.get("q")) || 0);
  const [cpus, setCpus] = useState<number>(() => ([2, 4].includes(Number(params.get("cpus"))) ? Number(params.get("cpus")) : 1));
  /** Multilevel queues use their lanes for the levels, so the engine runs them on one CPU only. */
  const multilevel = (a: CpuAlgorithm) => a === "mlq" || a === "mlfq";
  type View = "3d" | "2d" | "measures";
  const [view, setView] = useState<View>(() => {
    const v = params.get("view");
    if (v === "2d" || v === "measures") return v;
    return params.get("metric") ? "measures" : "3d";
  });
  const [metric, setMetric] = useState<Metric>(() => (METRICS.find((x) => x === params.get("metric")) as Metric | undefined) ?? "turnaround");
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    follow: params.get("follow") === "1" || (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const changeOs = (o: OsModel) => {
    setOs(o);
    setAlgo(LAB_ALGOS[o][0]);
    setPresetId(fitPreset(o, LAB_ALGOS[o][0], OS_PRESET[o]));
    setQuantum(0);
  };

  const preset = getPreset(presetId) ?? getPreset(OS_PRESET[os])!;
  const input = useMemo(() => {
    const config: SchedulerConfig = { ...DEFAULT_CONFIG, ...preset.config, algorithm: algo };
    if (quantum > 0) config.quantum = quantum;
    if (cpus > 1 && !multilevel(algo)) config.cpus = cpus;
    const aging = Number(params.get("aging"));
    if (aging > 0) config.agingInterval = aging;
    const v = validateCpuInput(preset.processes.map((p) => ({ ...p })), config);
    return v.ok ? v.value : { processes: preset.processes.map((p) => ({ ...p, queue: Math.min(Math.max(0, p.queue || 0), config.mlqQueues.length - 1) })), config };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, algo, quantum, cpus]);
  const sim = useMemo(() => simulateCpu(input.processes, input.config), [input]);
  const steps = sim.trace;
  const rounds = useMemo(() => roundsOf(steps), [steps]);
  const ids = useMemo(() => input.processes.map((p) => p.id), [input]);
  const cmap = useMemo(() => colorMap(ids), [ids]);
  const colours = useMemo(() => Object.fromEntries(ids.map((id) => [id, cmap[id].stroke])), [ids, cmap]);

  const player = useStepPlayer(steps.length, INTERVAL, JSON.stringify(input));
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const first = at === "end" ? steps.length - 1 : at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const ctx = { t, m, fmt: (n: number, d = 2) => formatNumber(n, d), config: input.config, processes: input.processes, result: sim.result };
  const views = useMemo(() => steps.map((s) => buildStepView(s, ctx)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [steps, t]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const sv = views[idx];
  const phase = phaseOfKind(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const round = steps.filter((_, i) => rounds[i] === rounds[idx]);
  const bodyText = sv.body.join("\n\n");
  const pid = (step.data.pid as string | undefined) ?? null;

  const st = step.state;
  const nCpu = input.config.cpus ?? 1;
  const fairKey = (id: string) => (st.fair ? (st.fair.keyedBy === "deadline" ? st.fair.deadline[id] : st.fair.vruntime[id]) : 0);
  const levelName = (lv: number) => (nCpu > 1 ? `CPU${lv}` : k("detail.level", { n: lv }));
  /** Policies that pick by a priority number: show each chip's current (effective) priority. */
  const byPrio = algo === "win-priority" || algo === "linux-fifo" || algo === "linux-rr" || algo === "priority-np" || algo === "priority-p";
  const stateOf = (id: string) =>
    st.cpu.pid === id ? "run" : st.readyQueues.some((q) => q.includes(id)) ? "ready" : st.deviceQueue.includes(id) ? "wait" : st.completed.includes(id) ? "done" : "new";
  const pcbLabel = (id: string) => ({ top: id.slice(0, 7), sub: k(`pcb.${stateOf(id)}`, { left: st.cpuLeft[id] ?? 0 }) });
  const multiLevel = st.readyQueues.length > 1;
  const chipLabel = (id: string) => {
    const lv = st.readyQueues.findIndex((q) => q.includes(id));
    if (st.fair) return { top: id.slice(0, 6), sub: `${formatNumber(st.fair.keyedBy === "deadline" ? st.fair.deadline[id] : st.fair.vruntime[id], 1)}` };
    return { top: id.slice(0, 6), sub: multiLevel ? `L${lv}` : "" };
  };
  const flowTag = (s: TraceStep): { out: string; back?: string } | null => {
    const p = (s.data.pid as string | undefined) ?? "";
    switch (s.kind) {
      case "timer":
        return { out: k("wire.timer") };
      case "select":
        return { out: k("wire.select"), back: p };
      case "switch":
        return { out: k("wire.switch", { pid: p }) };
      case "preempt":
      case "resched":
        return { out: k("wire.requeue", { pid: p }) };
      case "arrival":
        return { out: k("wire.arrival", { pid: p }) };
      case "exit":
        return { out: k("wire.exit", { pid: p }) };
      case "block":
        return { out: k("wire.block", { pid: p }) };
      case "wake":
        return { out: k("wire.wake", { pid: p }) };
      default:
        return null;
    }
  };

  // With several cores the core, timer and register callouts name all of them.
  const partName = (id: RunqPartId) =>
    nCpu > 1 && (id === "core" || id === "apic" || id === "regs") ? k(`callout.${id === "core" ? "cores" : id}N`, { n: nCpu }) : k(`callout.${id}`);
  const partAbout = (id: RunqPartId) => (nCpu > 1 && id === "core" ? k("partAbout.coresN") : k(`partAbout.${id}`));
  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: partName(id) }));
  const jumpToPhase = (i: number) => {
    const target = round.find((s) => phaseOfKind(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{nCpu > 1 ? k("storyMulti", { n: nCpu }) : k("story")}</p>
    </div>
  );

  const cardA = (
    <PhaseCard
      title={k("cardA", { t: formatNumber(step.time, 1) }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={sv.title}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !round.some((s) => phaseOfKind(s.kind) === p))}
      rows={[
        { label: k("row.algo"), value: t(`sim.cpu.algo.${algo}` as MessageKey) },
        nCpu > 1
          ? {
              label: k("row.cores"),
              value: (st.cores ?? []).map((c, i) => {
                const on = typeof step.data.on === "string" ? (step.data.on as string).split("|")[i] : (c.pid ?? "-");
                return (
                  <span key={i} className="block">
                    CPU{i}{" "}
                    <span style={{ color: on && on !== "-" ? colours[on] : undefined }}>{on && on !== "-" ? on : k("row.coreIdle")}</span>
                  </span>
                );
              }),
            }
          : { label: k("row.cpu"), value: st.cpu.pid ? <span style={{ color: colours[st.cpu.pid] }}>{st.cpu.pid}</span> : k("row.idle") },
        ...(nCpu > 1 ? [] : [{ label: k("row.mode"), value: k(`mode.${st.cpu.mode}`) }]),
        {
          label: k("row.ready"),
          value:
            nCpu > 1
              ? st.readyQueues.map((q, i) => (
                  <span key={i} className="block">
                    {k("row.readyPer", { i, list: q.join(" → ") || "—" })}
                  </span>
                ))
              : st.readyQueues.flat().join(" → ") || "—",
        },
        { label: k("row.io"), value: st.deviceQueue.join(" → ") || "—" },
        { label: k("row.done"), value: `${st.completed.length} / ${ids.length}` },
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
  const nextOf = (kinds: TraceKind[]) => {
    const j = steps.findIndex((s, i) => i > idx && kinds.includes(s.kind));
    return j >= 0 ? j : steps.findIndex((s) => kinds.includes(s.kind));
  };
  const usesQuantum = algo === "rr" || algo === "lottery" || algo === "linux-rr";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("system")}</div>
          <Segmented label={k("system")} value={os} onChange={(v: OsModel) => changeOs(v)} options={OSES.map((o) => ({ value: o, label: k(`os.${o}`) }))} />
        </div>
        <div>
          <label className="mb-1 block text-[13px] text-ink" htmlFor="sx-algo">
            {k("algo")}
          </label>
          <select id="sx-algo" value={algo} onChange={(e) => {
              const a = e.target.value as CpuAlgorithm;
              setAlgo(a);
              setPresetId((cur) => fitPreset(os, a, cur));
            }} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] text-ink">
            {LAB_ALGOS[os].map((a) => (
              <option key={a} value={a}>
                {t(`sim.cpu.algo.${a}` as MessageKey)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{PREEMPTIVE.has(algo) ? k("preemptive") : k("nonPreemptive")}</p>
        </div>
        <div>
          <label className="mb-1 block text-[13px] text-ink" htmlFor="sx-preset">
            {k("workload")}
          </label>
          <select id="sx-preset" value={presetId} onChange={(e) => setPresetId(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] text-ink">
            {presetsFor(os).map((p) => (
              <option key={p.id} value={p.id} disabled={fitPreset(os, algo, p.id) !== p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        {usesQuantum && (
          <div>
            <div className="mb-1 flex justify-between text-[13px] text-ink">
              <span>{k("quantum")}</span>
              <span className="tabular-nums">{input.config.quantum}</span>
            </div>
            <input type="range" min={1} max={8} value={input.config.quantum} onChange={(e) => setQuantum(Number(e.target.value))} className="w-full" aria-label={k("quantum")} />
          </div>
        )}
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("cpus")}</div>
          <Segmented label={k("cpus")} value={multilevel(algo) ? 1 : cpus} onChange={(v: number) => setCpus(v)} options={[1, 2, 4].map((n) => ({ value: n, label: String(n) }))} />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{multilevel(algo) ? k("cpusMultilevel") : nCpu > 1 ? k("cpusNote", { n: nCpu, m: sim.result.migrations }) : k("cpusOne")}</p>
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("results")}</div>
          <table className="w-full text-[12px] text-ink" aria-label={k("results")}>
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal">{k("col.p")}</th>
                <th className="text-right font-normal">{k("col.ct")}</th>
                <th className="text-right font-normal">{k("col.tat")}</th>
                <th className="text-right font-normal">{k("col.wt")}</th>
                <th className="text-right font-normal">{k("col.rt")}</th>
              </tr>
            </thead>
            <tbody>
              {ids.map((id) => {
                const f = st.finished[id];
                return (
                  <tr key={id} className="border-t border-hair">
                    <td className="py-0.5" style={{ color: colours[id] }}>
                      {id}
                    </td>
                    <td className="py-0.5 text-right tabular-nums">{f ? formatNumber(f.completion, 1) : "…"}</td>
                    <td className="py-0.5 text-right tabular-nums">{f ? formatNumber(f.turnaround, 1) : "…"}</td>
                    <td className="py-0.5 text-right tabular-nums">{f ? formatNumber(f.waiting, 1) : "…"}</td>
                    <td className="py-0.5 text-right tabular-nums">{f ? formatNumber(f.response, 1) : "…"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {ids.every((id) => st.finished[id])
              ? k("averages", {
                  wt: formatNumber(sim.result.averages.waiting, 2),
                  tat: formatNumber(sim.result.averages.turnaround, 2),
                  rt: formatNumber(sim.result.averages.response, 2),
                  cs: sim.result.switchCount,
                })
              : k("averagesLater", { n: ids.filter((id) => st.finished[id]).length, total: ids.length })}
          </p>
        </div>
        {sv.linux && (
          <div role="group" aria-label={k("real")}>
            <div className="mb-1 text-[13px] text-ink">{sv.noteTitle ?? k("real")}</div>
            <p className="text-[11.5px] leading-snug text-ink-soft">{sv.linux}</p>
          </div>
        )}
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
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, nextOf(["select"])))}>
            {k("to.select")}
          </button>
          <button className={whatBtn} disabled={!steps.some((s) => s.kind === "preempt" || s.kind === "resched")} onClick={() => player.seek(Math.max(0, nextOf(["preempt", "resched"])))}>
            {k("to.preempt")}
          </button>
          <button className={whatBtn} disabled={!steps.some((s) => s.kind === "block")} onClick={() => player.seek(Math.max(0, nextOf(["block"])))}>
            {k("to.block")}
          </button>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, nextOf(["switch", "dispatch"])))}>
            {k("to.switch")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <GanttChart
        segments={sim.result.gantt}
        rows={sim.result.cpuGantt?.map((segments, i) => ({ label: `CPU${i}`, segments }))}
        colors={cmap}
        total={sim.result.makespan}
        upTo={step.end ?? step.time}
        arrivals={input.processes.map((p) => ({ pid: p.id, time: p.arrival }))}
        ioSegments={sim.result.ioGantt.length ? sim.result.ioGantt : undefined}
        fit
        compact
        onSeek={(time) => {
          const j = steps.findIndex((s) => (s.end ?? s.time) >= time);
          if (j >= 0) player.seek(j);
        }}
      />
      <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("ganttNote")}</p>
    </SheetCard>
  );

  const detail = (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail.title").toUpperCase()}</div>
      <div className="flex min-h-[96px] flex-wrap items-start gap-4">
        <div className="min-w-[200px] max-w-[320px] flex-1" role="group" aria-label={k("detail.decision")}>
          <div className="mb-1 text-[11px] text-ink-soft">{sv.candidates ? sv.candidates.label : k("detail.decision")}</div>
          {sv.candidates && sv.candidates.rows.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {sv.candidates.rows.map((r) => (
                <span
                  key={r.pid}
                  className="rounded-md px-2 py-0.5 font-mono text-[11.5px] text-ink"
                  style={{ border: `2px solid ${r.chosen ? colours[r.pid] : "var(--hair)"}`, fontWeight: r.chosen ? 700 : 400 }}
                >
                  {r.pid} <span className="text-ink-soft">{r.value}</span>
                  {r.chosen ? " ✓" : ""}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11.5px] text-ink-soft">{k("detail.noDecision")}</p>
          )}
          {sv.facts.length > 0 && (
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2 text-[11px]">
              {sv.facts.slice(0, Math.max(3, nCpu + 1)).map(([a, b]) => (
                <div key={a} className="contents">
                  <dt className="text-ink-soft">{a}</dt>
                  <dd className="font-mono text-ink">{b}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="min-w-[240px] flex-[2]" role="group" aria-label={k("detail.ready")}>
          <div className="mb-1 text-[11px] text-ink-soft">{k(st.fair ? `detail.fair.${st.fair.keyedBy}` : "detail.ready")}</div>
          {st.readyQueues.every((q) => q.length === 0) ? (
            <p className="text-[11.5px] text-ink-soft">{k("detail.empty")}</p>
          ) : (
            <div className="space-y-1">
              {st.readyQueues.map((q, lv) =>
                q.length === 0 && st.readyQueues.length > 1 ? null : (
                  <div key={lv} className="flex flex-wrap items-center gap-1">
                    {st.readyQueues.length > 1 && <span className="w-[54px] font-mono text-[10.5px] text-ink-soft">{levelName(lv)}</span>}
                    {(st.fair ? [...q].sort((a, b) => fairKey(a) - fairKey(b)) : q).map((id, i) => (
                      <span key={id} className="flex items-center">
                        {i > 0 && <span className="px-0.5 text-ink-soft">{st.fair ? "<" : "→"}</span>}
                        <span
                          className="rounded-md px-1.5 py-0.5 font-mono text-[11.5px] text-white"
                          style={{ background: colours[id], outline: step.kind === "select" && id === pid ? "2px solid var(--ink)" : undefined, opacity: st.fair && !st.fair.eligible[id] ? 0.55 : 1 }}
                        >
                          {id}
                          {st.fair && <span className="ml-1 opacity-90">{formatNumber(fairKey(id), 1)}</span>}
                          {!st.fair && byPrio && <span className="ml-1 opacity-90">{k("detail.prio", { p: st.effectivePriority[id] })}</span>}
                        </span>
                      </span>
                    ))}
                  </div>
                ),
              )}
              {st.fair && <p className="text-[10.5px] leading-snug text-ink-soft">{k("detail.fairNote", { v: formatNumber(st.fair.avg, 2) })}</p>}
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
        step={step}
        cores={nCpu}
        ids={ids}
        colours={colours}
        pcbLabel={pcbLabel}
        chipLabel={chipLabel}
        callouts={callouts}
        flowTag={(s) => flowTag(s as TraceStep)}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((id) => [id, partName(id)])),
          about: Object.fromEntries(PARTS.map((id) => [id, partAbout(id)])),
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
  const layerIds = (["spreader", "flow", "labels", "follow", "orbit"] as const).filter((l) => view === "3d" || (view === "2d" && l !== "spreader" && l !== "orbit"));
  const measures = (ins: { top: number; bottom: number }) => (
    <div className="h-full overflow-auto px-2" style={{ paddingTop: ins.top + 8, paddingBottom: ins.bottom + 8 }} role="group" aria-label={k("view.measures")}>
      <MetricsView result={sim.result} time={st.time} metric={metric} onMetric={setMetric} />
    </div>
  );

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m04-fundamentals"
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={nCpu > 1 ? k("figTextMulti", { n: nCpu }) : k("figText")}
        views={{
          label: k("view.label"),
          value: view,
          options: (["3d", "2d", "measures"] as const).map((v) => ({ id: v, label: k(`view.${v}`) })),
          onChange: (v) => setView(v as View),
        }}
        showLabel={k("show")}
        toggles={layerIds.map((l) => ({ id: l, label: k(`layer.${l}`), on: layers[l] }))}
        onToggle={(id, on) => setLayers((x) => ({ ...x, [id]: on }))}
        narrow={narrow}
        title={title}
        cardA={cardA}
        cardB={cardB}
        cardC={cardC}
        detail={view === "measures" ? undefined : detail}
        controls={controls}
        legend={view === "measures" ? undefined : legend}
        stage={view === "measures" ? measures : machine}
        present={{
          start: k("present.start"),
          stop: k("present.stop"),
          play: k("play"),
          pause: k("pause"),
          player,
          caption: {
            badge: phaseNames[phIdx],
            badgeColor: `var(--ph${phIdx + 1})`,
            heading: sv.title,
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
