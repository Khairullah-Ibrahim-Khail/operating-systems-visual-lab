import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { hex, inputOf, runOverflow, type OvInput, type OvOs, type OvStep, type Protections, type Slot } from "@/simulations/security/overflow";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import type { AccessTile } from "@/visualizations/three/AccessPc3D";
import { OV_REG_ROWS, OV_STACK_ROWS, OverflowPc3D, type OvFlow, type OvPartId } from "@/visualizations/three/OverflowPc3D";
import { Segmented, SheetCard } from "@/visualizations/sheet/Card";
import { PhaseCard } from "@/visualizations/sheet/PhaseCard";
import { RichText } from "@/learning/lessons/LessonView";
import { LabShell, useNarrow } from "@/labs/shell/LabShell";

const INTERVAL = 1700;
export const PHASES = ["call", "copy", "back", "result"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: OvStep | null): Phase {
  switch (s?.kind) {
    case "copy":
      return "copy";
    case "check":
    case "ret":
      return "back";
    case "returned":
    case "hijack":
    case "fault":
    case "abort":
    case "done":
      return "result";
    default:
      return "call";
  }
}
export function flowOf(s: OvStep | null): OvFlow {
  switch (s?.kind) {
    case "call":
    case "prologue":
    case "copy":
    case "check":
    case "ret":
      return s.kind;
    case "hijack":
    case "fault":
      return "jump";
    default:
      return null;
  }
}

