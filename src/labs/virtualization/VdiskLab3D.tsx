import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { fmtSize, KiB, QCOW, qcowSplit, runVdisk, VHDX, vhdxSplit, type VdFormat, type VdLayer, type VdScen, type VdStep } from "@/simulations/virtualization/vdisk";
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
const FORMATS: VdFormat[] = ["qcow2", "vhdx"];
const SCENS: VdScen[] = ["thin", "snapshot"];
export const PHASES = ["create", "write", "read", "result"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: VdStep | null): Phase {
  switch (s?.kind) {
    case "write":
    case "lookup":
    case "allocL2":
    case "alloc":
    case "hit":
    case "cow":
    case "store":
      return "write";
    case "read":
    case "readBase":
    case "readTop":
    case "zeros":
      return "read";
    case "done":
      return "result";
    default:
      return "create";
  }
}
export function flowOf(s: VdStep | null): AccessFlow {
  switch (s?.kind) {
    case "write":
    case "hit":
    case "zeros":
      return "request";
    case "allocL2":
    case "alloc":
    case "cow":
    case "store":
    case "snapshot":
      return "write";
    case "read":
    case "readBase":
    case "readTop":
      return "decide";
    default:
      return null;
  }
}

const SLATE = "#475569";
const NEW_C = "#2563eb";
const OLD_C = "#7c3aed";
const HOST_C = "#d97706";
const OK_C = "#059669";
const pad = (rows: AccessTile[]) => [...rows, ...Array.from({ length: Math.max(0, ACCESS_ROWS - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, ACCESS_ROWS);
const clip = (s: string, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const hex = (n: number) => `0x${n.toString(16)}`;

/** Virtual storage lab (Module 14): how a guest's disk is a file on the host — qcow2 on Linux, VHDX on Windows. */
export default function VdiskLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`vd.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [format, setFormat] = useState<VdFormat>(() => (params.get("format") === "vhdx" ? "vhdx" : "qcow2"));
  const [scen, setScen] = useState<VdScen>(() => (params.get("scen") === "snapshot" ? "snapshot" : "thin"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const q = format === "qcow2";

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runVdisk({ format, scen }), [format, scen]);
  const steps = useMemo<Array<VdStep | null>>(() => [null, ...run], [run]);
  const runKey = `vd:${format}:${scen}`;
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
  const base = st.layers[0];
  const top = st.layers.length > 1 ? st.layers[st.layers.length - 1] : null;

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "create":
      case "hit":
      case "zeros":
      case "snapshot":
      case "readBase":
        return `${step.kind}.${format}`;
      case "alloc":
        return `alloc.${format}${Number(d.child) ? "Child" : ""}`;
      case "done":
        return `done.${scen}.${format}`;
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = {
    ...d,
    kib: Number(d.bytes ?? 0) / KiB,
    sizeText: typeof d.size === "number" ? fmtSize(d.size) : "",
    base: base.name,
    top: top?.name ?? "",
  };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = step?.kind === "cow" || step?.kind === "readBase" ? OLD_C : step?.kind === "zeros" || step?.kind === "done" ? OK_C : phase === "create" ? HOST_C : NEW_C;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (topText: string, sub: string, c: string, hot = false): AccessTile => ({ top: topText, sub, color: c, state: "line", hot });
  const unitOf = (off: number) => (q ? qcowSplit(off).cluster : vhdxSplit(off).block);
  const unitName = (u: number) => (q ? k("unit.cluster", { n: u }) : k("unit.block", { n: u }));
  const holds = (l: VdLayer, u: number) => {
    const w = l.written.filter(([o]) => unitOf(o) === u).map(([, x]) => x);
    return w.length === 0 ? k("copied") : w.length === 1 ? w[0] : `${w[0]} +${w.length - 1}`;
  };
  const isHotFile = (l: VdLayer) => !!step && (d.file === l.name || st.from === l.name) && ["alloc", "store", "cow", "readBase", "readTop", "read"].includes(step.kind);
  const fileRows: AccessTile[] = (() => {
    if (!top) {
      const rows = [line(base.name, fmtSize(base.size), HOST_C, isHotFile(base))];
      if (q && base.l2.length) rows.push(line(k("l2Tables", { n: base.l2.length }), base.l2.map((x) => hex(x.host)).join(", "), SLATE, step?.kind === "allocL2"));
      base.map.forEach((m) => rows.push(line(unitName(m.unit), clip(`${hex(m.host)} · ${holds(base, m.unit)}`), NEW_C, step?.kind !== "zeros" && Number(d.unit) === m.unit && ["alloc", "hit", "store"].includes(step?.kind ?? ""))));
      return rows;
    }
    const rows = [line(clip(`${base.name}`, 20), k("readOnly", { n: base.map.length }), OLD_C, step?.kind === "readBase" || step?.kind === "cow")];
    rows.push(line(clip(top.name, 20), q ? fmtSize(top.size) : k("childNew"), NEW_C, isHotFile(top)));
    if (q && top.l2.length) rows.push(line(k("l2Tables", { n: top.l2.length }), top.l2.map((x) => hex(x.host)).join(", "), SLATE, step?.kind === "allocL2"));
    top.map.forEach((m) => rows.push(line(unitName(m.unit), clip(`${hex(m.host)} · ${holds(top, m.unit)}`), NEW_C, ["alloc", "store", "cow", "readTop"].includes(step?.kind ?? ""))));
    return rows;
  })();
  const cred: AccessTile[] = [{ top: k("guestHead"), sub: "", color: NEW_C, state: "ok", hot: false }, ...pad(st.guest.map(([n, v]) => line(clip(n, 16), clip(v), v === "zeros" ? OK_C : NEW_C, !!step && ["write", "readBase", "readTop", "read", "zeros"].includes(step.kind))))];
  const check: AccessTile[] = [
    { top: k(`checkHead.${format}`), sub: "", color: HOST_C, state: "ok", hot: false },
    ...pad(st.lookup.map(([n, v]) => ({ ...line(clip(n, 16), v, HOST_C, true), state: "ok" as const }))),
  ];
  const obj: AccessTile[] = [{ top: k("fileHead"), sub: "", color: "#334155", state: "ok", hot: false }, ...pad(fileRows)];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "write":
        return { out: k("wire.write", { off: d.off }) };
      case "hit":
        return { out: k("wire.hit") };
      case "allocL2":
        return { out: k("wire.l2", { host: d.host }) };
      case "alloc":
        return { out: k("wire.alloc", { host: d.host }) };
      case "cow":
        return { out: k("wire.cow", { kib: vars.kib }) };
      case "store":
        return { out: `4 KiB → ${d.host}` };
      case "zeros":
        return { out: k("wire.zeros") };
      case "read":
      case "readBase":
      case "readTop":
        return { out: `read ${d.off}`, back: clip(String(d.what), 20) };
      case "snapshot":
        return { out: clip(String(d.top), 22) };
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
        { label: k("row.format"), value: k(`formatName.${format}`) },
        { label: k("row.files"), value: st.layers.map((l) => l.name).join(" ← ") },
        { label: k("row.from"), value: st.from ?? (step?.kind === "zeros" ? k("noFile") : "…"), tone: st.from === base.name && top ? OLD_C : st.from ? NEW_C : undefined },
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
          <div className="text-[13px] text-ink">{k("formatLabel")}</div>
          <Segmented label={k("formatLabel")} value={format} onChange={(v) => setFormat(v as VdFormat)} options={FORMATS.map((v) => ({ value: v, label: k(`formatName.${v}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("scenLabel")}</div>
          <Segmented label={k("scenLabel")} value={scen} onChange={(v) => setScen(v as VdScen)} options={SCENS.map((v) => ({ value: v, label: k(`scenName.${v}`) }))} />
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
            <RichText text={k(`real.${format}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: Linux and Windows, kept apart ---------------------------------------------------------------
  const ROWS = ["format", "who", "map", "unit", "snap", "partial", "tool"] as const;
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
      <p className="mt-1 text-[11px] text-ink-soft">
        <RichText text={k("cardCNote")} />
      </p>
    </SheetCard>
  );

  // ---- Detail A: the guest offset split as the format splits it, and the chain of files ---------------------
  const off = st.lookup.length ? Number(st.lookup[0][1]) : null;
  const fields = (() => {
    if (off === null) return [];
    if (q) {
      const s = qcowSplit(off);
      return [
        { name: k("field.l1"), value: String(s.l1), bits: "29" },
        { name: k("field.l2"), value: String(s.l2), bits: "28–16" },
        { name: k("field.inCluster"), value: hex(s.inCluster), bits: "15–0" },
      ];
    }
    const s = vhdxSplit(off);
    return [
      { name: k("field.bat"), value: String(s.block), bits: "29–25" },
      { name: k("field.inBlock"), value: hex(s.inBlock), bits: "24–0" },
    ];
  })();
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailTitle").toUpperCase()}</div>
      <div className="space-y-1.5 rounded border border-hair bg-panel/85 p-1.5">
        {off !== null ? (
          <div aria-label={k("detailSplit")}>
            <div className="mb-0.5 font-mono text-[11.5px]">
              {k("detailOff")} {hex(off)}
            </div>
            <div className="flex w-full overflow-hidden rounded border border-hair text-center text-[11px]">
              {fields.map((f, i) => (
                <div key={f.name} className="flex-1 border-r border-hair px-1 py-0.5 last:border-r-0" style={{ background: i === fields.length - 1 ? "transparent" : `${HOST_C}22` }}>
                  <div className="text-ink-soft">
                    {f.name} <span className="font-mono">[{f.bits}]</span>
                  </div>
                  <div className="font-mono font-semibold">{f.value}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-[11.5px] text-ink-soft">{k(q ? "detailIdle.qcow2" : "detailIdle.vhdx", { c: QCOW.cluster / KiB, b: VHDX.block / KiB / KiB })}</p>
        )}
        <ol aria-label={k("detailChain")} className="flex flex-wrap items-center gap-1 text-[11.5px]">
          <li className="text-ink-soft">{k("detailChain")}:</li>
          {[...st.layers].reverse().map((l, i) => (
            <li key={l.name} className="flex items-center gap-1">
              {i > 0 && <span className="text-ink-soft">→</span>}
              <span className="rounded border px-1 font-mono" style={{ borderColor: st.from === l.name ? OK_C : "var(--hair)", color: st.from === l.name ? OK_C : undefined, fontWeight: st.from === l.name ? 700 : 400 }}>
                {l.name}
              </span>
            </li>
          ))}
          {step?.kind === "zeros" && (
            <li className="flex items-center gap-1">
              <span className="text-ink-soft">→</span>
              <span className="rounded border px-1 font-mono font-bold" style={{ borderColor: OK_C, color: OK_C }}>
                {k("zerosChip")}
              </span>
            </li>
          )}
        </ol>
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: AccessPartId[] = ["ram", "cred", "cpu", "check", "ssd", "obj"];
  const partName = (x: AccessPartId) => k(x === "cpu" || x === "check" ? `callout.${x}.${format}` : `callout.${x}`);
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
          about: Object.fromEntries(PARTS.map((x) => [x, k(x === "cpu" || x === "check" ? `aboutPart.${x}.${format}` : `aboutPart.${x}`)])),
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
        lessonTo="/topic/m14-virtual-storage"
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
