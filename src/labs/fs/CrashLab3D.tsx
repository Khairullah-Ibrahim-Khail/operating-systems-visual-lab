import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { HOME, JOURNAL0, runCrash, writesOf, type Blk, type CrashMode, type CrashState, type CrashStep } from "@/simulations/fs/crash";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { FsPc3D, type FsFlow, type FsPartId } from "@/visualizations/three/FsPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1400;
const MODES: CrashMode[] = ["none", "ordered", "journal"];
const ORDERS: Record<string, Blk[]> = { dib: ["D", "I", "B"], ibd: ["I", "B", "D"], bid: ["B", "I", "D"] };
export const PHASES = ["write", "crash", "recover", "result"] as const;
type Phase = (typeof PHASES)[number];

export function phaseOf(s: CrashStep | null): Phase {
  if (!s || s.kind === "update" || s.kind === "write" || s.kind === "flush") return "write";
  if (s.kind === "crash" || s.kind === "reboot") return "crash";
  if (s.kind === "result") return "result";
  return "recover";
}
export function touchOf(s: CrashStep | null): { row: string | null; block: number | null; flow: FsFlow } {
  if (!s) return { row: null, block: null, flow: null };
  if (s.block !== null && s.io) return { row: null, block: s.block, flow: s.io === "read" ? "diskRead" : "diskWrite" };
  if (s.kind === "update") return { row: "tx", block: null, flow: "dirty" };
  if (s.kind === "flush" || s.kind === "discard" || s.kind === "fsckCheck") return { row: "tx", block: null, flow: "cpu" };
  return { row: null, block: null, flow: null };
}

