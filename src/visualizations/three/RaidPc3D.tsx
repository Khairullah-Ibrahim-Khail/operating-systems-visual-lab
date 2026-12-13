import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { chipMarkTexture, contactShadow, many, realBoard, realDimm, solid, std, ihsTexture } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * A PC with several hard disks that work together as one RAID array (software RAID: the CPU computes the
 * parity, as Linux md and Windows Storage Spaces do). In front: the motherboard with the CPU, a RAM stick and
 * the chipset's SATA controller with one port per disk; a SATA cable runs to each disk. Behind each disk stands
 * a column with that disk's blocks, one row per stripe, so you can see where every block, copy and parity block
 * lives. A plate in front shows the file in RAM. Failed disks turn red; a new disk is empty until it is rebuilt.
 */
export type RaidPartId = 'cpu' | 'ram' | 'file' | 'sata' | 'cable' | 'disk' | 'column';
export type RaidFlow = 'write' | 'read' | null;

export interface RaidTile {
  top: string;
  sub: string;
  color: string;
  state: 'ok' | 'empty' | 'bad';
  hot: boolean;
}
export interface RaidDisk {
  label: string;
  sub: string;
  failed: boolean;
  fresh: boolean;
  /** This disk is read ('r') or written ('w') in this step. */
  busy: 'r' | 'w' | null;
  tiles: RaidTile[];
}
export interface RaidMachineProps {
  stepKey: string;
  flow: RaidFlow;
  color: string;
  cpuBusy: boolean;
  disks: RaidDisk[];
  file: Array<{ top: string; sub: string; color: string; hot: boolean; bad: boolean }>;
  fileTitle: string;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: RaidPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<RaidPartId, string>>; about: Partial<Record<RaidPartId, string>>; busy: string; idle: string };
}

// ---- Sizes (a 3.5-inch drive drawn at 45 %) ----------------------------------------------------------------
const DW = 4.6;
const DD = 6.6;
const DH = 1.1;
const PITCH = 5.5;
const COL_Z = -DD / 2 + 0.3;
/** The block columns float above the back of each disk, so the disks do not hide them. */
const COL_Y = DH + 0.7;
const TILE_W = 4.7;
const TILE_H = 1.0;
const TILE_G = 0.12;
const BOARD = { x: 0, z: 8.4, w: 15, d: 4.2 };
const CPU = new THREE.Vector3(-4.6, 0, BOARD.z - 0.2);
const DIMM = new THREE.Vector3(-1.4, 0, BOARD.z);
const CHIP = new THREE.Vector3(2.8, 0, BOARD.z + 0.6);
const FILE_Z = BOARD.z + BOARD.d / 2 + 1.6;
const FT_W = 1.7;

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0, 1.6, 2.6), home: new THREE.Vector3(0, 22, 30) };
const PLAN_TARGET = new THREE.Vector3(0, 0, 3.4);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

export const diskX = (d: number, n: number) => (d - (n - 1) / 2) * PITCH;

export function RaidPc3D(props: RaidMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildRaidScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`raid:${props.disks.length}:${props.disks[0]?.tiles.length ?? 0}:${props.file.length}`}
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

