import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  BM_REGS,
  BUF_ADDR,
  DRIVE_US,
  IO_LIMITS,
  IO_MODES,
  LBA,
  REG_PORT,
  SECTOR_BYTES,
  TASK_REGS,
  hex8,
  ioTotals,
  runIo,
  type IoMode,
  type IoState,
  type IoStep,
  type RegId,
  type SegKind,
} from "@/simulations/io/methods";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { IoPc3D, type IoFlow, type IoPartId } from "@/visualizations/three/IoPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1400;
export const PHASES = ["ask", "wait", "move", "done"] as const;
type Phase = (typeof PHASES)[number];

export function phaseOf(s: IoStep | null): Phase {
  if (!s || s.kind === "request" || s.kind === "command") return "ask";
  if (s.kind === "spin" || s.kind === "ready" || s.kind === "work") return "wait";
  if (s.kind === "complete" || s.kind === "result") return "done";
  return "move";
}

/** Colours: blue = the driver's commands, red = busy-waiting, amber = the CPU copying, purple = an interrupt,
 *  teal = DMA, green = the other program, slate = the drive working. */
export const KIND_COLOR: Record<SegKind, string> = {
  cmd: "#2563eb",
  spin: "#dc2626",
  copy: "#d97706",
  irq: "#7c3aed",
  other: "#16a34a",
  work: "#64748b",
  pio: "#d97706",
  dma: "#0d9488",
};
const SLATE = "#475569";

export function stepColor(s: IoStep | null): string {
  if (!s) return SLATE;
  switch (s.kind) {
    case "command":
      return KIND_COLOR.cmd;
    case "spin":
      return KIND_COLOR.spin;
    case "ready":
    case "copy":
      return KIND_COLOR.copy;
    case "work":
      return KIND_COLOR.work;
    case "irq":
      return KIND_COLOR.irq;
    case "dmaMove":
      return KIND_COLOR.dma;
    default:
      return SLATE;
  }
}

/** What the core runs in this step: the read (its colour), the other program (green), or nothing. */
export function cpuColorOf(s: IoStep | null): string | null {
  if (!s || s.kind === "result") return null;
  if (s.cpu === "other") return KIND_COLOR.other;
  if (s.kind === "ready") return KIND_COLOR.spin;
  return stepColor(s);
}

export function flowOf(s: IoStep | null): IoFlow {
  if (!s) return null;
  switch (s.kind) {
    case "request":
    case "complete":
      return "cpu";
    case "command":
      return "cmd";
    case "spin":
      return "spin";
    case "ready":
      return "ready";
    case "work":
      return "work";
    case "irq":
      return "irq";
    case "copy":
      return "copy";
    case "dmaMove":
      return "dma";
    default:
      return null;
  }
}

const REG_ORDER: RegId[] = [...BM_REGS, ...TASK_REGS];
const statusBits = (v: string) => {
  const n = parseInt(v, 16);
  if (!Number.isFinite(n)) return "";
  const out: string[] = [];
  if (n & 0x80) out.push("BSY");
  else {
    if (n & 0x40) out.push("DRDY");
    if (n & 0x08) out.push("DRQ");
    if (n & 0x01) out.push("ERR");
  }
  return out.join(" ");
};
const us = (ns: number) => (ns / 1000).toLocaleString("en", { maximumFractionDigits: 2 });

