import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { chipMarkTexture, contactShadow, ihsTexture, many, realBoard, realDimm, solid, std } from './realHardware';
import { rowLabelTexture } from './ProcMachine3D';

/**
 * An access check inside a PC. On the board: RAM (the process's credentials or access token, and its table of
 * open files), the CPU (the kernel runs the check here) and the SSD in its M.2 slot (the file's inode or
 * security descriptor is stored here). Above each part stands a panel that shows what it holds, so the three
 * things the check needs can be read side by side: WHO asks (left), the RULES the kernel walks (middle) and
 * WHAT the file allows (right).
 */
export type AccessPartId = 'ram' | 'cred' | 'cpu' | 'check' | 'ssd' | 'obj';
export type AccessFlow = 'request' | 'decide' | 'exec' | 'write' | null;
export interface AccessTile {
  top: string;
  sub: string;
  color: string;
  /** ok = filled with its colour; line = a light row of text; empty = not used. */
  state: 'ok' | 'line' | 'empty';
  hot: boolean;
}
export interface AccessMachineProps {
  stepKey: string;
  flow: AccessFlow;
  color: string;
  /** Each panel: a header tile and ROWS rows. */
  cred: AccessTile[];
  check: AccessTile[];
  obj: AccessTile[];
  flowTag?: { out: string; back?: string } | null;
  /** The part on the right of the board: an M.2 SSD (default) or a network card with its RJ45 jack and cable. */
  device?: 'ssd' | 'nic';
  callouts: Array<{ id: AccessPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<AccessPartId, string>>; about: Partial<Record<AccessPartId, string>>; busy: string; idle: string };
}
/** Rows under each panel's header. */
export const ACCESS_ROWS = 5;

// ---- Layout --------------------------------------------------------------------------------------------------
// The board runs left to right: RAM, CPU, then the M.2 slot with the SSD. Each panel stands behind its part.
const MB = { x: -4.2, z: 5.2, w: 15.4, d: 6.6 };
const DIMM = new THREE.Vector3(-9.0, 0, 4.6);
const CPU = new THREE.Vector3(-0.6, 0, 5.0);
const SSD = { x0: 3.6, len: 8.4, z: 5.4, w: 2.6 };
const SSD_C = new THREE.Vector3(SSD.x0 + SSD.len / 2, 0, SSD.z);
const P_W = 7.0;
const ROW_H = 1.1;
const HEAD_H = 1.35;
const GAP = 0.14;
const PANELS: Record<'cred' | 'check' | 'obj', { x: number; y: number; z: number }> = {
  cred: { x: -7.6, y: 0.9, z: 0.4 },
  check: { x: 0, y: 0.9, z: 0.4 },
  obj: { x: 7.6, y: 0.9, z: 0.4 },
};
const panelH = HEAD_H + ACCESS_ROWS * (ROW_H + GAP) + 0.5;
/** Centre height of row r (r = -1 is the header) on a panel. */
const rowY = (r: number) => (r < 0 ? panelH - 0.25 - HEAD_H / 2 : panelH - 0.25 - HEAD_H - GAP - r * (ROW_H + GAP) - ROW_H / 2);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0, 3.0, 3.0), home: new THREE.Vector3(0, 14, 35) };
const PLAN_TARGET = new THREE.Vector3(0, 0, 2.8);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

export function AccessPc3D(props: AccessMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildAccessScene}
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

