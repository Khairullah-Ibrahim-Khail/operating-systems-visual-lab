import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { CHANGES, DAYS, FILES, FILE_BLOCK, nightKind, runBackup, type BackupState, type BackupStep, type Copy, type FileId, type Scheme } from "@/simulations/fs/backup";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { FsPc3D, type FsFlow, type FsPartId, type FsTile } from "@/visualizations/three/FsPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1100;
const SCHEMES: Scheme[] = ["full", "incremental", "differential"];
export const PHASES = ["work", "backup", "fail", "restore"] as const;
type Phase = (typeof PHASES)[number];

export function phaseOf(s: BackupStep | null): Phase {
  if (!s || s.kind === "day" || s.kind === "change") return "work";
  if (s.kind === "backupStart" || s.kind === "copy" || s.kind === "backupDone") return "backup";
  if (s.kind === "fail" || s.kind === "replace") return "fail";
  return "restore";
}

/** What a step moves on the machine. A copy goes SSD → RAM → USB drive; a restore goes back. */
export function touchOf(s: BackupStep | null): { row: string | null; block: number | null; flow: FsFlow; usbBlock?: number | null } {
  if (!s) return { row: null, block: null, flow: null };
  switch (s.kind) {
    case "change":
      return { row: "marks", block: s.block, flow: "dirty" };
    case "copy":
      return { row: "program", block: s.block, flow: "copyOut", usbBlock: s.slot };
    case "restoreCopy":
      return { row: "plan", block: s.block, flow: "copyIn", usbBlock: s.slot };
    case "backupStart":
    case "backupDone":
      return { row: "program", block: null, flow: "cpu" };
    case "restoreSet":
      return { row: "plan", block: null, flow: "cpu" };
    default:
      return { row: null, block: null, flow: null };
  }
}

const KIND_COL: Record<Copy["kind"], string> = { full: "#2563eb", incremental: "#0f9488", differential: "#c2410c" };
const FILE_COL = "#2f7d4f";
const META = "#55657f";
const DEAD = "#1f2430";

