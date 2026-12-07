import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Box, Network } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useMsg } from "@/shared/hooks/useMsg";
import { simulateCpu } from "@/simulations/cpu-scheduling/engine";
import { validateCpuInput } from "@/simulations/cpu-scheduling/validate";
import {
  ALL_ALGORITHMS,
  DEFAULT_CONFIG,
  OS_ALGORITHMS,
  PRIORITY_RANGE,
  osOf,
  priorityKind,
  type CpuAlgorithm,
  type OsModel,
  type ProcessSpec,
  type SceneState,
  type SchedulerConfig,
} from "@/simulations/cpu-scheduling/types";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { colorMap } from "@/visualizations/processes/processColors";
import { GanttChart } from "@/visualizations/charts/GanttChart";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { readStorage, writeStorage } from "@/shared/utilities/storage";
import {
  CpuMachine3D,
  canUseWebGL,
  type MachineLabels,
} from "@/visualizations/three/CpuMachine3D";
import {
  CpuDiagram,
  type DiagramLabels,
  type DiagramRegion,
} from "@/visualizations/three/CpuDiagram";
import { KIND_OF_STEP } from "@/visualizations/eventColors";
import { CPU_PRESETS, OS_PRESET, getPreset } from "./presets";
import {
  parseTrace,
  replayTrace,
} from "@/simulations/cpu-scheduling/traceReplay";
import { EXAMPLE_TRACE } from "@/simulations/cpu-scheduling/exampleTrace";
import { SystemScene } from "./explorer/SystemScene";
import { PcbInspector } from "./explorer/StepPanel";
import { SetupDialog } from "./explorer/SetupDialog";
import { ExplorerHeader, type PanelKey } from "./explorer/ExplorerHeader";
import { AlgorithmPanel } from "./explorer/AlgorithmPanel";
import { OverviewPanel } from "./explorer/OverviewPanel";
import { EventFlow } from "./explorer/EventFlow";
import { PlaybackBar } from "./explorer/PlaybackBar";
import { FloatingPlayback } from "./explorer/FloatingPlayback";
import { SceneLegend } from "./explorer/SceneLegend";
import { buildPhases, phaseOf } from "./explorer/phases";
import { buildStepView, type ExplorerStep } from "./explorer/stepView";
import { osText } from "./explorer/osText";

const isOs = (v: string | null): v is OsModel =>
  v === "textbook" || v === "linux" || v === "windows";

function initialState(params: URLSearchParams): {
  processes: ProcessSpec[];
  config: SchedulerConfig;
} {
  const algo = params.get("algo") as CpuAlgorithm | null;
  const validAlgo = algo && ALL_ALGORITHMS.includes(algo) ? algo : null;
  // Without a preset in the URL, open the workload of the requested (or last used) OS model.
  const storedOs = readStorage("osvl.os");
  const os: OsModel = validAlgo
    ? osOf(validAlgo)
    : isOs(params.get("os"))
      ? (params.get("os") as OsModel)
      : isOs(storedOs)
        ? storedOs
        : "textbook";
  const preset = getPreset(params.get("preset")) ?? getPreset(OS_PRESET[os])!;
  const config: SchedulerConfig = { ...DEFAULT_CONFIG, ...preset.config };
  if (validAlgo) config.algorithm = validAlgo;
  // Deep links can switch aging on (the Aging topic) for the priority workloads.
  const aging = Number(params.get("aging"));
  if (aging > 0) config.agingInterval = aging;
  const cpus = Number(params.get("cpus"));
  if (
    [2, 4].includes(cpus) &&
    config.algorithm !== "mlq" &&
    config.algorithm !== "mlfq"
  )
    config.cpus = cpus;
  return {
    processes: clampPriorities(
      preset.processes.map((p) => ({ ...p })),
      config.algorithm,
    ),
    config,
  };
}

/** Keeps priorities inside the range the algorithm understands (nice −20…19, Windows 1–31, …). */
function clampPriorities(
  processes: ProcessSpec[],
  algo: CpuAlgorithm,
): ProcessSpec[] {
  const kind = priorityKind(algo);
  if (!kind) return processes;
  const [lo, hi] = PRIORITY_RANGE[kind];
  return processes.map((p) =>
    Number.isFinite(p.priority) && (p.priority < lo || p.priority > hi)
      ? { ...p, priority: Math.min(hi, Math.max(lo, p.priority)) }
      : p,
  );
}

