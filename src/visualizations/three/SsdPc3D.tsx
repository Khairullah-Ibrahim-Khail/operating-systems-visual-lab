import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { chipMarkTexture, contactShadow, ihsTexture, many, realBoard, realDimm, solid, std } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * An NVMe SSD, enlarged, plugged into the M.2 slot of a PC. On the PC: the CPU (the file system and the driver
 * run here) and RAM. On the SSD: the gold edge connector (PCIe ×4), the controller (it runs the flash
 * translation layer), its DRAM (the mapping table lives here) and two NAND flash packages. Above the first
 * NAND package floats its inside: 5 erase blocks of 4 pages. Above the DRAM floats the mapping table
 * (LBA → page). In front of the PC: the 12 logical blocks as the file system sees them.
 */
export type SsdPartId = 'cpu' | 'ram' | 'host' | 'slot' | 'ctrl' | 'dram' | 'map' | 'nand' | 'blocks';
export type SsdFlow = 'write' | 'copy' | 'erase' | 'trim' | 'host' | 'ctrl' | null;
export interface SsdTile {
  top: string;
  sub: string;
  color: string;
  state: 'ok' | 'faded' | 'empty' | 'bad';
  hot: boolean;
}
export interface SsdMachineProps {
  stepKey: string;
  flow: SsdFlow;
  color: string;
  /** blocks[b] = header tile and its 4 pages. */
  blocks: Array<{ head: SsdTile; pages: SsdTile[] }>;
  map: SsdTile[];
  host: SsdTile[];
  /** The physical page the step writes to (the end of the moving data), if any. */
  target: number | null;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: SsdPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<SsdPartId, string>>; about: Partial<Record<SsdPartId, string>>; busy: string; idle: string };
}

// ---- Layout (the SSD is drawn about 4× larger than the PC around it) ----------------------------------------
// Front row: the PC board (left) and the SSD in its M.2 slot. In front of them: the 12 logical blocks.
// Behind them, standing up so they can be read: the mapping table (left) and the inside of the flash (right).
const MB = { x: -8.6, z: 4.2, w: 8, d: 7.4 };
const CPU = new THREE.Vector3(-10.4, 0, 2.6);
const DIMM = new THREE.Vector3(-7.0, 0, 3.0);
const SSD = { x0: -4.6, len: 17, z: 4.4, w: 4.4 };
const CTRL = new THREE.Vector3(-1.4, 0, SSD.z);
const DRAM = new THREE.Vector3(2.0, 0, SSD.z);
const NAND0 = new THREE.Vector3(6.4, 0, SSD.z);
const NAND1 = new THREE.Vector3(10.4, 0, SSD.z);
// The inside of NAND package 0: 5 blocks side by side; each column is the block's name on top and its 4 pages.
const BT_W = 3.0;
const BT_H = 1.3;
const GAP = 0.16;
const GRID = { x: 5.4, y: 0.9, z: 0.2 };
const colX = (b: number, nb: number) => (b - (nb - 1) / 2) * (BT_W + 0.25);
/** Height of row r inside the panel: row 0 (the block's name) on top, then pages 0, 1, 2, 3. */
const rowY = (r: number, rows: number) => 0.3 + (rows - 1 - r) * (BT_H + GAP);
// The mapping table: two columns of 6 entries.
const MT_W = 2.6;
const MT_H = 1.0;
const MAP = { x: -7.6, y: 0.9, z: 0.2 };
const mapX = (l: number) => (l < 6 ? -1 : 1) * (MT_W / 2 + 0.12);
const mapY = (l: number) => 0.3 + (5 - (l % 6)) * (MT_H + 0.14);
// The 12 logical blocks of the file system, in front of the PC.
const HT_W = 1.35;
const HOST = { x: -3.2, z: 9.6, y: 0.35 };
const hostX = (l: number) => HOST.x + (l - 5.5) * (HT_W + 0.1);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0.5, 2.2, 3.2), home: new THREE.Vector3(0.5, 21, 31) };
const PLAN_TARGET = new THREE.Vector3(0.5, 0, 2.4);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

