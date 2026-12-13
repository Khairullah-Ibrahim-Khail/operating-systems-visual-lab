import * as THREE from "three";
import type { Block } from "@/simulations/memory/allocation";
import { SEG_DEFS, type Region, type SegScenario, type SgStep } from "@/simulations/memory/segmentation";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { buildMemoryPanel } from "./memoryPanel";
import { BLOCK_BASE, CPU_C, DIE_Y, buildPcMachine, type BlockId, type PcPart } from "./pcMachine";

/**
 * Segmentation on the PC. RAM stands behind the board as the shared memory panel: in the textbook
 * scenario the five segments at their bases; on IA-32 the kernel, the GDT and page tables, the process
 * pages. A segment-table / GDT read and every page-table read is a probe on the panel and a trip over
 * the memory bus; using a loaded segment register stays inside the CPU (no memory trip).
 */
export type SgPartId = PcPart | "memory";

export interface SgMachineProps {
  scenario: SegScenario;
  step: SgStep;
  callouts: Array<{ id: SgPartId; n: number; label: string }>;
  regionLabel: (r: Region) => { top: string; sub: string };
  flowTag?: (s: SgStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: {
    names: Partial<Record<SgPartId, string>>;
    about: Partial<Record<SgPartId, string>>;
    busy: string;
    idle: string;
  };
}

/** One colour per textbook segment (0–4), and for the IA-32 regions. */
export const SG_COLOURS = {
  seg: ["#3b6fd8", "#d1407a", "#16a34a", "#d97706", "#7c4dd6"],
  os: "#475569",
  tables: "#0f766e",
  pages: "#3b6fd8",
};
export function regionColour(r: Region, dark: boolean): string {
  if (r.kind === null) return dark ? "#2b3550" : "#ffffff";
  if (r.kind === "segment") return SG_COLOURS.seg[r.seg ?? 0];
  return SG_COLOURS[r.kind];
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

export function SgMachine3D(props: SgMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== "spreader" || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildSgScene}
      updateDeps={[props.step, props.scenario]}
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

function buildSgScene(stage: LabStage, get: () => SgMachineProps): StageScene {
  const { rk } = stage;
  const H = HEX[stage.dark ? "dark" : "light"];
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: H.act });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const panel = buildMemoryPanel(stage, dashMat, litLine);
  let total = -1;

  let lastKey = "";
  const update = () => {
    const { step: s, scenario, layers, regionLabel } = get();
    const def = SEG_DEFS[scenario];
    if (total !== def.memSize) {
      total = def.memSize;
      panel.setTotal(total);
    }
    const regions = def.regions;
    const k = s.kind;
    const reading = k === "readDesc" || k === "walk";
    const ramOn = reading || k === "access";
    const segColour = scenario === "textbook" && s.desc ? SG_COLOURS.seg[s.desc.index] : SG_COLOURS.pages;
    const color =
      k === "trap" || s.ok === false
        ? H.no
        : k === "access"
          ? segColour
          : k === "limit" && s.ok
            ? H.ok
            : H.act;

    const lit = new Set<BlockId>();
    if (k !== "done") lit.add("core");
    if (k !== "done" && k !== "access" && k !== "trap") lit.add("mmu");
    // STBR/STLR or GDTR for the table, CR3 for the first page-table read, the hidden part of a segment register.
    const firstWalk = k === "walk" && s.walk !== null && (s.walk.level === "PDE" ? scenario === "linux" : s.walk.level === "PDPTE");
    if (k === "tableCheck" || k === "readDesc" || k === "cached" || firstWalk) lit.add("regs");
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
    const hitAddr = reading ? s.readAddr : k === "access" ? s.physical : null;
    const blocks: Block[] = regions.map((r) => ({ start: r.start, size: r.size, owner: r.kind === null ? null : `${r.kind}:${r.start}` }));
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
        thick: r.kind === null ? "hole" : r.kind === "os" ? "os" : "normal",
      };
    });
    if (scenario === "textbook") panel.setRuler([0, 1400, 3200, 4300, 4700, 6300, total], (a) => String(a));
    else panel.setRuler([0, 0x400000, 0x800000, 0xc00000, total], (a) => `${a / (1024 * 1024)} MiB`);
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

    const key = `${scenario}:${s.t}:${k}:${s.lookup}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    panel.clearEvent();
    let path: THREE.Vector3[] | null = null;
    if (reading && s.readAddr !== null) path = [P.regs, P.mmu, ...M.paths.coreToRam(panel.at(s.readAddr))];
    else if (k === "access" && s.physical !== null) path = [P.core, P.mmu, ...M.paths.coreToRam(panel.at(s.physical))];
    else if (k === "split" || k === "add" || k === "limit") path = [P.core, P.mmu];
    else if (k === "cached" || k === "tableCheck") path = [P.regs, P.mmu];
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === "split" || k === "cached" || k === "tableCheck" || k === "limit" || k === "add" || k === "trap") stage.setFocus(die.clone().setY(1.2), 0.8);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => ((id as SgPartId) === "memory" ? panel.anchor() : M.anchorOf(id as PcPart));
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
