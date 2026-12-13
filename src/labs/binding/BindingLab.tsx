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
  BindingMachine3D,
  hex,
  type BindPartId,
} from "@/visualizations/three/BindingMachine3D";
import {
  BIND_TIMES,
  IMAGE_SIZE,
  RB_OPS,
  runBinding,
  type BindTime,
  type RbKind,
  type RbStep,
} from "@/simulations/memory/relocation";
import type { Block } from "@/simulations/memory/allocation";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { CycleStrip, formatNs } from "@/visualizations/sheet/CycleStrip";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { BindingDetail } from "./BindingDetail";

const INTERVAL = 1500;
const PARTS: BindPartId[] = [
  "core",
  "regs",
  "mmu",
  "imc",
  "io",
  "ring",
  "bus",
  "ram",
  "memory",
  "file",
  "swap",
  "ssd",
  "pcie",
  "spreader",
];
const PHASES = ["build", "load", "run", "swap"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: RbKind): Phase =>
  k === "compile" || k === "link"
    ? "build"
    : k === "load" || k === "patch" || k === "setRegs"
      ? "load"
      : k === "swapOut" ||
          k === "otherLoad" ||
          k === "swapWait" ||
          k === "otherExit" ||
          k === "swapIn"
        ? "swap"
        : "run";

