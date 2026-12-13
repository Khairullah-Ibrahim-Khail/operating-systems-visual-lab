import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { chipMarkTexture, contactShadow, cyl, ihsTexture, many, realBoard, realDimm, solid, std } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * A 3.5-inch hard disk with its cover off, next to the PC that uses it. On the PC: the CPU (the kernel's I/O
 * scheduler runs here), a RAM stick (the request queue lives here), and the chipset's AHCI SATA controller,
 * whose SATA cable runs to the drive. In the drive: two platters on the spindle motor, the actuator arm on its
 * pivot with the read/write head at its tip, the voice-coil motor that swings it, the parking ramp, the flex
 * cable to the connector, and (turned over beside it) the drive's circuit board with its controller, DRAM cache,
 * motor driver and firmware flash. The arm and the platters move exactly as the engine's times say.
 */
export type HddPartId = 'cpu' | 'ram' | 'queue' | 'ahci' | 'sata' | 'platter' | 'spindle' | 'arm' | 'head' | 'vcm' | 'pcb' | 'cache';
/** pick: the scheduler reads the queue and sends a command to the drive; seek/move: the arm swings; rotate: wait
 * for the sector; transfer: data from the head to RAM by DMA; irq: the controller's interrupt to the CPU. */
export type HddFlow = 'pick' | 'seek' | 'move' | 'rotate' | 'transfer' | 'irq' | null;

export interface HddMachineProps {
  stepKey: string;
  flow: HddFlow;
  color: string;
  /** The request queue rows (in RAM). */
  rows: Array<{ id: string; top: string; sub: string; hot: boolean; color: string; done: boolean }>;
  /** One mark per request on the top platter: its cylinder and first sector. */
  marks: Array<{ id: string; c: number; s: number; h: number; color: string; done: boolean; hot: boolean }>;
  /** Arm position (cylinder) at the start and end of this step, and the platter angle (radians) likewise. */
  arm: { from: number; to: number };
  spin: { from: number; to: number };
  headLit: boolean;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: HddPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<HddPartId, string>>; about: Partial<Record<HddPartId, string>>; busy: string; idle: string };
}

// ---- The drive (1 unit ≈ 10 mm: a 3.5-inch drive is 102 × 147 mm) -----------------------------------------
const DW = 10.2;
const DD = 14.7;
const DC = new THREE.Vector3(1.2, 0, -0.6);
const WALL = 1.5;
const S = new THREE.Vector3(DC.x, 0, DC.z - 2.3); // spindle
const PLATTER_R = 4.75;
const R_OUT = 4.45;
const R_IN = 1.95;
const PV = new THREE.Vector3(DC.x + 3.25, 0, DC.z + 3.45); // actuator pivot
const ARM_L = 5.15;
const TOP_Y = 1.0;
const LOW_Y = 0.62;
const CONN_Z = DC.z + DD / 2;
/** Cylinder 0 is the outermost track. */
export const radiusOf = (c: number, cylinders = 200) => R_OUT - (c / (cylinders - 1)) * (R_OUT - R_IN);

// ---- The drive's circuit board, turned over beside it ------------------------------------------------------
const PCB = new THREE.Vector3(DC.x + DW / 2 + 3.3, 0, DC.z + 1.6);
const PCB_W = 5.2;
const PCB_D = 7.6;

// ---- The PC: a piece of its motherboard on the left ---------------------------------------------------------
const MB = new THREE.Vector3(-8.2, 0, -2.6);
const MB_W = 6.4;
const MB_D = 6.6;
const CPU = new THREE.Vector3(MB.x - 1.2, 0, MB.z - 1.4);
const DIMM = new THREE.Vector3(MB.x + 1.6, 0, MB.z - 0.6);
const AHCI = new THREE.Vector3(MB.x - 0.9, 0, MB.z + 2.1);
const PORT = new THREE.Vector3(MB.x + 2.2, 0, MB.z + 2.6);

// ---- The request queue (in RAM), enlarged in front of the PC -------------------------------------------------
const QW = 6.4;
const QX = -8.6;
const QZ0 = 2.4;
const RD = 0.64;
const RG = 0.08;
const rowZ = (i: number) => QZ0 + 0.15 + RD / 2 + i * (RD + RG);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0.4, 0.8, 1.2), home: new THREE.Vector3(0.2, 25, 25) };
const PLAN_TARGET = new THREE.Vector3(0.4, 0, 1.0);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 230, 0.08)) };

