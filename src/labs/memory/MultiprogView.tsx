import { useMemo, useState } from "react";
import { Box, Network } from "lucide-react";
import type { MpStep } from "@/simulations/memory/multiprog";
import {
  MemoryMachine3D,
  type MachineState,
  type MemoryMachineLabels,
} from "@/visualizations/three/MemoryMachine3D";
import {
  MultiprogDiagram,
  procColor,
  type MultiprogLabels,
} from "@/visualizations/three/MultiprogDiagram";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";

type K = (key: string, p?: Record<string, string | number>) => string;

/** Multiprogramming step → 3D machine: frames coloured by owner, page reads over PCIe. */
function machineOf(s: MpStep | null, frameCount: number): MachineState | null {
  if (!s) return null;
  const frames = Array.from({ length: frameCount }, (_, i) => {
    const f = s.frames[i];
    return f
      ? {
          top: `#${i}`,
          sub: `P${f.pid}`,
          sub2: `p${f.page}`,
          color: procColor(f.pid),
        }
      : { top: `#${i}`, sub: "", color: "#ffffff" };
  });
  const flow: MachineState["flow"] =
    s.event === "hit"
      ? "mem"
      : s.event === "ioDone" && s.frame !== null
        ? "ssdIn"
        : "none";
  return {
    frames,
    active: s.frame ?? undefined,
    ramFocus: flow !== "none",
    flow,
    lit: s.event === "fault" || s.event === "hit" ? ["regs", "mmu"] : [],
    swapUsed: 0,
  };
}

