import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { contactShadow, ihsTexture, realBoard, realDimm, solid, std } from './realHardware';
import { rowLabelTexture } from './ProcMachine3D';
import type { AccessTile } from './AccessPc3D';

/**
 * User mode and kernel mode inside a PC. On the board: the CPU (its registers, and the MMU that checks every
 * address against the page-table bits) and RAM (each process's page tables, and the pages themselves). Three
 * panels stand behind: the CPU's registers (left), the privilege levels with a marker on the one the CPU runs
 * at now (middle), and the page table the CPU is using, the one CR3 (or TTBR0_EL1) points to (right).
 */
export type RingsPartId = 'cpu' | 'regs' | 'rings' | 'ram' | 'table';
export type RingsFlow = 'access' | 'fault' | 'trap' | 'return' | 'switch' | 'kernel' | null;
export interface RingsMachineProps {
  stepKey: string;
  flow: RingsFlow;
  color: string;
  regs: AccessTile[];
  table: AccessTile[];
  /** Privilege levels from the most privileged (inner) to the least (outer). */
  levels: Array<{ name: string; note: string; used: boolean }>;
  /** Index into levels the CPU runs at now. */
  current: number;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: RingsPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<RingsPartId, string>>; about: Partial<Record<RingsPartId, string>>; busy: string; idle: string };
}
export const REG_ROWS = 8;
export const TABLE_ROWS = 4;

// ---- Layout --------------------------------------------------------------------------------------------------
const MB = { x: 0, z: 5.4, w: 20, d: 6.4 };
const CPU = new THREE.Vector3(-4.6, 0, 5.4);
const DIMM = new THREE.Vector3(6.4, 0, 5.0);
const P_W = 7.0;
const ROW_H = 0.86;
const HEAD_H = 1.2;
const GAP = 0.12;
const REGS = { x: -8.2, y: 0.9, z: 0.4 };
const TABLE = { x: 8.2, y: 0.9, z: 0.4 };
const R_IN = 0.75;
const R_STEP = 0.85;
/** Outer radius for four levels. The disc sits on top of its panel origin, like the other panels. */
const R_OUT = R_IN + 4 * R_STEP;
const RING = { x: 0, y: 1.05, z: 0.6 };
const heightOf = (rows: number) => HEAD_H + rows * (ROW_H + GAP) + 0.45;
const rowY = (h: number, r: number) => (r < 0 ? h - 0.22 - HEAD_H / 2 : h - 0.22 - HEAD_H - GAP - r * (ROW_H + GAP) - ROW_H / 2);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0, 3.2, 3.0), home: new THREE.Vector3(0, 14, 35) };
const PLAN_TARGET = new THREE.Vector3(0, 0, 2.6);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

export function RingsPc3D(props: RingsMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildRingsScene}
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

