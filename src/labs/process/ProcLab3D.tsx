import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { ProcMachine3D, type ProcPartId } from "@/visualizations/three/ProcMachine3D";
import { runScenario, type PState, type PStep, type Proc, type ProcModel, type StepKind } from "@/simulations/process/engine";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { processHue } from "@/visualizations/processes/processColors";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { ProcStates } from "./ProcStates";
import { SCENARIOS, scenariosFor } from "./scenarios";
import { memRows, treeLayouts } from "./procLayout";

const INTERVAL = 1500;
const MODELS: ProcModel[] = ["theory", "linux", "windows"];
export const PARTS: ProcPartId[] = ["core", "regs", "mmu", "imc", "io", "ring", "bus", "ram", "mem", "tree", "ssd", "pcie", "spreader"];
export const PHASES = ["create", "run", "wait", "end"] as const;
type Phase = (typeof PHASES)[number];
export const phaseOf = (k: StepKind): Phase =>
  k === "admit" || k === "fork" || k === "exec" || k === "create"
    ? "create"
    : k === "dispatch" || k === "timeout"
      ? "run"
      : k === "wait" || k === "block" || k === "sleep" || k === "wake" || k === "swapOut" || k === "swapIn"
        ? "wait"
        : "end";

/** A process has ended: a zombie (Linux), a signaled object kept by a handle (Windows), or Exit (textbook). */
export const isEnded = (p: Proc) => p.state === "zombie" || p.state === "terminated";
const isSuspended = (p: Proc) => p.state === "ready-suspended" || p.state === "waiting-suspended";

/** Where the program file of an image lives on a real system. */
export const fileOf = (model: ProcModel, image: string) =>
  model === "windows" ? `C:\\Windows\\System32\\${image}` : model === "linux" ? `/usr/bin/${image}` : image;

/** Linux ps STAT letter for a process state. */
export const statOf = (p: Proc) => (p.state === "zombie" ? "Z" : p.state === "waiting" ? "S" : "R");

