import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { BLOCKS, LBAS, NAND_US, PAGES, fileOf, runSsd, where, writeAmp, type SsdKind, type SsdStep } from "@/simulations/disk/ssd";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { SsdPc3D, type SsdFlow, type SsdPartId, type SsdTile } from "@/visualizations/three/SsdPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1500;
export const PHASES = ["write", "delete", "clean", "count"] as const;
type Phase = (typeof PHASES)[number];
const WRITE: SsdKind[] = ["start", "cmd", "write", "open"];
const DELETE: SsdKind[] = ["trim", "deleteNoTrim"];
const CLEAN: SsdKind[] = ["gcStart", "copy", "erase"];
export function phaseOf(s: SsdStep | null): Phase {
  if (!s || WRITE.includes(s.kind)) return "write";
  if (DELETE.includes(s.kind)) return "delete";
  if (CLEAN.includes(s.kind)) return "clean";
  return "count";
}
export function flowOf(s: SsdStep | null): SsdFlow {
  switch (s?.kind) {
    case "write":
      return "write";
    case "copy":
      return "copy";
    case "erase":
      return "erase";
    case "trim":
      return "trim";
    case "cmd":
    case "deleteNoTrim":
      return "host";
    case "gcStart":
    case "open":
      return "ctrl";
    default:
      return null;
  }
}

export const FILE_COLOR = { A: "#2563eb", B: "#d97706", C: "#7c3aed" } as const;
const SLATE = "#475569";
const GC_C = "#dc2626";
const OPEN_C = "#059669";
const pageName = (phys: number) => `B${where(phys).b}·${where(phys).p}`;
const ms = (us: number) => (us / 1000).toLocaleString("en", { maximumFractionDigits: 1 });

