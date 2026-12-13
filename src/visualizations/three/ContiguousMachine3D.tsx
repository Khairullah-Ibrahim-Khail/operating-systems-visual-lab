import * as THREE from "three";
import type { Block } from "@/simulations/memory/allocation";
import type { CtStep } from "@/simulations/memory/contiguous";
import { box, polyline } from "./hardware";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import {
  BLOCK_BASE,
  BOARD,
  CPU_C,
  DIE_Y,
  RAM_LEN,
  RAM_X,
  SSD_C,
  buildPcMachine,
  bytesTexture,
  tileTexture,
  type BlockId,
  type PcPart,
} from "./pcMachine";

/**
 * Contiguous allocation on the PC. The whole RAM stands behind the board as one memory map, enlarged
 * and turned towards the viewer: address 0 on the left, the highest address on the right, one block
 * per program, holes in white. The program images wait on the SSD in front of the board (the input
 * queue). Searching, loading, base/limit and compaction are drawn as the engine reports them.
 */
export type ContigPartId = PcPart | "memory" | "queue";

export interface ContigMachineProps {
  step: CtStep;
  /** Every program of the scenario, in order of first request. */
  programs: Array<{ name: string; size: number }>;
  showRover: boolean;
  callouts: Array<{ id: ContigPartId; n: number; label: string }>;
  blockLabel: (b: Block) => { top: string; sub: string };
  cardLabel: (
    step: CtStep,
    name: string,
    size: number,
  ) => { top: string; sub: string; state: CardState };
  flowTag?: (step: CtStep) => { out: string; back?: string } | null;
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
    names: Partial<Record<ContigPartId, string>>;
    about: Partial<Record<ContigPartId, string>>;
    busy: string;
    idle: string;
  };
}

export type CardState = "disk" | "waiting" | "ram" | "ended";

/** Colours of programs (by order of first request), the OS and the jobs already running. */
export const PROGRAM_COLOURS = [
  "#3b6fd8",
  "#d1407a",
  "#2f9e6e",
  "#c77d1a",
  "#7c4dd6",
  "#0e8fa3",
];
export const OS_COLOUR = "#475569";
export const JOB_COLOUR = "#b9c2d3";
export const WAIT_COLOUR = "#f2bd6b";
const HEX = {
  light: {
    act: "#0284c7",
    ok: "#16a34a",
    no: "#dc2626",
    disk: "#dc2626",
    kern: "#475569",
  },
  dark: {
    act: "#38bdf8",
    ok: "#4ade80",
    no: "#f87171",
    disk: "#f87171",
    kern: "#a5b4cf",
  },
};

// ---- The memory panel: local x = address (0 on the left), local y = up the panel, local z = towards the viewer.
const PL = 16; // length of the address axis
const PH = 3.2; // height of a block
const PT = 0.3; // thickness of a block
const TILT = -0.62; // leans back so it faces the camera
const PANEL = new THREE.Vector3(BOARD.x, 1.7, BOARD.z - BOARD.d / 2 - 1.1);
const POOL = 26;
const CARD_W = 1.7;
const CARD_D = 1.05;
const CARD_Y = 0.55;
const CARD_Z = SSD_C.z + 3.0;
const cardC = (i: number) =>
  new THREE.Vector3(SSD_C.x - 1.6 + i * (CARD_W + 0.22), CARD_Y, CARD_Z);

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

export function programColour(
  programs: Array<{ name: string }>,
  owner: string | null,
): string {
  if (owner === null) return "#ffffff";
  if (owner === "OS") return OS_COLOUR;
  const i = programs.findIndex((p) => p.name === owner);
  return i < 0 ? JOB_COLOUR : PROGRAM_COLOURS[i % PROGRAM_COLOURS.length];
}

/**
 * A label drawn to the block's own proportions (w × h), so the text is never stretched. A narrow
 * block gets its text turned on its side, like the spine of a book.
 */
