import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { APP_CHOICES, density, GUEST_OS_CHOICES, HOST_MIB, HOST_RESERVE_MIB, runVmCt, VC_STEPS, type VcOs, type VcStep } from "@/simulations/virtualization/vmct";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { ACCESS_ROWS, AccessPc3D, type AccessFlow, type AccessPartId, type AccessTile } from "@/visualizations/three/AccessPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1800;
const OSES: VcOs[] = ["linux", "windows"];
export const PHASES = ["begin", "booting", "both", "syscall"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: VcStep | null): Phase {
  if (!s || s.kind === "start") return "begin";
  if (s.kind === "done" || s.data.vm === "syscall") return "syscall";
  if (s.state.vmUp) return "both";
  return s.state.ctUp ? "booting" : "begin";
}
export function flowOf(s: VcStep | null): AccessFlow {
  if (!s || s.kind !== "tick") return null;
  return s.data.vm === "loader" || s.data.ct === "rootfs" ? "decide" : "request";
}

const SLATE = "#475569";
const VM_C = "#7c3aed";
const CT_C = "#2563eb";
const K_C = "#d97706";
const OK_C = "#059669";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);

/** VM versus container lab (Module 14): the same app started both ways on one host. */
export default function VmCtLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`vc.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<VcOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [guestMiB, setGuestMiB] = useState<number>(1024);
  const [appMiB, setAppMiB] = useState<number>(256);
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const plan = VC_STEPS[os];

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runVmCt({ os }), [os]);
  const steps = useMemo<Array<VcStep | null>>(() => [null, ...run], [run]);
  const runKey = `vc:${os}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = Number.isInteger(n) && n > 0 && n < steps.length ? n : at ? steps.findIndex((s) => s?.kind === at || s?.data.vm === at || s?.data.ct === at) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? run[0].state;
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const dens = density(guestMiB, appMiB);

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = !step ? "intro" : step.kind === "tick" ? `tick.${os}.${d.i}` : `${step.kind}.${os}`;
  const text = { title: k(`title.${key}`), body: [k(`step.${key}`)] };
  const color = step?.kind === "done" ? OK_C : st.ctUp && !st.vmUp ? CT_C : VM_C;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false): AccessTile => ({ top, sub, color: c, state: "line", hot });
  const list = (ids: string[], at: number, side: "vm" | "ct", c: string): AccessTile[] => {
    const from = Math.max(0, Math.min(at, ids.length - 1) - (ACCESS_ROWS - 1));
    return ids.slice(from, from + ACCESS_ROWS).map((id, j) => {
      const i = from + j;
      const done = i < at || (i === at && step?.kind !== "start");
      return { ...line(`${i + 1}. ${k(`name.${os}.${side}.${id}`)}`, done ? (i === at && step?.kind === "tick" ? k("now") : "✓") : "", c, i === at && step?.kind === "tick" && d[side] === id), state: done ? ("ok" as const) : ("line" as const) };
    });
  };
  const cred: AccessTile[] = [{ top: k("vmHead"), sub: "", color: VM_C, state: "ok", hot: false }, ...pad(list(plan.vm, st.vm, "vm", VM_C))];
  const obj: AccessTile[] = [{ top: k("ctHead"), sub: "", color: CT_C, state: "ok", hot: false }, ...pad(list(plan.ct, st.ct, "ct", CT_C))];
  const check: AccessTile[] = [
    { top: k("kHead"), sub: "", color: K_C, state: "ok", hot: false },
    ...pad([
      { ...line(k("kernels"), String(st.kernels), K_C, d.vm === "kernel"), state: "ok" as const },
      line(k("vmApp"), st.vmUp ? k("running") : k("notYet"), st.vmUp ? OK_C : SLATE, d.vm === "app"),
      line(k("ctApp"), st.ctUp ? k("running") : k("notYet"), st.ctUp ? OK_C : SLATE, d.ct === "exec" || d.ct === "app"),
      line(k("syscallTo"), plan.vm[st.vm] === "syscall" ? k("toGuest") : "…", VM_C, d.vm === "syscall"),
      line(k("ctSyscallTo"), plan.ct[st.ct] === "syscall" ? k("toHost") : "…", CT_C, d.ct === "syscall"),
    ]),
  ];
  const tag = step?.kind === "tick" ? { out: [d.vm, d.ct].filter(Boolean).map((x) => String(x)).join(" | ") } : null;

  // ---- Card A -----------------------------------------------------------------------------------------------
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
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={step ? text.title : k("start")}
      body={
        <div className="space-y-2 [overflow-wrap:anywhere]">
          {text.body.map((b, i) => (
            <p key={i}>
              <RichText text={b} />
            </p>
          ))}
        </div>
      }
      onPhase={(i) => {
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map(() => false)}
      rows={[
        { label: k("row.vm"), value: st.vmUp ? k("running") : k("stepOf", { n: st.vm + 1, total: plan.vm.length }), tone: st.vmUp ? OK_C : VM_C },
        { label: k("row.ct"), value: st.ctUp ? k("running") : k("stepOf", { n: st.ct + 1, total: plan.ct.length }), tone: st.ctUp ? OK_C : CT_C },
        { label: k("row.kernels"), value: String(st.kernels) },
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

  // ---- Card B -----------------------------------------------------------------------------------------------
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented label={k("osLabel")} value={os} onChange={(v) => setOs(v as VcOs)} options={OSES.map((v) => ({ value: v, label: k(`osName.${v}`) }))} />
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
        <div className="space-y-1.5 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <p>
            <RichText text={k(`real.${os}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: how many fit, for sizes the learner picks; and what isolates each ---------------------------
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="grid gap-3 md:grid-cols-[1fr_1.35fr]">
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="text-[11.5px] text-ink">{k("guestLabel")}</div>
              <Segmented label={k("guestLabel")} value={String(guestMiB)} onChange={(v) => setGuestMiB(Number(v))} options={GUEST_OS_CHOICES.map((v) => ({ value: String(v), label: String(v) }))} />
            </div>
            <div className="space-y-1">
              <div className="text-[11.5px] text-ink">{k("appLabel")}</div>
              <Segmented label={k("appLabel")} value={String(appMiB)} onChange={(v) => setAppMiB(Number(v))} options={APP_CHOICES.map((v) => ({ value: String(v), label: String(v) }))} />
            </div>
          </div>
          <table className="w-full border-collapse text-[11.5px]" aria-label={k("densityTable")}>
            <thead>
              <tr className="text-left text-ink-soft">
                <th className="py-0.5 pr-2 font-semibold"></th>
                <th className="py-0.5 pr-2 text-right font-semibold">{k("col.vm")}</th>
                <th className="py-0.5 text-right font-semibold">{k("col.ct")}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-hair">
                <td className="py-0.5 pr-2">{k("perCopy")}</td>
                <td className="py-0.5 pr-2 text-right tabular-nums">{guestMiB + appMiB} MiB</td>
                <td className="py-0.5 text-right tabular-nums">{appMiB} MiB</td>
              </tr>
              <tr className="border-t border-hair">
                <td className="py-0.5 pr-2">{k("copies", { free: dens.free })}</td>
                <td className="py-0.5 pr-2 text-right font-semibold tabular-nums">{dens.vms}</td>
                <td className="py-0.5 text-right font-semibold tabular-nums">{dens.cts}</td>
              </tr>
              <tr className="border-t border-hair">
                <td className="py-0.5 pr-2">{k("kernelsRow")}</td>
                <td className="py-0.5 pr-2 text-right tabular-nums">{dens.vmKernels}</td>
                <td className="py-0.5 text-right tabular-nums">{dens.ctKernels}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-[11px] text-ink-soft">{k("densityNote", { host: HOST_MIB, reserve: HOST_RESERVE_MIB })}</p>
        </div>
        <table className="w-full border-collapse self-start text-[11.5px]" aria-label={k("isoTable")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold">{k("col.job")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.vm")}</th>
              <th className="py-0.5 font-semibold">{k("col.ct")}</th>
            </tr>
          </thead>
          <tbody>
            {(["kernel", "syscall", "escape", "start", "os"] as const).map((r) => (
              <tr key={r} className="border-t border-hair text-ink">
                <td className="py-0.5 pr-2">{k(`iso.${r}.job`)}</td>
                <td className="py-0.5 pr-2">
                  <RichText text={k(`iso.${r}.vm`)} />
                </td>
                <td className="py-0.5">
                  <RichText text={k(`iso.${r}.ct.${os}`)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SheetCard>
  );

  // ---- Detail A: both start lists, side by side -------------------------------------------------------------
  const col = (side: "vm" | "ct", ids: string[], at: number, c: string) => (
    <ol aria-label={k(`detail.${side}`)} className="space-y-0.5 text-[11.5px]">
      <li className="font-semibold" style={{ color: c }}>
        {k(`detail.${side}`)}
      </li>
      {ids.map((id, i) => {
        const now = step?.kind === "tick" && d[side] === id;
        const done = i <= at && step?.kind !== "start";
        return (
          <li key={id} style={{ color: now ? c : done ? undefined : "var(--ink-soft)", fontWeight: now ? 700 : 400, opacity: done || now ? 1 : 0.55 }}>
            {i + 1}. {k(`name.${os}.${side}.${id}`)}
          </li>
        );
      })}
    </ol>
  );
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailTitle").toUpperCase()}</div>
      <div className="grid grid-cols-2 gap-3 rounded border border-hair bg-panel/85 p-1.5">
        {col("vm", plan.vm, st.vm, VM_C)}
        {col("ct", plan.ct, st.ct, CT_C)}
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(`callout.${x}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <AccessPc3D
        stepKey={`${runKey}:${idx}`}
        flow={flowOf(step)}
        color={color}
        cred={cred}
        check={check}
        obj={obj}
        flowTag={tag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((x) => [x, partName(x)])),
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
      {callouts.map((c) => (
        <li key={c.id} className="flex gap-1.5">
          <span className="font-semibold">{c.n}</span> {c.label}
        </li>
      ))}
    </ol>
  );
  const layerIds = (["flow", "labels", "follow", "orbit"] as const).filter((l) => view === "3d" || l !== "orbit");

  return (
    <MotionBudget.Provider value={budgetFor(INTERVAL, player.speed)}>
      <LabShell
        crumbs={[k("crumbs.tech"), k("crumbs.topic"), k("crumbs.lab")]}
        lessonTo="/topic/m14-vm-vs-container"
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
