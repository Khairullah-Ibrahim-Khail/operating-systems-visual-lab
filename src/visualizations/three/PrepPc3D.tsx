import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { chipMarkTexture, contactShadow, cyl, ihsTexture, many, realBoard, realDimm, solid, std } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * Preparing a disk: a 3.5-inch hard disk with its cover off, next to the PC. The top platter shows every one of
 * its 6 × 12 sectors as an arc, coloured by what is stored there (blank, formatted, partition table, file system
 * structures, files, swap, bad, spare). The platter turns, always in the same direction, until the sector in use
 * is under the head, and the arm swings to its track. The drive's own board (its controller runs the firmware
 * that numbers the sectors and remaps bad ones) lies beside it. Behind it all, a standing panel lists the same
 * sectors track by track, with their LBA and contents, so they can be read.
 */
export type PrepPartId = 'cpu' | 'ram' | 'pages' | 'ahci' | 'sata' | 'platter' | 'arm' | 'head' | 'pcb';
/** cmd: the OS sends a command; read/write: data through the head; copy: the drive moves a sector itself;
 * low: the factory writes a whole track; irq: the drive reports back (an error, or done). */
export type PrepFlow = 'cmd' | 'read' | 'write' | 'copy' | 'low' | 'irq' | null;
export interface PrepTile {
  top: string;
  sub: string;
  color: string;
  state: 'ok' | 'faded' | 'empty' | 'bad';
  hot: boolean;
}
export interface PrepMachineProps {
  stepKey: string;
  flow: PrepFlow;
  color: string;
  tracks: number;
  spt: number;
  /** One tile per physical sector, track by track (drawn as arcs on the platter). */
  sectors: PrepTile[];
  /** The sector under the head at the end of this step. */
  head: { track: number; sector: number };
  /** Process pages in RAM (swap story), or none. */
  pages: PrepTile[];
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: PrepPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<PrepPartId, string>>; about: Partial<Record<PrepPartId, string>>; busy: string; idle: string };
}

// ---- The drive (1 unit ≈ 10 mm: a 3.5-inch drive is 102 × 147 mm) -----------------------------------------
const DW = 10.2;
const DD = 14.7;
const DC = new THREE.Vector3(1.2, 0, -0.6);
const WALL = 1.5;
const S = new THREE.Vector3(DC.x, 0, DC.z - 2.3);
const PLATTER_R = 4.75;
const R_OUT = 4.45;
const R_IN = 1.75;
const PV = new THREE.Vector3(DC.x + 3.25, 0, DC.z + 3.45);
const ARM_L = 5.15;
const TOP_Y = 1.0;
const LOW_Y = 0.62;
const CONN_Z = DC.z + DD / 2;
const PCB = new THREE.Vector3(DC.x + DW / 2 + 3.3, 0, DC.z + 1.6);
const PCB_W = 5.2;
const PCB_D = 7.6;
// ---- The PC on the left.
const MB = new THREE.Vector3(-8.2, 0, -0.6);
const MB_W = 6.4;
const MB_D = 6.6;
const CPU = new THREE.Vector3(MB.x - 1.2, 0, MB.z - 1.4);
const DIMM = new THREE.Vector3(MB.x + 1.6, 0, MB.z - 0.6);
const AHCI = new THREE.Vector3(MB.x - 0.9, 0, MB.z + 2.1);
const PORT = new THREE.Vector3(MB.x + 2.2, 0, MB.z + 2.6);
// ---- Process pages in RAM, in front of the PC (swap story).
const PG = { x: -8.2, z: 5.0, w: 2.6, d: 1.3 };
const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0.5, 0.8, 0.4), home: new THREE.Vector3(0.5, 23, 22) };
const PLAN_TARGET = new THREE.Vector3(0.5, 0, 0.4);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

