import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { CPU_MAX, CT_SCENS, MEM_MAX_MIB, PERIODS, runContainer, type CtScen, type CtStep } from "@/simulations/virtualization/containers";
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
export const PHASES = ["setup", "run", "kernel", "result"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: CtStep | null): Phase {
  switch (s?.kind) {
    case "ps":
    case "run":
    case "alloc":
      return "run";
    case "kill":
    case "mount":
    case "throttle":
    case "reclaim":
    case "oom":
      return "kernel";
    case "done":
      return "result";
    default:
      return "setup";
  }
}
export function flowOf(s: CtStep | null): AccessFlow {
  switch (s?.kind) {
    case "clone":
    case "caps":
    case "limit":
    case "run":
    case "alloc":
    case "kill":
    case "reclaim":
      return "request";
    case "rootfs":
    case "ps":
    case "oom":
    case "throttle":
      return "decide";
    case "mount":
      return Number(s.data.ok) ? "decide" : "request";
    case "net":
      return "write";
    default:
      return null;
  }
}

const SLATE = "#475569";
const OK_C = "#059669";
const NO_C = "#dc2626";
const CT_C = "#2563eb";
const K_C = "#d97706";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
const clip = (s: string, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Container lab (Module 14): namespaces, cgroups v2 limits and capabilities on one Linux kernel. */
export default function ContainerLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ctr.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [scen, setScen] = useState<CtScen>(() => (CT_SCENS.includes(params.get("scen") as CtScen) ? (params.get("scen") as CtScen) : "isolate"));
  const [flag, setFlag] = useState(() => (params.get("flag") === null ? scenDefault(params.get("scen") as CtScen) : params.get("flag") === "1"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runContainer({ scen, flag }), [scen, flag]);
  const steps = useMemo<Array<CtStep | null>>(() => [null, ...run], [run]);
  const runKey = `ct:${scen}:${+flag}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = Number.isInteger(n) && n > 0 && n < steps.length ? n : at ? steps.findIndex((s) => s?.kind === at) : -1;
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

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${scen}`;
      case "caps":
        return `caps.${flag ? "priv" : "default"}`;
      case "mount":
        return `mount.${Number(d.ok) ? "ok" : "no"}`;
      case "limit":
        return `limit.${scen}.${flag ? "on" : "off"}`;
      case "run":
        return `run.${flag ? "on" : "off"}`;
      case "done":
        return `done.${scen}.${st.outcome}`;
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, max: MEM_MAX_MIB, quota: CPU_MAX.quota / 1000, period: CPU_MAX.period / 1000, periods: PERIODS };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const bad = st.outcome === "escaped" || st.outcome === "killed" || step?.kind === "oom" || (step?.kind === "mount" && Number(d.ok) === 1);
  const color = bad ? NO_C : st.outcome === "contained" || (step && ["kill", "throttle"].includes(step.kind)) || (step?.kind === "mount" && !Number(d.ok)) ? OK_C : phase === "setup" ? K_C : CT_C;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false): AccessTile => ({ top, sub, color: c, state: "line", hot });
  const tone = (v: string) => (/EPERM|ESRCH|throttled|not in this/.test(v) ? OK_C : /host's disk|killed|mounted|OOM|> /.test(v) ? NO_C : SLATE);
  const cred: AccessTile[] = [{ top: k("insideHead"), sub: "", color: CT_C, state: "ok", hot: false }, ...pad(st.inside.map(([n, v]) => line(clip(n, 16), clip(v), /host's disk|killed/.test(v) ? NO_C : CT_C, !!step && ["clone", "ps", "alloc", "mount", "oom", "run"].includes(step.kind))))];
  const check: AccessTile[] = [{ top: k("kernelHead"), sub: "", color: K_C, state: "ok", hot: false }, ...pad(st.kernel.map(([n, v]) => ({ ...line(clip(n), clip(v), tone(v) === SLATE ? K_C : tone(v), true), state: "ok" as const })))];
  const obj: AccessTile[] = [{ top: k("hostHead"), sub: "", color: "#334155", state: "ok", hot: false }, ...pad(st.host.map(([n, v]) => line(clip(n), clip(v), /container/.test(v) ? CT_C : /oom/.test(v) ? NO_C : SLATE, !!step && ["ps", "throttle", "oom", "alloc", "run"].includes(step.kind))))];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "clone":
        return { out: "clone()", back: `PID ${d.hostPid}` };
      case "kill":
        return { out: `kill(${d.pid})`, back: String(d.err) };
      case "mount":
        return { out: "mount()", back: Number(d.ok) ? k("wire.mounted") : String(d.err) };
      case "run":
        return { out: k("wire.ran", { ms: d.ran }) };
      case "throttle":
        return { out: k("wire.throttled", { ms: d.wait }) };
      case "alloc":
        return { out: `+64 MiB → ${d.total} MiB` };
      case "oom":
        return { out: "SIGKILL" };
      default:
        return null;
    }
  })();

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
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s) === x))}
      rows={[
        { label: k("row.scen"), value: k(`scenName.${scen}`) },
        { label: k("row.mech"), value: k(`mech.${scen}`) },
        { label: k("row.result"), value: st.outcome === null ? "…" : k(`outcome.${st.outcome}`), tone: st.outcome === null ? undefined : st.outcome === "escaped" || st.outcome === "killed" ? NO_C : OK_C },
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
          <div className="text-[13px] text-ink">{k("scenLabel")}</div>
          <Segmented
            label={k("scenLabel")}
            value={scen}
            onChange={(v) => {
              setScen(v as CtScen);
              setFlag(scenDefault(v as CtScen));
            }}
            options={CT_SCENS.map((v) => ({ value: v, label: k(`scenName.${v}`) }))}
          />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k(`flag.label.${scen}`)}</div>
          <Segmented
            label={k(`flag.label.${scen}`)}
            value={flag ? "1" : "0"}
            onChange={(v) => setFlag(v === "1")}
            options={[
              { value: "0", label: k(`flag.off.${scen}`) },
              { value: "1", label: k(`flag.on.${scen}`) },
            ]}
          />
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
            <RichText text={k(`real.${scen}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: Linux and Windows, kept apart ---------------------------------------------------------------
  const ROWS = ["view", "limits", "files", "net", "priv", "stronger"] as const;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold">{k("col.job")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.linux")}</th>
              <th className="py-0.5 font-semibold">{k("col.windows")}</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r} className="border-t border-hair text-ink">
                <td className="py-0.5 pr-2">{k(`cmp.${r}.job`)}</td>
                <td className="py-0.5 pr-2">{k(`cmp.${r}.linux`)}</td>
                <td className="py-0.5">{k(`cmp.${r}.windows`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">
        <RichText text={k("cardCNote")} />
      </p>
    </SheetCard>
  );

  // ---- Detail A: one picture per scenario, from the engine's numbers ----------------------------------------
  const periodsDone = run.filter((s, i) => i <= run.indexOf(step as CtStep) && (s.kind === "run" || s.kind === "throttle"));
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k(`detail.${scen}`).toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        {scen === "isolate" ? (
          /* Two separate lists: the rows are not pairs, so they are not put side by side in one table. */
          <div className="grid grid-cols-2 gap-3 text-[11.5px]">
            {(
              [
                ["inside", st.inside, CT_C],
                ["host", st.host, undefined],
              ] as const
            ).map(([side, list, c]) => (
              <ul key={side} aria-label={k(`col.${side}`)} className="space-y-0.5">
                <li className="font-semibold text-ink-soft">{k(`col.${side}`)}</li>
                {list.map(([n, v], i) => (
                  <li key={i} className="font-mono" style={{ color: /host's disk/.test(v) ? NO_C : c }}>
                    {n} {v}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        ) : scen === "cpu" ? (
          <div aria-label={k(`detail.${scen}`)}>
            <div className="flex h-5 w-full overflow-hidden rounded border border-hair">
              {Array.from({ length: PERIODS }, (_, p) => {
                const ran = periodsDone.find((s) => s.kind === "run" && s.data.period === p + 1);
                const thr = periodsDone.find((s) => s.kind === "throttle" && s.data.period === p + 1);
                const ranMs = ran ? Number(ran.data.ran) : 0;
                const thrMs = thr ? Number(thr.data.wait) : 0;
                const per = CPU_MAX.period / 1000;
                return (
                  <div key={p} className="flex border-r border-hair last:border-r-0" style={{ width: `${100 / PERIODS}%` }}>
                    <div style={{ width: `${(100 * ranMs) / per}%`, background: CT_C }} title={`${ranMs} ms`} />
                    <div style={{ width: `${(100 * thrMs) / per}%`, background: "repeating-linear-gradient(45deg, #d97706 0 4px, transparent 4px 8px)" }} title={`${thrMs} ms`} />
                  </div>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-ink-soft">{k("cpuBar", { used: st.usedMs, wall: st.wallMs, thr: st.throttledMs })}</p>
          </div>
        ) : (
          <div aria-label={k(`detail.${scen}`)}>
            <div className="relative h-5 w-full overflow-hidden rounded border border-hair">
              <div className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, (100 * st.memMiB) / 256)}%`, background: st.outcome === "killed" ? NO_C : CT_C }} />
              {flag && <div className="absolute inset-y-0 border-l-2 border-dashed" style={{ left: `${(100 * MEM_MAX_MIB) / 256}%`, borderColor: NO_C }} />}
            </div>
            <p className="mt-1 text-[11px] text-ink-soft">{k(flag ? "memBar.on" : "memBar.off", { mem: st.memMiB, max: MEM_MAX_MIB })}</p>
          </div>
        )}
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
        lessonTo="/topic/m14-containers"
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

/** The safe default for each scenario: not privileged; the cgroup limits set. */
function scenDefault(s: CtScen | null): boolean {
  return s === "cpu" || s === "memory";
}
