import * as THREE from "three";
import type { Block } from "@/simulations/memory/allocation";
import {
  IMAGE_SIZE,
  MEM_SIZE,
  type BindTime,
  type RbStep,
} from "@/simulations/memory/relocation";
import { box, polyline } from "./hardware";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { buildMemoryPanel, labelTexture } from "./memoryPanel";
import {
  BLOCK_BASE,
  CPU_C,
  DIE_Y,
  SSD_C,
  buildPcMachine,
  type BlockId,
  type PcPart,
} from "./pcMachine";

/**
 * Address binding, relocation, protection and swapping on the PC. The whole 64 KiB RAM stands behind
 * the board as one memory map (the shared memory panel). In front of the SSD lie the program file and
 * the swap area. Every glow, wire and movement comes from the binding engine's step.
 */
export type BindPartId = PcPart | "memory" | "file" | "swap";

export interface BindMachineProps {
  step: RbStep;
  mode: BindTime;
  callouts: Array<{ id: BindPartId; n: number; label: string }>;
  blockLabel: (b: Block) => { top: string; sub: string };
  fileLabel: (s: RbStep) => { top: string; sub: string; on: boolean };
  swapLabel: (s: RbStep) => { top: string; sub: string; on: boolean };
  flowTag?: (s: RbStep) => { out: string; back?: string } | null;
  layers: {
    labels: boolean;
    flow: boolean;
    spreader: boolean;
    orbit: boolean;
    follow?: boolean;
  };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: {
    names: Partial<Record<BindPartId, string>>;
    about: Partial<Record<BindPartId, string>>;
    busy: string;
    idle: string;
  };
}

/** The program, the job that takes its place, the jobs already running, the OS. */
export const BIND_COLOURS = {
  app: "#3b6fd8",
  J3: "#c77d1a",
  job: "#b9c2d3",
  os: "#475569",
  bad: "#dc2626",
};
export function ownerColour(owner: string | null, dark: boolean): string {
  if (owner === null) return dark ? "#2b3550" : "#ffffff";
  if (owner === "OS") return BIND_COLOURS.os;
  if (owner === "app") return BIND_COLOURS.app;
  if (owner === "J3") return BIND_COLOURS.J3;
  return BIND_COLOURS.job;
}
export const hex = (a: number, w = 4) =>
  `0x${a.toString(16).toUpperCase().padStart(w, "0")}`;

const HEX = {
  light: { act: "#0284c7", ok: "#16a34a", no: "#dc2626", disk: "#dc2626", kern: "#475569" },
  dark: { act: "#38bdf8", ok: "#4ade80", no: "#f87171", disk: "#f87171", kern: "#a5b4cf" },
};

const CARD_W = 2.9;
const CARD_D = 1.4;
const CARD_Y = 0.55;
const CARD_Z = SSD_C.z + 3.0;
const cardC = (i: number) =>
  new THREE.Vector3(SSD_C.x - 1.3 + i * (CARD_W + 0.3), CARD_Y, CARD_Z);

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

