import { useEffect, useMemo, useRef, useState } from "react";
import { motion, type Transition } from "framer-motion";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  runSync,
  type SyncState,
  type SyncStep,
} from "@/simulations/sync/engine";
import type { OsModel } from "@/simulations/cpu-scheduling/types";
import type { ProcModel } from "@/simulations/process/engine";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { colorMap } from "@/visualizations/processes/processColors";
import {
  ExplorerHeader,
  type PanelKey,
} from "../cpu-scheduling/explorer/ExplorerHeader";
import { PlaybackBar } from "../cpu-scheduling/explorer/PlaybackBar";
import { FloatingPlayback } from "../cpu-scheduling/explorer/FloatingPlayback";
import { SYNC_SCENARIOS, instrText } from "./scenarios";
import { budgetFor } from "@/visualizations/three/motionBudget";
import { SyncScene } from "./SyncScene";
import { SyncMachine3D } from "@/visualizations/three/SyncMachine3D";
import { SyncDiagram } from "@/visualizations/three/SyncDiagram";
import { MotionBudget } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";

const toModel = (os: OsModel): ProcModel => (os === "textbook" ? "theory" : os);
const toOs = (m: ProcModel): OsModel => (m === "theory" ? "textbook" : m);
const STATE_COLOR = {
  ready: "var(--success)",
  running: "var(--play)",
  blocked: "#d97706",
  done: "var(--ink-soft)",
} as const;

