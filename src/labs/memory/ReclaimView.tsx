import { useMemo, useState } from "react";
import { Box, Network } from "lucide-react";
import type { ReclaimStep, Ref } from "@/simulations/memory/reclaim";
import type { ReplAlgo, ReplStep } from "@/simulations/memory/replacement";
import {
  MemoryMachine3D,
  type MachineState,
  type MemoryMachineLabels,
} from "@/visualizations/three/MemoryMachine3D";
import {
  ReclaimDiagram,
  type ReclaimDiagramState,
} from "@/visualizations/three/ReclaimDiagram";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import type { EventKind } from "@/visualizations/eventColors";

export type RcOs = "theory" | "linux" | "windows";
type K = (key: string, p?: Record<string, string | number>) => string;

/** Colour of a page by the kernel list it is on. */
export const LIST_COLOR = {
  active: "#7fd6a8",
  inactive: "#f2c46b",
  ws: "#9fb3f0",
  standby: "#79d0d6",
  modified: "#f5a76b",
  theory: "#9fb3e8",
} as const;

interface Built {
  machine: MachineState | null;
  diagram: ReclaimDiagramState | null;
}

/** Linux / Windows step → what the 3D machine and the 2D diagram show. */
function buildOs(
  os: "linux" | "windows",
  s: ReclaimStep | null,
  nFrames: number,
  k: K,
  labels: ReclaimDiagramState["labels"],
): Built {
  if (!s) return { machine: null, diagram: null };
  const frames = Array.from({ length: nFrames }, (_, i) => {
    const f = s.frames[i];
    return f
      ? {
          top: `#${i}`,
          sub: k("rc.page", { p: f.page }),
          sub2: `A${f.a} D${f.d}`,
          color: LIST_COLOR[f.list],
        }
      : { top: `#${i}`, sub: k("rc.free"), color: "#ffffff" };
  });
  const hot = (p: number) => p === s.page;
  const lanes: ReclaimDiagramState["lanes"] =
    os === "linux"
      ? [
          // Left = tail = next to leave the list.
          {
            name: k("rc.lane.active"),
            note: k("rc.lane.headTail"),
            cards: [...s.lists.active]
              .reverse()
              .map((p) => ({
                text: `p${p}`,
                sub: `A${s.frames.find((f) => f?.page === p)?.a ?? 0}`,
                color: LIST_COLOR.active,
                hot: hot(p),
              })),
          },
          {
            name: k("rc.lane.inactive"),
            note: k("rc.lane.scanTail"),
            cards: [...s.lists.inactive]
              .reverse()
              .map((p) => ({
                text: `p${p}`,
                sub: `A${s.frames.find((f) => f?.page === p)?.a ?? 0}`,
                color: LIST_COLOR.inactive,
                hot: hot(p),
              })),
          },
        ]
      : [
          {
            name: k("rc.lane.ws"),
            note: k("rc.lane.ageNote"),
            cards: s.lists.ws.map((w) => ({
              text: `p${w.page}`,
              sub: k("rc.age", { a: w.age }),
              color: LIST_COLOR.ws,
              hot: hot(w.page),
            })),
          },
          {
            name: k("rc.lane.standby"),
            note: k("rc.lane.standbyNote"),
            cards: s.lists.standby.map((p) => ({
              text: `p${p}`,
              color: LIST_COLOR.standby,
              hot: hot(p),
            })),
          },
          {
            name: k("rc.lane.modified"),
            note: k("rc.lane.modifiedNote"),
            cards: s.lists.modified.map((p) => ({
              text: `p${p}`,
              color: LIST_COLOR.modified,
              hot: hot(p),
            })),
          },
        ];
  const lit: string[] = [];
  let move: ReclaimDiagramState["move"] = "none";
  let packet = "";
  let event: EventKind = "decision";
  let flow: MachineState["flow"] = "none";
  const mlit: MachineState["lit"] = [];
  const laneOf = (name: string) =>
    (os === "linux"
      ? ["active", "inactive"]
      : ["ws", "standby", "modified"]
    ).indexOf(name);
  switch (s.kind) {
    case "hit":
      event = "run";
      if (s.data.zero) lit.push("zero", "mmu", "cpu");
      else {
        move = "access";
        flow = "mem";
        packet = `${s.ref.write ? k("rc.op.write") : k("rc.op.read")} p${s.page}`;
      }
      mlit.push("regs", "mmu");
      break;
    case "fault":
      event = "interrupt";
      move = "fault";
      packet = "#PF";
      mlit.push("regs", "mmu");
      break;
    case "zeroPage":
      event = "exit";
      lit.push("handler", "zero");
      break;
    case "zeroFill":
      event = "exit";
      move = "kernel";
      flow = "kernel";
      packet = k("rc.packet.zeros");
      lit.push(`lane:${laneOf(os === "linux" ? "inactive" : "ws")}`);
      break;
    case "swapIn":
      event = "io";
      move = "dmaIn";
      flow = "ssdIn";
      packet = "DMA 4 KiB";
      lit.push("handler", `lane:${laneOf(os === "linux" ? "inactive" : "ws")}`);
      break;
    case "softFault":
      event = "decision";
      lit.push(
        "handler",
        "ram",
        `lane:${laneOf("ws")}`,
        `lane:${laneOf(String(s.data.from))}`,
      );
      break;
    case "kswapd":
    case "age":
      lit.push("reclaimer", "lane:0");
      break;
    case "deactivate":
    case "activate":
    case "trim":
      lit.push("reclaimer", "ram", "lane:0", "lane:1");
      if (s.kind === "trim" && s.data.to === "modified") lit.push("lane:2");
      break;
    case "swapOut":
    case "write":
      event = "io";
      move = "dmaOut";
      flow = "ssdOut";
      packet = "DMA 4 KiB";
      lit.push("reclaimer", `lane:${os === "linux" ? 1 : 1}`);
      break;
    case "drop":
      event = "exit";
      lit.push("reclaimer", "ram", "lane:1");
      break;
    case "repurpose":
      event = "exit";
      lit.push("handler", "ram", "lane:1");
      break;
  }
  const ramFocus = lit.includes("ram") || flow !== "none";
  return {
    machine: {
      frames,
      active: s.frame,
      ramFocus,
      flow,
      lit: mlit,
      swapUsed: s.swap.length,
    },
    diagram: {
      frames,
      lanes,
      active: s.frame,
      lit,
      move,
      packet,
      event,
      swap: s.swap.map((p) => `p${p}`),
      zero: os === "linux" ? s.lists.zero.map((p) => `p${p}`) : null,
      labels,
    },
  };
}

