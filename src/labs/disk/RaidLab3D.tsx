import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { DISK_TB, DISKS, FILE, RAID_LEVELS, RAID_STORIES, layout, mttdl, runRaid, smallWriteIos, survives, usableDisks, type RaidKind, type RaidLevel, type RaidStep, type RaidStory } from "@/simulations/disk/raid";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { RaidPc3D, type RaidFlow, type RaidPartId, type RaidTile } from "@/visualizations/three/RaidPc3D";
import { processHue } from "@/visualizations/processes/processColors";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1500;
export const PHASES = ["store", "change", "fail", "rebuild"] as const;
type Phase = (typeof PHASES)[number];
const STORE: RaidKind[] = ["start", "writeStripe", "read"];
const CHANGE: RaidKind[] = ["updRead", "updWrite"];
const FAIL: RaidKind[] = ["fail", "degraded", "fail2", "survive", "lost"];
export function phaseOf(s: RaidStep | null): Phase {
  if (!s || STORE.includes(s.kind)) return "store";
  if (CHANGE.includes(s.kind)) return "change";
  if (FAIL.includes(s.kind)) return "fail";
  return "rebuild";
}
export function flowOf(s: RaidStep | null): RaidFlow {
  if (!s || !s.ops.length) return null;
  return s.ops.some((o) => o.op === "w") ? "write" : "read";
}

const P_C = "#d97706";
const Q_C = "#7c3aed";
const BAD = "#dc2626";
const hex = (v: number) => v.toString(16).toUpperCase().padStart(2, "0");
const bits = (v: number) => {
  const b = v.toString(2).padStart(8, "0");
  return `${b.slice(0, 4)} ${b.slice(4)}`;
};
const ch = (v: number) => (v === 0x20 ? "␣" : String.fromCharCode(v));
const LESSON: Record<RaidLevel, string> = { raid0: "m12-raid0", raid1: "m12-raid1", raid5: "m12-raid5", raid6: "m12-raid6", raid10: "m12-raid10" };
const MTTF = 100_000;
const MTTR = 10;