/** Radius of the middle of track t (track 0 is the outermost). */
const trackR = (t: number, tracks: number) => R_OUT - ((t + 0.5) / tracks) * (R_OUT - R_IN);
function headAt(r: number) {
  const dx = S.x - PV.x;
  const dz = S.z - PV.z;
  const D = Math.hypot(dx, dz);
  const base = Math.atan2(dz, dx);
  const g = Math.acos(Math.min(1, Math.max(-1, (ARM_L * ARM_L + D * D - r * r) / (2 * ARM_L * D))));
  const a = base - g;
  return { angle: a, x: PV.x + ARM_L * Math.cos(a), z: PV.z + ARM_L * Math.sin(a) };
}
/** The head's angle round the spindle, in the platter's convention (x = r cos θ, z = −r sin θ). */
const headPolar = (r: number) => {
  const h = headAt(r);
  return Math.atan2(-(h.z - S.z), h.x - S.x);
};

export function PrepPc3D(props: PrepMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildPrepScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`prep:${props.pages.length}`}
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

function buildPrepScene(stage: LabStage, get: () => PrepMachineProps): StageScene {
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
  const empty = stage.dark ? '#26324d' : '#f1f5f9';
  const part = (id: PrepPartId) => {
    const g = new THREE.Group();
    g.userData.part = id;
    scene.add(g);
    return g;
  };
  const makeTile = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3, standing: boolean): Cell => {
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
  const tileColor = (t: PrepTile) => {
    const c = new THREE.Color(t.color);
    if (t.state === 'faded') c.lerp(new THREE.Color(empty), 0.55);
    if (t.state === 'empty') c.set(empty);
    if (t.state === 'bad') c.set('#991b1b');
    return c;
  };
  const paint = (c: Cell, t: PrepTile) => {
    c.mat.color.copy(tileColor(t));
    setGlow(c.mat, t.hot, t.color);
    c.edge.material = t.hot ? litLine : kit.line;
    const ink = t.state === 'ok' || t.state === 'bad' ? '#ffffff' : stage.dark ? '#cbd5e1' : '#334155';
    const key = `${t.top}|${t.sub}|${ink}`;
    if (key === c.key) return;
    c.key = key;
    const m = c.face.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.map = c.aspect > 3 ? rowLabelTexture(t.top, t.sub, ink, c.aspect) : labelTexture(t.top, t.sub, ink, c.aspect > 1.4);
    m.needsUpdate = true;
  };

  // ---- The PC -------------------------------------------------------------------------------------------------
  const mb = part('cpu');
  const ramG = part('ram');
  const ahciG = part('ahci');
  {
    const board = realBoard(rk, MB_W, MB_D);
    board.position.copy(MB);
    mb.add(board);
    const sock = solid(rk, 2.3, 0.12, 2.3, rk.m.substrate);
    sock.position.copy(CPU).setY(0.18);
    mb.add(sock);
    const lidTex = own(ihsTexture(['CPU', 'kernel']));
    const lidMat = own(std('#ffffff', 0.35, 0.6, { map: lidTex }));
    const lid = solid(rk, 1.8, 0.22, 1.8, [rk.m.nickel, rk.m.nickel, lidMat, rk.m.nickel, rk.m.nickel, rk.m.nickel]);
    lid.position.copy(CPU).setY(0.3);
    mb.add(lid);
    const dimm = realDimm(rk, 5.2);
    dimm.position.copy(DIMM).setY(0.18);
    ramG.add(dimm);
    const face = own(chipMarkTexture(['CHIPSET', 'AHCI SATA'], 1.2, 1.1, '#1d2027'));
    const faceMat = own(new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }));
    const chip = solid(rk, 1.2, 0.14, 1.1, [rk.m.chip, rk.m.chip, faceMat, rk.m.chip, rk.m.chip, rk.m.chip]);
    chip.position.copy(AHCI).setY(0.18);
    ahciG.add(chip);
    const port = solid(rk, 0.9, 0.5, 0.45, rk.m.plastic);
    port.position.copy(PORT).setY(0.18);
    ahciG.add(port);
  }
  // Process pages in RAM (only in the swap story).
  const pagesG = part('pages');
  const pageCells: Cell[] = [];
  if (first.pages.length) {
    const n = first.pages.length;
    const plate = box(kit, n * (PG.w + 0.2) + 0.3, 0.05, PG.d + 0.4, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(PG.x, 0.3, PG.z);
    pagesG.add(plate);
    pagesG.add(polyline([new THREE.Vector3(PG.x, 0.35, PG.z - PG.d / 2 - 0.2), DIMM.clone().setY(1.3).setZ(DIMM.z + 2.6)], dashMat));
    first.pages.forEach((_, i) => pageCells.push(makeTile(pagesG, PG.w, PG.d, new THREE.Vector3(PG.x + (i - (n - 1) / 2) * (PG.w + 0.2), 0.35, PG.z), false)));
  }

  // ---- The drive ----------------------------------------------------------------------------------------------
  const alu = own(std('#a4abb5', 0.38, 0.85));
  const aluDark = own(std('#7d848e', 0.45, 0.8));
  const platterMat = own(std('#e4e8ee', 0.08, 1.0));
  const armMat = own(std('#5b6472', 0.4, 0.7));
  const driveG = part('platter');
  {
    const floor = solid(rk, DW, 0.3, DD, aluDark);
    floor.position.copy(DC);
    driveG.add(floor);
    const walls: Array<[number, number, number, number]> = [
      [DW, 0.35, 0, -DD / 2 + 0.175],
      [DW, 0.35, 0, DD / 2 - 0.175],
      [0.35, DD, -DW / 2 + 0.175, 0],
      [0.35, DD, DW / 2 - 0.175, 0],
    ];
    for (const [w, d, x, z] of walls) {
      const wall = solid(rk, w, WALL, d, alu);
      wall.position.set(DC.x + x, 0, DC.z + z);
      driveG.add(wall);
    }
    const sh = contactShadow(rk, DW + 0.8, DD + 0.8);
    sh.position.set(DC.x, 0.005, DC.z);
    driveG.add(sh);
  }
  // The platters; the top one carries one coloured arc per sector and turns.
  const spin = new THREE.Group();
  spin.position.copy(S);
  spin.userData.part = 'platter';
  scene.add(spin);
  for (const y of [LOW_Y, TOP_Y]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(PLATTER_R, PLATTER_R, 0.06, 96), platterMat);
    p.position.y = y;
    p.castShadow = true;
    p.receiveShadow = true;
    spin.add(p);
  }
  const { tracks, spt } = first;
  const SECT = (Math.PI * 2) / spt;
  const ringW = (R_OUT - R_IN) / tracks;
  const arcMats: THREE.MeshBasicMaterial[] = [];
  for (let t = 0; t < tracks; t++) {
    const r = trackR(t, tracks);
    for (let s = 0; s < spt; s++) {
      // A small gap between sectors (the real gaps hold the sector headers and servo marks).
      const geo = new THREE.RingGeometry(r - ringW * 0.42, r + ringW * 0.42, 6, 1, s * SECT + SECT * 0.05, SECT * 0.9);
      geo.rotateX(-Math.PI / 2);
      const mat = own(new THREE.MeshBasicMaterial({ color: '#cbd5e1', side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.92 }));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = TOP_Y + 0.035;
      spin.add(mesh);
      arcMats.push(mat);
    }
  }
  // The index mark at the start of sector 0.
  spin.add(polyline([new THREE.Vector3(R_IN - 0.1, TOP_Y + 0.045, 0), new THREE.Vector3(R_OUT + 0.15, TOP_Y + 0.045, 0)], own(new THREE.LineBasicMaterial({ color: '#0f172a' }))));
  {
    const hub = cyl(rk, 1.25, 0.18, alu, 40);
    hub.position.set(S.x, TOP_Y + 0.03, S.z);
    driveG.add(hub);
    const screws: Array<[number, number, number]> = [];
    for (let i = 0; i < 6; i++) screws.push([S.x + 0.8 * Math.cos((i * Math.PI) / 3), TOP_Y + 0.21, S.z + 0.8 * Math.sin((i * Math.PI) / 3)]);
    driveG.add(many(0.16, 0.04, 0.16, rk.m.chip, screws));
  }
  // The actuator arm with the head at its tip, the coil and the magnet.
  const armG = new THREE.Group();
  armG.position.set(PV.x, 0, PV.z);
  armG.userData.part = 'arm';
  scene.add(armG);
  const headG = new THREE.Group();
  headG.userData.part = 'head';
  armG.add(headG);
  {
    armG.add(cyl(rk, 0.6, TOP_Y + 0.5, alu, 32));
    const arm1 = solid(rk, ARM_L * 0.55, 0.08, 0.9, armMat);
    arm1.position.set(ARM_L * 0.3, TOP_Y + 0.12, 0);
    armG.add(arm1);
    const arm2 = solid(rk, ARM_L * 0.45, 0.05, 0.42, armMat);
    arm2.position.set(ARM_L * 0.76, TOP_Y + 0.1, 0);
    armG.add(arm2);
    for (const y of [(LOW_Y + TOP_Y) / 2 - 0.03, LOW_Y - 0.2]) {
      const a = solid(rk, ARM_L * 0.85, 0.05, 0.6, armMat);
      a.position.set(ARM_L * 0.45, y, 0);
      armG.add(a);
    }
    const slider = solid(rk, 0.22, 0.08, 0.18, rk.m.chip);
    slider.position.set(ARM_L, TOP_Y + 0.04, 0);
    headG.add(slider);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.16, 10, 28), own(std('#b9773d', 0.5, 0.6)));
    coil.rotation.x = Math.PI / 2;
    coil.scale.set(1.25, 1, 1);
    coil.position.set(-1.35, TOP_Y + 0.12, 0);
    armG.add(coil);
    const mag = solid(rk, 3.0, 0.4, 2.4, own(std('#3b4049', 0.5, 0.5)));
    mag.position.set(PV.x + 1.0, 0.3, PV.z + 1.75);
    driveG.add(mag);
  }
  // SATA connectors, the drive's board, and the cable.
  const sataG = part('sata');
  {
    const data = solid(rk, 1.25, 0.45, 0.5, rk.m.plastic);
    data.position.set(DC.x - 2.6, 0.5, CONN_Z + 0.25);
    const power = solid(rk, 2.3, 0.45, 0.5, rk.m.plastic);
    power.position.set(DC.x - 0.6, 0.5, CONN_Z + 0.25);
    sataG.add(data, power);
  }
  const pcbG = part('pcb');
  const ctrlChipMat = own(std('#1d2027', 0.55));
  const CTRL = new THREE.Vector3(PCB.x, 0, PCB.z - 1.6);
  {
    const board = solid(rk, PCB_W, 0.12, PCB_D, own(new THREE.MeshPhysicalMaterial({ color: '#1f5c3f', roughness: 0.7, clearcoat: 0.5 })));
    board.position.copy(PCB);
    pcbG.add(board);
    const mk = (lines: string[], w: number, d: number) => own(new THREE.MeshStandardMaterial({ map: own(chipMarkTexture(lines, w, d, '#1d2027')), roughness: 0.6 }));
    const chips: Array<[THREE.Material, number, number, number, number]> = [
      [mk(['HDD SoC', 'firmware'], 1.6, 1.6), 1.6, 1.6, CTRL.x, CTRL.z],
      [mk(['DRAM', 'cache'], 1.4, 0.9), 1.4, 0.9, PCB.x - 1.2, PCB.z + 0.6],
      [mk(['MOTOR', 'DRIVER'], 1.3, 1.3), 1.3, 1.3, PCB.x + 1.2, PCB.z + 1.6],
      [mk(['SPI', 'FLASH'], 0.9, 0.6), 0.9, 0.6, PCB.x + 1.4, PCB.z - 0.2],
    ];
    for (const [mat, w, d, x, z] of chips) {
      const c = solid(rk, w, 0.12, d, [ctrlChipMat, ctrlChipMat, mat, ctrlChipMat, ctrlChipMat, ctrlChipMat]);
      c.position.set(x, 0.12, z);
      pcbG.add(c);
    }
    const sh = contactShadow(rk, PCB_W + 0.4, PCB_D + 0.4);
    sh.position.set(PCB.x, 0.005, PCB.z);
    pcbG.add(sh);
    pcbG.add(polyline([new THREE.Vector3(PCB.x - PCB_W / 2, 0.15, PCB.z), new THREE.Vector3(DC.x + DW / 2, 0.15, PCB.z)], dashMat));
  }
  const cableMat = own(new THREE.MeshStandardMaterial({ color: '#c0262d', roughness: 0.6, emissive: '#000000' }));
  const cablePts = [
    new THREE.Vector3(PORT.x + 0.5, 0.5, PORT.z),
    new THREE.Vector3(PORT.x + 1.5, 0.25, PORT.z + 0.6),
    new THREE.Vector3(DC.x - 4.2, 0.25, CONN_Z + 1.4),
    new THREE.Vector3(DC.x - 2.6, 0.5, CONN_Z + 0.9),
  ];
  {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 48, 0.11, 8, false), cableMat);
    tube.castShadow = true;
    sataG.add(tube);
  }

  // ---- Motion -------------------------------------------------------------------------------------------------
  const cpuTop = CPU.clone().setY(0.7);
  const ramTop = DIMM.clone().setY(1.8);
  const ahciTop = AHCI.clone().setY(0.45);
  const portTop = PORT.clone().setY(0.8);
  const connTop = new THREE.Vector3(DC.x - 2.6, 1.1, CONN_Z + 0.3);
  const ctrlTop = CTRL.clone().setY(0.5);
  const pivTop = PV.clone().setY(TOP_Y + 0.8);
  const cableOut = cablePts.slice(1, -1).map((p) => p.clone().setY(0.6));
  const toDrive = [ahciTop, portTop, ...cableOut, connTop, ctrlTop];
  const cpuGlow = stage.partGlow(CPU.clone().setY(0.9), 2.6);
  const ctrlGlow = stage.partGlow(CTRL.clone().setY(0.5), 2.2);
  const headGlow = stage.partGlow(new THREE.Vector3(0, TOP_Y + 0.3, 0), 1.2);

  const targetSpin = (track: number, sector: number) => headPolar(trackR(track, tracks)) - (sector + 0.5) * SECT;
  let arm = { from: trackR(first.head.track, tracks), to: trackR(first.head.track, tracks) };
  let spinA = { from: targetSpin(first.head.track, first.head.sector), to: targetSpin(first.head.track, first.head.sector) };
  const placeArm = (r: number) => {
    const h = headAt(r);
    armG.rotation.y = -h.angle;
    headGlow.sp.position.set(h.x, TOP_Y + 0.25, h.z);
  };
  stage.onFrame = (f) => {
    placeArm(arm.from + (arm.to - arm.from) * f.ease);
    spin.rotation.y = spinA.from + (spinA.to - spinA.from) * f.ease;
  };

  let lastKey = '';
  const update = () => {
    const props = get();
    const { flow, color } = props;
    litLine.color.set(color);
    props.sectors.forEach((t, p) => {
      const m = arcMats[p];
      if (m) {
        m.color.copy(t.state === 'empty' && t.top === '' ? new THREE.Color(stage.dark ? '#4b5563' : '#cbd5e1') : tileColor(t));
        if (t.hot) m.color.lerp(new THREE.Color('#ffffff'), 0.25);
      }
    });
    props.pages.forEach((t, i) => pageCells[i] && paint(pageCells[i], t));
    const cpuOn = flow === 'cmd' || flow === 'irq';
    const ctrlOn = flow !== null;
    const headOn = flow === 'read' || flow === 'write' || flow === 'copy' || flow === 'low';
    cpuGlow.target = cpuOn ? 0.4 : 0;
    ctrlGlow.target = ctrlOn ? 0.45 : 0;
    headGlow.target = headOn ? 0.7 : 0;
    for (const g of [cpuGlow, ctrlGlow, headGlow]) g.m.color.set(color);
    ctrlChipMat.color.set(ctrlOn ? color : '#1d2027');
    setGlow(ctrlChipMat, ctrlOn, color);
    const busOn = flow === 'cmd' || flow === 'read' || flow === 'write' || flow === 'irq';
    cableMat.emissive.set(busOn ? color : '#000000');
    cableMat.emissiveIntensity = busOn ? 0.45 : 0;
    const busy = stage.busy;
    busy.clear();
    if (cpuOn || busOn) busy.add('cpu');
    if (busOn) {
      busy.add('ram');
      busy.add('ahci');
      busy.add('sata');
    }
    if (ctrlOn) busy.add('pcb');
    if (headOn) {
      busy.add('head');
      busy.add('arm');
      busy.add('platter');
    }
    if (props.pages.some((x) => x.hot)) busy.add('pages');
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    // The arm swings to the track; the platter turns forward (never back) until the sector is under the head.
    const cur = spin.rotation.y;
    const want = targetSpin(props.head.track, props.head.sector);
    const back = (((cur - want) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    arm = { from: arm.to, to: trackR(props.head.track, tracks) };
    spinA = { from: cur, to: cur - back };
    const h = headAt(arm.to);
    const headTop = new THREE.Vector3(h.x, TOP_Y + 0.4, h.z);
    let path: THREE.Vector3[] | null = null;
    if (flow === 'cmd') path = [ramTop, cpuTop, ...toDrive];
    else if (flow === 'write') path = [ramTop, cpuTop, ...toDrive, pivTop, headTop];
    else if (flow === 'read') path = [headTop, pivTop, ...toDrive.slice().reverse(), ramTop];
    else if (flow === 'copy' || flow === 'low') path = [ctrlTop, connTop, pivTop, headTop];
    else if (flow === 'irq') path = [ctrlTop, ...toDrive.slice().reverse().slice(1), cpuTop];
    stage.setFocus(stage.wholeView, 1);
    stage.travel(props.layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as PrepPartId) {
      case 'cpu':
        return CPU.clone().setY(0.5).setX(CPU.x - 0.9);
      case 'ram':
        return DIMM.clone().setY(1.5).setZ(DIMM.z - 2.6);
      case 'pages':
        return first.pages.length ? new THREE.Vector3(PG.x - (first.pages.length * (PG.w + 0.2)) / 2, 0.4, PG.z) : null;
      case 'ahci':
        return AHCI.clone().setY(0.3).setX(AHCI.x - 0.6);
      case 'sata':
        return cablePts[2].clone();
      case 'platter':
        return new THREE.Vector3(S.x - PLATTER_R * 0.75, TOP_Y, S.z - PLATTER_R * 0.6);
      case 'arm':
        return PV.clone().setY(TOP_Y + 0.5);
      case 'head':
        return headGlow.sp.position.clone();
      case 'pcb':
        return new THREE.Vector3(PCB.x + PCB_W / 2, 0.2, PCB.z + 2.6);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(MB.x - MB_W / 2, 0, MB.z - MB_D / 2),
    new THREE.Vector3(MB.x - MB_W / 2, 0, first.pages.length ? PG.z + PG.d : MB.z + MB_D / 2),
    new THREE.Vector3(DC.x, WALL, DC.z + DD / 2 + 1.5),
    new THREE.Vector3(PCB.x + PCB_W / 2, 0.3, PCB.z + PCB_D / 2),
    new THREE.Vector3(DC.x - DW / 2, WALL, DC.z - DD / 2),
    new THREE.Vector3(DC.x + DW / 2, WALL, DC.z - DD / 2),
  ];

  placeArm(arm.to);
  spin.rotation.y = spinA.to;
  stage.finalize([], [spin, armG, pcbG, sataG, ahciG, ramG, mb, driveG, pagesG]);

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