/** Crash-consistency lab (Module 10): one append, a power cut at any write, and the recovery after it. */
export default function CrashLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`cr.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<CrashMode>(() => MODES.find((m) => m === params.get("mode")) ?? "ordered");
  const [orderId, setOrderId] = useState(() => (params.get("order") && ORDERS[params.get("order")!] ? params.get("order")! : "dib"));
  const total = writesOf(mode);
  const [cut, setCut] = useState(() => {
    const c = Number(params.get("cut"));
    return Number.isFinite(c) && params.get("cut") !== null ? c : 4;
  });
  const crashAfter = Math.min(cut, total);
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const run = useMemo(() => runCrash(mode, crashAfter, ORDERS[orderId]), [mode, crashAfter, orderId]);
  const steps = useMemo<Array<CrashStep | null>>(() => [null, ...run.steps], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${mode}:${crashAfter}:${orderId}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s?.kind === at) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const initial: CrashState = { home: { D: "old", I: "old", B: "old" }, journal: [], ram: [], powered: true, notes: [] };
  const st = step?.state ?? initial;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));

  // ---- The disk: the three home blocks, the journal area and some other files' blocks.
  const NEW = "#2f7d4f";
  const OLD = "#7b8496";
  const META = "#55657f";
  const OTHER = "#8a6fb0";
  const homeOf: Record<number, Blk> = { [HOME.D]: "D", [HOME.I]: "I", [HOME.B]: "B" };
  const tiles = Array.from({ length: 32 }, (_, b) => {
    const h = homeOf[b];
    if (h) return { top: String(b), sub: `${h} ${k(`age.${st.home[h]}`)}`, color: st.home[h] === "new" ? NEW : OLD, free: false, cached: false, dirty: false };
    if (b >= JOURNAL0 && b < JOURNAL0 + 9) {
      const j = st.journal[b - JOURNAL0];
      return { top: String(b), sub: j ?? k("use.journal"), color: j ? (j === "TxE" ? "#b45309" : "#2563eb") : "#9fb0cc", free: !j && false, cached: false, dirty: false };
    }
    if (b < 6) return { top: String(b), sub: k(`use.meta${b}`), color: META, free: false, cached: false, dirty: false };
    if (b >= 6 && b < 12) return { top: String(b), sub: k("use.other"), color: OTHER, free: false, cached: false, dirty: false };
    return { top: String(b), sub: "", color: "#ffffff", free: true, cached: false, dirty: false };
  });
  const slots = st.ram.map((b) => ({ b: HOME[b], top: b, sub: k("dirty"), color: NEW, dirty: true }));
  const jText = st.journal.length ? st.journal.join(" · ") : k("empty");
  const rows = [
    { id: "tx", top: k(`row3d.tx.${mode}`), sub: st.powered ? (st.ram.length ? k("row3d.dirtyN", { n: st.ram.length }) : k("row3d.clean")) : k("row3d.off") },
    { id: "home", top: k("row3d.home"), sub: (["D", "I", "B"] as Blk[]).map((b) => `${b} ${k(`age.${st.home[b]}`)}`).join(" · ") },
    { id: "journal", top: k("row3d.journal"), sub: mode === "none" ? k("row3d.noJournal") : jText },
    { id: "result", top: k("row3d.result"), sub: step?.kind === "result" ? k(run.outcome.consistent ? (run.outcome.garbage ? "res.garbage" : run.outcome.newData ? "res.new" : "res.lost") : "res.broken") : "…" },
  ];
  const touch = touchOf(step);

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const text = (() => {
    if (!step) return { title: k(`mode.${mode}`), body: [k(`modeAbout.${mode}`)] };
    let key: string = step.kind;
    if (step.kind === "write") key = `write.${String(d.to)}${d.what === "TxB" ? "TxB" : d.what === "TxE" ? "TxE" : ""}`;
    if (step.kind === "fsckCheck") key = d.ok ? "fsckCheck.ok" : d.inode !== undefined ? (d.points === -1 ? "fsckCheck.inodeOld" : "fsckCheck.inodeNew") : "fsckCheck.bitmap";
    if (step.kind === "fsckFix") key = `fsckFix.${String(d.fix)}`;
    if (step.kind === "result") {
      const o = run.outcome;
      key = !d.crashed ? "result.noCrash" : o.garbage ? "result.garbage" : o.leak ? "result.leak" : o.newData ? "result.new" : "result.lost";
    }
    const what = d.what !== undefined ? k(`blk.${String(d.what)}`) : "";
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, { ...d, what, b: step.block ?? "", of: total })] };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const upto = steps.slice(1, idx + 1) as CrashStep[];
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
        const j = steps.findIndex((s, n) => n > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s) === x))}
      rows={[
        { label: k("row.mode"), value: k(`mode.${mode}`) },
        { label: k("row.writes"), value: `${upto.filter((s) => s.kind === "write").length} / ${total}` },
        { label: k("row.power"), value: st.powered ? k("on") : k("off"), tone: st.powered ? undefined : "var(--ph3)" },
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

  // Every possible power cut for this mode, with its outcome (the engine runs each one).
  const table = Array.from({ length: total + 1 }, (_, c) => ({ c, o: runCrash(mode, c, ORDERS[orderId]).outcome }));
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("modeLabel")}</div>
          <Segmented label={k("modeLabel")} value={mode} onChange={(m) => setMode(m as CrashMode)} options={MODES.map((m) => ({ value: m, label: k(`modeShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`modeAbout.${mode}`)} />
          </p>
        </div>
        {mode === "none" && (
          <div className="space-y-2">
            <div className="text-[13px] text-ink">{k("orderLabel")}</div>
            <Segmented label={k("orderLabel")} value={orderId} onChange={(o) => setOrderId(o as string)} options={Object.entries(ORDERS).map(([id, o]) => ({ value: id, label: o.join("→") }))} />
          </div>
        )}
        <div>
          <label htmlFor="cr-cut" className="mb-1 block text-[13px] text-ink">
            {crashAfter >= total ? k("cutNone") : k("cutAt", { k: crashAfter, n: total })}
          </label>
          <input id="cr-cut" type="range" min={0} max={total} value={crashAfter} onChange={(e) => setCut(Number(e.target.value))} className="w-full accent-[var(--ph3)]" />
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("allCuts")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("allCuts").toUpperCase()}</caption>
          <tbody>
            {table.map(({ c, o }) => (
              <tr key={c} className={`border-t border-hair ${c === crashAfter ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{c >= total ? k("cutNoneShort") : k("cutShort", { k: c })}</td>
                <td className="py-0.5">{o.garbage ? k("res.garbage") : !o.consistent ? k("res.broken") : o.leak ? k("res.leak") : o.newData ? k("res.new") : k("res.lost")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-1.5 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          {(["linux", "windows"] as const).map((o) => (
            <p key={o}>
              <RichText text={k(`real.${o}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap items-end gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const c = s.kind === "crash" ? "#c026d3" : s.io === "write" ? (s.kind === "write" ? "#2563eb" : "#16a34a") : s.io === "read" ? "#dc2626" : null;
          const label = `${i + 1}: ${k(`title.${s.kind}`)}${s.block !== null ? ` · b${s.block}` : ""}`;
          return (
            <button
              key={i}
              onClick={() => player.seek(i)}
              title={label}
              aria-label={label}
              className={`w-4 rounded-[2px] ${c ? "h-7" : "h-3"} ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-35" : ""}`}
              style={{ background: c ?? "var(--hair, #cbd5e1)" }}
            />
          );
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  const cell = "border border-hair px-1.5 py-0.5";
  // After the power cut RAM holds nothing of the update any more.
  const afterCrash = upto.some((s) => s.kind === "crash");
  const detail = (
    <div className="max-w-[760px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="space-y-1.5 overflow-x-auto rounded border border-hair bg-panel/85 p-1.5">
        <table className="border-collapse text-[11px]" aria-label={k("d.table")}>
          <thead>
            <tr>
              <th className={`${cell} text-left`}>{k("d.block")}</th>
              <th className={`${cell} text-left`}>{k("d.home")}</th>
              <th className={`${cell} text-left`}>{k("d.disk")}</th>
              <th className={`${cell} text-left`}>{k("d.ram")}</th>
              <th className={`${cell} text-left`}>{k("d.journal")}</th>
            </tr>
          </thead>
          <tbody>
            {(["D", "I", "B"] as Blk[]).map((b) => (
              <tr key={b} className={d.what === b ? "bg-hair/60" : ""}>
                <td className={cell}>{k(`blk.${b}`)}</td>
                <td className={cell}>{HOME[b]}</td>
                <td className={cell} style={{ color: st.home[b] === "new" ? NEW : undefined, fontWeight: st.home[b] === "new" ? 700 : 400 }}>
                  {k(`age.${st.home[b]}`)}
                </td>
                <td className={cell}>{st.ram.includes(b) ? k("dirty") : afterCrash ? k("lost") : k("clean")}</td>
                <td className={cell}>{mode === "none" ? "—" : st.journal.includes(b) ? k("yes") : k("no")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11px] text-ink-soft">
          {st.home.I === st.home.B ? k("d.agree") : k("d.disagree")} {st.home.I === "new" && st.home.D === "old" ? k("d.garbage") : ""}
        </p>
      </div>
    </div>
  );

  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${mode}:${crashAfter}:${orderId}:${idx}`}
        tiles={tiles}
        rows={rows}
        slots={slots}
        touch={{ ...touch, color: step?.kind === "crash" ? "#111827" : NEW }}
        flowTag={touch.flow && touch.flow !== "cpu" ? { out: k(`wire.${touch.flow}`, { b: touch.block ?? "" }) } : null}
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
        lessonTo="/topic/m10-journaling"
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
            heading: step ? text.title : k("start"),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={text.body.join(" ")} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
