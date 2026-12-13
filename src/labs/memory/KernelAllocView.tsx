import { useMemo, useState } from "react";
import { Box, Network } from "lucide-react";
import type {
  AllocOp,
  AllocOs,
  AllocStep,
} from "@/simulations/memory/allocators";
import { ZONE_PAGES } from "@/simulations/memory/allocators";
import {
  MemoryMachine3D,
  type MachineState,
  type MemoryMachineLabels,
} from "@/visualizations/three/MemoryMachine3D";
import {
  AllocDiagram,
  pageColor,
  type AllocDiagramLabels,
} from "@/visualizations/three/AllocDiagram";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";

type K = (key: string, p?: Record<string, string | number>) => string;

/** Allocator step → 3D machine: the zone's pages on the DIMM, coloured by what they hold. */
function machineOf(s: AllocStep | null): MachineState | null {
  if (!s) return null;
  const frames = s.frames.map((f, p) => ({
    top: `#${p}`,
    sub: f.owner
      ? f.kind === "slab"
        ? f.owner.replace(/#\d+$/, "")
        : f.owner
      : f.kind === "zeroed"
        ? "zeroed"
        : "free",
    color: pageColor(f.kind, f.owner),
  }));
  // Zeroing writes the pages; the allocators themselves only change lists and struct page entries.
  const flow: MachineState["flow"] = s.kind === "zero" ? "kernel" : "none";
  return {
    frames,
    active: s.start,
    ramFocus: s.start !== undefined,
    flow,
    lit: s.kind === "request" ? ["regs"] : [],
    swapUsed: 0,
  };
}

/** The workload as the kernel issues it; the current request is boxed. */
export function OpList({
  os,
  ops,
  current,
  k,
}: {
  os: AllocOs;
  ops: AllocOp[];
  current: number;
  k: K;
}) {
  const text = (o: AllocOp) => {
    if (o.op === "pages")
      return os === "linux"
        ? `alloc_pages(order ${Math.ceil(Math.log2(o.n))}) → ${o.who}`
        : o.contiguous
          ? `MmAllocateContiguousMemory(${o.n * 4096}) → ${o.who}`
          : `MmAllocatePagesForMdl(${o.n} page${o.n > 1 ? "s" : ""}) → ${o.who}`;
    if (o.op === "obj")
      return os === "linux"
        ? `kmalloc(${o.size}) → ${o.who}`
        : `ExAllocatePool2(${o.size}, 'Drv1') → ${o.who}`;
    if (o.op === "freePages")
      return os === "linux"
        ? `__free_pages(${o.who})`
        : ops.some((x) => x.op === "pages" && x.who === o.who && x.contiguous)
          ? `MmFreeContiguousMemory(${o.who})`
          : `MmFreePagesFromMdl(${o.who})`;
    return os === "linux" ? `kfree(${o.who})` : `ExFreePool(${o.who})`;
  };
  return (
    <ol className="mt-2 space-y-0.5 font-mono text-[11.5px]">
      {ops.map((o, i) => (
        <li
          key={i}
          className={
            i === current
              ? "border border-active bg-play/10 px-1 font-bold text-ink"
              : i < current
                ? "px-1 text-ink"
                : "px-1 text-ink-soft"
          }
        >
          {i + 1}. {text(o)}
        </li>
      ))}
      <li className="pt-1 font-sans text-[11px] text-ink-soft">
        {k("ka.zone", { n: ZONE_PAGES })}
      </li>
    </ol>
  );
}

export function KernelAllocView({
  os,
  step,
  machineLabels,
  labels,
  k,
  freeze,
  initialView,
}: {
  os: AllocOs;
  step: AllocStep | null;
  machineLabels: MemoryMachineLabels;
  labels: AllocDiagramLabels;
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
          frameCount={ZONE_PAGES}
          labels={machineLabels}
          freeze={freeze}
        />
      ) : (
        <AllocDiagram os={os} step={step} labels={labels} freeze={freeze} />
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