/** I/O methods lab (Module 11): one IDE disk read by polling, by interrupts and by DMA. */
export default function IoLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`iom.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<IoMode>(() => IO_MODES.find((m) => m === params.get("mode")) ?? "interrupt");
  const [sectors, setSectors] = useState(() => {
    const n = Number(params.get("sectors"));
    return Number.isInteger(n) && n >= 1 && n <= IO_LIMITS.sectors ? n : 4;
  });
  const [driveUs, setDriveUs] = useState<number>(() => {
    const n = Number(params.get("drive"));
    return (DRIVE_US as readonly number[]).includes(n) ? n : 60;
  });
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const run = useMemo(() => runIo({ mode, sectors, driveUs }), [mode, sectors, driveUs]);
  const steps = useMemo<Array<IoStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${mode}:${sectors}:${driveUs}`);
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
  const end = run[run.length - 1].state;
  const empty: IoState = {
    t: 0,
    cpuIo: 0,
    cpuOther: 0,
    sectorsDone: 0,
    buffer: Array.from({ length: sectors }, () => false),
    driveBuf: null,
    statusReads: 0,
    regAccesses: 0,
    irqs: 0,
    status: 0x40,
    intrq: false,
    regs: {},
    bm: { start: false, irq: false },
    segs: [],
  };
  const st = step?.state ?? empty;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const color = stepColor(step);

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const vars = {
    ...d,
    n: sectors,
    bytes: sectors * SECTOR_BYTES,
    buf: hex8(BUF_ADDR),
    s: step?.sector ?? "",
    us: step ? us(step.ns) : "",
    t: us(end.t),
    io: us(end.cpuIo),
    other: us(end.cpuOther),
    driveUs,
    lba: LBA,
  };
  const text = (() => {
    if (!step) return { title: k(`mode.${mode}`), body: [k(`about.${mode}`)] };
    let key: string = step.kind;
    if (step.kind === "command" || step.kind === "complete") key = `${step.kind}.${mode}`;
    if (step.kind === "work") key = `work.${mode}`;
    if (step.kind === "irq") key = `irq.${mode === "dma" ? "dma" : "pio"}`;
    if (step.kind === "copy") key = `copy.${mode}`;
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, vars)] };
  })();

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
        { label: k("row.time"), value: `${us(st.t)} µs` },
        { label: k("row.cpu"), value: k("row.cpuV", { io: us(st.cpuIo), other: us(st.cpuOther) }) },
        { label: k("row.sectors"), value: `${st.sectorsDone} / ${sectors}` },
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

  // The same read with each method, from the engine.
  const compare = IO_MODES.map((m) => ({ m, ...ioTotals({ mode: m, sectors, driveUs }) }));
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("modeLabel")}</div>
          <Segmented label={k("modeLabel")} value={mode} onChange={(m) => setMode(m as IoMode)} options={IO_MODES.map((m) => ({ value: m, label: k(`modeShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${mode}`)} />
          </p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("driveLabel")}</div>
          <Segmented label={k("driveLabel")} value={String(driveUs)} onChange={(v) => setDriveUs(Number(v))} options={DRIVE_US.map((v) => ({ value: String(v), label: `${v} µs` }))} />
          <label htmlFor="iom-sectors" className="flex items-center justify-between gap-2 text-[13px] text-ink">
            {k("sectorsLabel")}
            <select id="iom-sectors" value={sectors} onChange={(e) => setSectors(Number(e.target.value))} className="rounded-md border border-hair bg-panel px-2 py-1 text-[13px] font-semibold text-ink">
              {Array.from({ length: IO_LIMITS.sectors }, (_, i) => i + 1).map((x) => (
                <option key={x} value={x}>
                  {x} ({x * SECTOR_BYTES} B)
                </option>
              ))}
            </select>
          </label>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.total")}</th>
              <th className={th}>{k("col.cpu")}</th>
              <th className={th}>{k("col.free")}</th>
              <th className="py-0.5 font-semibold">{k("col.irqs")}</th>
            </tr>
          </thead>
          <tbody>
            {compare.map((c) => (
              <tr key={c.m} className={`border-t border-hair ${c.m === mode ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`modeShort.${c.m}`)}</td>
                <td className="py-0.5 pr-2 tabular-nums">{us(c.t)}</td>
                <td className="py-0.5 pr-2 tabular-nums">{us(c.cpuIo)}</td>
                <td className="py-0.5 pr-2 tabular-nums">{Math.round((100 * c.cpuOther) / c.t)}%</td>
                <td className="py-0.5 tabular-nums">{c.irqs}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">{k("assume")}</p>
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

  // ---- Card C: the time line of the whole read, three lanes, drawn to scale.
  const lanes = ["cpu", "drive", "bus"] as const;
  const total = end.t || 1;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        {lanes.map((lane) => (
          <div key={lane} className="flex items-center gap-2">
            <div className="w-16 shrink-0 text-[11px] text-ink-soft">{k(`lane.${lane}`)}</div>
            <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
              {end.segs
                .filter((s) => s.lane === lane)
                .map((s, i) => (
                  <div
                    key={i}
                    className="absolute top-0 h-full"
                    style={{
                      left: `${(100 * s.from) / total}%`,
                      width: `${Math.max(0.15, (100 * (s.to - s.from)) / total)}%`,
                      background: KIND_COLOR[s.kind],
                      opacity: s.from < st.t ? 1 : 0.18,
                    }}
                  />
                ))}
              <div className="absolute -top-0.5 h-5 w-0.5 bg-ink" style={{ left: `${(100 * st.t) / total}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        {(["cmd", "spin", "copy", "irq", "other", "work", "dma"] as SegKind[]).map((x) => (
          <span key={x} className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: KIND_COLOR[x] }} />
            {k(`seg.${x}`)}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[11.5px] text-ink-soft">{k("cardCCaption", { t: us(end.t) })}</p>
    </SheetCard>
  );

  // ---- Detail A: the register accesses of this step, and the status register's bits.
  const accesses = step?.access ?? [];
  const statusNow = st.regs.cmdStatus && accesses.some((a) => a.reg === "cmdStatus" && a.dir === "in") ? st.regs.cmdStatus : `0x${st.status.toString(16).toUpperCase().padStart(2, "0")}`;
  const sv = parseInt(statusNow, 16);
  const bits: Array<[string, number]> = [
    ["BSY", 0x80],
    ["DRDY", 0x40],
    ["DRQ", 0x08],
    ["ERR", 0x01],
  ];
  const detail = (
    <div className="max-w-[560px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="flex flex-wrap gap-2 rounded border border-hair bg-panel/85 p-1.5">
        <div className="min-w-[230px] flex-1">
          <div className="mb-0.5 text-[10.5px] font-semibold text-ink-soft">{k("d.accesses", { n: accesses.reduce((a, x) => a + (x.times ?? 1), 0) })}</div>
          {accesses.length === 0 && <div className="text-[11px] text-ink-soft">{k("d.none")}</div>}
          {accesses.map((a, i) => (
            <div key={i} className="flex gap-2 font-mono text-[10.5px] tabular-nums">
              <span className="w-7 text-ink-soft">{a.dir === "out" ? "out" : "in"}</span>
              <span className="w-12">{REG_PORT[a.reg]}</span>
              <span className="w-24 truncate text-ink-soft">{k(`reg.${a.reg}`)}</span>
              <span className="font-semibold">
                {a.dir === "out" ? "← " : "→ "}
                {a.value}
                {a.times && a.times > 1 ? ` ×${a.times}` : ""}
              </span>
            </div>
          ))}
        </div>
        <div className="w-[150px]">
          <div className="mb-0.5 text-[10.5px] font-semibold text-ink-soft">{k("d.status", { v: statusNow })}</div>
          <div className="grid grid-cols-4 gap-0.5">
            {bits.map(([name, m]) => {
              const on = (sv & 0x80 ? m === 0x80 : true) && (sv & m) !== 0;
              return (
                <div key={name} className={`rounded px-0.5 py-0.5 text-center text-[10px] font-semibold ${on ? "text-white" : "text-ink-soft"}`} style={{ background: on ? color : "var(--hair, #cbd5e1)" }}>
                  {name}
                </div>
              );
            })}
          </div>
          <div className="mt-1 text-[10.5px] leading-snug text-ink-soft">{k("d.line", { irq: step?.kind === "irq" ? k("d.cleared") : st.intrq ? k("d.up") : k("d.down"), bm: st.bm.start ? k("d.bmOn") : k("d.bmOff") })}</div>
        </div>
      </div>
    </div>
  );

  // ---- The machine.
  const hotRegs = new Set(accesses.map((a) => a.reg));
  const regs = REG_ORDER.map((r) => {
    const v = st.regs[r];
    let sub = v ?? "—";
    // The command register is write-only: reading the same port gives the status register.
    if (r === "cmdStatus" && v) {
      const now = `0x${st.status.toString(16).toUpperCase().padStart(2, "0")}`;
      sub = step?.kind === "command" ? `← ${v} cmd` : `${now} ${statusBits(now)}`;
    }
    if (r === "data") sub = hotRegs.has("data") ? "×256 in" : "—";
    return { top: `${REG_PORT[r]} ${k(`regShort.${r}`)}`, sub, hot: hotRegs.has(r) };
  });
  const p1 = (() => {
    if (!step || step.kind === "request") return k("p1.call");
    if (step.kind === "result") return k("p1.running");
    if (step.kind === "complete") return k("p1.woken");
    if (mode === "polling") return k("p1.polling");
    return k("p1.sleeping");
  })();
  const rows = [
    { id: "p1", top: k("rowP1"), sub: p1, hot: !!step && (step.kind === "request" || step.kind === "complete") },
    { id: "p2", top: k("rowP2"), sub: step?.cpu === "other" ? k("p2.running") : k("p2.ready"), hot: step?.cpu === "other" },
    { id: "idt", top: k("rowIdt"), sub: k("idtV"), hot: step?.kind === "irq" },
    { id: "prd", top: `PRD @ ${hex8(0x0020_0000)}`, sub: mode === "dma" ? `${hex8(BUF_ADDR)} · ${sectors * SECTOR_BYTES} B · end` : k("prdUnused"), hot: step?.kind === "command" && mode === "dma" },
  ];
  const buffer = st.buffer.map((full, i) => ({
    top: k("sectorN", { i }),
    sub: `+0x${(i * SECTOR_BYTES).toString(16).toUpperCase()}`,
    full,
    hot: (step?.kind === "copy" || step?.kind === "dmaMove") && step.sector === i,
  }));
  const flow = flowOf(step);
  const rowOf = step?.kind === "request" || step?.kind === "complete" ? "p1" : null;
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "command":
        return { out: k("wire.cmd", { n: accesses.length, c: String(d.command) }) };
      case "spin":
        return { out: k("wire.spin"), back: `0x80 BSY ×${d.reads}` };
      case "ready":
        return { out: k("wire.spin"), back: "0x48 DRQ" };
      case "irq":
        return { out: "IRQ 14" };
      case "copy":
        return { out: k("wire.copy", { s: step.sector ?? "" }) };
      case "dmaMove":
        return { out: k("wire.dma", { s: step.sector ?? "" }) };
      case "work":
        return { out: k("wire.work", { s: step.sector ?? "" }) };
      default:
        return null;
    }
  })();

  const PARTS: IoPartId[] = ["core", "io", "dmi", "chipset", "cable", "dctrl", "dbuf", "drive", "regplate", "imc", "bus", "ram", "kmem", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <IoPc3D
        stepKey={`${mode}:${sectors}:${driveUs}:${idx}`}
        flow={flow}
        color={color}
        cpuColor={cpuColorOf(step)}
        regs={regs}
        rows={rows}
        buffer={buffer}
        driveBuf={st.driveBuf !== null}
        irqLine={step?.kind === "irq"}
        sector={step?.kind === "copy" || step?.kind === "dmaMove" ? step.sector : null}
        row={rowOf}
        flowTag={tag}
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
        lessonTo="/topic/m11-dma"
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
