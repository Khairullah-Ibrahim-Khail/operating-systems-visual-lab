import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { GUEST, V_TECHS, popekGoldberg, runVcpu, type InstrId, type VHost, type VStep, type VTech } from "@/simulations/virtualization/vcpu";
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
export const PHASES = ["guest", "enter", "handle", "back"] as const;
type Phase = (typeof PHASES)[number];
export function phaseOf(s: VStep | null): Phase {
  switch (s?.kind) {
    case "trap":
    case "vmmCall":
    case "hypercall":
    case "exit":
      return "enter";
    case "emulate":
    case "handled":
    case "user":
    case "halt":
      return "handle";
    case "entry":
    case "done":
      return "back";
    default:
      return "guest";
  }
}
export function flowOf(s: VStep | null): RingsFlow {
  switch (s?.kind) {
    case "native":
    case "inline":
    case "shared":
    case "translate":
      return "access";
    case "trap":
    case "vmmCall":
    case "hypercall":
    case "exit":
      return "trap";
    case "silent":
      // POPF never reaches the hypervisor: it runs (wrongly) inside the guest, like any other instruction.
      return "access";
    case "emulate":
    case "handled":
    case "user":
    case "halt":
      return "kernel";
    case "entry":
      return "return";
    default:
      return null;
  }
}

const GUEST_C = "#2563eb";
const HYP_C = "#d97706";
const BAD_C = "#dc2626";
const OK_C = "#059669";
const SLATE = "#475569";
const pad = (rows: AccessTile[], n: number) => [...rows, ...Array.from({ length: Math.max(0, n - rows.length) }, () => ({ top: "", sub: "", color: SLATE, state: "empty" as const, hot: false }))].slice(0, n);
const hex = (n: number) => `0x${n.toString(16)}`;

/** How each instruction was handled in a run: the first step that is about it and is not plain native work. */
export function handling(run: VStep[], id: InstrId): string {
  const mine = run.filter((s) => s.data.instr === id);
  const special = mine.find((s) => s.kind !== "native" && s.kind !== "emulate" && s.kind !== "handled" && s.kind !== "user" && s.kind !== "halt" && s.kind !== "entry");
  return special ? special.kind : "native";
}

