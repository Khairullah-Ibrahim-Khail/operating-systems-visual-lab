import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  CPU_PROGRAMS,
  DATA,
  run,
  type CpuStep,
} from "@/simulations/cpu-arch/machine";
import {
  PIPE_PROGRAMS,
  STAGES,
  chart,
  runPipeline,
  type PipeCycle,
  type PipeOptions,
} from "@/simulations/cpu-arch/pipeline";
import { PipelineScene } from "@/visualizations/three/PipelineScene";
import {
  COHERENCE_SCENARIOS,
  coherentValue,
  runCoherence,
} from "@/simulations/cpu-arch/coherence";
import { CoherenceScene } from "@/visualizations/three/CoherenceScene";
import {
  ADV_SCENARIOS,
  programFor,
  runAdvanced,
} from "@/simulations/cpu-arch/advanced";
import { AdvancedScene } from "@/visualizations/three/AdvancedScene";
import { useStepPlayer } from "@/animations/hooks/useStepPlayer";
import { usePlaybackKeys } from "@/animations/hooks/usePlaybackKeys";
import {
  ExplorerHeader,
  type PanelKey,
} from "../cpu-scheduling/explorer/ExplorerHeader";
import { PlaybackBar } from "../cpu-scheduling/explorer/PlaybackBar";
import { FloatingPlayback } from "../cpu-scheduling/explorer/FloatingPlayback";
import { CpuArchScene } from "@/visualizations/three/CpuArchScene";
import { MotionBudget, budgetFor } from "@/visualizations/three/motionBudget";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";

const STAGE_COLOR: Record<string, string> = {
  fetch: "#2563eb",
  decode: "#7c3aed",
  execute: "#d97706",
  memory: "#059669",
  writeback: "#0891b2",
  event: "#dc2626",
};

/** CPU architecture lab: the instruction cycle on a real datapath, with exceptions, interrupts and system calls. */
export default function CpuArchLab() {
  const [params] = useSearchParams();
  const all = [
    ...CPU_PROGRAMS.map((p) => p.id),
    ...PIPE_PROGRAMS.map((p) => p.id),
    ...COHERENCE_SCENARIOS.map((p) => p.id),
    ...ADV_SCENARIOS.map((p) => p.id),
  ];
  const [id, setId] = useState(() =>
    all.includes(params.get("scenario") ?? "")
      ? params.get("scenario")!
      : CPU_PROGRAMS[0].id,
  );
  if (COHERENCE_SCENARIOS.some((p) => p.id === id))
    return <CoherenceView key={id} id={id} setId={setId} />;
  if (ADV_SCENARIOS.some((p) => p.id === id))
    return <AdvancedView key={id} id={id} setId={setId} />;
  return PIPE_PROGRAMS.some((p) => p.id === id) ? (
    <PipelineView key={id} id={id} setId={setId} />
  ) : (
    <CycleView key={id} id={id} setId={setId} />
  );
}

/** Program list shared by both modes: instruction-cycle programs and pipeline programs. */
function ScenarioList({
  id,
  setId,
}: {
  id: string;
  setId: (x: string) => void;
}) {
  const { t } = useI18n();
  const item = (pid: string, title: string) => (
    <li key={pid}>
      <button
        onClick={() => setId(pid)}
        aria-current={pid === id ? "true" : undefined}
        className={`w-full border px-2 py-1.5 text-start text-[13px] ${pid === id ? "border-select bg-select/5 font-bold text-ink" : "border-transparent text-ink-soft hover:bg-xbg hover:text-ink"}`}
      >
        {title}
      </button>
    </li>
  );
  return (
    <>
      <h2 className="text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
        {t("arch.groups.cycle" as MessageKey)}
      </h2>
      <ul className="mt-1.5 space-y-1">
        {CPU_PROGRAMS.map((p) =>
          item(p.id, t(`arch.scenario.${p.id}.title` as MessageKey)),
        )}
      </ul>
      <h2 className="mt-4 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
        {t("arch.groups.pipe" as MessageKey)}
      </h2>
      <ul className="mt-1.5 space-y-1">
        {PIPE_PROGRAMS.map((p) =>
          item(p.id, t(`arch.pipe.scenario.${p.id}.title` as MessageKey)),
        )}
      </ul>
      <h2 className="mt-4 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
        {t("arch.groups.multi" as MessageKey)}
      </h2>
      <ul className="mt-1.5 space-y-1">
        {COHERENCE_SCENARIOS.map((p) =>
          item(p.id, t(`arch.coh.scenario.${p.id}.title` as MessageKey)),
        )}
      </ul>
      <h2 className="mt-4 text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
        {t("arch.groups.adv" as MessageKey)}
      </h2>
      <ul className="mt-1.5 space-y-1">
        {ADV_SCENARIOS.map((p) =>
          item(p.id, t(`arch.adv.scenario.${p.id}.title` as MessageKey)),
        )}
      </ul>
    </>
  );
}

const webglOk = (() => {
  try {
    return canUseWebGL();
  } catch {
    return false;
  }
})();