/** Theory algorithm step → views; the lane shows the order in which the algorithm would evict. */
function buildTheory(
  algo: ReplAlgo,
  s: ReplStep | null,
  prev: ReplStep | null,
  nFrames: number,
  evicted: number,
  k: K,
  labels: ReclaimDiagramState["labels"],
): Built {
  if (!s) return { machine: null, diagram: null };
  const meta = (i: number) => s.meta[i];
  const info = (i: number) => {
    const m = meta(i)!;
    return algo === "fifo"
      ? `in t${m.loaded}`
      : algo === "lru"
        ? `used t${m.lastUse}`
        : algo === "opt"
          ? m.nextUse === null
            ? k("rc.never")
            : `next t${m.nextUse}`
          : algo === "clock"
            ? `ref ${m.ref}`
            : `count ${m.count}`;
  };
  const frames = Array.from({ length: nFrames }, (_, i) =>
    s.frames[i] === null
      ? { top: `#${i}`, sub: k("rc.free"), color: "#ffffff" }
      : {
          top: `#${i}`,
          sub: k("rc.page", { p: s.frames[i]! }),
          sub2: info(i),
          color: LIST_COLOR.theory,
        },
  );
  const idx = s.frames.map((_, i) => i).filter((i) => s.frames[i] !== null);
  const key = (i: number) => {
    const m = meta(i)!;
    if (algo === "fifo") return m.loaded;
    if (algo === "lru") return m.lastUse;
    if (algo === "opt") return -(m.nextUse ?? 1e9);
    if (algo === "lfu") return m.count * 1000 + m.loaded;
    if (algo === "mfu") return -m.count * 1000 + m.loaded;
    // Clock: the hand's sweep order, starting at the hand.
    return (i - s.hand + nFrames) % nFrames;
  };
  const order = [...idx].sort((a, b) => key(a) - key(b));
  const lanes = [
    {
      name: k("rc.lane.order"),
      note: k(`rc.orderNote.${algo}`),
      cards: order.map((i) => ({
        text: `p${s.frames[i]}`,
        sub: info(i),
        color: LIST_COLOR.theory,
        hot: s.frames[i] === s.page,
      })),
    },
  ];
  const hit = s.hit;
  const lit = hit ? [] : ["handler", "reclaimer", "lane:0"];
  void prev;
  return {
    machine: {
      frames,
      active: s.frame,
      ramFocus: true,
      flow: hit ? "mem" : "ssdIn",
      lit: ["regs", "mmu"],
      swapUsed: evicted,
    },
    diagram: {
      frames,
      lanes,
      active: s.frame,
      lit,
      move: hit ? "access" : "dmaIn",
      packet: hit ? `p${s.page}` : `p${s.page} · 4 KiB`,
      event: hit ? "run" : "io",
      swap: [],
      zero: null,
      labels,
    },
  };
}

