import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { BLOCK_KIB, BUFFERS, BUF_LIMITS, BUF_MODES, BUF_US, bufTotals, planBuffering, runBuffering, type BufMode, type BufState, type BufStep } from "@/simulations/io/buffering";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { FsPc3D, type FsFlow, type FsPartId, type FsRowId } from "@/visualizations/three/FsPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;
export const PHASES = ["read", "copy", "work", "done"] as const;
type Phase = (typeof PHASES)[number];

export function phaseOf(s: BufStep | null): Phase {
  // Waiting belongs to the read: P1 waits because the block has not arrived yet.
  if (!s || s.kind === "start" || s.kind === "read" || s.kind === "arrive" || s.kind === "wait") return "read";
  if (s.kind === "copy" || s.kind === "hit") return "copy";
  if (s.kind === "done") return "done";
  return "work";
}

export const BUF_COLOR = { copy: "#64748b", wait: "#dc2626" } as const;
const blockColor = (b: number) => `hsl(${processHue(b)}, 52%, 46%)`;
const EMPTY_BUF = "#94a3b8";

/** What a step touches on the machine. */
export function touchOf(mode: BufMode, s: BufStep | null): { row: FsRowId | null; block: number | null; flow: FsFlow } {
  if (!s || s.b === null) return { row: null, block: null, flow: null };
  switch (s.kind) {
    case "read":
      return mode === "direct" ? { row: "user", block: s.b, flow: "directRead" } : { row: null, block: s.b, flow: "diskRead" };
    case "copy":
    case "hit":
      return { row: "user", block: s.b, flow: "copyUser" };
    case "compute":
      return { row: "prog", block: null, flow: "cpu" };
    default:
      return { row: null, block: null, flow: null };
  }
}

