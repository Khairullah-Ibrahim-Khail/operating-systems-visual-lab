import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { SECTOR_MS, SPT, TRACKS, runPrep, sectorOf, trackOf, trackReadMs, type BadMethod, type PrepKind, type PrepOs, type PrepState, type PrepStep, type PrepStory, type Role, type SwapKind } from "@/simulations/disk/prep";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PrepPc3D, type PrepFlow, type PrepPartId, type PrepTile } from "@/visualizations/three/PrepPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1500;
export const STORIES: PrepStory[] = ["format", "bad", "swap"];
const PHASES: Record<PrepStory, string[]> = {
  format: ["low", "number", "partition", "filesystem"],
  bad: ["read", "fail", "fix", "after"],
  swap: ["setup", "out", "in", "after"],
};
const PHASE_OF: Record<PrepKind, number> = {
  start: 0,
  lowTrack: 0,
  lbaMap: 1,
  partTable: 2,
  mkfs: 3,
  mkswap: 3,
  readOk: 0,
  readFail: 1,
  rewrite: 2,
  spare: 2,
  slipCopy: 2,
  slipWrite: 2,
  readSeq: 3,
  fallocate: 0,
  swapon: 0,
  pageOut: 1,
  pageIn: 2,
  done: 3,
};
export function phaseOf(story: PrepStory, s: PrepStep | null) {
  if (!s) return 0;
  if (story === "swap" && s.kind === "mkswap") return 0;
  return PHASE_OF[s.kind];
}
export function flowOf(s: PrepStep | null): PrepFlow {
  switch (s?.kind) {
    case "lowTrack":
      return "low";
    case "partTable":
    case "mkfs":
    case "mkswap":
    case "spare":
    case "slipWrite":
    case "pageOut":
      return "write";
    case "readOk":
    case "readSeq":
    case "swapon":
    case "pageIn":
      return "read";
    case "readFail":
      return "irq";
    case "rewrite":
    case "fallocate":
      return "cmd";
    case "slipCopy":
      return "copy";
    default:
      return null;
  }
}

export const ROLE_COLOR: Record<Role, string> = {
  mbr: "#b45309",
  sb: "#1d4ed8",
  gdt: "#2563eb",
  bbm: "#0891b2",
  ibm: "#0e7490",
  itab: "#7c3aed",
  root: "#9333ea",
  data: "#64748b",
  file: "#059669",
  swaphdr: "#be123c",
  slot: "#e11d48",
  boot: "#c2410c",
  mft: "#1d4ed8",
  mftmirr: "#2563eb",
  log: "#0891b2",
  bootbak: "#c2410c",
  pagefile: "#e11d48",
};
const BAD_C = "#dc2626";
const SLATE = "#475569";
const ts = (p: number) => `T${trackOf(p)}·S${sectorOf(p)}`;
const LESSON: Record<PrepStory, string> = { format: "m12-formatting", bad: "m12-bad-blocks", swap: "m12-swap-space" };