function buildAccessScene(stage: LabStage, get: () => AccessMachineProps): StageScene {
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
  const part = (id: AccessPartId) => {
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

  // ---- The board: RAM, CPU, M.2 slot and SSD ----------------------------------------------------------------
  const ramG = part('ram');
  const cpuG = part('cpu');
  const ssdG = part('ssd');
  {
    const board = realBoard(rk, MB.w, MB.d);
    board.position.set(MB.x, 0, MB.z);
    cpuG.add(board);
    const sock = solid(rk, 2.8, 0.12, 2.8, rk.m.substrate);
    sock.position.copy(CPU).setY(0.18);
    cpuG.add(sock);
    const lidMat = own(std('#ffffff', 0.35, 0.6, { map: own(ihsTexture(['CPU', 'kernel'])) }));
    const lid = solid(rk, 2.2, 0.22, 2.2, [rk.m.nickel, rk.m.nickel, lidMat, rk.m.nickel, rk.m.nickel, rk.m.nickel]);
    lid.position.copy(CPU).setY(0.3);
    cpuG.add(lid);
    for (let i = 0; i < 2; i++) {
      const dimm = realDimm(rk, 5.4);
      dimm.position.copy(DIMM).setY(0.18).setX(DIMM.x + (i - 0.5) * 1.1);
      ramG.add(dimm);
    }
    const slot = solid(rk, 0.6, 0.45, SSD.w * 0.6, rk.m.plastic);
    slot.position.set(SSD.x0 - 0.3, 0.18, SSD.z);
    ssdG.add(slot);
    const pcbMat = own(new THREE.MeshPhysicalMaterial({ color: '#16241c', roughness: 0.6, clearcoat: 0.6 }));
    const pcb = solid(rk, SSD.len, 0.12, SSD.w, pcbMat);
    pcb.position.set(SSD_C.x, 0.35, SSD.z);
    ssdG.add(pcb);
    const sh = contactShadow(rk, SSD.len + 0.5, SSD.w + 0.5);
    sh.position.set(SSD_C.x, 0.005, SSD.z);
    ssdG.add(sh);
    const fingers: Array<[number, number, number]> = [];
    for (let i = 0; i < 18; i++) {
      const z = SSD.z - SSD.w / 2 + 0.2 + i * ((SSD.w - 0.4) / 17);
      if (Math.abs(z - (SSD.z + 0.55)) < 0.1) continue;
      fingers.push([SSD.x0 + 0.25, 0.47, z]);
    }
    ssdG.add(many(0.36, 0.012, 0.07, rk.m.gold, fingers));
    const side = own(std('#1d2027', 0.55));
    const chip = (w: number, d: number, x: number, lines: string[]) => {
      const face = own(new THREE.MeshStandardMaterial({ map: own(chipMarkTexture(lines, w, d, '#1d2027')), roughness: 0.55 }));
      const c = solid(rk, w, 0.18, d, [side, side, face, side, side, side]);
      c.position.set(x, 0.47, SSD.z);
      ssdG.add(c);
    };
    if (first.device === 'nic') {
      // A PCIe network card: the Ethernet controller, the magnetics (LAN transformer), and the RJ45 jack at
      // the card's bracket end, with the cable that leads out to the network.
      chip(1.9, 1.9, SSD.x0 + 2.0, ['ETHERNET', 'CTRL']);
      chip(1.3, 1.1, SSD.x0 + 4.3, ['LAN', 'XFMR']);
      const jackX = SSD.x0 + SSD.len - 1.3;
      const jack = solid(rk, 2.0, 1.4, 1.7, rk.m.nickel);
      jack.position.set(jackX, 0.41, SSD.z);
      ssdG.add(jack);
      const holeMat = own(std('#0b0f17', 0.8));
      const hole = solid(rk, 0.06, 0.8, 1.1, holeMat, null);
      hole.position.set(jackX + 1.01, 0.62, SSD.z);
      ssdG.add(hole);
      for (const [dz, c] of [[-0.6, '#22c55e'], [0.6, '#f59e0b']] as const) {
        const led = solid(rk, 0.05, 0.18, 0.22, own(new THREE.MeshBasicMaterial({ color: c })), null);
        led.position.set(jackX + 1.02, 1.55, SSD.z + dz);
        ssdG.add(led);
      }
      const plug = solid(rk, 0.9, 0.7, 0.95, own(std('#2563eb', 0.4)));
      plug.position.set(jackX + 1.4, 0.66, SSD.z);
      ssdG.add(plug);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(jackX + 1.85, 1.0, SSD.z),
        new THREE.Vector3(jackX + 3.0, 1.0, SSD.z - 0.4),
        new THREE.Vector3(jackX + 3.6, 0.6, SSD.z - 2.4),
        new THREE.Vector3(jackX + 3.8, 0.4, SSD.z - 5.5),
      ]);
      const cable = new THREE.Mesh(own(new THREE.TubeGeometry(curve, 40, 0.16, 10, false)), own(std('#2563eb', 0.5)));
      ssdG.add(cable);
    } else {
      chip(1.7, 1.7, SSD.x0 + 1.6, ['CTRL']);
      chip(2.2, 1.9, SSD.x0 + 4.0, ['NAND']);
      chip(2.2, 1.9, SSD.x0 + 6.5, ['NAND']);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 20), rk.m.nickel);
      screw.position.set(SSD.x0 + SSD.len - 0.25, 0.52, SSD.z);
      ssdG.add(screw);
    }
  }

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
  const makePanel = (id: 'cred' | 'check' | 'obj', from: THREE.Vector3) => {
    const g = part(id);
    const at = PANELS[id];
    const p = panel(g, at);
    const plate = box(kit, P_W + 0.3, panelH, 0.06, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(0, 0, -0.1);
    p.add(plate);
    if (!stage.flat) g.add(polyline([from, new THREE.Vector3(from.x, from.y, at.z + 1.2), new THREE.Vector3(at.x, at.y + 0.05, at.z)], dashMat));
    const head = makeTile(p, P_W, HEAD_H, new THREE.Vector3(0, rowY(-1) - HEAD_H / 2, 0));
    const rows = Array.from({ length: ACCESS_ROWS }, (_, r) => makeTile(p, P_W, ROW_H, new THREE.Vector3(0, rowY(r) - ROW_H / 2, 0)));
    return [head, ...rows];
  };
  const credCells = makePanel('cred', DIMM.clone().setY(1.6).setZ(DIMM.z - 2.6));
  const checkCells = makePanel('check', CPU.clone().setY(0.6).setZ(CPU.z - 1.2));
  const objCells = makePanel('obj', new THREE.Vector3(SSD_C.x, 0.6, SSD.z - SSD.w / 2));

  // ---- Glows and points ---------------------------------------------------------------------------------------
  const cpuGlow = stage.partGlow(CPU.clone().setY(0.9), 3.2);
  const ssdGlow = stage.partGlow(SSD_C.clone().setY(0.8), 3.4);
  const ramGlow = stage.partGlow(DIMM.clone().setY(1.2), 3.4);
  const ramTop = DIMM.clone().setY(1.7);
  const cpuTop = CPU.clone().setY(0.8);
  const slotTop = new THREE.Vector3(SSD.x0 - 0.2, 0.8, SSD.z);
  const ssdTop = new THREE.Vector3(SSD.x0 + 4.0, 0.8, SSD.z);

  let lastKey = '';
  const update = () => {
    const props = get();
    const { flow, color } = props;
    litLine.color.set(color);
    cpuGlow.target = flow ? 0.45 : 0;
    ramGlow.target = flow ? 0.35 : 0;
    ssdGlow.target = flow === 'decide' || flow === 'exec' || flow === 'write' ? 0.4 : 0;
    for (const g of [cpuGlow, ssdGlow, ramGlow]) g.m.color.set(color);
    props.cred.forEach((t, i) => credCells[i] && paint(credCells[i], t));
    props.check.forEach((t, i) => checkCells[i] && paint(checkCells[i], t));
    props.obj.forEach((t, i) => objCells[i] && paint(objCells[i], t));
    const busy = stage.busy;
    busy.clear();
    if (flow) ['cpu', 'check', 'ram', 'cred'].forEach((x) => busy.add(x));
    if (flow === 'decide' || flow === 'exec' || flow === 'write') ['ssd', 'obj'].forEach((x) => busy.add(x));
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    let path: THREE.Vector3[] | null = null;
    if (flow === 'request') path = [ramTop, cpuTop];
    else if (flow === 'decide' || flow === 'exec') path = [ssdTop, slotTop, cpuTop, ramTop];
    else if (flow === 'write') path = [ramTop, cpuTop, slotTop, ssdTop];
    stage.setFocus(stage.wholeView, 1);
    stage.travel(props.layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as AccessPartId) {
      case 'ram':
        return DIMM.clone().setY(1.2).setX(DIMM.x - 1.0).setZ(DIMM.z + 2.0);
      case 'cpu':
        return CPU.clone().setY(0.5).setZ(CPU.z + 1.3);
      case 'ssd':
        return new THREE.Vector3(SSD.x0 + SSD.len, 0.5, SSD.z);
      case 'cred':
        return onPanel(PANELS.cred, -P_W / 2 - 0.15, panelH * 0.8);
      case 'check':
        return onPanel(PANELS.check, 0, panelH);
      case 'obj':
        return onPanel(PANELS.obj, P_W / 2 + 0.15, panelH * 0.8);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(MB.x - MB.w / 2, 0, MB.z + MB.d / 2),
    new THREE.Vector3(SSD.x0 + SSD.len, 0.5, SSD.z + SSD.w / 2),
    onPanel(PANELS.cred, -P_W / 2 - 0.15, panelH),
    onPanel(PANELS.obj, P_W / 2 + 0.15, panelH),
    onPanel(PANELS.cred, -P_W / 2 - 0.15, 0),
    onPanel(PANELS.obj, P_W / 2 + 0.15, 0),
  ];
  stage.finalize([], [scene.children.find((c) => c.userData.part === 'cred')!, scene.children.find((c) => c.userData.part === 'check')!, scene.children.find((c) => c.userData.part === 'obj')!, ramG, cpuG, ssdG]);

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
