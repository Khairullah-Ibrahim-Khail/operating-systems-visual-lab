import * as THREE from "three";
import type { Block } from "@/simulations/memory/allocation";
import { ZONE_PAGES, zoneRegions, type AllocOs, type AllocStep, type ZoneRegion } from "@/simulations/memory/allocators";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { buildMemoryPanel } from "./memoryPanel";
import { BLOCK_BASE, CPU_C, DIE_Y, buildPcMachine, type BlockId, type PcPart } from "./pcMachine";

/**
 * The kernel's page allocator on the PC. The zone (16 physical pages) stands behind the board as the
 * shared memory panel, cut exactly as the allocator sees it: Linux shows each free buddy block of
 * free_area[order] as one block; Windows shows single free and zeroed pages. Used blocks carry their
 * owner; slab / VS pages carry the objects inside them. Every allocator step is the kernel code on
 * the CPU touching that page's data in RAM, so it travels over the memory bus to that block.
 */
export type KaPartId = PcPart | "memory";

export interface KaMachineProps {
  os: AllocOs;
  step: AllocStep;
  callouts: Array<{ id: KaPartId; n: number; label: string }>;
  regionLabel: (r: ZoneRegion) => { top: string; sub: string };
  flowTag?: (s: AllocStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: {
    names: Partial<Record<KaPartId, string>>;
    about: Partial<Record<KaPartId, string>>;
    busy: string;
    idle: string;
  };
}

export const KA_COLOURS: Record<string, string> = {
  A: "#3b6fd8",
  DMA: "#d97706",
  C: "#0f766e",
  "kmalloc-1k": "#7c4dd6",
  "kmalloc-512": "#d1407a",
  VS: "#7c4dd6",
};
export const ownerKey = (owner: string) => owner.replace(/#\d+$/, "");
export function zoneColour(r: ZoneRegion, dark: boolean): string {
  if (r.kind === "free") return dark ? "#2b3550" : "#ffffff";
  if (r.kind === "zeroed") return dark ? "#1f4a3a" : "#dcfce7";
  return KA_COLOURS[ownerKey(r.owner ?? "")] ?? "#64748b";
}

const HEX = {
  light: { act: "#0284c7", ok: "#16a34a", no: "#dc2626", give: "#d97706" },
  dark: { act: "#38bdf8", ok: "#4ade80", no: "#f87171", give: "#fbbf24" },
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

const PAGE = 4096;

export function KaMachine3D(props: KaMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== "spreader" || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildKaScene}
      updateDeps={[props.step, props.os]}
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

function buildKaScene(stage: LabStage, get: () => KaMachineProps): StageScene {
  const { rk } = stage;
  const H = HEX[stage.dark ? "dark" : "light"];
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: H.act });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const panel = buildMemoryPanel(stage, dashMat, litLine);
  panel.setTotal(ZONE_PAGES * PAGE);

  let lastKey = "";
  const update = () => {
    const { step: s, os, layers, regionLabel } = get();
    const k = s.kind;
    // Every step except the request itself changes the zone's data in RAM (free lists, struct page /
    // PFN entries, the page contents when zeroing, the slab's free pointer).
    const touches = k !== "request" && s.start !== undefined;
    const color =
      k === "fail"
        ? H.no
        : k === "alloc" || k === "take" || k === "objAlloc" || k === "newSlab"
          ? H.give
          : k === "free" || k === "merge" || k === "objFree" || k === "slabFree" || k === "zero"
            ? H.ok
            : H.act;

    const lit = new Set<BlockId>();
    if (k !== "fail") lit.add("core");
    if (touches) lit.add("imc");
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      m.color.set(on ? color : BLOCK_BASE[id]);
      setGlow(m, on, color);
    }
    M.ssdGlow.target = 0;
    setGlow(rk.m.nandTop, false, H.act);
    M.ramGlow.target = touches ? 0.6 : 0;
    M.ramGlow.m.color.set(color);

    const regions = zoneRegions(s, os);
    const from = s.start ?? -1;
    const to = from + (s.pages ?? (s.order !== undefined ? 1 << s.order : 1));
    const blocks: Block[] = regions.map((r) => ({ start: r.start * PAGE, size: r.pages * PAGE, owner: r.kind === "free" ? null : `${r.kind}:${r.owner ?? ""}:${r.start}` }));
    panel.setBlocks(blocks, (b) => {
      const r = regions.find((x) => x.start * PAGE === b.start)!;
      const { top, sub } = regionLabel(r);
      const c = zoneColour(r, stage.dark);
      const hit = touches && r.start < to && r.start + r.pages > from;
      return {
        color: c,
        ink: r.kind === "free" || r.kind === "zeroed" ? (stage.dark ? "#c7d2ea" : "#1e2a4a") : "#ffffff",
        top,
        sub,
        lit: hit,
        glow: color,
        thick: r.kind === "free" || r.kind === "zeroed" ? "hole" : "normal",
      };
    });
    panel.setRuler(Array.from({ length: 5 }, (_, i) => i * 4 * PAGE), (a) => `page ${a / PAGE}`);
    panel.setBracket(null, H.act);
    panel.setProbe(touches ? from * PAGE : null, color);
    panel.setMarker(null);

    const busOn = layers.flow && touches;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = traceMat;
    for (const r of ringParts) r.material = busOn ? ringLit : ringMat;
    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (touches) {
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

    const key = `${os}:${s.i}:${k}:${s.start ?? ""}:${s.order ?? ""}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    panel.clearEvent();
    const path = touches ? [P.core, ...M.paths.coreToRam(panel.at(from * PAGE))] : null;
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === "request" || k === "fail") stage.setFocus(die.clone().setY(1.2), 0.8);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => ((id as KaPartId) === "memory" ? panel.anchor() : M.anchorOf(id as PcPart));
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
