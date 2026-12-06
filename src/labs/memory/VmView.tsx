import { useMemo, useState } from "react";
import { Box, Network } from "lucide-react";
import type { Vma, VmOs, VmStep } from "@/simulations/memory/vm";
import { splitVa } from "@/simulations/memory/vm";
import {
  MemoryMachine3D,
  vmMachineState,
  type MemoryMachineLabels,
} from "@/visualizations/three/MemoryMachine3D";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import {
  MemoryDiagram,
  type MemoryDiagramLabels,
} from "@/visualizations/three/MemoryDiagram";

const hex12 = (n: number) => n.toString(16).padStart(12, "0");
const FIELD = ["PML4", "PDPT", "PD", "PT"];

/** The 48-bit virtual address split into its x86-64 fields; the field in use is lit. */
function AddressBar({
  step,
  k,
}: {
  step: VmStep | null;
  k: (key: string, p?: Record<string, string | number>) => string;
}) {
  const va = step?.va ?? null;
  const s = va === null ? null : splitVa(va);
  const lit =
    step?.kind === "walk"
      ? 4 - (step.level ?? 4)
      : step?.kind === "physical"
        ? 4
        : -1;
  const cell = (i: number, label: string, value: string, bits: string) => (
    <div
      className={`flex flex-col items-center border px-2 py-1 ${lit === i ? "border-active bg-play/10" : "border-hair"}`}
    >
      <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {label}
      </span>
      <span className="font-mono text-[14px] font-bold text-ink">{value}</span>
      <span className="font-mono text-[9.5px] text-ink-soft">{bits}</span>
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="me-2">
        <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          {k("vm.va")}
        </div>
        <div className="font-mono text-[17px] font-bold text-ink">
          {va === null ? "—" : `0x${hex12(va)}`}
        </div>
      </div>
      {s ? (
        <>
          {s.idx.map((v, i) =>
            cell(
              i,
              FIELD[i],
              String(v),
              k("vm.bits", { a: 47 - i * 9, b: 39 - i * 9 }),
            ),
          )}
          {cell(
            4,
            k("vm.offset"),
            `0x${s.offset.toString(16).padStart(3, "0")}`,
            k("vm.bits", { a: 11, b: 0 }),
          )}
        </>
      ) : (
        <span className="text-[12px] text-ink-soft">{k("vm.noAccess")}</span>
      )}
    </div>
  );
}

