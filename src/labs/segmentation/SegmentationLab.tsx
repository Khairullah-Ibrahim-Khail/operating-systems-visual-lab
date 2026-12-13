import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { SgMachine3D, SG_COLOURS, type SgPartId } from "@/visualizations/three/SgMachine3D";
import { SEG_DEFS, SEG_SCENARIOS, runSegmentation, type Region, type SegScenario, type SgKind, type SgStep } from "@/simulations/memory/segmentation";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { SegDetail } from "./SegDetail";

const INTERVAL = 1500;
const PARTS: SgPartId[] = ["core", "regs", "mmu", "imc", "ring", "bus", "ram", "memory", "spreader"];
const PHASES = ["select", "check", "add", "access"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: SgKind): Phase =>
  k === "split" || k === "tableCheck" || k === "readDesc" || k === "cached" ? "select" : k === "limit" || k === "trap" ? "check" : k === "add" ? "add" : "access";

const hx = (v: number, w: number) => `0x${v.toString(16).toUpperCase().padStart(w, "0")}`;
const sizeText = (b: number) =>
  b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(b % (1024 * 1024) ? 1 : 0)} MiB` : b >= 1024 ? `${(b / 1024).toFixed(b % 1024 ? 1 : 0)} KiB` : `${b} B`;

/** Segmentation lab (Module 8): pure segmentation (textbook) and segmentation with paging on 32-bit x86, Linux and Windows. */
export default function SegmentationLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`sg.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scenario, setScenario] = useState<SegScenario>(() => {
    const s = params.get("os") as SegScenario | null;
    return s && SEG_SCENARIOS.includes(s) ? s : "textbook";
  });
  const def = SEG_DEFS[scenario];
  const ia32 = scenario !== "textbook";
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

  const steps = useMemo(() => runSegmentation(scenario), [scenario]);
  const player = useStepPlayer(steps.length, INTERVAL, scenario);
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
  const lk = def.lookups[step.lookup];
  const opOf = (s: SgStep) => def.lookups[s.lookup]?.op ?? "access";
  const mode = scenario === "textbook" ? "tb" : opOf(step) === "load" ? "load" : "acc";
  const num = (v: number) => (ia32 ? hx(v >>> 0, 8) : String(v));
  const heading = !lk
    ? k("lookupEnd")
    : scenario === "textbook"
      ? k("lookupTitle.tb", { s: lk.selector, d: lk.offset })
      : lk.op === "load"
        ? k("lookupTitle.load", { reg: lk.seg, sel: hx(lk.selector, 2) })
        : k("lookupTitle.acc", { instr: lk.instr ?? "" });

  const pOf = (s: SgStep) => ({
    s: s.selector,
    d: s.offset,
    reg: s.seg,
    sel: hx(s.selector, 2),
    index: s.sel?.index ?? s.selector,
    rpl: s.sel?.rpl ?? 0,
    off: ia32 ? hx(s.offset, 8) : String(s.offset),
    base: s.desc ? num(s.desc.base) : "",
    limit: s.desc ? (ia32 ? hx(s.desc.limit >>> 0, 8) : String(s.desc.limit + 1)) : "",
    name: s.desc?.name ?? "",
    len: def.tableLen,
    addr: s.readAddr !== null ? num(s.readAddr) : "",
    level: s.walk?.level ?? "",
    entry: s.walk ? hx(s.walk.index, 3) : "",
    holds: s.walk?.holds ?? "",
    linear: s.linear !== null ? hx(s.linear >>> 0, 8) : "",
    physical: s.physical !== null ? (ia32 ? hx(s.physical, 6) : String(s.physical)) : "",
  });

  const bodyOf = (s: SgStep): string => {
    const p = pOf(s);
    const m = scenario === "textbook" ? "tb" : opOf(s) === "load" ? "load" : "acc";
    switch (s.kind) {
      case "split":
        return k(`step.split.${m}`, p);
      case "tableCheck":
        return k(`step.tableCheck.${scenario === "textbook" ? "tb" : "ia32"}`, p);
      case "readDesc":
        return k(`step.readDesc.${m === "tb" ? "tb" : scenario}`, p);
      case "cached":
        return k("step.cached", p);
      case "limit":
        return k(`step.limit.${scenario === "textbook" ? "tb" : "ia32"}.${s.ok ? "ok" : "no"}`, p);
      case "trap":
        return k("step.trap", p);
      case "add":
        return k(`step.add.${scenario === "textbook" ? "tb" : "ia32"}`, p);
      case "walk":
        return k(`step.walk.${scenario}`, p);
      case "access":
        return k(`step.access.${scenario === "textbook" ? "tb" : scenario}${s.lookup === def.lookups.length - 1 ? "Tls" : ""}`, p);
      default:
        return k("step.done");
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: SgStep): { out: string; back?: string } | null => {
    const p = pOf(s);
    if (s.kind === "readDesc") return { out: k("wire.desc", p), back: k("wire.descBack", p) };
    if (s.kind === "walk") return { out: k("wire.walk", p), back: s.walk!.holds };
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

  const sc = scenario === "textbook" && step.desc ? SG_COLOURS.seg[step.desc.index] : "var(--ink)";
  const memReads = sofar.filter((s) => s.kind === "readDesc" || s.kind === "walk").length;
  const cardA = (
    <PhaseCard
      title={k("cardA", { n: Math.min(step.lookup + 1, def.lookups.length), total: def.lookups.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={heading}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !look.some((s) => phaseOf(s.kind) === p))}
      rows={[
        { label: k("row.system"), value: k(`name.${scenario}`) },
        {
          label: k("row.logical"),
          value: step.kind === "done" ? "—" : ia32 ? (mode === "load" ? `${step.seg} ← ${hx(step.selector, 2)}` : `${step.seg}:${hx(step.offset, 8)}`) : <span style={{ color: sc }}>({step.selector}, {step.offset})</span>,
        },
        { label: k("row.segment"), value: step.desc ? `${step.desc.name}` : "—" },
        { label: k("row.reads"), value: String(memReads) },
        {
          label: k("row.result"),
          value: step.kind === "access" ? (ia32 ? hx(step.physical!, 6) : String(step.physical)) : step.kind === "trap" ? k("row.trap") : mode === "load" && step.kind === "readDesc" ? k("row.loaded") : "—",
          tone: step.kind === "trap" ? "#dc2626" : undefined,
        },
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
  const firstOf = (kind: SgKind, lookup?: number) => steps.findIndex((s) => s.kind === kind && (lookup === undefined || s.lookup === lookup));
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("system")}</div>
          <Segmented
            label={k("system")}
            value={scenario}
            onChange={(v: SegScenario) => setScenario(v)}
            options={SEG_SCENARIOS.map((s) => ({ value: s, label: k(`short.${s}`) }))}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`about.${scenario}`)}</p>
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink">{ia32 ? k("tableGdt") : k("tableSeg")}</div>
          <table className="w-full text-[12px] text-ink" aria-label={ia32 ? k("tableGdt") : k("tableSeg")}>
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal">{ia32 ? k("col.entry") : k("col.seg")}</th>
                <th className="text-right font-normal">{k("col.base")}</th>
                <th className="text-right font-normal">{k("col.limit")}</th>
              </tr>
            </thead>
            <tbody>
              {def.descriptors.map((d) => (
                <tr key={d.index} className={`border-t border-hair ${step.desc?.index === d.index ? "font-semibold" : ""}`}>
                  <td className="py-0.5">
                    <span style={{ color: ia32 ? undefined : SG_COLOURS.seg[d.index] }}>{ia32 ? `${d.index} · ${d.name}` : `${d.index} · ${d.name}`}</span>
                  </td>
                  <td className="py-0.5 pl-3 text-right font-mono tabular-nums">{num(d.base)}</td>
                  <td className="py-0.5 pl-3 text-right font-mono tabular-nums">{ia32 ? hx(d.limit >>> 0, 8) : d.limit + 1}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`tableNote.${scenario}`)}</p>
        </div>
        <div role="group" aria-label={k("real.title")}>
          <div className="mb-1 text-[13px] text-ink">{k("real.title")}</div>
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`real.${scenario}`)}</p>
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
          {scenario === "textbook" ? (
            <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf("trap")))}>
              {k("toTrap")}
            </button>
          ) : (
            <>
              <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf("cached")))}>
                {k("toCached")}
              </button>
              <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf("split", def.lookups.length - 1)))}>
                {k(`toTls.${scenario}`)}
              </button>
            </>
          )}
          <button className={whatBtn} onClick={() => setScenario(scenario === "linux" ? "windows" : "linux")}>
            {k(scenario === "linux" ? "toWindows" : "toLinux")}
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
    <SegDetail
      steps={steps}
      idx={idx}
      scenario={scenario}
      L={{
        title: k("detail.title"),
        logical: k("detail.logical"),
        seg: k("detail.seg"),
        offset: k("detail.offset"),
        index: k("detail.index"),
        ti: k("detail.ti"),
        rpl: k("detail.rpl"),
        base: k("detail.base"),
        limit: k("detail.limit"),
        fromTable: k("detail.fromTable"),
        fromReg: k("detail.fromReg"),
        loaded: k("detail.loaded"),
        check: k("detail.check"),
        trap: k("detail.trap"),
        linear: k("detail.linear"),
        walk: k("detail.walk"),
        physical: k("detail.physical"),
      }}
    />
  );

  const regionLabel = (r: Region) => {
    const size = ia32 ? sizeText(r.size) : String(r.size);
    if (r.kind === "segment") return { top: k("region.segment", { s: r.seg ?? 0 }), sub: `${r.start}–${r.start + r.size}` };
    if (r.kind === null) return { top: k("region.free"), sub: size };
    return { top: k(`region.${r.kind}`), sub: ia32 ? size : `0–${r.size}` };
  };

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <SgMachine3D
        scenario={scenario}
        step={step}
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
  const lessonTopic = scenario === "textbook" ? "m08-segmentation" : "m08-segmentation-paging";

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