function CycleView({ id, setId }: { id: string; setId: (x: string) => void }) {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<"3d" | "2d">(() =>
    params.get("view") === "2d" ? "2d" : "3d",
  );
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: true,
  });
  const [picked, setPicked] = useState<string | null>(null);
  const webgl = useMemo(() => canUseWebGL(), []);
  const sc = CPU_PROGRAMS.find((p) => p.id === id)!;
  const steps = useMemo<Array<CpuStep | null>>(
    () => [null, ...run(sc.program)],
    [sc],
  );
  const player = useStepPlayer(steps.length, 1700, sc.id);
  usePlaybackKeys(player);
  const startStep = Number(params.get("step"));
  useEffect(() => {
    if (startStep > 0) player.seek(startStep - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const step = steps[Math.min(player.index, steps.length - 1)];
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`arch.${key}` as MessageKey, p);
  const st = step?.state;
  const labels = {
    parts: Object.fromEntries(
      [
        "PC",
        "IR",
        "MAR",
        "MDR",
        "SP",
        "FLAGS",
        "R0",
        "R1",
        "R2",
        "R3",
        "CU",
        "ALU",
        "L1I",
        "L1D",
        "RAM",
        "PIC",
        "TIMER",
        "DISK",
        "CR3",
        "L2",
        "L3",
        "MC",
        "MMU",
        "BPU",
        "CLK",
        "FPU",
        "PCIE",
        "DMA",
      ].map((x) => [x, k(`parts.${x}`)]),
    ),
    bus: k("bus"),
    memBus: k("memBus"),
    die: k("die"),
    user: k("user"),
    kernel: k("kernel"),
    hint: k("hint"),
    zoomIn: k("zoomIn"),
    zoomOut: k("zoomOut"),
    resetView: k("resetView"),
  };
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"${panels.bottom ? ` "${[panels.left && "left", "bottom", panels.right && "bottom"].filter(Boolean).join(" ")}"` : ""}`,
    gridTemplateColumns: [
      panels.left && "15rem",
      "minmax(0,1fr)",
      panels.right && "23rem",
    ]
      .filter(Boolean)
      .join(" "),
    gridTemplateRows: panels.bottom ? "minmax(0,1fr) 10rem" : "minmax(0,1fr)",
  };
  const regs = st
    ? [
        ["IF", st.ie ? 1 : 0],
        ["PC", st.PC],
        ["IR", st.IR || "—"],
        ["MAR", st.MAR],
        ["MDR", st.MDR],
        ["SP", st.SP],
        ["R0", st.regs.R0],
        ["R1", st.regs.R1],
        ["R2", st.regs.R2],
        ["R3", st.regs.R3],
        [
          "FLAGS",
          `Z${+st.flags.Z} N${+st.flags.N} C${+st.flags.C} V${+st.flags.V}`,
        ],
      ]
    : [];
  const used = new Set((step?.transfers ?? []).flatMap((x) => [x.from, x.to]));

  return (
    <div
      className="flex h-dvh flex-col gap-3 bg-xbg p-3"
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={k(`scenario.${sc.id}.title`)}
        topic={k("topic")}
        steps={steps.length}
        index={player.index}
        panels={panels}
        onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "left" }}
          >
            <ScenarioList id={id} setId={setId} />
            <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-ink">
              {t("sync.instruction")}
            </h3>
            <pre className="mt-1 bg-xbg py-1 text-[12px] leading-[1.7]">
              {sc.program.code.map((line, i) => {
                const here =
                  st &&
                  st.mode === "user" &&
                  step?.instr === line &&
                  (st.PC === i + 1 || step.stage !== "fetch" || st.PC !== i);
                return (
                  <div
                    key={i}
                    className={`px-2 ${here ? "bg-play/15 font-bold text-ink" : "text-ink-soft"}`}
                  >
                    {String(i).padStart(2, " ")} {line}
                  </div>
                );
              })}
            </pre>
          </section>
        )}

        <section
          className="relative flex min-h-0 flex-col border border-hair bg-panel p-3"
          style={{ gridArea: "center" }}
        >
          <div className="mb-2 flex">
            {(["3d", "2d"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setTab(v)}
                className={`border px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${tab === v ? "border-play bg-play text-white" : "border-hair text-ink-soft hover:text-ink"}`}
              >
                {k(v === "3d" ? "view3d" : "view2d")}
              </button>
            ))}
            {step && (
              <span
                className="ms-3 self-center text-[12px] font-bold uppercase tracking-[0.1em]"
                style={{ color: STAGE_COLOR[step.stage] }}
              >
                {k(`stageTitle.${step.stage}`)} · {step.instr}
              </span>
            )}
          </div>
          <div className="min-h-0 flex-1">
            <MotionBudget.Provider value={budgetFor(1700, player.speed)}>
              {webgl ? (
                <CpuArchScene
                  step={step}
                  mode={tab}
                  labels={labels}
                  picked={picked}
                  onPick={setPicked}
                />
              ) : (
                <p className="p-4 text-[13px] text-ink-soft">
                  WebGL is not available in this browser.
                </p>
              )}
            </MotionBudget.Provider>
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>

        {panels.right && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "right" }}
            aria-live="polite"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t("explorer.panelStep")} · {player.index + 1} / {steps.length}
            </div>
            <h3
              className="mt-1 text-xl font-bold uppercase tracking-[0.06em]"
              style={{ color: step ? STAGE_COLOR[step.stage] : undefined }}
            >
              {step
                ? k(`stageTitle.${step.stage}`)
                : k(`scenario.${sc.id}.title`)}
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-ink">
              {step
                ? k(`step.${step.key}`, step.data)
                : k(`scenario.${sc.id}.about`)}
            </p>
            {step && step.transfers.length > 0 && (
              <ul className="mt-2 space-y-0.5 font-mono text-[12px] text-ink">
                {step.transfers.map((x, i) => (
                  <li key={i}>
                    {x.from} → {x.to}: <b>{x.value}</b>
                  </li>
                ))}
              </ul>
            )}
            <h4 className="mt-4 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">
              {k("regs")}
            </h4>
            <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[12px]">
              {regs.map(([r, v]) => (
                <div
                  key={r}
                  className={`flex justify-between border-b border-hair/50 ${used.has(r as never) ? "font-bold text-play" : "text-ink"}`}
                >
                  <span>{r}</span>
                  <span className="truncate ps-2">{v}</span>
                </div>
              ))}
              {st && (
                <div
                  className="col-span-2 mt-1 text-[11px] font-bold"
                  style={{
                    color: st.mode === "kernel" ? "#dc2626" : "#16a34a",
                  }}
                >
                  {(st.mode === "kernel"
                    ? k("kernel")
                    : k("user")
                  ).toUpperCase()}
                </div>
              )}
            </div>
            <h4 className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">
              {k("memory")}
            </h4>
            <div className="mt-1 grid grid-cols-4 gap-1 font-mono text-[11px]">
              {Array.from({ length: 8 }, (_, i) => DATA + i).map((a) => (
                <div key={a} className="border border-hair px-1 text-center">
                  <div className="text-ink-soft">[{a}]</div>
                  <div className="font-bold text-ink">
                    {st ? st.mem[a] : (sc.program.data?.[a] ?? 0)}
                  </div>
                </div>
              ))}
              {st &&
                st.mode === "kernel" &&
                [61, 62, 63].map((a) => (
                  <div
                    key={a}
                    className="border border-danger/50 px-1 text-center"
                  >
                    <div className="text-ink-soft">[{a}]</div>
                    <div className="font-bold text-ink">{st.mem[a]}</div>
                  </div>
                ))}
            </div>
            {st && (sc.program.irqs || st.isr.length > 0 || !st.ie) && (
              <div className="mt-3 text-[12px] text-ink">
                <h4 className="text-[11px] font-bold uppercase tracking-[0.1em]">
                  {k("irqTitle")}
                </h4>
                <p className="font-mono">
                  {k("irqState", {
                    ie: st.ie ? 1 : 0,
                    pending: st.pending.join(", ") || "—",
                    isr: st.isr.join(" → ") || "—",
                  })}
                </p>
              </div>
            )}
            {st?.pcb && (
              <div className="mt-3 text-[12px] text-ink">
                <h4 className="text-[11px] font-bold uppercase tracking-[0.1em]">
                  {k("pcbTitle")}
                </h4>
                <table className="mt-1 w-full font-mono text-[11.5px]">
                  <thead className="text-ink-soft">
                    <tr>
                      <th className="text-start">PCB</th>
                      <th className="text-start">state</th>
                      <th>PC</th>
                      <th>SP</th>
                      <th>R1</th>
                      <th>R2</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(["A", "B"] as const).map((p) => {
                      const c = st.pcb![p];
                      return (
                        <tr
                          key={p}
                          className={`border-t border-hair/60 ${st.current === p ? "font-bold text-play" : ""}`}
                        >
                          <td>{p}</td>
                          <td>{c.state}</td>
                          <td className="text-center">{c.PC}</td>
                          <td className="text-center">{c.SP}</td>
                          <td className="text-center">{c.regs.R1}</td>
                          <td className="text-center">{c.regs.R2}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-1 text-ink-soft">CR3 = {st.cr3}</p>
                {(() => {
                  const from = steps.findIndex((x) => x?.key === "irq");
                  const upto = Math.min(
                    player.index,
                    steps.findIndex((x) => x?.key === "restore"),
                  );
                  return from > 0 && player.index >= from ? (
                    <p className="text-ink-soft">
                      {k("overhead", { n: Math.max(0, upto - from + 1) })}
                    </p>
                  ) : null;
                })()}
              </div>
            )}
            <div className="mt-3 border border-hair bg-xbg p-2.5 text-[12px] text-ink">
              <div className="text-[11px] font-bold uppercase tracking-[0.1em]">
                {k("inspector")}
              </div>
              {picked ? (
                <>
                  <div className="mt-1 text-[14px] font-bold">
                    {k(`parts.${picked}`)}
                  </div>
                  <p className="mt-1 leading-relaxed">{k(`info.${picked}`)}</p>
                </>
              ) : (
                <p className="mt-1 text-ink-soft">{k("inspectHint")}</p>
              )}
            </div>
            <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
                {k("realTitle")}
              </span>
              {k("real")}
            </div>
          </section>
        )}

        {panels.bottom && (
          <section
            className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3"
            style={{ gridArea: "bottom" }}
          >
            <h2 className="text-[15px] font-bold uppercase tracking-[0.14em] text-ink">
              {t("explorer.eventFlow")}
            </h2>
            <StepLog
              steps={steps}
              index={player.index}
              onSeek={player.seek}
              k={k}
            />
          </section>
        )}
      </div>
    </div>
  );
}