/** One row per process: state, working set, frames held / allowed, faults. */
export function ProcTable({
  step,
  k,
  showAlloc,
}: {
  step: MpStep | null;
  k: K;
  showAlloc: boolean;
}) {
  if (!step) return null;
  return (
    <table className="mt-2 w-full text-[11.5px]">
      <thead>
        <tr className="text-start text-[10px] uppercase tracking-[0.08em] text-ink-soft">
          <th className="text-start font-semibold">{k("mp.col.proc")}</th>
          <th className="text-start font-semibold">{k("mp.col.state")}</th>
          <th className="text-start font-semibold">{k("mp.col.ws")}</th>
          <th className="text-end font-semibold">{k("mp.col.frames")}</th>
          <th className="text-end font-semibold">{k("mp.col.faults")}</th>
        </tr>
      </thead>
      <tbody className="font-mono">
        {step.procs.map((p) => (
          <tr
            key={p.pid}
            className={step.pid === p.pid ? "font-bold text-ink" : "text-ink"}
          >
            <td>
              <span
                className="me-1 inline-block h-2.5 w-2.5 border border-hair align-middle"
                style={{ background: procColor(p.pid) }}
                aria-hidden
              />
              P{p.pid}
            </td>
            <td className="font-sans text-[11px]">
              {k(`mp.state.${p.state}`)}
            </td>
            <td title={p.ws.join(" ")}>{p.ws.length}</td>
            <td className="text-end">
              {p.resident}
              {showAlloc ? `/${p.alloc}` : ""}
            </td>
            <td className="text-end">{p.faults}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * CPU utilization against the number of processes, from real runs of the simulation:
 * the selected policy, and global LRU as the reference. One axis, thin lines, hover tooltips.
 */
export function ThrashingChart({
  curve,
  reference,
  n,
  k,
}: {
  curve: number[];
  reference: number[] | null;
  n: number;
  k: K;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300;
  const H = 150;
  const pad = { l: 34, r: 12, t: 12, b: 28 };
  const x = (i: number) =>
    pad.l + (i / (curve.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v) * (H - pad.t - pad.b);
  const path = (c: number[]) =>
    c
      .map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .join("");
  return (
    <figure className="mt-4">
      <figcaption className="text-[12px] font-bold text-ink">
        {k("mp.chart.title")}
      </figcaption>
      {reference && (
        <div className="mt-1 flex gap-3 text-[11px] text-ink-soft">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-0.5 w-4 bg-play" aria-hidden />{" "}
            {k("mp.chart.selected")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-4 border-t-2 border-dashed border-ink-soft"
              aria-hidden
            />{" "}
            {k("mp.chart.global")}
          </span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 w-full"
        role="img"
        aria-label={k("mp.chart.title")}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--hair)"
              strokeWidth={1}
            />
            <text
              x={pad.l - 6}
              y={y(v) + 3.5}
              textAnchor="end"
              fontSize={10}
              fill="var(--ink-soft)"
            >
              {v * 100}%
            </text>
          </g>
        ))}
        {curve.map((_, i) => (
          <text
            key={i}
            x={x(i)}
            y={H - pad.b + 14}
            textAnchor="middle"
            fontSize={10}
            fill={i + 1 === n ? "var(--ink)" : "var(--ink-soft)"}
            fontWeight={i + 1 === n ? 700 : 400}
          >
            {i + 1}
          </text>
        ))}
        <text
          x={(pad.l + W - pad.r) / 2}
          y={H - 2}
          textAnchor="middle"
          fontSize={10}
          fill="var(--ink-soft)"
        >
          {k("mp.chart.x")}
        </text>
        {reference && (
          <path
            d={path(reference)}
            fill="none"
            stroke="var(--ink-soft)"
            strokeWidth={2}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        )}
        <path
          d={path(curve)}
          fill="none"
          stroke="var(--play)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {curve.map((v, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect
              x={x(i) - 14}
              y={pad.t}
              width={28}
              height={H - pad.t - pad.b}
              fill="transparent"
            />
            <circle
              cx={x(i)}
              cy={y(v)}
              r={i + 1 === n ? 5 : 4}
              fill="var(--play)"
              stroke="var(--panel)"
              strokeWidth={2}
            />
          </g>
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={pad.t}
              y2={H - pad.b}
              stroke="var(--ink-soft)"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
            <rect
              x={Math.min(x(hover) + 6, W - 128)}
              y={pad.t}
              width={122}
              height={reference ? 34 : 20}
              fill="var(--panel)"
              stroke="var(--hair)"
            />
            <text
              x={Math.min(x(hover) + 12, W - 122)}
              y={pad.t + 14}
              fontSize={10.5}
              fill="var(--ink)"
            >
              {k("mp.chart.tip", {
                n: hover + 1,
                u: Math.round(curve[hover] * 100),
              })}
            </text>
            {reference && (
              <text
                x={Math.min(x(hover) + 12, W - 122)}
                y={pad.t + 28}
                fontSize={10.5}
                fill="var(--ink-soft)"
              >
                {k("mp.chart.tipRef", {
                  u: Math.round(reference[hover] * 100),
                })}
              </text>
            )}
          </g>
        )}
      </svg>
      <table className="sr-only">
        <tbody>
          {curve.map((v, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{Math.round(v * 100)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function MultiprogView({
  step,
  frameCount,
  machineLabels,
  labels,
  k,
  freeze,
  initialView,
}: {
  step: MpStep | null;
  frameCount: number;
  machineLabels: MemoryMachineLabels;
  labels: MultiprogLabels;
  k: K;
  freeze?: number;
  initialView?: "3d" | "2d";
}) {
  const [view, setView] = useState<"3d" | "2d">(initialView ?? "2d");
  const webgl = canUseWebGL();
  const machine = useMemo(
    () => machineOf(step, frameCount),
    [step, frameCount],
  );
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-4 font-mono text-[12px] text-ink">
        <span>
          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
            {k("mp.tick")}
          </span>{" "}
          {step ? step.t : "—"}
        </span>
        <span>
          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
            {k("mp.util")}
          </span>{" "}
          {step ? `${Math.round(step.stats.util * 100)}%` : "—"}
        </span>
        <span>
          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
            {k("mp.faultsTotal")}
          </span>{" "}
          {step?.stats.faults ?? 0}
        </span>
        <span>
          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
            {k("mp.diskQueue")}
          </span>{" "}
          {step ? step.disk.queue.length + (step.disk.busy ? 1 : 0) : 0}
        </span>
      </div>
      <div className="relative min-h-0 flex-1 border border-hair">
        {!webgl ? (
          <div className="p-4 text-sm text-ink-soft">{k("vm.noWebgl")}</div>
        ) : view === "3d" ? (
          <MemoryMachine3D
            state={machine}
            frameCount={frameCount}
            labels={machineLabels}
            freeze={freeze}
          />
        ) : (
          <MultiprogDiagram
            step={step}
            frameCount={frameCount}
            labels={labels}
            freeze={freeze}
          />
        )}
        {webgl && (
          <div
            className="absolute start-2 top-2 flex border border-hair bg-panel"
            role="group"
            aria-label={k("vm.view")}
          >
            {(["3d", "2d"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                aria-pressed={view === v}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] ${view === v ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
              >
                {v === "3d" ? (
                  <Box size={13} aria-hidden />
                ) : (
                  <Network size={13} aria-hidden />
                )}
                {k(v === "3d" ? "vm.view3d" : "vm.viewTop")}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
