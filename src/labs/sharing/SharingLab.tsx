import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PROC_COLOURS, SharingMachine3D, type SharePartId } from "@/visualizations/three/SharingMachine3D";
import { LINUX_PAGES, SHARE_SCENARIOS, WINDOWS_PAGES, runSharing, seen, type PageName, type ShKind, type ShStep, type ShareOp, type ShareOs } from "@/simulations/memory/cow";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { Gauge } from "@/visualizations/sheet/Gauge";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { SharingDetail } from "./SharingDetail";

const INTERVAL = 1400;
const PARTS: SharePartId[] = ["core", "regs", "mmu", "imc", "io", "ring", "bus", "ram", "frames", "procs", "file", "ssd", "pcie", "spreader"];
const PHASES = ["access", "fault", "kernel", "disk"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: ShKind): Phase => (k === "access" ? "access" : k === "protFault" || k === "majorFault" || k === "minorFault" ? "fault" : k === "fileRead" || k === "writeBack" ? "disk" : "kernel");

/** Copy-on-write and memory-mapped files lab (Module 9): two processes share pages, on Linux and on Windows. */
export default function SharingLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`sh.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scenario, setScenario] = useState(() => {
    const s = params.get("scenario");
    return SHARE_SCENARIOS.some((x) => x.id === s) ? s! : "fork";
  });
  const sc = SHARE_SCENARIOS.find((x) => x.id === scenario)!;
  const os: ShareOs = sc.os;
  const pages = os === "linux" ? LINUX_PAGES : WINDOWS_PAGES;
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

  const steps = useMemo(() => runSharing(sc.os, sc.ops), [sc]);
  const player = useStepPlayer(steps.length, INTERVAL, scenario);
  usePlaybackKeys(player);
  useEffect(() => {
    const s = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    else if (s > 0) player.seek(s - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step.state;
  const phase = phaseOf(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const op: ShareOp | undefined = sc.ops[step.op];
  const opSteps = steps.filter((s) => s.op === step.op);
  const opNs = opSteps.reduce((a, s) => a + s.ns, 0);
  const sofar = opSteps.filter((s) => steps.indexOf(s) <= idx);
  const phaseNs = PHASES.map((p) => opSteps.filter((s) => phaseOf(s.kind) === p).reduce((a, s) => a + s.ns, 0));
  const pName = (p: number | null) => (p === null ? "" : k(`proc.${os}.${p}`));
  const pageName = (p: PageName | null) => (p ? k(`page.${os}.${p}`) : "");

  const opText = (o: ShareOp | undefined): string => {
    if (!o) return k("op.end");
    switch (o.op) {
      case "fork":
      case "spawn":
        return k(`op.${o.op}`);
      case "map":
        return k(`op.map.${os}.${o.mode}`, { p: pName(o.proc) });
      case "sync":
        return k(`op.sync.${os}`, { p: pName(o.proc) });
      case "exit":
        return k("op.exit", { p: pName(o.proc) });
      default:
        return k(`op.${o.op}`, { p: pName(o.proc), page: pageName(o.page) });
    }
  };

  const bodyOf = (s: ShStep): string => {
    const f = s.frame !== null ? s.state.frames[s.frame] : null;
    const p = { p: pName(s.proc), page: pageName(s.page), f: s.frame ?? "", from: s.from ?? "", v: f?.value ?? "", n: f?.maps ?? 0, file: s.state.file.value };
    switch (s.kind) {
      case "access":
        return k(s.write ? "step.accessWrite" : "step.accessRead", p);
      case "protFault":
        return k(`step.protFault.${os}`, p);
      case "writeBack":
        return k(s.ns > 0 ? `step.writeBack.${os}` : "step.writeBackClean", p);
      case "fork":
      case "spawn":
      case "unmap":
      case "map":
      case "majorFault":
      case "minorFault":
        return k(`step.${s.kind}.${os}`, p);
      default:
        return k(`step.${s.kind}`, p);
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: ShStep): { out: string; back?: string } | null => {
    const p = { p: pName(s.proc), page: pageName(s.page), f: s.frame ?? "", from: s.from ?? "" };
    switch (s.kind) {
      case "access":
        return { out: k(s.write ? "wire.write" : "wire.read", p) };
      case "protFault":
      case "majorFault":
      case "minorFault":
        return { out: k("wire.fault", p) };
      case "copy":
        return { out: k("wire.copy", p) };
      case "fileRead":
        return { out: k("wire.fileRead", p) };
      case "writeBack":
        return s.ns > 0 ? { out: k("wire.writeBack", p) } : null;
      case "tlbFlush":
        return { out: k("wire.flush") };
      default:
        return null;
    }
  };

  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: k(`callout.${id}`) }));
  const nextOf = (kinds: ShKind[]) => steps.findIndex((s, i) => i > idx && kinds.includes(s.kind));
  const jumpToPhase = (i: number) => {
    const target = opSteps.find((s) => phaseOf(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };
  const curPte = step.proc !== null && step.page ? st.procs[step.proc].ptes[step.page] : undefined;
  const curFrame = step.frame !== null ? st.frames[step.frame] : null;

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k(`story.${os}`)}</p>
    </div>
  );

  const cardA = (
    <PhaseCard
      title={k("cardA", { n: Math.min(step.op + 1, sc.ops.length), total: sc.ops.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={opText(op)}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={phaseNs.map((x, i) => x === 0 && !opSteps.some((s) => phaseOf(s.kind) === PHASES[i]))}
      rows={[
        { label: k("row.proc"), value: step.proc === null ? "—" : <span style={{ color: PROC_COLOURS[step.proc] }}>{pName(step.proc)}</span> },
        { label: k("row.page"), value: step.page ? pageName(step.page) : "—" },
        {
          label: k("row.pte"),
          value: !curPte ? "—" : !curPte.present ? k("detail.notPresent") : curPte.writable ? k("detail.rw") : curPte.cow ? `${k("detail.ro")} · ${k("detail.cow")}` : k("detail.ro"),
          tone: curPte?.cow && !curPte.writable ? "var(--ph2)" : undefined,
        },
        { label: k("row.frame"), value: curFrame ? `#${step.frame} · ${curFrame.value}` : "—" },
        { label: k("row.maps"), value: curFrame ? String(curFrame.maps) : "—" },
        { label: k("row.time"), value: formatNs(sofar.reduce((a, s) => a + s.ns, 0)), tone: phaseNs[3] > 0 ? "var(--ph3)" : undefined },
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
  const nextCopy = nextOf(["copy"]);
  const nextDisk = nextOf(["fileRead", "writeBack"]);
  const seenPages = pages.filter((p) => p !== "code" && p !== "stack");
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <Gauge
          value={Math.max(opNs, 10)}
          min={10}
          max={10_000_000}
          log
          ticks={[
            { v: 1_000, label: "1 µs" },
            { v: 100_000, label: "100 µs" },
            { v: 1_000_000, label: "1 ms" },
          ]}
          warnFrom={50_000}
          display={formatNs(opNs).split(" ")[0]}
          unit={formatNs(opNs).split(" ")[1]}
          caption={k("gauge")}
        />
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("os")}</div>
          <Segmented
            label={k("os")}
            value={os}
            onChange={(v: ShareOs) => setScenario(SHARE_SCENARIOS.find((x) => x.os === v)!.id)}
            options={[
              { value: "linux" as ShareOs, label: "Linux" },
              { value: "windows" as ShareOs, label: "Windows" },
            ]}
          />
        </div>
        <div>
          <label htmlFor="sh-scenario" className="mb-1 block text-[13px] text-ink">
            {k("scenario")}
          </label>
          <select id="sh-scenario" value={scenario} onChange={(e) => setScenario(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {SHARE_SCENARIOS.filter((x) => x.os === os).map((x) => (
              <option key={x.id} value={x.id}>
                {k(`scenarioName.${x.id}`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`scenarioAbout.${scenario}`)}</p>
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("sees")}</div>
          <table className="w-full text-[12px] text-ink">
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal" />
                {[0, 1].map((p) => (
                  <th key={p} className="text-right font-semibold" style={{ color: PROC_COLOURS[p] }}>
                    {k(`procShort.${os}.${p}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {seenPages.map((pg) => (
                <tr key={pg} className="border-t border-hair">
                  <td className="py-0.5">{pageName(pg)}</td>
                  {[0, 1].map((p) => (
                    <td key={p} className="py-0.5 text-right font-semibold tabular-nums">
                      {seen(st, p, pg) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-hair text-ink-soft">
                <td className="py-0.5">{k("fileRow")}</td>
                <td colSpan={2} className="py-0.5 text-right font-semibold tabular-nums text-ink">
                  {st.file.value}
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("seesNote")}</p>
        </div>
        <p className="text-[11.5px] text-ink">{k("summary", { copies: st.stats.copies, reuse: st.stats.reuse, major: st.stats.major, minor: st.stats.minor, wb: st.stats.writeBacks })}</p>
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
          <p className="text-[11.5px] leading-snug text-ink-soft">{k("slow", { real: formatNs(step.ns), shown: `${(INTERVAL / player.speed / 1000).toFixed(1)} s` })}</p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button className={whatBtn} disabled={nextCopy < 0} onClick={() => player.seek(nextCopy)}>
            {k("nextCopy")}
          </button>
          <button className={whatBtn} disabled={nextDisk < 0} onClick={() => player.seek(nextDisk)}>
            {k("nextDisk")}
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
        totalText={k("stripTotal", { t: formatNs(opNs) })}
        skipped={phaseNs.map((x) => x <= 0)}
        skippedText={k("stripSkipped")}
      />
    </SheetCard>
  );

  const detail = (
    <SharingDetail
      steps={steps}
      idx={idx}
      pages={pages}
      L={{
        title: k("detail.title"),
        frames: k("detail.frames"),
        file: t("sh.detail.file" as MessageKey, { v: "{v}" }),
        maps: t("sh.detail.maps" as MessageKey, { n: "{n}" }),
        rw: k("detail.rw"),
        ro: k("detail.ro"),
        cow: k("detail.cow"),
        shared: k("detail.shared"),
        notPresent: k("detail.notPresent"),
        notMapped: k("detail.notMapped"),
        exited: k("detail.exited"),
        page: Object.fromEntries(pages.map((p) => [p, pageName(p)])) as Record<PageName, string>,
      }}
    />
  );

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <SharingMachine3D
        step={step}
        callouts={callouts}
        frameLabel={(s, i) => {
          const f = s.state.frames[i];
          return f ? { top: `${f.label} = ${f.value}`, sub: k("tile.maps", { n: f.maps }) + (f.dirty ? ` · ${k("tile.dirty")}` : "") } : { top: `#${i}`, sub: k("tile.free") };
        }}
        procLabel={(s, p) => ({ top: k(`procShort.${os}.${p}`), sub: s.state.procs[p].alive ? k("tile.running") : k("tile.notRunning") })}
        fileLabel={(s) => ({ top: "data.bin", sub: k("tile.file", { v: s.state.file.value }) })}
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
        lessonTo={scenario === "mmap" || scenario === "section" ? "/topic/m09-memory-mapped-files" : "/topic/m09-copy-on-write"}
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k(`figText.${os}`)}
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
            heading: opText(op),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