/** Backup lab (Module 10): one week of nightly backups, a dead SSD on Saturday, and the restore. */
export default function BackupLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`bk.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scheme, setScheme] = useState<Scheme>(() => SCHEMES.find((s) => s === params.get("scheme")) ?? "incremental");
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const run = useMemo(() => runBackup(scheme), [scheme]);
  const all = useMemo(() => Object.fromEntries(SCHEMES.map((s) => [s, runBackup(s)])) as Record<Scheme, ReturnType<typeof runBackup>>, []);
  const steps = useMemo<Array<BackupStep | null>>(() => [null, ...run.steps], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, scheme);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = at ? steps.findIndex((s) => s?.kind === at) : Number.isInteger(n) && n > 0 && n < steps.length ? n : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const initial: BackupState = run.steps[0].state;
  const st = step?.state ?? initial;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const upto = steps.slice(1, idx + 1) as BackupStep[];
  const failed = upto.some((s) => s.kind === "fail");
  const replaced = upto.some((s) => s.kind === "replace");

  // ---- The machine: the SSD's blocks, the backup drive's slots, the kernel rows and one RAM buffer.
  const tiles: FsTile[] = Array.from({ length: 32 }, (_, b) => {
    if (!st.ssdAlive) return { top: String(b), sub: "✕", color: DEAD, free: false, cached: false, dirty: false };
    if (b < 6) return { top: String(b), sub: k(`use.ssd${b}`), color: META, free: false, cached: false, dirty: false };
    const f = FILES.find((x) => FILE_BLOCK[x] === b);
    if (f && st.ssd[f] !== null) return { top: String(b), sub: `${f} v${st.ssd[f]}`, color: FILE_COL, free: false, cached: false, dirty: !failed && st.mark[f] };
    return { top: String(b), sub: "", color: "#ffffff", free: true, cached: false, dirty: false };
  });
  const usbTiles: FsTile[] = Array.from({ length: 32 }, (_, b) => {
    const c = st.drive[b];
    if (!c) return { top: String(b), sub: "", color: "#ffffff", free: true, cached: false, dirty: false };
    return { top: k(`day.${c.set}`), sub: `${c.file} v${c.version}`, color: KIND_COL[c.kind], free: false, cached: false, dirty: false };
  });
  const moving = step && (step.kind === "copy" || step.kind === "restoreCopy" || step.kind === "change") ? step : null;
  const slots = moving && moving.file ? [{ b: FILE_BLOCK[moving.file], top: moving.file, sub: `v${String(moving.data.version)}`, color: FILE_COL, dirty: moving.kind === "change" }] : [];
  const marked = FILES.filter((f) => st.mark[f]);
  const tonight = DAYS.indexOf(st.day) < 6 ? nightKind(scheme, st.day) : null;
  const restoreSets = run.sets;
  const rows = [
    { id: "program", top: k(`row3d.program.${os}`), sub: tonight && !failed ? k("row3d.tonight", { kind: k(`kind.${tonight}`) }) : "—" },
    { id: "marks", top: k(`row3d.marks.${os}`), sub: failed ? "—" : marked.length ? marked.join(" ") : k("row3d.none") },
    { id: "drive", top: k("row3d.drive"), sub: k("row3d.copiesN", { n: st.drive.length }) },
    { id: "plan", top: k("row3d.plan"), sub: replaced ? restoreSets.map((d) => k(`day.${d}`)).join(" → ") : "—" },
  ];
  const touch = touchOf(step);

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const text = (() => {
    if (!step) return { title: k(`scheme.${scheme}`), body: [k(`about.${scheme}`)] };
    let key: string = step.kind;
    if (step.kind === "day") key = st.day === "Sat" ? "day.sat" : "day.work";
    if (step.kind === "copy") key = d.clears ? "copy.clear" : "copy.keep";
    if (step.kind === "backupStart") key = `backupStart.${String(d.kind)}`;
    if (step.kind === "result") key = "result";
    const kind = d.kind !== undefined ? k(`kind.${String(d.kind)}`) : "";
    const set = d.set !== undefined ? k(`day.${String(d.set)}`) : "";
    const dayName = d.day !== undefined ? k(`dayLong.${String(d.day)}`) : "";
    return {
      title: k(`title.${step.kind}`),
      body: [k(`step.${key}`, { ...d, kind, set, dayName, b: step.block ?? "", slot: step.slot ?? "", mark: k(`markName.${os}`), lost: String(d.lost ?? "") || "—", setsList: restoreSets.map((x) => k(`day.${x}`)).join(" → ") })],
    };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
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
        { label: k("row.day"), value: k(`dayLong.${st.day}`) },
        { label: k("row.copies"), value: String(upto.filter((s) => s.kind === "copy").length) },
        { label: k("row.ssd"), value: st.ssdAlive ? (step?.kind === "result" ? k("ssd.restored") : failed ? k("ssd.new") : k("ssd.ok")) : k("ssd.dead"), tone: st.ssdAlive ? undefined : "var(--ph3)" },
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

  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("schemeLabel")}</div>
          <Segmented label={k("schemeLabel")} value={scheme} onChange={(s) => setScheme(s as Scheme)} options={SCHEMES.map((s) => ({ value: s, label: k(`schemeShort.${s}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${scheme}`)} />
          </p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold"></th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.copies")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.sets")}</th>
              <th className="py-0.5 font-semibold">{k("col.reads")}</th>
            </tr>
          </thead>
          <tbody>
            {SCHEMES.map((s) => (
              <tr key={s} className={`border-t border-hair ${s === scheme ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`schemeShort.${s}`)}</td>
                <td className="py-0.5 pr-2">{all[s].copies}</td>
                <td className="py-0.5 pr-2">{all[s].sets.length}</td>
                <td className="py-0.5">{all[s].reads}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">{k("compareNote")}</p>
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as "linux" | "windows")} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
          <p>
            <RichText text={k(`real.${os}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  const barColor = (s: BackupStep) =>
    s.kind === "copy" ? KIND_COL[s.data.kind as Copy["kind"]] : s.kind === "restoreCopy" ? "#16a34a" : s.kind === "fail" ? "#c026d3" : s.kind === "change" ? "#d97706" : null;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap items-end gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const c = barColor(s);
          const label = `${i + 1}: ${k(`title.${s.kind}`)}${s.file ? ` · ${s.file}` : ""}`;
          return (
            <button
              key={i}
              onClick={() => player.seek(i)}
              title={label}
              aria-label={label}
              className={`w-2.5 rounded-[2px] ${c ? "h-7" : "h-3"} ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-35" : ""}`}
              style={{ background: c ?? "var(--hair, #cbd5e1)" }}
            />
          );
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: the week as a grid — which version of each file each night's backup holds.
  const cell = "border border-hair px-1.5 py-0.5 text-center";
  const nights = DAYS.slice(0, 6);
  const restoring = step && (step.kind === "restoreSet" || step.kind === "restoreCopy") ? String(d.set) : null;
  const detail = (
    <div className="max-w-[760px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="overflow-x-auto rounded border border-hair bg-panel/85 p-1.5">
        <table className="border-collapse text-[11px]" aria-label={k("d.table")}>
          <thead>
            <tr>
              <th className={`${cell} text-left`}>{k("d.file")}</th>
              {nights.map((n) => (
                <th key={n} className={cell} style={{ color: KIND_COL[nightKind(scheme, n)], outline: restoring === n || (st.day === n && phase === "backup") ? "2px solid currentColor" : undefined }}>
                  {k(`day.${n}`)}
                </th>
              ))}
              <th className={cell}>{k("d.ssd")}</th>
              <th className={cell}>{k(`d.mark.${os}`)}</th>
            </tr>
          </thead>
          <tbody>
            {FILES.map((f: FileId) => (
              <tr key={f} className={step?.file === f ? "bg-hair/60" : ""}>
                <td className={`${cell} text-left font-semibold`}>
                  {f} <span className="font-normal text-ink-soft">b{FILE_BLOCK[f]}</span>
                </td>
                {nights.map((n) => {
                  const c = st.drive.find((x) => x.set === n && x.file === f);
                  const changedThatDay = CHANGES[n].includes(f) && DAYS.indexOf(n) <= DAYS.indexOf(st.day);
                  return (
                    <td key={n} className={cell} style={{ color: c ? KIND_COL[c.kind] : undefined, fontWeight: c ? 700 : 400 }} title={changedThatDay ? k("d.changed") : undefined}>
                      {c ? `v${c.version}` : changedThatDay ? "·" : ""}
                    </td>
                  );
                })}
                <td className={cell} style={{ color: run.lost.includes(f) && step?.kind === "result" ? "var(--ph3)" : undefined }}>
                  {st.ssd[f] === null ? "—" : `v${st.ssd[f]}`}
                </td>
                <td className={cell}>{failed ? "—" : st.mark[f] ? "●" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[11px] text-ink-soft">{k("d.key")}</p>
      </div>
    </div>
  );

  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", "usb", "stick", "usbdisk", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const flowCol = step?.kind === "restoreCopy" ? "#16a34a" : step?.kind === "copy" ? KIND_COL[step.data.kind as Copy["kind"]] : FILE_COL;
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${scheme}:${idx}`}
        tiles={tiles}
        usbTiles={usbTiles}
        rows={rows}
        slots={slots}
        touch={{ ...touch, color: flowCol }}
        flowTag={touch.flow === "copyOut" || touch.flow === "copyIn" ? { out: k(`wire.${touch.flow}`, { f: step?.file ?? "", v: String(d.version ?? "") }) } : null}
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

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m10-recovery"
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