export function VmView({
  step,
  frameCount,
  labels,
  diaLabels,
  initialView = "3d",
  k,
  freeze,
}: {
  freeze?: number;
  step: VmStep | null;
  frameCount: number;
  labels: MemoryMachineLabels;
  diaLabels: MemoryDiagramLabels;
  initialView?: "3d" | "2d";
  k: (key: string, p?: Record<string, string | number>) => string;
}) {
  // Memoised so the scene only restarts its animation when the step changes.
  const machine = useMemo(
    () => vmMachineState(step, labels, frameCount),
    [step, labels, frameCount],
  );
  const [view, setView] = useState<"3d" | "2d">(initialView);
  const webgl = canUseWebGL();
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <AddressBar step={step} k={k} />
      <div className="relative min-h-0 flex-1 border border-hair">
        {!webgl ? (
          <div className="p-4 text-sm text-ink-soft">{k("vm.noWebgl")}</div>
        ) : view === "3d" ? (
          <MemoryMachine3D
            state={machine}
            frameCount={frameCount}
            labels={labels}
            freeze={freeze}
          />
        ) : (
          <MemoryDiagram
            step={step}
            frameCount={frameCount}
            labels={diaLabels}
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

/** TLB contents, CR3 and the TLB / fault / cache counters, shown beside the step explanation. */
export function VmState({
  step,
  k,
}: {
  step: VmStep | null;
  k: (key: string, p?: Record<string, string | number>) => string;
}) {
  return (
    <div className="mt-4 border border-hair p-2 text-[11.5px]">
      <div className="flex justify-between font-bold text-ink">
        <span>TLB</span>
        <span className="font-normal text-ink-soft">
          CR3 → #{step?.cr3 ?? 3}
        </span>
      </div>
      <table className="mt-1 w-full font-mono text-[11px]">
        <tbody>
          {(step?.tlb ?? []).map((e) => (
            <tr
              key={e.vpn}
              className={
                step && step.kind === "tlbHit" && e.frame === step.frame
                  ? "font-bold text-success"
                  : "text-ink"
              }
            >
              <td>0x{(e.vpn * 4096).toString(16)}</td>
              <td className="text-end">→ #{e.frame}</td>
            </tr>
          ))}
          {!step?.tlb.length && (
            <tr>
              <td className="text-ink-soft">{k("vm.tlbEmpty")}</td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="mt-1.5 border-t border-hair pt-1 text-ink-soft">
        {k("vm.stats", {
          h: step?.stats.tlbHits ?? 0,
          mi: step?.stats.minor ?? 0,
          ma: step?.stats.major ?? 0,
          so: step?.stats.swapOuts ?? 0,
        })}
      </div>
      <div className="text-ink-soft">
        {k("vm.cacheStats", {
          a: step?.stats.l1 ?? 0,
          b: step?.stats.l2 ?? 0,
          c: step?.stats.l3 ?? 0,
          d: step?.stats.ram ?? 0,
          cy: step?.stats.cycles ?? 0,
        })}
      </div>
    </div>
  );
}

/** The process's memory map, as Linux (/proc/PID/maps) or Windows (VMMap) shows it, with page states. */
export function VmMaps({
  os,
  vmas,
  step,
  k,
}: {
  os: VmOs;
  vmas: Vma[];
  step: VmStep | null;
  k: (key: string, p?: Record<string, string | number>) => string;
}) {
  const pages = step?.pages ?? [];
  return (
    <div>
      <div className="font-mono text-[10.5px] text-ink-soft">
        {os === "linux"
          ? "$ cat /proc/4242/maps"
          : "VMMap — app.exe (PID 4242)"}
      </div>
      <ul className="mt-1.5 space-y-2">
        {vmas.map((v) => {
          const active =
            step && step.va >= v.start && step.va < v.start + v.pages * 4096;
          const end = v.start + v.pages * 4096;
          return (
            <li
              key={v.name}
              className={`border p-1.5 ${active ? "border-active bg-play/5" : "border-hair"}`}
            >
              <div className="font-mono text-[10.5px] text-ink">
                {os === "linux"
                  ? `${v.start.toString(16)}-${end.toString(16)} ${v.perm}${v.kind === "file" ? "p" : "p"}`
                  : `${v.start.toString(16).toUpperCase().padStart(16, "0")}  ${v.perm}`}
              </div>
              <div className="text-[11px] font-bold text-ink">
                {k(`vm.region.${v.name}`)}{" "}
                <span className="font-normal text-ink-soft">
                  {v.file ?? k("vm.anon")}
                </span>
              </div>
              <div className="mt-1 flex gap-1">
                {pages
                  .filter((p) => p.region === v.name)
                  .map((p) => (
                    <span
                      key={p.vpn}
                      className={`border px-1 font-mono text-[10px] ${p.state === "ram" ? "border-success text-success" : p.state === "swap" ? "border-[#d97706] text-[#d97706]" : "border-hair text-ink-soft"}`}
                    >
                      {p.state === "ram"
                        ? `#${p.frame}`
                        : p.state === "swap"
                          ? k("vm.inSwap")
                          : k("vm.notLoaded")}
                    </span>
                  ))}
                {!pages.length &&
                  Array.from({ length: v.pages }, (_, i) => (
                    <span
                      key={i}
                      className="border border-hair px-1 font-mono text-[10px] text-ink-soft"
                    >
                      {k("vm.notLoaded")}
                    </span>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[10.5px] leading-snug text-ink-soft">
        {k("vm.gaps")}
      </p>
      <p className="mt-2 text-[10.5px] leading-snug text-ink-soft">
        {k("vm.cache.note")}
      </p>
    </div>
  );
}
