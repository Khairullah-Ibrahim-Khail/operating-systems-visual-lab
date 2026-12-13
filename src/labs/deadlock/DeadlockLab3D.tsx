import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { need } from "@/simulations/deadlock/banker";
import { runRag, type RagOp, type RagState, type RagStep } from "@/simulations/deadlock/rag";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { DlPc3D, type DlEdge, type DlFlow, type DlPartId, type DlProc, type DlRes } from "@/visualizations/three/DlPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { DL_SCENARIOS, bankerSteps, ragSteps, type BankerStep } from "./scenarios";

const INTERVAL = 1500;
export const PHASES = ["request", "wait", "check", "resolve"] as const;
type Phase = (typeof PHASES)[number];

export function ragPhase(s: RagStep): Phase {
  if (s.kind === "create" || s.kind === "grant") return "request";
  if (s.kind === "wait" || s.kind === "stall") return "wait";
  if (s.kind === "detect") return "check";
  return "resolve";
}
export function bankerPhase(b: BankerStep): Phase {
  if (b.kind === "request") return b.outcome === "wait" ? "wait" : "request";
  if (b.kind === "safety") return b.s.kind === "safe" || b.s.kind === "unsafe" ? "resolve" : "check";
  return b.outcome === "wait" || b.outcome === "denied" ? "wait" : "resolve";
}

/** Holders of each instance of a resource, in process order (free instances last). */
export function holdersOf(st: RagState, r: string, instances: number): Array<string | null> {
  const out: Array<string | null> = [];
  for (const p of st.processes) for (let n = 0; n < (st.held[r]?.[p] ?? 0); n++) out.push(p);
  while (out.length < instances) out.push(null);
  return out;
}

/** The graph's edges; an edge is hot when both of its processes are on a deadlocked set (or on a cycle). */
export function edgesOf(s: RagStep): DlEdge[] {
  const st = s.state;
  const edges: DlEdge[] = [];
  const hotFor = (set: string[], p: string, other: string[]) => set.includes(p) && other.some((x) => set.includes(x));
  for (const r of st.resources) {
    holdersOf(st, r.id, r.instances).forEach((p, i) => {
      if (!p) return;
      const waiters = st.waiting.filter((w) => w.r === r.id).map((w) => w.p);
      edges.push({ kind: "hold", p, r: r.id, i, hot: hotFor(s.deadlocked, p, waiters) ? "deadlock" : hotFor(s.cycle, p, waiters) ? "cycle" : null });
    });
  }
  for (const w of st.waiting) {
    const holders = Object.entries(st.held[w.r] ?? {}).filter(([, n]) => n > 0).map(([p]) => p);
    edges.push({ kind: "request", p: w.p, r: w.r, hot: hotFor(s.deadlocked, w.p, holders) ? "deadlock" : hotFor(s.cycle, w.p, holders) ? "cycle" : null });
  }
  return edges;
}

