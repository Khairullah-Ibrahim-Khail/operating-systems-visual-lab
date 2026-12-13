import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { RING_STORIES, hex, mmuCheck, pageOf, runRings, storiesFor, type Page, type RingOs, type RingStep, type RingStory } from "@/simulations/security/rings";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import type { AccessTile } from "@/visualizations/three/AccessPc3D";
import { REG_ROWS, RingsPc3D, TABLE_ROWS, type RingsFlow, type RingsPartId } from "@/visualizations/three/RingsPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1700;
export const PHASES = ["user", "enter", "kernel", "back"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: RingStep | null): Phase {
  switch (s?.kind) {
    case "fault":
    case "trap":
      return "enter";
    case "kernel":
    case "switch":
    case "end":
      return "kernel";
    case "return":
    case "done":
      return "back";
    default:
      return "user";
  }
}
export function flowOf(s: RingStep | null): RingsFlow {
  switch (s?.kind) {
    case "access":
      return "access";
    case "fault":
      return "fault";
    case "trap":
      return "trap";
    case "return":
      return "return";
    case "switch":
      return "switch";
    case "kernel":
      return s.data.what === "write" ? "kernel" : null;
    default:
      return null;
  }
}

const USER_C = "#2563eb";
const KERNEL_C = "#d97706";
const FAULT_C = "#dc2626";
const SLATE = "#475569";
const pad = (rows: AccessTile[], n: number) => [...rows, ...Array.from({ length: Math.max(0, n - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, n);
const bits = (p: Page) => `r${p.w ? "w" : "-"}${p.nx ? "-" : "x"}`;

/** User and kernel mode lab (Module 13): the CPU's privilege level, system calls, privileged instructions, page protection bits and separate address spaces — x86-64 on Linux and Windows, arm64 on Linux. */
export default function RingsLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`rng.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<RingOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [story, setStory] = useState<RingStory>(() => {
    const s = params.get("story") as RingStory | null;
    return s && RING_STORIES.includes(s) && (s !== "arm" || params.get("os") !== "windows") ? s : "syscall";
  });
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runRings(story, os), [story, os]);
  const steps = useMemo<Array<RingStep | null>>(() => [null, ...run], [run]);
  const player = useStepPlayer(steps.length, INTERVAL, `rng:${story}:${os}`);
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
  const arm = st.arch === "arm";
  const phase = phaseOf(step);
  const phIdx = PHASES.indexOf(phase);
  const phaseNames = PHASES.map((x) => k(`phase.${x}`));
  const sysKey = arm ? "arm" : os;
  // The access the MMU checked: on its own step, and on the #PF trap that follows it.
  const checked = (() => {
    for (let i = idx; i > 0; i--) {
      const s = steps[i];
      if (!s) break;
      if (s.kind === "access" || s.kind === "fault") return s;
      if (s.kind !== "trap" || i !== idx) break;
    }
    return null;
  })();

  // ---- Words ------------------------------------------------------------------------------------------------
  const vars: Record<string, string | number> = { ...d, instr: step?.instr ?? "", proc: st.proc };
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${story}`;
      case "user":
        if (arm) return d.r ? `user.arm_${String(d.r).toLowerCase()}` : "user.arm_arg";
        if (story === "syscall") return os === "linux" ? `user.${d.what}` : `user.w_${d.what}`;
        return "user.plain";
      case "access":
        return "access";
      case "fault":
        return `fault.${d.why}`;
      case "trap":
        if (story === "syscall") return `trap.syscall.${os}`;
        if (arm) return "trap.svc";
        if (d.name === "#GP") return `trap.gp.${os}`;
        if (d.name === "timer") return `trap.timer.${os}`;
        return `trap.pf.${os}`;
      case "kernel":
        if (d.what === "entry") return `kernel.entry.${sysKey}`;
        if (d.what === "write") return `kernel.write.${sysKey}`;
        return `kernel.kill.${os}.${d.cause}`;
      case "end":
        return `end.${os}`;
      case "restart":
        return "restart";
      case "switch":
        return `switch.${os}`;
      case "return":
        return arm ? "return.eret" : story === "isolation" ? "return.iret" : `return.sysret.${os}`;
      default:
        return `done.${story}`;
    }
  })();
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };

  // ---- The panels -----------------------------------------------------------------------------------------
  const faulted = step?.kind === "fault" || (step?.kind === "trap" && d.name !== "timer" && story !== "syscall" && !arm) || step?.kind === "end";
  const color = !step || step.kind === "start" || step.kind === "done" ? SLATE : faulted ? FAULT_C : st.mode === "kernel" ? KERNEL_C : USER_C;
  const modeWord = k(`mode.${st.mode}`);
  const regs: AccessTile[] = [
    { top: k("regsHead"), sub: modeWord, color: st.mode === "kernel" ? KERNEL_C : USER_C, state: "ok", hot: step?.kind === "trap" || step?.kind === "return" },
    ...pad(
      st.regs.map(([n, v]) => ({ top: n, sub: v, color, state: "line" as const, hot: !!step && st.changed.includes(n) })),
      REG_ROWS,
    ),
  ];
  const pages = st.tables[st.proc];
  const hotPage = checked ? pageOf(pages, parseInt(String(checked.data.va), 16)) : undefined;
  const table: AccessTile[] = [
    { top: k(arm ? "tableHead.arm" : "tableHead.x86", { p: st.proc }), sub: "", color: st.proc === "A" ? "#334155" : "#7c3aed", state: "ok", hot: step?.kind === "switch" || (step?.kind === "fault" && !hotPage) },
    ...pad(
      pages.map((p) => ({
        top: k(`page.${p.name}`),
        sub: story === "isolation" ? `${hex(p.va)} → ${k("frame")} ${hex(p.frame)}` : `${hex(p.va)}  ${p.u ? "U" : "S"} ${bits(p)}`,
        color,
        state: "line" as const,
        hot: p === hotPage,
      })),
      TABLE_ROWS,
    ),
  ];
  const levels = arm
    ? (["el3", "el2", "el1", "el0"] as const).map((x) => ({ name: k(`lv.${x}`), note: "", used: true }))
    : (["r0", "r1", "r2", "r3"] as const).map((x) => ({ name: k(`lv.${x}`), note: "", used: x === "r0" || x === "r3" }));
  const current = arm ? (st.level === 1 ? 2 : 3) : st.level === 0 ? 0 : 3;
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "access":
        return { out: d.value !== "" ? k("wire.read", { va: d.va, v: d.value }) : k("wire.ok", { va: d.va }) };
      case "fault":
        return { out: `#PF · ${d.err}` };
      case "trap":
        return { out: step.instr || k("wire.irq") };
      case "return":
        return { out: step.instr };
      case "switch":
        return { out: k("wire.cr3", { to: d.to }) };
      case "kernel":
        return d.what === "write" ? { out: k("wire.copy") } : null;
      default:
        return null;
    }
  })();

  // ---- Card A -----------------------------------------------------------------------------------------------
  const title = (
    <div>
      <h1 className="font-[Georgia,serif] text-[27px] font-semibold leading-[1.1] text-ink">
        {k("titleA")} <span style={{ color: "var(--ph2)" }}>{k("titleB")}</span>
      </h1>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{k("story")}</p>
    </div>
  );
  const kernelSteps = steps.slice(1, idx + 1).filter((s) => s?.state.mode === "kernel").length;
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
        { label: k("row.cpu"), value: arm ? "arm64" : "x86-64" },
        { label: k("row.mode"), value: modeWord, tone: st.mode === "kernel" ? KERNEL_C : USER_C },
        { label: k(arm ? "row.el" : "row.cpl"), value: String(st.level) },
        { label: k("row.kernelSteps"), value: String(kernelSteps) },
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

  // ---- Card B -----------------------------------------------------------------------------------------------
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented
            label={k("osLabel")}
            value={os}
            onChange={(o) => {
              setOs(o as RingOs);
              if (o === "windows" && story === "arm") setStory("syscall");
            }}
            options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))}
          />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("storyLabel")}</div>
          <Segmented label={k("storyLabel")} value={story} onChange={(s) => setStory(s as RingStory)} options={storiesFor(os).map((s) => ({ value: s, label: k(`storyName.${s}`) }))} />
          <p className="text-[11.5px] leading-snug text-ink-soft">
            <RichText text={k(`storyAbout.${story}`)} />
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
        <div className="space-y-2 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k(`real.label.${os}`)}</div>
          {[1, 2, 3].map((x) => (
            <p key={x}>
              <RichText text={k(`real.${story}.${story === "arm" ? "linux" : os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: user and kernel time, step by step, and what the program printed ---------------------------
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="flex gap-0.5" role="img" aria-label={k("cardC")}>
        {run.map((s, i) => {
          const done = i < idx;
          const end = s.kind === "end" || s.kind === "fault";
          const c = end ? FAULT_C : s.state.mode === "kernel" ? KERNEL_C : USER_C;
          return (
            <div key={i} className="flex flex-1 flex-col items-center gap-0.5">
              <div className="h-5 w-full rounded-[2px]" style={{ background: c, opacity: done ? 1 : 0.22, outline: i === idx - 1 ? `2px solid var(--ink, #1e2a4a)` : undefined }} />
              <div className="text-[9.5px] text-ink-soft">{s.state.mode === "kernel" ? "K" : "U"}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-ink-soft">
        <span>
          <span className="inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: USER_C }} /> {k("legend.user")}
        </span>
        <span>
          <span className="inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: KERNEL_C }} /> {k("legend.kernel")}
        </span>
        <span>
          <span className="inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: FAULT_C }} /> {k("legend.fault")}
        </span>
      </div>
      <div className="mt-2 rounded bg-[#0f172a] px-2 py-1 font-mono text-[11.5px] text-[#e2e8f0]" aria-label={k("console")}>
        <span className="text-[#94a3b8]">{k("console")}: </span>
        {st.out ? st.out.replace(/\r?\n/, "↵") : ""}
        {st.end && <span className="text-[#fca5a5]">{st.end}</span>}
      </div>
    </SheetCard>
  );

  // ---- Detail A -------------------------------------------------------------------------------------------
  const detail = (() => {
    if (checked) {
      const va = parseInt(String(checked.data.va), 16);
      const op = String(checked.data.op) as "read" | "write" | "fetch";
      const page = pageOf(checked.state.tables[checked.state.proc], va);
      const r = mmuCheck(page, op, checked.state.level === 0 ? 0 : 3);
      const why = r.ok ? null : r.why;
      const rows: Array<[string, string, boolean]> = [
        [k("mmu.present"), page ? k("yes") : k("no"), why === "notPresent"],
        [k("mmu.user"), page ? (page.u ? k("yes") : k("mmu.kernelOnly")) : "—", why === "user"],
        [k("mmu.write", { op: k(`op.${op}`) }), page ? (page.w ? k("yes") : k("mmu.readOnly")) : "—", why === "readOnly"],
        [k("mmu.exec"), page ? (page.nx ? k("mmu.nx") : k("yes")) : "—", why === "noExec"],
      ];
      const err = r.ok ? null : r.err;
      return (
        <div className="max-w-[440px] text-[12px] text-ink">
          <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailMmu", { op: k(`op.${op}`), va: hex(va) }).toUpperCase()}</div>
          <div className="rounded border border-hair bg-panel/85 p-1.5">
            <table className="text-[11.5px]" aria-label={k("detailMmuName")}>
              <tbody>
                {rows.map(([a, b, bad]) => (
                  <tr key={a} className={bad ? "font-semibold" : ""} style={{ color: bad ? FAULT_C : undefined }}>
                    <td className="pr-3">{a}</td>
                    <td>{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-[11.5px] leading-snug">
              {err === null ? (
                <RichText text={k("mmu.ok")} />
              ) : (
                <RichText text={k("mmu.err", { err: hex(err), p: err & 1, w: (err >> 1) & 1, u: (err >> 2) & 1, i: (err >> 4) & 1 })} />
              )}
            </p>
          </div>
        </div>
      );
    }
    const changed = st.changed.filter(() => !!step);
    return (
      <div className="max-w-[440px] text-[12px] text-ink">
        <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detailRegs").toUpperCase()}</div>
        <div className="rounded border border-hair bg-panel/85 p-1.5">
          {changed.length ? (
            <table className="text-[11.5px] tabular-nums" aria-label={k("detailRegs")}>
              <tbody>
                {[...new Set(changed)].map((r) => (
                  <tr key={r}>
                    <td className="pr-3 font-semibold">{r}</td>
                    <td className="font-mono">← {st.regs.find(([n]) => n === r)?.[1]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[11.5px] text-ink-soft">{k("detailNone")}</p>
          )}
        </div>
      </div>
    );
  })();

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: RingsPartId[] = ["cpu", "regs", "rings", "ram", "table"];
  const partName = (x: RingsPartId) => k(`callout.${x}.${arm ? "arm" : "x86"}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <RingsPc3D
        key={arm ? "arm" : "x86"}
        stepKey={`${story}:${os}:${idx}`}
        flow={flowOf(step)}
        color={color}
        regs={regs}
        table={table}
        levels={levels}
        current={current}
        flowTag={tag}
        callouts={callouts}
        layers={view === "2d" ? { ...layers, orbit: false } : layers}
        flat={view === "2d"}
        freeze={freeze}
        compact={narrow}
        topInset={ins.top}
        bottomInset={ins.bottom}
        partInfo={{
          names: Object.fromEntries(PARTS.map((x) => [x, partName(x)])),
          about: Object.fromEntries(PARTS.map((x) => [x, k(`aboutPart.${x}.${arm ? "arm" : "x86"}`)])),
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
        lessonTo="/topic/m13-user-kernel-mode"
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
