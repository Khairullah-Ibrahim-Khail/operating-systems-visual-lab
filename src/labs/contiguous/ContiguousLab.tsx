import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import {
  ContiguousMachine3D,
  programColour,
  type CardState,
  type ContigPartId,
} from "@/visualizations/three/ContiguousMachine3D";
import {
  CT_SCENARIOS,
  runContiguous,
  type CtKind,
  type CtStep,
} from "@/simulations/memory/contiguous";
import type { AllocOp, Block, FitAlgo } from "@/simulations/memory/allocation";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { Gauge } from "@/visualizations/sheet/Gauge";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { ContiguousDetail } from "./ContiguousDetail";

const INTERVAL = 1400;
const FITS: FitAlgo[] = ["first", "best", "worst", "next"];
const PARTS: ContigPartId[] = [
  "core",
  "regs",
  "mmu",
  "imc",
  "io",
  "ring",
  "bus",
  "ram",
  "memory",
  "queue",
  "ssd",
  "pcie",
  "spreader",
];
const PHASES = ["request", "search", "load", "free"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: CtKind): Phase =>
  k === "request" || k === "queueEmpty"
    ? "request"
    : k === "examine" || k === "fail"
      ? "search"
      : k === "place" || k === "load" || k === "dispatch" || k === "check"
        ? "load"
        : "free";

