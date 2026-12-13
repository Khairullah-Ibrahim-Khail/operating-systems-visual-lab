import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { EOF, bitmapText, freeRuns, initAlloc, runAlloc, type AllocMethod, type AllocOp, type AllocSetup, type AllocState, type AllocStep, type FreeMethod } from "@/simulations/fs/allocation";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { FsPc3D, type FsFlow, type FsPartId } from "@/visualizations/three/FsPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1300;
const METHODS: AllocMethod[] = ["contiguous", "linked", "fat", "indexed"];
export const PHASES = ["call", "find", "disk", "done"] as const;
type Phase = (typeof PHASES)[number];

/**
 * Three stories, each run with the method and free-space scheme chosen in the lab. Block 0 holds the
 * superblock and the directory (and the FAT or the bitmap); the rest are data blocks.
 * "reach" starts from the textbook figure: file jeep in blocks 9 → 16 → 1 → 10 → 25 (index block 19),
 * or 9–13 for contiguous allocation, which cannot scatter a file.
 */
export const ALLOC_SCENARIOS: Array<{ id: string; n: number; preset?: (m: AllocMethod) => AllocSetup["preset"]; script: AllocOp[] }> = [
  {
    id: "holes",
    n: 16,
    script: [
      { op: "create", name: "a", blocks: 2 },
      { op: "create", name: "b", blocks: 2 },
      { op: "create", name: "c", blocks: 2 },
      { op: "create", name: "d", blocks: 2 },
      { op: "delete", name: "a" },
      { op: "delete", name: "c" },
      { op: "create", name: "e", blocks: 8 },
    ],
  },
  {
    id: "reach",
    n: 32,
    preset: (m) => [m === "contiguous" ? { name: "jeep", blocks: [9, 10, 11, 12, 13] } : { name: "jeep", blocks: [9, 16, 1, 10, 25], index: m === "indexed" ? 19 : undefined }],
    script: [
      { op: "read", name: "jeep", i: 0 },
      { op: "read", name: "jeep", i: 4 },
    ],
  },
  {
    id: "churn",
    n: 16,
    script: [
      { op: "create", name: "a", blocks: 3 },
      { op: "create", name: "b", blocks: 2 },
      { op: "delete", name: "a" },
      { op: "create", name: "c", blocks: 4 },
      { op: "read", name: "c", i: 3 },
    ],
  },
];
export const setupOf = (id: string, method: AllocMethod, free: FreeMethod): AllocSetup => {
  const sc = ALLOC_SCENARIOS.find((s) => s.id === id)!;
  return { n: sc.n, method, free: method === "contiguous" ? "bitmap" : free, reserved: 1, preset: sc.preset?.(method) };
};

export function phaseOf(s: AllocStep | null): Phase {
  if (!s || s.kind === "op") return "call";
  if (s.kind === "done" || s.kind === "noSpace" || s.kind === "release") return "done";
  return s.io ? "disk" : "find";
}

/** What a step touches: a disk block (read or written) or a table in RAM. */
export function touchOf(s: AllocStep | null): { row: string | null; block: number | null; flow: FsFlow } {
  if (!s) return { row: null, block: null, flow: null };
  if (s.block !== null && s.io) return { row: null, block: s.block, flow: s.io === "read" ? "diskRead" : "diskWrite" };
  switch (s.kind) {
    case "scanBitmap":
    case "readFat":
    case "writeFat":
      return { row: "map", block: null, flow: "cpu" };
    case "take":
    case "release":
    case "writePointer":
      return { row: "file", block: null, flow: "cpu" };
    case "noSpace":
      return { row: "free", block: null, flow: "cpu" };
    default:
      return { row: null, block: null, flow: null };
  }
}

