import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { BootMachine3D, FAIL_COLOR, visibleParts, type BootPart } from "@/visualizations/three/BootMachine3D";
import { BOOT_SCENARIOS, FAILURES, INVOLVED, cpuBits, involvedOf, withFailure, type BootStep, type Loc } from "@/simulations/boot/engine";
import { DURATION } from "@/simulations/boot/configs";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { DiskView } from "./DiskView";
import { MemView } from "./MemView";
import { ConfigView, TimelineView, keyOf } from "./ConfigTimeline";

const INTERVAL = 2600;
export const STAGES = ["power", "firmware", "loader", "kernel", "user"] as const;
/** One colour per stage (red is kept for failures). */
export const STAGE_COLORS = ["#64748b", "#d97706", "#2563eb", "#7c3aed", "#16a34a"];
export const VIEWS = ["3d", "2d", "disk", "memory", "config", "timeline"] as const;
type View = (typeof VIEWS)[number];
const CALLOUTS: BootPart[] = ["psu", "button", "pch", "flash", "tpm", "cpu", "ram", "ssd", "gpu", "screen", "kbd", "nic", "usb", "server", "mem", "disk"];
export const HOVER: BootPart[] = [...CALLOUTS, "battery"];

/** Typical milliseconds of a step (like systemd-analyze), from the engine's table. */
export const durationOf = (s: BootStep) => DURATION[keyOf(s)] ?? 300;

/**
 * Boot process lab on the shared template: one power-on, step by step, on a real PC. The engine
 * (src/simulations/boot) gives every step: what the CPU runs, its mode, what moves between which
 * parts, the file read from the disk, the RAM contents, the screen and the processes. Nothing on
 * screen is invented: the view draws the engine's step.
 */