/** Address binding, relocation, protection and swapping lab (Module 8). */
export default function BindingLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`bd.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<BindTime>(() => {
    const m = params.get("mode") as BindTime | null;
    return m && BIND_TIMES.includes(m) ? m : "exec";
  });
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

  const steps = useMemo(() => runBinding(mode), [mode]);
  const compare = useMemo(
    () =>
      BIND_TIMES.map((m) => {
        const st = runBinding(m);
        const back = st.find((x) => x.kind === "swapIn")!;
        const end = st.at(-1)!;
        return {
          m,
          back: back.at!,
          wait: st
            .filter((x) => x.kind === "swapWait" || x.kind === "otherExit")
            .reduce((a, x) => a + x.ns, 0),
          bug: st.some((x) => x.kind === "trap")
            ? "trap"
            : (end.state.corrupted ?? "—"),
          t: end.t,
        };
      }),
    [],
  );
  const player = useStepPlayer(steps.length, INTERVAL, mode);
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
  const op = RB_OPS[step.op];
  const opSteps = steps.filter((s) => s.op === step.op);
  const opNs = opSteps.reduce((a, s) => a + s.ns, 0);
  const sofar = opSteps.filter((s) => steps.indexOf(s) <= idx);
  const phaseNs = PHASES.map((p) =>
    opSteps.filter((s) => phaseOf(s.kind) === p).reduce((a, s) => a + s.ns, 0),
  );
  const opText = op ? k(`op.${op}`) : k("op.end");

  const pOf = (s: RbStep) => ({
    at: hex(s.at ?? 0),
    end: hex((s.at ?? 0) + IMAGE_SIZE),
    logical: hex(s.logical ?? 0),
    physical: hex(s.physical ?? 0),
    base: hex(s.state.regs?.base ?? 0),
    limit: hex(s.state.regs?.limit ?? 0),
    field: hex(s.patch?.offset ?? 0, 3),
    from: hex(s.patch?.from ?? 0),
    to: hex(s.patch?.to ?? 0),
    counter: s.state.counter,
    eax: s.state.eax,
    victim: s.state.corrupted ?? "",
    instr: s.instr?.text ?? "",
    value: hex(s.state.fields[0]),
  });

  const bodyOf = (s: RbStep): string => {
    const p = pOf(s);
    switch (s.kind) {
      case "compile":
      case "link":
      case "load":
      case "swapIn":
      case "swapWait":
        return k(`step.${s.kind}.${mode}`, p);
      case "exec":
        if (s.physical === null) return k("step.add", p);
        return k(
          `step.${s.instr?.access === "read" ? "read" : "write"}.${mode === "exec" ? "exec" : "fixed"}`,
          p,
        );
      default:
        return k(`step.${s.kind}`, p);
    }
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: RbStep): { out: string; back?: string } | null => {
    const p = pOf(s);
    switch (s.kind) {
      case "link":
      case "load":
      case "otherLoad":
      case "swapOut":
      case "swapIn":
      case "patch":
      case "setRegs":
      case "trap":
      case "corrupt":
        return { out: k(`wire.${s.kind}`, p) };
      case "exec":
        return s.physical === null
          ? null
          : mode === "exec"
            ? { out: k("wire.execMmu", p), back: k("wire.value", p) }
            : { out: k("wire.execFixed", p), back: k("wire.value", p) };
      default:
        return null;
    }
  };

  const callouts = PARTS.map((id, i) => ({
    id,
    n: i + 1,
    label: k(`callout.${id}`),
  }));
  const jumpToPhase = (i: number) => {
    const target = steps.find((s) => phaseOf(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };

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

  const appWhere =
    st.appAt !== null
      ? k("row.inRam", { at: hex(st.appAt) })
      : k(`row.state.${st.appState}`);
  const cardA = (
    <PhaseCard
      title={k("cardA", {
        n: Math.min(step.op + 1, RB_OPS.length),
        total: RB_OPS.length,
      }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={opText}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !steps.some((s) => phaseOf(s.kind) === p))}
      rows={[
        { label: k("row.mode"), value: k(`modeName.${mode}`) },
        { label: k("row.where"), value: appWhere },
        {
          label: k("row.fields"),
          value: hex(st.fields[0]),
          tone: step.kind === "patch" ? "#d97706" : undefined,
        },
        {
          label: k("row.address"),
          value:
            step.logical !== null
              ? step.physical !== null
                ? `${hex(step.logical)} → ${hex(step.physical)}`
                : `${hex(step.logical)} → ${k("row.trap")}`
              : "—",
          tone:
            step.kind === "trap" || step.kind === "corrupt"
              ? "#dc2626"
              : undefined,
        },
        {
          label: k("row.regs"),
          value: st.regs
            ? k("row.regsValue", {
                base: hex(st.regs.base),
                limit: hex(st.regs.limit),
              })
            : mode === "exec"
              ? "—"
              : k("row.noRegs"),
        },
        { label: k("row.counter"), value: String(st.counter) },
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
  const jump = (kinds: RbKind[]) => {
    const i = steps.findIndex((s) => kinds.includes(s.kind));
    if (i >= 0) player.seek(i);
  };
  const nextAccess = steps.findIndex(
    (s, i) => i > idx && s.kind === "exec" && s.physical !== null,
  );
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("mode")}</div>
          <Segmented
            label={k("mode")}
            value={mode}
            onChange={(v: BindTime) => setMode(v)}
            options={BIND_TIMES.map((m) => ({
              value: m,
              label: k(`modeShort.${m}`),
            }))}
          />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k(`modeAbout.${mode}`)}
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
                <th className="text-left font-normal">{k("col.mode")}</th>
                <th className="text-right font-normal">{k("col.back")}</th>
                <th className="text-right font-normal">{k("col.wait")}</th>
                <th className="text-right font-normal">{k("col.bug")}</th>
              </tr>
            </thead>
            <tbody>
              {compare.map((r) => (
                <tr
                  key={r.m}
                  className={`border-t border-hair ${r.m === mode ? "font-semibold" : ""}`}
                >
                  <td className="py-0.5">{k(`modeShort.${r.m}`)}</td>
                  <td className="py-0.5 text-right tabular-nums">
                    {hex(r.back)}
                  </td>
                  <td className="py-0.5 text-right tabular-nums">
                    {r.wait > 0 ? formatNs(r.wait) : "0"}
                  </td>
                  <td
                    className="py-0.5 text-right"
                    style={{ color: r.bug === "trap" ? "#16a34a" : "#dc2626" }}
                  >
                    {r.bug === "trap"
                      ? k("col.trapped")
                      : k("col.hit", { p: r.bug })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            {k("compareNote")}
          </p>
        </div>
        <div aria-label={k("today.title")} role="group">
          <div className="mb-1 text-[13px] text-ink">{k("today.title")}</div>
          {(["windows", "linux"] as const).map((os) => (
            <p key={os} className="mb-1.5 text-[11.5px] leading-snug text-ink-soft">
              <span className="font-semibold text-ink">
                {os === "windows" ? "Windows" : "Linux"}:
              </span>{" "}
              {k(`today.${mode}.${os}`)}
            </p>
          ))}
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
            disabled={nextAccess < 0}
            onClick={() => player.seek(nextAccess)}
          >
            {k("nextAccess")}
          </button>
          <button className={whatBtn} onClick={() => jump(["swapOut"])}>
            {k("toSwap")}
          </button>
          <button
            className={whatBtn}
            onClick={() => jump(["trap", "corrupt"])}
          >
            {k("toBug")}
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
    <BindingDetail
      step={step}
      mode={mode}
      L={{
        title: k("detail.title"),
        where: k("detail.where"),
        inRam: k("detail.inRam"),
        inFile: k("detail.inFile"),
        inSwap: k("detail.inSwap"),
        gone: k("detail.gone"),
        offset: k("detail.offset"),
        address: k("detail.address"),
        bytes: k("detail.bytes"),
        instr: k("detail.instr"),
        counter: k("detail.counter"),
        relocTable: k("detail.relocTable"),
        noTable:
          mode === "exec" ? k("detail.noTableExec") : k("detail.noTable"),
        path: k("detail.path"),
        cpu: k("detail.cpu"),
        logical: mode === "exec" ? k("detail.logical") : k("detail.absolute"),
        limit: k("detail.limit"),
        base: k("detail.base"),
        noMmu: k("detail.noMmu"),
        memory: k("detail.memory"),
        yes: k("detail.yes"),
        no: k("detail.no"),
        trap: k("detail.trap"),
        overwrite: k("detail.overwrite"),
      }}
    />
  );

  const blockLabel = (b: Block) => {
    const size = `${b.size / 1024} KiB`;
    if (b.owner === "OS") return { top: k("block.os"), sub: size };
    if (b.owner === null) return { top: k("block.hole"), sub: size };
    if (b.owner === "app") return { top: k("block.app"), sub: size };
    return { top: b.owner, sub: size };
  };

  const fileLabel = (s: RbStep) => {
    const x = s.state;
    if (x.appState === "source" && !x.disk.file)
      return { top: k("card.file"), sub: k("card.source"), on: false };
    return {
      top: k("card.file"),
      sub:
        mode === "compile"
          ? k("card.absolute", { v: hex(0x4040) })
          : mode === "load"
            ? k("card.reloc")
            : k("card.logical"),
      on: true,
    };
  };
  const swapLabel = (s: RbStep) =>
    s.state.disk.swap
      ? { top: k("card.swap"), sub: k("card.image"), on: true }
      : { top: k("card.swap"), sub: k("card.empty"), on: false };

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <BindingMachine3D
        step={step}
        mode={mode}
        callouts={callouts}
        blockLabel={blockLabel}
        fileLabel={fileLabel}
        swapLabel={swapLabel}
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
    mode === "compile"
      ? "m08-compile-time-binding"
      : mode === "load"
        ? "m08-load-time-binding"
        : "m08-execution-time-binding";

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
            heading: opText,
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