/** Allocation lab (Module 10): the same files placed by four allocation methods and two free-space schemes. */
export default function AllocLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`al.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [id, setId] = useState(() => (ALLOC_SCENARIOS.find((s) => s.id === params.get("scenario")) ?? ALLOC_SCENARIOS[0]).id);
  const [method, setMethod] = useState<AllocMethod>(() => (METHODS.find((m) => m === params.get("method")) ?? "contiguous"));
  const [free, setFree] = useState<FreeMethod>(() => (params.get("free") === "list" ? "list" : "bitmap"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ spreader: false, flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  const sc = ALLOC_SCENARIOS.find((s) => s.id === id)!;
  const setup = useMemo(() => setupOf(id, method, free), [id, method, free]);
  const run = useMemo(() => runAlloc(setup, sc.script), [setup, sc]);
  const steps = useMemo<Array<AllocStep | null>>(() => [null, ...run], [run]);
  const initial = useMemo<AllocState>(() => initAlloc(setup), [setup]);
  const player = useStepPlayer(steps.length, INTERVAL, `${id}:${method}:${setup.free}`);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const first = at ? steps.findIndex((s) => s?.kind === at) : -1;
    if (first > 0) setTimeout(() => player.seek(first), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idx = Math.min(player.index, steps.length - 1);
  const step = steps[idx];
  const st = step?.state ?? initial;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const names = useMemo(() => [...new Set([...initial.files.map((f) => f.name), ...sc.script.map((o) => o.name)])], [initial, sc]);
  const colorOf = (n: string | null | undefined) => (!n || n === "fs" ? "#55657f" : `hsl(${processHue(Math.max(0, names.indexOf(n)))}, 52%, 46%)`);

  // ---- The disk: one tile per block. The sub-line shows what the block stores besides data.
  const tiles = st.owner.map((o, b) => {
    const fat = method === "fat" && o && o !== "fs" ? st.fat[b] : null;
    const linked = method === "linked" && st.kind[b] === "data" ? st.next[b] : null;
    const freeNext = setup.free === "list" && o === null ? st.next[b] : null;
    const arrow = (x: number | null) => (x === null ? "" : x === EOF ? "→ end" : `→ ${x}`);
    return {
      top: String(b),
      sub: o === "fs" ? k("use.fs") : st.kind[b] === "index" ? k("use.index") : o ? `${o} ${arrow(linked ?? fat)}`.trim() : arrow(freeNext),
      color: colorOf(o),
      free: o === null,
      cached: false,
      dirty: false,
    };
  });
  // RAM: the FAT copy (FAT), else nothing in the slots.
  const slots =
    method === "fat"
      ? st.owner
          .map((o, b) => ({ o, b }))
          .filter(({ o }) => o && o !== "fs")
          .map(({ o, b }) => ({ b, top: `[${b}]`, sub: st.fat[b] === EOF ? "EOF" : `→ ${st.fat[b]}`, color: colorOf(o), dirty: false }))
      : [];
  const fileText = (step?.file && st.files.find((f) => f.name === step.file)) || st.files[st.files.length - 1];
  const dirText = st.files.length
    ? st.files.map((f) => (method === "contiguous" ? `${f.name} ${f.blocks[0]}+${f.blocks.length}` : method === "indexed" ? `${f.name} idx ${f.index}` : `${f.name} ${f.blocks[0]}…${f.blocks[f.blocks.length - 1]}`)).join(" · ")
    : k("empty");
  const mapText = setup.free === "list" ? k("headIs", { b: st.freeHead === EOF ? "—" : st.freeHead }) : bitmapText(st.owner);
  const runs = freeRuns(st.owner);
  const rows = [
    { id: "dir", top: k("row3d.dir"), sub: dirText },
    { id: "map", top: k(`row3d.map.${method === "fat" ? "fat" : setup.free}`), sub: method === "fat" ? k("row3d.fatSub", { n: slots.length }) : mapText },
    { id: "file", top: k("row3d.file"), sub: fileText ? `${fileText.name}: ${fileText.blocks.join(", ") || "—"}` : k("empty") },
    { id: "free", top: k("row3d.free"), sub: k("freeSub", { n: runs.reduce((a, [, c]) => a + c, 0), runs: runs.length, largest: runs.reduce((m, [, c]) => Math.max(m, c), 0) }) },
  ];
  const touch = touchOf(step);

  // ---- Text.
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const text = (() => {
    if (!step) return { title: k(`scenario.${id}.title`), body: [k(`scenario.${id}.about`)] };
    let key: string = step.kind;
    if (step.kind === "op") key = `op.${String(d.op)}`;
    if (step.kind === "take") key = method === "contiguous" ? "take.run" : d.role === "index" ? "take.index" : "take.block";
    if (step.kind === "noSpace") key = method === "contiguous" ? "noSpace.frag" : "noSpace.full";
    if (step.kind === "writeFat") key = d.from === -1 ? "writeFat.first" : "writeFat.link";
    if (step.kind === "readData") key = method === "fat" ? "readData.fat" : method === "contiguous" ? "readData.contig" : "readData.chain";
    const p = { ...d, end: Number(d.start) + Number(d.length) - 1, file: step.file ?? "", next: d.next === EOF ? k("end") : (d.next ?? ""), head: d.head === EOF ? k("end") : (d.head ?? ""), to: d.to === EOF ? k("end") : (d.to ?? "") };
    return { title: k(`title.${step.kind}`), body: [k(`step.${key}`, p)] };
  })();

  const upto = steps.slice(1, idx + 1) as AllocStep[];
  const reads = upto.filter((s) => s.io === "read").length;
  const writes = upto.filter((s) => s.io === "write").length;
  const ramOps = upto.filter((s) => s.kind === "readFat" || s.kind === "writeFat" || s.kind === "scanBitmap").length;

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
        { label: k("row.method"), value: k(`method.${method}`) },
        { label: k("row.reads"), value: String(reads) },
        { label: k("row.writes"), value: String(writes) },
        { label: k("row.ram"), value: String(ramOps) },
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

  // ---- Card B: method, free-space scheme, story, and the cost table of all four methods on this story.
  const cost = METHODS.map((m) => {
    const r = runAlloc(setupOf(id, m, free), sc.script);
    return { m, reads: r.filter((s) => s.io === "read").length, writes: r.filter((s) => s.io === "write").length, fail: r.some((s) => s.kind === "noSpace") };
  });
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="al-scenario" className="mb-1 block text-[13px] text-ink">
            {k("pick")}
          </label>
          <select id="al-scenario" value={id} onChange={(e) => setId(e.target.value)} className="w-full rounded-md border border-hair bg-panel px-2 py-1.5 text-[13px] font-semibold text-ink">
            {ALLOC_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {k(`scenario.${s.id}.title`)}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11.5px] leading-snug text-ink-soft">{k(`scenario.${id}.about`)}</p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("methodLabel")}</div>
          <Segmented label={k("methodLabel")} value={method} onChange={(m) => setMethod(m as AllocMethod)} options={METHODS.map((m) => ({ value: m, label: k(`methodShort.${m}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">{k(`methodAbout.${method}`)}</p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("freeLabel")}</div>
          <Segmented label={k("freeLabel")} value={setup.free} onChange={(f) => method !== "contiguous" && setFree(f as FreeMethod)} options={(["bitmap", "list"] as const).map((f) => ({ value: f, label: k(`free.${f}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">{method === "contiguous" ? k("freeContig") : k(`freeAbout.${setup.free}`)}</p>
        </div>
        {!narrow && <div className="border-t border-hair pt-3">{controls}</div>}
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("costTable")}>
          <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("costTable").toUpperCase()}</caption>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 font-normal">{k("col.method")}</th>
              <th className="py-0.5 font-normal">{k("col.reads")}</th>
              <th className="py-0.5 font-normal">{k("col.writes")}</th>
              <th className="py-0.5 font-normal">{k("col.ok")}</th>
            </tr>
          </thead>
          <tbody>
            {cost.map((c) => (
              <tr key={c.m} className={`border-t border-hair ${c.m === method ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5">{k(`methodShort.${c.m}`)}</td>
                <td className="py-0.5 tabular-nums">{c.reads}</td>
                <td className="py-0.5 tabular-nums">{c.writes}</td>
                <td className="py-0.5">{c.fail ? k("col.fail") : k("col.yes")}</td>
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

  // ---- Card C: one bar per step — red disk read, blue disk write, grey RAM work.
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex flex-wrap items-end gap-px" role="group" aria-label={k("cardC")}>
        {steps.map((s, i) => {
          if (!s) return null;
          const c = s.io === "read" ? "#dc2626" : s.io === "write" ? "#2563eb" : s.kind === "noSpace" ? "#111827" : null;
          const label = `${i + 1}: ${k(`title.${s.kind}`)}${s.block !== null ? ` · b${s.block}` : ""}`;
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
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("cardCCaption")}</p>
    </SheetCard>
  );

  // ---- Detail A: the textbook picture of this method, from the state of this step.
  const cell = "border border-hair px-1.5 py-0.5";
  const f = fileText;
  const chain = (start: number, next: (b: number) => number) => {
    const out: number[] = [];
    for (let b = start, n = 0; b !== EOF && n < 40; b = next(b), n++) out.push(b);
    return out;
  };
  const hot = step?.block ?? (d.block !== undefined ? Number(d.block) : null);
  const detail = (
    <div className="max-w-[760px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="space-y-1.5 overflow-x-auto rounded border border-hair bg-panel/85 p-1.5">
        <table className="border-collapse text-[11px]" aria-label={k("d.dir")}>
          <caption className="mb-0.5 text-left text-[11px] font-semibold">{k("d.dir")}</caption>
          <thead>
            <tr>
              <th className={`${cell} text-left`}>{k("d.file")}</th>
              {method === "contiguous" && (
                <>
                  <th className={`${cell} text-left`}>{k("d.start")}</th>
                  <th className={`${cell} text-left`}>{k("d.length")}</th>
                </>
              )}
              {(method === "linked" || method === "fat") && (
                <>
                  <th className={`${cell} text-left`}>{k("d.start")}</th>
                  <th className={`${cell} text-left`}>{k("d.end")}</th>
                </>
              )}
              {method === "indexed" && <th className={`${cell} text-left`}>{k("d.index")}</th>}
              <th className={`${cell} text-left`}>{k("d.blocks")}</th>
            </tr>
          </thead>
          <tbody>
            {st.files.map((x) => (
              <tr key={x.name} className={x.name === step?.file ? "bg-hair/60" : ""}>
                <td className={`${cell} font-mono`}>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: colorOf(x.name) }} />
                  {x.name}
                </td>
                {method === "contiguous" && (
                  <>
                    <td className={cell}>{x.blocks[0]}</td>
                    <td className={cell}>{x.blocks.length}</td>
                  </>
                )}
                {(method === "linked" || method === "fat") && (
                  <>
                    <td className={cell}>{x.blocks[0] ?? "—"}</td>
                    <td className={cell}>{x.blocks[x.blocks.length - 1] ?? "—"}</td>
                  </>
                )}
                {method === "indexed" && <td className={cell}>{x.index ?? "—"}</td>}
                <td className={`${cell} font-mono`}>
                  {method === "linked" && x.blocks.length
                    ? chain(x.blocks[0], (b) => st.next[b]).map((b, i, a) => (
                        <span key={b} className={b === hot ? "rounded-[2px] bg-ink px-0.5 text-panel" : ""}>
                          {b}
                          {i < a.length - 1 ? " → " : " → end"}
                        </span>
                      ))
                    : method === "fat" && x.blocks.length
                      ? chain(x.blocks[0], (b) => st.fat[b]).map((b, i, a) => (
                          <span key={b} className={b === hot || (step?.kind === "readFat" && b === Number(d.block)) ? "rounded-[2px] bg-ink px-0.5 text-panel" : ""}>
                            {b}
                            {i < a.length - 1 ? " → " : " → EOF"}
                          </span>
                        ))
                      : x.blocks.map((b, i) => (
                          <span key={b} className={b === hot ? "rounded-[2px] bg-ink px-0.5 text-panel" : ""}>
                            {i ? ", " : ""}
                            {b}
                          </span>
                        ))}
                </td>
              </tr>
            ))}
            {!st.files.length && (
              <tr>
                <td className={cell} colSpan={4}>
                  {k("empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="font-mono text-[11px]" aria-label={k("d.free")}>
          <span className="font-sans font-semibold">{k("d.free")}: </span>
          {setup.free === "list" ? (
            <>
              {k("d.head")} → {chain(st.freeHead, (b) => st.next[b]).join(" → ") || "—"}
            </>
          ) : (
            <>
              {bitmapText(st.owner)} <span className="font-sans text-ink-soft">({k("d.bitmapKey")})</span>
            </>
          )}
          <div className="font-sans text-ink-soft">
            {k("d.counting")}: {runs.map(([s0, c]) => `(${s0}, ${c})`).join(" ") || "—"}
          </div>
        </div>
        {f && method === "indexed" && f.index !== null && (
          <div className="text-[11px]">
            <span className="font-semibold">{k("d.indexBlock", { b: f.index })}: </span>
            <span className="font-mono">[{f.blocks.map((b, i) => (step?.kind === "readIndex" && i === Number(d.slot) ? `‹${b}›` : String(b))).join(", ")}]</span>
          </div>
        )}
      </div>
    </div>
  );

  const PARTS: FsPartId[] = ["core", "imc", "bus", "ram", "kmem", "pcache", "io", "pcie", "ssd", "disk", "spreader"];
  const callouts = PARTS.filter((x) => x !== "pcache" || method === "fat").map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const color = step?.file ? colorOf(step.file) : "#475569";
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <FsPc3D
        stepKey={`${id}:${method}:${setup.free}:${idx}`}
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
        lessonTo="/topic/m10-contiguous-allocation"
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
