import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { DIRTY_RATES, LIMIT_MS, LINK_MIBS, RAM_MIB, runVmLife, type VlOs, type VlScen, type VlStep, type VlVmState } from "@/simulations/virtualization/vmlife";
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
const OSES: VlOs[] = ["linux", "windows"];
const SCENS: VlScen[] = ["lifecycle", "migrate"];
export const PHASES = ["prepare", "work", "switch", "result"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: VlStep | null): Phase {
  switch (s?.kind) {
    case "suspend":
    case "resume":
    case "round":
    case "check":
      return "work";
    case "save":
    case "restore":
    case "pause":
    case "last":
    case "switch":
    case "postcopy":
    case "pull":
    case "giveup":
      return "switch";
    case "shutdown":
    case "done":
      return "result";
    default:
      return "prepare";
  }
}
export function flowOf(s: VlStep | null): AccessFlow {
  switch (s?.kind) {
    case "start":
    case "suspend":
    case "resume":
    case "shutdown":
    case "check":
    case "pause":
      return "request";
    case "save":
    case "round":
    case "last":
    case "postcopy":
    case "pull":
      return "write";
    case "restore":
      return "decide";
    default:
      return null;
  }
}

const SLATE = "#475569";
const RUN_C = "#059669";
const PAUSE_C = "#d97706";
const SAVE_C = "#7c3aed";
const OFF_C = "#64748b";
const NET_C = "#2563eb";
const BAD_C = "#dc2626";
const STATE_C: Record<VlVmState, string> = { none: OFF_C, off: OFF_C, running: RUN_C, paused: PAUSE_C, saved: SAVE_C };
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);