export function BindingMachine3D(props: BindMachineProps) {
  const callouts = props.callouts.filter(
    (c) => c.id !== "spreader" || props.layers.spreader,
  );
  return (
    <LabStageView
      scene={props}
      build={buildBindScene}
      updateDeps={[props.step, props.mode]}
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

function buildBindScene(
  stage: LabStage,
  get: () => BindMachineProps,
): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const H = HEX[stage.dark ? "dark" : "light"];
  const M = buildPcMachine(stage, {
    tlbSize: 2,
    spreader: get().layers.spreader,
    litColor: H.act,
  });
  const {
    blockMats,
    ringParts,
    ringMat,
    ringLit,
    busTraces,
    pcieTraces,
    traceMat,
    busLit,
    litLine,
    spreader,
    dashMat,
  } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const owned: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];

  const panel = buildMemoryPanel(stage, dashMat, litLine);
  panel.setTotal(MEM_SIZE);

  // ---- The program file and the swap area on the SSD -------------------------------------------------
  const ssdGroup = new THREE.Group();
  scene.add(ssdGroup);
  const cardPlane = new THREE.PlaneGeometry(CARD_W * 0.92, CARD_D * 0.9);
  cardPlane.rotateX(-Math.PI / 2);
  geos.push(cardPlane);
  const cards = (["file", "swap"] as const).map((part, i) => {
    const g = new THREE.Group();
    g.userData.part = part;
    ssdGroup.add(g);
    const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
    const t = box(kit, CARD_W, 0.12, CARD_D, { mat });
    t.position.copy(cardC(i));
    g.add(t);
    const lm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const top = new THREE.Mesh(cardPlane, lm);
    top.position.copy(cardC(i)).setY(CARD_Y + 0.13);
    g.add(top);
    owned.push(mat, lm);
    return { g, mat, lm, key: "" };
  });
  {
    const l = polyline(
      [
        new THREE.Vector3(SSD_C.x - 0.6, 0.45, SSD_C.z + 0.6),
        cardC(0).add(new THREE.Vector3(-CARD_W / 2, -0.05, -CARD_D / 2)),
      ],
      dashMat,
    );
    l.computeLineDistances();
    ssdGroup.add(l);
    geos.push(l.geometry);
  }
  const setTex = (lm: THREE.MeshBasicMaterial, tex: THREE.Texture) => {
    lm.map?.dispose();
    lm.map = tex;
    lm.needsUpdate = true;
  };

  let lastKey = "";
  const update = () => {
    const { step: s, mode, layers, blockLabel, fileLabel, swapLabel } = get();
    const k = s.kind;
    const st = s.state;
    const access = k === "exec" && s.physical !== null;
    const disk = ["load", "swapIn", "otherLoad", "swapOut", "link"].includes(k);
    const ramOn =
      access ||
      ["load", "swapIn", "otherLoad", "swapOut", "patch", "corrupt", "otherExit"].includes(k);
    const color =
      k === "trap" || k === "corrupt" || k === "kill"
        ? H.no
        : disk
          ? H.disk
          : k === "swapWait"
            ? "#d97706"
            : k === "compile"
              ? H.kern
              : BIND_COLOURS.app;

    // CPU parts in use.
    const lit = new Set<BlockId>();
    if (!["load", "swapIn", "otherLoad", "swapOut", "swapWait", "done"].includes(k)) lit.add("core");
    if (mode === "exec" && (k === "setRegs" || access || k === "trap")) lit.add("regs");
    if (mode === "exec" && (access || k === "trap")) lit.add("mmu");
    if (ramOn) lit.add("imc");
    if (disk) lit.add("io");
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      m.color.set(on ? color : BLOCK_BASE[id]);
      setGlow(m, on, color);
    }
    M.ssdGlow.target = disk ? 0.85 : 0;
    M.ssdGlow.m.color.set(H.disk);
    setGlow(rk.m.nandTop, disk, H.disk);
    M.ramGlow.target = ramOn ? 0.6 : 0;
    M.ramGlow.m.color.set(color);

    // The memory map.
    const hitOwner =
      k === "corrupt" ? st.corrupted : access || k === "patch" ? "app" : null;
    panel.setBlocks(st.blocks, (b) => {
      const isHole = b.owner === null;
      const c = ownerColour(b.owner, stage.dark);
      const { top, sub } = blockLabel(b);
      const bad = k === "corrupt" && b.owner === st.corrupted;
      const moving =
        b.owner !== null &&
        b.start === s.at &&
        ["load", "swapIn", "otherLoad", "setRegs"].includes(k);
      return {
        color: bad ? BIND_COLOURS.bad : c,
        ink: isHole
          ? stage.dark
            ? "#c7d2ea"
            : "#1e2a4a"
          : c === BIND_COLOURS.job
            ? "#1e2a4a"
            : "#ffffff",
        top,
        sub,
        lit: bad || moving || (hitOwner !== null && b.owner === hitOwner),
        glow: color,
        thick: isHole ? "hole" : b.owner === "OS" ? "os" : "normal",
      };
    });
    const marks = [...st.blocks.map((b) => b.start), MEM_SIZE];
    panel.setRuler(marks, (a) => hex(a));
    panel.setBracket(
      st.regs ? { from: st.regs.base, len: st.regs.limit } : null,
      H.act,
    );
    // The address the program used: where the access went, or (trap) where it would have gone.
    const probeAt =
      s.physical !== null
        ? s.physical
        : k === "trap" && st.regs && s.logical !== null
          ? Math.min(MEM_SIZE - 1, st.regs.base + s.logical)
          : k === "patch" && s.patch && st.appAt !== null
            ? st.appAt + s.patch.offset
            : null;
    panel.setProbe(
      probeAt,
      k === "trap" || k === "corrupt" ? H.no : stage.dark ? "#fde68a" : "#b45309",
    );
    panel.setMarker(null);

    // The program file and the swap area.
    [fileLabel(s), swapLabel(s)].forEach((l, i) => {
      const c = cards[i];
      c.mat.color.set(l.on ? (i === 0 ? "#dbe6fb" : "#f2bd6b") : stage.dark ? "#3a4152" : "#eef1f6");
      const active =
        (i === 0 && (k === "link" || k === "load")) ||
        (i === 1 && (k === "swapOut" || k === "swapIn"));
      setGlow(c.mat, active, H.disk);
      const ink = l.on ? "#1e2a4a" : stage.dark ? "#c7d2ea" : "#64748b";
      const key = `${l.top}|${l.sub}|${ink}`;
      if (key !== c.key) {
        c.key = key;
        setTex(c.lm, labelTexture(l.top, l.sub, ink, CARD_W * 0.92, CARD_D * 0.9));
      }
    });

    // Wires.
    const busOn = layers.flow && ramOn;
    const pcieOn = layers.flow && disk;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn || pcieOn ? ringLit : ringMat;
    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (ramOn) {
      busy.add("ram");
      busy.add("memory");
    }
    if (disk) {
      busy.add("ssd");
      busy.add("pcie");
    }
    if (k === "compile" || k === "link" || k === "load") busy.add("file");
    if (k === "swapOut" || k === "swapIn" || k === "swapWait") busy.add("swap");
    if (busOn) busy.add("bus");
    if (busOn || pcieOn) busy.add("ring");
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.t}:${k}:${s.op}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    panel.clearEvent();
    const mid = (at: number) => panel.at(at + IMAGE_SIZE / 2);
    const fileC = cardC(0).setY(CARD_Y + 0.3);
    const swapC = cardC(1).setY(CARD_Y + 0.3);
    const ssdTop = SSD_C.clone().setY(0.6);
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case "compile":
        path = [P.core];
        break;
      case "link":
        path = [P.core, P.io, ssdTop, fileC];
        break;
      case "load":
      case "otherLoad":
        if (s.at !== null) {
          path = k === "load" ? [fileC, ...M.paths.ssdToRam(mid(s.at))] : M.paths.ssdToRam(mid(s.at));
          panel.fill(k === "load" ? "app" : "J3", s.at, IMAGE_SIZE);
        }
        break;
      case "swapIn":
        if (s.at !== null) {
          path = [swapC, ...M.paths.ssdToRam(mid(s.at))];
          panel.fill("app", s.at, IMAGE_SIZE);
        }
        break;
      case "swapOut":
        if (s.at !== null) path = [...M.paths.ssdToRam(mid(s.at))].reverse().concat([swapC]);
        break;
      case "patch":
        if (st.appAt !== null && s.patch)
          path = [P.core, ...M.paths.coreToRam(panel.at(st.appAt + s.patch.offset))];
        break;
      case "setRegs":
        path = [P.core, P.regs];
        break;
      case "exec":
        if (s.physical !== null)
          path =
            mode === "exec"
              ? [P.core, P.regs, P.mmu, ...M.paths.coreToRam(panel.at(s.physical))]
              : [P.core, ...M.paths.coreToRam(panel.at(s.physical))];
        break;
      case "trap":
        path = [P.core, P.regs, P.mmu, P.core];
        break;
      case "corrupt":
        if (s.physical !== null) path = [P.core, ...M.paths.coreToRam(panel.at(s.physical))];
        break;
    }
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === "setRegs" || k === "trap" || k === "compile")
      stage.setFocus(die.clone().setY(1.2), 0.8);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as BindPartId) {
      case "memory":
        return panel.anchor();
      case "file":
        return cardC(0).setY(CARD_Y + 0.1);
      case "swap":
        return cardC(1).setY(CARD_Y + 0.1);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = [...M.boardBounds(), ...panel.bounds()];
    pts.push(
      cardC(0).add(new THREE.Vector3(-CARD_W / 2, 0, CARD_D / 2)),
      cardC(1).add(new THREE.Vector3(CARD_W / 2, 0, CARD_D / 2)),
    );
    return pts;
  };
  stage.onFrame = (f) => panel.onFrame(f);

  stage.finalize([...M.dynamic], [panel.group, ssdGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      panel.dispose();
      geos.forEach((g) => g.dispose());
      owned.forEach((m) => {
        const mm = m as THREE.MeshBasicMaterial;
        mm.map?.dispose();
        m.dispose();
      });
    },
  };
}