/** Hypervisor lab (Module 14): one guest kernel under trap-and-emulate, binary translation, Xen PV and VT-x. */
export default function HypervisorLab3D() {
  const { t } = useI18n();
  const k = (key: string, p?: Record<string, string | number>) => t(`virt.${key}` as MessageKey, p);
  const narrow = useNarrow();
  const [params] = useSearchParams();
  const [tech, setTech] = useState<VTech>(() => (V_TECHS.includes(params.get("tech") as VTech) ? (params.get("tech") as VTech) : "trap"));
  const [host, setHost] = useState<VHost>(() => (params.get("host") === "windows" ? "windows" : "linux"));
  const [view, setView] = useState<"3d" | "2d">(() => (params.get("view") === "2d" ? "2d" : "3d"));
  const [layers, setLayers] = useState({ flow: true, labels: true, orbit: false, follow: params.get("follow") === "1" });
  const freezeParam = params.get("freeze");
  const freeze = freezeParam === null ? undefined : Math.min(1, Math.max(0, Number(freezeParam)));
  const hw = tech === "hw";

  // ---- Engine (pure) ----------------------------------------------------------------------------------------
  const run = useMemo(() => runVcpu({ tech, host }), [tech, host]);
  const steps = useMemo<Array<VStep | null>>(() => [null, ...run], [run]);
  const runKey = `virt:${tech}:${host}`;
  const player = useStepPlayer(steps.length, INTERVAL, runKey);
  usePlaybackKeys(player);
  useEffect(() => {
    const at = params.get("at");
    const n = Number(params.get("step"));
    const first = Number.isInteger(n) && n > 0 && n < steps.length ? n : at ? steps.findIndex((s) => s?.kind === at) : -1;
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
  const code = (id: InstrId) => k(`code.${id}.${hw ? "x64" : "x86"}`);

  // ---- Words ------------------------------------------------------------------------------------------------
  const key = (() => {
    if (!step) return "intro";
    switch (step.kind) {
      case "start":
        return `start.${tech}`;
      case "native":
        return hw && step.data.instr !== "add" ? `native.hw.${step.data.instr}` : "native.add";
      case "trap":
      case "emulate":
      case "inline":
      case "shared":
      case "vmmCall":
      case "hypercall":
      case "handled":
        return `${step.kind}.${step.data.instr}`;
      case "exit":
        return `exit.${step.data.instr}`;
      case "user":
      case "halt":
      case "entry":
        return `${step.kind}.${host}`;
      case "done":
        return `done.${tech}`;
      default:
        return step.kind;
    }
  })();
  const vars: Record<string, string | number> = { ...d, code: d.instr ? code(d.instr as InstrId) : "", cr3: hex(st.guestCr3) };
  const text = { title: k(`title.${key}`, vars), body: [k(`step.${key}`, vars)] };
  const color = !step || step.kind === "start" ? SLATE : st.wrong && step.kind === "silent" ? BAD_C : st.level === "hyp" ? HYP_C : step.kind === "done" ? (st.wrong ? BAD_C : OK_C) : GUEST_C;

  // ---- Panels: straight from the engine's state --------------------------------------------------------------
  const line = (top: string, sub: string, c: string, hot = false): AccessTile => ({ top, sub, color: c, state: "line", hot });
  const levelWord = k(`level.${hw ? "hw" : "ring"}.${st.level}`);
  const counter = hw ? ["exits", st.exits] : tech === "trap" ? ["traps", st.traps] : tech === "bt" ? ["vmmCalls", st.vmmCalls] : ["hypercalls", st.hypercalls];
  const regs: AccessTile[] = [
    { top: k("regsHead"), sub: levelWord, color: st.level === "hyp" ? HYP_C : GUEST_C, state: "ok", hot: !!step && ["trap", "exit", "entry", "hypercall", "vmmCall"].includes(step.kind) },
    ...pad(
      [
        line(k("reg.instr"), st.at ? code(st.at) : "—", color, !!st.at),
        ...(hw ? [line(k("reg.vmx"), k(`vmx.${st.vmx}`), st.vmx === "root" ? HYP_C : GUEST_C, step?.kind === "exit" || step?.kind === "entry")] : []),
        line(k("reg.realIF"), String(st.realIF), SLATE, step?.kind === "native" && (d.instr === "cli" || d.instr === "popf")),
        line(k("reg.guestIF"), String(st.guestIF), st.wrong ? BAD_C : GUEST_C, d.instr === "cli" || d.instr === "popf"),
        line(k("reg.cr3"), hex(st.guestCr3), GUEST_C, d.instr === "cr3"),
        line(k("reg.serial"), st.serial ? `"${st.serial}"` : "—", GUEST_C, d.instr === "out"),
        line(k(`count.${counter[0]}`), String(counter[1]), HYP_C, !!step && ["trap", "exit", "hypercall", "vmmCall"].includes(step.kind)),
      ],
      REG_ROWS,
    ),
  ];
  const table: AccessTile[] = [
    { top: k(hw ? "tableHead.hw" : tech === "para" ? "tableHead.para" : "tableHead.vmm"), sub: "", color: HYP_C, state: "ok", hot: st.level === "hyp" },
    ...pad(
      st.last.map(([n, v]) => line(n, v, HYP_C, st.level === "hyp")),
      TABLE_ROWS,
    ),
  ];
  const levels = (["l0", "l1", "l2", "l3"] as const).map((x) => ({ name: k(`lv.${hw ? "hw" : "ring"}.${x}`), note: "", used: x !== "l2" }));
  const current = st.level === "hyp" ? 0 : st.level === "kernel" ? 1 : 3;
  const tag = (() => {
    if (!step) return null;
    switch (step.kind) {
      case "trap":
        return { out: `#GP · ${code(d.instr as InstrId)}` };
      case "silent":
        return { out: k("wire.silent") };
      case "exit":
        return { out: k("wire.exit", { reason: d.reason }) };
      case "entry":
        return { out: "VMRESUME" };
      case "hypercall":
        return { out: String(d.call).split(" ")[0] };
      case "vmmCall":
        return { out: k("wire.vmm") };
      case "emulate":
        return { out: k("wire.back") };
      case "native":
      case "inline":
      case "shared":
        return { out: code(d.instr as InstrId) };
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
  const cardA = (
    <PhaseCard
      title={k("cardA", { i: idx + 1, n: steps.length }).toUpperCase()}
      phase={phIdx}
      names={phaseNames}
      tags={PHASES.map((x) => k(`tag.${x}`))}
      alert={step ? text.title : k("start")}
      body={
        <div className="space-y-2 [overflow-wrap:anywhere]">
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
        { label: k("row.tech"), value: k(`techName.${tech}`) },
        { label: k(`count.${counter[0]}`), value: String(counter[1]) },
        { label: k("row.result"), value: step?.kind === "done" ? (st.wrong ? k("wrong") : k("right")) : st.wrong ? k("wrong") : "…", tone: st.wrong ? BAD_C : step?.kind === "done" ? OK_C : undefined },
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
          <div className="text-[13px] text-ink">{k("techLabel")}</div>
          <div role="radiogroup" aria-label={k("techLabel")} className="grid grid-cols-2 overflow-hidden rounded-md border border-hair">
            {V_TECHS.map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={v === tech}
                onClick={() => setTech(v)}
                className={`border-hair px-1.5 py-1.5 text-[12px] font-semibold transition-colors [&:nth-child(n+3)]:border-t ${v === tech ? "bg-ink text-panel" : "text-ink hover:bg-hair/40"}`}
              >
                {k(`techName.${v}`)}
              </button>
            ))}
          </div>
        </div>
        {hw && (
          <div className="space-y-2">
            <div className="text-[13px] text-ink">{k("hostLabel")}</div>
            <Segmented label={k("hostLabel")} value={host} onChange={(o) => setHost(o as VHost)} options={(["linux", "windows"] as const).map((o) => ({ value: o, label: k(`host.${o}`) }))} />
          </div>
        )}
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
        <div className="space-y-1.5 border-t border-hair pt-3 text-[11.5px] leading-snug text-ink-soft">
          <div className="text-[13px] text-ink">{k("real.label")}</div>
          <p>
            <RichText text={k(hw ? `real.hw.${host}` : `real.${tech}`)} />
          </p>
        </div>
      </div>
    </SheetCard>
  );

  // ---- Card C: Popek–Goldberg and the four techniques side by side ------------------------------------------
  const all = useMemo(() => Object.fromEntries(V_TECHS.map((x) => [x, runVcpu({ tech: x, host })])) as Record<VTech, VStep[]>, [host]);
  const pg = popekGoldberg(GUEST);
  const yes = (b: boolean) => (b ? k("yes") : k("no"));
  const cardC = (
    <SheetCard letter="C" title={k("cardC").toUpperCase()}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11.5px]" aria-label={k("cardC")}>
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-0.5 pr-2 font-semibold">{k("col.instr")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.priv")}</th>
              <th className="py-0.5 pr-2 font-semibold">{k("col.sens")}</th>
              {V_TECHS.map((x) => (
                <th key={x} className="py-0.5 pr-2 font-semibold" style={{ color: x === tech ? "var(--ph2)" : undefined }}>
                  {k(`techShort.${x}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GUEST.map((i) => (
              <tr key={i.id} className="border-t border-hair text-ink" style={{ background: st.at === i.id ? "color-mix(in srgb, var(--ph2) 10%, transparent)" : undefined }}>
                <td className="py-0.5 pr-2 font-mono">{k(`code.${i.id}.x86`)}</td>
                <td className="py-0.5 pr-2">{yes(i.privileged)}</td>
                <td className="py-0.5 pr-2" style={{ color: i.sensitive && !i.privileged ? BAD_C : undefined }}>
                  {yes(i.sensitive)}
                </td>
                {V_TECHS.map((x) => {
                  const h = handling(all[x], i.id);
                  return (
                    <td key={x} className="py-0.5 pr-2" style={{ color: h === "silent" ? BAD_C : undefined, fontWeight: x === tech ? 700 : undefined }}>
                      {k(`how.${h}`, { reason: String(all[x].find((s) => s.kind === "exit" && s.data.instr === i.id)?.data.reason ?? "") })}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">
        <RichText text={k(pg.ok ? "pg.ok" : "pg.bad", { bad: pg.bad.map((b) => k(`code.${b}.x86`)).join(", ") })} />
      </p>
    </SheetCard>
  );

  // ---- Detail A: the guest's code, line by line -------------------------------------------------------------
  const detail = (
    <div className="max-w-[460px] text-[12px] text-ink">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{k("detail").toUpperCase()}</div>
      <div className="rounded border border-hair bg-panel/85 p-1.5">
        <table className="text-[11.5px]" aria-label={k("detail")}>
          <tbody>
            {GUEST.map((i) => {
              const now = st.at === i.id;
              const passed = !!step && run.indexOf(step) >= run.findIndex((s) => s.data.instr === i.id);
              const h = handling(run, i.id);
              return (
                <tr key={i.id} style={{ fontWeight: now ? 700 : undefined, color: now ? color : passed ? undefined : "var(--ink-soft)" }}>
                  <td className="pr-2 font-mono">{now ? "▶" : ""}</td>
                  <td className="pr-3 font-mono">{hex(i.rip)}</td>
                  <td className="pr-3 font-mono">{code(i.id)}</td>
                  <td style={{ color: passed && h === "silent" ? BAD_C : undefined }}>{passed ? k(`how.${h}`, { reason: String(run.find((s) => s.kind === "exit" && s.data.instr === i.id)?.data.reason ?? "") }) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ---- The machine ------------------------------------------------------------------------------------------
  const PARTS: RingsPartId[] = ["cpu", "regs", "rings", "ram", "table"];
  const partName = (x: RingsPartId) => k(`callout.${x}.${hw ? "hw" : x === "table" && tech === "para" ? "para" : "sw"}`);
  const callouts = PARTS.map((x, i) => ({ id: x, n: i + 1, label: partName(x) }));
  const webgl = useMemo(() => canUseWebGL(), []);
  const machine = (ins: { top: number; bottom: number }) =>
    webgl ? (
      <RingsPc3D
        stepKey={`${runKey}:${idx}`}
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
        lessonTo="/topic/m14-full-virtualization"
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