/** Virtual machines lab (Module 14): the VM lifecycle, and live migration by pre-copy (or post-copy). */
export default function VmLifeLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`vl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<VlOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [scen, setScen] = useState<VlScen>(() => (params.get("scen") === "migrate" ? "migrate" : "lifecycle"));
  const [dirty, setDirty] = useState<number>(() => (Number(params.get("dirty")) === 1200 ? 1200 : 200));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const device = scen === "migrate" ? "nic" : "ssd";

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runVmLife({ os, scen, dirty }), [os, scen, dirty]);
  const steps = useMemo<Array<VlStep | null>>(() => [null, ...run], [run]);
  const runKey = `vl:${os}:${scen}:${dirty}`;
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
  const phaseNames = PHASES.map((x) => k(`phase.${scen}.${x}`));
  const stName = (s: VlVmState) => k(`state.${os}.${s}`);

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return `intro.${scen}`;
    switch (step.kind) {
      case "done":
        return scen === "lifecycle" ? `done.lifecycle.${os}` : `done.${d.mode}`;
      case "check":
        return `check.${Number(d.ok) ? "ok" : "no"}`;
      case "giveup":
      case "postcopy":
      case "pull":
      case "last":
      case "round":
      case "begin":
      case "switch":
        return step.kind;
      default:
        return `${step.kind}.${os}`;
    }
  })();
  const vars: Record<string, string | number> = { ...d, ram: RAM_MIB, link: LINK_MIBS, limit: LIMIT_MS, dirty, nPlus: Number(d.n ?? 0) + 1 };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = step?.kind === "giveup" ? BAD_C : step?.kind === "done" ? RUN_C : scen === "migrate" ? (st.a.state === "paused" ? PAUSE_C : NET_C) : STATE_C[st.a.state];

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false): AccessTile => ({ top, sub, color: c, state: "line", hot });
  const ramText = (m: number) => (m ? `${m} MiB` : k("none"));
  const hostRows = (h: { state: VlVmState; ram: number }, hot: boolean): AccessTile[] => [
    { ...line(k("vmState"), h.state === "none" ? k("noVm") : stName(h.state), STATE_C[h.state], hot), state: h.state === "none" ? ("line" as const) : ("ok" as const) },
    line(k("ramHeld"), ramText(h.ram), STATE_C[h.state], hot),
  ];
  const lifeHot = !!step && ["start", "suspend", "resume", "save", "restore", "shutdown", "define"].includes(step.kind);
  const credRows: AccessTile[] =
    scen === "lifecycle"
      ? [...hostRows(st.a, lifeHot), line(k("process"), st.a.state === "running" || st.a.state === "paused" ? k(`proc.${os}`) : k("none"), SLATE, step?.kind === "start" || step?.kind === "restore")]
      : [...hostRows(st.a, step?.kind === "pause" || step?.kind === "switch" || step?.kind === "postcopy"), line(k("where"), st.where === "A" ? k("hostA") : k("hostB"), NET_C, step?.kind === "switch" || step?.kind === "postcopy")];
  const cred: AccessTile[] = [{ top: k(scen === "lifecycle" ? "vmHead" : "aHead"), sub: "", color: STATE_C[st.a.state], state: "ok", hot: false }, ...pad(credRows)];
  const roundRows: AccessTile[] = st.rounds.slice(-3).map((r) => ({
    ...line(k("roundN", { n: r.n }), `${r.sent} MiB · ${r.secs} s`, NET_C, step?.kind === "round" && Number(d.n) === r.n),
    state: "ok" as const,
  }));
  const checkRows: AccessTile[] =
    scen === "lifecycle"
      ? [{ ...line(k("lastCmd"), step && step.kind !== "done" ? k(`cmd.${os}.${step.kind}`) : "…", PAUSE_C, lifeHot), state: "ok" as const }]
      : [...roundRows, line(k("leftLabel"), `${st.left} MiB`, st.left / LINK_MIBS * 1000 <= LIMIT_MS ? RUN_C : PAUSE_C, step?.kind === "check"), ...(st.downtimeMs !== null ? [line(k("downtime"), `${st.downtimeMs} ms`, RUN_C, step?.kind === "last")] : [])];
  const check: AccessTile[] = [{ top: k(`checkHead.${scen}.${os}`), sub: "", color: PAUSE_C, state: "ok", hot: false }, ...pad(checkRows)];
  const objRows: AccessTile[] =
    scen === "lifecycle"
      ? [line(k("stateFile"), st.file ? `${k(`file.${os}`)} · ≤ ${st.file} MiB` : k("none"), SAVE_C, step?.kind === "save" || step?.kind === "restore")]
      : hostRows(st.b, step?.kind === "round" || step?.kind === "switch" || step?.kind === "pull" || step?.kind === "postcopy");
  const obj: AccessTile[] = [{ top: k(scen === "lifecycle" ? "ssdHead" : "bHead"), sub: "", color: scen === "lifecycle" ? SAVE_C : NET_C, state: "ok", hot: false }, ...pad(objRows)];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "save":
        return { out: k("wire.save") };
      case "restore":
        return { out: k("wire.restore") };
      case "round":
        return { out: `${d.sent} MiB → B` };
      case "last":
        return { out: `${d.mib} MiB + ${k("wire.cpuState")}` };
      case "postcopy":
        return { out: k("wire.cpuState") };
      case "pull":
        return { out: k("wire.pull", { mib: d.mib }) };
      case "check":
        return { out: `${d.ms} ms ${Number(d.ok) ? "≤" : ">"} ${LIMIT_MS} ms` };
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
      tags={PHASES.map((x) => k(`tag.${scen}.${x}`))}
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
      rows={
        scen === "lifecycle"
          ? [
              { label: k("row.state"), value: st.a.state === "none" ? "…" : stName(st.a.state), tone: STATE_C[st.a.state] },
              { label: k("row.ram"), value: ramText(st.a.ram) },
              { label: k("row.file"), value: st.file ? `≤ ${st.file} MiB` : k("none") },
            ]
          : [
              { label: k("row.where"), value: st.where === "A" ? k("hostA") : k("hostB"), tone: st.where === "B" ? RUN_C : undefined },
              { label: k("row.time"), value: `${st.secs} s` },
              { label: k("row.downtime"), value: st.downtimeMs !== null ? `${st.downtimeMs} ms` : "…", tone: st.downtimeMs !== null ? RUN_C : undefined },
            ]
      }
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
          <Segmented label={k("osLabel")} value={os} onChange={(v) => setOs(v as VlOs)} options={OSES.map((v) => ({ value: v, label: k(`osName.${v}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("scenLabel")}</div>
          <Segmented label={k("scenLabel")} value={scen} onChange={(v) => setScen(v as VlScen)} options={SCENS.map((v) => ({ value: v, label: k(`scenName.${v}`) }))} />
        </div>
        {scen === "migrate" && (
          <div className="space-y-2">
            <div className="text-[13px] text-ink">{k("dirtyLabel")}</div>
            <Segmented label={k("dirtyLabel")} value={String(dirty)} onChange={(v) => setDirty(Number(v))} options={DIRTY_RATES.map((v) => ({ value: String(v), label: k(`dirtyName.${v}`) }))} />
          </div>
        )}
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
            <RichText text={k(`real.${scen}.${os}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: Linux and Windows, kept apart ---------------------------------------------------------------
  const ROWS = ["start", "pause", "save", "migrate", "transport", "when", "slow", "storage"] as const;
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
                <td className="py-0.5 pr-2">
                  <RichText text={k(`cmp.${r}.linux`)} />
                </td>
                <td className="py-0.5">
                  <RichText text={k(`cmp.${r}.windows`)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SheetCard>
  );

  // ---- Detail A: the state machine, or the rounds of copying -------------------------------------------------
  const LIFE: VlVmState[] = ["off", "running", "paused", "saved"];
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k(`detailTitle.${scen}`).toUpperCase()}</div>
      <div className="space-y-1.5 rounded border border-hair bg-panel/85 p-1.5">
        {scen === "lifecycle" ? (
          <ol aria-label={k("detailStates")} className="flex flex-wrap items-center gap-1 text-[11.5px]">
            {LIFE.map((s, i) => (
              <li key={s} className="flex items-center gap-1">
                {i > 0 && <span className="text-ink-soft">·</span>}
                <span className="rounded border px-1.5 py-0.5 font-mono" style={{ borderColor: st.a.state === s ? STATE_C[s] : "var(--hair)", color: st.a.state === s ? STATE_C[s] : undefined, fontWeight: st.a.state === s ? 700 : 400 }}>
                  {stName(s)}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div aria-label={k("detailRounds")} className="space-y-0.5">
            {st.rounds.length === 0 && <p className="text-[11.5px] text-ink-soft">{k("detailIdle")}</p>}
            {st.rounds.map((r) => (
              <div key={r.n} className="flex items-center gap-1.5 text-[11px]">
                <span className="w-[54px] shrink-0 text-ink-soft">{k("roundN", { n: r.n })}</span>
                <div className="h-3 flex-1 overflow-hidden rounded-sm border border-hair">
                  <div className="h-full" style={{ width: `${(100 * r.sent) / RAM_MIB}%`, background: NET_C }} />
                </div>
                <span className="w-[136px] shrink-0 whitespace-nowrap text-right font-mono">
                  {r.sent} MiB · {r.secs} s
                </span>
              </div>
            ))}
            {st.downtimeMs !== null && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="w-[54px] shrink-0 font-semibold" style={{ color: PAUSE_C }}>
                  {k("paused")}
                </span>
                <div className="h-3 flex-1 overflow-hidden rounded-sm border border-hair">
                  <div className="h-full" style={{ width: `${Math.max(0.5, (100 * (st.downtimeMs / 1000) * LINK_MIBS) / RAM_MIB)}%`, background: PAUSE_C }} />
                </div>
                <span className="w-[136px] shrink-0 whitespace-nowrap text-right font-mono">{st.downtimeMs} ms</span>
              </div>
            )}
            <p className="text-[11px] text-ink-soft">{k("detailNote", { ram: RAM_MIB, link: LINK_MIBS, dirty, limit: LIMIT_MS })}</p>
          </div>
        )}
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(`callout.${scen}.${x}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <AccessPc3D
        key={device}
        stepKey={`${runKey}:${idx}`}
        flow={flowOf(step)}
        color={color}
        cred={cred}
        check={check}
        obj={obj}
        device={device}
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
          about: Object.fromEntries(PARTS.map((x) => [x, k(`aboutPart.${scen}.${x}`)])),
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
        lessonTo="/topic/m14-virtual-machines"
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
