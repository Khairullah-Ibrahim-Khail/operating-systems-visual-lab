import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { DEV_MODES, DEV_PROGRAMS, DEV_SCENARIOS, devTotals, runDevices, type Dev, type DevMode, type DevScenario, type DevState, type DevStep, type DevKind } from "@/simulations/io/devices";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PrintPc3D, type PrintFlow, type PrintPartId } from "@/visualizations/three/PrintPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;
export const PHASES = ["get", "make", "print", "end"] as const;
type Phase = (typeof PHASES)[number];

const GET: DevKind[] = ["start", "arrive", "open", "openWait", "openShared", "spoolOpen", "grant", "deadlock"];
const MAKE: DevKind[] = ["work", "scan", "spoolWrite"];
const PRINT: DevKind[] = ["send", "pageWait", "printed", "jobQueued", "jobStart", "jobDone"];
export function phaseOf(s: DevStep | null): Phase {
  if (!s || GET.includes(s.kind)) return "get";
  if (MAKE.includes(s.kind)) return "make";
  if (PRINT.includes(s.kind)) return "print";
  return "end";
}

/** How the step moves data on the machine, and which RAM row it starts from. */
export function flowOf(s: DevStep | null): { flow: PrintFlow; row: string | null; file: string | null } {
  if (!s) return { flow: null, row: null, file: null };
  const p = s.p;
  switch (s.kind) {
    case "open":
    case "openWait":
    case "grant":
    case "close":
      return { flow: "ask", row: s.dev, file: null };
    case "openShared":
    case "pageWait":
      return { flow: "ask", row: "printer", file: null };
    case "spoolOpen":
    case "jobQueued":
    case "jobDone":
      return { flow: "ask", row: "spooler", file: p };
    case "work":
      return { flow: "ask", row: p, file: null };
    case "spoolWrite":
      return { flow: "spool", row: p, file: p };
    case "send":
    case "jobStart":
      return s.data.spooler || s.kind === "jobStart" ? { flow: "spoolPrint", row: "spooler", file: p } : { flow: "print", row: p, file: null };
    case "printed":
      return { flow: "printed", row: null, file: null };
    case "scan":
      return { flow: "scan", row: p, file: null };
    default:
      return { flow: null, row: p, file: null };
  }
}

const WAIT = "#dc2626";
const SCAN = "#0d9488";
const sec = (ms: number) => (ms / 1000).toLocaleString("en", { maximumFractionDigits: 1 });