/** Preparing a disk (Module 12): formatting, bad blocks and swap space on one small hard disk. */
export default function PrepLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`prep.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [story, setStory] = useState<PrepStory>(() => STORIES.find((s) => s === params.get("story")) ?? "format");
  const [os, setOs] = useState<PrepOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [method, setMethod] = useState<BadMethod>(() => (params.get("method") === "slip" ? "slip" : "spare"));
  const [swap, setSwap] = useState<SwapKind>(() => (["part", "file", "pagefile"].includes(params.get("swap") ?? "") ? (params.get("swap") as SwapKind) : "part"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  // The swap story's OS follows its kind: a paging file is Windows, the others are Linux.
  const realOs: PrepOs = story === "swap" ? (swap === "pagefile" ? "windows" : "linux") : os;

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runPrep(story, { os, method, swap }), [story, os, method, swap]);
  const steps = useMemo<Array<PrepStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${story}:${os}:${method}:${swap}`);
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
  const st: PrepState = step?.state ?? run[0].state;
  const d = (step?.data ?? {}) as Record<string, string | number>;
  const names = PHASES[story];
  const phIdx = phaseOf(story, step);
  const phaseNames = names.map((x) => k(`phase.${story}.${x}`));

  // ---- Text ------------------------------------------------------------------------------------------------
  const roleName = (r: string) => k(`role.${r}`);
  const text = (() => {
    if (!step) return { title: k(`intro.${story}.title`), body: k(`intro.${story}.body`) };
    let key: string = step.kind;
    const vars: Record<string, string | number> = { ...d };
    switch (step.kind) {
      case "start":
        key = story === "swap" ? `start.swap.${swap}` : `start.${story}`;
        break;
      case "partTable":
        key = `partTable.${st.os}`;
        break;
      case "mkfs":
        key = `mkfs.${d.role}`;
        break;
      case "mkswap":
        key = d.file ? "mkswap.file" : "mkswap.part";
        break;
      case "swapon":
      case "pageOut":
      case "pageIn":
        key = `${step.kind}.${swap}`;
        break;
      case "done":
        key = story === "bad" ? `done.bad.${method}` : story === "swap" ? `done.swap.${swap}` : `done.format.${st.os}`;
        break;
    }
    return { title: k(`title.${step.kind}`, vars), body: k(`step.${key}`, vars) };
  })();

  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const used = st.sectors.filter((s) => s.lba !== null).length;
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={names.map((x) => k(`tag.${story}.${x}`))}
      alert={step ? text.title : k("start")}
      body={
        <p>
          <RichText text={text.body} />
        </p>
      }
      onPhase={(i) => {
        const j = steps.findIndex((s, x) => x > idx && !!s && phaseOf(story, s) === i);
        if (j >= 0) player.seek(j);
      }}
      skipped={names.map((_, i) => !steps.some((s) => !!s && phaseOf(story, s) === i))}
      rows={[
        { label: k("row.formatted"), value: `${st.sectors.filter((s) => s.low).length} / ${TRACKS * SPT}` },
        { label: k("row.lbas"), value: String(used) },
        { label: k("row.parts"), value: st.parts.length ? st.parts.map((p) => `${p.n}: ${p.fs ?? "?"}`).join(", ") : k("none") },
        { label: k("row.bad"), value: String(st.sectors.filter((s) => s.bad).length), tone: st.sectors.some((s) => s.bad) ? "var(--ph3)" : undefined },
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

  // ---- Card B ------------------------------------------------------------------------------------------------
  const spareEnd = useMemo(() => runPrep("bad", { method: "spare" }), []);
  const slipEnd = useMemo(() => runPrep("bad", { method: "slip" }), []);
  const readMs = (r: PrepStep[]) => String(r.find((x) => x.kind === "readSeq")!.data.ms);
  const copies = (r: PrepStep[]) => r.filter((x) => x.kind === "slipCopy").length;
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("storyLabel")}</div>
          <Segmented label={k("storyLabel")} value={story} onChange={(s) => setStory(s as PrepStory)} options={STORIES.map((s) => ({ value: s, label: k(`storyName.${s}`) }))} />
          {story === "format" && <Segmented label={k("osLabel")} value={os} onChange={(o) => setOs(o as PrepOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />}
          {story === "bad" && <Segmented label={k("methodLabel")} value={method} onChange={(m) => setMethod(m as BadMethod)} options={(["spare", "slip"] as const).map((m) => ({ value: m, label: k(`method.${m}`) }))} />}
          {story === "swap" && <Segmented label={k("swapLabel")} value={swap} onChange={(m) => setSwap(m as SwapKind)} options={(["part", "file", "pagefile"] as const).map((m) => ({ value: m, label: k(`swapKind.${m}`) }))} />}
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${story === "format" ? `format.${os}` : story === "bad" ? `bad.${method}` : `swap.${swap}`}`)} />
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
        {story === "bad" && (
          <table className="w-full border-collapse text-[11.5px]" aria-label={k("compare")}>
            <caption className="mb-1 text-left text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("compare").toUpperCase()}</caption>
            <thead>
              <tr className="text-left text-ink-soft">
                <th className={th}></th>
                <th className={th}>{k("method.spare")}</th>
                <th className="py-0.5 font-semibold">{k("method.slip")}</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["sectors", spareEnd.find((x) => x.kind === "readSeq")!.data.s, slipEnd.find((x) => x.kind === "readSeq")!.data.s],
                  ["read", `${readMs(spareEnd)} ms`, `${readMs(slipEnd)} ms`],
                  ["copies", String(copies(spareEnd)), String(copies(slipEnd))],
                ] as const
              ).map(([id, a, b]) => (
                <tr key={id} className="border-t border-hair text-ink-soft">
                  <td className="py-0.5 pr-2">{k(`col.${id}`)}</td>
                  <td className={`py-0.5 pr-2 tabular-nums ${method === "spare" ? "font-semibold text-ink" : ""}`}>{a}</td>
                  <td className={`py-0.5 tabular-nums ${method === "slip" ? "font-semibold text-ink" : ""}`}>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          {story !== "swap" && <Segmented label={k("real.label")} value={os} onChange={(o) => setOs(o as PrepOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />}
          {[1, 2].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${story}.${realOs}${x}`)} />
            </p>
          ))}
          {story === "bad" && (
            <p>
              <RichText text={k("real.bad.both")} />
            </p>
          )}
        </div>
      </div>
    </SheetCard>
  );

  const sectors: PrepTile[] = st.sectors.map((s, p) => {
    const hot = !!step?.sectors.includes(p);
    if (!s.low) return { top: "", sub: "", color: SLATE, state: "empty", hot };
    if (s.bad) return { top: k("tile.bad"), sub: ts(p), color: BAD_C, state: "bad", hot };
    if (s.lba === null) return s.spare ? { top: k("tile.spare"), sub: ts(p), color: "#64748b", state: "faded", hot } : { top: ts(p), sub: k("tile.formatted"), color: SLATE, state: "empty", hot };
    const top = `LBA ${s.lba}`;
    if (!s.role) return { top, sub: k("tile.formatted"), color: SLATE, state: "empty", hot };
    if (s.role === "data") return { top, sub: roleName("data"), color: ROLE_COLOR.data, state: "faded", hot };
    if (s.role === "slot" || s.role === "pagefile") return { top, sub: s.what.startsWith("page") ? s.what : roleName(s.role), color: ROLE_COLOR[s.role], state: s.what.startsWith("page") ? "ok" : "faded", hot };
    if (s.role === "file") return { top, sub: s.what, color: ROLE_COLOR.file, state: "ok", hot };
    return { top, sub: roleName(s.role), color: ROLE_COLOR[s.role], state: "ok", hot };
  });
  // ---- Detail A: every sector, track by track (the platter's arcs, with their LBAs) --------------------------
  const cell = "border border-hair px-0.5 py-0.5 text-center";
  const tint = (c: string, a: number) => `color-mix(in srgb, ${c} ${a}%, transparent)`;
  const detail = (
    <div className="max-w-[470px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail.grid").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <table className="font-mono text-[10.5px] tabular-nums" aria-label={k("detail.grid")}>
          <tbody>
            <tr className="text-ink-soft">
              <td className="pr-1 text-[10px]">{k("d.sector")}</td>
              {Array.from({ length: SPT }, (_, x) => (
                <td key={x} className="w-[29px] text-center">
                  {x}
                </td>
              ))}
            </tr>
            {Array.from({ length: TRACKS }, (_, tr) => (
              <tr key={tr}>
                <td className="whitespace-nowrap pr-1 text-[10px] text-ink-soft">{k("trackN", { t: tr })}</td>
                {Array.from({ length: SPT }, (_, x) => {
                  const p = tr * SPT + x;
                  const sec = st.sectors[p];
                  const tile = sectors[p];
                  const hot = !!step?.sectors.includes(p);
                  const bg = !sec.low ? undefined : sec.bad ? BAD_C : tile.state === "ok" ? tint(tile.color, 70) : tile.state === "faded" ? tint(tile.color, 22) : undefined;
                  return (
                    <td
                      key={x}
                      className={cell}
                      title={`${ts(p)} · ${tile.top} · ${tile.sub}`}
                      style={{ background: bg, color: sec.bad || tile.state === "ok" ? "#fff" : undefined, outline: hot ? "2px solid #f59e0b" : undefined, outlineOffset: -2 }}
                    >
                      {!sec.low ? "" : sec.bad ? "✕" : sec.lba ?? (sec.spare ? k("d.spareShort") : "·")}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[11.5px] leading-snug">
          <RichText text={k(`d.note.${story}${story === "swap" ? `.${swap}` : ""}`)} />
        </p>
      </div>
    </div>
  );
  const storyTable = (
    <div className="mt-3 text-[12px] text-ink">
      {story !== "bad" && <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k(`detail.${story}`).toUpperCase()}</div>}
        {story === "format" &&
          (st.parts.length && st.sectors[st.map[0] ?? 0]?.role === "mbr" ? (
            <table className="text-[11.5px] tabular-nums" aria-label={k(`detail.${story}`)}>
              <thead>
                <tr className="text-left text-ink-soft">
                  <th className="pr-3 font-semibold">#</th>
                  <th className="pr-3 font-semibold">{k("dcol.type")}</th>
                  <th className="pr-3 font-semibold">{k("dcol.first")}</th>
                  <th className="pr-3 font-semibold">{k("dcol.size")}</th>
                  <th className="font-semibold">{k("dcol.fs")}</th>
                </tr>
              </thead>
              <tbody>
                {st.parts.map((p) => (
                  <tr key={p.n}>
                    <td className="pr-3">{p.n}</td>
                    <td className="pr-3">{`0x${p.type.toString(16).toUpperCase().padStart(2, "0")} ${k(`ptype.${p.type}`)}`}</td>
                    <td className="pr-3">{p.first}</td>
                    <td className="pr-3">{p.last - p.first + 1}</td>
                    <td>{st.sectors.some((s) => s.lba !== null && s.lba >= p.first && s.lba <= p.last && s.role && s.role !== "data") ? (p.fs ?? "—") : k("notYet")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[11.5px]">{k("d.noTable")}</p>
          ))}
        {story === "swap" && st.swap && (
          <table className="text-[11.5px] tabular-nums" aria-label={k(`detail.${story}`)}>
            <thead>
              <tr className="text-left text-ink-soft">
                <th className="pr-3 font-semibold">{k("dcol.slot")}</th>
                <th className="pr-3 font-semibold">LBA</th>
                <th className="font-semibold">{k("dcol.holds")}</th>
              </tr>
            </thead>
            <tbody>
              {st.swap.slots.slice(0, 4).map((x, i) => (
                <tr key={i} style={{ color: step?.sectors.includes(st.map[st.swap!.lbaOf[i]]!) ? ROLE_COLOR.slot : undefined }} className={step?.sectors.includes(st.map[st.swap!.lbaOf[i]]!) ? "font-semibold" : ""}>
                  <td className="pr-3">{i}</td>
                  <td className="pr-3">{st.swap!.lbaOf[i]}</td>
                  <td>{i === 0 && swap !== "pagefile" ? k("d.header") : x ? k("d.page", { p: x }) : k("d.free")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </div>
  );

  // ---- Card C: where the 72 sectors go, or (bad blocks) the time to read the file.
  const groups: Array<[string, (r: Role | null, s: PrepState["sectors"][number]) => boolean, string]> = [
    ["spare", (_r, s) => s.spare, "#94a3b8"],
    ["bad", (_r, s) => s.bad, BAD_C],
    ["table", (r) => r === "mbr", ROLE_COLOR.mbr],
    ["fs", (r) => !!r && ["sb", "gdt", "bbm", "ibm", "itab", "root", "boot", "mft", "mftmirr", "log", "bootbak"].includes(r), ROLE_COLOR.itab],
    ["swap", (r) => r === "swaphdr" || r === "slot" || r === "pagefile", ROLE_COLOR.slot],
    ["files", (r) => r === "file", ROLE_COLOR.file],
    ["free", (r) => r === "data", ROLE_COLOR.data],
  ];
  const total = TRACKS * SPT;
  const fileMs = trackReadMs([15, 16, 17].map((l) => st.map[l] ?? 0));
  const cardC = (
    <SheetCard letter="C" title={k(story === "bad" ? "cardCbad" : "cardC").toUpperCase()}>
      {story === "bad" ? (
        <div className="space-y-1" role="img" aria-label={k("cardCbad")}>
          {(
            [
              ["before", 3 * SECTOR_MS],
              ["now", fileMs],
            ] as const
          ).map(([id, v]) => (
            <div key={id} className="flex items-center gap-2">
              <div className="w-28 shrink-0 text-[11px]">{k(`bar.${id}`)}</div>
              <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
                <div className="absolute left-0 top-0.5 h-3 rounded-[2px]" style={{ width: `${(100 * v) / (15 * SECTOR_MS)}%`, background: id === "now" && v > 3 * SECTOR_MS + 0.01 ? BAD_C : "#2563eb" }} />
              </div>
              <div className="w-16 shrink-0 text-right text-[11px] tabular-nums text-ink-soft">{`${v.toFixed(2)} ms`}</div>
            </div>
          ))}
          <p className="mt-1 text-[11px] text-ink-soft">{k("axisBad", { sector: SECTOR_MS.toFixed(3) })}</p>
        </div>
      ) : (
        <div role="img" aria-label={k("cardC")}>
          <div className="flex h-5 w-full overflow-hidden rounded-sm bg-hair/40">
            {groups.map(([id, f, c]) => {
              const n = st.sectors.filter((s) => s.low && f(s.role, s)).length;
              return n ? <div key={id} style={{ width: `${(100 * n) / total}%`, background: c }} title={`${k(`grp.${id}`)}: ${n}`} /> : null;
            })}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
            {groups.map(([id, f, c]) => {
              const n = st.sectors.filter((s) => s.low && f(s.role, s)).length;
              return (
                <span key={id} className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
                  {k(`grp.${id}`)}: <span className="tabular-nums text-ink">{n}</span>
                </span>
              );
            })}
          </div>
          <p className="mt-1 text-[11px] text-ink-soft">{k("axis", { total })}</p>
          {storyTable}
        </div>
      )}
    </SheetCard>
  );

  // ---- The machine.
  const flow = flowOf(step);
  const head = (() => {
    for (let i = idx; i > 0; i--) {
      const s = steps[i];
      if (s && s.sectors.length) {
        const p = s.sectors[s.kind === "spare" || s.kind === "slipCopy" || s.kind === "slipWrite" ? s.sectors.length - 1 : s.kind === "readSeq" ? s.sectors.length - 1 : 0];
        return { track: trackOf(p), sector: sectorOf(p) };
      }
    }
    return { track: 0, sector: 0 };
  })();
  const color = !step ? SLATE : step.kind === "readFail" ? BAD_C : step.sectors.length ? (sectors[step.sectors[step.sectors.length - 1]].state === "empty" ? SLATE : sectors[step.sectors[step.sectors.length - 1]].color) : SLATE;
  const pages: PrepTile[] =
    story === "swap" && st.swap
      ? Object.entries(st.swap.pages).map(([name, where]) => ({
          top: k("page", { p: name }),
          sub: where === "ram" ? k("inRam") : k("inSlot", { n: where }),
          color: name === "A" ? "#2563eb" : "#d97706",
          state: where === "ram" ? "ok" : "faded",
          hot: !!step && (step.kind === "pageOut" || step.kind === "pageIn") && d.page === name,
        }))
      : [];
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "lowTrack":
        return { out: k("wire.low", { t: d.t }) };
      case "readOk":
      case "readFail":
        return { out: k("wire.read", { l: d.l }) };
      case "spare":
        return { out: k("wire.spare", { l: d.l, s: d.to }) };
      case "slipCopy":
        return { out: k("wire.copy", { l: d.l, from: d.from, to: d.to }) };
      case "pageOut":
        return { out: k("wire.out", { p: d.page, l: d.lba }) };
      case "pageIn":
        return { out: k("wire.in", { p: d.page, l: d.lba }) };
      case "partTable":
      case "mkfs":
      case "mkswap":
        return { out: k("wire.write", { what: step.kind === "partTable" ? roleName("mbr") : roleName(String(d.role ?? "swaphdr")) }) };
      default:
        return null;
    }
  })();
  const PARTS: PrepPartId[] = ["cpu", "ram", ...(pages.length ? (["pages"] as PrepPartId[]) : []), "ahci", "sata", "platter", "arm", "head", "pcb"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <PrepPc3D
        stepKey={`${story}:${os}:${method}:${swap}:${idx}`}
        flow={flow}
        color={color}
        tracks={TRACKS}
        spt={SPT}
        sectors={sectors}
        head={head}
        pages={pages}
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
        crumbs={[k("crumbs.tech"), k(`storyName.${story}`), k("crumbs.lab")]}
        lessonTo={`/topic/${LESSON[story]}`}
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
            body: <RichText text={text.body} />,
          },
        }}
      />
    </MotionBudget.Provider>
  );
}