/** Buffering and caching lab (Module 11): one program reads a file block by block; kernel buffers let the SSD and the CPU work at the same time. */
export default function BufLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`bfl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<BufMode>(() => BUF_MODES.find((m) => m === params.get("mode")) ?? "single");
  const [n, setN] = useState(() => {
    const x = Number(params.get("blocks"));
    return Number.isInteger(x) && x >= 1 && x <= BUF_LIMITS.blocks ? x : 4;
  });
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runBuffering(mode, n), [mode, n]);
  const plans = useMemo(() => planBuffering(mode, n), [mode, n]);
  const steps = useMemo<Array<BufStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${mode}:${n}`);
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
  const nbuf = BUFFERS[mode];
  const st: BufState = step?.state ?? { t: 0, ssd: null, cpu: null, bufs: Array.from({ length: nbuf }, () => ({ b: null, filling: false })), user: null, processed: 0, ssdReads: 0, ssdBusy: 0, cpuBusy: 0 };
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const total = run[run.length - 1].t;
  const { T, M, C } = BUF_US;
  const waited = steps
    .slice(1, idx + 1)
    .filter((s): s is BufStep => !!s && s.kind === "wait")
    .reduce((a, w) => a + Math.min(w.us, st.t - w.t), 0);

  // ---- Text ------------------------------------------------------------------------------------------------
  const vars = { b: step?.b ?? "", buf: step?.buf ?? "", T, M, C, n, t: step?.t ?? 0, us: step?.us ?? 0, kib: BLOCK_KIB };
  const text = (() => {
    if (!step) return { title: k(`mode.${mode}`), body: [k(`about.${mode}`)] };
    let key: string = step.kind;
    if (step.kind === "start") key = `start.${mode}`;
    if (step.kind === "read") key = mode === "direct" ? "read.direct" : "read.buf";
    if (step.kind === "arrive") key = mode === "direct" ? "arrive.direct" : "arrive.buf";
    const body = [k(`step.${key}`, vars)];
    // While P1 works, the SSD may already be reading the next block: that overlap is what buffering buys.
    if ((step.kind === "compute" || step.kind === "copy") && st.ssd && st.ssd.b !== step.b) body.push(k("step.overlap", { x: st.ssd.b, buf: st.ssd.buf ?? "" }));
    return { title: k(`title.${step.kind}`), body };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story", { T, M, C, kib: BLOCK_KIB })}</p>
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
        { label: k("row.time"), value: `${st.t} µs` },
        { label: k("row.done"), value: `${st.processed} / ${n}` },
        { label: k("row.reads"), value: String(st.ssdReads) },
        { label: k("row.waited"), value: `${waited} µs`, tone: waited ? "var(--ph3)" : undefined },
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

  const compare = BUF_MODES.map((m) => ({ m, ...bufTotals(m, n) }));
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("modeLabel")}</div>
          <Segmented label={k("modeLabel")} value={mode} onChange={(m) => setMode(m as BufMode)} options={BUF_MODES.map((m) => ({ value: m, label: k(`modeShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${mode}`)} />
          </p>
        </div>
        <label className="block text-[13px] text-ink">
          {k("blocks", { n })}
          <input type="range" min={1} max={BUF_LIMITS.blocks} value={n} onChange={(e) => setN(Number(e.target.value))} className="mt-1 w-full accent-[var(--ph2)]" aria-label={k("blocks", { n })} />
        </label>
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
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare", { n })}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare", { n }).toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.total")}</th>
              <th className={th}>{k("col.reads")}</th>
              <th className={th}>{k("col.copies")}</th>
              <th className="py-0.5 font-semibold">{k("col.ssd")}</th>
            </tr>
          </thead>
          <tbody>
            {compare.map((c) => (
              <tr key={c.m} className={`border-t border-hair ${c.m === mode ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`modeShort.${c.m}`)}</td>
                <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums">{c.total} µs</td>
                <td className="py-0.5 pr-2 tabular-nums">{c.ssdReads}</td>
                <td className="py-0.5 pr-2 tabular-nums">{c.copies}</td>
                <td className="py-0.5 tabular-nums">{Math.round((100 * c.ssdBusy) / c.total)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">
          <RichText text={k("cacheNote")} />
        </p>
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as "linux" | "windows")} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the whole run on one time line. The SSD, the CPU, and when P1 had to wait.
  const pct = (x: number) => `${(100 * x) / total}%`;
  const waits = run.filter((s) => s.kind === "wait");
  const seg = (from: number, to: number, bg: string, label: string, key: string, lit: boolean) => (
    <div key={key} title={label} className="absolute top-0.5 flex h-3 items-center justify-center overflow-hidden rounded-[2px] text-[8.5px] font-semibold text-white" style={{ left: pct(from), width: `calc(${pct(to - from)} - 1px)`, background: bg, opacity: lit ? 1 : 0.25 }}>
      {to - from >= total / 14 ? label : ""}
    </div>
  );
  // Axis marks every 100 µs (every 200 µs for long runs).
  const every = total > 800 ? 200 : 100;
  const marks = Array.from({ length: Math.floor(total / every) + 1 }, (_, i) => i * every);
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        {(["ssd", "cpu", "wait"] as const).map((lane) => (
          <div key={lane} className="flex items-center gap-2">
            <div className="w-16 shrink-0 text-[11px] text-ink-soft">{k(`lane.${lane}`)}</div>
            <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
              {lane === "ssd" && plans.map((p) => p.read && seg(p.read.from, p.read.to, blockColor(p.b), `b${p.b}`, `r${p.b}`, p.read.from <= st.t))}
              {lane === "cpu" &&
                plans.flatMap((p) => [
                  p.copy ? seg(p.copy.from, p.copy.to, BUF_COLOR.copy, "", `c${p.b}`, p.copy.from <= st.t) : null,
                  seg(p.compute.from, p.compute.to, blockColor(p.b), `b${p.b}`, `w${p.b}`, p.compute.from <= st.t),
                ])}
              {lane === "wait" && waits.map((w, i) => seg(w.t, w.t + w.us, BUF_COLOR.wait, "", `x${i}`, w.t <= st.t))}
              {lane === "wait" && mode === "direct" && plans.map((p) => p.read && seg(p.read.from, p.read.to, BUF_COLOR.wait, "", `d${p.b}`, p.read.from <= st.t))}
              <div className="absolute -top-0.5 h-5 w-0.5 bg-ink" style={{ left: pct(st.t) }} />
            </div>
          </div>
        ))}
        <div className="flex gap-2">
          <div className="w-16 shrink-0" />
          <div className="relative h-3 flex-1 text-[10px] tabular-nums text-ink-soft">
            {marks.map((m) => (
              <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m) }}>
                {m}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        {(["block", "copy", "wait"] as const).map((x) => (
          <span key={x} className="flex items-center gap-1">
            {x === "block" ? (
              [0, 1, 2].map((b) => <span key={b} className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: blockColor(b) }} />)
            ) : (
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: BUF_COLOR[x] }} />
            )}
            {k(`seg.${x}`)}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k("axis", { total })}</p>
    </SheetCard>
  );

  // ---- Detail A: when each block is read, copied and processed (µs), and the formula for the total.
  const cell = "border border-hair px-1.5 py-0.5 tabular-nums";
  const iv = (x: { from: number; to: number } | null) => (x ? `${x.from}–${x.to}` : "—");
  const detail = (
    <div className="max-w-[560px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="overflow-x-auto rounded border border-hair bg-panel/85 p-1.5">
        <table className="border-collapse text-[11px]" aria-label={k("detail")}>
          <thead>
            <tr className="text-left">
              <th className={cell}>{k("d.block")}</th>
              <th className={cell}>{k("d.buffer")}</th>
              <th className={cell}>{k("d.read", { T })}</th>
              <th className={cell}>{k("d.copy", { M })}</th>
              <th className={cell}>{k("d.compute", { C })}</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.b} className={step?.b === p.b ? "bg-ink text-panel" : p.compute.to <= st.t && step ? "text-ink-soft" : ""}>
                <td className={cell}>
                  <span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: blockColor(p.b) }} />b{p.b}
                </td>
                <td className={cell}>{p.buf === null ? (mode === "cached" ? k("d.pcache") : k("d.user")) : `buf ${p.buf}`}</td>
                <td className={cell}>{mode === "cached" ? k("d.inCache") : iv(p.read)}</td>
                <td className={cell}>{mode === "direct" ? k("d.noCopy") : iv(p.copy)}</td>
                <td className={cell}>{iv(p.compute)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[11px] text-ink-soft">
          <RichText text={k(`formula.${mode}`, { n, T, M, C, total })} />
        </p>
      </div>
    </div>
  );

  // ---- The machine.
  const touch = touchOf(mode, step);
  const color = step?.b !== null && step?.b !== undefined ? blockColor(step.b) : "#475569";
  const tiles = Array.from({ length: n }, (_, b) => ({ top: `b${b}`, sub: `${BLOCK_KIB} KiB`, color: blockColor(b), free: false, cached: mode === "cached", dirty: false }));
  const slots =
    mode === "cached"
      ? Array.from({ length: n }, (_, b) => ({ b, top: `b${b}`, sub: k("slot.cached"), color: blockColor(b), dirty: false }))
      : st.bufs.map((x, i) => ({ b: x.b ?? -1 - i, top: `buf ${i}`, sub: x.b === null ? k("slot.empty") : x.filling ? k("slot.filling", { b: x.b }) : `b${x.b}`, color: x.b === null ? EMPTY_BUF : blockColor(x.b), dirty: false }));
  const progText = (() => {
    if (st.processed === n) return k("prog.done");
    if (st.cpu?.what === "compute") return k("prog.compute", { b: st.cpu.b });
    if (st.cpu?.what === "copy") return k("prog.copy", { b: st.cpu.b });
    return k("prog.wait", { b: st.processed });
  })();
  const rows: Array<{ id: FsRowId; top: string; sub: string }> = [
    { id: "prog", top: k("row3d.prog"), sub: progText },
    { id: "user", top: k("row3d.user", { kib: BLOCK_KIB }), sub: st.user === null ? k("slot.empty") : `b${st.user}` },
    { id: "kbuf", top: k("row3d.kbuf"), sub: nbuf ? k("kbuf.n", { n: nbuf }) : mode === "cached" ? k("kbuf.cache", { n }) : k("kbuf.none") },
    { id: "ssdq", top: k("row3d.ssdq"), sub: st.ssd ? k("ssdq.reading", { b: st.ssd.b, to: st.ssd.buf === null ? k("d.user") : `buf ${st.ssd.buf}` }) : k("ssdq.idle") },
  ];
  const tag = (() => {
    if (!step || step.b === null) return null;
    switch (step.kind) {
      case "read":
        return { out: k(mode === "direct" ? "wire.direct" : "wire.read", { b: step.b, buf: step.buf ?? "" }) };
      case "copy":
      case "hit":
        return { out: k("wire.copy", { b: step.b }) };
      case "compute":
        return { out: k("wire.compute", { b: step.b }) };
      default:
        return null;
    }
  })();
  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${mode}:${n}:${idx}`}
        tiles={tiles}
        rows={rows}
        slots={slots}
        touch={{ ...touch, color }}
        flowTag={tag}
        ssdBusy={!!st.ssd}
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
        lessonTo={mode === "cached" ? "/topic/m11-caching" : "/topic/m11-buffering"}
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k("figText", { n })}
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