/** Device allocation and spooling lab (Module 11): a dedicated printer, a shared one, a spooled one, and a deadlock. */
export default function SpoolLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`spl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scenario, setScenario] = useState<DevScenario>(() => DEV_SCENARIOS.find((s) => s === params.get("scenario")) ?? "three");
  const [mode, setMode] = useState<DevMode>(() => DEV_MODES.find((m) => m === params.get("mode")) ?? "dedicated");
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runDevices(scenario, mode), [scenario, mode]);
  const steps = useMemo<Array<DevStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${scenario}:${mode}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const x = Number(params.get("step"));
    const first = at ? steps.findIndex((s) => s?.kind === at) : Number.isInteger(x) && x > 0 && x < steps.length ? x : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st: DevState = step?.state ?? run[0].state;
  const progs = DEV_PROGRAMS[scenario];
  const colorOf = (p: string | null) => (p ? `hsl(${processHue(progs.findIndex((x) => x.id === p))}, 55%, 45%)` : "#475569");
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const last = run[run.length - 1];
  const totalPages = st.procs.reduce((a, p) => a + p.pages, 0);
  const devName = (d: Dev | null) => (d ? k(`dev.${d}`) : "");
  const cycleText = (c: string[]) => {
    const parts: string[] = [];
    for (let i = 0; i + 2 < c.length; i += 2) parts.push(k("cycle", { p: c[i], dev: devName(c[i + 1] as Dev), h: c[i + 2] }));
    return parts.join("; ");
  };

  // ---- Text ------------------------------------------------------------------------------------------------
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const vars = {
    ...d,
    p: step?.p ?? "",
    dev: devName(step?.dev ?? null),
    t: sec(step?.t ?? 0),
    s: d.ms !== undefined ? sec(Number(d.ms)) : "",
    cycle: st.deadlock ? cycleText(st.deadlock) : "",
  };
  const text = (() => {
    if (!step) return { title: k(`scenario.${scenario}`), body: [k(`about.${mode}`)] };
    let key: string = step.kind;
    if (step.kind === "start") key = `start.${scenario}`;
    if (step.kind === "send" && d.spooler) key = "send.spooler";
    if (step.kind === "printed" && d.spooler) key = "printed.spooler";
    if (step.kind === "close" && d.shared) key = "close.shared";
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, vars)] };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const printedNow = st.paper.length;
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
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s) === x))}
      rows={[
        { label: k("row.time"), value: `${sec(st.t)} s` },
        { label: k("row.printed"), value: `${printedNow} / ${totalPages}` },
        { label: k("row.busy"), value: `${sec(st.printerBusy)} s` },
        { label: k("row.done"), value: st.procs.filter((p) => p.status === "done").map((p) => p.id).join(", ") || k("none"), tone: st.deadlock ? "var(--ph3)" : undefined },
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

  const compare = DEV_MODES.map((m) => ({ m, ...devTotals(scenario, m) }));
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("scenarioLabel")}</div>
          <Segmented label={k("scenarioLabel")} value={scenario} onChange={(s) => setScenario(s as DevScenario)} options={DEV_SCENARIOS.map((s) => ({ value: s, label: k(`scenarioShort.${s}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("modeLabel")}</div>
          <Segmented label={k("modeLabel")} value={mode} onChange={(m) => setMode(m as DevMode)} options={DEV_MODES.map((m) => ({ value: m, label: k(`modeShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${mode}`)} />
          </p>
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
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.ends")}</th>
              <th className={th}>{k("col.last")}</th>
              <th className="py-0.5 font-semibold">{k("col.paper")}</th>
            </tr>
          </thead>
          <tbody>
            {compare.map((c) => (
              <tr key={c.m} className={`border-t border-hair ${c.m === mode ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`modeShort.${c.m}`)}</td>
                <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums">{c.deadlock ? k("stuck") : Object.values(c.exits).map((x) => sec(Number(x))).join(" / ") + " s"}</td>
                <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums">{c.deadlock ? "—" : `${sec(c.end)} s`}</td>
                <td className="py-0.5" style={{ color: c.deadlock || c.mixed ? "var(--ph3)" : undefined }}>
                  {c.deadlock ? k("paper.deadlock") : c.mixed ? k("paper.mixed") : k("paper.ok")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">{k("compareNote", { progs: progs.map((p) => p.id).join(" / ") })}</p>
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as "linux" | "windows")} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: who did what, second by second. One lane per program, the printer and the scanner.
  const endT = last.kind === "deadlock" ? last.t + 1500 : last.t;
  const pct = (x: number) => `${(100 * Math.min(x, endT)) / endT}%`;
  type Seg = { lane: string; from: number; to: number; color: string; label: string };
  const segs = useMemo(() => {
    const out: Seg[] = [];
    const add = (lane: string, from: number, to: number, color: string, label: string) => {
      const prev = out[out.length - 1];
      const same = [...out].reverse().find((s) => s.lane === lane);
      if (same && same.to === from && same.color === color && same.label === label) same.to = to;
      else if (to > from) out.push({ lane, from, to, color, label });
      void prev;
    };
    for (let i = 0; i < run.length; i++) {
      const s = run[i];
      const next = i + 1 < run.length ? run[i + 1].t : endT;
      if (next <= s.t) continue;
      for (const p of s.state.procs) {
        const c = colorOf(p.id);
        if (p.status === "working") add(p.id, s.t, next, c, "work");
        if (p.status === "waitOpen" || p.status === "waitPrinter" || p.status === "deadlocked") add(p.id, s.t, next, WAIT, "wait");
        if (p.status === "printing") add(p.id, s.t, next, c, "print");
        if (p.status === "scanning") add(p.id, s.t, next, SCAN, "scan");
      }
      if (s.state.printer.printing) add("printer", s.t, next, colorOf(s.state.printer.printing.p), s.state.printer.printing.p);
      if (s.state.scanner.scanning) add("scanner", s.t, next, colorOf(s.state.scanner.scanning), s.state.scanner.scanning);
    }
    // A deadlock never ends: the stuck programs keep waiting past the end of the axis.
    if (last.kind === "deadlock") for (const p of last.state.procs) if (p.status === "deadlocked") add(p.id, last.t, endT, WAIT, "wait");
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, endT]);
  const lanes = [...progs.map((p) => p.id), "printer", ...(scenario === "deadlock" ? ["scanner"] : [])];
  const every = endT > 12000 ? 3000 : endT > 6000 ? 2000 : 500;
  const marks = Array.from({ length: Math.floor(endT / every) + 1 }, (_, i) => i * every);
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        {lanes.map((lane) => (
          <div key={lane} className="flex items-center gap-2">
            <div className="w-16 shrink-0 text-[11px] text-ink-soft">{lane === "printer" || lane === "scanner" ? devName(lane as Dev) : lane}</div>
            <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
              {segs
                .filter((s) => s.lane === lane)
                .map((s, i) => (
                  <div
                    key={i}
                    title={`${sec(s.from)}–${sec(s.to)} s`}
                    className="absolute top-0.5 flex h-3 items-center justify-center overflow-hidden rounded-[2px] text-[8.5px] font-semibold text-white"
                    style={{ left: pct(s.from), width: `calc(${pct(s.to - s.from)} - 1px)`, background: s.color, opacity: s.from < st.t || (s.from === st.t && idx === steps.length - 1) ? 1 : 0.25, backgroundImage: s.label === "print" ? "repeating-linear-gradient(45deg, rgba(255,255,255,.35) 0 3px, transparent 3px 6px)" : undefined }}
                  >
                    {(lane === "printer" || lane === "scanner") && s.to - s.from >= endT / 18 ? s.label : ""}
                  </div>
                ))}
              <div className="absolute -top-0.5 h-5 w-0.5 bg-ink" style={{ left: pct(st.t) }} />
            </div>
          </div>
        ))}
        <div className="flex gap-2">
          <div className="w-16 shrink-0" />
          <div className="relative h-3 flex-1 text-[10px] tabular-nums text-ink-soft">
            {marks.map((m) => (
              <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m) }}>
                {sec(m)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        <span className="flex items-center gap-1">
          {progs.map((p) => (
            <span key={p.id} className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colorOf(p.id) }} />
          ))}
          {k("seg.work")}
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colorOf(progs[0].id), backgroundImage: "repeating-linear-gradient(45deg, rgba(255,255,255,.45) 0 2px, transparent 2px 4px)" }} />
          {k("seg.print")}
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: WAIT }} />
          {k("seg.wait")}
        </span>
        {scenario === "deadlock" && (
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SCAN }} />
            {k("seg.scan")}
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k(last.kind === "deadlock" ? "axisStuck" : "axis")}</p>
    </SheetCard>
  );

  // ---- Detail A: the kernel's device table (and the print queue, and the wait-for cycle).
  const cell = "border border-hair px-1.5 py-0.5";
  const devRows: Array<{ dev: Dev; kind: string; held: string; queue: string }> = [
    {
      dev: "printer",
      kind: k(`kind.${mode}`),
      held: mode === "dedicated" ? st.printer.holder ?? k("free") : mode === "spooled" ? k("heldSpooler") : k("heldNobody"),
      queue: mode === "dedicated" ? st.printer.queue.join(", ") || "—" : mode === "interleaved" ? st.printer.pageQueue.map((p) => k("pageOf", { p })).join(", ") || "—" : st.spool.queue.map((p) => k("jobOf", { p })).join(", ") || "—",
    },
    ...(scenario === "deadlock" ? [{ dev: "scanner" as Dev, kind: k("kind.dedicated"), held: st.scanner.holder ?? k("free"), queue: st.scanner.queue.join(", ") || "—" }] : []),
  ];
  const detail = (
    <div className="max-w-[560px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="overflow-x-auto rounded border border-hair bg-panel/85 p-1.5">
        <table className="border-collapse text-[11px]" aria-label={k("detail")}>
          <thead>
            <tr className="text-left">
              <th className={cell}>{k("d.dev")}</th>
              <th className={cell}>{k("d.kind")}</th>
              <th className={cell}>{k("d.held")}</th>
              <th className={cell}>{k(mode === "spooled" ? "d.jobs" : "d.queue")}</th>
            </tr>
          </thead>
          <tbody>
            {devRows.map((r) => (
              <tr key={r.dev} className={step?.dev === r.dev ? "bg-ink text-panel" : ""}>
                <td className={cell}>{devName(r.dev)}</td>
                <td className={cell}>{r.kind}</td>
                <td className={cell}>{r.held}</td>
                <td className={cell}>{r.queue}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {st.deadlock && (
          <p className="mt-1 font-semibold" style={{ color: "var(--ph3)" }}>
            {k("d.cycle")}: {st.deadlock.map((x, i) => (i % 2 ? devName(x as Dev) : x)).join(" → ")}
          </p>
        )}
        {mode === "spooled" && st.spool.job && <p className="mt-1 text-[11px] text-ink-soft">{k("d.job", { p: st.spool.job.p, page: st.spool.job.page, of: st.spool.job.of })}</p>}
      </div>
    </div>
  );

  // ---- The machine.
  const f = flowOf(step);
  const color = st.deadlock && step?.kind === "deadlock" ? WAIT : colorOf(step?.p ?? null);
  const statusText = (p: DevState["procs"][number]) => {
    switch (p.status) {
      case "new":
        return k("status.new");
      case "working":
        return k("status.working", { page: p.sent + 1 });
      case "waitOpen":
        return k("status.waitOpen", { dev: devName(p.waitsFor) });
      case "waitPrinter":
        return k("status.waitPrinter");
      case "printing":
        return k("status.printing", { page: p.sent });
      case "scanning":
        return k("status.scanning");
      case "done":
        return k("status.done", { t: sec(p.exitAt ?? 0) });
      case "deadlocked":
        return k("status.deadlocked", { dev: devName(p.waitsFor) });
      default:
        return k("status.ready");
    }
  };
  const holds = (p: DevState["procs"][number]) => (p.holds.length ? ` · ${k("holds", { devs: p.holds.map(devName).join(", ") })}` : "");
  const rows = [
    ...st.procs.map((p) => ({ id: p.id, top: k("rowProg", { p: p.id, n: p.pages }), sub: statusText(p) + holds(p), hot: f.row === p.id && !!step, color: colorOf(p.id) })),
    { id: "printer", top: k("rowPrinter"), sub: `${k(`kind.${mode}`)} · ${devRows[0].held}${devRows[0].queue !== "—" ? ` · ${k("waiting", { q: devRows[0].queue })}` : ""}`, hot: f.row === "printer" },
    ...(scenario === "deadlock" ? [{ id: "scanner", top: k("rowScanner"), sub: `${devRows[1].held}${devRows[1].queue !== "—" ? ` · ${k("waiting", { q: devRows[1].queue })}` : ""}`, hot: f.row === "scanner" }] : []),
    ...(mode === "spooled" ? [{ id: "spooler", top: k(`rowSpooler.${os}`), sub: st.spool.job ? k("spooler.printing", { p: st.spool.job.p, page: st.spool.job.page, of: st.spool.job.of }) : st.spool.queue.length ? k("spooler.queue", { q: st.spool.queue.join(", ") }) : k("spooler.idle"), hot: f.row === "spooler" }] : []),
  ];
  const files = progs.map((p) => {
    const file = st.spool.files.find((x) => x.p === p.id);
    const done = st.paper.filter((x) => x.p === p.id).length;
    const sub = mode !== "spooled" ? k("file.none") : file ? (st.spool.job?.p === p.id ? k("file.printing") : file.closed ? k("file.queued") : k("file.writing")) : done ? k("file.deleted") : k("file.none");
    const n = progs.indexOf(p) + 1;
    // Real spool file names: CUPS keeps a job's data as d<job id>-<document>; Windows writes <number>.SPL.
    return { id: p.id, top: `${p.id} · ${os === "linux" ? `d0000${n}-001` : `0000${n}.SPL`}`, sub, pages: file?.pages ?? 0, color: colorOf(p.id), hot: f.file === p.id && !!step };
  });
  const lastPrinted = step?.kind === "printed";
  const tray = st.paper.map((x, i) => {
    const of = st.procs.find((p) => p.id === x.p)?.pages ?? 1;
    return { label: `${x.p} ${x.page}/${of}`, color: colorOf(x.p), hot: lastPrinted && i === st.paper.length - 1 };
  });
  const pr = st.printer.printing;
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "send":
      case "jobStart":
        return { out: k("wire.page", { p: step.p ?? "", page: Number(d.page ?? 1) }) };
      case "spoolWrite":
        return { out: k("wire.spool", { p: step.p ?? "", page: Number(d.page) }) };
      case "scan":
        return { out: k("wire.scan") };
      case "openWait":
        return { out: k("wire.ask", { dev: devName(step.dev) }), back: k("wire.busy") };
      case "open":
        return { out: k("wire.ask", { dev: devName(step.dev) }), back: k("wire.yours") };
      default:
        return null;
    }
  })();
  const cpuColor = f.flow === "ask" || f.flow === "spool" || f.flow === "print" ? color : null;
  const PARTS: PrintPartId[] = ["core", "ram", "kmem", "ssd", "spool", "chipset", "usb", "printer", "tray", "scanner", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <PrintPc3D
        stepKey={`${scenario}:${mode}:${idx}`}
        flow={f.flow}
        color={color}
        cpuColor={cpuColor}
        rows={rows}
        spool={{ title: k("spoolTitle"), sub: mode === "spooled" ? k(`spoolDir.${os}`) : k("spoolOff"), files }}
        tray={tray}
        printing={pr ? { label: `${pr.p} ${pr.page}/${st.procs.find((p) => p.id === pr.p)?.pages ?? 1}`, color: colorOf(pr.p) } : null}
        scanning={st.scanner.scanning}
        row={f.row}
        file={f.file}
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
  const lesson = mode === "spooled" ? "m11-spooling" : scenario === "deadlock" ? "m11-device-reservation" : "m11-device-allocation";

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo={`/topic/${lesson}`}
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k(`figText.${scenario}`)}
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