function StepLog({
  steps,
  index,
  onSeek,
  k,
}: {
  steps: Array<CpuStep | null>;
  index: number;
  onSeek: (i: number) => void;
  k: (key: string) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>(
      '[data-current="true"]',
    );
    if (row && box.current)
      box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [index]);
  return (
    <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[34rem] text-[12.5px] text-ink">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
          <tr className="border-b border-hair">
            <th className="px-3 py-1.5 text-start">{k("col.n")}</th>
            <th className="px-3 py-1.5 text-start">{k("col.stage")}</th>
            <th className="px-3 py-1.5 text-start">{k("col.instr")}</th>
            <th className="px-3 py-1.5 text-start">{k("col.moves")}</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) =>
            s ? (
              <tr
                key={i}
                data-current={i === index ? "true" : undefined}
                onClick={() => onSeek(i)}
                className={`cursor-pointer border-b border-hair/50 ${i === index ? "bg-play/10" : ""} ${i > index ? "opacity-55" : ""} hover:bg-play/5`}
              >
                <td className="px-3 py-1">{i}</td>
                <td
                  className="px-3 py-1 font-bold"
                  style={{ color: STAGE_COLOR[s.stage] }}
                >
                  {k(`stageTitle.${s.stage}`)}
                </td>
                <td className="px-3 py-1 font-mono">{s.instr ?? "—"}</td>
                <td className="px-3 py-1 font-mono text-[11.5px]">
                  {s.transfers.map((x) => `${x.from}→${x.to}`).join("  ")}
                </td>
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
    </div>
  );
}

