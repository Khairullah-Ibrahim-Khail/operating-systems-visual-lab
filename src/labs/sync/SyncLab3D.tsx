import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { runSync, type Instr, type SyncState, type SyncStep } from "@/simulations/sync/engine";
import type { ProcModel } from "@/simulations/process/engine";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { SyncPc3D, type Lane, type SyncFlow, type SyncPartId, type SyncRow } from "@/visualizations/three/SyncPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { SYNC_SCENARIOS, instrText, type SyncScenario } from "./scenarios";

const INTERVAL = 1300;
const MODELS: ProcModel[] = ["theory", "linux", "windows"];
export const PHASES = ["run", "lock", "wait", "release"] as const;
type Phase = (typeof PHASES)[number];

/** The phase of a step: running code, taking a lock, waiting, or releasing / waking. */
export function phaseOf(step: SyncStep | null, ins: Instr | undefined): Phase {
  if (!step) return "run";
  switch (step.kind) {
    case "block":
    case "spin":
    case "retry":
    case "deadlock":
      return "wait";
    case "acquire":
      return "lock";
    case "wake":
      return "release";
    case "exec":
      if (ins && (ins.k === "cas" || ins.k === "P")) return "lock";
      if (ins && ["unlock", "release", "V", "condSignal", "rwunlock"].includes(ins.k)) return "release";
      return "run";
    default:
      return "run";
  }
}

export function initialState(sc: SyncScenario): SyncState {
  const s = sc.setup;
  return {
    threads: s.threads.map((x) => ({ name: x.name, pc: 0, regs: {}, state: "ready", inCS: false, spins: 0 })),
    shared: { ...(s.shared ?? {}) },
    mutexes: Object.fromEntries((s.mutexes ?? []).map((m) => [m, { owner: null, queue: [] }])),
    sems: Object.fromEntries(Object.entries(s.sems ?? {}).map(([k, v]) => [k, { value: v, queue: [] }])),
    conds: Object.fromEntries((s.conds ?? []).map((c) => [c, []])),
    rwlocks: Object.fromEntries((s.rwlocks ?? []).map((r) => [r, { readers: [], writer: null, queue: [] }])),
    buffer: [],
    bufferCap: s.bufferCap ?? 0,
  };
}

/** glibc's futex word of a mutex: 0 = free, 1 = locked, 2 = locked and a thread may be sleeping on it. */
export const futexWord = (m: { owner: string | null; queue: string[] }) => (m.owner ? (m.queue.length ? 2 : 1) : 0);

/** The RAM row an instruction touches, and how (the engine's step says whether it blocked, spun or woke). */
export function touchOf(step: SyncStep | null, ins: Instr | undefined, st: SyncState): { row: string | null; flow: SyncFlow } {
  if (!step || !ins) return { row: null, flow: null };
  const varIn = (text: string) => {
    const norm = text.replace(/\[(\w+)\]/g, "$1");
    return Object.keys(st.shared).find((v) => new RegExp(`\\b${v}\\b`).test(norm)) ?? null;
  };
  switch (step.kind) {
    case "block":
      return { row: "kernel", flow: "sleep" };
    case "wake":
      return { row: "kernel", flow: "wake" };
    case "deadlock":
      return { row: "kernel", flow: null };
    case "violation":
    case "done":
      return { row: null, flow: null };
    case "spin":
      return ins.k === "tas" ? { row: `var:${ins.m}`, flow: "atomic" } : { row: ins.k === "spinWhile" ? `var:${varIn(ins.text)}` : null, flow: "read" };
    case "retry":
      return { row: ins.k === "cas" ? `var:${ins.v}` : null, flow: "atomic" };
  }
  switch (ins.k) {
    case "load":
      return { row: `var:${ins.v}`, flow: "read" };
    case "jumpIf":
      return { row: `var:${ins.v}`, flow: "read" };
    case "spinWhile":
      return { row: `var:${varIn(ins.text)}`, flow: "read" };
    case "store":
    case "set":
      return { row: `var:${ins.v}`, flow: "write" };
    case "add":
    case "enter":
    case "exit":
    case "work":
    case "goto":
      return { row: null, flow: "reg" };
    case "lock":
    case "unlock":
      return { row: `mutex:${ins.m}`, flow: "atomic" };
    case "tas":
    case "release":
      return { row: `var:${ins.m}`, flow: "atomic" };
    case "cas":
      return { row: `var:${ins.v}`, flow: "atomic" };
    case "P":
    case "V":
      return { row: `sem:${ins.s}`, flow: "atomic" };
    case "put":
    case "get":
      return { row: "buffer", flow: "write" };
    case "condWait":
    case "condSignal":
      return { row: `cond:${ins.c}`, flow: "atomic" };
    case "rdlock":
    case "wrlock":
    case "rwunlock":
      return { row: `rw:${ins.rw}`, flow: "atomic" };
  }
  return { row: null, flow: null };
}