const OK_C = "#059669";
const BAD_C = "#dc2626";
const IN_C = "#2563eb";
const GOLD = "#b45309";
const SLATE = "#475569";
const pad = (rows: AccessTile[], n: number) => [...rows, ...Array.from({ length: Math.max(0, n - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, n);
const COMBOS: Protections[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ canary: !!(i & 1), nx: !!(i & 2), aslr: !!(i & 4) }));

/** Stack overflow lab (Module 13): a buffer overflow overwrites the return address; stack canaries, NX/DEP and ASLR each stop it in their own way. */
export default function OverflowLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`ovf.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [os, setOs] = useState<OvOs>(() => (params.get("os") === "windows" ? "windows" : "linux"));
  const [input, setInput] = useState<OvInput>(() => (params.get("input") === "normal" ? "normal" : "attack"));
  const [prot, setProt] = useState<Protections>(() => ({ canary: params.get("canary") === "1", nx: params.get("nx") === "1", aslr: params.get("aslr") === "1" }));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runOverflow(input, prot, os), [input, prot, os]);
  const combos = useMemo(() => COMBOS.map((p) => ({ p, end: runOverflow("attack", p, os) })), [os]);
  const steps = useMemo<Array<OvStep | null>>(() => [null, ...run], [run]);
  const runKey = `ovf:${input}:${+prot.canary}${+prot.nx}${+prot.aslr}:${os}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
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
  const nx = k(`nxName.${os}`);
  const canaryName = k(`canaryName.${os}`);

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${input}`;
      case "copy":
        return input === "normal" ? "copy.normal" : `copy.${d.role}`;
      case "check":
        return Number(d.ok) ? "check.ok" : `check.bad.${os}`;
      case "ret":
        return input === "normal" ? "ret.normal" : "ret.attack";
      case "fault":
        return `fault.${d.why}.${os}`;
      case "abort":
        return `abort.${os}`;
      case "prologue":
        return prot.canary ? `prologue.canary.${os}` : "prologue.plain";
      case "done":
        return `done.${d.result}`;
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, nx, canary: canaryName, rbp: String(d.rbp ?? "") };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };

  // ---- Registers: RBP is greet's frame after the prologue; LEAVE reloads it from the stack before RET.
  const prologueAt = steps.findIndex((s) => s?.kind === "prologue");
  const retAt = steps.findIndex((s) => s?.kind === "ret");
  const frameRbp = String(steps[prologueAt]?.data.rbp ?? "");
  const rbpNow = idx < prologueAt || prologueAt < 0 ? (run[0].state.slots.find((s) => s.role === "rbp")?.value ?? "") : retAt > 0 && idx >= retAt ? (steps[retAt]!.state.slots.find((s) => s.role === "rbp")?.value ?? "") : frameRbp;
  const bad = step?.kind === "hijack" || step?.kind === "fault" || step?.kind === "abort" || (step?.kind === "check" && !Number(d.ok)) || (step?.kind === "done" && d.result === "hijacked");
  const color = !step || step.kind === "start" ? SLATE : bad ? BAD_C : step.kind === "returned" || (step.kind === "done" && d.result !== "hijacked") ? OK_C : step.kind === "copy" ? (input === "attack" ? BAD_C : IN_C) : SLATE;
  const regs: AccessTile[] = [
    { top: k("regsHead"), sub: "", color: SLATE, state: "ok", hot: false },
    ...pad(
      [
        { top: "RIP", sub: st.rip, color, state: "line" as const, hot: ["call", "ret", "hijack", "returned"].includes(step?.kind ?? "") },
        { top: "RSP", sub: hex(st.rsp), color, state: "line" as const, hot: ["call", "prologue", "ret"].includes(step?.kind ?? "") },
        ...(os === "linux" ? [{ top: "RBP", sub: rbpNow, color, state: "line" as const, hot: step?.kind === "prologue" || step?.kind === "ret" }] : []),
        { top: os === "linux" ? "fs:0x28" : "__security_cookie", sub: !prot.canary ? k("off") : os === "linux" ? "0x9a3c51e07f28d200" : k("cookieSecret"), color: GOLD, state: "line" as const, hot: step?.kind === "check" },
      ],
      OV_REG_ROWS,
    ),
  ];
  const slots = st.slots;
  const n = slots.length;
  const rowOf = (i: number) => n - 1 - i; // highest address on top
  const roleName = (s: Slot) => k(`role.${s.role === "rbp" || s.role === "canary" ? `${s.role}.${os}` : s.role}`);
  const slotTile = (s: Slot, i: number): AccessTile => {
    const changed = (step?.kind === "copy" && Number(d.i) === i) || (step?.kind === "call" && s.role === "ret") || (step?.kind === "prologue" && (s.role === "rbp" || s.role === "canary")) || (step?.kind === "check" && s.role === "canary") || ((step?.kind === "ret" || step?.kind === "hijack" || step?.kind === "fault") && s.role === "ret");
    const c = s.by === "input" ? (input === "attack" ? BAD_C : IN_C) : s.role === "canary" ? GOLD : SLATE;
    return { top: roleName(s), sub: s.value, color: c, state: s.by === "garbage" ? "line" : "ok", hot: changed };
  };
  const stack: AccessTile[] = [
    { top: k("stackHead"), sub: k(prot.aslr ? "aslrOn" : "aslrOff"), color: "#334155", state: "ok", hot: false },
    ...pad(
      slots.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => slotTile(s, i)),
      OV_STACK_ROWS,
    ),
  ];
  const pieces = inputOf(input, prot.canary, os);
  const input3d: AccessTile[] = [
    { top: k(`inputHead.${input}`), sub: "", color: input === "attack" ? BAD_C : IN_C, state: "ok", hot: false },
    ...pad(
      pieces.map((p, i) => ({ top: k(`piece.${p.note}`), sub: p.text, color: input === "attack" ? BAD_C : IN_C, state: "line" as const, hot: step?.kind === "copy" && Number(d.i) === i })),
      OV_STACK_ROWS,
    ),
  ];
  const slotRow = (role: Slot["role"]) => rowOf(slots.findIndex((s) => s.role === role));
  const from = step?.kind === "copy" ? Number(d.i) : step?.kind === "check" ? slotRow("canary") : step?.kind === "ret" ? slotRow("ret") : null;
  const to = step?.kind === "copy" ? rowOf(Number(d.i)) : step?.kind === "call" ? slotRow("ret") : step?.kind === "prologue" ? slotRow(prot.canary ? "canary" : os === "linux" ? "rbp" : "pad") : step?.kind === "hijack" || (step?.kind === "fault" && d.why === "nx") ? slotRow("buf0") : null;
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "call":
        return { out: k("wire.call", { ret: d.ret }) };
      case "copy":
        return { out: String(d.text) };
      case "check":
        return { out: Number(d.ok) ? k("wire.same") : k("wire.changed") };
      case "ret":
        return { out: `RIP ← ${d.to}` };
      case "hijack":
        return { out: k("wire.hijack") };
      case "fault":
        return { out: `#PF · ${d.err}` };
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
  const resultWord = (s: OvStep[]) => {
    const e = s[s.length - 1];
    if (e.data.result === "normal") return k("res.normal");
    if (e.data.result === "hijacked") return k("res.hijacked");
    if (s.some((x) => x.kind === "abort")) return k("res.canary", { canary: canaryName });
    const f = s.find((x) => x.kind === "fault");
    return f?.data.why === "nx" ? k("res.nx", { nx }) : k("res.aslr");
  };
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
        { label: k("row.copied"), value: k("bytes", { n: st.copied }), tone: st.copied > 16 ? BAD_C : undefined },
        { label: k("row.buffer"), value: k("bytes", { n: 16 }) },
        { label: k("row.defences"), value: [prot.canary && canaryName, prot.nx && nx, prot.aslr && "ASLR"].filter(Boolean).join(", ") || k("none") },
        { label: k("row.result"), value: step?.kind === "done" ? resultWord(run) : "…", tone: step?.kind === "done" ? (bad ? BAD_C : OK_C) : undefined },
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
  const onOff = (id: keyof Protections, label: string) => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[12.5px] text-ink">{label}</span>
      <div className="w-[120px]">
        <Segmented
          label={label}
          value={prot[id] ? "on" : "off"}
          onChange={(v) => setProt((p) => ({ ...p, [id]: v === "on" }))}
          options={[
            { value: "off", label: k("off") },
            { value: "on", label: k("on") },
          ]}
        />
      </div>
    </div>
  );
  const cardB = (
    <SheetCard letter="B" title={k("cardB").toUpperCase()}>
      <div className="flex flex-col gap-4">
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("osLabel")}</div>
          <Segmented label={k("osLabel")} value={os} onChange={(o) => setOs(o as OvOs)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`os.${o}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("inputLabel")}</div>
          <Segmented label={k("inputLabel")} value={input} onChange={(v) => setInput(v as OvInput)} options={(["normal", "attack"] as const).map((v) => ({ value: v, label: k(`input.${v}`) }))} />
        </div>
        <div className="space-y-2">
          <div className="text-[13px] text-ink">{k("defLabel")}</div>
          {onOff("canary", canaryName)}
          {onOff("nx", nx)}
          {onOff("aslr", "ASLR")}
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
              <RichText text={k(`real.${os}${x}`)} />
            </p>
          ))}
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: the attack with every mix of defences --------------------------------------------------------
  const yes = (b: boolean) => (b ? "✓" : "—");
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-0.5 pr-2 font-semibold">{canaryName}</th>
            <th className="py-0.5 pr-2 font-semibold">{nx}</th>
            <th className="py-0.5 pr-2 font-semibold">ASLR</th>
            <th className="py-0.5 font-semibold">{k("col.result")}</th>
          </tr>
        </thead>
        <tbody>
          {combos.map(({ p, end }, i) => {
            const on = input === "attack" && p.canary === prot.canary && p.nx === prot.nx && p.aslr === prot.aslr;
            const hijacked = end[end.length - 1].data.result === "hijacked";
            return (
              <tr key={i} className={`border-t border-hair ${on ? "font-semibold text-ink" : "text-ink-soft"}`}>
                <td className="py-0.5 pr-2">{yes(p.canary)}</td>
                <td className="py-0.5 pr-2">{yes(p.nx)}</td>
                <td className="py-0.5 pr-2">{yes(p.aslr)}</td>
                <td className="py-0.5" style={{ color: hijacked ? BAD_C : OK_C }}>
                  {resultWord(end)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-ink-soft">{k("cardCNote")}</p>
    </SheetCard>
  );

  // ---- Detail A: the stack frame byte by byte ---------------------------------------------------------------
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <table className="text-[11.5px] tabular-nums" aria-label={k("detail")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="pr-3 font-semibold">{k("dcol.addr")}</th>
              <th className="pr-3 font-semibold">{k("dcol.what")}</th>
              <th className="font-semibold">{k("dcol.value")}</th>
            </tr>
          </thead>
          <tbody>
            {[...slots].reverse().map((s) => (
              <tr key={s.role} style={{ color: s.by === "input" && input === "attack" ? BAD_C : undefined }}>
                <td className="pr-3 font-mono">{hex(s.addr)}</td>
                <td className="pr-3">{roleName(s)}</td>
                <td className="font-mono">{s.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: OvPartId[] = ["cpu", "regs", "ram", "stack", "input"];
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: k(`callout.${x}`) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <OverflowPc3D
        stepKey={`${runKey}:${idx}`}
        flow={flowOf(step)}
        color={color}
        regs={regs}
        stack={stack}
        input={input3d}
        from={from}
        to={to}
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
        lessonTo="/topic/m13-buffer-overflow"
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
