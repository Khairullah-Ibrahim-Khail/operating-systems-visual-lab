import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { contactShadow, ihsTexture, realBoard, realDimm, solid, std } from './realHardware';
import { rowLabelTexture } from './ProcMachine3D';
import type { AccessTile } from './AccessPc3D';

/**
 * A stack buffer overflow inside a PC. On the board: the CPU (RIP, RSP, RBP) and RAM. Three panels stand
 * behind: the CPU's registers (left), greet()'s stack frame in RAM, highest address at the top (middle), and the
 * input string in RAM that strcpy copies from (right).
 */
export type OvPartId = 'cpu' | 'regs' | 'ram' | 'stack' | 'input';
export type OvFlow = 'call' | 'prologue' | 'copy' | 'check' | 'ret' | 'jump' | null;
export interface OvMachineProps {
  stepKey: string;
  flow: OvFlow;
  color: string;
  regs: AccessTile[];
  /** Header and rows, top row = highest address. */
  stack: AccessTile[];
  input: AccessTile[];
  /** Row indexes (0 = first row under the header) the moving data starts and ends at. */
  from: number | null;
  to: number | null;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: OvPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<OvPartId, string>>; about: Partial<Record<OvPartId, string>>; busy: string; idle: string };
}
export const OV_REG_ROWS = 4;
export const OV_STACK_ROWS = 5;

// ---- Layout --------------------------------------------------------------------------------------------------
const MB = { x: 0, z: 5.4, w: 20, d: 6.4 };
const CPU = new THREE.Vector3(-6.0, 0, 5.4);
const DIMM = new THREE.Vector3(4.0, 0, 5.0);
const P_W = 6.8;
const ROW_H = 1.0;
const HEAD_H = 1.2;
const GAP = 0.14;
const REGS = { x: -8.0, y: 0.9, z: 0.4 };
const STACK = { x: 0, y: 0.9, z: 0.4 };
const INPUT = { x: 8.0, y: 0.9, z: 0.4 };
const heightOf = (rows: number) => HEAD_H + rows * (ROW_H + GAP) + 0.45;
const rowY = (h: number, r: number) => (r < 0 ? h - 0.22 - HEAD_H / 2 : h - 0.22 - HEAD_H - GAP - r * (ROW_H + GAP) - ROW_H / 2);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0, 3.0, 3.0), home: new THREE.Vector3(0, 8.5, 36) };
const PLAN_TARGET = new THREE.Vector3(0, 0, 2.6);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

export function OverflowPc3D(props: OvMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildOverflowScene}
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

function buildOverflowScene(stage: LabStage, get: () => OvMachineProps): StageScene {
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
  const part = (id: OvPartId) => {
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
    else if (t.state === 'line') c.mat.color.set(t.hot ? new THREE.Color(t.color).lerp(new THREE.Color(line), 0.72) : new THREE.Color(line));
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
    const lidMat = own(std('#ffffff', 0.35, 0.6, { map: own(ihsTexture(['CPU', 'RIP · RSP · RBP'])) }));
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

  const makePanel = (id: 'regs' | 'stack' | 'input', at: { x: number; y: number; z: number }, rows: number, from: THREE.Vector3) => {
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
  const regsP = makePanel('regs', REGS, OV_REG_ROWS, CPU.clone().setY(0.6).setX(CPU.x - 1.0).setZ(CPU.z - 1.3));
  const stackP = makePanel('stack', STACK, OV_STACK_ROWS, DIMM.clone().setY(1.6).setX(DIMM.x - 0.6).setZ(DIMM.z - 2.6));
  const inputP = makePanel('input', INPUT, OV_STACK_ROWS, DIMM.clone().setY(1.6).setX(DIMM.x + 0.6).setZ(DIMM.z - 2.6));

  const cpuGlow = stage.partGlow(CPU.clone().setY(0.9), 3.4);
  const ramGlow = stage.partGlow(DIMM.clone().setY(1.2), 3.4);
  const cpuTop = CPU.clone().setY(0.8);
  const stackRow = (r: number, side: 1 | -1) => onPanel(STACK, (side * P_W) / 2, rowY(stackP.h, r));
  const inputRow = (r: number) => onPanel(INPUT, -P_W / 2, rowY(inputP.h, r));

  let lastKey = '';
  const update = () => {
    const props = get();
    const { flow, color } = props;
    litLine.color.set(color);
    cpuGlow.target = flow && flow !== 'copy' ? 0.45 : 0.15;
    ramGlow.target = flow ? 0.35 : 0;
    for (const g of [cpuGlow, ramGlow]) g.m.color.set(color);
    props.regs.forEach((t, i) => regsP.cells[i] && paint(regsP.cells[i], t));
    props.stack.forEach((t, i) => stackP.cells[i] && paint(stackP.cells[i], t));
    props.input.forEach((t, i) => inputP.cells[i] && paint(inputP.cells[i], t));
    const busy = stage.busy;
    busy.clear();
    busy.add('cpu');
    busy.add('regs');
    if (flow) {
      busy.add('ram');
      busy.add('stack');
    }
    if (flow === 'copy') busy.add('input');
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    let path: THREE.Vector3[] | null = null;
    const { from, to } = props;
    if (flow === 'copy' && from !== null && to !== null) path = [inputRow(from), stackRow(to, 1)];
    else if ((flow === 'call' || flow === 'prologue') && to !== null) path = [cpuTop, stackRow(to, -1)];
    else if ((flow === 'check' || flow === 'ret') && from !== null) path = [stackRow(from, -1), cpuTop];
    else if (flow === 'jump' && to !== null) path = [cpuTop, stackRow(to, -1)];
    stage.setFocus(stage.wholeView, 1);
    stage.travel(props.layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as OvPartId) {
      case 'cpu':
        return CPU.clone().setY(0.5).setZ(CPU.z + 1.5);
      case 'ram':
        return DIMM.clone().setY(1.0).setX(DIMM.x + 1.0).setZ(DIMM.z + 2.2);
      case 'regs':
        return onPanel(REGS, -P_W / 2 - 0.15, regsP.h * 0.8);
      case 'stack':
        return onPanel(STACK, 0, stackP.h);
      case 'input':
        return onPanel(INPUT, P_W / 2 + 0.15, inputP.h * 0.8);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(MB.x - MB.w / 2, 0, MB.z + MB.d / 2),
    new THREE.Vector3(MB.x + MB.w / 2, 0, MB.z + MB.d / 2),
    onPanel(REGS, -P_W / 2 - 0.15, regsP.h),
    onPanel(INPUT, P_W / 2 + 0.15, inputP.h),
    onPanel(STACK, 0, stackP.h),
  ];
  stage.finalize([], [scene.children.find((c) => c.userData.part === 'regs')!, scene.children.find((c) => c.userData.part === 'stack')!, scene.children.find((c) => c.userData.part === 'input')!, cpuG, ramG]);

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