/** Synchronization lab: threads interleave instruction by instruction on shared data. */
export default function SyncLab() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [id, setId] = useState(
    () =>
      (
        SYNC_SCENARIOS.find((s) => s.id === params.get("scenario")) ??
        SYNC_SCENARIOS[0]
      ).id,
  );
  const [model, setModel] = useState<ProcModel>(() =>
    params.get("os") === "linux"
      ? "linux"
      : params.get("os") === "windows"
        ? "windows"
        : "theory",
  );
  const webgl = useMemo(() => canUseWebGL(), []);
  const [view3d, setView3d] = useState(
    () => webgl && params.get("view") !== "2d",
  );
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: true,
  });
  const sc = SYNC_SCENARIOS.find((s) => s.id === id)!;
  const run = useMemo(() => runSync(sc.setup, sc.schedule), [sc]);
  const steps = useMemo<Array<SyncStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, 1300, `${sc.id}`);
  usePlaybackKeys(player);
  const startStep = Number(params.get("step"));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const step = steps[Math.min(player.index, steps.length - 1)];
  // One eased transition for everything that moves, sized to the step at the chosen speed.
  const tr: Transition = {
    duration: (budgetFor(1300, player.speed) / 1000) * 0.6,
    ease: [0.65, 0, 0.35, 1],
  };
  const initial: SyncState = useMemo(
    () => ({
      threads: sc.setup.threads.map((x) => ({
        name: x.name,
        pc: 0,
        regs: {},
        state: "ready",
        inCS: false,
        spins: 0,
      })),
      shared: { ...(sc.setup.shared ?? {}) },
      mutexes: Object.fromEntries(
        (sc.setup.mutexes ?? []).map((m) => [m, { owner: null, queue: [] }]),
      ),
      sems: Object.fromEntries(
        Object.entries(sc.setup.sems ?? {}).map(([k, v]) => [
          k,
          { value: v, queue: [] },
        ]),
      ),
      conds: Object.fromEntries((sc.setup.conds ?? []).map((c) => [c, []])),
      rwlocks: Object.fromEntries(
        (sc.setup.rwlocks ?? []).map((r) => [
          r,
          { readers: [], writer: null, queue: [] },
        ]),
      ),
      buffer: [],
      bufferCap: sc.setup.bufferCap ?? 0,
    }),
    [sc],
  );
  const state = step?.state ?? initial;
  const colors = useMemo(
    () => colorMap(sc.setup.threads.map((x) => x.name)),
    [sc],
  );

  const tx = (key: string, p?: Record<string, string | number>) => {
    for (const k of [`sync.${model}.${key}`, `sync.${key}`]) {
      const v = t(k as MessageKey, p);
      if (v !== k) return v;
    }
    return "";
  };
  const view = (() => {
    if (!step)
      return {
        title: tx(`scenario.${sc.id}.title`),
        body: [tx(`scenario.${sc.id}.about`)],
        note: "",
      };
    const ins = sc.setup.threads.find((x) => x.name === step.thread)!.code[
      step.pc
    ];
    const d = { t: step.thread, ...step.data } as Record<
      string,
      string | number
    >;
    let key: string;
    if (step.kind === "exec" && ins) key = `exec.${ins.k}`;
    else if (step.kind === "block")
      key = step.data.cond
        ? "block.cond"
        : step.data.rw
          ? `block.rw.${step.data.mode}`
          : step.data.s
            ? "block.sem"
            : "block.mutex";
    else if (step.kind === "spin")
      key = step.data.tas ? "spin.tas" : "spin.check";
    else if (step.kind === "acquire")
      key = step.data.tas
        ? "acquire.tas"
        : step.data.rw
          ? `acquire.rw.${step.data.mode}`
          : "acquire.mutex";
    else key = step.kind;
    const extra =
      key === "exec.unlock" && step.data.next
        ? [tx("exec.unlockNext", d)]
        : key === "exec.condSignal" && step.data.woke
          ? [tx("exec.signalWoke", d)]
          : [];
    const note = [
      "acquire.mutex",
      "block.mutex",
      "block.sem",
      "block.cond",
      "spin.tas",
    ].includes(key)
      ? tx(`note.${key}`)
      : "";
    // Last step: the outcome in shared memory (e.g. the race's lost update).
    const result =
      player.index === steps.length - 1 && Object.keys(step.state.shared).length
        ? [
            tx("result", {
              vars: Object.entries(step.state.shared)
                .map(([k, v]) => `${k} = ${v}`)
                .join(", "),
            }),
          ]
        : [];
    return {
      title:
        tx(`title.${key.split(".")[0] === "exec" ? key : step.kind}`) ||
        tx(`title.${step.kind}`),
      body: [tx(`step.${key}`, d), ...extra, ...result],
      note,
    };
  })();

  const executed = steps
    .slice(1, player.index + 1)
    .filter(Boolean) as SyncStep[];

  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"${panels.bottom ? ` "${[panels.left && "left", "bottom", panels.right && "bottom"].filter(Boolean).join(" ")}"` : ""}`,
    gridTemplateColumns: [
      panels.left && "15rem",
      "minmax(0,1fr)",
      panels.right && "22rem",
    ]
      .filter(Boolean)
      .join(" "),
    gridTemplateRows: panels.bottom ? "minmax(0,1fr) 9.5rem" : "minmax(0,1fr)",
  };

  return (
    <div
      className="flex h-dvh flex-col gap-3 bg-xbg p-3"
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={tx(`scenario.${sc.id}.title`)}
        topic={t("sync.topic")}
        steps={steps.length}
        index={player.index}
        panels={panels}
        onTogglePanel={(k) => setPanels((x) => ({ ...x, [k]: !x[k] }))}
        os={toOs(model)}
        onOs={(os) => setModel(toModel(os))}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "left" }}
          >
            <h2 className="text-[15px] font-bold uppercase tracking-[0.08em] text-ink">
              {t("sync.problems")}
            </h2>
            <ul className="mt-2 space-y-1">
              {SYNC_SCENARIOS.map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => setId(s.id)}
                    aria-current={s.id === sc.id ? "true" : undefined}
                    className={`w-full border px-2 py-1.5 text-start text-[13px] ${s.id === sc.id ? "border-select bg-select/5 font-bold text-ink" : "border-transparent text-ink-soft hover:bg-xbg hover:text-ink"}`}
                  >
                    {tx(`scenario.${s.id}.title`)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section
          className="relative flex min-h-0 flex-col gap-3 overflow-y-auto border border-hair bg-panel p-3"
          style={{ gridArea: "center" }}
        >
          {/* The machine: threads move between the ready queue, the CPU, the critical section and the kernel wait queues */}
          <div className="flex shrink-0">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                onClick={() => setView3d(v)}
                className={`border px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${view3d === v ? "border-play bg-play text-white" : "border-hair text-ink-soft hover:text-ink"}`}
              >
                {v ? t("sync.scene.view3d") : t("sync.scene.view2d")}
              </button>
            ))}
          </div>
          <div className="h-[28rem] shrink-0 border border-hair bg-xbg">
            {view3d && webgl ? (
              <MotionBudget.Provider value={(tr.duration as number) * 1000}>
                <SyncMachine3D
                  state={state}
                  step={step}
                  ins={
                    step
                      ? sc.setup.threads.find((x) => x.name === step.thread)
                          ?.code[step.pc]
                      : undefined
                  }
                  hasCS={sc.setup.threads.some((x) =>
                    x.code.some((i) => i.k === "enter"),
                  )}
                  labels={{
                    cpu: t("sync.scene.cpu"),
                    ram: t("sync.scene.ramChip"),
                    user: t("sync.scene.user"),
                    kernel: t("sync.scene.kernelMem"),
                    ready: t("sync.scene.ready"),
                    finished: t("sync.scene.finished"),
                    cs: t("sync.scene.cs"),
                    violation: t("sync.scene.violation"),
                    spinning: t("sync.scene.spinning"),
                    free: t("sync.scene.free"),
                    sleep: t(`sync.scene.sleep.${model}` as MessageKey),
                    wake: t(`sync.scene.wake.${model}` as MessageKey),
                    buffer: t("sync.scene.buffer"),
                    obj: {
                      mutex: tx("obj.mutex"),
                      semaphore: tx("obj.semaphore"),
                      cond: tx("obj.cond"),
                      rwlock: tx("obj.rwlock"),
                    },
                    zoomIn: t("sync.scene.zoomIn"),
                    zoomOut: t("sync.scene.zoomOut"),
                    resetView: t("sync.scene.resetView"),
                    hint: t("sync.scene.hint"),
                  }}
                />
              </MotionBudget.Provider>
            ) : webgl ? (
              <MotionBudget.Provider value={(tr.duration as number) * 1000}>
                <SyncDiagram
                  state={state}
                  step={step}
                  ins={
                    step
                      ? sc.setup.threads.find((x) => x.name === step.thread)
                          ?.code[step.pc]
                      : undefined
                  }
                  hasCS={sc.setup.threads.some((x) =>
                    x.code.some((i) => i.k === "enter"),
                  )}
                  labels={{
                    cpu: t("sync.scene.cpu"),
                    ram: t("sync.scene.ramChip"),
                    user: t("sync.scene.user"),
                    kernel: t("sync.scene.kernelMem"),
                    ready: t("sync.scene.ready"),
                    finished: t("sync.scene.finished"),
                    cs: t("sync.scene.cs"),
                    violation: t("sync.scene.violation"),
                    spinning: t("sync.scene.spinning"),
                    free: t("sync.scene.free"),
                    sleep: t(`sync.scene.sleep.${model}` as MessageKey),
                    wake: t(`sync.scene.wake.${model}` as MessageKey),
                    buffer: t("sync.scene.buffer"),
                    obj: {
                      mutex: tx("obj.mutex"),
                      semaphore: tx("obj.semaphore"),
                      cond: tx("obj.cond"),
                      rwlock: tx("obj.rwlock"),
                    },
                    zoomIn: t("sync.scene.zoomIn"),
                    zoomOut: t("sync.scene.zoomOut"),
                    resetView: t("sync.scene.resetView"),
                    hint: t("sync.scene.hint2d"),
                    kernelLayer: t(`sync.scene.kernel.${model}` as MessageKey),
                    hwLayer: t("sync.scene.hwLayer"),
                    sched: t("sync.scene.sched"),
                    idle: t("sync.scene.idle"),
                    runs: t("sync.scene.runs"),
                    bus: t("sync.scene.bus"),
                    keyMem: t("sync.scene.keyMem"),
                    keyAtomic: t("sync.scene.keyAtomic"),
                  }}
                />
              </MotionBudget.Provider>
            ) : (
              <SyncScene
                state={state}
                step={step}
                ins={
                  step
                    ? sc.setup.threads.find((x) => x.name === step.thread)
                        ?.code[step.pc]
                    : undefined
                }
                model={model}
                colors={colors}
                tr={tr}
                hasCS={sc.setup.threads.some((x) =>
                  x.code.some((i) => i.k === "enter"),
                )}
                labels={{
                  cpu: t("sync.scene.cpu"),
                  ram: t("sync.scene.ram"),
                  ready: t("sync.scene.ready"),
                  finished: t("sync.scene.finished"),
                  cs: t("sync.scene.cs"),
                  csBusy: t("sync.scene.csBusy"),
                  violation: t("sync.scene.violation"),
                  kernel: t(`sync.scene.kernel.${model}` as MessageKey),
                  bus: t("sync.scene.bus"),
                  spinning: t("sync.scene.spinning"),
                  free: t("sync.scene.free"),
                  sleep: t(`sync.scene.sleep.${model}` as MessageKey),
                  wake: t(`sync.scene.wake.${model}` as MessageKey),
                  obj: {
                    mutex: tx("obj.mutex"),
                    semaphore: tx("obj.semaphore"),
                    cond: tx("obj.cond"),
                    rwlock: tx("obj.rwlock"),
                  },
                  buffer: t("sync.scene.buffer"),
                }}
              />
            )}
          </div>
          {/* Threads with their code and program counter */}
          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: `repeat(${state.threads.length}, minmax(0, 1fr))`,
            }}
          >
            {state.threads.map((th) => {
              const code = sc.setup.threads.find(
                (x) => x.name === th.name,
              )!.code;
              const active = step?.thread === th.name;
              return (
                <div
                  key={th.name}
                  className={`border p-2 transition-colors duration-300 ${active ? "border-active" : "border-hair"}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
                      <span
                        className="h-3 w-3"
                        style={{ background: colors[th.name]?.fill }}
                        aria-hidden
                      />
                      {t("sync.thread")} {th.name}
                    </span>
                    <span
                      className="text-[10.5px] font-bold uppercase tracking-[0.08em] transition-colors duration-300"
                      style={{ color: STATE_COLOR[th.state] }}
                    >
                      {tx(`state.${th.state}`)}
                      {th.blockedOn ? ` · ${th.blockedOn}` : ""}
                    </span>
                  </div>
                  <pre className="mt-1.5 overflow-x-auto bg-xbg py-1 text-[11px] leading-[1.6]">
                    {code.map((ins, i) => {
                      const here = i === th.pc && th.state !== "done";
                      return (
                        <div
                          key={i}
                          className={`relative px-1.5 ${here ? (active ? "font-bold text-ink" : "text-ink") : "text-ink-soft"}`}
                        >
                          {/* The program-counter bar slides from line to line. */}
                          {here && (
                            <motion.div
                              layoutId={`pc-${sc.id}-${th.name}`}
                              transition={tr}
                              className={`absolute inset-0 ${active ? "bg-play/15" : "bg-hair/40"}`}
                              aria-hidden
                            />
                          )}
                          <span className="relative">
                            {here ? "▶ " : "  "}
                            {instrText(ins, model)}
                          </span>
                        </div>
                      );
                    })}
                  </pre>
                  <div className="mt-1 text-[11px] text-ink-soft">
                    {t("sync.registers")}:{" "}
                    {Object.keys(th.regs).length
                      ? Object.entries(th.regs).map(([r, v], i) => (
                          <span key={r}>
                            {i > 0 && ", "}
                            {r} = <Pop value={v} tr={tr} />
                          </span>
                        ))
                      : "—"}
                    {th.spins > 0 && ` · ${t("sync.spins", { n: th.spins })}`}
                    {th.got && ` · item = ${th.got}`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interleaving: which thread ran each step */}
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
              {t("sync.interleaving")}
            </div>
            <div className="mt-1 flex flex-wrap gap-[3px]">
              {executed.map((s, i) => (
                <motion.span
                  key={`${sc.id}-${i}`}
                  initial={{ scale: 0.3, opacity: 0 }}
                  animate={{ scale: 1, opacity: s.kind === "spin" ? 0.55 : 1 }}
                  transition={tr}
                  title={`${i + 1}: ${s.thread} · ${s.kind}`}
                  className={`grid h-6 min-w-6 place-items-center px-1 text-[10px] font-bold ${s.kind === "violation" || s.kind === "deadlock" ? "outline outline-2 outline-danger" : ""}`}
                  style={{
                    background: colors[s.thread]?.fill,
                    color: colors[s.thread]?.text,
                  }}
                >
                  {s.thread}
                </motion.span>
              ))}
            </div>
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>

        {panels.right && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "right" }}
            aria-live="polite"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t("explorer.panelStep")} · {player.index + 1} / {steps.length}
            </div>
            <h3
              className={`mt-1 text-xl font-bold uppercase tracking-[0.06em] ${step?.kind === "violation" || step?.kind === "deadlock" ? "text-danger" : "text-ink"}`}
            >
              {view.title}
            </h3>
            {view.body.map((b) => (
              <p key={b} className="mt-2 text-[13px] leading-relaxed text-ink">
                {b}
              </p>
            ))}
            {view.note && (
              <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
                <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
                  {t(`sync.noteTitle.${model}` as MessageKey)}
                </span>
                {view.note}
              </div>
            )}
          </section>
        )}

        {panels.bottom && (
          <section
            className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3"
            style={{ gridArea: "bottom" }}
          >
            <h2 className="text-[15px] font-bold uppercase tracking-[0.14em] text-ink">
              {t("explorer.eventFlow")}
            </h2>
            <SyncLog
              steps={steps}
              index={player.index}
              onSeek={player.seek}
              code={(s) =>
                instrText(
                  sc.setup.threads.find((x) => x.name === s.thread)!.code[
                    s.pc
                  ] ?? { k: "work", text: "—" },
                  model,
                )
              }
            />
          </section>
        )}
      </div>
    </div>
  );
}

function SyncLog({
  steps,
  index,
  onSeek,
  code,
}: {
  steps: Array<SyncStep | null>;
  index: number;
  onSeek: (i: number) => void;
  code: (s: SyncStep) => string;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>(
      '[data-current="true"]',
    );
    if (row && box.current)
      box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [index]);
  return (
    <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[30rem] text-[13px] text-ink">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
          <tr className="border-b border-hair">
            <th className="px-3 py-1.5 text-start">No.</th>
            <th className="px-3 py-1.5 text-start">{t("sync.thread")}</th>
            <th className="px-3 py-1.5 text-start">{t("sync.instruction")}</th>
            <th className="px-3 py-1.5 text-start">
              {t("explorer.col.event")}
            </th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) =>
            s ? (
              <tr
                key={i}
                data-current={i === index ? "true" : undefined}
                onClick={() => onSeek(i)}
                className={`cursor-pointer border-b border-hair/50 ${i === index ? "bg-play/10" : ""} ${i > index ? "opacity-55" : ""} ${s.kind === "violation" || s.kind === "deadlock" ? "text-danger" : ""} hover:bg-play/5`}
              >
                <td className="px-3 py-1">{i}</td>
                <td className="px-3 py-1">{s.thread}</td>
                <td className="px-3 py-1 font-mono text-[12px]">
                  {s.kind === "deadlock" || s.kind === "done" ? "—" : code(s)}
                </td>
                <td className="px-3 py-1">
                  {t(`sync.kind.${s.kind}` as MessageKey)}
                </td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </div>
  );
}

/** A value that pops briefly when it changes, so the eye sees what this step changed. */
function Pop({
  value,
  tr,
  bold,
}: {
  value: string | number;
  tr: Transition;
  bold?: boolean;
}) {
  return (
    <motion.span
      key={String(value)}
      className={`inline-block ${bold ? "font-bold" : ""}`}
      initial={{ scale: 1.45, opacity: 0.35 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={tr}
    >
      {value}
    </motion.span>
  );
}