export function SsdPc3D(props: SsdMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildSsdScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      camera3d={CAM3D}
      camera2d={CAM2D}
      callouts={props.callouts}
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

type Cell = { mat: THREE.MeshLambertMaterial; face: THREE.Mesh; key: string; edge: THREE.LineSegments; aspect: number };

function buildSsdScene(stage: LabStage, get: () => SsdMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const first = get();
  const setGlow = stage.setGlow.bind(stage);
  const owned: Array<{ dispose: () => void }> = [];
  const own = <T extends { dispose: () => void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const cells: Cell[] = [];
  const plateMat = own(new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.9 }));
  const dashMat = own(new THREE.LineDashedMaterial({ color: stage.dark ? '#8ea6d6' : '#64748b', dashSize: 0.25, gapSize: 0.18 }));
  const litLine = own(new THREE.LineBasicMaterial({ color: first.color }));
  const part = (id: SsdPartId) => {
    const g = new THREE.Group();
    g.userData.part = id;
    scene.add(g);
    return g;
  };
  /** A tile: a thin box with a label on its face. A standing tile faces the camera (+z). */
  const makeTile = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3, standing = false): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = standing ? box(kit, w, d, 0.12, { mat }) : box(kit, w, 0.12, d, { mat });
    b.position.copy(at);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, d * 0.86), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    if (standing) face.position.set(0, d / 2, 0.065);
    else {
      face.rotation.x = -Math.PI / 2;
      face.position.set(0, 0.13, 0);
    }
    b.add(face);
    parent.add(b);
    const c = { mat, face, key: '', edge: b.userData.edges as THREE.LineSegments, aspect: (w * 0.95) / (d * 0.86) };
    cells.push(c);
    return c;
  };
  const paint = (c: Cell, t: SsdTile) => {
    const empty = stage.dark ? '#26324d' : '#f1f5f9';
    if (t.state === 'ok') c.mat.color.set(t.color);
    else if (t.state === 'faded') c.mat.color.set(t.color).lerp(new THREE.Color(empty), 0.55);
    else if (t.state === 'bad') c.mat.color.set(stage.dark ? '#3b4256' : '#cbd5e1');
    else c.mat.color.set(empty);
    setGlow(c.mat, t.hot, t.color);
    c.edge.material = t.hot ? litLine : kit.line;
    const ink = t.state === 'ok' ? '#ffffff' : t.state === 'faded' ? (stage.dark ? '#f1f5f9' : '#1e2a4a') : stage.dark ? '#94a3b8' : '#475569';
    const key = `${t.top}|${t.sub}|${ink}`;
    if (key === c.key) return;
    c.key = key;
    const m = c.face.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = c.aspect > 3 ? rowLabelTexture(t.top, t.sub, ink, c.aspect) : labelTexture(t.top, t.sub, ink, c.aspect > 1.4);
    m.needsUpdate = true;
  };

  // ---- The PC: board, CPU, RAM, M.2 slot --------------------------------------------------------------------
  const cpuG = part('cpu');
  const ramG = part('ram');
  const slotG = part('slot');
  {
    const board = realBoard(rk, MB.w, MB.d);
    board.position.set(MB.x, 0, MB.z);
    cpuG.add(board);
    const sock = solid(rk, 2.6, 0.12, 2.6, rk.m.substrate);
    sock.position.copy(CPU).setY(0.18);
    cpuG.add(sock);
    const lidTex = own(ihsTexture(['CPU', 'file system']));
    const lidMat = own(std('#ffffff', 0.35, 0.6, { map: lidTex }));
    const lid = solid(rk, 2.0, 0.22, 2.0, [rk.m.nickel, rk.m.nickel, lidMat, rk.m.nickel, rk.m.nickel, rk.m.nickel]);
    lid.position.copy(CPU).setY(0.3);
    cpuG.add(lid);
    const dimm = realDimm(rk, 5.4);
    dimm.position.copy(DIMM).setY(0.18);
    ramG.add(dimm);
    const slot = solid(rk, 0.6, 0.45, SSD.w * 0.6, rk.m.plastic);
    slot.position.set(SSD.x0 - 0.3, 0.18, SSD.z);
    slotG.add(slot);
  }

  // ---- The SSD ------------------------------------------------------------------------------------------------
  const ctrlG = part('ctrl');
  const dramG = part('dram');
  const nandG = part('nand');
  const pcbMat = own(new THREE.MeshPhysicalMaterial({ color: '#16241c', roughness: 0.6, clearcoat: 0.6 }));
  {
    const pcb = solid(rk, SSD.len, 0.14, SSD.w, pcbMat);
    pcb.position.set(SSD.x0 + SSD.len / 2, 0.35, SSD.z);
    nandG.add(pcb);
    const sh = contactShadow(rk, SSD.len + 0.6, SSD.w + 0.6);
    sh.position.set(SSD.x0 + SSD.len / 2, 0.005, SSD.z);
    nandG.add(sh);
    // Gold fingers of the M.2 edge connector, with the M-key notch.
    const fingers: Array<[number, number, number]> = [];
    for (let i = 0; i < 26; i++) {
      const z = SSD.z - SSD.w / 2 + 0.25 + i * ((SSD.w - 0.5) / 25);
      if (Math.abs(z - (SSD.z + 0.9)) < 0.18) continue;
      fingers.push([SSD.x0 + 0.35, 0.49, z]);
    }
    slotG.add(many(0.5, 0.012, 0.1, rk.m.gold, fingers));
    // The screw at the far end.
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.18, 24), rk.m.nickel);
    screw.position.set(SSD.x0 + SSD.len - 0.35, 0.58, SSD.z);
    nandG.add(screw);
  }
  const chipSide = own(std('#1d2027', 0.55));
  const ctrlFace = own(chipMarkTexture(['CONTROLLER', 'FTL'], 2.4, 2.4, '#1d2027'));
  const dramFace = own(chipMarkTexture(['DRAM'], 2.2, 1.6, '#1d2027'));
  const nandFace0 = own(chipMarkTexture(['NAND', 'TLC'], 3.2, 3.0, '#1d2027'));
  const nandFace1 = own(chipMarkTexture(['NAND', 'TLC'], 3.2, 3.0, '#1d2027'));
  const ctrlMat = own(new THREE.MeshStandardMaterial({ map: ctrlFace, roughness: 0.55 }));
  const dramMat = own(new THREE.MeshStandardMaterial({ map: dramFace, roughness: 0.55 }));
  const nandMat0 = own(new THREE.MeshStandardMaterial({ map: nandFace0, roughness: 0.55 }));
  const nandMat1 = own(new THREE.MeshStandardMaterial({ map: nandFace1, roughness: 0.55 }));
  const chip = (g: THREE.Group, w: number, d: number, at: THREE.Vector3, face: THREE.Material) => {
    const c = solid(rk, w, 0.2, d, [chipSide, chipSide, face, chipSide, chipSide, chipSide]);
    c.position.copy(at).setY(0.49);
    g.add(c);
  };
  chip(ctrlG, 2.4, 2.4, CTRL, ctrlMat);
  chip(dramG, 2.2, 1.6, DRAM, dramMat);
  chip(nandG, 3.2, 3.0, NAND0, nandMat0);
  chip(nandG, 3.2, 3.0, NAND1, nandMat1);
  {
    const caps: Array<[number, number, number]> = [];
    for (let i = 0; i < 10; i++) caps.push([CTRL.x - 1.0 + i * 0.22, 0.49, SSD.z + SSD.w / 2 - 0.35]);
    ctrlG.add(many(0.12, 0.08, 0.08, rk.m.smd, caps));
  }

  /** A panel group: standing behind the machine in 3D; lying flat (pointing back) in the 2D plan. */
  const panel = (g: THREE.Group, at: { x: number; y: number; z: number }) => {
    const p = new THREE.Group();
    if (stage.flat) {
      p.rotation.x = -Math.PI / 2;
      p.position.set(at.x, 0.3, at.z);
    } else p.position.set(at.x, at.y, at.z);
    g.add(p);
    return p;
  };
  /** World position of a point (x, y) on a panel's face. */
  const onPanel = (at: { x: number; y: number; z: number }, x: number, y: number) =>
    stage.flat ? new THREE.Vector3(at.x + x, 0.5, at.z - y) : new THREE.Vector3(at.x + x, at.y + y, at.z + 0.2);

  // ---- The blocks inside NAND package 0 ----------------------------------------------------------------------
  const blocksG = part('blocks');
  const nb = first.blocks.length;
  const np = first.blocks[0]?.pages.length ?? 0;
  const rows = np + 1;
  const gridW = nb * (BT_W + 0.25) + 0.3;
  const gridH = rows * (BT_H + GAP) + 0.45;
  const gridP = panel(blocksG, GRID);
  {
    const plate = box(kit, gridW, gridH, 0.06, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(0, 0.1, -0.1);
    gridP.add(plate);
    if (!stage.flat) blocksG.add(polyline([new THREE.Vector3(NAND0.x, 0.75, NAND0.z - 1.5), new THREE.Vector3(NAND0.x, GRID.y + 0.1, GRID.z)], dashMat));
  }
  const headCells = first.blocks.map((_, b) => makeTile(gridP, BT_W, BT_H, new THREE.Vector3(colX(b, nb), rowY(0, rows), 0), true));
  const pageCells = first.blocks.map((blk, b) => blk.pages.map((_, p) => makeTile(gridP, BT_W, BT_H, new THREE.Vector3(colX(b, nb), rowY(p + 1, rows), 0), true)));

  // ---- The mapping table (in the SSD's DRAM) ------------------------------------------------------------------
  const mapG = part('map');
  const mapW = 2 * MT_W + 0.6;
  const mapH = 6 * (MT_H + 0.14) + 0.45;
  const mapP = panel(mapG, MAP);
  {
    const plate = box(kit, mapW, mapH, 0.06, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(0, 0.1, -0.1);
    mapP.add(plate);
    if (!stage.flat) mapG.add(polyline([new THREE.Vector3(DRAM.x, 0.75, DRAM.z - 0.8), new THREE.Vector3(DRAM.x - 1.2, 0.75, MAP.z + 0.6), new THREE.Vector3(MAP.x + mapW / 2 - 0.3, MAP.y + 0.1, MAP.z)], dashMat));
  }
  const mapCells = first.map.map((_, l) => makeTile(mapP, MT_W, MT_H, new THREE.Vector3(mapX(l), mapY(l), 0), true));

  // ---- The file system's view: 12 logical blocks ------------------------------------------------------------
  const hostG = part('host');
  {
    const plate = box(kit, first.host.length * (HT_W + 0.1) + 0.3, 0.05, 1.7, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(HOST.x, HOST.y - 0.06, HOST.z);
    hostG.add(plate);
    const g = polyline([new THREE.Vector3(hostX(0) + 0.5, HOST.y, HOST.z - 0.85), DIMM.clone().setY(1.4).setZ(DIMM.z + 2.7)], dashMat);
    hostG.add(g);
  }
  const hostCells = first.host.map((_, l) => makeTile(hostG, HT_W, 1.35, new THREE.Vector3(hostX(l), HOST.y, HOST.z)));

  // ---- Glows and points ---------------------------------------------------------------------------------------
  const cpuGlow = stage.partGlow(CPU.clone().setY(0.9), 3);
  const ctrlGlow = stage.partGlow(CTRL.clone().setY(0.9), 3);
  const nandGlow = stage.partGlow(NAND0.clone().setY(0.9), 3.6);
  const cpuTop = CPU.clone().setY(0.8);
  const ramTop = DIMM.clone().setY(1.8);
  const slotTop = new THREE.Vector3(SSD.x0 + 0.2, 0.8, SSD.z);
  const ctrlTop = CTRL.clone().setY(0.9);
  const dramTop = DRAM.clone().setY(0.9);
  const nandTop = NAND0.clone().setY(0.9);
  const pagePos = (phys: number) => onPanel(GRID, colX(Math.floor(phys / np), nb), rowY((phys % np) + 1, rows) + BT_H / 2);

  let lastKey = '';
  const update = () => {
    const props = get();
    const { flow, color } = props;
    litLine.color.set(color);
    const ctrlOn = flow !== null && flow !== 'host';
    cpuGlow.target = flow === 'write' || flow === 'trim' || flow === 'host' ? 0.4 : 0;
    ctrlGlow.target = ctrlOn ? 0.45 : 0;
    nandGlow.target = flow === 'write' || flow === 'copy' || flow === 'erase' ? 0.45 : 0;
    for (const g of [cpuGlow, ctrlGlow, nandGlow]) g.m.color.set(color);
    props.blocks.forEach((blk, b) => {
      paint(headCells[b], blk.head);
      blk.pages.forEach((t, p) => pageCells[b][p] && paint(pageCells[b][p], t));
    });
    props.map.forEach((t, l) => mapCells[l] && paint(mapCells[l], t));
    props.host.forEach((t, l) => hostCells[l] && paint(hostCells[l], t));
    const busy = stage.busy;
    busy.clear();
    if (flow === 'write' || flow === 'trim' || flow === 'host') {
      busy.add('cpu');
      busy.add('ram');
      busy.add('host');
    }
    if (flow === 'write' || flow === 'trim') busy.add('slot');
    if (ctrlOn) {
      busy.add('ctrl');
      busy.add('dram');
      busy.add('map');
    }
    if (flow === 'write' || flow === 'copy' || flow === 'erase') {
      busy.add('nand');
      busy.add('blocks');
    }
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    const end = props.target !== null ? [nandTop, pagePos(props.target)] : [nandTop];
    let path: THREE.Vector3[] | null = null;
    if (flow === 'write') path = [ramTop, cpuTop, slotTop, ctrlTop, dramTop, ...end];
    else if (flow === 'copy') path = [nandTop, ctrlTop, ...end];
    else if (flow === 'trim') path = [ramTop, cpuTop, slotTop, ctrlTop, dramTop];
    else if (flow === 'ctrl') path = [ctrlTop, dramTop];
    stage.setFocus(stage.wholeView, 1);
    stage.travel(props.layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as SsdPartId) {
      case 'cpu':
        return CPU.clone().setY(0.5).setX(CPU.x - 1.0);
      case 'ram':
        return DIMM.clone().setY(1.5).setZ(DIMM.z - 2.7);
      case 'host':
        return new THREE.Vector3(hostX(0) - HT_W / 2, HOST.y, HOST.z);
      case 'slot':
        return new THREE.Vector3(SSD.x0 - 0.3, 0.6, SSD.z + SSD.w / 2);
      case 'ctrl':
        return CTRL.clone().setY(0.6).setZ(SSD.z + 1.2);
      case 'dram':
        return DRAM.clone().setY(0.6).setZ(SSD.z + 0.8);
      case 'map':
        return onPanel(MAP, -mapW / 2, mapH * 0.75);
      case 'nand':
        return NAND1.clone().setY(0.6).setX(NAND1.x + 1.6);
      case 'blocks':
        return onPanel(GRID, gridW / 2, gridH * 0.75);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(MB.x - MB.w / 2, 0, MB.z - MB.d / 2),
    new THREE.Vector3(MB.x - MB.w / 2, 0, MB.z + MB.d / 2),
    new THREE.Vector3(SSD.x0 + SSD.len, 0.5, SSD.z + SSD.w / 2),
    onPanel(GRID, gridW / 2, gridH),
    onPanel(GRID, gridW / 2, 0),
    onPanel(MAP, -mapW / 2, mapH),
    new THREE.Vector3(hostX(0) - HT_W / 2, HOST.y, HOST.z + 0.85),
    new THREE.Vector3(hostX(first.host.length - 1) + HT_W / 2, HOST.y, HOST.z + 0.85),
  ];
  stage.finalize([], [blocksG, mapG, hostG, cpuG, ramG, slotG, ctrlG, dramG, nandG]);

  return {
    update,
    dispose: () => {
      for (const o of owned) o.dispose();
      for (const c of cells) {
        const m = c.face.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
        c.mat.dispose();
      }
    },
  };
}