/** Process life-cycle lab (Module 3) on a real PC: textbook, Linux and Windows kept apart. */
export default function ProcLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`pl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scenarioId, setScenarioId] = useState(() => (SCENARIOS.find((s) => s.id === params.get("scenario")) ?? SCENARIOS.find((s) => s.id === "fork-exec-wait")!).id);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId)!;
  const model = scenario.model;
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

  // ---- Engine (pure) and the layout derived from it --------------------------------------------
  const steps = useMemo(() => runScenario(scenario.model, scenario.initial, scenario.script).steps, [scenario]);
  const tree = useMemo(() => treeLayouts(steps), [steps]);
  const mem = useMemo(() => memRows(steps), [steps]);
  // A strong colour per process (three.js reads the comma form of hsl()).
  const colorOf = (pid: number) => (mem.rowOf[pid] === undefined ? "#64748b" : `hsl(${processHue(mem.rowOf[pid])}, 55%, 46%)`);

  const player = useStepPlayer(steps.length, INTERVAL, scenario.id);
  usePlaybackKeys(player);
  useEffect(() => {
    const n = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s.kind === at) : -1;
    if (first >= 0) setTimeout(() => player.seek(first), 0);
    else if (n > 1) setTimeout(() => player.seek(Math.min(n, steps.length) - 1), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const phIdx = PHASES.indexOf(phaseOf(step.kind));
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));

  // ---- Text: the model's own words first (proc.linux.* / proc.windows.*), then the shared ones.
  const tx = (key: string, p?: Record<string, string | number>) => {
    const own = `proc.${model}.${key}`;
    const v = t(own as MessageKey, p);
    return v !== own ? v : t(`proc.${key}` as MessageKey, p);
  };
  const stateName = (s: PState) => tx(`state.${s === "zombie" ? "terminated" : s}`);
  const titleOf = (s: PStep) => tx(`step.${s.kind}.title`);
  const bodyOf = (s: PStep) => {
    const d = { pid: s.pid, ...s.data } as Record<string, string | number>;
    if (s.transition) {
      d.from = stateName(s.transition[0]);
      d.to = stateName(s.transition[1]);
    }
    const variant =
      s.kind === "reap" && Number(s.data.parent) === 1 ? "byInit" : s.kind === "wait" && s.data.handle ? (s.data.signaled ? "signaled" : "handle") : s.kind === "wake" && s.data.handle ? "handle" : s.kind === "timeout" ? String(s.data.reason) : "body";
    const out = [tx(`step.${s.kind}.${variant}`, d)];
    if (s.kind === "exit" && Number(s.data.orphans) > 0) out.push(tx("step.exit.orphans", d));
    return out.join(" ");
  };
  const pcbName = k(`pcb.${model}`);
  const nameOf = (pid: number) => steps.flatMap((s) => s.procs).find((p) => p.pid === pid)?.image ?? "";

  const flowTag = (s: PStep): { out: string; back?: string } | null => {
    const p = { pid: s.pid, pcb: pcbName, file: fileOf(model, String(s.data.image ?? nameOf(s.pid))) };
    switch (s.kind) {
      case "closeHandle":
      case "reparent":
        return null;
      case "wake":
        return s.data.handle ? null : { out: k("wire.wake", p) };
      default:
        return { out: k(`wire.${s.kind}`, p) };
    }
  };

  // ---- Who is where at this step.
  const procs = step.procs;
  const ready = procs.filter((p) => p.state === "ready");
  const waiting = procs.filter((p) => p.state === "waiting" || p.state === "waiting-suspended");
  const ended = procs.filter(isEnded);
  const running = procs.find((p) => p.state === "running") ?? null;
  const label = (p: Proc) => `${p.pid} ${p.image}`;
  const dot = (pid: number) => <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorOf(pid) }} />;

  const choose = (id: string) => setScenarioId(id);
  const chooseModel = (m: ProcModel) => {
    if (m !== model) choose(scenariosFor(m)[0].id);
  };
  const nextOf = (pred: (s: PStep) => boolean) => steps.findIndex((s, i) => i > idx && pred(s));
  const nextCreate = nextOf((s) => s.kind === "fork" || s.kind === "create" || s.kind === "admit");
  const nextEnd = nextOf((s) => s.kind === "exit");
  const nextWait = nextOf((s) => s.kind === "wait" || s.kind === "block" || s.kind === "sleep");

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const list = (xs: Proc[]) =>
    xs.length ? (
      <span>
        {xs.map((p, i) => (
          <span key={p.pid}>
            {i > 0 && ", "}
            {dot(p.pid)}
            {label(p)}
          </span>
        ))}
      </span>
    ) : (
      k("none")
    );
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={titleOf(step)}
      body={<RichText text={bodyOf(step)} />}
      onPhase={(i) => {
        const j = steps.findIndex((s, n) => n > idx && phaseOf(s.kind) === PHASES[i]);
        const first = steps.findIndex((s) => phaseOf(s.kind) === PHASES[i]);
        if (j >= 0) player.seek(j);
        else if (first >= 0) player.seek(first);
      }}
      skipped={PHASES.map((p) => !steps.some((s) => phaseOf(s.kind) === p))}
      rows={[
        { label: k("row.cpu"), value: running ? <>{dot(running.pid)}{label(running)}</> : k("idle"), tone: running ? undefined : "var(--ph3)" },
        { label: k("row.ready"), value: list(ready) },
        { label: k("row.waiting"), value: list(waiting) },
        { label: k(`row.ended.${model}`), value: list(ended) },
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

  // ---- The process table as the real tool shows it.
  const th = "px-1.5 py-1 text-start font-semibold";
  const td = "px-1.5 py-0.5";
  const table = (
    <div>
      <div className="mb-1 font-mono text-[12px] text-ink">{k(`table.${model}`)}</div>
      <table className="w-full border-collapse font-mono text-[11.5px] text-ink" aria-label={k(`table.${model}`)}>
        <thead className="border-b border-hair text-ink-soft">
          {model === "linux" ? (
            <tr>
              <th className={th}>{k("col.pid")}</th>
              <th className={th}>{k("col.ppid")}</th>
              <th className={th}>{k("col.stat")}</th>
              <th className={th}>{k("col.comm")}</th>
            </tr>
          ) : model === "windows" ? (
            <tr>
              <th className={th}>{k("col.name")}</th>
              <th className={th}>{k("col.pid")}</th>
              <th className={th}>{k("col.status")}</th>
            </tr>
          ) : (
            <tr>
              <th className={th}>{k("col.pid")}</th>
              <th className={th}>{k("col.name")}</th>
              <th className={th}>{k("col.state")}</th>
            </tr>
          )}
        </thead>
        <tbody>
          {(model === "windows" ? procs.filter((p) => !isEnded(p)) : procs).map((p) => (
            <tr key={p.pid} className={p.pid === step.pid ? "bg-hair/50 font-semibold" : ""}>
              {model === "linux" ? (
                <>
                  <td className={td}>{p.pid}</td>
                  <td className={td}>{p.ppid}</td>
                  <td className={td}>{statOf(p)}</td>
                  <td className={td}>
                    {p.image}
                    {p.state === "zombie" ? ` ${k("defunct")}` : ""}
                  </td>
                </>
              ) : model === "windows" ? (
                <>
                  <td className={td}>{p.image}</td>
                  <td className={td}>{p.pid}</td>
                  <td className={td}>{k("winRunning")}</td>
                </>
              ) : (
                <>
                  <td className={td}>{p.pid}</td>
                  <td className={td}>{p.image}</td>
                  <td className={td}>{stateName(p.state)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{model === "linux" ? k("statNote") : model === "windows" ? k("winHidden") : ""}</p>
    </div>
  );

  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("model")}</div>
          <Segmented label={k("model")} value={model} onChange={(m) => chooseModel(m as ProcModel)} options={MODELS.map((m) => ({ value: m, label: k(`modelName.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`modelAbout.${model}`)}</p>
        </div>
        <div>
          <label htmlFor="pl-scenario" className="mb-1 block text-[13px] text-ink">
            {k("scenario")}
          </label>
          <select id="pl-scenario" value={scenario.id} onChange={(e) => choose(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {scenariosFor(model).map((s) => (
              <option key={s.id} value={s.id}>
                {tx(`scenario.${s.id}.title`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{tx(`scenario.${scenario.id}.about`)}</p>
        </div>
        {table}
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
          <button className={whatBtn} disabled={nextWait < 0} onClick={() => player.seek(nextWait)}>
            {k("nextWait")}
          </button>
          <button className={whatBtn} disabled={nextEnd < 0} onClick={() => player.seek(nextEnd)}>
            {k("nextEnd")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex gap-1" role="list">
        {steps.map((s, i) => {
          const ph = PHASES.indexOf(phaseOf(s.kind));
          return (
            <button
              key={i}
              role="listitem"
              title={`${i + 1}. ${titleOf(s)}`}
              aria-label={`${i + 1}. ${titleOf(s)}`}
              aria-current={i === idx ? "step" : undefined}
              onClick={() => player.seek(i)}
              className={`h-9 min-w-0 flex-1 rounded-sm text-[10.5px] font-semibold text-white ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-45" : ""}`}
              style={{ background: `var(--ph${ph + 1})` }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-soft">
        <span>
          {idx + 1}. {titleOf(step)}
        </span>
        <span className="ml-auto">{k("stripCaption")}</span>
      </div>
    </SheetCard>
  );

  // ---- Detail A: the program with its current line, the state diagram, and the kernel's record.
  const codeLine = scenario.lines[step.op] ?? -1;
  const actor = procs.find((p) => p.pid === step.pid) ?? null;
  const seven = scenario.id === "seven-state";
  const fields: Array<[string, string]> = actor
    ? [
        ["pid", String(actor.pid)],
        ["ppid", String(actor.ppid)],
        ["state", stateName(actor.state)],
        ["image", actor.image],
        ...(actor.exitCode !== undefined ? ([["exit", String(actor.exitCode)]] as Array<[string, string]>) : []),
        ...(model === "windows" ? ([["handles", actor.handles.length ? actor.handles.join(", ") : "—"]] as Array<[string, string]>) : []),
      ]
    : [];
  const shortState = (st: PState) => k(`shortState.${model}.${st === "zombie" ? "terminated" : st}`);
  const detail = (
    <div className="text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail.title").toUpperCase()}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <div className="min-w-[260px] flex-1" role="group" aria-label={k("detail.code")}>
          <div className="mb-0.5 text-[11px] text-ink-soft">{k("detail.code")}</div>
          <pre className="overflow-x-auto font-mono text-[10.5px] leading-[1.4]">
            {scenario.code.map((line, i) => (
              <div key={i} className={i === codeLine ? "rounded-sm px-0.5 font-bold text-white" : "px-0.5 text-ink-soft"} style={i === codeLine ? { background: `var(--ph${phIdx + 1})` } : undefined} aria-current={i === codeLine ? "true" : undefined}>
                {line}
              </div>
            ))}
          </pre>
          {actor && (
            <div className="mt-1.5" role="group" aria-label={k("detail.pcb", { pid: actor.pid })}>
              <div className="text-[11px] text-ink-soft">
                {k("detail.pcb", { pid: actor.pid })} · <span className="font-mono">{pcbName}</span>
              </div>
              <dl className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-[11px]">
                {fields.map(([key, v]) => (
                  <div key={key} className="flex gap-1">
                    <dt className="text-ink-soft">{tx(`field.${key}`)}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
        <div className="min-w-[300px] flex-[1.25]" role="group" aria-label={k("detail.states")}>
          <div className="mb-0.5 text-[11px] text-ink-soft">{k("detail.states")}</div>
          <ProcStates procs={procs} transition={step.transition} seven={seven} label={shortState} colorOf={colorOf} />
        </div>
      </div>
    </div>
  );

  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: k(`callout.${id}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <ProcMachine3D
        step={step}
        rowOf={mem.rowOf}
        rows={mem.rows}
        treeOf={(s) => tree.at[steps.indexOf(s)] ?? new Map()}
        treeDims={tree.dims}
        colorOf={colorOf}
        ended={isEnded}
        suspended={isSuspended}
        cardLabel={(_, p) => ({ top: String(p.pid), sub: p.image })}
        rowLabel={(_, p, pid) =>
          !p
            ? { top: String(pid), sub: k("rowFree") }
            : isEnded(p)
              ? { top: `${pid} · ${k(`rowEnded.${model}`, { code: p.exitCode ?? 0 })}`, sub: k(`rowKept.${model}`) }
              : { top: String(pid), sub: isSuspended(p) ? k("swapped") : p.image }
        }
        regionNames={{ text: k("region.text"), data: k("region.data"), heap: k("region.heap"), stack: k("region.stack") }}
        staleText={(pid) => k("stale", { pid })}
        flowTag={flowTag}
        callouts={callouts}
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
        lessonTo="/topic/m03-process-states"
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
            heading: titleOf(step),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyOf(step)} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
