import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  DATA_BLOCKS,
  INDEX_BLOCK,
  MASTER_BLOCK,
  METHODS,
  RECORDS,
  SECONDARY_BLOCKS,
  bigFile,
  dataKeys,
  indexEntries,
  keyOf,
  roleOf,
  runIndexed,
  validateKey,
  type IdxState,
  type IdxStep,
  type Method,
} from "@/simulations/fs/indexed";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { FsPc3D, type FsFlow, type FsPartId, type FsTile } from "@/visualizations/three/FsPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1200;
export const PHASES = ["ask", "index", "data", "result"] as const;
type Phase = (typeof PHASES)[number];

export function phaseOf(s: IdxStep | null): Phase {
  if (!s || s.kind === "lookup") return "ask";
  if (s.kind === "found") return "result";
  if (s.kind === "compute" || s.kind === "searchIndex") return "index";
  if (s.kind === "readBlock" && s.block !== null && roleOf(s.block) !== "data") return "index";
  return "data";
}

/** A block read comes from the SSD or the page cache; a search reads the cached copy into the core. */
export function touchOf(s: IdxStep | null): { row: string | null; block: number | null; flow: FsFlow } {
  if (!s) return { row: null, block: null, flow: null };
  switch (s.kind) {
    case "readBlock":
      return { row: null, block: s.block, flow: s.io === "read" ? "diskRead" : "cacheHit" };
    case "searchIndex":
    case "searchData":
      return { row: "search", block: s.block, flow: "cacheHit" };
    case "compute":
      return { row: "search", block: null, flow: "cpu" };
    default:
      return { row: "prog", block: null, flow: "cpu" };
  }
}

const COL = { data: "#2f7d4f", index: "#7c3aed", master: "#5b21b6", secondary: "#8b5cf6" } as const;
const META = "#55657f";
const ALL_KEYS = Array.from({ length: RECORDS }, (_, i) => keyOf(i));

