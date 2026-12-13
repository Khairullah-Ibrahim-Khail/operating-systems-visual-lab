import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { BLOCK_SIZE, DIRECT, inodeBlock, inodeOffset, mkfs, runFs, type FsState, type FsStep, type FsKind, type Inode } from "@/simulations/fs/inodefs";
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
import { FS_SCENARIOS, FS_SETUP } from "./scenarios";

const INTERVAL = 1300;
export const PHASES = ["find", "change", "data", "result"] as const;
type Phase = (typeof PHASES)[number];

const FIND: FsKind[] = ["syscall", "dcacheHit", "dcacheMiss", "dirScan", "inodeRead", "permCheck", "followLink", "notFound", "denied"];
const DATA: FsKind[] = ["dataRead", "dataWrite", "writeback"];
/** Find the file (path walk), change the kernel's tables, move data, return to the program. */
export function phaseOf(step: FsStep | null): Phase {
  if (!step) return "find";
  if (FIND.includes(step.kind)) return "find";
  if (DATA.includes(step.kind)) return "data";
  if (step.kind === "return") return "result";
  return "change";
}

/** What a step touches on the machine: a kernel table, a disk block (through the page cache), and how. */
export function touchOf(step: FsStep | null): { row: FsRowId | null; block: number | null; flow: FsFlow } {
  if (!step) return { row: null, block: null, flow: null };
  switch (step.kind) {
    case "dcacheHit":
    case "dcacheMiss":
      return { row: "dcache", block: null, flow: "cpu" };
    case "permCheck":
    case "followLink":
      return { row: "icache", block: null, flow: "cpu" };
    case "fdOpen":
    case "fdClose":
      return { row: "of", block: null, flow: "cpu" };
    case "mapBlock":
      return step.io ? { row: null, block: step.block, flow: step.io } : { row: "icache", block: null, flow: "cpu" };
    case "syscall":
    case "return":
    case "notFound":
    case "denied":
      return { row: null, block: null, flow: null };
    default:
      return step.block !== null && step.io ? { row: step.kind === "inodeRead" ? "icache" : null, block: step.block, flow: step.io } : { row: null, block: null, flow: null };
  }
}

const rwx = (m: number) => [6, 3, 0].map((s) => ["r", "w", "x"].map((c, i) => ((m >> (s + 2 - i)) & 1 ? c : "-")).join("")).join("");