const sameProcesses = (a: ProcessSpec[], b: ProcessSpec[]) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * CPU scheduling explorer — one window:
 *   header · algorithms + phases (left) · machine (centre) · overview + step (right) · event flow (bottom)
 */
export default function CpuSchedulingLab() {
  const { t, formatNumber } = useI18n();
  const m = useMsg();
  const [params] = useSearchParams();
  const [{ processes, config }, setInput] = useState(() =>
    initialState(params),
  );
  const [editing, setEditing] = useState(false);
  const [inspect, setInspect] = useState<string | null>(null);

  const selectAlgo = (a: CpuAlgorithm) => {
    setInspect(null);
    // Multilevel queues use the lanes for their levels, so they run on one CPU.
    setInput((s) => ({
      processes: clampPriorities(s.processes, a),
      config: {
        ...s.config,
        algorithm: a,
        ...(a === "mlq" || a === "mlfq" ? { cpus: 1 } : {}),
      },
    }));
  };
  // Switching OS model: an untouched teaching workload is replaced by that OS's demo workload;
  // a workload the user edited is kept.
  const selectOs = (next: OsModel) => {
    if (next === osOf(config.algorithm)) return;
    writeStorage("osvl.os", next);
    setInspect(null);
    const untouched = CPU_PRESETS.some((p) =>
      sameProcesses(p.processes, processes),
    );
    if (untouched) {
      const preset = getPreset(OS_PRESET[next])!;
      setInput({
        processes: preset.processes.map((p) => ({ ...p })),
        config: { ...DEFAULT_CONFIG, ...preset.config, cpus: config.cpus },
      });
    } else selectAlgo(OS_ALGORITHMS[next][0]);
  };

  // Recorded Linux trace: replayed instead of simulated.
  const [traceText, setTraceText] = useState(EXAMPLE_TRACE);
  const isTrace = config.algorithm === "linux-trace";
  const replay = useMemo(
    () => (isTrace ? replayTrace(parseTrace(traceText)) : null),
    [isTrace, traceText],
  );

  // Switching algorithm keeps the process table; MLQ needs valid queue numbers.
  const effective = useMemo(() => {
    if (replay)
      return {
        processes: replay.processes,
        config: { ...config, cpus: replay.cpus },
      };
    const v = validateCpuInput(processes, config);
    return v.ok
      ? v.value
      : {
          processes: processes.map((p) => ({
            ...p,
            queue: Math.min(
              Math.max(0, p.queue || 0),
              config.mlqQueues.length - 1,
            ),
          })),
          config,
        };
  }, [processes, config, replay]);
  const sim = useMemo(
    () =>
      replay
        ? { trace: replay.trace, result: replay.result }
        : simulateCpu(effective.processes, effective.config),
    [effective, replay],
  );
  const colors = useMemo(
    () => colorMap(effective.processes.map((p) => p.id)),
    [effective],
  );

  const steps = useMemo<ExplorerStep[]>(() => {
    const first = sim.trace[0].state;
    const byArrival = effective.processes
      .map((p, i) => ({ p, i }))
      .sort((a, b) => a.p.arrival - b.p.arrival || a.i - b.i);
    // The opening step shows the system before anything has happened.
    const before: SceneState = {
      ...first,
      time: 0,
      pending: byArrival.map(({ p }) => p.id),
      readyQueues: first.readyQueues.map(() => []),
      cpu: { pid: null, mode: "idle", slice: 0, quantum: null },
      ...(first.cores
        ? {
            cores: first.cores.map(() => ({
              pid: null,
              mode: "idle" as const,
              slice: 0,
              quantum: null,
            })),
            cpuIndex: 0,
          }
        : {}),
      completed: [],
      finished: {},
      remaining: Object.fromEntries(
        effective.processes.map((p) => [p.id, p.burst]),
      ),
      waited: Object.fromEntries(effective.processes.map((p) => [p.id, 0])),
    };
    // A trace opens with the system as recorded at its first event.
    return [
      { kind: "intro", state: replay ? replay.initial : before },
      ...sim.trace,
      { kind: "summary", state: sim.trace[sim.trace.length - 1].state },
    ];
  }, [sim, effective, replay]);
  const phases = useMemo(() => buildPhases(steps), [steps]);

  const resetKey = useMemo(() => JSON.stringify(effective), [effective]);
  const player = useStepPlayer(steps.length, 1400, resetKey);
  usePlaybackKeys(player);
  // `?step=N` opens a specific step; `?autoplay=1` starts playing.
  const startStep = Number(params.get("step"));
  const autoplay = params.get("autoplay") === "1";
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    if (autoplay) player.play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ctx = {
    t,
    m,
    fmt: (n: number, d = 2) => formatNumber(n, d),
    config: effective.config,
    processes: effective.processes,
    result: sim.result,
  };
  const views = useMemo(
    () => steps.map((s) => buildStepView(s, ctx)), // eslint-disable-next-line react-hooks/exhaustive-deps
    [steps, t],
  );
  const step = steps[Math.min(player.index, steps.length - 1)];
  const view = views[Math.min(player.index, views.length - 1)];

  const stateOf = (pid: string) => {
    const s = step.state;
    const tx = osText(t, osOf(effective.config.algorithm));
    const onCore = s.cores
      ? s.cores.find((c) => c.pid === pid)
      : s.cpu.pid === pid
        ? s.cpu
        : undefined;
    if (s.completed.includes(pid)) return tx("os.state.terminated");
    if (onCore)
      return onCore.mode === "user"
        ? tx("os.state.running")
        : tx("os.state.dispatching");
    if (s.pending.includes(pid)) return tx("os.state.not-created");
    if (s.deviceQueue?.includes(pid)) return tx("os.state.waiting");
    return tx("os.state.ready");
  };

  const algo = effective.config.algorithm;
  const os = osOf(algo);
  const multilevel = algo === "mlq" || algo === "mlfq";
  const setCpus = (n: number) => {
    setInspect(null);
    setInput((s) => ({ ...s, config: { ...s.config, cpus: n } }));
  };
  // Scene labels use each OS's own names (runqueue, schedule(), KiSwapContext …).
  const term = (key: string, fallback: string) =>
    os === "textbook" ? fallback : t(`${os}.terms.${key}` as MessageKey);
  const [webglOk] = useState(canUseWebGL);
  // 2D / 3D view, remembered between visits. 3D needs WebGL.
  const [mode, setMode] = useState<"2d" | "3d">(() => {
    const v = params.get("view") ?? readStorage("osvl.view");
    return v === "2d" ? "2d" : "3d";
  });
  const show3d = webglOk && mode === "3d";
  const chooseMode = (next: "2d" | "3d") => {
    setMode(next);
    writeStorage("osvl.view", next);
  };
  const machineLabels = useMemo(
    () =>
      Object.fromEntries(
        (
          [
            "disk",
            "ram",
            "cpu",
            "timer",
            "terminated",
            "readyQueue",
            "dispatcher",
            "scheduler",
            "handler",
            "apic",
            "kernelSpace",
            "selects",
            "waitQueue",
            "head",
            "user",
            "kernel",
            "idle",
            "loading",
            "zoomIn",
            "zoomOut",
            "resetView",
            "hint",
            "hintTop",
          ] as const
        ).map((k) => [k, t(`explorer.machine.${k}` as MessageKey)]),
      ) as unknown as MachineLabels,
    [t],
  );
  const machineLabelsOs = useMemo(
    () => ({
      ...machineLabels,
      ...Object.fromEntries(
        (
          [
            "readyQueue",
            "scheduler",
            "dispatcher",
            "handler",
            "waitQueue",
          ] as const
        ).map((k) => [k, term(k, machineLabels[k])]),
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [machineLabels, os, t],
  );
  const diagramLabels = useMemo(
    () =>
      ({
        ...Object.fromEntries(
          (
            [
              "ssd",
              "ssdSub",
              "queue",
              "queueSub",
              "scheduler",
              "dispatcher",
              "handler",
              "kernelSub",
              "cpu",
              "timer",
              "terminated",
              "user",
              "kernel",
              "idle",
              "hint",
              "head",
              "tail",
              "deviceQueue",
            ] as const
          ).map((k) => [k, t(`explorer.diagram.${k}` as MessageKey)]),
        ),
        zoomIn: t("explorer.machine.zoomIn"),
        zoomOut: t("explorer.machine.zoomOut"),
        resetView: t("explorer.machine.resetView"),
      }) as DiagramLabels,
    [t],
  );
  const diagramLabelsOs = useMemo(
    () => ({
      ...diagramLabels,
      ...Object.fromEntries(
        (
          [
            "queue",
            "scheduler",
            "dispatcher",
            "handler",
            "deviceQueue",
          ] as const
        ).map((k) => [k, term(k, diagramLabels[k])]),
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [diagramLabels, os, t],
  );
  // In the diagram, a process sent back to the queue travels the dedicated return link.
  const diagramHighlight: DiagramRegion[] =
    step.kind === "timer" || step.kind === "preempt"
      ? [...view.highlight.filter((r) => r !== "dispatch"), "requeue"]
      : view.highlight;

  // Gantt scrubbing: the step covering time t (a run / idle / switch span), else the last event at or before t.
  const stepAt = (tm: number) => {
    let best = 0;
    for (let i = 1; i < steps.length - 1; i++) {
      const st = steps[i];
      if (!("data" in st)) continue;
      if (st.end !== undefined && st.time <= tm && tm < st.end) return i;
      if (st.time <= tm) best = i;
    }
    return tm >= sim.result.makespan ? steps.length - 1 : best;
  };
  const describeAt = (tm: number) => {
    const i = stepAt(tm);
    const st = steps[i];
    const pid = "data" in st && st.data.pid ? ` ${st.data.pid}` : "";
    return `t = ${tm.toFixed(1)} · ${views[i].title}${pid}`;
  };

  // What the CPU registers hold at this step.
  const tos = osText(t, os);
  const context = (() => {
    const t = tos;
    const d = "data" in step ? step.data : {};
    if (step.kind === "switch")
      return t("explorer.machine.ctxSwitch", {
        from: String(d.from),
        pid: String(d.pid),
      });
    if (
      (step.kind === "timer" && d.action !== "renew") ||
      step.kind === "preempt"
    )
      return t("explorer.machine.ctxSaving", { pid: String(d.pid) });
    if (step.state.cpu.pid && step.state.cpu.mode !== "idle")
      return t("explorer.machine.ctxLoaded", { pid: step.state.cpu.pid });
    return t("explorer.machine.ctxNone");
  })();

  // What each kernel module is doing at this step.
  const notes = (() => {
    const d = "data" in step ? step.data : {};
    const pid = String(d.pid ?? "");
    const k = (key: string, p: Record<string, string | number> = {}) =>
      tos(`explorer.machine.${key}`, { pid, ...p });
    switch (step.kind) {
      case "select":
        return {
          scheduler: k("noteSelect", {
            rule: t(`explorer.rule.${algo}` as MessageKey).toLowerCase(),
          }),
          dispatcher: k("noteReceive"),
        };
      case "dispatch":
        return { dispatcher: k("noteDispatch") };
      case "switch":
        return { dispatcher: k("noteSwitch", { from: String(d.from) }) };
      case "timer":
        return {
          handler:
            d.action === "renew"
              ? k("noteRenew")
              : d.action === "demote"
                ? k("noteDemote", { to: Number(d.to) })
                : k("noteTimer"),
        };
      case "preempt":
        return { scheduler: k("notePreempt", { by: String(d.by) }) };
      case "resched":
        return d.cause === "tick"
          ? { handler: k("noteResched") }
          : { scheduler: k("noteResched") };
      default:
        return {};
    }
  })();

  // Panels that can be shown or hidden (remembered).
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>(() => {
    try {
      return {
        left: true,
        right: true,
        bottom: true,
        ...JSON.parse(readStorage("osvl.panels") ?? "{}"),
      };
    } catch {
      return { left: true, right: true, bottom: true };
    }
  });
  const [flowExpanded, setFlowExpanded] = useState(
    () => readStorage("osvl.flowExpanded") === "1",
  );
  const toggleFlow = () =>
    setFlowExpanded((v) => {
      writeStorage("osvl.flowExpanded", v ? "0" : "1");
      return !v;
    });
  const togglePanel = (k: PanelKey) =>
    setPanels((p) => {
      const n = { ...p, [k]: !p[k] };
      writeStorage("osvl.panels", JSON.stringify(n));
      return n;
    });
  const [wide, setWide] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(min-width: 1024px)");
    if (!mq) return;
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const row1 = [panels.left && "left", "center", panels.right && "right"]
    .filter(Boolean)
    .join(" ");
  const row2 = panels.bottom
    ? [panels.left && "left", "bottom", panels.right && "bottom"]
        .filter(Boolean)
        .join(" ")
    : null;
  const gridStyle = wide
    ? {
        gridTemplateAreas: `"${row1}"${row2 ? ` "${row2}"` : ""}`,
        gridTemplateColumns: [
          panels.left && "15.5rem",
          "minmax(0,1fr)",
          panels.right && "23rem",
        ]
          .filter(Boolean)
          .join(" "),
        gridTemplateRows: panels.bottom
          ? flowExpanded
            ? "minmax(0,1fr) minmax(12rem, 42%)"
            : "minmax(0,1fr) 11.5rem"
          : "minmax(0,1fr)",
      }
    : undefined;
  const show = (k: PanelKey) => !wide || panels[k];

  const timerQ =
    step.kind === "timer"
      ? { slice: Number(step.data.q), q: Number(step.data.q) }
      : step.state.cpu.quantum
        ? { slice: step.state.cpu.slice, q: step.state.cpu.quantum }
        : null;

  const flat = (
    <div className="h-full overflow-y-auto p-4">
      <SystemScene
        step={step}
        processes={effective.processes}
        config={effective.config}
        colors={colors}
        highlight={view.highlight}
        selectedPcb={inspect}
        onPcb={setInspect}
      />
    </div>
  );

  return (
    <div
      className="flex flex-col gap-3 bg-xbg p-3 lg:h-dvh"
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={t(`sim.cpu.algo.${algo}` as MessageKey)}
        steps={steps.length}
        index={player.index}
        onEdit={() => setEditing(true)}
        panels={panels}
        onTogglePanel={togglePanel}
        os={os}
        onOs={selectOs}
        editLabel={replay ? t("explorer.trace.load") : undefined}
      />

      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {show("left") && (
          <div
            className="min-h-[18rem] lg:min-h-0 [&>section]:h-full"
            style={{ gridArea: wide ? "left" : undefined }}
          >
            <AlgorithmPanel
              os={os}
              algo={algo}
              onSelect={selectAlgo}
              phases={phases}
              currentPhase={phaseOf(phases, player.index)}
              onPhase={(p) => player.seek(p.first)}
            />
          </div>
        )}

        {/* Machine */}
        <section
          className="relative flex min-h-[26rem] flex-col border border-hair bg-panel lg:min-h-0"
          style={{ gridArea: wide ? "center" : undefined }}
        >
          {webglOk && (
            <div
              className="absolute start-3 top-3 z-10 flex border border-hair bg-panel"
              role="group"
              aria-label={t("explorer.view")}
            >
              {(["3d", "2d"] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => chooseMode(k)}
                  aria-pressed={mode === k}
                  className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] ${mode === k ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                >
                  {k === "3d" ? (
                    <Box size={14} aria-hidden />
                  ) : (
                    <Network size={14} aria-hidden />
                  )}
                  {t(
                    k === "3d"
                      ? "explorer.viewMachine"
                      : "explorer.viewDiagram",
                  )}
                </button>
              ))}
            </div>
          )}
          {/* Number of CPU cores: one runqueue per core, with load balancing between them. */}
          <div
            className={`absolute start-3 z-10 flex border border-hair bg-panel ${webglOk ? "top-[3.4rem]" : "top-3"}`}
            role="radiogroup"
            aria-label={t("explorer.cpuSwitch")}
            title={
              multilevel
                ? t("explorer.cpuMultilevelOnly")
                : t("explorer.cpuSwitch")
            }
          >
            {[1, 2, 4].map((n) => {
              const on = (effective.config.cpus ?? 1) === n;
              return (
                <button
                  key={n}
                  role="radio"
                  aria-checked={on}
                  disabled={
                    (multilevel && n > 1) || (!!replay && n !== replay.cpus)
                  }
                  onClick={() => setCpus(n)}
                  className={`border-s border-hair px-3 py-2 text-xs font-bold uppercase tracking-[0.1em] first:border-s-0 disabled:opacity-35 ${on ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
                >
                  {n === 1
                    ? t("explorer.cpuOne")
                    : t("explorer.cpuMany", { n })}
                </button>
              );
            })}
          </div>
          <div className="relative min-h-[16rem] flex-1 lg:min-h-0">
            <SceneLegend defaultOpen={params.get("legend") === "1"} />
            {webglOk && !show3d ? (
              <ErrorBoundary fallback={flat}>
                <CpuDiagram
                  cores={effective.config.cpus ?? 1}
                  pids={effective.processes.map((p) => p.id)}
                  levels={step.state.readyQueues.length}
                  state={step.state}
                  atDispatcher={
                    step.kind === "select" ? String(step.data.pid) : null
                  }
                  loading={step.kind === "switch"}
                  quantum={timerQ}
                  highlight={diagramHighlight}
                  activeKind={KIND_OF_STEP[step.kind]}
                  selected={inspect}
                  onPcb={setInspect}
                  labels={diagramLabelsOs}
                  animMs={Math.min(1300, (1400 / player.speed) * 0.85)}
                  freeze={
                    params.get("freeze") !== null
                      ? Number(params.get("freeze"))
                      : undefined
                  }
                />
              </ErrorBoundary>
            ) : webglOk ? (
              <ErrorBoundary fallback={flat}>
                <CpuMachine3D
                  view="3d"
                  cores={effective.config.cpus ?? 1}
                  context={context}
                  notes={notes}
                  activeKind={KIND_OF_STEP[step.kind]}
                  pids={effective.processes.map((p) => p.id)}
                  levels={step.state.readyQueues.length}
                  state={step.state}
                  atDispatcher={
                    step.kind === "select" ? String(step.data.pid) : null
                  }
                  loading={step.kind === "switch"}
                  quantum={timerQ}
                  highlight={view.highlight}
                  selected={inspect}
                  onPcb={setInspect}
                  labels={machineLabelsOs}
                  arrivals={Object.fromEntries(
                    effective.processes.map((p) => [p.id, p.arrival]),
                  )}
                  animMs={Math.min(1300, (1400 / player.speed) * 0.85)}
                  freeze={
                    params.get("freeze") !== null
                      ? Number(params.get("freeze"))
                      : undefined
                  }
                />
              </ErrorBoundary>
            ) : (
              flat
            )}
            <FloatingPlayback>
              <PlaybackBar player={player} />
            </FloatingPlayback>
          </div>
          {/* Process timeline: the full width of the panel (playback controls float over the scene). */}
          <div className="shrink-0 border-t border-hair px-3 py-2">
            <div className="min-w-0">
              <GanttChart
                segments={sim.result.gantt}
                rows={sim.result.cpuGantt?.map((segments, i) => ({
                  label: `CPU${i}`,
                  segments,
                }))}
                colors={colors}
                total={sim.result.makespan}
                upTo={step.state.time}
                compact
                fit
                ioSegments={sim.result.ioGantt}
                onSeek={(tm) => player.seek(stepAt(tm))}
                describe={describeAt}
              />
            </div>
          </div>
        </section>

        {show("right") && (
          <div
            className="min-h-[20rem] lg:min-h-0 [&>section]:h-full"
            style={{ gridArea: wide ? "right" : undefined }}
          >
            <OverviewPanel
              algo={algo}
              fair={step.state.fair}
              picked={
                step.kind === "select"
                  ? String(step.data.pid)
                  : step.state.cpu.pid
              }
              intro={views[0]}
              view={view}
              index={player.index}
              total={steps.length}
              inspector={
                inspect ? (
                  <div className="pt-3">
                    <PcbInspector
                      pid={inspect}
                      state={step.state}
                      stateLabel={stateOf(inspect)}
                      processes={effective.processes}
                      config={effective.config}
                      colors={colors}
                      onClose={() => setInspect(null)}
                    />
                  </div>
                ) : null
              }
            />
          </div>
        )}

        {show("bottom") && (
          <div
            className="min-h-[16rem] lg:min-h-0 [&>section]:h-full"
            style={{ gridArea: wide ? "bottom" : undefined }}
          >
            <EventFlow
              steps={steps}
              views={views}
              player={player}
              ruleLabel={t(`explorer.rule.${algo}` as MessageKey)}
              expanded={flowExpanded}
              onToggleExpand={toggleFlow}
              os={os}
            />
          </div>
        )}
      </div>

      {editing && (
        <SetupDialog
          processes={processes}
          config={config}
          traceText={traceText}
          onApplyTrace={(text) => {
            setTraceText(text);
            setInspect(null);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
          onApply={(p, c) => {
            setInput({ processes: p, config: c });
            setInspect(null);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
