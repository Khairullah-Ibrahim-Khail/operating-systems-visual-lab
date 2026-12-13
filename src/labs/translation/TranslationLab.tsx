import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import {
  TranslationMachine3D,
  type PartId,
} from "@/visualizations/three/TranslationMachine3D";
import {
  processLayout,
  runVm,
  CACHE_CYCLES,
  type Frame,
  type VmOs,
  type VmStep,
} from "@/simulations/memory/vm";
import {
  CPU_GHZ,
  PHASES,
  TLB_CYCLES,
  accessStories,
  effectiveAccessNs,
  phaseOf,
  stepNs,
  summarize,
} from "@/simulations/memory/translationStory";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { Gauge } from "@/visualizations/sheet/Gauge";
import { LiveChart } from "@/visualizations/sheet/LiveChart";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { DetailWalk } from "./DetailWalk";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1100;
const hex = (n: number) => "0x" + n.toString(16);
const CALLOUTS: PartId[] = [
  "core",
  "regs",
  "mmu",
  "pwc",
  "l1d",
  "l2",
  "l3",
  "imc",
  "io",
  "ring",
  "bus",
  "ram",
  "frames",
  "ssd",
  "pcie",
  "spreader",
];

/** Address translation lab: follow one virtual address to RAM (Module 8, TLB and address translation). */
export default function TranslationLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`xlat.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<VmOs>(() =>
    params.get("os") === "windows" ? "windows" : "linux",
  );
  const [tlbSize, setTlbSize] = useState(() =>
    Math.min(8, Math.max(1, Number(params.get("tlb")) || 4)),
  );
  const [lessRam, setLessRam] = useState(params.get("ram") === "less");
  // The same machine as a 3D cutaway or as a flat 2D plan seen from straight above.
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    // Screenshots with a fixed frame keep the whole machine in view unless asked.
    follow: params.get("follow") === "1" || (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze =
    freezeParam === null
      ? undefined
      : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) -------------------------------------------------------------------------
  const layout = useMemo(() => processLayout(os), [os]);
  const frames = lessRam ? layout.frames - 2 : layout.frames;
  const steps = useMemo(
    () =>
      runVm({
        os,
        vmas: layout.vmas,
        frames,
        tlbSize,
        accesses: layout.accesses,
      }),
    [os, layout, frames, tlbSize],
  );
  const stories = useMemo(() => accessStories(steps), [steps]);
  const sum = useMemo(() => summarize(stories), [stories]);
  const player = useStepPlayer(
    steps.length,
    INTERVAL,
    `${os}|${tlbSize}|${lessRam}`,
  );
  usePlaybackKeys(player);
  useEffect(() => {
    const s = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    else if (s > 0) player.seek(s - 1);
    // Only on first load and when the run changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const ph = phaseOf(step.kind);
  const phIdx = PHASES.indexOf(ph);
  const story = stories.find((s) => idx >= s.from && idx <= s.to)!;
  const accessSteps = steps.slice(story.from, story.to + 1);
  const sofar = steps.slice(story.from, idx + 1);
  const dataFrame = [...sofar]
    .reverse()
    .find((s) =>
      ["tlbHit", "tlbFill", "physical", "pteSet"].includes(s.kind),
    )?.frame;
  const pwcStep = sofar.find((s) => s.kind === "pwcHit");
  const pwcLevels = pwcStep
    ? [4, 3, 2].filter((l) => l > (pwcStep.level ?? 0))
    : [];
  const inFault = sofar.some((s) => s.kind === "fault");
  // Table levels this access has actually read so far (the page-walk cache counts as read).
  const visited = [
    ...sofar
      .filter(
        (s) => ["walk", "fault", "allocTable"].includes(s.kind) && s.level,
      )
      .map((s) => s.level as number),
    ...pwcLevels,
  ];
  const noWalk = story.tlbHit && phIdx >= 1;
  const accessNsSoFar = sofar.reduce((t2, s) => t2 + stepNs(s), 0);

  // Progress of the playhead inside the current phase (by real time).
  const phaseNsSoFar = sofar
    .filter((s) => phaseOf(s.kind) === ph)
    .reduce((t2, s) => t2 + stepNs(s), 0);
  const progress = story.phaseNs[ph] > 0 ? phaseNsSoFar / story.phaseNs[ph] : 1;

  // ---- Text ----------------------------------------------------------------------------------
  const vpn = Math.floor(step.va / 4096);
  const tableName = (level: number) => k(`frame.table.${level}`);
  const where = step.cache ? k(`where.${step.cache.level}`) : "";
  const bodyText = (() => {
    const p = {
      insn: step.regs.insn,
      va: hex(step.va),
      i4: step.idx[0],
      i3: step.idx[1],
      i2: step.idx[2],
      i1: step.idx[3],
      off: hex(step.offset),
      vpn: hex(vpn),
      frame: step.frame ?? "",
      level: step.level ?? "",
      index: String(step.data.index ?? ""),
      table: step.level
        ? tableName(step.kind === "allocTable" ? step.level : step.level)
        : "",
      where,
      region: String(step.data.region ?? ""),
      file: String(step.data.file ?? ""),
      type: k(`faultType.${String(step.data.type ?? "zeroFill")}`),
      cached: String(step.data.cached ?? ""),
      pa: step.pa !== undefined ? hex(step.pa) : "",
      op: k(`op.${step.op}`),
      ns: formatNs(story.ns),
      tlb: step.data.tlb ? k(`tlbName.${step.data.tlb}`) : "",
      reason: step.data.reason ? k(`reason.${step.data.reason}`) : "",
      bits: [
        k(step.data.w ? "bits.w" : "bits.ro"),
        k("bits.u"),
        k(step.data.nx ? "bits.nx" : "bits.x"),
      ].join(", "),
    };
    if (step.kind === "walk") {
      if (Number(step.data.present) !== 1) return k("step.walkMissing", p);
      return step.level === 1 ? k("step.walkLast", p) : k("step.walk", p);
    }
    if (step.kind === "reclaim")
      return k(
        step.data.action === "swapOut"
          ? "step.reclaimSwap"
          : "step.reclaimDrop",
        p,
      );
    if (step.kind === "fault") {
      const regionOfFault = String(step.data.region ?? "");
      return k(step.data.type === "segv" ? "step.faultSegv" : "step.fault", { ...p, region: regionOfFault });
    }
    if (step.kind === "nvmeSubmit" || step.kind === "irq")
      return k(`step.${step.kind}${step.data.op === "write" ? "Write" : "Read"}`, p);
    return k(`step.${step.kind}`, p);
  })();

  const frameLabel = (f: Frame, i: number) => {
    if (f.kind === "free") return { top: `#${i}`, sub: k("frame.free") };
    if (f.kind === "kernel") return { top: `#${i}`, sub: k("frame.kernel") };
    if (f.kind === "table")
      return { top: `#${i}`, sub: k(`frame.table.${f.level ?? 1}`) };
    return { top: `#${i}`, sub: f.region ?? k("frame.cache") };
  };

  // ---- Instruments ---------------------------------------------------------------------------
  const memNs = CACHE_CYCLES.RAM / CPU_GHZ;
  const tlbNs = TLB_CYCLES / CPU_GHZ;
  const curve = Array.from({ length: 41 }, (_, i) => {
    const h = i / 40;
    return [h, effectiveAccessNs(h, tlbNs, memNs, 4)] as [number, number];
  });
  const shownMs = INTERVAL / player.speed;
  const realNs = Math.max(stepNs(step), 0.25);
  const factor = (shownMs * 1e6) / realNs;
  const factorText =
    factor >= 1e9
      ? `${(factor / 1e9).toFixed(1)} billion`
      : factor >= 1e6
        ? `${(factor / 1e6).toFixed(0)} million`
        : `${Math.round(factor).toLocaleString()}`;
  const nextFault = steps.findIndex((s, i) => i > idx && s.kind === "fault");

  const callouts = CALLOUTS.map((id, i) => ({
    id,
    n: i + 1,
    label: k(`callout.${id}`),
  }));
  const webgl = useMemo(() => canUseWebGL(), []);

  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const jumpToPhase = (i: number) => {
    const target = accessSteps.findIndex((s) => phaseOf(s.kind) === PHASES[i]);
    if (target >= 0) player.seek(story.from + target);
  };
  const skipped = PHASES.map(
    (p) => !accessSteps.some((s) => phaseOf(s.kind) === p),
  );

  // ---- Pieces --------------------------------------------------------------------------------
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
        n: story.n + 1,
        total: stories.length,
      }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={inFault && ph === "walk" ? k("faultAlert") : undefined}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={skipped}
      rows={[
        {
          label: k("row.insn"),
          value: <code className="text-[12px]">{step.regs.insn}</code>,
        },
        { label: k("row.va"), value: hex(step.va) },
        { label: k("row.page"), value: `${hex(vpn)} · ${hex(step.offset)}` },
        {
          label: k("row.tlb"),
          value:
            phIdx >= 1
              ? story.tlbHit
                ? k(accessSteps.some((x) => x.kind === "stlbHit") ? "tlbHitL2" : "tlbHitL1")
                : k("tlbMiss")
              : k("notYet"),
          tone:
            phIdx >= 1
              ? story.tlbHit
                ? "var(--ph2)"
                : "var(--ph3)"
              : undefined,
        },
        {
          label: k("row.pa"),
          value: step.pa !== undefined ? hex(step.pa) : k("notYet"),
        },
        {
          label: k("row.time"),
          value: formatNs(accessNsSoFar),
          tone: inFault ? "var(--ph3)" : undefined,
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

  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <Gauge
            value={Math.max(accessNsSoFar, 0.1)}
            min={0.1}
            max={100_000}
            log
            ticks={[
              { v: 1, label: "1 ns" },
              { v: 100, label: "100 ns" },
              { v: 10_000, label: "10 µs" },
            ]}
            warnFrom={1000}
            display={formatNs(accessNsSoFar).split(" ")[0]}
            unit={formatNs(accessNsSoFar).split(" ")[1]}
            caption={k("gauge")}
          />
        </div>
        <div>
          <div>
            <div className="mb-1 flex items-center justify-between text-[13px] text-ink">
              <label htmlFor="tlb-size">{k("tlbSize")}</label>
              <span className="font-semibold tabular-nums">{tlbSize}</span>
            </div>
            <input
              id="tlb-size"
              type="range"
              min={1}
              max={8}
              value={tlbSize}
              onChange={(e) => setTlbSize(Number(e.target.value))}
              className="w-full accent-[var(--ink)]"
            />
            <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
              {k("tlbSizeHint")}
            </p>
          </div>
          <div className="mt-3 space-y-2">
            <div className="text-[13px] text-ink">{k("os")}</div>
            <Segmented
              label={k("os")}
              value={os}
              onChange={setOs}
              options={[
                { value: "linux", label: "Linux" },
                { value: "windows", label: "Windows" },
              ]}
            />
            <div className="flex items-center justify-between pt-1 text-[13px] text-ink">
              <span>{k("speed")}</span>
            </div>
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
                real: formatNs(realNs),
                shown: `${(shownMs / 1000).toFixed(1)} s`,
                factor: factorText,
              })}
            </p>
          </div>
        </div>
        <div>
          <LiveChart
            title={k("chartTitle")}
            xLabel={k("chartX")}
            yLabel={k("chartY")}
            curve={curve}
            curveLabel={k("chartCurve")}
            xDomain={[0, 1]}
            yDomain={[0, 320]}
            xTicks={[0, 0.25, 0.5, 0.75, 1].map((v) => ({
              v,
              label: `${v * 100}%`,
            }))}
            yTicks={[0, 100, 200, 300].map((v) => ({ v, label: String(v) }))}
            dots={[
              {
                x: sum.hitRatio,
                y: sum.avgNoFaultNs,
                label: k("chartDot"),
                color: "var(--ph3)",
              },
            ]}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k("chartNote", {
              ns: formatNs(sum.avgNoFaultNs),
              hit: `${Math.round(sum.hitRatio * 100)}%`,
            })}
          </p>
          <p className="mt-1 text-[11.5px] text-ink">
            {k("summary", {
              hits: sum.tlbHits,
              n: sum.accesses,
              minor: sum.minorFaults,
              major: sum.majorFaults,
            })}
          </p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">
            {k("whatIf").toUpperCase()}
          </span>
          <button
            onClick={() => setLessRam((v) => !v)}
            className="rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40"
            aria-pressed={lessRam}
          >
            {lessRam ? k("moreRam") : k("lessRam")}
          </button>
          <button
            disabled={nextFault < 0}
            onClick={() => player.seek(nextFault)}
            className="rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40"
          >
            {k("nextFault")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <CycleStrip
        rowLabel={k("stripRow")}
        phases={PHASES.map((p) => ({
          name: k(`phase.${p}`).toUpperCase(),
          ns: story.phaseNs[p],
        }))}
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
    <DetailWalk
      step={step}
      dataFrame={dataFrame}
      pwcLevels={pwcLevels}
      visited={visited}
      noWalk={noWalk}
      L={{
        title: k("detail.title"),
        fields: [
          k("detail.fields.f0"),
          k("detail.fields.f1"),
          k("detail.fields.f2"),
          k("detail.fields.f3"),
          k("detail.fields.f4"),
        ],
        tables: [
          k("detail.tables.t0"),
          k("detail.tables.t1"),
          k("detail.tables.t2"),
          k("detail.tables.t3"),
        ],
        frame: k("detail.frame"),
        tlb: k("detail.tlb"),
        empty: k("detail.empty"),
        cachedPwc: k("detail.cachedPwc"),
        missing: k("detail.missing"),
        phys: k("detail.phys"),
        hit: k("detail.hit"),
        noWalk: k("detail.noWalk"),
        l1: k("detail.l1"),
        l1i: k("detail.l1i"),
        l1d: k("detail.l1d"),
      }}
    />
  );

  // What travels on the wires in this step, from the engine's own values.
  const ENTRY = ["", "PTE", "PDE", "PDPTE", "PML4E"];
  const TABLE = ["", "PT", "PD", "PDPT", "PML4"];
  const flowTag = (s: VmStep): { out: string; back?: string } | null => {
    switch (s.kind) {
      case "access":
        return { out: k("wire.va", { v: hex(s.va) }) };
      case "pwcHit":
        return { out: k("wire.pwc", { e: String(s.data.cached ?? "") }) };
      case "fault":
        return { out: k("wire.fault", { va: hex(s.va) }) };
      case "nvmeSubmit":
        return { out: k(s.data.op === "write" ? "wire.doorbellWrite" : "wire.doorbellRead") };
      case "irq":
        return { out: k("wire.irq") };
      case "adSet":
        return { out: k("wire.dirty", { pa: hex(s.cache?.pa ?? 0) }) };
      case "walk": {
        const e = ENTRY[s.level ?? 0];
        return {
          out: k("wire.entryOut", { e, pa: hex(s.cache?.pa ?? 0) }),
          back: k(s.data.present ? "wire.present" : "wire.absent", { e }),
        };
      }
      case "allocTable":
        return { out: k("wire.newTable", { t: TABLE[s.level ?? 0] }) };
      case "zeroFill":
        return { out: k("wire.zero") };
      case "readFile":
        return { out: k("wire.file") };
      case "swapIn":
        return { out: k("wire.swapIn") };
      case "reclaim":
        return s.data.action === "swapOut" ? { out: k("wire.swapOut") } : null;
      case "pteSet":
        return { out: k("wire.pte", { f: s.frame ?? 0 }) };
      case "tlbFill":
        return { out: k("wire.tlbFill", { v: hex(Math.floor(s.va / 4096)), f: s.frame ?? 0 }) };
      case "physical": {
        const out = k("wire.dataOut", { op: k(`wire.op.${s.op}`), pa: hex(s.pa ?? 0) });
        // A store sends its data with the address; a load or fetch gets the data back.
        if (s.op === "write") return { out };
        return { out, back: k(s.cache?.level === "RAM" ? "wire.line" : "wire.data") };
      }
      default:
        return null;
    }
  };

  const machine = (ins: { top: number; bottom: number }) => webgl ? (
    <TranslationMachine3D
      step={step}
      tlbSize={tlbSize}
      callouts={callouts}
      frameLabel={frameLabel}
      flowTag={flowTag}
      swapLabel={(page, i) => ({
        top: `#${i}`,
        sub: page !== undefined ? k("swapUsed") : k("frame.free"),
      })}
      layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
      flat={view === "2d"}
      freeze={freeze}
      compact={narrow}
      topInset={ins.top}
      bottomInset={ins.bottom}
      partInfo={{
        names: Object.fromEntries(
          (["core", "regs", "mmu", "pwc", "l1i", "l1d", "l2", "l3", "imc", "io", "ring", "bus", "ram", "frames", "ssd", "pcie", "spreader"] as PartId[]).map((id) => [id, k(`callout.${id}`)]),
        ),
        about: Object.fromEntries(
          (["core", "regs", "mmu", "pwc", "l1i", "l1d", "l2", "l3", "imc", "io", "ring", "bus", "ram", "frames", "ssd", "pcie", "spreader"] as PartId[]).map((id) => [id, k(`about.${id}`)]),
        ),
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

  const layerIds = (["spreader", "flow", "labels", "follow", "orbit"] as const).filter(
    (l) => view === "3d" || (l !== "spreader" && l !== "orbit"),
  );

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m08-tlb"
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
            heading: k("cardA", { n: story.n + 1, total: stories.length }),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