function labelTexture(
  top: string,
  sub: string,
  ink: string,
  w: number,
  h: number,
) {
  const side = w < h * 0.75;
  const long = side ? h : w;
  const short = side ? w : h;
  const c = document.createElement("canvas");
  const L = 512;
  const S = Math.max(48, Math.min(512, Math.round((L * short) / long)));
  c.width = side ? S : L;
  c.height = side ? L : S;
  const g = c.getContext("2d")!;
  if (side) {
    g.translate(0, L);
    g.rotate(-Math.PI / 2);
  }
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const fit = (text: string, px: number, weight: number) => {
    let size = px;
    g.font = `${weight} ${size}px ui-monospace, Consolas, monospace`;
    while (size > 12 && g.measureText(text).width > L * 0.92) {
      size -= 2;
      g.font = `${weight} ${size}px ui-monospace, Consolas, monospace`;
    }
  };
  const two = sub && S >= 120;
  if (two) {
    fit(top, Math.min(S * 0.34, 92), 800);
    g.fillText(top, L / 2, S * 0.34);
    fit(sub, Math.min(S * 0.24, 64), 700);
    g.fillText(sub, L / 2, S * 0.72);
  } else {
    const text = sub ? `${top} ${sub}` : top;
    fit(text, Math.min(S * 0.62, 84), 800);
    g.fillText(text, L / 2, S / 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function hatchTexture(dark: boolean) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = dark ? "#3a2f1c" : "#fff3dc";
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = dark ? "#c99a4a" : "#d99a2b";
  g.lineWidth = 7;
  for (let k = -64; k < 128; k += 22) {
    g.beginPath();
    g.moveTo(k, 64);
    g.lineTo(k + 64, 0);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function ContiguousMachine3D(props: ContigMachineProps) {
  const callouts = props.callouts.filter(
    (c) => c.id !== "spreader" || props.layers.spreader,
  );
  return (
    <LabStageView
      scene={props}
      build={buildContigScene}
      updateDeps={[props.step, props.programs, props.showRover]}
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

function buildContigScene(
  stage: LabStage,
  get: () => ContigMachineProps,
): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? "dark" : "light";
  const H = HEX[theme];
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
  const texs: THREE.Texture[] = [];
  const dataTex = bytesTexture(false);
  const hatch = hatchTexture(stage.dark);
  texs.push(dataTex, hatch);

  let total = 2000;
  const xOf = (addr: number) => -PL / 2 + (addr / total) * PL;
  const lenOf = (kb: number) => (kb / total) * PL;

  // ---- Memory panel --------------------------------------------------------------------------------
  const memGroup = new THREE.Group();
  memGroup.userData.part = "memory";
  // In the 2D plan the panel lies flat, so it reads upright from above.
  memGroup.position.copy(PANEL);
  if (stage.flat) memGroup.position.z -= 0.5;
  memGroup.rotation.x = stage.flat ? -Math.PI / 2 : TILT;
  scene.add(memGroup);
  /** A point on the panel (local) in world space. */
  const world = (x: number, y: number, z = PT) =>
    memGroup.localToWorld(new THREE.Vector3(x, y, z));
  const backMat = new THREE.MeshStandardMaterial({
    color: stage.dark ? "#1c2742" : "#eef3fc",
    roughness: 0.9,
    transparent: true,
    opacity: 0.9,
  });
  owned.push(backMat);
  {
    const back = box(kit, PL + 0.6, PH + 1.6, 0.06, {
      mat: backMat,
      lineMat: kit.faint,
    });
    back.position.set(0, -0.95, -0.08);
    memGroup.add(back);
  }
  memGroup.updateMatrixWorld(true);
  // Dashed lines from the panel down to the RAM sticks it enlarges.
  for (const x of [-PL / 2 - 0.3, PL / 2 + 0.3]) {
    // The back plate's bottom edge (box() has its origin at the bottom).
    const a = world(x, -0.95, -0.08);
    const g = polyline(
      [a, new THREE.Vector3(RAM_X[x < 0 ? 0 : 1], 1.6, -0.3 - RAM_LEN * 0.45)],
      dashMat,
    );
    g.computeLineDistances();
    scene.add(g);
    geos.push(g.geometry);
  }

  const unit = new THREE.BoxGeometry(1, 1, 1);
  unit.translate(0.5, 0.5, 0.5);
  const unitEdges = new THREE.EdgesGeometry(unit);
  const plane = new THREE.PlaneGeometry(1, 1);
  plane.translate(0.5, 0.5, 0);
  geos.push(unit, unitEdges, plane);
  const pool = Array.from({ length: POOL }, () => {
    const mat = new THREE.MeshLambertMaterial({
      color: "#ffffff",
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const mesh = new THREE.Mesh(unit, mat);
    const edge = new THREE.LineSegments(unitEdges, kit.line);
    const lm = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
    });
    const label = new THREE.Mesh(plane, lm);
    label.renderOrder = 2;
    const hm = new THREE.MeshBasicMaterial({
      map: hatch.clone(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    texs.push(hm.map!);
    const hatchMesh = new THREE.Mesh(plane, hm);
    hatchMesh.renderOrder = 1;
    owned.push(mat, lm, hm);
    const g = new THREE.Group();
    g.add(mesh, edge, hatchMesh, label);
    memGroup.add(g);
    return {
      g,
      mesh,
      mat,
      edge,
      label,
      lm,
      hatchMesh,
      hm,
      key: "",
      owner: null as string | null,
      x0: 0,
    };
  });
  // Address ruler under the panel.
  const ticks = Array.from({ length: POOL + 1 }, () => {
    const lm = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
    });
    owned.push(lm);
    const m = new THREE.Mesh(plane, lm);
    memGroup.add(m);
    return { m, lm, key: "" };
  });
  // Base/limit bracket above the panel, the checked address, and the next-fit rover.
  const bracketMat = new THREE.MeshBasicMaterial({
    color: H.act,
    toneMapped: false,
  });
  const bracket = new THREE.Mesh(plane, bracketMat);
  const probeMat = new THREE.MeshBasicMaterial({
    color: H.act,
    toneMapped: false,
  });
  const probe = new THREE.Mesh(plane, probeMat);
  probe.renderOrder = 5;
  const roverMat = new THREE.MeshBasicMaterial({
    color: "#7c4dd6",
    side: THREE.DoubleSide,
  });
  const roverGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.3, -0.5, 0),
    new THREE.Vector3(0.3, -0.5, 0),
  ]);
  roverGeo.setIndex([0, 1, 2]);
  const rover = new THREE.Mesh(roverGeo, roverMat);
  owned.push(bracketMat, probeMat, roverMat);
  geos.push(roverGeo);
  memGroup.add(bracket, probe, rover);
  // The bytes arriving from the SSD fill the block from its start address.
  const fillMat = new THREE.MeshBasicMaterial({
    map: dataTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    toneMapped: false,
  });
  owned.push(fillMat);
  const fill = new THREE.Mesh(plane, fillMat);
  fill.renderOrder = 4;
  fill.visible = false;
  memGroup.add(fill);

  // ---- Program images on the SSD: the input queue ----------------------------------------------------
  const queueGroup = new THREE.Group();
  queueGroup.userData.part = "queue";
  scene.add(queueGroup);
  const cardPlane = new THREE.PlaneGeometry(CARD_W * 0.92, CARD_D * 0.9);
  cardPlane.rotateX(-Math.PI / 2);
  geos.push(cardPlane);
  const cards = Array.from({ length: 6 }, (_, i) => {
    const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
    const t = box(kit, CARD_W, 0.12, CARD_D, { mat });
    t.position.copy(cardC(i));
    queueGroup.add(t);
    const lm = new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
    });
    const top = new THREE.Mesh(cardPlane, lm);
    top.position.copy(cardC(i)).setY(CARD_Y + 0.13);
    queueGroup.add(top);
    owned.push(mat, lm);
    return { t, mat, top, lm, key: "" };
  });
  {
    const g = polyline(
      [
        new THREE.Vector3(SSD_C.x - 0.6, 0.45, SSD_C.z + 0.6),
        cardC(0).add(new THREE.Vector3(-CARD_W / 2, -0.05, -CARD_D / 2)),
      ],
      dashMat,
    );
    g.computeLineDistances();
    queueGroup.add(g);
  }

  const setTex = (lm: THREE.MeshBasicMaterial, tex: THREE.Texture) => {
    lm.map?.dispose();
    lm.map = tex;
    lm.needsUpdate = true;
  };

  let evt: {
    kind: "fill" | "move";
    owner: string;
    x0: number;
    x1: number;
    w: number;
  } | null = null;
  let lastKey = "";

  const update = () => {
    const {
      step: s,
      layers,
      programs,
      blockLabel,
      cardLabel,
      showRover,
    } = get();
    const k = s.kind;
    total = s.blocks.reduce((a, b) => Math.max(a, b.start + b.size), 0);
    const color =
      k === "examine"
        ? s.fits
          ? H.ok
          : H.no
        : k === "fail"
          ? H.no
          : k === "load"
            ? H.disk
            : k === "move" || k === "place" || k === "dispatch" || k === "check"
              ? programColour(programs, s.p)
              : H.kern;

    // CPU parts in use.
    const lit = new Set<BlockId>();
    if (k !== "load" && k !== "done") lit.add("core");
    if (k === "dispatch" || k === "check" || k === "move") lit.add("regs");
    if (k === "check") lit.add("mmu");
    if (
      ["examine", "place", "check", "move", "exit", "merge", "load"].includes(k)
    )
      lit.add("imc");
    if (k === "load") lit.add("io");
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      m.color.set(on ? color : BLOCK_BASE[id]);
      setGlow(m, on, color);
    }
    const disk = k === "load";
    M.ssdGlow.target = disk ? 0.85 : 0;
    M.ssdGlow.m.color.set(H.disk);
    setGlow(rk.m.nandTop, disk, H.disk);
    const ramOn = [
      "examine",
      "place",
      "load",
      "check",
      "move",
      "exit",
      "merge",
    ].includes(k);
    M.ramGlow.target = ramOn ? 0.6 : 0;
    M.ramGlow.m.color.set(color);

    // Blocks.
    const target = s.hole;
    s.blocks.forEach((b, i) => {
      const t = pool[i];
      if (!t) return;
      t.g.visible = true;
      const w = lenOf(b.size);
      const isHole = b.owner === null;
      const th = isHole ? 0.06 : b.owner === "OS" ? PT * 1.5 : PT;
      t.mesh.scale.set(Math.max(0.02, w - 0.05), PH, th);
      t.edge.scale.copy(t.mesh.scale);
      t.g.position.set(xOf(b.start) + 0.025, 0, 0);
      t.x0 = t.g.position.x;
      t.owner = b.owner;
      t.mat.color.set(
        isHole
          ? stage.dark
            ? "#2b3550"
            : "#ffffff"
          : programColour(programs, b.owner),
      );
      const hit =
        target !== null &&
        b.start === target.start &&
        (isHole
          ? k === "examine" || k === "merge" || k === "exit"
          : b.owner === s.p);
      const on =
        hit || (b.owner !== null && b.owner === s.p && k !== "request");
      setGlow(t.mat, on && !isHole, color);
      t.edge.material = hit ? litLine : isHole ? kit.faint : kit.line;
      // Fixed partitions: the unused end of the partition is internal fragmentation (hatched).
      const waste = b.used !== undefined ? b.size - b.used : 0;
      t.hatchMesh.visible = waste > 0;
      const usedW = b.used !== undefined ? lenOf(b.used) : w;
      if (waste > 0) {
        const ww = lenOf(waste);
        t.hatchMesh.scale.set(ww - 0.1, PH - 0.12, 1);
        t.hatchMesh.position.set(usedW, 0.06, th + 0.012);
        t.hm.map!.repeat.set(Math.max(0.3, ww / 0.5), PH / 0.5);
      }
      const { top, sub } = blockLabel(b);
      const lw = Math.max(0.1, Math.min(usedW, w) - 0.12);
      const lh = PH - 0.2;
      const ink = isHole
        ? stage.dark
          ? "#c7d2ea"
          : "#1e2a4a"
        : b.owner !== "OS" && programColour(programs, b.owner) === JOB_COLOUR
          ? "#1e2a4a"
          : "#ffffff";
      const key = `${top}|${sub}|${ink}|${lw.toFixed(2)}`;
      if (key !== t.key) {
        t.key = key;
        setTex(t.lm, labelTexture(top, sub, ink, lw, lh));
      }
      t.label.scale.set(lw, lh, 1);
      t.label.position.set(0.06, 0.1, th + 0.02);
    });
    for (let i = s.blocks.length; i < POOL; i++) pool[i].g.visible = false;

    // Ruler: start addresses under the panel, skipping ones that would touch.
    const marks = [...s.blocks.map((b) => b.start), total];
    let lastX = -Infinity;
    let n = 0;
    for (const a of marks) {
      const x = xOf(a);
      if (x - lastX < 1.0 && a !== total) continue;
      if (a === total && x - lastX < 1.0 && n > 0) n--;
      lastX = x;
      const tk = ticks[n++];
      tk.m.visible = true;
      tk.m.scale.set(1.4, 0.56, 1);
      tk.m.position.set(x - 0.7, -0.68, 0.02);
      const key = `${a}|${theme}`;
      if (key !== tk.key) {
        tk.key = key;
        setTex(
          tk.lm,
          labelTexture(
            `${a}`,
            "",
            stage.dark ? "#c7d2ea" : "#475569",
            1.4,
            0.56,
          ),
        );
      }
    }
    for (let i = n; i < ticks.length; i++) ticks[i].m.visible = false;

    // Base and limit: a bar above the panel from base to base + limit. The checked address: a line.
    const regs = s.regs;
    bracket.visible = !!regs;
    probe.visible = k === "check" && !!s.check;
    if (regs) {
      bracketMat.color.set(color);
      bracket.scale.set(lenOf(regs.limit), 0.16, 1);
      bracket.position.set(xOf(regs.base), PH + 0.18, PT);
    }
    if (s.check) {
      probeMat.color.set(stage.dark ? "#fde68a" : "#b45309");
      probe.scale.set(0.07, PH + 0.55, 1);
      probe.position.set(xOf(s.check.physical) - 0.035, -0.05, PT + 0.04);
    }
    rover.visible = showRover;
    rover.position.set(xOf(s.rover), -0.05, PT * 0.5);

    // Program cards.
    programs.slice(0, cards.length).forEach((p, i) => {
      const c = cards[i];
      c.t.visible = c.top.visible = true;
      const { top, sub, state } = cardLabel(s, p.name, p.size);
      const col =
        state === "ram"
          ? programColour(programs, p.name)
          : state === "waiting"
            ? WAIT_COLOUR
            : state === "ended"
              ? stage.dark
                ? "#3a4152"
                : "#d5dae3"
              : "#ffffff";
      c.mat.color.set(col);
      const active =
        s.p === p.name && (k === "request" || k === "load" || k === "fail");
      setGlow(c.mat, active, k === "load" ? H.disk : color);
      const ink = state === "ram" ? "#ffffff" : "#1e2a4a";
      const key = `${top}|${sub}|${ink}`;
      if (key !== c.key) {
        c.key = key;
        setTex(c.lm, tileTexture(top, sub, ink));
      }
    });
    for (let i = programs.length; i < cards.length; i++)
      cards[i].t.visible = cards[i].top.visible = false;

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
    if (k === "request" || k === "fail" || disk) busy.add("queue");
    if (disk) {
      busy.add("ssd");
      busy.add("pcie");
    }
    if (busOn) busy.add("bus");
    if (busOn || pcieOn) busy.add("ring");
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.t}:${k}:${s.op}:${s.p ?? ""}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    evt = null;
    memGroup.updateMatrixWorld(true);
    // Where a wire meets the memory panel: the bottom edge of the panel at that address.
    const at = (addr: number) => world(xOf(addr), 0.15, PT + 0.1);
    let path: THREE.Vector3[] | null = null;
    const pi = programs.findIndex((p) => p.name === s.p);
    switch (k) {
      case "request":
      case "fail":
        path =
          pi >= 0
            ? [
                cardC(pi).setY(CARD_Y + 0.3),
                SSD_C.clone().setY(0.6),
                P.io,
                P.core,
              ]
            : null;
        break;
      case "examine":
      case "merge":
        path = s.hole
          ? [P.core, ...M.paths.coreToRam(at(s.hole.start + s.hole.size / 2))]
          : null;
        break;
      case "place":
      case "exit":
        path = s.hole
          ? [
              P.core,
              ...M.paths.coreToRam(
                at(
                  s.hole.start +
                    Math.min(s.hole.size, s.size ?? s.hole.size) / 2,
                ),
              ),
            ]
          : null;
        break;
      case "load":
        if (s.hole && s.size !== null) {
          path = M.paths.ssdToRam(at(s.hole.start + s.size / 2));
          evt = {
            kind: "fill",
            owner: s.p!,
            x0: xOf(s.hole.start),
            x1: 0,
            w: lenOf(s.size),
          };
        }
        break;
      case "dispatch":
        path = [P.core, P.regs];
        break;
      case "check":
        path = s.check
          ? [P.core, P.regs, P.mmu, ...M.paths.coreToRam(at(s.check.physical))]
          : null;
        break;
      case "move":
        if (s.move) {
          // memmove runs on the CPU: read the old place, write the new one.
          path = [
            ...M.paths.coreToRam(at(s.move.from + s.move.size / 2)).reverse(),
            ...M.paths.coreToRam(at(s.move.to + s.move.size / 2)),
          ];
          evt = {
            kind: "move",
            owner: s.p!,
            x0: xOf(s.move.from) + 0.025,
            x1: xOf(s.move.to) + 0.025,
            w: 0,
          };
        }
        break;
    }
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === "dispatch" || k === "check")
      stage.setFocus(die.clone().lerp(PANEL, 0.4).setY(1.6), 0.85);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as ContigPartId) {
      case "memory":
        memGroup.updateMatrixWorld(true);
        return world(-PL / 2, PH, PT);
      case "queue":
        return cardC(0).setY(CARD_Y + 0.1);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    memGroup.updateMatrixWorld(true);
    for (const x of [-PL / 2 - 0.3, PL / 2 + 0.3])
      for (const y of [-0.9, PH + 0.5]) pts.push(world(x, y, 0));
    const n = Math.max(1, Math.min(cards.length, get().programs.length));
    pts.push(
      cardC(0).add(new THREE.Vector3(-CARD_W / 2, 0, CARD_D / 2)),
      cardC(n - 1).add(new THREE.Vector3(CARD_W / 2, 0, CARD_D / 2)),
    );
    return pts;
  };

  stage.onFrame = ({ frozen, prog, ease }) => {
    fill.visible = false;
    for (const t of pool) if (t.g.visible) t.g.position.x = t.x0;
    if (!evt) return;
    if (evt.kind === "fill") {
      fill.scale.set(Math.max(0.001, (evt.w - 0.1) * prog), PH - 0.1, 1);
      fill.position.set(evt.x0 + 0.05, 0.05, PT + 0.03);
      fill.visible = prog < 1 || frozen;
    } else {
      const t = pool.find((x) => x.g.visible && x.owner === evt!.owner);
      if (t) t.g.position.x = evt.x0 + (evt.x1 - evt.x0) * ease;
    }
  };

  stage.finalize([...M.dynamic], [memGroup, queueGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      geos.forEach((g) => g.dispose());
      owned.forEach((m) => {
        const mm = m as THREE.MeshBasicMaterial;
        if (mm.map && !texs.includes(mm.map)) mm.map.dispose();
        m.dispose();
      });
      texs.forEach((t) => t.dispose());
    },
  };
}