function buildRaidScene(stage: LabStage, get: () => RaidMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const first = get();
  const n = first.disks.length;
  const rows = first.disks[0]?.tiles.length ?? 0;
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
  const badLine = own(new THREE.LineBasicMaterial({ color: '#dc2626' }));
  const part = (id: RaidPartId) => {
    const g = new THREE.Group();
    g.userData.part = id;
    scene.add(g);
    return g;
  };
  /** A tile that faces the camera (+z): a thin box with a label on its front. */
  const makeTile = (parent: THREE.Object3D, w: number, h: number, at: THREE.Vector3, standing: boolean): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = standing ? box(kit, w, h, 0.12, { mat }) : box(kit, w, 0.12, h, { mat });
    b.position.copy(at);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, h * 0.86), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    if (standing) face.position.set(0, h / 2, 0.065);
    else {
      face.rotation.x = -Math.PI / 2;
      face.position.set(0, 0.13, 0);
    }
    b.add(face);
    parent.add(b);
    const c = { mat, face, key: '', edge: b.userData.edges as THREE.LineSegments, aspect: (w * 0.95) / (h * 0.86) };
    cells.push(c);
    return c;
  };
  const setText = (c: Cell, top: string, sub: string, ink: string) => {
    const key = `${top}|${sub}|${ink}`;
    if (key === c.key) return;
    c.key = key;
    const m = c.face.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = c.aspect > 3 ? rowLabelTexture(top, sub, ink, c.aspect) : labelTexture(top, sub, ink, c.aspect > 1.4);
    m.needsUpdate = true;
  };

  // ---- Motherboard: CPU, RAM, chipset with one SATA port per disk ---------------------------------------
  const cpuG = part('cpu');
  const ramG = part('ram');
  const sataG = part('sata');
  {
    const board = realBoard(rk, BOARD.w, BOARD.d);
    board.position.set(BOARD.x, 0, BOARD.z);
    cpuG.add(board);
    const sock = solid(rk, 2.4, 0.12, 2.4, rk.m.substrate);
    sock.position.copy(CPU).setY(0.18);
    cpuG.add(sock);
    const lidTex = own(ihsTexture(['CPU', 'parity math']));
    const lidMat = own(std('#ffffff', 0.35, 0.6, { map: lidTex }));
    const lid = solid(rk, 1.9, 0.22, 1.9, [rk.m.nickel, rk.m.nickel, lidMat, rk.m.nickel, rk.m.nickel, rk.m.nickel]);
    lid.position.copy(CPU).setY(0.3);
    cpuG.add(lid);
    const dimm = realDimm(rk, 3.4);
    dimm.position.copy(DIMM).setY(0.18);
    ramG.add(dimm);
    const face = own(chipMarkTexture(['CHIPSET', 'SATA (AHCI)'], 1.4, 1.3, '#1d2027'));
    const faceMat = own(new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }));
    const chip = solid(rk, 1.4, 0.14, 1.3, [rk.m.chip, rk.m.chip, faceMat, rk.m.chip, rk.m.chip, rk.m.chip]);
    chip.position.copy(CHIP).setY(0.18);
    sataG.add(chip);
  }
  const portX = (d: number) => CHIP.x + 0.9 + d * 0.75;
  const PORT_Z = BOARD.z - BOARD.d / 2 + 0.35;
  for (let d = 0; d < n; d++) {
    const port = solid(rk, 0.55, 0.45, 0.4, rk.m.plastic);
    port.position.set(portX(d), 0.18, PORT_Z);
    sataG.add(port);
  }

  // ---- The file in RAM, enlarged in front of the board ----------------------------------------------------
  const fileG = part('file');
  const nf = first.file.length;
  const fileX = (i: number) => (i - (nf - 1) / 2) * (FT_W + 0.15);
  {
    const plate = box(kit, nf * (FT_W + 0.15) + 0.3, 0.05, 1.6, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(0, 0.3, FILE_Z);
    fileG.add(plate);
    const g = polyline([new THREE.Vector3(fileX(0) - FT_W / 2, 0.35, FILE_Z - 0.8), DIMM.clone().setY(1.5).setX(DIMM.x - 0.2)], dashMat);
    fileG.add(g);
  }
  const fileCells = first.file.map((_, i) => makeTile(fileG, FT_W, 1.2, new THREE.Vector3(fileX(i), 0.36, FILE_Z), false));

  // ---- The disks, their cables and their block columns --------------------------------------------------------
  const diskG = part('disk');
  const cableG = part('cable');
  const colG = part('column');
  const alu = own(std('#a4abb5', 0.4, 0.8));
  const diskMats: THREE.MeshStandardMaterial[] = [];
  const labelMats: THREE.MeshBasicMaterial[] = [];
  const labelKeys: string[] = [];
  const cableMats: THREE.MeshStandardMaterial[] = [];
  const tileCells: Cell[][] = [];
  const glows: Array<ReturnType<LabStage['partGlow']>> = [];
  const colH = rows * (TILE_H + TILE_G) + 0.3;
  for (let d = 0; d < n; d++) {
    const x = diskX(d, n);
    const body = own(std('#8c939d', 0.45, 0.75));
    diskMats.push(body);
    const base = solid(rk, DW, DH * 0.7, DD, body);
    base.position.set(x, 0, 0);
    diskG.add(base);
    const cover = solid(rk, DW - 0.3, DH * 0.3, DD - 0.3, alu);
    cover.position.set(x, DH * 0.7, 0);
    diskG.add(cover);
    // Cover screws and the round bump over the spindle motor.
    const sc: Array<[number, number, number]> = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sc.push([x + sx * (DW / 2 - 0.35), DH, sz * (DD / 2 - 0.35)]);
    diskG.add(many(0.16, 0.03, 0.16, rk.m.chip, sc));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 32), alu);
    hub.position.set(x, DH + 0.02, -1.0);
    diskG.add(hub);
    // The label sticker: the disk's number and its state.
    const lm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    labelMats.push(lm);
    labelKeys.push('');
    const label = new THREE.Mesh(new THREE.PlaneGeometry(DW - 0.9, 2.2), lm);
    label.rotation.x = -Math.PI / 2;
    label.position.set(x, DH + 0.015, 1.3);
    diskG.add(label);
    // SATA data and power connectors at the front end.
    const data = solid(rk, 0.9, 0.35, 0.3, rk.m.plastic);
    data.position.set(x - 1.2, 0.3, DD / 2 + 0.15);
    const power = solid(rk, 1.6, 0.35, 0.3, rk.m.plastic);
    power.position.set(x + 0.4, 0.3, DD / 2 + 0.15);
    diskG.add(data, power);
    const sh = contactShadow(rk, DW + 0.6, DD + 0.6);
    sh.position.set(x, 0.005, 0);
    diskG.add(sh);
    // SATA cable from the chipset's port to the disk.
    const cm = own(new THREE.MeshStandardMaterial({ color: '#c0262d', roughness: 0.6, emissive: '#000000' }));
    cableMats.push(cm);
    const pts = [
      new THREE.Vector3(portX(d), 0.5, PORT_Z - 0.2),
      new THREE.Vector3(portX(d), 0.35, PORT_Z - 1.0),
      new THREE.Vector3(x - 1.2, 0.35, DD / 2 + 1.2),
      new THREE.Vector3(x - 1.2, 0.48, DD / 2 + 0.3),
    ];
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.09, 8, false), cm);
    tube.castShadow = true;
    cableG.add(tube);
    // The block column: one tile per stripe, row 0 at the bottom.
    const col = new THREE.Group();
    // In the 2D plan the columns lie flat behind the disks (seen from above, a standing column is only a line).
    if (stage.flat) {
      col.rotation.x = -Math.PI / 2;
      col.position.set(x, DH * 0.5, -DD / 2 - 0.25);
    } else col.position.set(x, COL_Y, COL_Z);
    colG.add(col);
    const plate = box(kit, TILE_W + 0.3, colH, 0.06, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(0, 0.2, -0.1);
    col.add(plate);
    if (!stage.flat) colG.add(polyline([new THREE.Vector3(x, COL_Y + 0.2, COL_Z - 0.1), new THREE.Vector3(x, DH, COL_Z - 0.1)], dashMat));
    tileCells.push(first.disks[d].tiles.map((_, r) => makeTile(col, TILE_W, TILE_H, new THREE.Vector3(0, 0.35 + r * (TILE_H + TILE_G), 0), true)));
    glows.push(stage.partGlow(new THREE.Vector3(x, DH + 0.4, 0), 4.2));
  }
  const cpuGlow = stage.partGlow(CPU.clone().setY(0.9), 2.8);

  // ---- Points for the moving data -----------------------------------------------------------------------------
  const fileTop = new THREE.Vector3(0, 0.8, FILE_Z - 0.4);
  const ramTop = DIMM.clone().setY(1.8);
  const cpuTop = CPU.clone().setY(0.8);
  const chipTop = CHIP.clone().setY(0.5);
  const toChip = [fileTop, ramTop, cpuTop, chipTop];

  let lastKey = '';
  const update = () => {
    const props = get();
    const { flow, color } = props;
    litLine.color.set(color);
    cpuGlow.target = props.cpuBusy ? 0.45 : 0;
    cpuGlow.m.color.set(color);
    const busy = stage.busy;
    busy.clear();
    if (props.cpuBusy) busy.add('cpu');
    if (flow) {
      busy.add('ram');
      busy.add('file');
      busy.add('sata');
    }
    props.disks.forEach((dk, d) => {
      const m = diskMats[d];
      m.color.set(dk.failed ? '#7f1d1d' : dk.fresh ? '#6b8f71' : '#8c939d');
      const on = !!dk.busy && !dk.failed;
      setGlow(m, on, color);
      glows[d].target = on ? 0.35 : dk.failed ? 0.25 : 0;
      glows[d].m.color.set(dk.failed ? '#dc2626' : color);
      cableMats[d].emissive.set(on ? color : '#000000');
      cableMats[d].emissiveIntensity = on ? 0.5 : 0;
      if (on) {
        busy.add('disk');
        busy.add('cable');
        busy.add('column');
      }
      // The sticker sits on a light metal cover in both themes, so its text stays dark.
      const ink = dk.failed ? '#dc2626' : '#1e2a4a';
      const key = `${dk.label}|${dk.sub}|${ink}|${stage.dark}`;
      if (labelKeys[d] !== key) {
        labelKeys[d] = key;
        labelMats[d].map?.dispose();
        labelMats[d].map = labelTexture(dk.label, dk.sub, ink, true);
        labelMats[d].needsUpdate = true;
      }
      dk.tiles.forEach((t, r) => {
        const c = tileCells[d][r];
        if (!c) return;
        const base = new THREE.Color(t.color);
        if (t.state === 'empty') c.mat.color.set(stage.dark ? '#26324d' : '#e2e8f0');
        else if (t.state === 'bad') c.mat.color.set(stage.dark ? '#4c1d1d' : '#fecaca');
        else c.mat.color.copy(base);
        setGlow(c.mat, t.hot, t.color);
        c.edge.material = t.hot ? litLine : t.state === 'bad' ? badLine : kit.line;
        const light = t.state === 'ok';
        setText(c, t.top, t.sub, light ? '#ffffff' : t.state === 'bad' ? '#b91c1c' : stage.dark ? '#94a3b8' : '#64748b');
      });
    });
    props.file.forEach((f, i) => {
      const c = fileCells[i];
      if (!c) return;
      c.mat.color.set(f.bad ? (stage.dark ? '#4c1d1d' : '#fecaca') : f.color);
      setGlow(c.mat, f.hot, f.color);
      c.edge.material = f.hot ? litLine : kit.line;
      setText(c, f.top, f.sub, f.bad ? '#b91c1c' : '#ffffff');
    });
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    // The moving data: from the file in RAM through the CPU to the SATA controller (a write), or back (a read).
    // The cables of all the disks used in this step light up together: they work in parallel.
    const target = props.disks.findIndex((dk) => !!dk.busy && !dk.failed);
    const end = target >= 0 ? [new THREE.Vector3(portX(target), 0.7, PORT_Z), new THREE.Vector3(diskX(target, n) - 1.2, 1.0, DD / 2 + 0.6)] : [];
    const path = flow === 'write' ? [...toChip, ...end] : flow === 'read' ? [...end.slice().reverse(), ...toChip.slice().reverse()] : null;
    stage.setFocus(stage.wholeView, 1);
    stage.travel(props.layers.flow && path && path.length > 1 ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as RaidPartId) {
      case 'cpu':
        return CPU.clone().setY(0.5).setX(CPU.x - 0.9);
      case 'ram':
        return DIMM.clone().setY(1.5).setZ(DIMM.z - 1.7);
      case 'sata':
        return CHIP.clone().setY(0.3).setX(CHIP.x + 0.7);
      case 'file':
        return new THREE.Vector3(fileX(0) - FT_W / 2, 0.4, FILE_Z);
      case 'cable':
        return new THREE.Vector3(diskX(n - 1, n) - 1.2, 0.4, DD / 2 + 1.2);
      case 'disk':
        return new THREE.Vector3(diskX(n - 1, n) + DW / 2, DH * 0.6, 0.5);
      case 'column':
        return stage.flat
          ? new THREE.Vector3(diskX(0, n) - TILE_W / 2 - 0.15, DH, -DD / 2 - 0.6 - colH / 2)
          : new THREE.Vector3(diskX(0, n) - TILE_W / 2 - 0.15, COL_Y + 0.35 + colH / 2, COL_Z);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(diskX(0, n) - DW / 2, 0, -DD / 2),
    new THREE.Vector3(diskX(n - 1, n) + DW / 2, 0, DD / 2),
    ...(stage.flat
      ? [new THREE.Vector3(diskX(0, n) - TILE_W / 2, DH, -DD / 2 - 0.6 - colH), new THREE.Vector3(diskX(n - 1, n) + TILE_W / 2, DH, -DD / 2 - 0.6 - colH)]
      : [new THREE.Vector3(diskX(0, n) - TILE_W / 2, COL_Y + 0.35 + colH, COL_Z), new THREE.Vector3(diskX(n - 1, n) + TILE_W / 2, COL_Y + 0.35 + colH, COL_Z)]),
    new THREE.Vector3(-BOARD.w / 2, 0, BOARD.z + BOARD.d / 2),
    new THREE.Vector3(BOARD.w / 2, 0, BOARD.z - BOARD.d / 2),
    new THREE.Vector3(fileX(0) - FT_W, 0.4, FILE_Z + 0.8),
    new THREE.Vector3(fileX(nf - 1) + FT_W, 0.4, FILE_Z + 0.8),
  ];

  stage.finalize([], [fileG, colG, diskG, cableG, cpuG, sataG, ramG]);

  return {
    update,
    dispose: () => {
      for (const o of owned) o.dispose();
      for (const m of labelMats) {
        m.map?.dispose();
        m.dispose();
      }
      for (const c of cells) {
        const m = c.face.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
        c.mat.dispose();
      }
    },
  };
}