/** Deadlocks lab (Module 7): resource-allocation graphs with detection and recovery, and the Banker's algorithm. */
export default function DeadlockLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`dk.${key}` as MessageKey, p);
  const d = (key: string, p?: Record<string, string | number>) => t(`dl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (DL_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? DL_SCENARIOS[0]).id);
  const sc = DL_SCENARIOS.find((s) => s.id === id)!;
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure). After the interactive deadlock the learner adds detection and a recovery. ----
  const [extra, setExtra] = useState<RagOp[]>([]);
  useEffect(() => setExtra([]), [id]);
  const rag = useMemo(() => (sc.kind === "rag" ? (extra.length ? runRag(sc.setup, [...sc.script, ...extra]) : ragSteps(sc)) : []), [sc, extra]);
  const bank = useMemo(() => (sc.kind === "banker" ? bankerSteps(sc) : []), [sc]);
  const total = 1 + (sc.kind === "rag" ? rag.length : bank.length);
  const player = useStepPlayer(total, INTERVAL, `${sc.id}:${extra.length}`);
  usePlaybackKeys(player);
  const pending = useRef<number | null>(null);
  const grow = (ops: RagOp[], at = rag.length + 1) => {
    pending.current = at;
    setExtra(ops);
  };
  useEffect(() => {
    if (pending.current !== null) {
      const n = pending.current;
      pending.current = null;
      setTimeout(() => player.seek(n), 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);
  useEffect(() => {
    const n = Number(params.get("step"));
    const at = params.get("at");
    const first = at && sc.kind === "rag" ? rag.findIndex((s) => s.kind === at) + 1 : 0;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    else if (n > 1) setTimeout(() => player.seek(Math.min(n, total) - 1), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, total - 1);
  const ragStep: RagStep | null = sc.kind === "rag" && idx > 0 ? rag[idx - 1] : null;
  const bStep: BankerStep | null = sc.kind === "banker" && idx > 0 ? bank[idx - 1] : null;
  const phase: Phase = ragStep ? ragPhase(ragStep) : bStep ? bankerPhase(bStep) : "request";
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const vec = (v: number[]) => `(${v.join(", ")})`;
  const names = sc.kind === "rag" ? sc.setup.processes : sc.state.names;
  const colorOf = (p: string) => `hsl(${processHue(Math.max(0, names.indexOf(p)))}, 55%, 46%)`;

  // ---- Text: the same sentences as the lesson (dl.*) ---------------------------------------------------------
  const text = (() => {
    if (!ragStep && !bStep) return { title: d(`scenario.${sc.id}.title`), body: [d(`scenario.${sc.id}.about`)], os: "" };
    if (ragStep) {
      const x = { p: ragStep.p, r: ragStep.r ?? "", granted: (ragStep.granted ?? []).map((g) => `${g.r} → ${g.p}`).join(", ") };
      const body = [d(`rag.${ragStep.kind}`, x)];
      if (ragStep.granted?.length) body.push(d("rag.granted", x));
      if (ragStep.kind === "wait" && ragStep.deadlocked.length && sc.id === "deadlock") body.push(d("rag.closes"));
      else if (ragStep.deadlocked.length && !["stall", "detect"].includes(ragStep.kind)) body.push(d("rag.deadlock", { list: ragStep.deadlocked.join(", ") }));
      else if (ragStep.cycle.length && !ragStep.deadlocked.length) body.push(d("rag.cycleOnly", { list: ragStep.cycle.join(", ") }));
      return { title: d(`rag.title.${ragStep.kind === "wait" && ragStep.deadlocked.length && sc.id !== "deadlock" ? "deadlock" : ragStep.kind}`), body, os: d(`os.${ragStep.kind}`) };
    }
    const b = bStep!;
    const s = b.state;
    const nd = need(s);
    if (b.kind === "request") {
      const req = sc.kind === "banker" && sc.req ? sc.req : { i: 0, v: [] as number[] };
      return { title: d("bank.title.request"), body: [d(`bank.request.${b.outcome}`, { p: s.names[req.i], req: vec(req.v), need: vec(nd[req.i]), avail: vec(s.available) })], os: "" };
    }
    if (b.kind === "outcome") return { title: d(`bank.title.${b.outcome}`), body: [d(`bank.outcome.${b.outcome}`)], os: "" };
    const sv = b.s;
    if (sv.i !== null) {
      const key = sv.kind === "finish" ? "finish" : sv.fits ? "fits" : "noFit";
      return { title: d(`bank.title.${key}`), body: [d(`bank.${key}`, { p: s.names[sv.i], need: vec(nd[sv.i]), work: vec(sv.work), alloc: vec(s.allocation[sv.i]) })], os: "" };
    }
    return { title: d(`bank.title.${sv.kind}`), body: [d(`bank.${sv.kind}`, { work: vec(sv.work), seq: sv.sequence.map((i) => s.names[i]).join(", ") })], os: "" };
  })();

  // ---- What the machine shows ----------------------------------------------------------------------------------
  const devName = (r: string) => d(`scene.machine.device.${r}`);
  let procs: DlProc[] = [];
  let res: DlRes[] = [];
  let edges: DlEdge[] = [];
  let memRows: Array<{ id: string; top: string; sub: string; kind: "pcb" | "res" | "vec" }> = [];
  let actor: string | null = null;
  let flow: { kind: DlFlow; row?: string; r?: string } = { kind: null };
  let procRows: Array<{ p: string; state: string; holds: string[]; waits: string[] }> = [];
  if (sc.kind === "rag") {
    const st = ragStep?.state;
    const done = rag.slice(0, Math.max(0, idx));
    procRows = sc.setup.processes.map((p) => {
      const waits = (st?.waiting ?? []).filter((w) => w.p === p).map((w) => w.r);
      const holds = sc.setup.resources.flatMap((r) => Array.from({ length: st?.held[r.id]?.[p] ?? 0 }, () => r.id));
      const aborted = done.some((x) => x.kind === "abort" && x.p === p);
      const state = !ragStep ? "new" : st?.finished.includes(p) ? "terminated" : waits.length ? "blocked" : ragStep.p === p && ["grant", "release"].includes(ragStep.kind) ? "running" : "ready";
      return { p, state: aborted ? "terminated" : state, holds, waits };
    });
    const dead = ragStep?.deadlocked ?? [];
    procs = procRows.map((r) => ({
      id: r.p,
      top: r.p,
      sub: d(`ui.st.${r.state}`),
      tone: dead.includes(r.p) ? "dead" : r.state === "terminated" ? "done" : r.state === "new" ? "new" : r.state === "blocked" ? "blocked" : r.state === "running" ? "run" : "ready",
    }));
    res = sc.setup.resources.map((r) => ({
      id: r.id,
      label: `${r.id} · ${devName(r.id)}${r.instances > 1 ? ` ×${r.instances}` : ""}`,
      instances: r.instances,
      holders: st ? holdersOf(st, r.id, r.instances) : Array.from({ length: r.instances }, () => null),
    }));
    edges = ragStep ? edgesOf(ragStep) : [];
    memRows = [
      ...procRows.map((r) => ({
        id: `pcb:${r.p}`,
        top: k("mem.pcb", { p: r.p }),
        sub: [d(`ui.st.${r.state}`), r.holds.length ? k("mem.holds", { list: r.holds.join(", ") }) : "", r.waits.length ? k("mem.waits", { list: r.waits.join(", ") }) : ""].filter(Boolean).join(" · "),
        kind: "pcb" as const,
      })),
      ...sc.setup.resources.map((r) => {
        const owners = Object.entries(st?.held[r.id] ?? {}).filter(([, n]) => n > 0).map(([p, n]) => (n > 1 ? `${p}×${n}` : p));
        const queue = (st?.waiting ?? []).filter((w) => w.r === r.id).map((w) => w.p);
        return {
          id: `res:${r.id}`,
          top: `${r.id} · ${devName(r.id)}`,
          sub: [owners.length ? k("mem.owner", { list: owners.join(", ") }) : k("mem.free"), queue.length ? k("mem.queue", { list: queue.join(", ") }) : ""].filter(Boolean).join(" · "),
          kind: "res" as const,
        };
      }),
    ];
    if (ragStep) {
      actor = sc.setup.processes.includes(ragStep.p) ? ragStep.p : null;
      const r = ragStep.r;
      switch (ragStep.kind) {
        case "create":
          flow = { kind: "toRam", row: `pcb:${sc.setup.processes[0]}` };
          break;
        case "grant":
          flow = { kind: "device", r };
          break;
        case "wait":
        case "release":
        case "preempt":
          flow = { kind: "toRam", row: `res:${r}` };
          break;
        case "abort":
        case "finish":
          flow = { kind: "toRam", row: `pcb:${ragStep.p}` };
          break;
        case "detect":
          flow = { kind: "fromRam", row: `res:${sc.setup.resources[0].id}` };
          break;
      }
    }
  } else {
    const s = bStep?.state ?? sc.state;
    const nd = need(s);
    const sv = bStep?.kind === "safety" ? bStep.s : null;
    procs = s.names.map((p, i) => ({
      id: p,
      top: p,
      sub: k("bank.need", { v: vec(nd[i]) }),
      tone: sv?.finish[i] ? "ok" : sv?.i === i ? (sv.fits || sv.kind === "finish" ? "ok" : "bad") : "ready",
    }));
    res = s.resources.map((r, j) => {
      const total = s.available[j] + s.allocation.reduce((a, row) => a + row[j], 0);
      const holders: Array<string | null> = [];
      s.names.forEach((p, i) => {
        for (let n = 0; n < s.allocation[i][j]; n++) holders.push(p);
      });
      while (holders.length < total) holders.push(null);
      return { id: r, label: `${r} · ${d(`scene.bank.${r}`)} (${total})`, instances: total, holders };
    });
    memRows = [
      ...s.names.map((p, i) => ({ id: `proc:${i}`, top: p, sub: k("bank.row", { a: vec(s.allocation[i]), n: vec(nd[i]) }), kind: "pcb" as const })),
      { id: "avail", top: d("col.available"), sub: vec(s.available), kind: "vec" as const },
      { id: "work", top: d("col.work"), sub: sv ? vec(sv.work) : "—", kind: "vec" as const },
    ];
    if (bStep?.kind === "request" || bStep?.kind === "outcome") {
      actor = sc.req ? s.names[sc.req.i] : null;
      flow = { kind: bStep.kind === "request" ? "fromRam" : "toRam", row: "avail" };
    } else if (sv) {
      actor = sv.i !== null ? s.names[sv.i] : null;
      flow = sv.i !== null ? { kind: sv.kind === "finish" ? "toRam" : "fromRam", row: sv.kind === "finish" ? "work" : `proc:${sv.i}` } : { kind: "fromRam", row: "work" };
    }
  }

  // ---- Necessary conditions (graph scenarios) ----------------------------------------------------------------------
  const conds =
    sc.kind === "rag" && ragStep
      ? [
          { id: "me", on: true },
          { id: "hw", on: procRows.some((r) => r.holds.length && r.waits.length) },
          { id: "np", on: ragStep.kind !== "preempt" },
          { id: "cw", on: ragStep.cycle.length > 0 },
        ]
      : [];

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const dot = (p: string) => <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorOf(p) }} />;
  const list = (xs: string[]) =>
    xs.length ? (
      <span>
        {xs.map((p, i) => (
          <span key={p}>
            {i > 0 && ", "}
            {dot(p)}
            {p}
          </span>
        ))}
      </span>
    ) : (
      k("none")
    );
  const sv = bStep?.kind === "safety" ? bStep.s : null;
  const bankState = bStep?.state ?? (sc.kind === "banker" ? sc.state : null);
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: total }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={text.title}
      body={
        <div className="space-y-2">
          {text.body.map((b, i) => (
            <p key={i}>
              <RichText text={b} />
            </p>
          ))}
          {text.os && (
            <p className="border-l-2 border-hair pl-2 text-[12px] text-ink-soft">
              <b>{d("os.title")}:</b> {text.os}
            </p>
          )}
        </div>
      }
      onPhase={(i) => {
        const all: Phase[] = sc.kind === "rag" ? rag.map(ragPhase) : bank.map(bankerPhase);
        const j = all.findIndex((p, n) => n + 1 > idx && p === PHASES[i]);
        if (j >= 0) player.seek(j + 1);
      }}
      skipped={PHASES.map((x) => !(sc.kind === "rag" ? rag.map(ragPhase) : bank.map(bankerPhase)).includes(x))}
      rows={
        sc.kind === "rag"
          ? [
              { label: k("row.blocked"), value: list(procRows.filter((r) => r.state === "blocked").map((r) => r.p)) },
              { label: k("row.cycle"), value: list(ragStep?.cycle ?? []), tone: ragStep?.cycle.length ? "var(--ph3)" : undefined },
              { label: k("row.deadlocked"), value: list(ragStep?.deadlocked ?? []), tone: ragStep?.deadlocked.length ? "var(--ph3)" : undefined },
            ]
          : [
              { label: d("col.available"), value: bankState ? vec(bankState.available) : "—" },
              { label: d("col.work"), value: sv ? vec(sv.work) : "—" },
              { label: d("col.sequence"), value: sv && bankState ? sv.sequence.map((i) => bankState.names[i]).join(", ") || k("none") : k("none") },
            ]
      }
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
        {idx + 1} / {total}
      </span>
    </div>
  );

  // Interactive recovery: only in the interactive scenario, once the system is stuck.
  const atEnd = idx === total - 1;
  const lastKind = rag[rag.length - 1]?.kind;
  const interactive = sc.kind === "rag" && sc.interactive && atEnd;
  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
  const recover = interactive ? (
    <div className="flex flex-wrap gap-2" role="group" aria-label={d("ui.recover")}>
      {lastKind === "stall" && (
        <button className={whatBtn} onClick={() => grow([{ op: "detect" }])}>
          {d("ui.detect")}
        </button>
      )}
      {lastKind === "detect" && (
        <>
          <button className={whatBtn} onClick={() => grow([{ op: "detect" }, { op: "abort", p: "P1" }, { op: "finish", p: "P2" }])}>
            {d("ui.abortP1")}
          </button>
          <button className={whatBtn} onClick={() => grow([{ op: "detect" }, { op: "abort", p: "P2" }, { op: "finish", p: "P1" }])}>
            {d("ui.abortP2")}
          </button>
          <button className={whatBtn} onClick={() => grow([{ op: "detect" }, { op: "preempt", p: "P2", r: "R2" }, { op: "finish", p: "P1" }, { op: "finish", p: "P2" }])}>
            {d("ui.preemptR2")}
          </button>
          <button className={whatBtn} onClick={() => grow([{ op: "detect" }, { op: "preempt", p: "P1", r: "R1" }, { op: "finish", p: "P2" }, { op: "finish", p: "P1" }])}>
            {d("ui.preemptR1")}
          </button>
        </>
      )}
      {extra.length > 1 && (
        <button className={whatBtn} onClick={() => grow([{ op: "detect" }], rag.length - extra.length + 1)}>
          {d("ui.again")}
        </button>
      )}
    </div>
  ) : null;

  const nextRag = (kinds: string[]) => rag.findIndex((s, i) => i + 1 > idx && kinds.includes(s.kind));
  const jumps =
    sc.kind === "rag"
      ? [
          { label: k("nextWait"), at: nextRag(["wait"]) },
          { label: k("nextRecover"), at: nextRag(["abort", "preempt", "finish", "release"]) },
        ]
      : [
          { label: k("nextFinish"), at: bank.findIndex((b, i) => i + 1 > idx && b.kind === "safety" && b.s.kind === "finish") },
          { label: k("nextVerdict"), at: bank.findIndex((b, i) => i + 1 > idx && (b.kind === "outcome" || (b.kind === "safety" && (b.s.kind === "safe" || b.s.kind === "unsafe")))) },
        ];
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="dk-scenario" className="mb-1 block text-[13px] text-ink">
            {k("scenario")}
          </label>
          <select id="dk-scenario" value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {(["rag", "banker"] as const).map((g) => (
              <optgroup key={g} label={d(`group.${g}`)}>
                {DL_SCENARIOS.filter((s) => s.kind === g).map((s) => (
                  <option key={s.id} value={s.id}>
                    {d(`scenario.${s.id}.title`)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{d(`scenario.${id}.about`)}</p>
        </div>
        {recover && (
          <div className="space-y-1">
            <div className="text-[13px] text-ink">{d("ui.recover")}</div>
            {recover}
          </div>
        )}
        {conds.length > 0 && (
          <div>
            <div className="mb-1 text-[13px] text-ink">{d("scene.cond.title")}</div>
            <ul className="space-y-0.5 text-[12px]">
              {conds.map((c) => (
                <li key={c.id} className="flex justify-between gap-2">
                  <span>{d(`scene.cond.${c.id}`)}</span>
                  <span className={c.on ? "font-semibold text-ink" : "text-ink-soft"}>{c.on ? d("scene.yes") : d("scene.no")}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[11.5px] font-semibold" style={{ color: ragStep?.deadlocked.length ? "var(--ph3)" : undefined }}>
              {ragStep?.deadlocked.length ? d("scene.verdict.deadlock") : ragStep?.cycle.length ? d("scene.verdict.cycle") : d("scene.verdict.none")}
            </p>
          </div>
        )}
        <div className="space-y-1 text-[11.5px] leading-snug text-ink-soft">
          {sc.kind === "rag" ? (
            <>
              <p>{k("real.linux")}</p>
              <p>{k("real.windows")}</p>
            </>
          ) : (
            <p>{d("real.banker")}</p>
          )}
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          {jumps.map((j) => (
            <button key={j.label} className={whatBtn} disabled={j.at < 0} onClick={() => player.seek(j.at + 1)}>
              {j.label}
            </button>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: every step, as a row of boxes.
  const stepLabel = (i: number) => {
    if (sc.kind === "rag") {
      const s = rag[i];
      return `${s.p || "OS"} · ${d(`rag.title.${s.kind}`)}`;
    }
    const b = bank[i];
    if (b.kind === "safety") return `${b.s.i !== null ? b.state.names[b.s.i] : "OS"} · ${d(`bank.title.${b.s.kind === "check" ? (b.s.fits ? "fits" : "noFit") : b.s.kind}`)}`;
    return `${d(`bank.title.${b.kind === "request" ? "request" : b.outcome}`)}`;
  };
  const stepWho = (i: number) => {
    if (sc.kind === "rag") return names.includes(rag[i].p) ? rag[i].p : null;
    const b = bank[i];
    return b.kind === "safety" && b.s.i !== null ? b.state.names[b.s.i] : null;
  };
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap gap-px" role="group" aria-label={k("cardC")}>
        {Array.from({ length: total - 1 }, (_, i) => {
          const who = stepWho(i);
          const bad = sc.kind === "rag" ? rag[i].deadlocked.length > 0 : bank[i].kind === "safety" && (bank[i] as { s: { fits?: boolean } }).s.fits === false;
          return (
            <button
              key={i}
              onClick={() => player.seek(i + 1)}
              title={`${i + 2}: ${stepLabel(i)}`}
              aria-label={`${i + 2}: ${stepLabel(i)}`}
              className={`h-7 min-w-7 rounded-[3px] px-1 text-[11px] font-bold text-white ${i + 1 === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i + 1 > idx ? "opacity-40" : ""} ${bad ? "outline outline-2 outline-[var(--ph3)]" : ""}`}
              style={{ background: who ? colorOf(who) : "#475569" }}
            >
              {who ?? "OS"}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: the kernel's tables.
  const td = "px-1.5 py-0.5";
  const detail =
    sc.kind === "rag" ? (
      <div className="flex max-w-[720px] flex-wrap gap-3 text-[12px] text-ink">
        <div className="mb-1 w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
        <table className="border-collapse font-mono text-[11.5px]" aria-label={d("ui.procs")}>
          <thead className="border-b border-hair text-ink-soft">
            <tr>
              {(["proc", "state", "holds", "waits"] as const).map((c) => (
                <th key={c} className={`${td} text-start font-semibold`}>
                  {d(`ui.col.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {procRows.map((r) => (
              <tr key={r.p} className={ragStep?.p === r.p ? "bg-hair/50 font-semibold" : ""}>
                <td className={td}>
                  {dot(r.p)}
                  {r.p}
                </td>
                <td className={td}>{d(`ui.st.${r.state}`)}</td>
                <td className={td}>{r.holds.join(", ") || "—"}</td>
                <td className={td}>{r.waits.join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="border-collapse font-mono text-[11.5px]" aria-label={d("ui.res")}>
          <thead className="border-b border-hair text-ink-soft">
            <tr>
              {(["res", "owner", "queue"] as const).map((c) => (
                <th key={c} className={`${td} text-start font-semibold`}>
                  {d(`ui.col.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(sc.kind === "rag" ? sc.setup.resources : []).map((r) => (
              <tr key={r.id}>
                <td className={td}>
                  {r.id} ({devName(r.id)}
                  {r.instances > 1 ? ` ×${r.instances}` : ""})
                </td>
                <td className={td}>{Object.entries(ragStep?.state.held[r.id] ?? {}).filter(([, n]) => n > 0).map(([p, n]) => (n > 1 ? `${p}×${n}` : p)).join(", ") || "—"}</td>
                <td className={td}>{(ragStep?.state.waiting ?? []).filter((w) => w.r === r.id).map((w) => w.p).join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : bankState ? (
      <div className="text-[12px] text-ink">
        <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailBank").toUpperCase()}</div>
        <table className="border-collapse font-mono text-[11.5px]" aria-label={k("detailBank")}>
          <thead className="border-b border-hair text-ink-soft">
            <tr>
              <th className={`${td} text-start`} />
              {(["allocation", "max", "need", "finish"] as const).map((c) => (
                <th key={c} className={`${td} text-start font-semibold`}>
                  {d(`col.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bankState.names.map((p, i) => {
              const nd = need(bankState)[i];
              const here = sv?.i === i;
              return (
                <tr key={p} className={here ? (sv?.fits || sv?.kind === "finish" ? "bg-[var(--ok,#dcfce7)]/40 font-semibold" : "bg-[#fee2e2]/50 font-semibold") : ""}>
                  <td className={td}>
                    {dot(p)}
                    {p}
                  </td>
                  <td className={td}>{bankState.allocation[i].join(" ")}</td>
                  <td className={td}>{bankState.max[i].join(" ")}</td>
                  <td className={td}>{nd.join(" ")}</td>
                  <td className={td}>{sv ? (sv.finish[i] ? "true" : "false") : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-1 font-mono text-[11.5px]">
          {d("col.available")} = {vec(bankState.available)}
          {sv ? `   ${d("col.work")} = ${vec(sv.work)}` : ""}
        </p>
      </div>
    ) : null;

  const PARTS: DlPartId[] = ["core0", "core1", "imc", "ring", "bus", "ram", "mem", "usb", "procs", "devices", "edges", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const tag = (() => {
    if (!actor && flow.kind === null) return null;
    const who = actor ?? k("wire.kernel");
    return { out: k(`wire.${flow.kind ?? "none"}`, { p: who, r: flow.r ? `${flow.r} (${devName(flow.r)})` : "" }) };
  })();
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <DlPc3D
        stepKey={`${sc.id}:${extra.length}:${idx}`}
        mode={sc.kind}
        procs={procs}
        res={res}
        edges={edges}
        colorOf={colorOf}
        actor={actor}
        memRows={memRows}
        flow={flow}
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
        .filter((c) => (c.id !== "spreader" || layers.spreader) && (c.id !== "edges" || sc.kind === "rag"))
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
        lessonTo="/topic/m07-definition"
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
            heading: text.title,
            counter: `${idx + 1} / ${total}`,
            body: <RichText text={text.body.join(" ")} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
