import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PtMachine3D, PT_COLOURS, type PtPartId } from "@/visualizations/three/PtMachine3D";
import { LOOKUPS, STRUCTURES, runStructure, type PtKind, type PtStep, type Region, type Structure } from "@/simulations/memory/ptstruct";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { PtDetail } from "./PtDetail";

const INTERVAL = 1500;
const PARTS: PtPartId[] = ["core", "regs", "mmu", "imc", "ring", "bus", "ram", "memory", "spreader"];
const PHASES = ["split", "hash", "walk", "access"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: PtKind): Phase => (k === "split" ? "split" : k === "hash" ? "hash" : k === "read" ? "walk" : "access");

const hx = (v: number, w: number) => `0x${v.toString(16).toUpperCase().padStart(w, "0")}`;
const sizeText = (b: number) =>
  b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(b % (1024 * 1024) ? 1 : 0)} MiB` : b >= 1024 ? `${(b / 1024).toFixed(b % 1024 ? 1 : 0)} KiB` : `${b} B`;

/** Page-table structures lab (Module 8): single-level, two-level, hashed and inverted page tables. */
export default function PtStructLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ps.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [structure, setStructure] = useState<Structure>(() => {
    const s = params.get("table") as Structure | null;
    return s && STRUCTURES.includes(s) ? s : "twoLevel";
  });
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

  const run = useMemo(() => runStructure(structure), [structure]);
  const steps = run.steps;
  const compare = useMemo(() => STRUCTURES.map((s) => runStructure(s)), []);
  const player = useStepPlayer(steps.length, INTERVAL, structure);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const look = Number(params.get("lookup") ?? -1);
    const first = at ? steps.findIndex((x) => x.kind === at && (look < 0 || x.lookup === look)) : -1;
    if (first >= 0) player.seek(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const phase = phaseOf(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const look = steps.filter((s) => s.lookup === step.lookup);
  const lookNs = look.reduce((a, s) => a + s.ns, 0);
  const sofar = look.filter((s) => steps.indexOf(s) <= idx);
  const phaseNs = PHASES.map((p) => look.filter((s) => phaseOf(s.kind) === p).reduce((a, s) => a + s.ns, 0));
  const lk = LOOKUPS[step.lookup];
  const heading = lk ? k("lookupTitle", { pid: lk.pid, va: hx(lk.va, 8) }) : k("lookupEnd");

  const pOf = (s: PtStep) => ({
    pid: s.pid,
    va: hx(s.va, 8),
    page: hx(s.page, 5),
    offset: hx(s.offset, 3),
    outer: hx(s.page >> 10, 3),
    inner: hx(s.page & 0x3ff, 3),
    hash: s.hash !== null ? hx(s.hash, 3) : "",
    entry: s.read?.entry ?? "",
    addr: s.read ? hx(s.read.addr, 6) : "",
    holds: s.read?.holds ?? "",
    reads: s.reads,
    frame: s.frame !== null ? hx(s.frame, 3) : "",
    physical: s.physical !== null ? hx(s.physical, 6) : "",
  });

  const bodyOf = (s: PtStep): string => {
    const p = pOf(s);
    switch (s.kind) {
      case "split":
        return k(`step.split.${structure}`, p);
      case "hash":
        return k(`step.hash.${structure}`, p);
      case "read":
        return k(`step.read.${s.read!.result}`, p);
      case "access":
        return k("step.access", p);
      case "fault":
        return k("step.fault", p);
      default:
        return k("step.done");
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: PtStep): { out: string; back?: string } | null => {
    const p = pOf(s);
    if (s.kind === "read") return { out: k("wire.read", p), back: s.read!.holds };
    if (s.kind === "access") return { out: k("wire.access", p) };
    return null;
  };

  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: k(`callout.${id}`) }));
  const jumpToPhase = (i: number) => {
    const target = look.find((s) => phaseOf(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const pc = step.pid === 2 ? PT_COLOURS.p2 : PT_COLOURS.p1;
  const cardA = (
    <PhaseCard
      title={k("cardA", { n: Math.min(step.lookup + 1, LOOKUPS.length), total: LOOKUPS.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={heading}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !look.some((s) => phaseOf(s.kind) === p))}
      rows={[
        { label: k("row.table"), value: k(`name.${structure}`) },
        { label: k("row.process"), value: step.kind === "done" ? "—" : <span style={{ color: pc }}>P{step.pid}</span> },
        { label: k("row.page"), value: step.kind === "done" ? "—" : `${hx(step.page, 5)} · ${hx(step.offset, 3)}` },
        { label: k("row.reads"), value: String(step.reads), tone: step.reads > 2 ? "#d97706" : undefined },
        {
          label: k("row.result"),
          value: step.kind === "access" ? `${hx(step.frame!, 3)} → ${hx(step.physical!, 6)}` : step.kind === "fault" ? k("row.fault") : "—",
          tone: step.kind === "fault" ? "#dc2626" : undefined,
        },
        { label: k("row.size"), value: sizeText(run.tableBytes) },
        { label: k("row.time"), value: formatNs(sofar.reduce((a, s) => a + s.ns, 0)) },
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
  const firstOf = (kind: PtKind, lookup?: number) => steps.findIndex((s) => s.kind === kind && (lookup === undefined || s.lookup === lookup));
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("table")}</div>
          <Segmented
            label={k("table")}
            value={structure}
            onChange={(v: Structure) => setStructure(v)}
            options={STRUCTURES.map((s) => ({ value: s, label: k(`short.${s}`) }))}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`about.${structure}`)}</p>
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("compare")}</div>
          <table className="w-full text-[12px] text-ink" aria-label={k("compare")}>
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal">{k("col.table")}</th>
                <th className="text-right font-normal">{k("col.size")}</th>
                <th className="text-right font-normal">{k("col.reads")}</th>
              </tr>
            </thead>
            <tbody>
              {compare.map((r) => (
                <tr key={r.structure} className={`border-t border-hair ${r.structure === structure ? "font-semibold" : ""}`}>
                  <td className="py-0.5">{k(`short.${r.structure}`)}</td>
                  <td className="py-0.5 text-right tabular-nums">{sizeText(r.tableBytes)}</td>
                  <td className="py-0.5 text-right tabular-nums">{r.readsPer.join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("compareNote")}</p>
        </div>
        <div role="group" aria-label={k("real.title")}>
          <div className="mb-1 text-[13px] text-ink">{k("real.title")}</div>
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`real.${structure}`)}</p>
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
            {k("slow", { real: formatNs(step.ns), shown: `${(INTERVAL / player.speed / 1000).toFixed(1)} s` })}
          </p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf("split", 1)))}>
            {k("toCollision")}
          </button>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf("split", 2)))}>
            {k("toOther")}
          </button>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf("fault")))}>
            {k("toFault")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <CycleStrip
        rowLabel={k("stripRow")}
        phases={PHASES.map((p, i) => ({ name: k(`phase.${p}`).toUpperCase(), ns: phaseNs[i] }))}
        phase={phIdx}
        progress={1}
        legend={phaseNames}
        caption={k("stripCaption")}
        totalText={k("stripTotal", { t: formatNs(lookNs) })}
        skipped={phaseNs.map((x) => x <= 0)}
        skippedText={k("stripSkipped")}
      />
    </SheetCard>
  );

  const detail = (
    <PtDetail
      steps={steps}
      idx={idx}
      structure={structure}
      L={{
        title: k("detail.title"),
        address: k("detail.address"),
        page: k("detail.page"),
        offset: k("detail.offset"),
        outer: k("detail.outer"),
        inner: k("detail.inner"),
        hash: k("detail.hash"),
        reads: k("detail.reads"),
        none: k("detail.none"),
        match: k("detail.match"),
        noMatch: k("detail.noMatch"),
        next: k("detail.next"),
        absent: k("detail.absent"),
        frame: k("detail.frame"),
        fault: k("detail.fault"),
      }}
    />
  );

  const regionLabel = (r: Region) => {
    const size = sizeText(r.size);
    if (r.kind === "kernel") return { top: k("region.kernel"), sub: size };
    if (r.kind === null) return { top: k("region.free"), sub: size };
    if (r.kind === "user") return { top: k("region.pages", { pid: r.pid }), sub: size };
    return { top: r.label, sub: size };
  };

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <PtMachine3D
        step={step}
        regions={run.regions}
        callouts={callouts}
        regionLabel={regionLabel}
        flowTag={flowTag}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((id) => [id, k(`callout.${id}`)])),
          about: Object.fromEntries(PARTS.map((id) => [id, k(`partAbout.${id}`)])),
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
  const lessonTopic =
    structure === "hashed" ? "m08-hashed-page-tables" : structure === "inverted" ? "m08-inverted-page-tables" : structure === "twoLevel" ? "m08-multilevel-page-tables" : "m08-page-tables";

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
            heading,
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