/** Contiguous memory allocation lab (Module 8): first, best, worst and next fit, fragmentation, compaction. */
export default function ContiguousLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`ct.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scenario, setScenario] = useState(() => {
    const s = params.get("scenario");
    return CT_SCENARIOS.some((x) => x.id === s) ? s! : "textbook";
  });
  const [algo, setAlgo] = useState<FitAlgo>(() => {
    const f = params.get("fit") as FitAlgo | null;
    return f && FITS.includes(f) ? f : "first";
  });
  const sc = CT_SCENARIOS.find((x) => x.id === scenario)!;
  const [view, setView] = useState<"3d" | "2d">(() =>
    params.get("view") === "2d" ? "2d" : "3d",
  );
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    follow:
      params.get("follow") === "1" ||
      (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze =
    freezeParam === null
      ? undefined
      : Math.min(1, Math.max(0, Number(freezeParam)));

  const steps = useMemo(() => runContiguous(sc, algo), [sc, algo]);
  const compare = useMemo(
    () =>
      FITS.map((a) => {
        const st = runContiguous(sc, a);
        const end = st.at(-1)!;
        return {
          a,
          placed: end.stats.placed,
          failed: end.stats.failed,
          holes: end.stats.holes,
          waste: end.stats.internal,
          t: end.t,
        };
      }),
    [sc],
  );
  const programs = useMemo(() => {
    const out: Array<{ name: string; size: number }> = [];
    for (const o of sc.ops)
      if (o.op === "alloc" && !out.some((p) => p.name === o.p))
        out.push({ name: o.p, size: o.size });
    return out;
  }, [sc]);
  const player = useStepPlayer(steps.length, INTERVAL, `${scenario}:${algo}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const s = Number(params.get("step"));
    const at = params.get("at");
    const who = params.get("p");
    const first = at
      ? steps.findIndex((x) => x.kind === at && (!who || x.p === who))
      : -1;
    if (first >= 0) player.seek(first);
    else if (s > 0) player.seek(s - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const phase = phaseOf(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const op: AllocOp | undefined = sc.ops[step.op];
  const opSteps = steps.filter((s) => s.op === step.op);
  const opNs = opSteps.reduce((a, s) => a + s.ns, 0);
  const sofar = opSteps.filter((s) => steps.indexOf(s) <= idx);
  const phaseNs = PHASES.map((p) =>
    opSteps.filter((s) => phaseOf(s.kind) === p).reduce((a, s) => a + s.ns, 0),
  );
  const fixed = sc.part === "fixed";
  const st = step.stats;
  const holesText = (n: number) =>
    n === 1 ? k("holeCount.one") : k("holeCount.many", { n });

  const opText = (o: AllocOp | undefined): string => {
    if (!o) return k("op.end");
    if (o.op === "alloc") return k("op.alloc", { p: o.p, size: o.size });
    if (o.op === "free") return k("op.free", { p: o.p });
    return k(`op.${o.op}`);
  };

  const params0 = (s: CtStep) => {
    const h = s.hole;
    return {
      p: s.p ?? "",
      size: s.size ?? 0,
      start: h?.start ?? 0,
      hsize: h?.size ?? 0,
      end: h && s.size !== null ? h.start + s.size : 0,
      rest: h && s.size !== null ? h.size - s.size : 0,
      waste: h && s.size !== null ? h.size - s.size : 0,
      base: s.regs?.base ?? 0,
      limit: s.regs?.limit ?? 0,
      limitM1: (s.regs?.limit ?? 1) - 1,
      logical: s.check?.logical ?? 0,
      physical: s.check?.physical ?? 0,
      free: s.stats.freeTotal,
      largest: s.stats.largestHole,
      holes: holesText(s.stats.holes),
      from: s.move?.from ?? 0,
      to: s.move?.to ?? 0,
    };
  };

  const bodyOf = (s: CtStep): string => {
    const p = params0(s);
    switch (s.kind) {
      case "request":
        return k(s.retry ? "step.retry" : "step.request", p);
      case "examine":
        return s.fits
          ? `${k("step.fits", p)} ${k(`step.algoTail.${algo}`)}`
          : k("step.small", p);
      case "place":
        return fixed
          ? k("step.placeFixed", p)
          : k(p.rest > 0 ? "step.place" : "step.placeExact", p);
      case "fail":
        return k(
          s.externalFrag
            ? "step.failExternal"
            : fixed
              ? "step.failFixed"
              : "step.failFull",
          p,
        );
      case "compactDone":
        return k(fixed ? "step.compactFixed" : "step.compactDone", p);
      default:
        return k(`step.${s.kind}`, p);
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: CtStep): { out: string; back?: string } | null => {
    const p = params0(s);
    switch (s.kind) {
      case "request":
      case "examine":
      case "place":
      case "load":
      case "dispatch":
      case "check":
      case "move":
      case "exit":
      case "merge":
        return { out: k(`wire.${s.kind}`, p) };
      case "fail":
        return { out: k("wire.fail", p) };
      default:
        return null;
    }
  };

  // Which programs have ended by this step (for the cards in front of the SSD).
  const ended = useMemo(
    () =>
      new Set(
        steps
          .slice(0, idx + 1)
          .filter((s) => s.kind === "exit")
          .map((s) => s.p!),
      ),
    [steps, idx],
  );
  const cardState = (s: CtStep, name: string): CardState =>
    s.blocks.some((b) => b.owner === name)
      ? "ram"
      : s.waiting.includes(name)
        ? "waiting"
        : ended.has(name)
          ? "ended"
          : "disk";

  const callouts = PARTS.map((id, i) => ({
    id,
    n: i + 1,
    label: k(`callout.${id}`),
  }));
  const nextOf = (kinds: CtKind[]) =>
    steps.findIndex((s, i) => i > idx && kinds.includes(s.kind));
  const jumpToPhase = (i: number) => {
    const target = opSteps.find((s) => phaseOf(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };
  const frag =
    st.freeTotal > 0
      ? Math.round((1 - st.largestHole / st.freeTotal) * 100)
      : 0;
  // Fixed partitions: the share of the used partitions that their programs do not need.
  const usedParts = step.blocks
    .filter((b) => b.used !== undefined)
    .reduce((a, b) => a + b.size, 0);
  const internalPct =
    usedParts > 0 ? Math.round((st.internal / usedParts) * 100) : 0;
  const gaugeValue = fixed ? internalPct : frag;

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
        {k("story")}
      </p>
    </div>
  );

  const cardA = (
    <PhaseCard
      title={k("cardA", {
        n: Math.min(step.op + 1, sc.ops.length),
        total: sc.ops.length,
      }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={opText(op)}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !opSteps.some((s) => phaseOf(s.kind) === p))}
      rows={[
        {
          label: k("row.program"),
          value: step.p ? (
            <span style={{ color: programColour(programs, step.p) }}>
              {step.p}
            </span>
          ) : (
            "—"
          ),
        },
        {
          label: k("row.size"),
          value: step.size !== null ? `${step.size} KB` : "—",
        },
        {
          label: k("row.hole"),
          value: step.hole
            ? k("row.holeValue", {
                start: step.hole.start,
                size: step.hole.size,
              })
            : "—",
          tone:
            step.kind === "examine"
              ? step.fits
                ? "#16a34a"
                : "#dc2626"
              : undefined,
        },
        {
          label: k("row.regs"),
          value: step.regs
            ? k("row.regsValue", {
                base: step.regs.base,
                limit: step.regs.limit,
              })
            : "—",
        },
        {
          label: k("row.free"),
          value: k("row.freeValue", {
            free: st.freeTotal,
            holes: holesText(st.holes),
            largest: st.largestHole,
          }),
          tone: step.externalFrag ? "var(--ph3)" : undefined,
        },
        {
          label: k("row.time"),
          value: formatNs(sofar.reduce((a, s) => a + s.ns, 0)),
        },
      ]}
    />
  );

  const controls = (
    <div className="flex items-center gap-2">
      <button
        onClick={player.prev}
        className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40"
        aria-label={k("prev")}
      >
        <SkipBack size={16} />
      </button>
      <button
        onClick={player.playing ? player.pause : player.play}
        className="rounded-full bg-ink p-2.5 text-panel"
        aria-label={player.playing ? k("pause") : k("play")}
      >
        {player.playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button
        onClick={player.next}
        className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40"
        aria-label={k("next")}
      >
        <SkipForward size={16} />
      </button>
      <button
        onClick={player.reset}
        className="rounded-full border border-hair p-2 text-ink hover:bg-hair/40"
        aria-label={k("restart")}
      >
        <RotateCcw size={16} />
      </button>
      <span className="ml-1 pr-1 text-[12px] tabular-nums text-ink-soft">
        {idx + 1} / {steps.length}
      </span>
    </div>
  );

  const whatBtn =
    "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
  const nextFail = nextOf(["fail"]);
  const nextMove = nextOf(["move"]);
  const nextCheck = nextOf(["check"]);
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <Gauge
          value={gaugeValue}
          min={0}
          max={100}
          ticks={[
            { v: 0, label: "0%" },
            { v: 50, label: "50%" },
            { v: 100, label: "100%" },
          ]}
          warnFrom={50}
          display={String(gaugeValue)}
          unit="%"
          caption={fixed ? k("gaugeFixed") : k("gauge")}
        />
        <p className="-mt-2 text-[11.5px] leading-snug text-ink-soft">
          {fixed
            ? k("gaugeFixedNote", { waste: st.internal, total: usedParts })
            : k("gaugeNote", {
                free: st.freeTotal,
                holes: holesText(st.holes),
                largest: st.largestHole,
              })}
          {!fixed && st.internal > 0 && (
            <span className="text-ink">
              {" "}
              {k("wasteNote", { waste: st.internal })}
            </span>
          )}
        </p>
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("fit")}</div>
          <Segmented
            label={k("fit")}
            value={algo}
            onChange={(v: FitAlgo) => setAlgo(v)}
            options={FITS.map((f) => ({ value: f, label: k(`fitName.${f}`) }))}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k(`fitAbout.${algo}`)}
          </p>
        </div>
        <div>
          <label
            htmlFor="ct-scenario"
            className="mb-1 block text-[13px] text-ink"
          >
            {k("scenario")}
          </label>
          <select
            id="ct-scenario"
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
            className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink"
          >
            {CT_SCENARIOS.map((x) => (
              <option key={x.id} value={x.id}>
                {k(`scenarioName.${x.id}`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k(`scenarioAbout.${scenario}`)}
          </p>
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("compare")}</div>
          <table
            className="w-full text-[12px] text-ink"
            aria-label={k("compare")}
          >
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal">{k("col.rule")}</th>
                <th className="text-right font-normal">{k("col.placed")}</th>
                <th className="text-right font-normal">{k("col.waited")}</th>
                <th className="text-right font-normal">
                  {fixed ? k("col.waste") : k("col.holes")}
                </th>
                <th className="text-right font-normal">{k("col.time")}</th>
              </tr>
            </thead>
            <tbody>
              {compare.map((r) => (
                <tr
                  key={r.a}
                  className={`border-t border-hair ${r.a === algo ? "font-semibold" : ""}`}
                >
                  <td className="py-0.5">{k(`fitName.${r.a}`)}</td>
                  <td className="py-0.5 text-right tabular-nums">{r.placed}</td>
                  <td className="py-0.5 text-right tabular-nums">{r.failed}</td>
                  <td className="py-0.5 text-right tabular-nums">
                    {fixed ? `${r.waste} KB` : r.holes}
                  </td>
                  <td className="py-0.5 text-right tabular-nums">
                    {formatNs(r.t)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k("compareNote")}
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
          <p className="text-[11.5px] leading-snug text-ink-soft">
            {k("slow", {
              real: formatNs(step.ns),
              shown: `${(INTERVAL / player.speed / 1000).toFixed(1)} s`,
            })}
          </p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">
            {k("whatIf").toUpperCase()}
          </span>
          <button
            className={whatBtn}
            disabled={nextFail < 0}
            onClick={() => player.seek(nextFail)}
          >
            {k("nextFail")}
          </button>
          <button
            className={whatBtn}
            disabled={nextMove < 0}
            onClick={() => player.seek(nextMove)}
          >
            {k("nextMove")}
          </button>
          <button
            className={whatBtn}
            disabled={nextCheck < 0}
            onClick={() => player.seek(nextCheck)}
          >
            {k("nextCheck")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <CycleStrip
        rowLabel={k("stripRow")}
        phases={PHASES.map((p, i) => ({
          name: k(`phase.${p}`).toUpperCase(),
          ns: phaseNs[i],
        }))}
        phase={phIdx}
        progress={1}
        legend={phaseNames}
        caption={k("stripCaption")}
        totalText={k("stripTotal", { t: formatNs(opNs) })}
        skipped={phaseNs.map((x) => x <= 0)}
        skippedText={k("stripSkipped")}
      />
    </SheetCard>
  );

  const detail = (
    <ContiguousDetail
      steps={steps}
      idx={idx}
      algo={algo}
      programs={programs}
      L={{
        freeList: k("detail.freeList"),
        head: k("detail.head"),
        checking: k("detail.checking"),
        fits: k("detail.fits"),
        small: k("detail.small"),
        best: k("detail.best"),
        worst: k("detail.worst"),
        chosen: k("detail.chosen"),
        empty: fixed ? k("detail.emptyFixed") : k("detail.empty"),
        mmu: k("detail.mmu"),
        cpu: k("detail.cpu"),
        logical: k("detail.logical"),
        limit: k("detail.limit"),
        base: k("detail.base"),
        physical: k("detail.physical"),
        memory: k("detail.memory"),
        yes: k("detail.yes"),
        no: k("detail.no"),
        trap: k("detail.trap"),
        compaction: k("detail.compaction"),
        before: k("detail.before"),
        now: k("detail.now"),
      }}
    />
  );

  const blockLabel = (b: Block) => {
    if (b.owner === "OS") return { top: k("block.os"), sub: `${b.size} KB` };
    if (b.owner === null)
      return {
        top: b.fixed ? k("block.freePart") : k("block.hole"),
        sub: `${b.size} KB`,
      };
    if (b.used !== undefined)
      return {
        top: b.owner,
        sub: k("block.used", { used: b.used, size: b.size }),
      };
    return { top: b.owner, sub: `${b.size} KB` };
  };

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <ContiguousMachine3D
        step={step}
        programs={programs}
        showRover={algo === "next"}
        callouts={callouts}
        blockLabel={blockLabel}
        cardLabel={(s, name, size) => {
          const state = cardState(s, name);
          return {
            top: name,
            sub: state === "disk" ? `${size} KB` : k(`card.${state}`),
            state,
          };
        }}
        flowTag={flowTag}
        layers={
          view === "2d" ? { ...layers, spreader: false, orbit: false } : layers
        }
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(
            PARTS.map((id) => [id, k(`callout.${id}`)]),
          ),
          about: Object.fromEntries(PARTS.map((id) => [id, k(`about.${id}`)])),
          busy: k("hover.busy"),
          idle: k("hover.idle"),
        }}
        zoomLabels={{
          zoomIn: "Zoom in",
          zoomOut: "Zoom out",
          reset: "Reset view",
        }}
      />
    ) : (
      <div className="grid h-full place-items-center text-[13px] text-ink-soft">
        WebGL is not available in this browser.
      </div>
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
  const layerIds = (
    ["spreader", "flow", "labels", "follow", "orbit"] as const
  ).filter((l) => view === "3d" || (l !== "spreader" && l !== "orbit"));
  const lessonTopic =
    scenario === "fixed"
      ? "m08-fixed-partitioning"
      : scenario === "fragmentation"
        ? "m08-external-fragmentation"
        : `m08-${algo}-fit`;

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo={`/topic/${lessonTopic}`}
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k("figText")}
        views={{
          label: k("view.label"),
          value: view,
          options: (["3d", "2d"] as const).map((v) => ({
            id: v,
            label: k(`view.${v}`),
          })),
          onChange: (v) => setView(v as "3d" | "2d"),
        }}
        showLabel={k("show")}
        toggles={layerIds.map((l) => ({
          id: l,
          label: k(`layer.${l}`),
          on: layers[l],
        }))}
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
            heading: opText(op),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