/** Reference string: done references show ✓ (hit) or ✗ (fault); the current one is boxed. */
function RefStrip({
  refs,
  outcome,
  current,
  k,
}: {
  refs: Ref[];
  outcome: Array<"hit" | "fault" | null>;
  current: number;
  k: K;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="me-2 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft">
        {k("refString")}
      </span>
      {refs.map((r, i) => (
        <span
          key={i}
          className={`flex min-w-[2.1rem] flex-col items-center border px-1 py-0.5 font-mono ${i === current ? "border-active bg-play/10" : "border-hair"}`}
        >
          <span
            className={`text-[13px] font-bold ${i <= current ? "text-ink" : "text-ink-soft"}`}
          >
            {r.page}
            {r.write ? <sub className="text-[9px] font-normal">w</sub> : null}
          </span>
          <span
            className={`text-[10px] ${outcome[i] === "hit" ? "text-success" : "text-danger"}`}
          >
            {i <= current
              ? outcome[i] === "hit"
                ? "✓"
                : outcome[i] === "fault"
                  ? "✗"
                  : ""
              : " "}
          </span>
        </span>
      ))}
    </div>
  );
}

export function ReclaimView(props: {
  os: RcOs;
  algo: ReplAlgo;
  nFrames: number;
  refs: Ref[];
  osSteps: ReclaimStep[];
  theorySteps: ReplStep[];
  idx: number;
  machineLabels: MemoryMachineLabels;
  diaLabels: ReclaimDiagramState["labels"];
  k: K;
  freeze?: number;
  initialView?: "3d" | "2d";
  hint: string;
  zoom: { in: string; out: string; reset: string };
}) {
  const { os, algo, nFrames, refs, osSteps, theorySteps, idx, k } = props;
  const [view, setView] = useState<"3d" | "2d">(props.initialView ?? "3d");
  const webgl = canUseWebGL();
  const built = useMemo<Built>(() => {
    if (os === "theory") {
      const s = idx >= 0 ? (theorySteps[idx] ?? null) : null;
      const evicted = new Set(
        theorySteps
          .slice(0, idx + 1)
          .map((x) => x.victim)
          .filter((v): v is number => v !== null),
      ).size;
      return buildTheory(
        algo,
        s,
        idx > 0 ? theorySteps[idx - 1] : null,
        nFrames,
        evicted,
        k,
        props.diaLabels,
      );
    }
    return buildOs(
      os,
      idx >= 0 ? (osSteps[idx] ?? null) : null,
      nFrames,
      k,
      props.diaLabels,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os, algo, nFrames, osSteps, theorySteps, idx, props.diaLabels]);

  const current =
    os === "theory" ? idx : idx >= 0 ? (osSteps[idx]?.t ?? -1) : -1;
  const outcome = refs.map((_, i) => {
    if (os === "theory")
      return theorySteps[i] ? (theorySteps[i].hit ? "hit" : "fault") : null;
    const mine = osSteps.filter((s) => s.t === i);
    return mine.length
      ? mine.some((s) => s.kind === "hit")
        ? "hit"
        : "fault"
      : null;
  }) as Array<"hit" | "fault" | null>;
  const laneCount = os === "windows" ? 3 : os === "linux" ? 2 : 1;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <RefStrip refs={refs} outcome={outcome} current={current} k={k} />
      <div className="relative min-h-0 flex-1 border border-hair">
        {!webgl ? (
          <div className="p-4 text-sm text-ink-soft">{k("vm.noWebgl")}</div>
        ) : view === "3d" ? (
          <MemoryMachine3D
            state={built.machine}
            frameCount={nFrames}
            labels={props.machineLabels}
            freeze={props.freeze}
          />
        ) : (
          <ReclaimDiagram
            state={built.diagram}
            frameCount={nFrames}
            laneCount={laneCount}
            freeze={props.freeze}
            hint={props.hint}
            zoom={props.zoom}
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
