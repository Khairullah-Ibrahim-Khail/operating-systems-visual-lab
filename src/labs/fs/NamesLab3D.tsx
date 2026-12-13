import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { initNames, runNames, type DirNode, type NamesKind, type NamesOp, type NamesState, type NamesStep, type Structure } from "@/simulations/fs/dirs";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { FsPc3D, type FsDev, type FsFlow, type FsPartId, type FsTile } from "@/visualizations/three/FsPc3D";
import { SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;

/** One story per directory structure. Each runs the real engine (src/simulations/fs/dirs.ts). */
export const NAMES_SCENARIOS: Array<{ id: string; structure: Structure; script: NamesOp[] }> = [
  {
    id: "single",
    structure: "single",
    script: [
      { op: "create", user: "sara", path: "notes.txt" },
      { op: "create", user: "sara", path: "sara-notes.txt" },
    ],
  },
  {
    id: "two",
    structure: "two",
    script: [
      { op: "open", user: "ali", path: "notes.txt" },
      { op: "open", user: "sara", path: "ali/notes.txt" },
      { op: "mkdir", user: "ali", path: "docs" },
    ],
  },
  {
    id: "tree",
    structure: "tree",
    script: [
      { op: "open", user: "ali", path: "/home/ali/docs/report.pdf" },
      { op: "open", user: "ali", path: "../sara/todo.txt", cwd: "ali" },
    ],
  },
  {
    id: "acyclic",
    structure: "acyclic",
    script: [
      { op: "link", user: "ali", from: "/home/ali/notes.txt", to: "/home/sara/shared.txt" },
      { op: "unlink", user: "ali", path: "/home/ali/notes.txt" },
      { op: "open", user: "sara", path: "/home/sara/shared.txt" },
    ],
  },
  {
    id: "cycle",
    structure: "general",
    script: [
      { op: "walk", user: "ali", path: "/home", remember: false },
      { op: "walk", user: "ali", path: "/home", remember: true },
    ],
  },
  {
    id: "gc",
    structure: "general",
    script: [
      { op: "unlinkDir", user: "root", path: "/home" },
      { op: "gc", user: "root" },
    ],
  },
  {
    id: "mount",
    structure: "mount",
    script: [
      { op: "open", user: "ali", path: "/mnt/usb/photos/cat.jpg" },
      { op: "open", user: "ali", path: "/home/ali/notes.txt" },
    ],
  },
];

export const PHASES = ["ask", "lookup", "change", "result"] as const;
type Phase = (typeof PHASES)[number];
const LOOKUP: NamesKind[] = ["readDir", "found", "dotdot", "mountCross", "visit", "skipVisited", "gcMark"];
const CHANGE: NamesKind[] = ["linkAdd", "unlinkName", "unlinkDir", "gcFree"];
export function phaseOf(s: NamesStep | null): Phase {
  if (!s || s.kind === "op") return "ask";
  if (LOOKUP.includes(s.kind)) return "lookup";
  if (CHANGE.includes(s.kind)) return "change";
  return "result";
}

/** What a step touches on the machine. Directory blocks come from the SSD or the stick, or from RAM. */
export function touchOf(s: NamesStep | null): { row: string | null; block: number | null; flow: FsFlow; dev?: FsDev } {
  if (!s) return { row: null, block: null, flow: null };
  const dev = s.dev ?? undefined;
  switch (s.kind) {
    case "readDir":
      return { row: null, block: s.block, flow: s.io === "read" ? "diskRead" : "cacheHit", dev };
    case "linkAdd":
    case "unlinkName":
    case "unlinkDir":
      return { row: null, block: s.block, flow: "dirty", dev };
    case "mountCross":
      return { row: "mounts", block: null, flow: "cpu" };
    case "dotdot":
      return { row: "dcache", block: null, flow: "cpu" };
    case "found":
    case "notFound":
    case "clash":
    case "visit":
    case "skipVisited":
    case "count":
    case "gcMark":
    case "gcFree":
      return { row: "walk", block: null, flow: "cpu" };
    default:
      return { row: null, block: null, flow: null };
  }
}

const DIR = "#3f6fb5";
const FILE = "#2f7d4f";
const META = "#55657f";
const USBDIR = "#8a5cc2";

/** The name a file is known by (its first directory entry). */
const nameOf = (st: NamesState, id: string) => Object.values(st.dirs).flatMap((d) => d.entries).find((e) => e.to === id)?.name ?? "?";

/** Names lab (Module 10): directory structures, path lookup, links, cycles and mounting. */
export default function NamesLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`nm.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (NAMES_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? NAMES_SCENARIOS[2]).id);
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const sc = NAMES_SCENARIOS.find((s) => s.id === id)!;
  const run = useMemo(() => runNames(sc.structure, sc.script), [sc]);
  const steps = useMemo<Array<NamesStep | null>>(() => [null, ...run], [run]);
  const initial = useMemo(() => initNames(sc.structure), [sc]);
  const player = useStepPlayer(steps.length, INTERVAL, sc.id);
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
  const st = step?.state ?? initial;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const upto = steps.slice(1, idx + 1) as NamesStep[];
  const hasUsb = sc.structure === "mount";
  // The op being carried out now (the last "op" step so far).
  const op = [...upto].reverse().find((s) => s.kind === "op") ?? null;

  // ---- The machine: blocks on the SSD (and the stick), kernel rows, directory blocks cached in RAM.
  const changed = new Set(upto.filter((s) => CHANGE.includes(s.kind) && s.kind !== "gcFree").map((s) => `${s.dev}:${s.block}`));
  const tilesFor = (dev: FsDev, n: number): FsTile[] =>
    Array.from({ length: n }, (_, b) => {
      const d = Object.values(st.dirs).find((x) => x.dev === dev && x.block === b);
      if (d) return { top: String(b), sub: dev === "usb" ? d.label.replace("usb:", "") : d.label, color: dev === "usb" ? USBDIR : DIR, free: false, cached: st.cached.includes(d.id), dirty: changed.has(`${dev}:${b}`) };
      const f = Object.values(st.files).find((x) => x.dev === dev && x.block === b);
      if (f) return { top: String(b), sub: nameOf(st, f.id), color: FILE, free: false, cached: false, dirty: false };
      if (dev === "ssd" && b < 6) return { top: String(b), sub: k(`use.ssd${b}`), color: META, free: false, cached: false, dirty: false };
      if (dev === "usb" && b < 2) return { top: String(b), sub: k(`use.usb${b}`), color: META, free: false, cached: false, dirty: false };
      return { top: String(b), sub: "", color: "#ffffff", free: true, cached: false, dirty: false };
    });
  const tiles = tilesFor("ssd", 32);
  const usbTiles = hasUsb ? tilesFor("usb", 16) : undefined;
  const slots = st.cached
    .filter((x) => st.dirs[x])
    .map((x) => {
      const d = st.dirs[x];
      return { b: d.block, top: d.dev === "usb" ? `usb ${d.block}` : String(d.block), sub: d.dev === "usb" ? d.label.replace("usb:", "") : d.label, color: d.dev === "usb" ? USBDIR : DIR, dirty: changed.has(`${d.dev}:${d.block}`) };
    });
  const cwd = op && op.data.cwd ? String(op.data.cwd) : sc.structure === "two" && op ? `UFD ${String(op.data.user)}` : sc.structure === "single" ? "/" : op ? (st.dirs[String(op.data.user)]?.label ?? "/") : "—";
  const here = st.here ? st.dirs[st.here] : null;
  const rows = [
    { id: "proc", top: k("row3d.proc", { user: op ? String(op.data.user) : "—" }), sub: k("row3d.cwd", { cwd }) },
    { id: "dcache", top: k("row3d.dcache"), sub: k("row3d.cachedN", { n: st.cached.length }) },
    { id: "mounts", top: k("row3d.mounts"), sub: hasUsb ? k("row3d.mountUsb") : k("row3d.mountOne") },
    { id: "walk", top: k("row3d.walk"), sub: here ? here.label : step?.kind === "count" ? k("row3d.countN", { n: step.data.count }) : "—" },
  ];
  const touch = touchOf(step);

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const text = (() => {
    if (!step) return { title: k(`sc.${sc.id}.title`), body: [k(`sc.${sc.id}.about`)] };
    let key: string = step.kind;
    if (step.kind === "op") key = `op.${String(d.op)}`;
    if (step.kind === "readDir") key = `readDir.${step.io}${d.looking === "*" ? "All" : ""}`;
    if (step.kind === "found") key = d.file === 1 ? "found.file" : "found.dir";
    if (step.kind === "count") key = d.stopped ? "count.stopped" : "count.done";
    if (step.kind === "unlinkName") key = Number(d.links) > 0 ? "unlinkName.kept" : "unlinkName.freed";
    if (step.kind === "linkAdd") key = d.links ? "linkAdd.link" : "linkAdd.new";
    if (step.kind === "done") key = `done.${sc.id}`;
    const dev = step.dev ? k(`dev.${step.dev}`) : "";
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, { ...d, b: step.block ?? "", dev })] };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const reads = upto.filter((s) => s.kind === "readDir");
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
        { label: k("row.request"), value: op ? `${String(op.data.user)}: ${String(op.data.op)} ${String(op.data.path)}` : "—" },
        { label: k("row.reads"), value: k("row.readsV", { disk: reads.filter((s) => s.io === "read").length, ram: reads.filter((s) => s.io === "cached").length }) },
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

  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="nm-scenario" className="mb-1 block text-[13px] text-ink">
            {k("pick")}
          </label>
          <select id="nm-scenario" value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {NAMES_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {k(`sc.${s.id}.title`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`sc.${id}.about`)} />
          </p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold"></th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.same")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.sub")}</th>
              <th className="py-0.5 font-semibold">{k("col.share")}</th>
            </tr>
          </thead>
          <tbody>
            {(["single", "two", "tree", "acyclic", "general"] as const).map((x) => (
              <tr key={x} className={`border-t border-hair ${sc.structure === x ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{k(`struct.${x}`)}</td>
                <td className="py-0.5 pr-2">{k(`cmp.${x}.same`)}</td>
                <td className="py-0.5 pr-2">{k(`cmp.${x}.sub`)}</td>
                <td className="py-0.5">{k(`cmp.${x}.share`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-1.5 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          {(["linux", "windows"] as const).map((o) => (
            <p key={o}>
              <RichText text={k(`real.${o}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  const barColor = (s: NamesStep) =>
    s.kind === "readDir" ? (s.io === "read" ? "#dc2626" : "#16a34a") : CHANGE.includes(s.kind) ? "#d97706" : s.kind === "mountCross" ? USBDIR : s.kind === "clash" || s.kind === "notFound" || s.kind === "noSubdir" ? "#c026d3" : null;
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap items-end gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const c = barColor(s);
          const label = `${i + 1}: ${k(`title.${s.kind}`)}${s.block !== null ? ` · ${s.dev} ${s.block}` : ""}`;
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

  // ---- Detail A: every directory as the table it really is (name → what it points to).
  const looking = step && (step.kind === "found" || step.kind === "notFound" || step.kind === "clash" || step.kind === "linkAdd" || step.kind === "unlinkName" || step.kind === "unlinkDir") ? String(d.name) : null;
  const mountAt = new Set(st.mounts.map((m) => m.at));
  const dirCard = (dir: DirNode) => {
    const on = st.here === dir.id;
    const visited = st.visited.includes(dir.id);
    const covered = mountAt.has(dir.id);
    return (
      <div key={dir.id} className={`min-w-[108px] rounded border ${on ? "border-ink shadow-[0_0_0_1px_var(--ink)]" : "border-hair"} bg-panel/90`}>
        <div className="flex items-center justify-between gap-1 border-b border-hair px-1.5 py-0.5 text-[10.5px] font-semibold" style={{ color: dir.dev === "usb" ? USBDIR : DIR }}>
          <span>{dir.label}</span>
          <span className="font-normal text-ink-soft">
            {dir.dev === "usb" ? "usb" : "ssd"} {dir.block}
            {visited ? " ✓" : ""}
          </span>
        </div>
        {covered ? (
          <div className="px-1.5 py-0.5 text-[10.5px] italic" style={{ color: USBDIR }}>
            {k("d.covered")}
          </div>
        ) : dir.entries.length === 0 ? (
          <div className="px-1.5 py-0.5 text-[10.5px] italic text-ink-soft">{k("d.empty")}</div>
        ) : (
          dir.entries.map((e) => {
            const hit = on && looking === e.name;
            const target = e.kind === "dir" ? (st.dirs[e.to]?.label ?? k("d.freed")) : st.files[e.to] ? `${st.files[e.to].dev} ${st.files[e.to].block}` : k("d.freed");
            return (
              <div key={e.name} className={`flex justify-between gap-2 px-1.5 py-[1px] text-[10.5px] ${hit ? "bg-hair/70 font-semibold text-ink" : "text-ink"}`}>
                <span>
                  {e.kind === "dir" ? "📁 " : ""}
                  {e.name}
                </span>
                <span className="text-ink-soft">→ {target}</span>
              </div>
            );
          })
        )}
      </div>
    );
  };
  const detail = (
    <div className="max-w-[820px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="flex flex-wrap gap-1.5 rounded border border-hair bg-panel/85 p-1.5">{Object.values(st.dirs).map(dirCard)}</div>
      {hasUsb && <p className="mt-1 text-[11px] text-ink-soft">{k("d.mount")}</p>}
    </div>
  );

  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", ...(hasUsb ? (["usb", "stick", "usbdisk"] as FsPartId[]) : []), "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${sc.id}:${idx}`}
        tiles={tiles}
        usbTiles={usbTiles}
        rows={rows}
        slots={slots}
        touch={{ ...touch, color: touch.dev === "usb" ? USBDIR : DIR }}
        flowTag={touch.flow === "diskRead" || touch.flow === "cacheHit" ? { out: k(`wire.${touch.flow}`, { b: touch.block ?? "", dev: touch.dev ?? "ssd" }) } : null}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, spreader: false, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((x) => [x, k(`callout.${x}`)])),
          about: Object.fromEntries(PARTS.map((x) => [x, k(`about.${x}`)])),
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
        lessonTo="/topic/m10-directory-structures"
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
