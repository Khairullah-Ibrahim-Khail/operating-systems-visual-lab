import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PagingMachine3D, type PagingPartId } from "@/visualizations/three/PagingMachine3D";
import {
  BELADY_STRING,
  PAGING_ALGOS,
  PAGING_LIMITS,
  PAGING_PHASES,
  PAGING_REFS,
  formatPagingRefs,
  pagingStories,
  parsePagingRefs,
  runPaging,
  validatePaging,
  type PagingAlgo,
  type PagingStep,
} from "@/simulations/memory/paging";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { Gauge } from "@/visualizations/sheet/Gauge";
import { LiveChart } from "@/visualizations/sheet/LiveChart";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { PagingDetail } from "./PagingDetail";

const INTERVAL = 1100;
const PAGES = PAGING_LIMITS.page + 1;
const PARTS: PagingPartId[] = ["core", "regs", "mmu", "imc", "io", "ring", "bus", "ram", "frames", "hand", "ssd", "pages", "pcie", "spreader"];
const fmt = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? `{${k}}`));

/** Paging and page replacement lab (Module 9): follow every reference, hit or fault, through the real machine. */
export default function PagingLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`pg.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [algo, setAlgo] = useState<PagingAlgo>(() => {
    const a = params.get("algo") as PagingAlgo | null;
    return a && PAGING_ALGOS.includes(a) ? a : "fifo";
  });
  const [frames, setFrames] = useState(() => Math.min(7, Math.max(1, Number(params.get("frames")) || 3)));
  const [refsText, setRefsText] = useState(() => {
    const r = params.get("refs");
    const parsed = r ? parsePagingRefs(r) : [];
    return parsed.length && parsed.length <= PAGING_LIMITS.refs ? formatPagingRefs(parsed) : PAGING_REFS;
  });
  const [draft, setDraft] = useState(refsText);
  const tlbSize = 2;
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

  // ---- Engine (pure) -------------------------------------------------------------------------
  const refs = useMemo(() => parsePagingRefs(refsText), [refsText]);
  const steps = useMemo(() => runPaging({ refs, frames, algo, tlbSize }), [refs, frames, algo]);
  const stories = useMemo(() => pagingStories(steps), [steps]);
  // Faults for 1…7 frames with this algorithm and string: the chart, from the same engine.
  const curve = useMemo(
    () => Array.from({ length: 7 }, (_, i) => [i + 1, runPaging({ refs, frames: i + 1, algo, tlbSize }).at(-1)!.state.stats.faults] as [number, number]),
    [refs, algo],
  );
  const player = useStepPlayer(steps.length, INTERVAL, `${algo}|${frames}|${refsText}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const s = Number(params.get("step"));
    // `at=<kind>`: open at the first step of that kind (links from the lessons use it).
    const at = params.get("at");
    const first = at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    else if (s > 0) player.seek(s - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step.state;
  const phIdx = PAGING_PHASES.indexOf(step.phase);
  const story = stories[step.t];
  const refSteps = steps.slice(story.from, story.to + 1);
  const sofar = steps.slice(story.from, idx + 1);
  const nsSoFar = sofar.reduce((a, s) => a + s.ns, 0);
  const phaseNsSoFar = sofar.filter((s) => s.phase === step.phase).reduce((a, s) => a + s.ns, 0);
  const progress = story.phaseNs[step.phase] > 0 ? phaseNsSoFar / story.phaseNs[step.phase] : 1;
  const inFault = sofar.some((s) => s.kind === "fault");
  const skipped = PAGING_PHASES.map((p) => !refSteps.some((s) => s.phase === p));
  const phaseNames = PAGING_PHASES.map((p) => k(`phase.${p}`));
  const op = (w: boolean) => k(w ? "write" : "read");
  const victimStep = sofar.find((s) => s.kind === "victim");
  const frameNow = [...sofar].reverse().find((s) => s.frame !== undefined && s.kind !== "scan" && s.kind !== "victim" && s.kind !== "unmap" && s.kind !== "writeSubmit" && s.kind !== "writeBack" && s.kind !== "writeIrq" && s.kind !== "drop")?.frame;
  const pteStep = sofar.find((s) => s.kind === "pteRead");
  const tlbStep = sofar.find((s) => s.kind === "tlbHit" || s.kind === "tlbMiss");

  // ---- Text ----------------------------------------------------------------------------------
  const bodyOf = (s: PagingStep): string => {
    const p = { p: s.page, f: s.frame ?? "", v: s.victim ?? "", op: op(s.write) };
    const prevSame = steps.slice(story.from, steps.indexOf(s) + 1).reduce((a, x) => a + x.ns, 0);
    switch (s.kind) {
      case "pteRead":
        return k(s.data.present ? "step.pteReadPresent" : "step.pteReadAbsent", p);
      case "access":
      case "retry":
        return k(`step.${s.kind}`, { ...p, ns: formatNs(prevSame) });
      case "scan": {
        const q = s.state.frames[s.frame ?? 0]?.page ?? "";
        if (s.data.action === "skip") return k("step.scanSkip", { ...p, q, pass: s.data.pass, cls: s.data.cls });
        return k("step.scanClear", { ...p, q, flush: s.data.flushed ? k("step.flush") : "" });
      }
      case "victim": {
        const never = algo === "opt" && (s.scores?.[s.frame ?? 0] ?? null) === null ? k("step.victim.optNever") : "";
        return k(`step.victim.${algo}`, { ...p, never, cls: Number(s.data.r) * 2 + Number(s.data.d) });
      }
      default:
        return k(`step.${s.kind}`, p);
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: PagingStep): { out: string; back?: string } | null => {
    const p = { p: s.page, f: s.frame ?? "", v: s.victim ?? "", op: op(s.write) };
    switch (s.kind) {
      case "ref":
        return { out: k("wire.ref", p) };
      case "pteRead":
        return { out: k("wire.pte", p), back: k(s.data.present ? "wire.present" : "wire.absent") };
      case "dirtySet":
        return { out: k("wire.dirty", p) };
      case "fault":
        return { out: k("wire.fault", p) };
      case "access":
      case "retry":
        return { out: k("wire.access", p) };
      case "unmap":
        return { out: k("wire.unmap", p) };
      case "map":
        return { out: k("wire.map", p) };
      case "readSubmit":
        return { out: k("wire.doorbellRead", p) };
      case "writeSubmit":
        return { out: k("wire.doorbellWrite", p) };
      case "readIrq":
      case "writeIrq":
        return { out: k("wire.irq") };
      case "readIn":
        return { out: k("wire.readIn", p) };
      case "writeBack":
        return { out: k("wire.writeBack", p) };
      case "tlbFill":
        return { out: k("wire.tlbFill", p) };
      case "scan":
      case "victim":
      case "freeFrame":
        return { out: k("wire.look", p) };
      default:
        return null;
    }
  };

  // ---- Numbers for the instruments ---------------------------------------------------------------
  const done = st.stats.refs;
  const avgNs = done ? st.stats.ns / done : 0;
  const shownMs = INTERVAL / player.speed;
  const realNs = Math.max(step.ns, 0.25);
  const factor = (shownMs * 1e6) / realNs;
  const factorText = factor >= 1e9 ? `${(factor / 1e9).toFixed(1)} billion` : factor >= 1e6 ? `${Math.round(factor / 1e6).toLocaleString("en")} million` : Math.round(factor).toLocaleString("en");
  const nextFault = steps.findIndex((s, i) => i > idx && s.kind === "fault");
  const end = steps.at(-1)!.state.stats;
  const isBelady = refsText === BELADY_STRING;

  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: k(`callout.${id}`) }));

  const jumpToPhase = (i: number) => {
    const target = refSteps.findIndex((s) => s.phase === PAGING_PHASES[i]);
    if (target >= 0) player.seek(story.from + target);
  };

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const cardA = (
    <PhaseCard
      title={k("cardA", { n: step.t + 1, total: refs.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PAGING_PHASES.map((p) => k(`tag.${p}`))}
      alert={inFault && step.phase === "reference" ? k("faultAlert") : undefined}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={skipped}
      rows={[
        { label: k("row.ref"), value: `${step.page} · ${op(step.write)}` },
        {
          label: k("row.tlb"),
          value: tlbStep ? k(tlbStep.kind === "tlbHit" ? "hit" : "miss") : k("notYet"),
          tone: tlbStep ? (tlbStep.kind === "tlbHit" ? "var(--ph2)" : "var(--ph3)") : undefined,
        },
        {
          label: k("row.pte"),
          value: tlbStep?.kind === "tlbHit" ? "—" : pteStep ? k(pteStep.data.present ? "pteYes" : "pteNo") : k("notYet"),
          tone: pteStep && !pteStep.data.present ? "var(--ph3)" : undefined,
        },
        { label: k("row.frame"), value: frameNow !== undefined ? `#${frameNow}` : k("notYet") },
        {
          label: k("row.victim"),
          value: victimStep ? k("victimValue", { p: victimStep.victim ?? "", state: k(victimStep.data.d ? "dirty" : "clean") }) : story.fault && sofar.some((s) => s.kind === "freeFrame") ? k("none") : "—",
          tone: victimStep ? "var(--ph3)" : undefined,
        },
        { label: k("row.time"), value: formatNs(nsSoFar), tone: inFault ? "var(--ph3)" : undefined },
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

  const draftRefs = parsePagingRefs(draft);
  const draftOk = validatePaging({ refs: draftRefs, frames, algo, tlbSize }).length === 0 && draft.trim().split(/[\s,]+/).filter(Boolean).length === draftRefs.length;

  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <Gauge
          value={Math.max(avgNs, 10)}
          min={10}
          max={100_000}
          log
          ticks={[
            { v: 100, label: "100 ns" },
            { v: 1000, label: "1 µs" },
            { v: 10_000, label: "10 µs" },
          ]}
          warnFrom={1000}
          display={done ? formatNs(avgNs).split(" ")[0] : "–"}
          unit={done ? formatNs(avgNs).split(" ")[1] : ""}
          caption={k("gauge")}
        />
        <div>
          <label htmlFor="pg-algo" className="mb-1 block text-[13px] text-ink">
            {k("algo")}
          </label>
          <select
            id="pg-algo"
            value={algo}
            onChange={(e) => setAlgo(e.target.value as PagingAlgo)}
            className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink"
          >
            {PAGING_ALGOS.map((a) => (
              <option key={a} value={a}>
                {k(`algoName.${a}`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`algoAbout.${algo}`)}</p>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between text-[13px] text-ink">
            <label htmlFor="pg-frames">{k("frames")}</label>
            <span className="font-semibold tabular-nums">{frames}</span>
          </div>
          <input id="pg-frames" type="range" min={1} max={7} value={frames} onChange={(e) => setFrames(Number(e.target.value))} className="w-full accent-[var(--ink)]" />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("framesHint")}</p>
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
          <p className="text-[11.5px] leading-snug text-ink-soft">{k("slow", { real: formatNs(realNs), shown: `${(shownMs / 1000).toFixed(1)} s`, factor: factorText })}</p>
        </div>
        <div>
          <LiveChart
            title={k("chartTitle")}
            xLabel={k("chartX")}
            yLabel={k("chartY")}
            curve={curve}
            curveLabel={k("chartCurve")}
            xDomain={[1, 7]}
            yDomain={[0, Math.max(...curve.map((c) => c[1]), 1) + 1]}
            xTicks={[1, 2, 3, 4, 5, 6, 7].map((v) => ({ v, label: String(v) }))}
            yTicks={[0, 5, 10, 15, 20, 25, 30].filter((v) => v <= Math.max(...curve.map((c) => c[1])) + 1).map((v) => ({ v, label: String(v) }))}
            dots={[{ x: frames, y: end.faults, label: k("chartDot"), color: "var(--ph3)" }]}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("chartNote")}</p>
          <p className="mt-1 text-[11.5px] text-ink">{k("summary", { hits: st.stats.hits, faults: st.stats.faults, n: done, wb: st.stats.writeBacks })}</p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button
            onClick={() => {
              const next = isBelady ? PAGING_REFS : BELADY_STRING;
              setRefsText(next);
              setDraft(next);
              if (!isBelady) setAlgo("fifo");
            }}
            className="rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40"
            aria-pressed={isBelady}
          >
            {isBelady ? k("textbook") : k("belady")}
          </button>
          <button
            disabled={nextFault < 0}
            onClick={() => player.seek(nextFault)}
            className="rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40"
          >
            {k("nextFault")}
          </button>
          <form
            className="mt-1 w-full"
            onSubmit={(e) => {
              e.preventDefault();
              if (draftOk) setRefsText(formatPagingRefs(draftRefs));
            }}
          >
            <label htmlFor="pg-refs" className="mb-1 block text-[12px] text-ink">
              {k("refsLabel")}
            </label>
            <div className="flex gap-1.5">
              <input
                id="pg-refs"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-hair bg-panel px-2 py-1 text-[12px] text-ink"
                aria-invalid={!draftOk}
              />
              <button type="submit" disabled={!draftOk} className="rounded-md bg-ink px-2.5 py-1 text-[12px] font-semibold text-panel disabled:opacity-40">
                {k("refsApply")}
              </button>
            </div>
            {!draftOk && <p className="mt-1 text-[11px] text-[var(--ph3)]">{k("refsBad")}</p>}
          </form>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <CycleStrip
        rowLabel={k("stripRow")}
        phases={PAGING_PHASES.map((p) => ({ name: k(`phase.${p}`).toUpperCase(), ns: story.phaseNs[p] }))}
        phase={phIdx}
        progress={progress}
        legend={phaseNames}
        caption={k("stripCaption")}
        totalText={k("stripTotal", { t: formatNs(story.ns) })}
        skipped={skipped}
        skippedText={k("stripSkipped")}
      />
    </SheetCard>
  );

  const detail = (
    <PagingDetail
      steps={steps}
      idx={idx}
      refs={refs}
      algo={algo}
      fmt={fmt}
      L={{
        title: k("detail.title"),
        refs: k("detail.refs"),
        frames: k("detail.frames"),
        fault: k("detail.fault"),
        hitMark: k("detail.hitMark"),
        // Placeholders are filled in by PagingDetail.
        faults: t("pg.detail.faults" as MessageKey, { n: "{n}" }),
        queue: k("detail.queue"),
        queueSecond: k("detail.queueSecond"),
        clock: t("pg.detail.clock" as MessageKey, { h: "{h}" }),
        lru: k("detail.lru"),
        opt: k("detail.opt"),
        count: k("detail.count"),
        never: k("detail.never"),
        at: t("pg.detail.at" as MessageKey, { t: "{t}" }),
        in: t("pg.detail.in" as MessageKey, { d: "{d}" }),
        victim: k("detail.victim"),
        free: k("detail.free"),
        classes: k("detail.classes"),
      }}
    />
  );

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <PagingMachine3D
        step={step}
        frames={frames}
        tlbSize={tlbSize}
        pages={PAGES}
        showHand={algo === "clock" || algo === "enhanced"}
        callouts={callouts}
        frameLabel={(s, i) => {
          const f = s.state.frames[i];
          return f ? { top: `p${f.page}`, sub: k("tile.bits", { r: f.r, d: f.d }) } : { top: `#${i}`, sub: k("tile.free") };
        }}
        pageLabel={(s, p) => {
          const f = s.state.frames.find((x) => x?.page === p);
          return { top: `p${p}`, sub: f ? k(f.d ? "pageTile.old" : "pageTile.ram") : k("pageTile.disk") };
        }}
        flowTag={flowTag}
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
        .filter((c) => (c.id !== "spreader" || layers.spreader) && (c.id !== "hand" || algo === "clock" || algo === "enhanced"))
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
        lessonTo="/topic/m09-page-replacement"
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
            heading: k("cardA", { n: step.t + 1, total: refs.length }),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