/** Synchronization lab (Module 6): threads of one process interleave on one core over shared memory. */
export default function SyncLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`sy.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (SYNC_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? SYNC_SCENARIOS[0]).id);
  const [model, setModel] = useState<ProcModel>(() => (params.get("os") === "linux" ? "linux" : params.get("os") === "windows" ? "windows" : "theory"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const tx = (key: string, p?: Record<string, string | number>) => {
    for (const x of [`sync.${model}.${key}`, `sync.${key}`]) {
      const v = t(x as MessageKey, p);
      if (v !== x) return v;
    }
    return "";
  };

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const sc = SYNC_SCENARIOS.find((s) => s.id === id)!;
  const run = useMemo(() => runSync(sc.setup, sc.schedule), [sc]);
  const steps = useMemo<Array<SyncStep | null>>(() => [null, ...run], [run]);
  const initial = useMemo(() => initialState(sc), [sc]);
  const player = useStepPlayer(steps.length, INTERVAL, sc.id);
  usePlaybackKeys(player);
  useEffect(() => {
    const n = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s?.kind === at) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    else if (n > 1) setTimeout(() => player.seek(Math.min(n, steps.length) - 1), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? initial;
  const codeOf = (name: string) => sc.setup.threads.find((x) => x.name === name)!.code;
  const ins = step ? codeOf(step.thread)[step.pc] : undefined;
  const phase = phaseOf(step, ins);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const names = sc.setup.threads.map((x) => x.name);
  const colorOf = (n: string) => `hsl(${processHue(Math.max(0, names.indexOf(n)))}, 55%, 46%)`;
  const thr = (n: string) => st.threads.find((x) => x.name === n)!;
  const hasCS = sc.setup.threads.some((x) => x.code.some((i) => i.k === "enter"));
  const violation = step?.kind === "violation" || st.threads.filter((x) => x.inCS).length > 1;

  // ---- Step text (the same keys as the lesson; model-specific where Linux or Windows differ) -------------------
  const text = (() => {
    if (!step) return { title: tx(`scenario.${sc.id}.title`), body: [tx(`scenario.${sc.id}.about`)], note: "" };
    const d = { t: step.thread, ...step.data } as Record<string, string | number>;
    let key: string;
    if (step.kind === "exec" && ins) key = `exec.${ins.k}`;
    else if (step.kind === "block") key = step.data.cond ? "block.cond" : step.data.rw ? `block.rw.${step.data.mode}` : step.data.s ? "block.sem" : "block.mutex";
    else if (step.kind === "spin") key = step.data.tas ? "spin.tas" : "spin.check";
    else if (step.kind === "acquire") key = step.data.tas ? "acquire.tas" : step.data.rw ? `acquire.rw.${step.data.mode}` : "acquire.mutex";
    else key = step.kind;
    const extra = key === "exec.unlock" && step.data.next ? [tx("step.exec.unlockNext", d)] : key === "exec.condSignal" && step.data.woke ? [tx("step.exec.signalWoke", d)] : [];
    const note = ["acquire.mutex", "block.mutex", "block.sem", "block.cond", "spin.tas"].includes(key) ? tx(`note.${key}`) : "";
    const result =
      idx === steps.length - 1 && Object.keys(st.shared).length
        ? [tx("result", { vars: Object.entries(st.shared).map(([a, b]) => `${a} = ${b}`).join(", ") })]
        : [];
    return {
      title: tx(`title.${key.split(".")[0] === "exec" ? key : step.kind}`) || tx(`title.${step.kind}`),
      body: [tx(`step.${key}`, d), ...extra, ...result],
      note,
    };
  })();

  // ---- RAM rows --------------------------------------------------------------------------------------------
  const objName = (kind: "mutex" | "semaphore" | "cond" | "rwlock", n: string) => `${tx(`obj.${kind}`)} ${n}`;
  const memRows: SyncRow[] = [
    ...Object.entries(st.shared).map(([v, val]) => ({ id: `var:${v}`, top: v.replace(/^flag([A-Z])$/, "flag[$1]"), sub: `= ${val}`, kind: (sc.setup.threads.some((x) => x.code.some((i) => (i.k === "tas" || i.k === "release") && i.m === v)) ? "lock" : "data") as SyncRow["kind"] })),
    ...Object.entries(st.mutexes).map(([m, x]) => ({
      id: `mutex:${m}`,
      top: objName("mutex", m),
      // glibc's futex word: 0 = free, 1 = locked, 2 = locked and someone may be sleeping.
      sub: model === "linux" ? k("mem.futex", { w: futexWord(x), owner: x.owner ?? "—" }) : x.owner ? k("mem.owner", { owner: x.owner, n: x.queue.length }) : k("mem.free"),
      kind: "lock" as const,
    })),
    ...Object.entries(st.sems).map(([s, x]) => ({
      id: `sem:${s}`,
      top: model === "windows" ? k("mem.kernelObj", { name: objName("semaphore", s) }) : objName("semaphore", s),
      // The textbook value goes below zero (−n = n waiting); a real sem_t / semaphore count never does.
      sub: model === "theory" ? k("mem.semValue", { v: x.value }) : k("mem.semCount", { v: Math.max(0, x.value), n: x.queue.length }),
      // A Windows semaphore is a kernel object: its count lives in kernel memory, the process holds a handle.
      kind: (model === "windows" ? "kernel" : "lock") as SyncRow["kind"],
    })),
    ...Object.entries(st.conds).map(([c, q]) => ({ id: `cond:${c}`, top: objName("cond", c), sub: k("mem.waiting", { n: q.length }), kind: "lock" as const })),
    ...Object.entries(st.rwlocks).map(([r, x]) => ({
      id: `rw:${r}`,
      top: objName("rwlock", r),
      sub: x.writer ? k("mem.writer", { t: x.writer }) : x.readers.length ? k("mem.readers", { n: x.readers.length }) : k("mem.free"),
      kind: "lock" as const,
    })),
    ...(st.bufferCap ? [{ id: "buffer", top: k("mem.buffer", { n: st.bufferCap }), sub: st.buffer.length ? `[${st.buffer.join(", ")}]` : k("mem.empty"), kind: "data" as const }] : []),
  ];
  const sleepers = st.threads.filter((x) => x.state === "blocked");
  memRows.push({
    id: "kernel",
    top: k(`mem.kernel.${model}`),
    sub: sleepers.length ? sleepers.map((x) => `${x.name} → ${x.blockedOn}`).join(" · ") : k("mem.empty"),
    kind: "kernel",
  });
  const touch = touchOf(step, ins, st);

  // ---- Threads: lane and card text ----------------------------------------------------------------------------
  const laneOf = (n: string): Lane => {
    const x = thr(n);
    return x.state === "done" ? "done" : x.state === "blocked" ? "wait" : x.inCS ? "cs" : "ready";
  };
  const firstReg = (n: string) => Object.entries(thr(n).regs)[0];
  const subOf = (n: string) => {
    const x = thr(n);
    if (x.state === "done") return k("card.done");
    if (x.state === "blocked") return k("card.sleeps", { on: x.blockedOn ?? "" });
    if (step?.thread === n && (step.kind === "spin" || step.kind === "retry")) return k("card.spins", { n: x.spins });
    const r = firstReg(n);
    return r ? `${r[0]} = ${r[1]}` : step?.thread === n ? k("card.running") : k("card.ready");
  };
  const evTitle = step ? text.title : k("start");
  const lineAt = (n: string) => {
    const x = thr(n);
    const code = codeOf(n);
    return step?.thread === n ? step.pc : Math.min(x.pc, code.length - 1);
  };

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const dot = (n: string) => <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorOf(n) }} />;
  const list = (xs: string[]) =>
    xs.length ? (
      <span>
        {xs.map((n, i) => (
          <span key={n}>
            {i > 0 && ", "}
            {dot(n)}
            {n}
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
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={evTitle}
      body={
        <div className="space-y-2">
          {text.body.map((b, i) => (
            <p key={i}>
              <RichText text={b} />
            </p>
          ))}
          {text.note && (
            <p className="border-l-2 border-hair pl-2 text-[12px] text-ink-soft">
              <b>{t(`sync.noteTitle.${model}` as MessageKey)}:</b> {text.note}
            </p>
          )}
        </div>
      }
      onPhase={(i) => {
        const j = steps.findIndex((s, n) => n > idx && !!s && phaseOf(s, codeOf(s.thread)[s.pc]) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s, codeOf(s.thread)[s.pc]) === x))}
      rows={[
        { label: k("row.cpu"), value: step && step.kind !== "deadlock" ? <>{dot(step.thread)}{step.thread}</> : k("none") },
        ...(hasCS ? [{ label: k("row.cs"), value: list(st.threads.filter((x) => x.inCS).map((x) => x.name)), tone: violation ? "var(--ph3)" : undefined }] : []),
        { label: k("row.sleeping"), value: list(sleepers.map((x) => x.name)) },
        ...(Object.keys(st.shared).length ? [{ label: k("row.shared"), value: Object.entries(st.shared).map(([a, b]) => `${a} = ${b}`).join(", ") }] : []),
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
  const nextOf = (kinds: string[]) => steps.findIndex((s, i) => i > idx && !!s && kinds.includes(s.kind));
  const jumps = [
    { label: k("nextBlock"), at: nextOf(["block"]) },
    { label: k("nextSpin"), at: nextOf(["spin", "retry"]) },
    { label: k("nextWake"), at: nextOf(["wake"]) },
    { label: k("nextTrouble"), at: nextOf(["violation", "deadlock"]) },
  ];
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="sy-scenario" className="mb-1 block text-[13px] text-ink">
            {k("scenario")}
          </label>
          <select id="sy-scenario" value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {SYNC_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {tx(`scenario.${s.id}.title`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{tx(`scenario.${id}.about`)}</p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("model")}</div>
          <Segmented label={k("model")} value={model} onChange={(m) => setModel(m as ProcModel)} options={MODELS.map((m) => ({ value: m, label: k(`models.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`modelAbout.${model}`)}</p>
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
          {jumps.map((j) => (
            <button key={j.label} className={whatBtn} disabled={j.at < 0} onClick={() => player.seek(j.at)}>
              {j.label}
            </button>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the interleaving, one box per step of the engine.
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const faded = s.kind === "spin" || s.kind === "retry";
          const bad = s.kind === "violation" || s.kind === "deadlock";
          return (
            <button
              key={i}
              onClick={() => player.seek(i)}
              title={`${i + 1}: ${s.thread} · ${t(`sync.kind.${s.kind}` as MessageKey)}`}
              aria-label={`${i + 1}: ${s.thread} · ${t(`sync.kind.${s.kind}` as MessageKey)}`}
              className={`h-7 w-7 rounded-[3px] text-[11px] font-bold text-white ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-40" : ""} ${bad ? "outline outline-2 outline-[var(--ph3)]" : ""}`}
              style={{ background: s.kind === "deadlock" ? "#111827" : colorOf(s.thread), opacity: faded && i <= idx ? 0.55 : undefined }}
            >
              {s.thread.length > 2 ? s.thread[0] : s.thread}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: each thread's code, its program counter and its registers.
  const detail = (
    <div className="text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="flex max-w-[720px] gap-2 overflow-x-auto">
        {names.map((n) => {
          const x = thr(n);
          const line = lineAt(n);
          return (
            <div key={n} className="min-w-[150px] flex-1 rounded border border-hair bg-panel/80 p-1.5" role="group" aria-label={k("codeOf", { t: n })}>
              <div className="mb-0.5 flex items-center justify-between text-[11px] font-semibold">
                <span>
                  {dot(n)}
                  {n}
                </span>
                <span className="text-ink-soft">{t(`sync.state.${x.state}` as MessageKey)}</span>
              </div>
              <ol className="font-mono text-[10.5px] leading-[1.45]">
                {codeOf(n).map((c, i) => (
                  <li key={i} className={`truncate rounded-[2px] px-1 ${i === line && x.state !== "done" ? (step?.thread === n ? "bg-ink text-panel" : "bg-hair/60") : i < x.pc ? "text-ink-soft" : ""}`}>
                    {instrText(c, model)}
                  </li>
                ))}
              </ol>
              <div className="mt-0.5 font-mono text-[10.5px] text-ink-soft">
                {Object.entries(x.regs).length ? Object.entries(x.regs).map(([a, b]) => `${a} = ${b}`).join("  ") : k("noRegs")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const PARTS: SyncPartId[] = ["core", "regs", "l1d", "imc", "ring", "bus", "ram", "mem", "kq", "threads", "cs", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const laneNames: Record<Lane, string> = { ready: k("lane.ready"), cs: k("lane.cs"), wait: k(`lane.wait.${model}`), done: k("lane.done") };
  const machine = (ins2: { top: number; bottom: number }) =>
    webgl ? (
      <SyncPc3D
        stepKey={`${sc.id}:${idx}:${model}`}
        threads={names}
        colorOf={colorOf}
        runner={step && step.kind !== "deadlock" ? step.thread : null}
        laneOf={laneOf}
        card={(n) => ({ top: n, sub: subOf(n), alert: violation && thr(n).inCS })}
        laneNames={laneNames}
        hasCS={hasCS}
        violation={violation}
        memRows={memRows}
        touch={touch}
        flowTag={step ? { out: k(`wire.${touch.flow ?? "none"}`, { t: step.thread }) } : null}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins2.top}
        bottomInset={ins2.bottom}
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
        .filter((c) => (c.id !== "spreader" || layers.spreader) && (c.id !== "cs" || hasCS))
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
        lessonTo="/topic/m06-race-conditions"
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
            heading: evTitle,
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={text.body.join(" ")} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