function buildRingsScene(stage: LabStage, get: () => RingsMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const first = get();
  const owned: Array<{ dispose: () => void }> = [];
  const own = <T extends { dispose: () => void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const cells: Cell[] = [];
  const plateMat = own(new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.9 }));
  const dashMat = own(new THREE.LineDashedMaterial({ color: stage.dark ? '#8ea6d6' : '#64748b', dashSize: 0.25, gapSize: 0.18 }));
  const litLine = own(new THREE.LineBasicMaterial({ color: first.color }));
  const part = (id: RingsPartId) => {
    const g = new THREE.Group();
    g.userData.part = id;
    scene.add(g);
    return g;
  };
  const makeTile = (parent: THREE.Object3D, w: number, h: number, at: THREE.Vector3): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, h, 0.12, { mat });
    b.position.copy(at);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.96, h * 0.84), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    face.position.set(0, h / 2, 0.065);
    b.add(face);
    parent.add(b);
    const c = { mat, face, key: '', edge: b.userData.edges as THREE.LineSegments, aspect: (w * 0.96) / (h * 0.84) };
    cells.push(c);
    return c;
  };
  const paint = (c: Cell, t: AccessTile) => {
    const empty = stage.dark ? '#26324d' : '#f1f5f9';
    const line = stage.dark ? '#33415f' : '#ffffff';
    if (t.state === 'ok') c.mat.color.set(t.color);
    else if (t.state === 'line') c.mat.color.set(t.hot ? new THREE.Color(t.color).lerp(new THREE.Color(line), 0.78) : new THREE.Color(line));
    else c.mat.color.set(empty);
    stage.setGlow(c.mat, t.hot, t.color);
    c.edge.material = t.hot ? litLine : kit.line;
    const ink = t.state === 'ok' ? '#ffffff' : t.state === 'line' ? (stage.dark ? '#f1f5f9' : '#1e2a4a') : stage.dark ? '#64748b' : '#94a3b8';
    const key = `${t.top}|${t.sub}|${ink}`;
    if (key === c.key) return;
    c.key = key;
    const m = c.face.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = rowLabelTexture(t.top, t.sub, ink, c.aspect);
    m.needsUpdate = true;
  };
  /** A standing panel in 3D; lying flat (pointing back) in the 2D plan. */
  const panel = (g: THREE.Group, at: { x: number; y: number; z: number }) => {
    const p = new THREE.Group();
    if (stage.flat) {
      p.rotation.x = -Math.PI / 2;
      p.position.set(at.x, 0.3, at.z);
    } else p.position.set(at.x, at.y, at.z);
    g.add(p);
    return p;
  };
  const onPanel = (at: { x: number; y: number; z: number }, x: number, y: number) =>
    stage.flat ? new THREE.Vector3(at.x + x, 0.5, at.z - y) : new THREE.Vector3(at.x + x, at.y + y, at.z + 0.2);

  // ---- The board: CPU and RAM ---------------------------------------------------------------------------------
  const cpuG = part('cpu');
  const ramG = part('ram');
  {
    const board = realBoard(rk, MB.w, MB.d);
    board.position.set(MB.x, 0, MB.z);
    cpuG.add(board);
    const sock = solid(rk, 3.0, 0.12, 3.0, rk.m.substrate);
    sock.position.copy(CPU).setY(0.18);
    cpuG.add(sock);
    const lidMat = own(std('#ffffff', 0.35, 0.6, { map: own(ihsTexture(['CPU', 'MMU · registers'])) }));
    const lid = solid(rk, 2.4, 0.22, 2.4, [rk.m.nickel, rk.m.nickel, lidMat, rk.m.nickel, rk.m.nickel, rk.m.nickel]);
    lid.position.copy(CPU).setY(0.3);
    cpuG.add(lid);
    for (let i = 0; i < 2; i++) {
      const dimm = realDimm(rk, 5.4);
      dimm.position.copy(DIMM).setY(0.18).setX(DIMM.x + (i - 0.5) * 1.1);
      ramG.add(dimm);
    }
    const sh = contactShadow(rk, MB.w + 0.6, MB.d + 0.6);
    sh.position.set(MB.x, 0.002, MB.z);
    cpuG.add(sh);
  }

  // ---- Registers and page table panels ----------------------------------------------------------------------
  const makePanel = (id: 'regs' | 'table', at: { x: number; y: number; z: number }, rows: number, from: THREE.Vector3) => {
    const g = part(id);
    const p = panel(g, at);
    const h = heightOf(rows);
    const plate = box(kit, P_W + 0.3, h, 0.06, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(0, 0, -0.1);
    p.add(plate);
    if (!stage.flat) g.add(polyline([from, new THREE.Vector3(from.x, from.y, at.z + 1.2), new THREE.Vector3(at.x, at.y + 0.05, at.z)], dashMat));
    const head = makeTile(p, P_W, HEAD_H, new THREE.Vector3(0, rowY(h, -1) - HEAD_H / 2, 0));
    const list = Array.from({ length: rows }, (_, r) => makeTile(p, P_W, ROW_H, new THREE.Vector3(0, rowY(h, r) - ROW_H / 2, 0)));
    return { cells: [head, ...list], h };
  };
  const regsP = makePanel('regs', REGS, REG_ROWS, CPU.clone().setY(0.6).setX(CPU.x - 1.0).setZ(CPU.z - 1.3));
  const tableP = makePanel('table', TABLE, TABLE_ROWS, DIMM.clone().setY(1.6).setZ(DIMM.z - 2.6));

  // ---- The privilege rings: a disc of concentric rings, the most privileged in the middle ------------------
  const ringsG = part('rings');
  const ringP = panel(ringsG, RING);
  const disc = new THREE.Group();
  disc.position.set(0, R_OUT, 0);
  ringP.add(disc);
  const nLev = first.levels.length;
  const ringMats: THREE.MeshStandardMaterial[] = [];
  const ringLabels: Array<{ mesh: THREE.Mesh; key: string }> = [];
  const rMid = (i: number) => R_IN + i * R_STEP + R_STEP * 0.42;
  for (let i = 0; i < nLev; i++) {
    const m = own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1 }));
    ringMats.push(m);
    const ring = new THREE.Mesh(own(new THREE.RingGeometry(R_IN + i * R_STEP, R_IN + i * R_STEP + R_STEP * 0.84, 72)), m);
    disc.add(ring);
    const edge = new THREE.LineSegments(own(new THREE.EdgesGeometry(ring.geometry, 30)), kit.line);
    disc.add(edge);
    const label = new THREE.Mesh(own(new THREE.PlaneGeometry(2.3, 0.68)), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    label.position.set(0, rMid(i), 0.02);
    disc.add(label);
    ringLabels.push({ mesh: label, key: '' });
  }
  {
    const core = new THREE.Mesh(own(new THREE.CircleGeometry(R_IN * 0.9, 48)), own(new THREE.MeshStandardMaterial({ color: stage.dark ? '#334155' : '#cbd5e1', roughness: 0.7 })));
    core.position.z = -0.01;
    disc.add(core);
    if (!stage.flat) ringsG.add(polyline([CPU.clone().setY(0.6).setZ(CPU.z - 1.3), new THREE.Vector3(CPU.x, 0.6, RING.z + 1.0), new THREE.Vector3(RING.x, RING.y, RING.z)], dashMat));
  }
  const markerMat = own(new THREE.MeshStandardMaterial({ color: first.color, emissive: first.color, emissiveIntensity: 0.6, roughness: 0.3 }));
  const marker = new THREE.Mesh(own(new THREE.SphereGeometry(0.28, 24, 16)), markerMat);
  disc.add(marker);
  const ANG = Math.PI * 0.22;
  const placeMarker = (r: number) => marker.position.set(Math.cos(ANG) * r, Math.sin(ANG) * r, 0.3);
  let mFrom = rMid(first.current);
  let mTo = mFrom;
  placeMarker(mTo);
  const ringTop = (i: number) => onPanel(RING, Math.cos(ANG) * rMid(i), R_OUT + Math.sin(ANG) * rMid(i));

  // ---- Glows and points ---------------------------------------------------------------------------------------
  const cpuGlow = stage.partGlow(CPU.clone().setY(0.9), 3.4);
  const ramGlow = stage.partGlow(DIMM.clone().setY(1.2), 3.4);
  const cpuTop = CPU.clone().setY(0.8);
  const ramTop = DIMM.clone().setY(1.7);

  stage.onFrame = ({ ease }) => placeMarker(mFrom + (mTo - mFrom) * ease);

  let lastKey = '';
  const update = () => {
    const props = get();
    const { flow, color } = props;
    litLine.color.set(color);
    markerMat.color.set(color);
    markerMat.emissive.set(color);
    cpuGlow.target = flow ? 0.45 : 0.15;
    ramGlow.target = flow === 'access' || flow === 'switch' || flow === 'kernel' ? 0.4 : 0;
    for (const g of [cpuGlow, ramGlow]) g.m.color.set(color);
    props.regs.forEach((t, i) => regsP.cells[i] && paint(regsP.cells[i], t));
    props.table.forEach((t, i) => tableP.cells[i] && paint(tableP.cells[i], t));
    const base = stage.dark ? '#33415f' : '#ffffff';
    const unused = stage.dark ? '#1e2943' : '#e2e8f0';
    props.levels.forEach((lv, i) => {
      const on = i === props.current;
      ringMats[i].color.set(on ? color : lv.used ? base : unused);
      stage.setGlow(ringMats[i], on, color);
      const ink = on ? '#ffffff' : lv.used ? (stage.dark ? '#f1f5f9' : '#1e2a4a') : stage.dark ? '#64748b' : '#94a3b8';
      const key = `${lv.name}|${ink}`;
      const L = ringLabels[i];
      if (L && L.key !== key) {
        L.key = key;
        const m = L.mesh.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.map = rowLabelTexture(lv.name, '', ink, 2.3 / 0.68);
        m.needsUpdate = true;
      }
    });
    const busy = stage.busy;
    busy.clear();
    busy.add('cpu');
    busy.add('regs');
    if (flow === 'trap' || flow === 'return') busy.add('rings');
    if (flow === 'access' || flow === 'fault' || flow === 'switch') busy.add('table');
    if (flow === 'access' || flow === 'switch' || flow === 'kernel') busy.add('ram');
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    mFrom = Math.hypot(marker.position.x, marker.position.y) || rMid(props.current);
    mTo = rMid(props.current);
    let path: THREE.Vector3[] | null = null;
    if (flow === 'access' || flow === 'kernel') path = [cpuTop, ramTop];
    else if (flow === 'switch') path = [ramTop, cpuTop];
    else if (flow === 'trap' || flow === 'return') path = [cpuTop, ringTop(props.current)];
    else if (flow === 'fault') path = [cpuTop, onPanel(TABLE, -P_W / 2, tableP.h * 0.5)];
    stage.setFocus(stage.wholeView, 1);
    stage.travel(props.layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as RingsPartId) {
      case 'cpu':
        return CPU.clone().setY(0.5).setZ(CPU.z + 1.5);
      case 'ram':
        return DIMM.clone().setY(1.0).setX(DIMM.x + 1.0).setZ(DIMM.z + 2.2);
      case 'regs':
        return onPanel(REGS, -P_W / 2 - 0.15, regsP.h * 0.8);
      case 'rings':
        return onPanel(RING, 0, 2 * R_OUT);
      case 'table':
        return onPanel(TABLE, P_W / 2 + 0.15, tableP.h * 0.8);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(MB.x - MB.w / 2, 0, MB.z + MB.d / 2),
    new THREE.Vector3(MB.x + MB.w / 2, 0, MB.z + MB.d / 2),
    onPanel(REGS, -P_W / 2 - 0.15, regsP.h),
    onPanel(TABLE, P_W / 2 + 0.15, tableP.h),
    onPanel(REGS, -P_W / 2 - 0.15, 0),
    onPanel(RING, 0, 2 * R_OUT),
  ];
  stage.finalize([], [ringsG, scene.children.find((c) => c.userData.part === 'regs')!, scene.children.find((c) => c.userData.part === 'table')!, cpuG, ramG]);

  return {
    update,
    dispose: () => {
      stage.onFrame = null;
      for (const o of owned) o.dispose();
      for (const c of cells) {
        const m = c.face.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
        c.mat.dispose();
      }
      for (const L of ringLabels) {
        const m = L.mesh.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
      }
    },
  };
}