/** File-system lab (Module 10): system calls walk paths, read inodes and move blocks between the SSD and the page cache. */
export default function FsLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`fsl.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (FS_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? FS_SCENARIOS[0]).id);
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const sc = FS_SCENARIOS.find((s) => s.id === id)!;
  const run = useMemo(() => runFs(FS_SETUP, sc.script), [sc]);
  const steps = useMemo<Array<FsStep | null>>(() => [null, ...run], [run]);
  const initial = useMemo<FsState>(() => mkfs(FS_SETUP), []);
  const player = useStepPlayer(steps.length, INTERVAL, sc.id);
  usePlaybackKeys(player);
  useEffect(() => {
    const n = Number(params.get("step"));
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s?.kind === at) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    else if (n > 1) setTimeout(() => player.seek(Math.min(n, steps.length) - 1), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? initial;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));

  // Names of every inode that ever exists in this story (a freed inode keeps its name for the text).
  const nameOf = useMemo(() => {
    const m: Record<number, string> = { 2: "/" };
    for (const s of [initial, ...run.map((x) => x.state)])
      for (const es of Object.values(s.dirBlocks)) for (const e of es) if (e.name !== "." && e.name !== ".." && !m[e.ino]) m[e.ino] = e.name;
    return m;
  }, [initial, run]);
  const inos = useMemo(() => Object.keys(nameOf).map(Number).sort((a, b) => a - b), [nameOf]);
  const colorOf = (ino: number | undefined) => (ino === undefined ? "#64748b" : `hsl(${processHue(Math.max(0, inos.indexOf(ino)))}, 52%, 46%)`);
  const META = "#55657f";

  const useLabel = (b: number) => {
    const u = st.use[b];
    return u === "free" ? "" : k(`use.${u === "boot+super" ? "super" : u}`);
  };
  const tiles = st.use.map((u, b) => ({
    top: String(b),
    sub: useLabel(b),
    color: u === "free" ? "#ffffff" : st.owner[b] !== undefined ? colorOf(st.owner[b]) : META,
    free: u === "free",
    cached: st.pageCache.includes(b),
    dirty: st.dirty.includes(b),
  }));
  const slots = st.pageCache.map((b) => ({ b, top: `b${b}`, sub: useLabel(b) || k("use.free"), color: st.owner[b] !== undefined ? colorOf(st.owner[b]) : META, dirty: st.dirty.includes(b) }));

  const ofText = st.openFiles.length ? st.openFiles.map((f) => k("of", { id: f.id, name: nameOf[f.ino] ?? `#${f.ino}`, off: f.offset, refs: f.refs })).join(" · ") : k("empty");
  const fdText = [k("fdStd"), ...st.fds.filter((f) => f.of >= 0).map((f) => `${f.fd} → #${f.of}`)].join(" · ");
  const dcText = st.dcache.length ? st.dcache.slice(-4).map((e) => e.name).join(", ") + (st.dcache.length > 4 ? ` +${st.dcache.length - 4}` : "") : k("empty");
  const icText = st.icache.length ? st.icache.join(", ") : k("empty");
  const rows: Array<{ id: FsRowId; top: string; sub: string }> = [
    { id: "fd", top: k("row3d.fd"), sub: fdText },
    { id: "of", top: k("row3d.of"), sub: ofText },
    { id: "dcache", top: k("row3d.dcache"), sub: dcText },
    { id: "icache", top: k("row3d.icache"), sub: icText },
  ];
  const touch = touchOf(step);
  const color = step?.ino !== undefined ? colorOf(step.ino) : "#475569";

  // ---- Step text ----------------------------------------------------------------------------------------
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const file = step?.ino !== undefined ? nameOf[step.ino] ?? "" : "";
  const dirName = d.dir !== undefined ? nameOf[Number(d.dir)] ?? "" : "";
  const useName = d.use !== undefined ? k(`use.${d.use === "boot+super" ? "super" : String(d.use)}`) : "";
  const named = { target: dirName || file, ...d, file, dirName, useName, b: step?.block ?? "", offset: d.offset ?? "" };
  const ioWord = step?.io ? k(`io.${step.io}`) : "";
  const text = (() => {
    if (!step) return { title: k(`scenario.${sc.id}.title`), body: [k(`scenario.${sc.id}.about`)] };
    let key: string = step.kind;
    if (step.kind === "mapBlock") key = d.kind === "indirect" ? "mapBlock.indirect" : "mapBlock.direct";
    if (step.kind === "return") key = d.err ? "return.err" : d.call === "read" && d.value === 0 ? "return.read0" : `return.${String(d.call)}`;
    if (step.kind === "dirScan" && !d.ino) key = "dirScanMiss";
    if (step.kind === "notFound") key = `notFound.${String(d.err)}`;
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, { ...named, io: ioWord })] };
  })();

  // Counters up to this step.
  const upto = steps.slice(1, idx + 1) as FsStep[];
  const reads = upto.filter((s) => s.io === "diskRead").length;
  const hits = upto.filter((s) => s.io === "cacheHit").length;
  const writes = upto.filter((s) => s.io === "diskWrite").length;
  const callNow = [...upto].reverse().find((s) => s.kind === "syscall");

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph3)" }}>{k("titleB")}</span>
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
        { label: k("row.call"), value: callNow ? <code className="text-[11.5px]">{String(callNow.data.call)}</code> : k("none") },
        { label: k("row.reads"), value: String(reads) },
        { label: k("row.hits"), value: String(hits) },
        { label: k("row.dirty"), value: st.dirty.length ? [...st.dirty].sort((a, b) => a - b).map((b) => `b${b}`).join(", ") : k("none"), tone: st.dirty.length ? "var(--ph2)" : undefined },
        { label: k("row.writes"), value: String(writes) },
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
  const nextOf = (f: (s: FsStep) => boolean) => steps.findIndex((s, i) => i > idx && !!s && f(s));
  const jumps = [
    { label: k("nextDisk"), at: nextOf((s) => s.io === "diskRead") },
    { label: k("nextHit"), at: nextOf((s) => s.io === "cacheHit") },
    { label: k("nextWrite"), at: nextOf((s) => s.io === "diskWrite") },
    { label: k("nextCall"), at: nextOf((s) => s.kind === "syscall") },
  ];
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="fs-scenario" className="mb-1 block text-[13px] text-ink">
            {k("pick")}
          </label>
          <select id="fs-scenario" value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {FS_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {k(`scenario.${s.id}.title`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`scenario.${id}.about`)}</p>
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
          {jumps.map((j) => (
            <button key={j.label} className={whatBtn} disabled={j.at < 0} onClick={() => player.seek(j.at)}>
              {j.label}
            </button>
          ))}
        </div>
        <div className="space-y-2 border-t border-hair pt-3">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <Segmented label={k("real.label")} value={os} onChange={(v) => setOs(v as "linux" | "windows")} options={[{ value: "linux", label: "Linux" }, { value: "windows", label: "Windows" }]} />
          <div className="space-y-1.5 text-[11.5px] leading-snug text-ink-soft">
            {[1, 2, 3].map((n) => (
              <p key={n}>
                <RichText text={k(`real.${os}${n}`)} />
              </p>
            ))}
          </div>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: where each step got its data (disk, cache, dirty, written back).
  const tone = (s: FsStep) => (s.io === "diskRead" ? "#dc2626" : s.io === "cacheHit" ? "#16a34a" : s.io === "dirty" ? "#d97706" : s.io === "diskWrite" ? "#2563eb" : null);
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap items-end gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const c = tone(s);
          const label = `${i + 1}: ${k(`title.${s.kind}`)}${s.io ? ` · ${k(`io.${s.io}`)} b${s.block}` : ""}`;
          return (
            <button
              key={i}
              onClick={() => player.seek(i)}
              title={label}
              aria-label={label}
              className={`w-4 rounded-[2px] ${c ? "h-7" : "h-3"} ${i === idx ? "ring-2 ring-ink ring-offset-1 ring-offset-panel" : ""} ${i > idx ? "opacity-35" : ""}`}
              style={{ background: c ?? "var(--hair, #cbd5e1)" }}
            />
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-soft">
        {(["diskRead", "cacheHit", "dirty", "diskWrite"] as const).map((x) => (
          <span key={x}>
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: x === "diskRead" ? "#dc2626" : x === "cacheHit" ? "#16a34a" : x === "dirty" ? "#d97706" : "#2563eb" }} />
            {k(`io.${x}`)}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: the on-disk structure this step reads or changes.
  const cell = "border border-hair px-1.5 py-0.5";
  const inodeTable = (n: Inode, hiSlot: number | null, hiInd: number | null) => (
    <table className="border-collapse text-[11px]" aria-label={k("d.inode", { n: n.ino })}>
      <caption className="mb-0.5 text-left text-[11px] font-semibold">
        {k("d.inode", { n: n.ino })} · {nameOf[n.ino] ?? ""} · {k("d.where", { b: inodeBlock(n.ino), off: inodeOffset(n.ino) })}
      </caption>
      <tbody>
        <tr>
          <th className={`${cell} text-left font-normal text-ink-soft`}>{k("d.type")}</th>
          <td className={cell}>{k(`type.${n.type}`)}</td>
          <th className={`${cell} text-left font-normal text-ink-soft`}>{k("d.mode")}</th>
          <td className={`${cell} font-mono`}>{rwx(n.mode)}</td>
          <th className={`${cell} text-left font-normal text-ink-soft`}>{k("d.owner")}</th>
          <td className={cell}>{n.uid === 0 ? "root" : n.uid}</td>
          <th className={`${cell} text-left font-normal text-ink-soft`}>{k("d.links")}</th>
          <td className={cell}>{n.links}</td>
          <th className={`${cell} text-left font-normal text-ink-soft`}>{k("d.size")}</th>
          <td className={cell}>{n.size}</td>
        </tr>
        <tr>
          <th className={`${cell} text-left font-normal text-ink-soft`}>{n.type === "symlink" ? k("d.target") : k("d.blocks")}</th>
          <td className={`${cell} font-mono`} colSpan={9}>
            {n.type === "symlink" ? (
              `"${n.target}"`
            ) : (
              <span className="flex flex-wrap gap-0.5">
                {Array.from({ length: DIRECT }, (_, i) => (
                  <span key={i} className={`rounded-[2px] px-1 ${hiSlot === i ? "bg-ink text-panel" : n.direct[i] === undefined ? "text-ink-soft/50" : ""}`} title={k("d.directN", { i })}>
                    {n.direct[i] ?? "·"}
                  </span>
                ))}
                <span className={`ml-1 rounded-[2px] px-1 ${hiInd !== null ? "bg-ink text-panel" : n.indirect === null ? "text-ink-soft/50" : ""}`} title={k("d.ind")}>
                  {k("d.indShort")}: {n.indirect ?? "·"}
                  {n.indirect !== null && st.indirect[n.indirect] ? ` → [${st.indirect[n.indirect].join(", ")}]` : ""}
                </span>
              </span>
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
  const detailBody = (() => {
    if (!step) return <p className="text-ink-soft">{k("d.start")}</p>;
    if (["dirScan", "dirAdd", "dirRemove"].includes(step.kind) && step.block !== null) {
      const before = step.kind === "dirRemove" ? (steps[idx - 1]?.state ?? initial) : st;
      const es = before.dirBlocks[step.block] ?? [];
      return (
        <table className="border-collapse text-[11px]" aria-label={k("d.dir", { b: step.block })}>
          <caption className="mb-0.5 text-left text-[11px] font-semibold">{k("d.dir", { b: step.block })}</caption>
          <thead>
            <tr>
              <th className={`${cell} text-left`}>{k("d.name")}</th>
              <th className={`${cell} text-left`}>{k("d.ino")}</th>
            </tr>
          </thead>
          <tbody>
            {es.map((e) => (
              <tr key={e.name} className={e.name === d.name ? (step.kind === "dirRemove" ? "bg-[var(--ph3)] text-white line-through" : "bg-ink text-panel") : ""}>
                <td className={`${cell} font-mono`}>{e.name}</td>
                <td className={cell}>{e.ino}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    if (["allocBlock", "freeBlock", "allocInode", "freeInode"].includes(step.kind)) {
      const blocks = step.kind.endsWith("Block");
      const bits = blocks ? st.blockBitmap : st.inodeBitmap.slice(1);
      const changed = blocks ? (step.kind === "allocBlock" ? [Number(d.block)] : String(d.blocks).split(", ").map(Number)) : [Number(d.ino) - 1];
      return (
        <div role="group" aria-label={k(blocks ? "d.bbitmap" : "d.ibitmap")}>
          <div className="mb-0.5 text-[11px] font-semibold">{k(blocks ? "d.bbitmap" : "d.ibitmap")}</div>
          <div className="grid w-fit grid-cols-[repeat(32,minmax(0,1fr))] gap-px font-mono text-[10px]">
            {bits.map((on, i) => (
              <span key={i} title={blocks ? `b${i}` : `inode ${i + 1}`} className={`w-[15px] text-center ${changed.includes(i) ? "bg-ink text-panel" : on ? "bg-hair/70" : ""}`}>
                {on ? 1 : 0}
              </span>
            ))}
          </div>
          <p className="mt-0.5 text-[11px] text-ink-soft">{k(blocks ? "d.bbitmapNote" : "d.ibitmapNote")}</p>
        </div>
      );
    }
    if (step.kind === "writeback" && step.block !== null) {
      const before = [...(steps[idx - 1]?.state ?? initial).dirty].sort((a, c) => a - c);
      return (
        <div role="group" aria-label={k("d.dirtyList")}>
          <div className="mb-0.5 text-[11px] font-semibold">{k("d.dirtyList")}</div>
          <div className="flex flex-wrap gap-1 font-mono text-[11px]">
            {before.map((b) => (
              <span key={b} className={`rounded-[2px] border border-hair px-1.5 py-0.5 ${b === step.block ? "bg-ink text-panel" : ""}`}>
                b{b} · {useLabel(b)}
              </span>
            ))}
          </div>
          <p className="mt-0.5 text-[11px] text-ink-soft">{k("d.dirtyNote", { b: step.block })}</p>
        </div>
      );
    }
    const ino = step.ino ?? (d.ino !== undefined ? Number(d.ino) : undefined);
    const n = ino !== undefined ? st.inodes[ino] ?? (steps[idx - 1]?.state ?? initial).inodes[ino] : undefined;
    if (n) {
      const slot = step.kind === "mapBlock" && d.kind === "direct" ? Number(d.slot) : null;
      const ind = step.kind === "mapBlock" && d.kind === "indirect" ? Number(d.slot) : null;
      return (
        <div className="space-y-1">
          {inodeTable(n, slot, ind)}
          {step.kind === "mapBlock" && <p className="text-[11px] text-ink-soft">{k(d.kind === "indirect" ? "d.mathInd" : "d.math", { i: Number(d.i), off: Number(d.i) * BLOCK_SIZE, slot: Number(d.slot), block: Number(d.block) })}</p>}
        </div>
      );
    }
    return <p className="text-ink-soft">{k("d.none")}</p>;
  })();
  const detail = (
    <div className="max-w-[760px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="overflow-x-auto rounded border border-hair bg-panel/85 p-1.5">{detailBody}</div>
    </div>
  );

  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", "spreader"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${sc.id}:${idx}`}
        tiles={tiles}
        rows={rows}
        slots={slots}
        touch={{ ...touch, color }}
        flowTag={touch.flow ? { out: k(`wire.${touch.flow}`, { b: touch.block ?? "" }) } : null}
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
        lessonTo="/topic/m10-inodes"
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
