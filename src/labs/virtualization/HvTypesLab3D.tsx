import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { HV, HVS, runHvTypes, type HvAt, type HvId, type HvStep } from "@/simulations/virtualization/hvtypes";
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
export const PHASES = ["ask", "down", "disk", "back"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(hv: HvId, s: HvStep | null): Phase {
  if (!s || s.kind === "start") return "ask";
  if (s.kind === "done") return "back";
  const hops = HV[hv].hops;
  const diskAt = hops.findIndex((h) => h.at === "disk");
  const i = s.state.hop;
  return i === 0 ? "ask" : i < diskAt ? "down" : i === diskAt ? "disk" : "back";
}
export function flowOf(s: HvStep | null): AccessFlow {
  if (!s || s.kind !== "hop") return null;
  return s.state.at === "disk" ? "decide" : "request";
}

const SLATE = "#475569";
const AT_C: Record<HvAt, string> = { guest: "#2563eb", hyp: "#d97706", hostK: "#7c3aed", hostU: "#db2777", disk: "#059669" };
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
const clip = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** The layers of each design, top to bottom; cells in one row sit side by side. */
const STACK: Record<HvId, Array<Array<{ at: HvAt; key: string }>>> = {
  hyperv: [[{ at: "guest", key: "guestChild" }, { at: "hostK", key: "rootPart" }], [{ at: "hyp", key: "hyperv" }], [{ at: "disk", key: "hw" }]],
  esxi: [[{ at: "guest", key: "guest" }], [{ at: "hyp", key: "vmkernel" }], [{ at: "disk", key: "hw" }]],
  kvm: [[{ at: "guest", key: "guestQemu" }], [{ at: "hostU", key: "qemu" }], [{ at: "hyp", key: "kvmko" }, { at: "hostK", key: "linux" }], [{ at: "disk", key: "hw" }]],
  vbox: [[{ at: "guest", key: "guest" }], [{ at: "hostU", key: "vboxProc" }], [{ at: "hostK", key: "hostOs" }, { at: "hyp", key: "vboxDrv" }], [{ at: "disk", key: "hw" }]],
};

/** Hypervisor types lab (Module 14): one guest disk read through Hyper-V, ESXi, KVM and VirtualBox. */
export default function HvTypesLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ht.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [hv, setHv] = useState<HvId>(() => (HVS.includes(params.get("hv") as HvId) ? (params.get("hv") as HvId) : "hyperv"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const def = HV[hv];

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runHvTypes(hv), [hv]);
  const steps = useMemo<Array<HvStep | null>>(() => [null, ...run], [run]);
  const runKey = `ht:${hv}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = Number.isInteger(n) && n > 0 && n < steps.length ? n : at ? steps.findIndex((s) => s?.kind === "hop" && s.data.id === at) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? run[0].state;
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const phase = phaseOf(hv, step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const hop = st.hop >= 0 && step?.kind === "hop" ? def.hops[st.hop] : null;

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = !step ? "intro" : step.kind === "start" ? `start.${hv}` : step.kind === "done" ? `done.${hv}` : `hop.${hv}.${d.id}`;
  const vars: Record<string, string | number> = { ...d };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = hop ? AT_C[hop.at] : step?.kind === "done" ? AT_C.disk : SLATE;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false): AccessTile => ({ top, sub, color: c, state: "line", hot });
  const guestHop = def.hops[0];
  const gotData = step?.kind === "done" || (hop?.at === "guest" && st.hop > 0);
  const cred: AccessTile[] = [
    { top: k("guestHead"), sub: "", color: AT_C.guest, state: "ok", hot: false },
    ...pad([
      line(k("driver"), clip(guestHop.who), AT_C.guest, hop?.at === "guest"),
      line(k("wants"), k("oneBlock"), AT_C.guest, false),
      line(k("status"), gotData ? k("gotData") : st.hop >= 0 ? k("waiting") : "…", gotData ? AT_C.disk : SLATE, gotData),
    ]),
  ];
  const check: AccessTile[] = [
    { top: k("cpuHead"), sub: "", color: AT_C.hyp, state: "ok", hot: false },
    ...pad([
      { ...line(k("runsNow"), hop ? clip(hop.who) : "…", hop ? AT_C[hop.at] : SLATE, !!hop), state: hop ? ("ok" as const) : ("line" as const) },
      line(k("modeNow"), hop ? k(`mode.${hop.mode}`) : "…", hop ? AT_C[hop.at] : SLATE, !!hop),
      line(k("exits"), String(st.exits), AT_C.hyp, hop?.at === "hyp" && st.hop < def.hops.length / 2),
      line(k("userSteps"), String(st.userSteps), AT_C.hostU, hop?.at === "hostU"),
    ]),
  ];
  const obj: AccessTile[] = [
    { top: k("hostHead"), sub: "", color: AT_C.hostK, state: "ok", hot: false },
    ...pad([
      line(k("hostOs"), clip(k(`hostName.${hv}`)), AT_C.hostK, false),
      line(k("driversIn"), clip(k(`drivers.${hv}`)), AT_C.hostK, hop?.at === "hostK" || (hv === "esxi" && hop?.at === "hyp")),
      line(k("disk"), k(`file.${hv}`), AT_C.disk, hop?.at === "disk"),
    ]),
  ];
  const tag = hop ? { out: clip(hop.who, 24) } : null;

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
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(hv, s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map(() => false)}
      rows={[
        { label: k("row.type"), value: k(`typeName.${def.type}`) },
        { label: k("row.host"), value: k(`hostName.${hv}`) },
        { label: k("row.count"), value: k("countValue", { exits: st.exits, user: st.userSteps }) },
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
          <div className="text-[13px] text-ink">{k("hvLabel")}</div>
          <div role="radiogroup" aria-label={k("hvLabel")} className="grid grid-cols-2 overflow-hidden rounded-md border border-hair">
            {HVS.map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={v === hv}
                onClick={() => setHv(v)}
                className={`border-hair px-1.5 py-1.5 text-[12px] font-semibold transition-colors [&:nth-child(n+3)]:border-t ${v === hv ? "bg-ink text-panel" : "text-ink hover:bg-hair/40"}`}
              >
                {k(`hvName.${v}`)}
              </button>
            ))}
          </div>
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
            <RichText text={k(`real.${hv}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the four designs side by side, every number from the engine -----------------------------------
  const all = HVS.map((id) => ({ id, end: runHvTypes(id).at(-1)! }));
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold">{k("col.hv")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.type")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.drivers")}</th>
              <th className="py-0.5 pr-2 text-right font-semibold">{k("col.hops")}</th>
              <th className="py-0.5 pr-2 text-right font-semibold">{k("col.exits")}</th>
              <th className="py-0.5 text-right font-semibold">{k("col.user")}</th>
            </tr>
          </thead>
          <tbody>
            {all.map(({ id, end }) => (
              <tr key={id} className="border-t border-hair text-ink" style={{ fontWeight: id === hv ? 700 : 400 }}>
                <td className="py-0.5 pr-2">{k(`hvName.${id}`)}</td>
                <td className="py-0.5 pr-2">{k(`typeName.${HV[id].type}`)}</td>
                <td className="py-0.5 pr-2">{k(`drivers.${id}`)}</td>
                <td className="py-0.5 pr-2 text-right tabular-nums">{end.data.hops}</td>
                <td className="py-0.5 pr-2 text-right tabular-nums">{end.data.exits}</td>
                <td className="py-0.5 text-right tabular-nums">{end.data.user}</td>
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

  // ---- Detail A: the layers of this design, with the one working now lit -------------------------------------
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailTitle").toUpperCase()}</div>
      <div aria-label={k("detailStack")} className="space-y-1 rounded border border-hair bg-panel/85 p-1.5">
        {STACK[hv].map((row, r) => (
          <div key={r} className="flex gap-1">
            {row.map((c) => {
              const on = hop?.at === c.at;
              return (
                <div
                  key={c.key}
                  className="flex-1 rounded border px-1.5 py-0.5 text-center text-[11.5px]"
                  style={{ borderColor: on ? AT_C[c.at] : "var(--hair)", background: on ? `${AT_C[c.at]}22` : "transparent", fontWeight: on ? 700 : 400, color: on ? AT_C[c.at] : undefined }}
                >
                  {k(`stack.${c.key}`)}
                </div>
              );
            })}
          </div>
        ))}
        <p className="text-[11px] text-ink-soft">{hop ? k("detailHop", { n: st.hop + 1, total: def.hops.length, mode: k(`mode.${hop.mode}`) }) : k("detailIdle")}</p>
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
        lessonTo="/topic/m14-type1"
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