/** RAID lab (Module 12): one small file on 2 or 4 disks, as RAID 0, 1, 5, 6 or 10; disks fail and are rebuilt. */
export default function RaidLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`rd.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [level, setLevel] = useState<RaidLevel>(() => RAID_LEVELS.find((l) => l === params.get("level")) ?? "raid5");
  const [story, setStory] = useState<RaidStory>(() => RAID_STORIES.find((s) => s === params.get("story")) ?? "one");
  const [os, setOs] = useState<"linux" | "windows">(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runRaid(level, story), [level, story]);
  const steps = useMemo<Array<RaidStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `${level}:${story}`);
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
  const stripes = useMemo(() => layout(level), [level]);
  const n = DISKS[level];
  const blockColor = (b: number) => `hsl(${processHue(b)}, 55%, 45%)`;
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const levelName = k(`level.${level}`);
  const d = (step?.data ?? {}) as Record<string, string | number>;

  // ---- Text ------------------------------------------------------------------------------------------------
  const vars: Record<string, string | number> = { ...d, level: levelName, n, block: d.block ?? "", tb: DISK_TB };
  const text = (() => {
    if (!step) return { title: k(`levelLong.${level}`), body: [k(`about.${level}`)] };
    let key: string = step.kind;
    switch (step.kind) {
      case "start":
      case "writeStripe":
        key = `${step.kind}.${level}`;
        break;
      case "read":
        key = level === "raid1" || level === "raid10" ? "read.mirror" : "read.one";
        break;
      case "updRead":
        key = `updRead.${level}`;
        break;
      case "updWrite":
        key = `updWrite.${level === "raid10" ? "raid1" : level}`;
        break;
      case "degraded":
        key = `degraded.${d.how}`;
        break;
      case "lost":
        key = `lost.${level === "raid10" ? "raid1" : level}`;
        break;
      case "survive":
        key = `survive.${level}`;
        break;
      case "replace":
        key = Number(d.n) > 1 ? "replace.two" : "replace.one";
        break;
      case "rebuild":
        key = `rebuild.${d.how}`;
        break;
      case "done":
        key = d.survived ? "done.ok" : "done.lost";
        break;
    }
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
  const failedNow = st.disks.map((x, i) => (x.failed ? i : -1)).filter((i) => i >= 0);
  const totalIo = st.disks.reduce((a, x) => a + x.reads + x.writes, 0);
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
        { label: k("row.file"), value: st.file.map((v) => (v === null ? "?" : ch(v))).join(""), tone: st.lost ? "var(--ph3)" : undefined },
        { label: k("row.failed"), value: failedNow.length ? failedNow.map((x) => k("diskN", { d: x })).join(", ") : k("none"), tone: failedNow.length ? "var(--ph3)" : undefined },
        { label: k("row.ios"), value: String(totalIo) },
        { label: k("row.usable"), value: `${usableDisks(level) * DISK_TB} TB / ${n * DISK_TB} TB` },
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

  const years = (h: number) => {
    const y = h / (24 * 365);
    if (y < 100) return y.toLocaleString("en", { maximumFractionDigits: 1 });
    if (y < 1e6) return Number(y.toPrecision(2)).toLocaleString("en");
    return k("million", { y: Number((y / 1e6).toPrecision(3)).toLocaleString("en") });
  };
  const th = "py-0.5 pr-2 font-semibold";
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("levelLabel")}</div>
          <Segmented label={k("levelLabel")} value={level} onChange={(l) => setLevel(l as RaidLevel)} options={RAID_LEVELS.map((l) => ({ value: l, label: k(`level.${l}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`about.${level}`)} />
          </p>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("storyLabel")}</div>
          <Segmented label={k("storyLabel")} value={story} onChange={(s) => setStory(s as RaidStory)} options={RAID_STORIES.map((s) => ({ value: s, label: k(`storyShort.${s}`) }))} />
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
              <th className={th}>{k("col.usable")}</th>
              <th className={th}>{k("col.survives")}</th>
              <th className={th}>{k("col.write")}</th>
              <th className="py-0.5 font-semibold">{k("col.mttdl")}</th>
            </tr>
          </thead>
          <tbody>
            {RAID_LEVELS.map((l) => (
              <tr key={l} className={`border-t border-hair ${l === level ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="whitespace-nowrap py-0.5 pr-2">{k(`level.${l}`)}</td>
                <td className="whitespace-nowrap py-0.5 pr-2 tabular-nums">{`${usableDisks(l) * DISK_TB} TB`}</td>
                <td className="py-0.5 pr-2 tabular-nums">{survives(l)}</td>
                <td className="py-0.5 pr-2 tabular-nums">{smallWriteIos(l)}</td>
                <td className="whitespace-nowrap py-0.5 tabular-nums">{years(mttdl(l, MTTF, MTTR))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11.5px] leading-snug text-ink-soft">
          <RichText text={k("compareNote")} />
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

  // ---- Card C: the work each disk has done so far.
  const maxIo = Math.max(1, ...run[run.length - 1].state.disks.map((x) => x.reads + x.writes));
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="space-y-1" role="img" aria-label={k("cardC")}>
        {st.disks.map((x, i) => {
          const now = step?.ops.filter((o) => o.disk === i) ?? [];
          return (
            <div key={i} className="flex items-center gap-2">
              <div className="w-14 shrink-0 text-[11px]" style={{ color: x.failed ? BAD : undefined }}>
                {k("diskN", { d: i })}
              </div>
              <div className="relative h-4 flex-1 rounded-sm bg-hair/40">
                <div className="absolute left-0 top-0.5 h-3 rounded-l-[2px]" style={{ width: `${(100 * x.reads) / maxIo}%`, background: "#2563eb" }} />
                <div className="absolute top-0.5 h-3 rounded-r-[2px]" style={{ left: `${(100 * x.reads) / maxIo}%`, width: `${(100 * x.writes) / maxIo}%`, background: "#ea580c" }} />
              </div>
              <div className="w-40 shrink-0 text-[11px] tabular-nums text-ink-soft">
                {k("ioCount", { r: x.reads, w: x.writes })}
                {now.length ? <span className="ml-1 font-semibold text-ink">{now.map((o) => (o.op === "r" ? "+r" : "+w")).join(" ")}</span> : null}
                {x.failed ? <span className="ml-1 font-semibold" style={{ color: BAD }}>{k("failedShort")}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-soft">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "#2563eb" }} />
          {k("seg.read")}
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "#ea580c" }} />
          {k("seg.write")}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k("axis")}</p>
    </SheetCard>
  );

  // ---- Detail A: the XOR worked out bit by bit (when the step computes one).
  const xor = (() => {
    if (!step) return null;
    const fromOps = (role: "data" | "any") =>
      step.ops.filter((o) => o.op === "r" && o.role !== "Q" && (role === "any" || o.role === "data" || o.role === "mirror")).map((o) => ({ label: o.role === "P" ? `P${o.s}` : `D${o.block}`, v: o.value }));
    if (step.kind === "writeStripe" && (level === "raid5" || level === "raid6")) {
      const ws = step.ops.filter((o) => o.role === "data").map((o) => ({ label: `D${o.block}`, v: o.value }));
      const p = step.ops.find((o) => o.role === "P")!;
      return { rows: ws, out: { label: `P${p.s}`, v: p.value } };
    }
    if (step.kind === "updWrite" && (level === "raid5" || level === "raid6")) {
      const P = parseInt(String(d.p), 16);
      return {
        rows: [
          { label: k("d.oldP"), v: P },
          { label: k("d.oldD", { b: d.block }), v: parseInt(String(d.old), 16) },
          { label: k("d.newD", { b: d.block }), v: parseInt(String(d.new), 16) },
        ],
        out: { label: k("d.newP"), v: parseInt(String(d.np), 16) },
      };
    }
    if (step.kind === "degraded" && d.how === "xor") return { rows: fromOps("any"), out: { label: `D${d.block}`, v: parseInt(String(d.v), 16) } };
    if (step.kind === "rebuild" && (d.how === "xor" || d.how === "recompute")) {
      const w = step.ops.filter((o) => o.op === "w");
      const target = w.find((o) => o.role !== "Q") ?? w[0];
      return { rows: fromOps(d.how === "recompute" ? "data" : "any"), out: { label: target.role === "P" ? `P${target.s}` : `D${target.block}`, v: target.value } };
    }
    return null;
  })();
  const detailText = (() => {
    if (!step) return k("d.none");
    if (step.kind === "writeStripe" && level === "raid6") return k("d.qWrite", { qsum: d.qsum, q: d.q });
    if (step.kind === "updWrite" && level === "raid6") return k("d.qUpd", { q: d.q, g: d.g, delta: d.delta, nq: d.nq });
    if (step.kind === "rebuild" && (d.how === "pq" || d.how === "q")) return k(`d.${d.how}`, { vals: d.vals, what: d.what });
    if (xor) return k("d.xor");
    return k(`d.layout.${level}`);
  })();
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        {xor && (
          <table className="font-mono text-[11.5px] tabular-nums" aria-label={k("detail")}>
            <tbody>
              {xor.rows.map((r, i) => (
                <tr key={i}>
                  <td className="pr-2 text-ink-soft">{i ? "⊕" : ""}</td>
                  <td className="pr-3">{r.label}</td>
                  <td className="pr-3">{hex(r.v)}</td>
                  <td>{bits(r.v)}</td>
                </tr>
              ))}
              <tr className="border-t border-ink font-semibold">
                <td className="pr-2">=</td>
                <td className="pr-3">{xor.out.label}</td>
                <td className="pr-3">{hex(xor.out.v)}</td>
                <td>{bits(xor.out.v)}</td>
              </tr>
            </tbody>
          </table>
        )}
        <p className={`text-[11.5px] leading-snug ${xor ? "mt-1" : ""}`}>
          <RichText text={detailText} />
        </p>
      </div>
    </div>
  );

  // ---- The machine.
  const engineIdx = idx - 1;
  const stripeOfBlock = (b: number) => stripes.find((S) => S.cells.some((c) => c.block === b))!.s;
  const writtenAt = (s: number) => run.findIndex((x) => x.kind === "writeStripe" && Number(x.data.s) === s);
  const flow = flowOf(step);
  const color = step?.kind === "fail" || step?.kind === "fail2" || step?.kind === "lost" ? BAD : step?.ops.length ? (step.ops.find((o) => o.block !== null)?.block ?? null) !== null ? blockColor(step.ops.find((o) => o.block !== null)!.block!) : P_C : "#475569";
  const disks = st.disks.map((dk, di) => {
    const tiles: RaidTile[] = stripes.map((S) => {
      const x = dk.strips.find((y) => y.s === S.s);
      const hot = !!step?.ops.some((o) => o.disk === di && o.s === S.s);
      if (!x) return { top: "—", sub: k("tile.unused"), color: "#94a3b8", state: "empty" as const, hot: false };
      const name = x.role === "P" || x.role === "Q" ? `${x.role}${S.s}` : `D${x.block}`;
      const c = x.role === "P" ? P_C : x.role === "Q" ? Q_C : blockColor(x.block!);
      if (x.value === null) {
        if (dk.failed) return { top: k("tile.bad"), sub: name, color: BAD, state: "bad" as const, hot };
        if (dk.fresh) return { top: name, sub: k("tile.fresh"), color: c, state: "empty" as const, hot };
        return { top: name, sub: k("tile.notYet"), color: c, state: "empty" as const, hot };
      }
      const top = x.role === "P" || x.role === "Q" ? `${name} · ${hex(x.value)}` : `${name} · ${hex(x.value)} ‘${ch(x.value)}’`;
      return { top, sub: k(`tile.${x.role}`, { b: x.block ?? "" }), color: c, state: "ok" as const, hot };
    });
    const busy = step?.ops.find((o) => o.disk === di)?.op ?? null;
    return { label: k("diskN", { d: di }), sub: dk.failed ? k("disk.failed") : dk.fresh ? k("disk.fresh") : k("disk.ok", { tb: DISK_TB }), failed: dk.failed, fresh: dk.fresh, busy, tiles };
  });
  const values = [...FILE];
  if (run.slice(0, Math.max(0, engineIdx + 1)).some((x) => x.kind === "updWrite")) values[1] = 0x73;
  const file = values.map((v, b) => {
    const onDisk = st.file[b];
    const written = engineIdx >= 0 && writtenAt(stripeOfBlock(b)) >= 0 && writtenAt(stripeOfBlock(b)) <= engineIdx;
    const hot = !!step?.ops.some((o) => o.block === b);
    if (onDisk === null && written) return { top: `D${b} ?`, sub: k("file.lost"), color: BAD, hot, bad: true };
    return { top: `D${b} ${hex(v)}`, sub: `‘${ch(v)}’`, color: blockColor(b), hot, bad: false };
  });
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "writeStripe":
        return { out: k("wire.write", { what: step.ops.map((o) => (o.role === "P" || o.role === "Q" ? o.role : `D${o.block}`)).join(" ") }) };
      case "read":
        return { out: k("wire.read", { b: d.block, d: d.disk }) };
      case "updRead":
        return { out: k("wire.updRead", { n: d.n }) };
      case "updWrite":
        return { out: k("wire.updWrite", { n: step.ops.length }) };
      case "degraded":
        return { out: d.how === "xor" ? `D${d.block} = ${d.sum} = ${d.v}` : k("wire.read", { b: d.block, d: d.from }) };
      case "rebuild":
        return { out: k("wire.rebuild", { what: d.what, vals: d.vals, to: d.to }) };
      default:
        return null;
    }
  })();
  const cpuBusy = !!step && ((step.kind === "writeStripe" && (level === "raid5" || level === "raid6")) || (step.kind === "updWrite" && (level === "raid5" || level === "raid6")) || (step.kind === "degraded" && d.how === "xor") || (step.kind === "rebuild" && d.how !== "copy"));
  const PARTS: RaidPartId[] = ["cpu", "ram", "file", "sata", "cable", "disk", "column"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <RaidPc3D
        stepKey={`${level}:${story}:${idx}`}
        flow={flow}
        color={color}
        cpuBusy={cpuBusy}
        disks={disks}
        file={file}
        fileTitle={k("fileTitle")}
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
        lessonTo={`/topic/${LESSON[level]}`}
        lessonLabel={k("lesson")}
        fig={k("fig")}
        figText={k("figText", { level: levelName, n, tb: DISK_TB })}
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
