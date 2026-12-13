import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { KaMachine3D, ownerKey, type KaPartId } from "@/visualizations/three/KaMachine3D";
import { ALLOC_WORKLOAD, ZONE_PAGES, runAllocators, type AllocKind, type AllocOp, type AllocOs, type AllocStep, type ZoneRegion } from "@/simulations/memory/allocators";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";
import { KaDetail } from "./KaDetail";

const INTERVAL = 1500;
const OSES: AllocOs[] = ["linux", "windows"];
const PARTS: KaPartId[] = ["core", "imc", "ring", "bus", "ram", "memory", "spreader"];
const PHASES = ["request", "find", "give", "return"] as const;
type Phase = (typeof PHASES)[number];
const phaseOf = (k: AllocKind): Phase =>
  k === "request" ? "request" : k === "split" || k === "scan" || k === "fail" ? "find" : k === "alloc" || k === "take" || k === "newSlab" || k === "objAlloc" ? "give" : "return";

/** The real kernel call for each workload operation. */
export function callOf(o: AllocOp, os: AllocOs, ops: AllocOp[] = ALLOC_WORKLOAD): string {
  if (o.op === "pages")
    return os === "linux"
      ? `alloc_pages(GFP_KERNEL, ${Math.ceil(Math.log2(o.n))})`
      : o.contiguous
        ? `MmAllocateContiguousMemory(${o.n * 4096}, …)`
        : `MmAllocatePagesForMdl(…, ${o.n * 4096})`;
  if (o.op === "obj") return os === "linux" ? `kmalloc(${o.size}, GFP_KERNEL)` : `ExAllocatePool2(POOL_FLAG_NON_PAGED, ${o.size}, 'Drv1')`;
  if (o.op === "freePages")
    return os === "linux"
      ? `__free_pages(${o.who}, ${Math.ceil(Math.log2((ops.find((x) => x.op === "pages" && x.who === o.who) as { n: number } | undefined)?.n ?? 1))})`
      : ops.some((x) => x.op === "pages" && x.who === o.who && x.contiguous)
        ? `MmFreeContiguousMemory(${o.who})`
        : `MmFreePagesFromMdl(${o.who})`;
  return os === "linux" ? `kfree(${o.who})` : `ExFreePoolWithTag(${o.who}, 'Drv1')`;
}