const PSTAGE_COLOR: Record<string, string> = {
  IF: "#2563eb",
  ID: "#7c3aed",
  EX: "#d97706",
  MEM: "#059669",
  WB: "#0891b2",
  stall: "#f59e0b",
  flush: "#dc2626",
};

/** Pipeline mode: the 5-stage pipeline cycle by cycle, with hazard options the learner can change. */
function PipelineView({
  id,
  setId,
}: {
  id: string;
  setId: (x: string) => void;
}) {
  const { t } = useI18n();
  const sc = PIPE_PROGRAMS.find((p) => p.id === id)!;
  const [opt, setOpt] = useState<PipeOptions>(sc.options);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: true,
  });
  const cycles = useMemo(() => runPipeline(sc.program, opt), [sc, opt]);
  const rows = useMemo(() => chart(cycles), [cycles]);
  const player = useStepPlayer(
    cycles.length + 1,
    1500,
    `${id}|${JSON.stringify(opt)}`,
  );
  usePlaybackKeys(player);
  const [params] = useSearchParams();
  useEffect(() => {
    const n = Number(params.get("step"));
    if (n > 0) player.seek(n - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`arch.pipe.${key}` as MessageKey, p);
  const cyc: PipeCycle | null =
    player.index > 0 ? cycles[player.index - 1] : null;
  const textOf = (seq: number) => rows.find((r) => r.seq === seq)?.text ?? "";
  const lines: string[] = [];
  if (cyc) {
    lines.push(k("cycle", { t: cyc.t }));
    if (cyc.stall?.reason === "raw")
      lines.push(
        k("raw", { ins: textOf(cyc.stall.seq), reg: cyc.stall.reg ?? "" }),
      );
    else if (cyc.stall?.reason === "loaduse")
      lines.push(
        k("loaduse", { ins: textOf(cyc.stall.seq), reg: cyc.stall.reg ?? "" }),
      );
    else if (cyc.stall?.reason === "struct") lines.push(k("struct"));
    else lines.push(k("advance"));
    cyc.forwards.forEach((f) =>
      lines.push(
        k("forward", { reg: f.reg, from: f.from, operand: f.operand }),
      ),
    );
    if (cyc.predict)
      lines.push(
        k("predict", {
          ins: textOf(cyc.predict.seq),
          taken: k(cyc.predict.taken ? "taken" : "notTaken"),
        }),
      );
    if (cyc.resolve)
      lines.push(
        k(cyc.resolve.correct ? "right" : "wrong", {
          taken: k(cyc.resolve.taken ? "taken" : "notTaken"),
          target: cyc.flush?.target ?? "",
        }),
      );
    if (cyc.retired !== null)
      lines.push(
        k(
          /^(BNE|BEQ|STORE|NOP)/.test(textOf(cyc.retired))
            ? "retireNoWrite"
            : "retire",
          { ins: textOf(cyc.retired) },
        ),
      );
  }
  const st = cyc?.stats ?? { cycles: 0, retired: 0, stalls: 0, flushes: 0 };
  const total = cycles.at(-1)!.stats;
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"${panels.bottom ? ` "${[panels.left && "left", "bottom", panels.right && "bottom"].filter(Boolean).join(" ")}"` : ""}`,
    gridTemplateColumns: [
      panels.left && "15rem",
      "minmax(0,1fr)",
      panels.right && "23rem",
    ]
      .filter(Boolean)
      .join(" "),
    gridTemplateRows: panels.bottom ? "minmax(0,1fr) 13rem" : "minmax(0,1fr)",
  };
  const toggle = (label: string, on: boolean, set: (v: boolean) => void) => (
    <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-bold text-ink">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => set(e.target.checked)}
      />
      {label}
    </label>
  );
  return (
    <div
      className="flex h-dvh flex-col gap-3 bg-xbg p-3"
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={k(`scenario.${id}.title`)}
        topic={t("arch.topic" as MessageKey)}
        steps={cycles.length + 1}
        index={player.index}
        panels={panels}
        onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "left" }}
          >
            <ScenarioList id={id} setId={setId} />
            <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-ink">
              {t("sync.instruction")}
            </h3>
            <pre className="mt-1 bg-xbg py-1 text-[12px] leading-[1.7]">
              {sc.program.code.map((line, i) => (
                <div
                  key={i}
                  className={`px-2 ${cyc && STAGES.some((s) => cyc.stages[s]?.pc === i && !cyc.stages[s]?.wrong) ? "font-bold text-ink" : "text-ink-soft"}`}
                >
                  {String(i).padStart(2, " ")} {line}
                </div>
              ))}
            </pre>
          </section>
        )}
        <section
          className="relative flex min-h-0 flex-col border border-hair bg-panel p-3"
          style={{ gridArea: "center" }}
        >
          <div className="mb-2 flex flex-wrap items-center gap-4">
            {toggle(k("opts.forwarding"), opt.forwarding, (v) =>
              setOpt((o) => ({ ...o, forwarding: v })),
            )}
            {toggle(k("opts.unified"), opt.unifiedMemory, (v) =>
              setOpt((o) => ({ ...o, unifiedMemory: v })),
            )}
            <label className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
              {k("opts.predictor")}
              <select
                value={opt.predictor}
                onChange={(e) =>
                  setOpt((o) => ({
                    ...o,
                    predictor: e.target.value as PipeOptions["predictor"],
                  }))
                }
                className="border border-hair bg-panel px-1 py-0.5 text-[12px]"
              >
                <option value="not-taken">{k("opts.notTaken")}</option>
                <option value="2bit">{k("opts.twoBit")}</option>
              </select>
            </label>
          </div>
          <div className="min-h-0 flex-1">
            <MotionBudget.Provider value={budgetFor(1500, player.speed)}>
              {webglOk ? (
                <PipelineScene
                  cycle={cyc}
                  options={opt}
                  labels={{
                    stage: Object.fromEntries(
                      STAGES.map((s) => [s, k(`stage.${s}`)]),
                    ) as Record<(typeof STAGES)[number], string>,
                    icache: k("icache"),
                    dcache: k("dcache"),
                    memory: k("memory"),
                    regfile: k("regfile"),
                    bubble: k("bubble"),
                    flushed: k("flushed"),
                    fwd: k("fwd"),
                    hint: t("arch.hint" as MessageKey),
                    zoomIn: t("arch.zoomIn" as MessageKey),
                    zoomOut: t("arch.zoomOut" as MessageKey),
                    resetView: t("arch.resetView" as MessageKey),
                  }}
                />
              ) : (
                <p className="p-4 text-[13px] text-ink-soft">
                  WebGL is not available in this browser.
                </p>
              )}
            </MotionBudget.Provider>
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>
        {panels.right && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "right" }}
            aria-live="polite"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t("explorer.panelStep")} · {player.index + 1} /{" "}
              {cycles.length + 1}
            </div>
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">
              {cyc
                ? `${k("stats.cycles").slice(0, -1)} ${cyc.t}`
                : k(`scenario.${id}.title`)}
            </h3>
            {cyc ? (
              lines.map((l, i) => (
                <p
                  key={i}
                  className={`mt-2 text-[13px] leading-relaxed ${i === 0 ? "font-bold text-ink" : "text-ink"}`}
                >
                  {l}
                </p>
              ))
            ) : (
              <>
                <p className="mt-2 text-[13px] leading-relaxed text-ink">
                  {k(`scenario.${id}.about`)}
                </p>
                <p className="mt-2 text-[12px] text-ink-soft">{k("start")}</p>
              </>
            )}
            <div className="mt-4 grid grid-cols-5 gap-1 text-center font-mono text-[11px]">
              {(["cycles", "retired", "cpi", "stalls", "flushes"] as const).map(
                (x) => (
                  <div key={x} className="border border-hair px-1 py-1">
                    <div className="text-ink-soft">{k(`stats.${x}`)}</div>
                    <div className="text-[13px] font-bold text-ink">
                      {x === "cpi"
                        ? st.retired
                          ? (st.cycles / st.retired).toFixed(2)
                          : "—"
                        : st[x]}
                    </div>
                  </div>
                ),
              )}
            </div>
            <div className="mt-1 text-[11px] text-ink-soft">
              {k("stats.cycles")}: {total.cycles} · CPI{" "}
              {(total.cycles / Math.max(1, total.retired)).toFixed(2)}
            </div>
            <h4 className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">
              {t("arch.regs" as MessageKey)}
            </h4>
            <div className="mt-1 grid grid-cols-3 gap-x-3 font-mono text-[12px]">
              {Object.entries(
                cyc?.regs ?? { R0: 0, ...(sc.program.regs ?? {}) },
              ).map(([r, v]) => (
                <div
                  key={r}
                  className="flex justify-between border-b border-hair/50"
                >
                  <span>{r}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
            {opt.predictor === "2bit" && (
              <>
                <h4 className="mt-3 text-[11px] font-bold uppercase tracking-[0.1em] text-ink">
                  {k("counters")}
                </h4>
                <div className="mt-1 font-mono text-[12px] text-ink">
                  {Object.entries(cyc?.counters ?? {})
                    .map(([pc, v]) => `[${pc}] = ${v}`)
                    .join("   ") || "—"}
                </div>
              </>
            )}
            <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
                {t("arch.realTitle" as MessageKey)}
              </span>
              {k("real")}
            </div>
          </section>
        )}
        {panels.bottom && (
          <section
            className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3"
            style={{ gridArea: "bottom" }}
          >
            <h2 className="text-[13px] font-bold uppercase tracking-[0.12em] text-ink">
              {k("chartTitle")}
            </h2>
            <div className="mt-2 min-h-0 flex-1 overflow-auto">
              <table className="text-[11px] text-ink">
                <thead className="sticky top-0 bg-panel">
                  <tr>
                    <th className="px-2 text-start">#</th>
                    <th className="px-2 text-start">{t("sync.instruction")}</th>
                    {cycles.map((c) => (
                      <th
                        key={c.t}
                        className={`w-9 text-center font-mono ${cyc?.t === c.t ? "bg-play/15" : ""}`}
                      >
                        {c.t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.seq} className="border-t border-hair/50">
                      <td className="px-2 font-mono">{r.pc}</td>
                      <td className="whitespace-nowrap px-2 font-mono">
                        {r.text}
                      </td>
                      {cycles.map((c) => {
                        const v = r.cells[c.t];
                        const shown = player.index > 0 && c.t <= (cyc?.t ?? 0);
                        return (
                          <td
                            key={c.t}
                            className={`text-center font-mono font-bold ${cyc?.t === c.t ? "bg-play/10" : ""}`}
                            style={{
                              color: shown && v ? PSTAGE_COLOR[v] : undefined,
                            }}
                          >
                            {shown && v
                              ? v === "stall"
                                ? "··"
                                : v === "flush"
                                  ? "✕"
                                  : v
                              : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Multicore mode: MESI cache coherence and races between cores. */
function CoherenceView({
  id,
  setId,
}: {
  id: string;
  setId: (x: string) => void;
}) {
  const { t } = useI18n();
  const sc = COHERENCE_SCENARIOS.find((p) => p.id === id)!;
  const steps = useMemo(() => runCoherence(sc.cores, sc.ops, sc.memory), [sc]);
  const player = useStepPlayer(steps.length + 1, 1800, id);
  usePlaybackKeys(player);
  const [params] = useSearchParams();
  useEffect(() => {
    const n = Number(params.get("step"));
    if (n > 0) player.seek(n - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: false,
  });
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`arch.coh.${key}` as MessageKey, p);
  const step = player.index > 0 ? steps[player.index - 1] : null;
  const addrs = [...new Set(sc.ops.map((o) => o.addr))];
  const buffers = sc.ops.some((o) => o.op === "set");
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"`,
    gridTemplateColumns: [
      panels.left && "15rem",
      "minmax(0,1fr)",
      panels.right && "23rem",
    ]
      .filter(Boolean)
      .join(" "),
    gridTemplateRows: "minmax(0,1fr)",
  };
  const addr = step?.drained[0]?.addr ?? step?.op.addr ?? addrs[0];
  const line = step?.state.caches[step.op.core][addr];
  return (
    <div
      className="flex h-dvh flex-col gap-3 bg-xbg p-3"
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={k(`scenario.${id}.title`)}
        topic={t("arch.topic" as MessageKey)}
        steps={steps.length + 1}
        index={player.index}
        panels={panels}
        onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "left" }}
          >
            <ScenarioList id={id} setId={setId} />
            <h3 className="mt-4 text-[12px] font-bold uppercase tracking-[0.08em] text-ink">
              {t("sync.instruction")}
            </h3>
            <ol className="mt-1 space-y-0.5 font-mono text-[12px]">
              {sc.ops.map((o, i) => (
                <li
                  key={i}
                  className={`px-2 ${player.index - 1 === i ? "bg-play/15 font-bold text-ink" : "text-ink-soft"}`}
                >
                  core {o.core}:{" "}
                  {o.op === "atomic"
                    ? `LOCK XADD [${o.addr}], 1`
                    : o.op === "load"
                      ? `LOAD R, [${o.addr}]`
                      : o.op === "store"
                        ? `STORE R, [${o.addr}]`
                        : o.op === "set"
                          ? `MOV [${o.addr}], ${o.n ?? 1}`
                          : o.op === "fence"
                            ? "MFENCE"
                            : o.op === "drain"
                              ? k("drainOp")
                              : `ADD R, ${o.n ?? 1}`}
                </li>
              ))}
            </ol>
          </section>
        )}
        <section
          className="relative flex min-h-0 flex-col border border-hair bg-panel p-3"
          style={{ gridArea: "center" }}
        >
          <div className="mb-1 text-[11px] text-ink-soft">{k("legend")}</div>
          <div className="min-h-0 flex-1">
            <MotionBudget.Provider value={budgetFor(1800, player.speed)}>
              {webglOk ? (
                <CoherenceScene
                  cores={sc.cores}
                  addrs={addrs}
                  buffers={buffers}
                  step={step}
                  labels={{
                    ...(Object.fromEntries(
                      [
                        "core",
                        "l1",
                        "bus",
                        "l3",
                        "ram",
                        "reg",
                        "sb",
                        "empty",
                      ].map((x) => [x, k(`labels.${x}`)]),
                    ) as Record<
                      | "core"
                      | "l1"
                      | "bus"
                      | "l3"
                      | "ram"
                      | "reg"
                      | "sb"
                      | "empty",
                      string
                    >),
                    hint: t("arch.hint" as MessageKey),
                    zoomIn: t("arch.zoomIn" as MessageKey),
                    zoomOut: t("arch.zoomOut" as MessageKey),
                    resetView: t("arch.resetView" as MessageKey),
                  }}
                />
              ) : (
                <p className="p-4 text-[13px] text-ink-soft">
                  WebGL is not available in this browser.
                </p>
              )}
            </MotionBudget.Provider>
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>
        {panels.right && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "right" }}
            aria-live="polite"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t("explorer.panelStep")} · {player.index + 1} /{" "}
              {steps.length + 1}
            </div>
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">
              {step
                ? `core ${step.op.core} · ${step.op.op.toUpperCase()}`
                : k(`scenario.${id}.title`)}
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-ink">
              {step
                ? k(`step.${step.key}`, {
                    c: step.op.core,
                    a: addr,
                    v:
                      step.key === "bufferStore"
                        ? (step.op.n ?? 1)
                        : (line?.value ?? 0),
                    s: line?.state ?? "I",
                    r: step.state.regs[step.op.core],
                  })
                : k(`scenario.${id}.about`)}
            </p>
            {step && step.bus.length > 0 && (
              <ul className="mt-2 font-mono text-[12px] text-ink">
                {step.bus.map((b, i) => (
                  <li key={i}>
                    {b.kind}: core {b.from}
                    {b.to !== undefined ? ` → core ${b.to}` : " → bus"}
                  </li>
                ))}
              </ul>
            )}
            {addrs.map((a) => (
              <table
                key={a}
                className="mt-4 w-full font-mono text-[12px] text-ink"
              >
                <thead className="text-ink-soft">
                  <tr>
                    <th className="text-start">core</th>
                    <th className="text-start">{a}: L1</th>
                    <th>value</th>
                    <th>R</th>
                    {buffers && <th>{k("labels.sb")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: sc.cores }, (_, c) => {
                    const l = step?.state.caches[c][a];
                    const q =
                      step?.state.sb[c].filter((e) => e.addr === a) ?? [];
                    return (
                      <tr key={c} className="border-t border-hair/60">
                        <td>{c}</td>
                        <td
                          className="font-bold"
                          style={{
                            color: {
                              M: "#dc2626",
                              E: "#2563eb",
                              S: "#16a34a",
                              I: "#94a3b8",
                            }[l?.state ?? "I"],
                          }}
                        >
                          {l?.state ?? "I"}
                        </td>
                        <td className="text-center">
                          {l && l.state !== "I" ? l.value : "—"}
                        </td>
                        <td className="text-center">
                          {step?.state.regs[c] ?? 0}
                        </td>
                        {buffers && (
                          <td className="text-center text-[#b45309]">
                            {q.length ? q.map((e) => e.value).join(", ") : "—"}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  <tr className="border-t border-hair/60">
                    <td>RAM</td>
                    <td />
                    <td className="text-center">
                      {step?.state.memory[a] ?? sc.memory[a]}
                    </td>
                    <td />
                    {buffers && <td />}
                  </tr>
                </tbody>
              </table>
            ))}
            {step && (
              <p className="mt-2 text-[12px] font-bold text-ink">
                {k("value", { a: addr, v: coherentValue(step.state, addr) })}
              </p>
            )}
            <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
                {t("arch.realTitle" as MessageKey)}
              </span>
              {k("real")}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

const ADV_CELL: Record<string, string> = {
  I: "#2563eb",
  E: "#d97706",
  D: "#16a34a",
  C: "#0891b2",
  X: "#dc2626",
};

/** Advanced execution: superscalar, out-of-order, speculation, SMT, SIMD and micro-ops. */
function AdvancedView({
  id,
  setId,
}: {
  id: string;
  setId: (x: string) => void;
}) {
  const { t } = useI18n();
  const sc = ADV_SCENARIOS.find((p) => p.id === id)!;
  const [cfgKey, setCfgKey] = useState(sc.configs[0].key);
  const cfg = sc.configs.find((c) => c.key === cfgKey)!.cfg;
  const prog = useMemo(() => programFor(sc, cfgKey), [sc, cfgKey]);
  const run = useMemo(() => runAdvanced(prog, cfg), [prog, cfg]);
  const player = useStepPlayer(run.cycles.length + 1, 1500, `${id}|${cfgKey}`);
  usePlaybackKeys(player);
  const [params] = useSearchParams();
  useEffect(() => {
    const n = Number(params.get("step"));
    if (n > 0) player.seek(n - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    left: true,
    right: true,
    bottom: true,
  });
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`arch.adv.${key}` as MessageKey, p);
  const tNow = player.index;
  const cyc = tNow > 0 ? run.cycles[tNow - 1] : null;
  const text = (ids: number[]) =>
    ids
      .map((x) => prog.find((i) => i.id === x)!.text.split("  ")[0])
      .join(", ");
  const lines: string[] = [];
  if (cyc) {
    lines.push(k("cycle", { t: cyc.t }));
    if (cyc.issued.length) lines.push(k("issued", { list: text(cyc.issued) }));
    else if (cyc.stall)
      lines.push(
        k("stall", { ins: text([cyc.stall.id]), reg: cyc.stall.waitsFor }),
      );
    else lines.push(k("idle"));
    if (cyc.completed.length)
      lines.push(k("completed", { list: text(cyc.completed) }));
    if (cyc.squashed.length)
      lines.push(k("squashed", { list: text(cyc.squashed) }));
    if (cyc.committed.length)
      lines.push(k("committed", { list: text(cyc.committed) }));
  }
  const cell = (iid: number, c: number) => {
    const tm = run.timing[iid];
    if (tm.squash === c) return "X";
    if (tm.squash !== undefined && c > tm.squash) return "";
    if (tm.commit === c) return "C";
    if (tm.issue === c) return "I";
    if (
      tm.issue !== undefined &&
      tm.done !== undefined &&
      c > tm.issue &&
      c <= tm.done
    )
      return "E";
    if (tm.done !== undefined && c === tm.done + 1 && tm.commit !== c)
      return "D";
    return "";
  };
  const gridStyle = {
    gridTemplateAreas: `"${[panels.left && "left", "center", panels.right && "right"].filter(Boolean).join(" ")}"${panels.bottom ? ` "${[panels.left && "left", "bottom", panels.right && "bottom"].filter(Boolean).join(" ")}"` : ""}`,
    gridTemplateColumns: [
      panels.left && "15rem",
      "minmax(0,1fr)",
      panels.right && "23rem",
    ]
      .filter(Boolean)
      .join(" "),
    gridTemplateRows: panels.bottom ? "minmax(0,1fr) 12rem" : "minmax(0,1fr)",
  };
  return (
    <div
      className="flex h-dvh flex-col gap-3 bg-xbg p-3"
      style={{ fontFamily: "var(--font-tech)" }}
    >
      <ExplorerHeader
        subject={k(`scenario.${id}.title`)}
        topic={t("arch.topic" as MessageKey)}
        steps={run.cycles.length + 1}
        index={player.index}
        panels={panels}
        onTogglePanel={(p) => setPanels((x) => ({ ...x, [p]: !x[p] }))}
      />
      <div className="grid min-h-0 flex-1 gap-3" style={gridStyle}>
        {panels.left && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "left" }}
          >
            <ScenarioList id={id} setId={setId} />
          </section>
        )}
        <section
          className="relative flex min-h-0 flex-col border border-hair bg-panel p-3"
          style={{ gridArea: "center" }}
        >
          <div className="mb-2 flex flex-wrap gap-1">
            {sc.configs.map((c) => (
              <button
                key={c.key}
                onClick={() => setCfgKey(c.key)}
                className={`border px-3 py-1 text-[12px] font-bold ${cfgKey === c.key ? "border-play bg-play text-white" : "border-hair text-ink-soft hover:text-ink"}`}
              >
                {k(`cfg.${c.key}`)}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            {webglOk ? (
              <AdvancedScene
                prog={prog}
                run={run}
                t={tNow}
                width={cfg.width}
                labels={{
                  ...(Object.fromEntries(
                    ["front", "rob", "units", "unit", "commit"].map((x) => [
                      x,
                      k(`labels.${x}`),
                    ]),
                  ) as Record<
                    "front" | "rob" | "units" | "unit" | "commit",
                    string
                  >),
                  ...(Object.fromEntries(
                    [
                      "waiting",
                      "executing",
                      "done",
                      "committed",
                      "squashed",
                    ].map((x) => [x, k(`states.${x}`)]),
                  ) as Record<
                    "waiting" | "executing" | "done" | "committed" | "squashed",
                    string
                  >),
                  hint: t("arch.hint" as MessageKey),
                  zoomIn: t("arch.zoomIn" as MessageKey),
                  zoomOut: t("arch.zoomOut" as MessageKey),
                  resetView: t("arch.resetView" as MessageKey),
                }}
              />
            ) : (
              <p className="p-4 text-[13px] text-ink-soft">
                WebGL is not available in this browser.
              </p>
            )}
          </div>
          <FloatingPlayback>
            <PlaybackBar player={player} />
          </FloatingPlayback>
        </section>
        {panels.right && (
          <section
            className="flex min-h-0 flex-col overflow-y-auto border border-hair bg-panel p-4"
            style={{ gridArea: "right" }}
            aria-live="polite"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
              {t("explorer.panelStep")} · {player.index + 1} /{" "}
              {run.cycles.length + 1}
            </div>
            <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">
              {cyc ? `t = ${cyc.t}` : k(`scenario.${id}.title`)}
            </h3>
            {cyc ? (
              lines.map((l, i) => (
                <p
                  key={i}
                  className={`mt-2 text-[13px] leading-relaxed text-ink ${i === 0 ? "font-bold" : ""}`}
                >
                  {l}
                </p>
              ))
            ) : (
              <p className="mt-2 text-[13px] leading-relaxed text-ink">
                {k(`scenario.${id}.about`)}
              </p>
            )}
            <div className="mt-4 border border-hair bg-xbg p-2.5 text-[12px] text-ink">
              {sc.configs.map((c) => {
                const r = runAdvanced(programFor(sc, c.key), c.cfg);
                return (
                  <div
                    key={c.key}
                    className={c.key === cfgKey ? "font-bold" : ""}
                  >
                    {k(`cfg.${c.key}`)}:{" "}
                    {k("stats", {
                      n: r.stats.committed,
                      c: r.stats.cycles,
                      ipc: r.stats.ipc.toFixed(2),
                    })}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
              <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
                {t("arch.realTitle" as MessageKey)}
              </span>
              {k("real")}
            </div>
          </section>
        )}
        {panels.bottom && (
          <section
            className="flex min-h-0 flex-col border border-hair bg-panel px-4 pt-3"
            style={{ gridArea: "bottom" }}
          >
            <h2 className="text-[13px] font-bold uppercase tracking-[0.12em] text-ink">
              {k("timeline")}
            </h2>
            <div className="mt-2 min-h-0 flex-1 overflow-auto">
              <table className="text-[11px] text-ink">
                <thead className="sticky top-0 bg-panel">
                  <tr>
                    <th className="px-2 text-start">{t("sync.instruction")}</th>
                    {run.cycles.map((c) => (
                      <th
                        key={c.t}
                        className={`w-7 text-center font-mono ${tNow === c.t ? "bg-play/15" : ""}`}
                      >
                        {c.t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {prog.map((ins) => (
                    <tr key={ins.id} className="border-t border-hair/50">
                      <td className="whitespace-nowrap px-2 font-mono">
                        {ins.text}
                      </td>
                      {run.cycles.map((c) => {
                        const v = c.t <= tNow ? cell(ins.id, c.t) : "";
                        return (
                          <td
                            key={c.t}
                            className={`text-center font-mono font-bold ${tNow === c.t ? "bg-play/10" : ""}`}
                            style={{ color: ADV_CELL[v] }}
                          >
                            {v}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