/** Access-methods lab (Module 10): one file of sorted records, searched sequentially, directly, or through an index. */
export default function IndexLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ix.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [method, setMethod] = useState<Method>(() => METHODS.find((m) => m === params.get("method")) ?? "index");
  const keyParam = (name: string, def: number) => {
    const v = Number(params.get(name));
    return validateKey(v) ? v : def;
  };
  const [key1, setKey1] = useState(() => keyParam("key", 1120));
  const [key2, setKey2] = useState(() => keyParam("key2", 1150));
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const run = useMemo(() => runIndexed(method, [key1, key2]), [method, key1, key2]);
  const steps = useMemo<Array<IdxStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${method}:${key1}:${key2}`);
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
  const empty: IdxState = { cached: [], diskReads: 0, ramReads: 0, compares: 0, totalDisk: 0, totalCompares: 0, key: null };
  const st = step?.state ?? empty;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const lookupNo = steps.slice(1, idx + 1).filter((s) => s?.kind === "lookup").length;

  // ---- The machine: the file's blocks on the SSD, the page cache, kernel rows.
  const blockLabel = (b: number) => {
    const r = roleOf(b);
    if (r === "data") {
      const ks = dataKeys(b);
      return { top: String(b), sub: `${ks[0]}–${ks[ks.length - 1]}`, color: COL.data };
    }
    if (r) return { top: String(b), sub: k(`role.${r}`), color: COL[r] };
    return null;
  };
  const tiles: FsTile[] = Array.from({ length: 32 }, (_, b) => {
    if (b < 6) return { top: String(b), sub: k(`use.ssd${b}`), color: META, free: false, cached: false, dirty: false };
    const l = blockLabel(b);
    if (l) return { ...l, free: false, cached: st.cached.includes(b), dirty: false };
    return { top: String(b), sub: "", color: "#ffffff", free: true, cached: false, dirty: false };
  });
  const slots = st.cached.map((b) => ({ b, ...blockLabel(b)!, dirty: false }));
  const search = step && (step.kind === "searchIndex" || step.kind === "searchData") ? step : null;
  const rows = [
    { id: "prog", top: k("row3d.prog"), sub: st.key !== null ? k("row3d.key", { key: st.key, m: k(`methodShort.${method}`) }) : "—" },
    { id: "files", top: k("row3d.files"), sub: method === "index" ? "products.dat · products.idx" : method === "twoLevel" ? "products.dat · products.isam" : "products.dat" },
    { id: "cache", top: k("row3d.cache"), sub: k("row3d.cacheN", { n: st.cached.length }) },
    { id: "search", top: k("row3d.search"), sub: search ? (search.kind === "searchIndex" ? String(search.data.compared) : k("row3d.inBlock", { b: search.block ?? "" })) : "—" },
  ];
  const touch = touchOf(step);

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const text = (() => {
    if (!step) return { title: k(`method.${method}`), body: [k(`about.${method}`)] };
    let key: string = step.kind;
    if (step.kind === "readBlock") key = `readBlock.${step.io}.${String(d.role)}`;
    if (step.kind === "searchData") key = d.direct ? "searchData.direct" : d.found ? "searchData.found" : "searchData.next";
    if (step.kind === "searchIndex") key = `searchIndex.${roleOf(step.block!)}`;
    if (step.kind === "lookup") key = `lookup.${lookupNo > 1 ? "second" : "first"}`;
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, { key: st.key ?? "", ...d, b: step.block ?? "", m: k(`methodShort.${method}`) })] };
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
        { label: k("row.key"), value: st.key !== null ? String(st.key) : "—" },
        { label: k("row.reads"), value: k("row.readsV", { disk: st.diskReads, ram: st.ramReads }) },
        { label: k("row.compares"), value: String(st.compares) },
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

  // Every method on the same two keys, from the engine; and the textbook's big file.
  const small = METHODS.map((m) => {
    const f = runIndexed(m, [key1, key2]).filter((s) => s.kind === "found");
    return { m, a: f[0].data, b: f[1].data };
  });
  const big = bigFile();
  const keySelect = (id: string, label: string, v: number, set: (n: number) => void) => (
    <label htmlFor={id} className="flex items-center justify-between gap-2 text-[13px] text-ink">
      {label}
      <select id={id} value={v} onChange={(e) => set(Number(e.target.value))} className="rounded-md border border-hair bg-panel px-2 py-1 text-[13px] font-semibold text-ink">
        {ALL_KEYS.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    </label>
  );
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("methodLabel")}</div>
          <Segmented label={k("methodLabel")} value={method} onChange={(m) => setMethod(m as Method)} options={METHODS.map((m) => ({ value: m, label: k(`methodShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${method}`)} />
          </p>
        </div>
        <div className="space-y-1.5">
          {keySelect("ix-key1", k("key1"), key1, setKey1)}
          {keySelect("ix-key2", k("key2"), key2, setKey2)}
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compareSmall")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compareSmall").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.first")}</th>
              <th className={th}>{k("col.second")}</th>
              <th className="py-0.5 font-semibold">{k("col.compares")}</th>
            </tr>
          </thead>
          <tbody>
            {small.map(({ m, a, b }) => (
              <tr key={m} className={`border-t border-hair ${m === method ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`methodShort.${m}`)}</td>
                <td className="py-0.5 pr-2">{a.disk}</td>
                <td className="py-0.5 pr-2">{b.disk}</td>
                <td className="py-0.5">{Number(a.compares) + Number(b.compares)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compareBig")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compareBig").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className={th}></th>
              <th className={th}>{k("col.bigFirst")}</th>
              <th className="py-0.5 font-semibold">{k("col.bigLater")}</th>
            </tr>
          </thead>
          <tbody>
            {METHODS.map((m) => (
              <tr key={m} className={`border-t border-hair ${m === method ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`methodShort.${m}`)}</td>
                <td className="py-0.5 pr-2">{big[m].first.toLocaleString("en")}</td>
                <td className="py-0.5">{big[m].later.toLocaleString("en")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">{k("bigNote", { d: big.dataBlocks.toLocaleString("en"), i: big.indexBlocks })}</p>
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

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap items-end gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const c = s.kind === "readBlock" ? (s.io === "read" ? "#dc2626" : "#16a34a") : s.kind === "found" ? "#2563eb" : s.kind === "lookup" ? "#64748b" : null;
          const label = `${i + 1}: ${k(`title.${s.kind}`)}${s.block !== null ? ` · b${s.block}` : ""}`;
          return (
            <button
              key={i}
              onClick={() => player.seek(i)}
              title={label}
              aria-label={label}
              className={`w-3.5 rounded-[2px] ${c ? "h-7" : "h-3"} ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-35" : ""}`}
              style={{ background: c ?? "var(--hair, #cbd5e1)" }}
            />
          );
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: the index blocks (for the index methods) and the data blocks, with what was compared.
  const compared = new Set(search?.kind === "searchIndex" ? String(search.data.compared).split(" ").map(Number) : []);
  const pointTo = search?.kind === "searchIndex" ? Number(search.data.to) : null;
  const dataHit = search?.kind === "searchData" ? search : null;
  const dataCompared = (b: number) => {
    if (!dataHit || dataHit.block !== b) return new Set<number>();
    const ks = dataKeys(b);
    const n = Number(dataHit.data.n);
    if (dataHit.data.direct) return new Set([Number(dataHit.data.last)]);
    return new Set(ks.slice(0, n));
  };
  const ixBlocks = method === "index" ? [INDEX_BLOCK] : method === "twoLevel" ? [MASTER_BLOCK, ...SECONDARY_BLOCKS] : [];
  const box = (b: number, lines: Array<{ text: string; hit: boolean; strong?: boolean }>, role: keyof typeof COL) => {
    const on = step?.block === b && (step.kind === "readBlock" || !!search);
    return (
      <div key={b} className={`min-w-[74px] rounded border ${on ? "border-ink shadow-[0_0_0_1px_var(--ink)]" : "border-hair"} bg-panel/90`}>
        <div className="flex justify-between gap-1 border-b border-hair px-1 py-0.5 text-[10px] font-semibold" style={{ color: COL[role] }}>
          <span>{k(`role.${role}`)}</span>
          <span className="font-normal text-ink-soft">
            b{b}
            {st.cached.includes(b) ? " ·RAM" : ""}
          </span>
        </div>
        {lines.map((l, i) => (
          <div key={i} className={`px-1 text-[10.5px] tabular-nums ${l.hit ? "bg-hair/80 font-semibold text-ink" : "text-ink"} ${l.strong ? "underline" : ""}`}>
            {l.text}
          </div>
        ))}
      </div>
    );
  };
  const detail = (
    <div className="max-w-[820px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="space-y-1.5 rounded border border-hair bg-panel/85 p-1.5">
        {ixBlocks.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {ixBlocks.map((b) =>
              box(
                b,
                indexEntries(b).map((e) => ({ text: `${e.key} → b${e.to}`, hit: search?.block === b && compared.has(e.key), strong: search?.block === b && pointTo === e.to })),
                roleOf(b) as keyof typeof COL,
              ),
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {DATA_BLOCKS.map((b) => {
            const hits = dataCompared(b);
            return box(
              b,
              dataKeys(b).map((x) => ({ text: String(x), hit: hits.has(x), strong: x === st.key && hits.has(x) })),
              "data",
            );
          })}
        </div>
        <p className="text-[11px] text-ink-soft">{k("d.key")}</p>
      </div>
    </div>
  );

  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const flowColor = step?.block !== null && step?.block !== undefined ? COL[roleOf(step.block) ?? "data"] : COL.data;
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${method}:${key1}:${key2}:${idx}`}
        tiles={tiles}
        rows={rows}
        slots={slots}
        touch={{ ...touch, color: flowColor }}
        flowTag={touch.flow === "diskRead" || touch.flow === "cacheHit" ? { out: k(`wire.${touch.flow}`, { b: touch.block ?? "" }) } : null}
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
        lessonTo="/topic/m10-indexed-access"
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