const objPages = (steps: AllocStep[]) => Math.max(...steps.map((s) => s.caches.reduce((a, c) => a + c.slabs.length, 0)));
const largestFree = (s: AllocStep) => {
  let best = 0;
  let run = 0;
  for (const f of s.frames) {
    run = f.kind === "free" || f.kind === "zeroed" ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};

/** Kernel memory allocation lab (Module 8): Linux buddy allocator + SLUB, Windows page lists + pool. */
export default function KallocLab() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`kl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<AllocOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({
    spreader: false,
    flow: true,
    labels: true,
    orbit: false,
    follow: params.get("follow") === "1" || (params.get("freeze") === null && params.get("follow") !== "0"),
  });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const steps = useMemo(() => runAllocators(os), [os]);
  const both = useMemo(() => ({ linux: runAllocators("linux"), windows: runAllocators("windows") }), []);
  const player = useStepPlayer(steps.length, INTERVAL, os);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const first = at ? steps.findIndex((x) => x.kind === at) : -1;
    if (first >= 0) player.seek(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps]);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const op = ALLOC_WORKLOAD[step.i];
  const phase = phaseOf(step.kind);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((p) => k(`phase.${p}`));
  const mine = steps.filter((s) => s.i === step.i);
  const heading = callOf(op, os);

  const pOf = (s: AllocStep) => ({
    call: callOf(ALLOC_WORKLOAD[s.i], os),
    start: s.start ?? "",
    n: s.pages ?? (s.order !== undefined ? 1 << s.order : ""),
    half: s.pages ? s.pages / 2 : "",
    order: s.order ?? "",
    o: s.order !== undefined ? s.order - 1 : "",
    buddy: s.data.buddy ?? "",
    a: s.data.a ?? "",
    b: s.data.b ?? "",
    other: s.start !== undefined && Number(s.data.a) === s.start ? (s.data.b ?? "") : (s.data.a ?? ""),
    who: s.data.who ?? "",
    cache: s.cache ?? "",
    used: s.data.n ?? "",
    total: s.data.total ?? "",
    size: s.data.size ?? "",
    slot: s.data.slot ?? "",
    note: s.data.list === "zeroed" ? k("zeroedNote") : "",
  });
  const bodyOf = (s: AllocStep): string => {
    const key = `step.${os}.${s.kind}`;
    const txt = t(`kl.${key}` as MessageKey, pOf(s));
    return txt === `kl.${key}` ? k(`step.${s.kind}`, pOf(s)) : txt;
  };
  const bodyText = bodyOf(step);

  const flowTag = (s: AllocStep): { out: string; back?: string } | null => {
    if (s.kind === "request" || s.start === undefined) return null;
    return { out: k(`wire.${s.kind}`, pOf(s)) };
  };

  const callouts = PARTS.map((id, i) => ({ id, n: i + 1, label: k(`callout.${id}`) }));
  const jumpToPhase = (i: number) => {
    const target = mine.find((s) => phaseOf(s.kind) === PHASES[i]);
    if (target) player.seek(steps.indexOf(target));
  };

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );

  const freePages = step.frames.filter((f) => f.kind === "free" || f.kind === "zeroed").length;
  const objects = step.caches.reduce((a, c) => a + c.slabs.reduce((b, sl) => b + sl.used.length, 0), 0);
  const slabPages = step.caches.reduce((a, c) => a + c.slabs.length, 0);
  const cardA = (
    <PhaseCard
      title={k("cardA", { n: step.i + 1, total: ALLOC_WORKLOAD.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((p) => k(`tag.${p}`))}
      alert={heading}
      body={<RichText text={bodyText} />}
      onPhase={jumpToPhase}
      skipped={PHASES.map((p) => !mine.some((s) => phaseOf(s.kind) === p))}
      rows={[
        { label: k("row.system"), value: k(`name.${os}`) },
        { label: k("row.free"), value: `${freePages} / ${ZONE_PAGES}` },
        { label: k("row.largest"), value: k("row.pages", { n: largestFree(step) }) },
        { label: k("row.objects"), value: String(objects) },
        { label: k(`row.objPages.${os}`), value: String(slabPages) },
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

  const whatBtn = "rounded-md border border-ink px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:bg-hair/40 disabled:opacity-40";
  const firstOf = (kind: AllocKind) => steps.findIndex((s) => s.kind === kind);
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("system")}</div>
          <Segmented label={k("system")} value={os} onChange={(v: AllocOs) => setOs(v)} options={OSES.map((o) => ({ value: o, label: k(`short.${o}`) }))} />
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`about.${os}`)}</p>
        </div>
        <div>
          <div className="mb-1 text-[13px] text-ink">{k("compare")}</div>
          <table className="w-full text-[12px] text-ink" aria-label={k("compare")}>
            <thead>
              <tr className="text-ink-soft">
                <th className="text-left font-normal">{k("col.system")}</th>
                <th className="text-right font-normal">{k("col.objPages")}</th>
                <th className="text-right font-normal">{k("col.splits")}</th>
              </tr>
            </thead>
            <tbody>
              {OSES.map((o) => (
                <tr key={o} className={`border-t border-hair ${o === os ? "font-semibold" : ""}`}>
                  <td className="py-0.5">{k(`short.${o}`)}</td>
                  <td className="py-0.5 text-right tabular-nums">{objPages(both[o])}</td>
                  <td className="py-0.5 text-right tabular-nums">{both[o].filter((s) => s.kind === "split" || s.kind === "merge").length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k("compareNote")}</p>
        </div>
        <div role="group" aria-label={k("real.title")}>
          <div className="mb-1 text-[13px] text-ink">{k("real.title")}</div>
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`real.${os}`)}</p>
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
        <div className="flex flex-wrap content-start gap-2">
          <span className="w-full text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("whatIf").toUpperCase()}</span>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf(os === "linux" ? "split" : "scan")))}>
            {k(`to.first.${os}`)}
          </button>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, steps.findIndex((s, j) => s.kind === "newSlab" && j > firstOf("newSlab"))))}>
            {k("to.newSlab")}
          </button>
          <button className={whatBtn} onClick={() => player.seek(Math.max(0, firstOf(os === "linux" ? "merge" : "zero")))}>
            {k(`to.back.${os}`)}
          </button>
          <button className={whatBtn} onClick={() => setOs(os === "linux" ? "windows" : "linux")}>
            {k(os === "linux" ? "to.windows" : "to.linux")}
          </button>
        </div>
      </div>
    </SheetCard>
  );

  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <ol className="grid grid-cols-1 gap-x-4 gap-y-0.5 font-mono text-[11.5px] sm:grid-cols-2 lg:grid-cols-3" aria-label={k("cardC")}>
        {ALLOC_WORKLOAD.map((o, i) => (
          <li
            key={i}
            className={`cursor-pointer truncate rounded px-1 ${i === step.i ? "font-bold text-ink" : i < step.i ? "text-ink-soft" : "text-ink-soft/70"}`}
            style={i === step.i ? { outline: "1.5px solid var(--ph1)" } : undefined}
            onClick={() => player.seek(steps.findIndex((s) => s.i === i))}
          >
            {i + 1}. {callOf(o, os)}
          </li>
        ))}
      </ol>
    </SheetCard>
  );

  const detail = (
    <KaDetail
      step={step}
      os={os}
      L={{
        title: k("detail.title"),
        freeArea: k("detail.freeArea"),
        order: k("detail.order"),
        empty: k("detail.empty"),
        caches: k("detail.caches"),
        noSlab: k("detail.noSlab"),
        zeroed: k("detail.zeroed"),
        free: k("detail.free"),
        vs: k("detail.vs"),
        noVs: k("detail.noVs"),
        page: k("detail.page"),
        bytes: k("detail.bytes"),
      }}
    />
  );

  const regionLabel = (r: ZoneRegion) => {
    const pages = r.pages > 1 ? `${r.start}–${r.start + r.pages - 1}` : `${r.start}`;
    if (r.kind === "free") return { top: r.order !== undefined ? k("region.order", { o: r.order }) : k("region.free"), sub: k("region.at", { p: pages }) };
    if (r.kind === "zeroed") return { top: k("region.zeroed"), sub: k("region.at", { p: pages }) };
    const key = ownerKey(r.owner ?? "");
    if (r.kind === "slab") {
      const slab = step.caches.flatMap((c) => c.slabs).find((sl) => sl.pfn === r.start);
      const fill = slab ? (slab.bytes !== undefined ? `${slab.bytes} B` : `${slab.used.length}/${slab.total}`) : "";
      return { top: key, sub: `${k("region.at", { p: pages })} · ${fill}` };
    }
    return { top: key, sub: k("region.at", { p: pages }) };
  };

  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <KaMachine3D
        os={os}
        step={step}
        callouts={callouts}
        regionLabel={regionLabel}
        flowTag={flowTag}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((id) => [id, k(`callout.${id}`)])),
          about: Object.fromEntries(PARTS.map((id) => [id, k(`partAbout.${id}`)])),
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
        lessonTo="/topic/m08-buddy-slab"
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
            heading,
            counter: `${idx + 1} / ${steps.length}`,
            body: <RichText text={bodyText} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