/** Where the head is for a track of radius r: the arm (length ARM_L, turning on PV) meets that circle round S. */
function headAt(r: number) {
  const dx = S.x - PV.x;
  const dz = S.z - PV.z;
  const D = Math.hypot(dx, dz);
  const base = Math.atan2(dz, dx);
  const g = Math.acos(Math.min(1, Math.max(-1, (ARM_L * ARM_L + D * D - r * r) / (2 * ARM_L * D))));
  const a = base - g;
  return { angle: a, x: PV.x + ARM_L * Math.cos(a), z: PV.z + ARM_L * Math.sin(a) };
}
/** The head's angle round the spindle (counter-clockwise seen from above, the platter's own convention). */
const headPolar = (c: number) => {
  const h = headAt(radiusOf(c));
  return Math.atan2(-(h.z - S.z), h.x - S.x);
};

export function HddPc3D(props: HddMachineProps) {
  return (
    <LabStageView
      scene={props}
      build={buildHddScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`hdd:${props.marks.map((m) => `${m.c}.${m.s}`).join(',')}`}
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

type Cell = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments; wide: number };

function buildHddScene(stage: LabStage, get: () => HddMachineProps): StageScene {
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
  const plateMat = own(new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 }));
  const dashMat = own(new THREE.LineDashedMaterial({ color: stage.dark ? '#8ea6d6' : '#64748b', dashSize: 0.25, gapSize: 0.18 }));
  const litLine = own(new THREE.LineBasicMaterial({ color: first.color }));

  const makeCell = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3, h = 0.12): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, h, d, { mat });
    b.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, d * 0.88), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, h + 0.012, 0);
    b.add(top);
    parent.add(b);
    const c = { mat, top, key: '', edge: b.userData.edges as THREE.LineSegments, wide: (w * 0.95) / (d * 0.88) };
    cells.push(c);
    return c;
  };
  const setText = (c: Cell, top: string, sub: string, light: boolean) => {
    const key = `${top}|${sub}|${light}|${stage.dark}`;
    if (key === c.key) return;
    c.key = key;
    const tm = c.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    const ink = light ? '#ffffff' : stage.dark ? '#dbe4f5' : '#1e2a4a';
    tm.map = c.wide > 3.2 ? rowLabelTexture(top, sub, ink, c.wide) : labelTexture(top, sub, ink, c.wide > 1.4);
    tm.needsUpdate = true;
  };
  const part = (id: HddPartId) => {
    const g = new THREE.Group();
    g.userData.part = id;
    scene.add(g);
    return g;
  };

  // ---- The PC -------------------------------------------------------------------------------------------------
  const mb = part('cpu');
  const ramG = part('ram');
  const ahciG = part('ahci');
  {
    const board = realBoard(rk, MB_W, MB_D);
    board.position.copy(MB);
    board.userData.part = 'cpu';
    mb.add(board);
    const sock = solid(rk, 2.3, 0.12, 2.3, rk.m.substrate);
    sock.position.copy(CPU).setY(0.18);
    mb.add(sock);
    const lidTex = own(ihsTexture(['CPU', 'I/O scheduler']));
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
    // The SATA port: an L-shaped black socket at the board's edge.
    const port = solid(rk, 0.9, 0.5, 0.45, rk.m.plastic);
    port.position.copy(PORT).setY(0.18);
    ahciG.add(port);
    ahciG.add(many(0.07, 0.012, 0.6, rk.m.copper, [-0.15, -0.05, 0.05, 0.15].map((dz) => [AHCI.x + 0.6 + 1.0, 0.185, AHCI.z + 0.5 + dz] as [number, number, number])));
  }

  // ---- The drive: base casting, platters, spindle, arm, voice-coil motor, ramp, flex, connector ------------
  const alu = own(std('#a4abb5', 0.38, 0.85));
  const aluDark = own(std('#7d848e', 0.45, 0.8));
  const platterMat = own(std('#e4e8ee', 0.08, 1.0));
  // The arms are dark anodised aluminium, so they stand out against the mirror platters.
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
    // Screw holes of the top cover along the walls.
    const holes: Array<[number, number, number]> = [];
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]]) holes.push([DC.x + x * (DW / 2 - 0.18), WALL, DC.z + z * (DD / 2 - 0.18)]);
    driveG.add(many(0.2, 0.02, 0.2, rk.m.plastic, holes));
  }
  // Platters: the top one carries the request marks and turns; the lower one shows at its edge.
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
  // Tracks: a faint ring every 20 cylinders, and the data zone's edges.
  const trackMat = own(new THREE.LineBasicMaterial({ color: '#8a94a3', transparent: true, opacity: 0.45 }));
  for (let c = 0; c <= 199; c += 20) {
    const r = radiusOf(c);
    const pts = Array.from({ length: 97 }, (_, i) => new THREE.Vector3(r * Math.cos((i / 96) * Math.PI * 2), TOP_Y + 0.035, -r * Math.sin((i / 96) * Math.PI * 2)));
    spin.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), trackMat));
  }
  // A thin line at sector 1 of every track (the index), so the turning is easy to see.
  const indexLine = polyline([new THREE.Vector3(R_IN, TOP_Y + 0.04, 0), new THREE.Vector3(R_OUT, TOP_Y + 0.04, 0)], own(new THREE.LineBasicMaterial({ color: '#475569' })));
  spin.add(indexLine);
  // Request marks: an arc of 8 sectors on the request's track, with its name beside it.
  const SECT = (Math.PI * 2) / 63;
  const markMats: THREE.MeshBasicMaterial[] = [];
  const markLabels: THREE.Mesh[] = [];
  first.marks.forEach((m) => {
    const r = radiusOf(m.c);
    const alpha = headPolar(m.c) - SECT * (m.s - 1);
    const geo = new THREE.RingGeometry(r - 0.07, r + 0.07, 16, 1, alpha - SECT * 8, SECT * 8);
    geo.rotateX(-Math.PI / 2);
    const mat = own(new THREE.MeshBasicMaterial({ color: m.color, side: THREE.DoubleSide, toneMapped: false }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = TOP_Y + 0.04;
    spin.add(mesh);
    markMats.push(mat);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.44), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    (lab.material as THREE.MeshBasicMaterial).map = labelTexture(m.id, `head ${m.h}`, m.color, false);
    lab.rotation.x = -Math.PI / 2;
    const la = alpha - SECT * 4;
    lab.position.set((r + 0.4) * Math.cos(la), TOP_Y + 0.05, -(r + 0.4) * Math.sin(la));
    lab.rotation.z = la - Math.PI / 2;
    spin.add(lab);
    markLabels.push(lab);
  });
  // Spindle hub and the clamp that holds the platters, with its six screws.
  const spindleG = part('spindle');
  {
    const hub = cyl(rk, 1.25, 0.18, alu, 40);
    hub.position.set(S.x, TOP_Y + 0.03, S.z);
    spindleG.add(hub);
    const screws: Array<[number, number, number]> = [];
    for (let i = 0; i < 6; i++) screws.push([S.x + 0.8 * Math.cos((i * Math.PI) / 3), TOP_Y + 0.21, S.z + 0.8 * Math.sin((i * Math.PI) / 3)]);
    spindleG.add(many(0.16, 0.04, 0.16, rk.m.chip, screws));
  }
  // The actuator: pivot bearing, arm, head slider at the tip, the coil at the back, the magnet under it.
  const armG = new THREE.Group();
  armG.position.set(PV.x, 0, PV.z);
  armG.userData.part = 'arm';
  scene.add(armG);
  const vcmG = part('vcm');
  const headG = new THREE.Group();
  headG.userData.part = 'head';
  armG.add(headG);
  {
    const piv = cyl(rk, 0.6, TOP_Y + 0.5, alu, 32);
    piv.userData.part = 'arm';
    armG.add(piv);
    // The arm: a tapered stainless beam, drawn as two boxes, lying along local +x.
    const arm1 = solid(rk, ARM_L * 0.55, 0.08, 0.9, armMat);
    arm1.position.set(ARM_L * 0.3, TOP_Y + 0.12, 0);
    armG.add(arm1);
    const arm2 = solid(rk, ARM_L * 0.45, 0.05, 0.42, armMat);
    arm2.position.set(ARM_L * 0.76, TOP_Y + 0.1, 0);
    armG.add(arm2);
    // The lower arms of the head stack (between and under the platters) move with it: all heads move together.
    for (const y of [(LOW_Y + TOP_Y) / 2 - 0.03, LOW_Y - 0.2]) {
      const a = solid(rk, ARM_L * 0.85, 0.05, 0.6, armMat);
      a.position.set(ARM_L * 0.45, y, 0);
      armG.add(a);
    }
    const slider = solid(rk, 0.22, 0.08, 0.18, rk.m.chip);
    slider.position.set(ARM_L, TOP_Y + 0.04, 0);
    headG.add(slider);
    // Coil behind the pivot.
    const coilMat = own(std('#b9773d', 0.5, 0.6));
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.16, 10, 28), coilMat);
    coil.rotation.x = Math.PI / 2;
    coil.scale.set(1.25, 1, 1);
    coil.position.set(-1.35, TOP_Y + 0.12, 0);
    coil.castShadow = true;
    armG.add(coil);
    // The magnet of the voice-coil motor, fixed in the base under the coil's swing.
    const mag = solid(rk, 3.0, 0.4, 2.4, own(std('#3b4049', 0.5, 0.5)));
    mag.position.set(PV.x + 1.0, 0.3, PV.z + 1.75);
    vcmG.add(mag);
    // Parking ramp at the platter's outer edge, and the flex cable to the connector.
    const ramp = solid(rk, 0.5, 0.5, 0.9, rk.m.plastic);
    const park = headAt(PLATTER_R + 0.2);
    ramp.position.set(park.x, 0.6, park.z);
    vcmG.add(ramp);
  }
  const flexMat = own(std('#d18b2c', 0.55, 0.2));
  {
    const flex = solid(rk, 0.5, 0.04, 2.2, flexMat);
    flex.position.set(PV.x - 1.1, 0.9, PV.z + 1.6);
    flex.rotation.y = 0.5;
    vcmG.add(flex);
  }
  // Connectors on the outside of the end wall: SATA data (7 pins) and power (15 pins).
  const sataG = part('sata');
  {
    const data = solid(rk, 1.25, 0.45, 0.5, rk.m.plastic);
    data.position.set(DC.x - 2.6, 0.5, CONN_Z + 0.25);
    const power = solid(rk, 2.3, 0.45, 0.5, rk.m.plastic);
    power.position.set(DC.x - 0.6, 0.5, CONN_Z + 0.25);
    sataG.add(data, power);
  }
  // The drive's board, turned over beside it, with its chips.
  const pcbG = part('pcb');
  const cacheG = part('cache');
  const ctrlFace = own(chipMarkTexture(['HDD SoC', 'CONTROLLER'], 1.6, 1.6, '#1d2027'));
  const ctrlMat = own(new THREE.MeshStandardMaterial({ map: ctrlFace, roughness: 0.6 }));
  const ramFace = own(chipMarkTexture(['DRAM', '256 MB cache'], 1.4, 0.9, '#1d2027'));
  const ramMat = own(new THREE.MeshStandardMaterial({ map: ramFace, roughness: 0.6 }));
  const motFace = own(chipMarkTexture(['MOTOR', '+ VCM DRIVER'], 1.3, 1.3, '#1d2027'));
  const motMat = own(new THREE.MeshStandardMaterial({ map: motFace, roughness: 0.6 }));
  const romFace = own(chipMarkTexture(['SPI FLASH', 'firmware'], 0.9, 0.6, '#1d2027'));
  const romMat = own(new THREE.MeshStandardMaterial({ map: romFace, roughness: 0.6 }));
  const ctrlChipMat = own(std('#1d2027', 0.55));
  const CTRL = new THREE.Vector3(PCB.x, 0, PCB.z - 1.6);
  {
    const board = solid(rk, PCB_W, 0.12, PCB_D, own(new THREE.MeshPhysicalMaterial({ color: '#1f5c3f', roughness: 0.7, clearcoat: 0.5 })));
    board.position.copy(PCB);
    pcbG.add(board);
    const chips: Array<[THREE.Material, number, number, number, number, THREE.Group]> = [
      [ctrlMat, 1.6, 1.6, CTRL.x, CTRL.z, pcbG],
      [ramMat, 1.4, 0.9, PCB.x - 1.2, PCB.z + 0.6, cacheG],
      [motMat, 1.3, 1.3, PCB.x + 1.2, PCB.z + 1.6, pcbG],
      [romMat, 0.9, 0.6, PCB.x + 1.4, PCB.z - 0.2, pcbG],
    ];
    for (const [mat, w, d, x, z, g] of chips) {
      const c = solid(rk, w, 0.12, d, [ctrlChipMat, ctrlChipMat, mat, ctrlChipMat, ctrlChipMat, ctrlChipMat]);
      c.position.set(x, 0.12, z);
      g.add(c);
    }
    const sh = contactShadow(rk, PCB_W + 0.4, PCB_D + 0.4);
    sh.position.set(PCB.x, 0.005, PCB.z);
    pcbG.add(sh);
    // This board is screwed under the drive: a dashed line shows where it belongs.
    const g = polyline([new THREE.Vector3(PCB.x - PCB_W / 2, 0.15, PCB.z), new THREE.Vector3(DC.x + DW / 2, 0.15, PCB.z)], dashMat);
    g.computeLineDistances();
    pcbG.add(g);
  }

  // ---- SATA cable from the PC's port to the drive -------------------------------------------------------------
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

  // ---- Request queue in RAM ---------------------------------------------------------------------------------
  const queueG = part('queue');
  const n = first.rows.length;
  const qD = n * RD + (n - 1) * RG + 0.3;
  {
    const plate = box(kit, QW + 0.4, 0.05, qD, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(QX, 0.42, QZ0 + qD / 2);
    queueG.add(plate);
    const g = polyline([new THREE.Vector3(QX + QW / 2, 0.45, QZ0), new THREE.Vector3(DIMM.x, 1.4, DIMM.z + 2.6)], dashMat);
    g.computeLineDistances();
    queueG.add(g);
  }
  const rowCells = first.rows.map((_, i) => makeCell(queueG, QW, RD, new THREE.Vector3(QX, 0.5, rowZ(i))));

  // ---- Points ------------------------------------------------------------------------------------------------
  const cpuTop = CPU.clone().setY(0.7);
  const ramTop = DIMM.clone().setY(1.8);
  const ahciTop = AHCI.clone().setY(0.45);
  const portTop = PORT.clone().setY(0.8);
  const connTop = new THREE.Vector3(DC.x - 2.6, 1.1, CONN_Z + 0.3);
  const ctrlTop = CTRL.clone().setY(0.5);
  const pivTop = PV.clone().setY(TOP_Y + 0.8);
  const rowTop = (id: string | null) => {
    const i = id ? get().rows.findIndex((r) => r.id === id) : -1;
    return new THREE.Vector3(QX + QW * 0.3, 0.75, rowZ(Math.max(0, i)));
  };
  const cableOut = cablePts.slice(1, -1).map((p) => p.clone().setY(0.6));
  const toDrive = [ahciTop, portTop, ...cableOut, connTop];
  const coreGlow = stage.partGlow(CPU.clone().setY(0.9), 2.6);
  const ctrlGlow = stage.partGlow(CTRL.clone().setY(0.5), 2.2);
  const headGlow = stage.partGlow(new THREE.Vector3(0, TOP_Y + 0.3, 0), 1.2);
  const coilGlow = stage.partGlow(PV.clone().setY(TOP_Y + 0.3), 2.4);

  let arm = { from: first.arm.from, to: first.arm.to };
  let spinA = { from: first.spin.from, to: first.spin.to };
  const placeArm = (c: number) => {
    const h = headAt(radiusOf(c));
    armG.rotation.y = -h.angle;
    headGlow.sp.position.set(h.x, TOP_Y + 0.25, h.z);
  };
  stage.onFrame = (f) => {
    const e = f.ease;
    placeArm(arm.from + (arm.to - arm.from) * e);
    spin.rotation.y = spinA.from + (spinA.to - spinA.from) * f.prog;
  };

  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, flow, color } = props;
    arm = props.arm;
    spinA = props.spin;
    litLine.color.set(color);
    const cpuOn = flow === 'pick' || flow === 'irq';
    const ctrlOn = flow !== null;
    coreGlow.target = cpuOn ? 0.4 : 0;
    coreGlow.m.color.set(color);
    ctrlGlow.target = ctrlOn ? 0.45 : 0;
    ctrlGlow.m.color.set(color);
    headGlow.target = props.headLit ? 0.7 : 0;
    headGlow.m.color.set(color);
    coilGlow.target = flow === 'seek' || flow === 'move' ? 0.45 : 0;
    coilGlow.m.color.set(color);
    ctrlChipMat.color.set(ctrlOn ? color : '#1d2027');
    setGlow(ctrlChipMat, ctrlOn, color);
    const busOn = flow === 'pick' || flow === 'transfer' || flow === 'irq';
    cableMat.emissive.set(busOn ? color : '#000000');
    cableMat.emissiveIntensity = busOn ? 0.45 : 0;

    const base = new THREE.Color(stage.dark ? '#3d4b6b' : '#6b7a94');
    props.rows.forEach((r, i) => {
      const c = rowCells[i];
      if (!c) return;
      const col = r.hot ? new THREE.Color(r.color) : r.done ? base.clone().lerp(new THREE.Color(stage.dark ? '#1c2742' : '#cbd5e1'), 0.55) : new THREE.Color(r.color).lerp(base, 0.4);
      c.mat.color.copy(col);
      setGlow(c.mat, r.hot, r.color);
      c.edge.material = r.hot ? litLine : kit.line;
      setText(c, r.top, r.sub, true);
    });
    props.marks.forEach((m, i) => {
      const mat = markMats[i];
      if (!mat) return;
      mat.color.set(m.done ? (stage.dark ? '#475569' : '#94a3b8') : m.color);
      mat.opacity = m.done ? 0.6 : 1;
      mat.transparent = m.done;
    });

    const busy = stage.busy;
    busy.clear();
    if (cpuOn) busy.add('cpu');
    if (flow === 'pick' || flow === 'transfer') {
      busy.add('ram');
      busy.add('queue');
    }
    if (busOn) {
      busy.add('ahci');
      busy.add('sata');
    }
    if (ctrlOn) busy.add('pcb');
    if (flow === 'transfer') busy.add('cache');
    if (flow === 'seek' || flow === 'move') {
      busy.add('arm');
      busy.add('vcm');
    }
    if (props.headLit) busy.add('head');
    busy.add('platter');
    busy.add('spindle');
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    const hEnd = headAt(radiusOf(arm.to));
    const headTop = new THREE.Vector3(hEnd.x, TOP_Y + 0.4, hEnd.z);
    let path: THREE.Vector3[] | null = null;
    switch (flow) {
      case 'pick':
        path = [rowTop(props.rows.find((r) => r.hot)?.id ?? null), ramTop, cpuTop, ...toDrive, ctrlTop];
        break;
      case 'seek':
      case 'move':
        path = [ctrlTop, connTop, pivTop];
        break;
      case 'transfer':
        path = [headTop, pivTop, connTop, ...toDrive.slice().reverse(), ramTop, rowTop(props.rows.find((r) => r.hot)?.id ?? null)];
        break;
      case 'irq':
        path = [ctrlTop, connTop, ...toDrive.slice().reverse().slice(1), cpuTop];
        break;
      default:
        path = null;
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as HddPartId) {
      case 'cpu':
        return CPU.clone().setY(0.5).setX(CPU.x - 0.9);
      case 'ram':
        return DIMM.clone().setY(1.5).setZ(DIMM.z - 2.6);
      case 'ahci':
        return AHCI.clone().setY(0.3).setX(AHCI.x - 0.6);
      case 'queue':
        return new THREE.Vector3(QX - QW / 2 - 0.2, 0.5, QZ0 + qD * 0.5);
      case 'sata':
        return cablePts[2].clone();
      case 'platter':
        return new THREE.Vector3(S.x - PLATTER_R * 0.75, TOP_Y, S.z - PLATTER_R * 0.6);
      case 'spindle':
        return new THREE.Vector3(S.x, TOP_Y + 0.2, S.z);
      case 'arm':
        return PV.clone().setY(TOP_Y + 0.5);
      case 'head':
        return headGlow.sp.position.clone();
      case 'vcm':
        return new THREE.Vector3(PV.x + 2.3, 0.6, PV.z + 1.8);
      case 'pcb':
        return new THREE.Vector3(PCB.x + PCB_W / 2, 0.2, PCB.z + 2.6);
      case 'cache':
        return new THREE.Vector3(PCB.x - 1.2, 0.3, PCB.z + 0.6);
      default:
        return null;
    }
  };
  stage.bounds = () => [
    new THREE.Vector3(MB.x - MB_W / 2, 0, MB.z - MB_D / 2),
    new THREE.Vector3(QX - QW / 2 - 0.3, 0.5, QZ0 + qD + 0.2),
    new THREE.Vector3(DC.x + DW / 2, WALL, DC.z - DD / 2),
    new THREE.Vector3(DC.x, WALL, DC.z + DD / 2 + 1.5),
    new THREE.Vector3(PCB.x + PCB_W / 2, 0.3, PCB.z + PCB_D / 2),
    new THREE.Vector3(PCB.x + PCB_W / 2, 0.3, PCB.z - PCB_D / 2),
  ];

  placeArm(first.arm.from);
  spin.rotation.y = first.spin.from;
  stage.finalize([], [queueG, spin, armG, pcbG, cacheG, sataG, ahciG, ramG, mb, vcmG, spindleG]);

  return {
    update,
    dispose: () => {
      for (const o of owned) o.dispose();
      for (const l of markLabels) {
        const m = l.material as THREE.MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
      }
      for (const c of cells) {
        const tm = c.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        c.mat.dispose();
      }
    },
  };
}