export default function BootLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`bt.${key}` as MessageKey, p);
  const b = (key: string, p?: Record<string, string | number>) => t(`boot.${key}` as MessageKey, p);
  const [params, setParams] = useSearchParams();
  const narrow = useNarrow();
  const webgl = useMemo(() => canUseWebGL(), []);

  const [id, setId] = useState(() => (BOOT_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? BOOT_SCENARIOS[0]).id);
  const sc = BOOT_SCENARIOS.find((s) => s.id === id)!;
  const [failId, setFailId] = useState<string | null>(() => params.get("fail"));
  const failure = FAILURES.find((f) => f.id === failId && f.scenario === id);
  const steps = useMemo(() => (failure ? withFailure(sc, failure) : sc.steps), [sc, failure]);
  const [view, setView] = useState<View>(() => (VIEWS.includes(params.get("view") as View) ? (params.get("view") as View) : "3d"));
  const [picked, setPicked] = useState<BootPart | null>(() => {
    const p = params.get("pick") as BootPart | null;
    return p && HOVER.includes(p) ? p : null;
  });
  const [layers, setLayers] = useState({
    flow: true,
    labels: true,
    orbit: false,
    follow: params.get("follow") === "1" || (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const player = useStepPlayer(steps.length, INTERVAL, `${id}|${failure?.id ?? ""}`);
  usePlaybackKeys(player);
  // A link may open a step (1-based) or a failure; a failure opens at the step just before it fails.
  useEffect(() => {
    const n = Number(params.get("step"));
    const f = steps.findIndex((s) => s.fail);
    const at = n > 0 ? Math.min(n, steps.length) - 1 : failure && f > 0 ? f - 1 : 0;
    if (at > 0) setTimeout(() => player.seek(at), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, failure?.id]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const prev = steps[idx - 1] ?? null;
  const stageIdx = STAGES.indexOf(step.stage);
  const isFailStep = step.key.startsWith("fail.") || step.key.startsWith("next.");
  const color = step.fail ? FAIL_COLOR : STAGE_COLORS[stageIdx];
  const inv = involvedOf(step, failure);
  const partName = (p: Loc | BootPart) => {
    if (sc.relabel?.includes(p as Loc)) return b(`over.${sc.id}.${p}`);
    return k(`callout.${p}`);
  };
  const title = (s: BootStep) =>
    failure && s.key.startsWith("fail.") ? b(`failure.${failure.id}.failTitle`) : failure && s.key.startsWith("next.") ? b(`failure.${failure.id}.nextTitle`) : b(`step.${s.key}.title`);
  const bodyOf = (s: BootStep) =>
    failure && s.key.startsWith("fail.") ? b(`failure.${failure.id}.failBody`) : failure && s.key.startsWith("next.") ? b(`failure.${failure.id}.nextBody`) : b(`step.${s.key}.body`);
  const screenLines = (step.screenText ?? (step.screen ? b(`screen.${step.screen}`) : "")).split("\n").filter((x) => x !== "");

  const choose = (x: string) => {
    setId(x as typeof id);
    setFailId(null);
    setParams((p) => {
      p.set("scenario", x);
      p.delete("step");
      p.delete("fail");
      return p;
    });
  };
  const chooseFailure = (f: string) => {
    setFailId(f || null);
    setParams((p) => {
      if (f) p.set("fail", f);
      else p.delete("fail");
      p.delete("step");
      return p;
    });
  };

  // ---- Times: typical milliseconds per step, and the time since power-on at the end of this step.
  const ms = steps.map(durationOf);
  const total = ms.reduce((a, x) => a + x, 0);
  const elapsed = ms.slice(0, idx + 1).reduce((a, x) => a + x, 0);
  const sec = (v: number) => `${(v / 1000).toFixed(v < 1000 ? 2 : 1)} s`;

  const jumpTo = (pred: (s: BootStep, i: number) => boolean) => {
    const i = steps.findIndex((s, j) => j > idx && pred(s, j));
    if (i >= 0) player.seek(i);
  };

  // ---- Card A: the stage, this step's explanation and the CPU's state.
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={stageIdx}
      names={STAGES.map((s) => b(`stage.${s}`))}
      tags={STAGES.map((s) => k(`tag.${s}`))}
      colors={STAGE_COLORS}
      alert={step.fail || isFailStep ? title(step) : undefined}
      body={<RichText text={bodyOf(step)} />}
      onPhase={(i) => {
        const j = steps.findIndex((s) => s.stage === STAGES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={STAGES.map((s) => !steps.some((x) => x.stage === s))}
      rows={[
        { label: k("row.runs"), value: step.run },
        { label: k("row.mode"), value: b(`mode.${step.mode}`) },
        { label: k("row.priv"), value: b(`priv.${step.priv}`) },
        ...(step.file ? [{ label: k("row.file"), value: <span className="font-mono">{step.file.name}</span>, tone: step.file.missing ? FAIL_COLOR : undefined }] : []),
      ]}
    />
  );

  // ---- Detail A: inside the CPU, what moves, and (on a failure) the diagnosis.
  const bits = cpuBits(step);
  const MODES = ["off", "real", "protected", "long"] as const;
  const sw = inv.sw.length ? inv.sw : (INVOLVED[step.key]?.sw ?? []);
  const detail = (
    <div className="text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail.title").toUpperCase()}</div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <div className="min-w-[230px] flex-[1.3]" role="group" aria-label={k("detail.cpu")}>
          <div className="mb-1 text-[11px] text-ink-soft">{k("detail.ladder")}</div>
          <div className="flex flex-wrap gap-1">
            {MODES.map((m) => (
              <span key={m} title={b(`mode.${m}`)} className={`whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[11px] ${step.mode === m ? "border-transparent font-semibold text-white" : "border-hair text-ink-soft"}`} style={step.mode === m ? { background: color } : undefined}>
                {k(`modeShort.${m}`)}
              </span>
            ))}
          </div>
          <div className="mt-1.5 flex gap-3 font-mono text-[11.5px]">
            <span>CR0.PE={bits.pe}</span>
            <span>CR0.PG={bits.pg}</span>
            <span>EFER.LMA={bits.lma}</span>
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k("detail.ip")}: <span className="text-ink">{bits.ip}</span>
          </p>
        </div>
        <div className="min-w-[230px] flex-1" role="group" aria-label={k("detail.data")}>
          <div className="mb-1 text-[11px] text-ink-soft">{k("detail.data")}</div>
          {step.move ? (
            <p className="text-[12px]">
              <span className="font-semibold" style={{ color }}>
                {step.move.label}
              </span>{" "}
              <span className="text-ink-soft">
                ({partName(step.move.from === "nvram" ? "flash" : step.move.from)} → {partName(step.move.to)})
              </span>
            </p>
          ) : (
            <p className="text-[11.5px] text-ink-soft">{k("detail.noMove")}</p>
          )}
          {step.file && (
            <p className="mt-0.5 font-mono text-[11.5px]" style={{ color: step.file.missing ? FAIL_COLOR : undefined }}>
              {step.file.missing ? "✗ " : ""}
              {step.file.name}
            </p>
          )}
          {step.measure && (
            <div className="mt-1">
              <div className="text-[11px] text-[#7c3aed]">{k("detail.measured")}</div>
              <ul className="font-mono text-[11px] leading-snug">
                {step.measure.slice(0, 3).map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {isFailStep && failure ? (
          <div className="min-w-[240px] flex-1 border-l-2 pl-2" style={{ borderColor: FAIL_COLOR }} role="group" aria-label={b("diag.title")}>
            <div className="text-[11px] font-bold" style={{ color: FAIL_COLOR }}>
              {b("diag.title")}
            </div>
            <p className="whitespace-pre-line font-mono text-[11.5px]" style={{ color: FAIL_COLOR }}>
              {failure.message}
            </p>
            <p className="mt-0.5 text-[11.5px] text-ink-soft">
              {b("diag.next")}: <span className="text-ink">{failure.nextRun}</span>
              {failure.fatal ? "" : ` (${b("diag.recovers")})`}
            </p>
          </div>
        ) : (
          <div className="min-w-[220px] flex-1" role="group" aria-label={k("detail.sw")}>
            <div className="mb-1 text-[11px] text-ink-soft">{k("detail.sw")}</div>
            <ul className="text-[11.5px] leading-snug">
              {sw.slice(0, 2).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <div className="mt-1 text-[11px] text-ink-soft">{k("detail.procs")}</div>
            <p className="font-mono text-[11px] leading-snug">{step.procs.length ? step.procs.slice(0, 4).join(" · ") : k("detail.noProcs")}</p>
          </div>
        )}
      </div>
      {picked && (
        <div className="mt-1.5 flex items-start gap-2 border-t border-hair pt-1.5 text-[11.5px]">
          <span className="text-ink-soft">{k("detail.picked")}:</span>
          <span className="flex-1">
            <b>{partName(picked)}</b> · {aboutOf(picked)}
          </span>
          <button className="text-ink-soft hover:text-ink" onClick={() => setPicked(null)}>
            {k("detail.close")} ✕
          </button>
        </div>
      )}
    </div>
  );
  function aboutOf(p: BootPart) {
    if (p === "battery") return k("battery");
    if (p === "mem") return k("memAbout");
    if (p === "disk") return k("diskAbout");
    return b(`inspect.part.${p}.purpose`);
  }

  // ---- Card B: the path, a failure, the time since power-on, playback and jumps.
  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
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
      <span className="ml-1 text-[12px] tabular-nums text-ink-soft">
        {idx + 1} / {steps.length}
      </span>
    </div>
  );
  const failures = FAILURES.filter((f) => f.scenario === id);
  const groups = ["standard", "security", "sources"] as const;
  const cardB = (
    <SheetCard letter="B" title={k("cardB")}>
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-[13px] text-ink" htmlFor="bt-path">
            {k("path")}
          </label>
          <select id="bt-path" value={id} onChange={(e) => choose(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] text-ink">
            {groups.map((g) => (
              <optgroup key={g} label={b(`group.${g}`)}>
                {BOOT_SCENARIOS.filter((s) => s.group === g).map((s) => (
                  <option key={s.id} value={s.id}>
                    {b(`scenario.${s.id}.title`)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{b(`scenario.${id}.about`)}</p>
        </div>
        {failures.length > 0 && (
          <div>
            <label className="mb-1 block text-[13px] text-ink" htmlFor="bt-fail">
              {k("failure")}
            </label>
            <select id="bt-fail" value={failure?.id ?? ""} onChange={(e) => chooseFailure(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] text-ink">
              <option value="">{k("none")}</option>
              {failures.map((f) => (
                <option key={f.id} value={f.id}>
                  {b(`failure.${f.id}.name`)}
                </option>
              ))}
            </select>
            {failure && (
              <button className="mt-2 rounded-md bg-play px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90" onClick={() => chooseFailure("")}>
                {k("fix")}
              </button>
            )}
          </div>
        )}
        <div role="group" aria-label={k("elapsed")}>
          <div className="text-[13px] text-ink">{k("elapsed")}</div>
          <div className="font-[Georgia,serif] text-[34px] font-semibold leading-tight tabular-nums" style={{ color }}>
            {sec(elapsed)}
          </div>
          <p className="text-[11.5px] leading-snug text-ink-soft">{k("elapsedNote")}</p>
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
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button className={whatBtn} disabled={stageIdx >= STAGES.length - 1} onClick={() => jumpTo((s) => STAGES.indexOf(s.stage) > stageIdx)}>
            {k("to.stage")}
          </button>
          <button className={whatBtn} disabled={!steps.some((s, j) => j > idx && !!s.file)} onClick={() => jumpTo((s) => !!s.file)}>
            {k("to.file")}
          </button>
          {failure && (
            <button className={whatBtn} onClick={() => player.seek(Math.max(0, steps.findIndex((s) => s.key.startsWith("fail."))))}>
              {k("to.fail")}
            </button>
          )}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: every step as a bar as long as its typical time (a minimum width keeps short steps visible).
  const minShare = 0.035;
  const shares = ms.map((x) => Math.max(minShare, x / total));
  const sum = shares.reduce((a, x) => a + x, 0);
  const cardC = (
    <SheetCard letter="C" title={k("cardC")}>
      <div className="flex h-9 w-full overflow-hidden rounded-sm border border-hair" role="list" aria-label={k("cardC")}>
        {steps.map((s, i) => (
          <button
            key={`${s.key}-${i}`}
            role="listitem"
            onClick={() => player.seek(i)}
            title={`${i + 1}. ${title(s)} · ${sec(ms[i])}`}
            className="relative h-full border-r border-panel/60 last:border-r-0"
            style={{ width: `${(shares[i] / sum) * 100}%`, background: s.fail ? FAIL_COLOR : STAGE_COLORS[STAGES.indexOf(s.stage)], opacity: i <= idx ? 1 : 0.4, outline: i === idx ? "2px solid var(--ink)" : undefined, outlineOffset: -2 }}
          >
            <span className="text-[10.5px] font-semibold text-white">{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11.5px] text-ink-soft">
        <span>
          {idx + 1}. {title(step)} · {sec(ms[idx])}
        </span>
        <span>{k("total", { t: sec(total) })}</span>
      </div>
    </SheetCard>
  );

  // ---- The stage: the machine, or one of the engine's other views of the same step.
  const shown = new Set(visibleParts(sc));
  const callouts = CALLOUTS.filter((p) => shown.has(p)).map((p, i) => ({ id: p, n: i + 1, label: partName(p) }));
  const flowTag = step.move ? { out: step.move.label } : null;
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <BootMachine3D
        scenario={sc}
        step={step}
        prevRam={prev?.ram ?? null}
        hw={inv.hw}
        failPart={isFailStep && failure ? failure.part : null}
        picked={picked}
        screenLines={screenLines}
        color={color}
        notReady={b("notReady")}
        callouts={callouts}
        flowTag={flowTag}
        layers={view === "2d" ? { ...layers, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(HOVER.map((p) => [p, partName(p)])),
          about: Object.fromEntries(HOVER.map((p) => [p, aboutOf(p)])),
          busy: k("hover.busy"),
          idle: k("hover.idle"),
        }}
        zoomLabels={{ zoomIn: b("zoomIn"), zoomOut: b("zoomOut"), reset: b("resetView") }}
      />
    ) : (
      <div className="grid h-full place-items-center text-[13px] text-ink-soft">WebGL is not available in this browser.</div>
    );
  const other = (ins: { top: number; bottom: number }) => (
    <div className="h-full overflow-auto px-2" style={{ paddingTop: ins.top + 8, paddingBottom: ins.bottom + 8 }} role="group" aria-label={k(`view.${view}`)}>
      {view === "disk" ? (
        <DiskView key={`${sc.id}|${failure?.id ?? ""}|${idx}`} sc={sc} step={step} failureId={failure?.id} k={b} />
      ) : view === "memory" ? (
        <MemView sc={sc} step={step} prev={prev} k={b} />
      ) : view === "config" ? (
        <ConfigView sc={sc} step={step} k={b} />
      ) : (
        <TimelineView steps={steps} index={idx} title={title} k={b} />
      )}
    </div>
  );
  const is3d = view === "3d" || view === "2d";
  const legend = narrow && layers.labels && is3d && (
    <ol className="grid grid-cols-2 gap-x-3 gap-y-1 px-1 text-[12px] text-ink">
      {callouts.map((c) => (
        <li key={c.id} className="flex gap-1.5">
          <span className="font-semibold">{c.n}</span> {c.label}
        </li>
      ))}
    </ol>
  );
  const layerIds = (["flow", "labels", "follow", "orbit"] as const).filter((l) => view === "3d" || (view === "2d" && l !== "orbit"));

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m01-booting"
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k("figText")}
        views={{
          label: k("view.label"),
          value: view,
          options: VIEWS.map((v) => ({ id: v, label: k(`view.${v}`) })),
          onChange: (v) => setView(v as View),
        }}
        showLabel={k("show")}
        toggles={is3d ? layerIds.map((l) => ({ id: l, label: k(`layer.${l}`), on: layers[l] })) : []}
        onToggle={(tid, on) => setLayers((x) => ({ ...x, [tid]: on }))}
        narrow={narrow}
        title={
          <div>
            <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
              {k("titleA")} <span style={{ color: STAGE_COLORS[1] }}>{k("titleB")}</span>
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
          </div>
        }
        cardA={cardA}
        cardB={cardB}
        cardC={cardC}
        detail={is3d ? detail : undefined}
        controls={controls}
        legend={legend || undefined}
        stage={is3d ? machine : other}
        present={{
          start: k("present.start"),
          stop: k("present.stop"),
          play: k("play"),
          pause: k("pause"),
          player,
          caption: {
            badge: b(`stage.${step.stage}`),
            badgeColor: color,
            heading: title(step),
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyOf(step)} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
