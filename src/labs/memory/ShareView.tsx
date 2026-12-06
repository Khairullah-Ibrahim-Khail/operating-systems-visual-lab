import { useMemo, useState } from "react";
import { Box, Network } from "lucide-react";
import type { ShareStep } from "@/simulations/memory/sharing";
import {
  MemoryMachine3D,
  type MachineState,
  type MemoryMachineLabels,
} from "@/visualizations/three/MemoryMachine3D";
import {
  FRAME_COLOR,
  ShareDiagram,
  type ShareLabels,
} from "@/visualizations/three/ShareDiagram";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";

type K = (key: string, p?: Record<string, string | number>) => string;

function machineOf(s: ShareStep | null): MachineState | null {
  if (!s) return null;
  const frames = s.frames.map((f, i) =>
    f
      ? {
          top: `#${i}`,
          sub: f.label,
          sub2: `refs ${f.refs}`,
          color: FRAME_COLOR[f.kind],
        }
      : { top: `#${i}`, sub: "", color: "#ffffff" },
  );
  const flow: MachineState["flow"] =
    s.kind === "copy"
      ? "kernel"
      : s.kind === "majorFault"
        ? "ssdIn"
        : s.kind === "writeback"
          ? "ssdOut"
          : "none";
  return {
    frames,
    active: s.frame,
    ramFocus: s.frame !== undefined,
    flow,
    lit: s.kind === "cowFault" ? ["regs", "mmu"] : [],
    swapUsed: 0,
  };
}

export function ShareView({
  step,
  machineLabels,
  labels,
  k,
  freeze,
  initialView,
}: {
  step: ShareStep | null;
  machineLabels: MemoryMachineLabels;
  labels: ShareLabels;
  k: K;
  freeze?: number;
  initialView?: "3d" | "2d";
}) {
  const [view, setView] = useState<"3d" | "2d">(initialView ?? "2d");
  const webgl = canUseWebGL();
  const machine = useMemo(() => machineOf(step), [step]);
  return (
    <div className="relative h-full min-h-0 border border-hair">
      {!webgl ? (
        <div className="p-4 text-sm text-ink-soft">{k("vm.noWebgl")}</div>
      ) : view === "3d" ? (
        <MemoryMachine3D
          state={machine}
          frameCount={10}
          labels={machineLabels}
          freeze={freeze}
        />
      ) : (
        <ShareDiagram step={step} labels={labels} />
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
  );
}