/** SSD lab (Module 12): inside a flash drive — pages and blocks, the FTL's mapping table, garbage collection, wear levelling and TRIM. */
export default function SsdLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ssd.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [trim, setTrim] = useState(() => params.get("trim") !== "0");
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runSsd(trim), [trim]);
  const other = useMemo(() => runSsd(!trim), [trim]);
  const steps = useMemo<Array<SsdStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `ssd:${trim}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const x = Number(params.get("step"));
    const first = at ? steps.findIndex((s) => s?.kind === at) : Number.isInteger(x) && x > 0 && x < steps.length ? x : -1;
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
  // The block garbage collection is cleaning right now (from its gcStart to its erase).
  const gcVictim = (() => {
    if (!step || !CLEAN.includes(step.kind)) return null;
    for (let i = idx; i > 0; i--) {
      const s = steps[i];
      if (s?.kind === "gcStart") return Number(s.data.victim);
    }
    return null;
  })();

  // ---- Text ------------------------------------------------------------------------------------------------
  const vars: Record<string, string | number> = { ...d, ms: ms(st.t), wa: writeAmp(st).toFixed(2), lbas: LBAS, spare: BLOCKS * PAGES - LBAS };
  const text = (() => {
    if (!step) return { title: k("intro.title"), body: [k("intro.body")] };
    let key: string = step.kind;
    switch (step.kind) {
      case "start":
        key = trim ? "start.trim" : "start.noTrim";
        break;
      case "cmd":
        key = `cmd.${d.label}`;
        break;
      case "write":
        key = d.old ? "write.update" : "write.new";
        break;
      case "copy":
        key = Number(d.live) ? "copy.live" : "copy.dead";
        break;
      case "done":
        key = trim ? "done.trim" : "done.noTrim";
        break;
    }
    return { title: k(`title.${step.kind}`, vars), body: [k(`step.${key}`, vars)] };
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
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(s) === PHASES[i]);
        if (j >= 0) player.seek(j);
      }}
      skipped={PHASES.map((x) => !steps.some((s) => !!s && phaseOf(s) === x))}
      rows={[
        { label: k("row.host"), value: String(st.hostWrites) },
        { label: k("row.nand"), value: String(st.nandWrites), tone: st.nandWrites > st.hostWrites ? "var(--ph3)" : undefined },
        { label: k("row.wa"), value: st.hostWrites ? writeAmp(st).toFixed(2) : "—" },
        { label: k("row.time"), value: `${ms(st.t)} ms` },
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

  // ---- Card B: TRIM switch, speed, the two runs side by side, and what Linux and Windows really do.
  const endOn = (trim ? run : other)[(trim ? run : other).length - 1].state;
  const endOff = (trim ? other : run)[(trim ? other : run).length - 1].state;
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("trimLabel")}</div>
          <Segmented
            label={k("trimLabel")}
            value={trim ? "on" : "off"}
            onChange={(v) => setTrim(v === "on")}
            options={[
              { value: "on", label: k("trim.on") },
              { value: "off", label: k("trim.off") },
            ]}
          />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(trim ? "trimAbout.on" : "trimAbout.off")} />
          </p>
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
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={`${th} ${trim ? "text-ink" : ""}`}>{k("trim.on")}</th>
              <th className={`py-0.5 font-semibold ${trim ? "" : "text-ink"}`}>{k("trim.off")}</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["host", (s: typeof endOn) => String(s.hostWrites)],
                ["nand", (s: typeof endOn) => String(s.nandWrites)],
                ["copies", (s: typeof endOn) => String(s.copies)],
                ["erases", (s: typeof endOn) => String(s.erases)],
                ["wa", (s: typeof endOn) => writeAmp(s).toFixed(2)],
                ["time", (s: typeof endOn) => `${ms(s.t)} ms`],
              ] as const
            ).map(([id, f]) => (
              <tr key={id} className="border-t border-hair text-ink-soft">
                <td className="py-0.5 pr-2">{k(`col.${id}`)}</td>
                <td className={`py-0.5 pr-2 tabular-nums ${trim ? "font-semibold text-ink" : ""}`}>{f(endOn)}</td>
                <td className={`py-0.5 tabular-nums ${trim ? "" : "font-semibold text-ink"}`}>{f(endOff)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">
          <RichText text={k("compareNote", { read: NAND_US.read, program: NAND_US.program, erase: NAND_US.erase / 1000 })} />
        </p>
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as "linux" | "windows")} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
          <p>
            <RichText text={k("real.both")} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: how much the flash has written compared with the computer, and the wear on each block.
  const end = run[run.length - 1].state;
  const maxW = Math.max(1, end.nandWrites);
  const maxE = Math.max(1, ...end.blocks.map((b) => b.erases), ...other[other.length - 1].state.blocks.map((b) => b.erases));
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        {(
          [
            ["host", st.hostWrites, "#2563eb"],
            ["nand", st.nandWrites, "#ea580c"],
          ] as const
        ).map(([id, v, c]) => (
          <div key={id} className="flex items-center gap-2">
            <div className="w-24 shrink-0 text-[11px]">{k(`bar.${id}`)}</div>
            <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
              <div className="absolute left-0 top-0.5 h-3 rounded-[2px]" style={{ width: `${(100 * v) / maxW}%`, background: c }} />
            </div>
            <div className="w-10 shrink-0 text-right text-[11px] tabular-nums text-ink-soft">{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("wear").toUpperCase()}</div>
      <div className="mt-1 flex items-end gap-2" role="img" aria-label={k("wear")}>
        {st.blocks.map((b, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-0.5">
            <div className="flex h-8 w-full items-end rounded-sm bg-hair/40">
              <div className="w-full rounded-[2px]" style={{ height: `${(100 * b.erases) / maxE}%`, background: SLATE }} />
            </div>
            <div className="text-[10.5px] tabular-nums text-ink-soft">{k("wearN", { b: i, n: b.erases })}</div>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k("axis")}</p>
    </SheetCard>
  );

  // ---- Detail A: every block's pages counted — what garbage collection looks at to choose.
  const detailText = (() => {
    if (!step) return k("d.none");
    if (step.kind === "gcStart") return k("d.gc", { victim: d.victim, valid: d.valid });
    if (step.kind === "write") return d.old ? k("d.update", { lba: d.lba, to: d.to, old: d.old }) : k("d.new", { lba: d.lba, to: d.to });
    if (step.kind === "copy") return k("d.copy", { lba: d.lba, from: d.from, to: d.to });
    if (step.kind === "open") return k("d.open", { b: d.b, erases: d.erases });
    if (step.kind === "erase") return k("d.erase", { b: d.b });
    if (step.kind === "trim") return k("d.trim", { from: d.from, to: d.to });
    if (step.kind === "deleteNoTrim") return k("d.noTrim", { from: d.from, to: d.to });
    return k("d.rule");
  })();
  const detail = (
    <div className="max-w-[440px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <table className="text-[11.5px] tabular-nums" aria-label={k("detail")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="pr-3 font-semibold">{k("dcol.block")}</th>
              <th className="pr-3 font-semibold">{k("dcol.valid")}</th>
              <th className="pr-3 font-semibold">{k("dcol.old")}</th>
              <th className="pr-3 font-semibold">{k("dcol.free")}</th>
              <th className="font-semibold">{k("dcol.erases")}</th>
            </tr>
          </thead>
          <tbody>
            {st.blocks.map((b, i) => {
              const n = (s: string) => b.pages.filter((p) => p.state === s).length;
              const mark = i === gcVictim ? GC_C : i === st.open ? OPEN_C : undefined;
              return (
                <tr key={i} className={mark ? "font-semibold" : ""} style={{ color: mark }}>
                  <td className="pr-3">
                    {k("blockN", { b: i })}
                    {i === gcVictim ? ` · ${k("tagGc")}` : i === st.open ? ` · ${k("tagOpen")}` : ""}
                  </td>
                  <td className="pr-3">{n("valid")}</td>
                  <td className="pr-3">{n("invalid")}</td>
                  <td className="pr-3">{n("free")}</td>
                  <td>{b.erases}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-1 text-[11.5px] leading-snug">
          <RichText text={detailText} />
        </p>
      </div>
    </div>
  );

  // ---- The machine.
  const flow = flowOf(step);
  const stepLbas: number[] = (() => {
    if (!step) return [];
    if (step.kind === "write" || step.kind === "copy") return [Number(d.lba)];
    if (step.kind === "trim" || step.kind === "deleteNoTrim") return Array.from({ length: Number(d.to) - Number(d.from) + 1 }, (_, i) => Number(d.from) + i);
    return [];
  })();
  const color = (() => {
    if (!step) return SLATE;
    if (step.kind === "erase" || step.kind === "gcStart") return GC_C;
    if (step.kind === "open") return OPEN_C;
    if (stepLbas.length) return FILE_COLOR[fileOf(stepLbas[0])];
    return SLATE;
  })();
  const blocks = st.blocks.map((b, bi) => {
    const isGc = bi === gcVictim;
    const isOpen = bi === st.open;
    const head: SsdTile = {
      top: k("blockN", { b: bi }),
      sub: isGc ? k("head.gc", { n: b.erases }) : isOpen ? k("head.open", { n: b.erases }) : k("head.erased", { n: b.erases }),
      color: isGc ? GC_C : isOpen ? OPEN_C : SLATE,
      state: "ok",
      hot: !!step && ((step.kind === "erase" && Number(d.b) === bi) || (step.kind === "open" && Number(d.b) === bi) || (step.kind === "gcStart" && isGc)),
    };
    const pages: SsdTile[] = b.pages.map((p, pi) => {
      const phys = bi * PAGES + pi;
      const hot = !!step?.pages.includes(phys);
      if (p.state === "free") return { top: k("page.free"), sub: pageName(phys), color: SLATE, state: "empty", hot };
      const f = fileOf(p.lba!);
      const top = `LBA ${p.lba} · ${f}`;
      if (p.state === "invalid") return { top, sub: k("page.old", { v: p.ver }), color: FILE_COLOR[f], state: "faded", hot };
      const dead = !st.used.includes(p.lba!);
      return { top, sub: k(dead ? "page.dead" : "page.valid", { v: p.ver }), color: FILE_COLOR[f], state: "ok", hot };
    });
    return { head, pages };
  });
  const map: SsdTile[] = st.map.map((phys, l) => ({
    top: `${l} → ${phys === null ? "—" : pageName(phys)}`,
    sub: phys === null ? k("map.none") : k("map.file", { f: fileOf(l) }),
    color: FILE_COLOR[fileOf(l)],
    state: phys === null ? "empty" : "ok",
    hot: stepLbas.includes(l) && step?.kind !== "deleteNoTrim",
  }));
  const host: SsdTile[] = Array.from({ length: LBAS }, (_, l) => ({
    top: String(l),
    sub: st.used.includes(l) ? fileOf(l) : k("host.free"),
    color: FILE_COLOR[fileOf(l)],
    state: st.used.includes(l) ? "ok" : "empty",
    hot: stepLbas.includes(l) && step?.kind !== "copy",
  }));
  const target = step?.kind === "write" ? step.pages[0] : step?.kind === "copy" ? step.pages[1] : null;
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "write":
        return { out: k("wire.write", { lba: d.lba, to: d.to }) };
      case "copy":
        return { out: k("wire.copy", { from: d.from, to: d.to }) };
      case "trim":
        return { out: k("wire.trim", { from: d.from, to: d.to }) };
      case "erase":
        return { out: k("wire.erase", { b: d.b }) };
      default:
        return null;
    }
  })();
  const PARTS: SsdPartId[] = ["cpu", "ram", "host", "slot", "ctrl", "dram", "map", "nand", "blocks"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <SsdPc3D
        stepKey={`${trim}:${idx}`}
        flow={flow}
        color={color}
        blocks={blocks}
        map={map}
        host={host}
        target={target}
        flowTag={tag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, orbit: false } : layers}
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
        lessonTo="/topic/m12-ssds"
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
