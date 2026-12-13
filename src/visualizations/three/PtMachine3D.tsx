import * as THREE from "three";
import type { Block } from "@/simulations/memory/allocation";
import { RAM, type PtStep, type Region } from "@/simulations/memory/ptstruct";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { buildMemoryPanel } from "./memoryPanel";
import { BLOCK_BASE, CPU_C, DIE_Y, buildPcMachine, type BlockId, type PcPart } from "./pcMachine";

/**
 * Page-table structures on the PC. The 16 MiB RAM stands behind the board as the shared memory panel:
 * the kernel, the page tables of the chosen structure (their real size), the user pages and the free
 * space. Every table read of the lookup is a probe on the panel and a trip over the memory bus.
 */
export type PtPartId = PcPart | "memory";

export interface PtMachineProps {
  step: PtStep;
  regions: Region[];
  callouts: Array<{ id: PtPartId; n: number; label: string }>;
  regionLabel: (r: Region) => { top: string; sub: string };
  flowTag?: (s: PtStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: {
    names: Partial<Record<PtPartId, string>>;
    about: Partial<Record<PtPartId, string>>;
    busy: string;
    idle: string;
  };
}

export const PT_COLOURS = { kernel: "#475569", p1: "#3b6fd8", p2: "#d1407a", shared: "#7c4dd6" };
export function regionColour(r: Region, dark: boolean): string {
  if (r.kind === null) return dark ? "#2b3550" : "#ffffff";
  if (r.kind === "kernel") return PT_COLOURS.kernel;
  if (r.pid === 0) return PT_COLOURS.shared;
  return r.pid === 1 ? PT_COLOURS.p1 : PT_COLOURS.p2;
}

const HEX = {
  light: { act: "#0284c7", ok: "#16a34a", no: "#dc2626", kern: "#475569" },
  dark: { act: "#38bdf8", ok: "#4ade80", no: "#f87171", kern: "#a5b4cf" },
};

const CAM3D: StageCamera = {
  fov: 30,
  near: 0.5,
  target: new THREE.Vector3(0.2, 1.4, -0.6),
  home: new THREE.Vector3(0.6, 18, 24),
};
const PLAN_TARGET = new THREE.Vector3(0.2, 0, -0.8);
const CAM2D: StageCamera = {
  fov: 10,
  near: 60,
  target: PLAN_TARGET,
  home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 175, 0.08)),
};

export function PtMachine3D(props: PtMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== "spreader" || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildPtScene}
      updateDeps={[props.step, props.regions]}
      camera3d={CAM3D}
      camera2d={CAM2D}
      callouts={callouts}
      layers={props.layers}
      flat={props.flat}
      freeze={props.freeze}
      compact={props.compact}
      topInset={props.topInset}
      bottomInset={props.bottomInset}
      partInfo={props.partInfo}
      zoomLabels={props.zoomLabels}
    />
  );
}

function buildPtScene(stage: LabStage, get: () => PtMachineProps): StageScene {
  const { rk } = stage;
  const H = HEX[stage.dark ? "dark" : "light"];
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: H.act });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const panel = buildMemoryPanel(stage, dashMat, litLine);
  panel.setTotal(RAM);

  let lastKey = "";
  const update = () => {
    const { step: s, regions, layers, regionLabel } = get();
    const k = s.kind;
    const reading = k === "read";
    const ramOn = reading || k === "access";
    const color =
      k === "fault"
        ? H.no
        : k === "access"
          ? s.pid === 2
            ? PT_COLOURS.p2
            : PT_COLOURS.p1
          : reading && s.read && s.read.result === "match"
            ? H.ok
            : reading && s.read && (s.read.result === "absent" || s.read.result === "noMatch")
              ? "#d97706"
              : H.act;

    const lit = new Set<BlockId>();
    if (k !== "done") lit.add("core");
    if (k === "split" || k === "hash" || reading) lit.add("mmu");
    if (reading && s.reads === 1) lit.add("regs");
    if (ramOn) lit.add("imc");
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      m.color.set(on ? color : BLOCK_BASE[id]);
      setGlow(m, on, color);
    }
    M.ssdGlow.target = 0;
    setGlow(rk.m.nandTop, false, H.act);
    M.ramGlow.target = ramOn ? 0.6 : 0;
    M.ramGlow.m.color.set(color);

    // The RAM map: the region read in this step glows.
    const hitAddr = reading && s.read ? s.read.addr : k === "access" ? s.physical : null;
    const blocks: Block[] = regions.map((r) => ({ start: r.start, size: r.size, owner: r.kind === null ? null : `${r.kind}:${r.pid}:${r.start}` }));
    panel.setBlocks(blocks, (b) => {
      const r = regions.find((x) => x.start === b.start)!;
      const { top, sub } = regionLabel(r);
      const c = regionColour(r, stage.dark);
      const hit = hitAddr !== null && hitAddr >= r.start && hitAddr < r.start + r.size;
      return {
        color: c,
        ink: r.kind === null ? (stage.dark ? "#c7d2ea" : "#1e2a4a") : "#ffffff",
        top,
        sub,
        lit: hit,
        glow: color,
        thick: r.kind === null ? "hole" : r.kind === "kernel" ? "os" : "normal",
      };
    });
    panel.setRuler([0, 0x400000, 0x800000, 0xc00000, RAM], (a) => `${a / (1024 * 1024)} MiB`);
    panel.setBracket(null, H.act);
    panel.setProbe(hitAddr, color);
    panel.setMarker(null);

    const busOn = layers.flow && ramOn;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = traceMat;
    for (const r of ringParts) r.material = busOn ? ringLit : ringMat;
    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (ramOn) {
      busy.add("ram");
      busy.add("memory");
      if (busOn) {
        busy.add("bus");
        busy.add("ring");
      }
    }
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.t}:${k}:${s.lookup}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    panel.clearEvent();
    let path: THREE.Vector3[] | null = null;
    if (reading && s.read) path = [P.core, P.mmu, ...M.paths.coreToRam(panel.at(s.read.addr))];
    else if (k === "access" && s.physical !== null) path = [P.core, P.mmu, ...M.paths.coreToRam(panel.at(s.physical))];
    else if (k === "split" || k === "hash") path = [P.core, P.mmu];
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === "split" || k === "hash" || k === "fault") stage.setFocus(die.clone().setY(1.2), 0.8);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => ((id as PtPartId) === "memory" ? panel.anchor() : M.anchorOf(id as PcPart));
  stage.bounds = () => [...M.boardBounds(), ...panel.bounds()];
  stage.onFrame = (f) => panel.onFrame(f);
  stage.finalize([...M.dynamic], [panel.group, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      panel.dispose();
    },
  };
}
