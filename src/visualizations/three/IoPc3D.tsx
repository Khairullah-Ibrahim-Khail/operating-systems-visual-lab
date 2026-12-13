import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, CPU_C, RAM_LEN, RAM_X, buildPcMachine, ringAt, unitOf, type PcPart } from './pcMachine';
import { canvasTex, chipMarkTexture, contactShadow, cyl, many, solid } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * Device I/O on one PC: an ATA (IDE) hard disk on the primary channel. The CPU talks to the chipset over
 * its DMI link; the chipset holds the IDE controller (with its bus-master DMA engine) and the I/O APIC;
 * a 40-wire ribbon cable runs from the board's IDE header to the drive, whose own circuit board holds the
 * drive controller (the task-file registers 0x1F0–0x1F7) and its buffer memory. The drive's cover is off,
 * so its platter and head arm show.
 * Enlarged, in front of the board: the registers, with the value each holds now. Enlarged, left of the
 * board: what RAM holds for this read (the two programs, the IDT, the PRD table and the buffer).
 * Everything comes from the engine step: which part works, which wire carries what, and which way.
 */
export type IoPartId = PcPart | 'dmi' | 'chipset' | 'cable' | 'drive' | 'dctrl' | 'dbuf' | 'regplate' | 'kmem';
/**
 * cmd: the core writes registers; spin: the core reads the status register again and again;
 * ready: one status read finds data; work: the drive reads a sector while the core runs another program;
 * irq: the drive interrupts the core; copy: the core reads the data register and stores into the buffer;
 * dma: the bus-master engine writes a sector into RAM; cpu: the core works in RAM only.
 */
export type IoFlow = 'cmd' | 'spin' | 'ready' | 'work' | 'irq' | 'copy' | 'dma' | 'cpu' | null;

export interface IoCell {
  top: string;
  sub: string;
  hot: boolean;
}

export interface IoMachineProps {
  stepKey: string;
  flow: IoFlow;
  /** Colour of what moves in this step. */
  color: string;
  /** What the core does now: its colour, or null when it has nothing to run. */
  cpuColor: string | null;
  /** 3 bus-master registers, then the 8 task-file registers, in a fixed order. */
  regs: IoCell[];
  /** RAM rows: the reading program, the other program, the IDT, the PRD table. */
  rows: Array<IoCell & { id: string }>;
  /** The buffer, one cell per sector. */
  buffer: Array<IoCell & { full: boolean }>;
  /** Is a sector waiting in the drive's own buffer? Is the interrupt line up? */
  driveBuf: boolean;
  irqLine: boolean;
  /** Which buffer cell this step fills (copy or DMA), and which RAM row the core uses. */
  sector: number | null;
  row: string | null;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: IoPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<IoPartId, string>>; about: Partial<Record<IoPartId, string>>; busy: string; idle: string };
}

// ---- Chipset, IDE header and the drive (front-right) ------------------------------------------------------
const CHIP = new THREE.Vector3(6.85, 0, 3.25);
const HDR = new THREE.Vector3(6.85, 0, 4.95);
const DRV = { x: 5.4, z0: 6.8, w: 4.4, d: 6.4 };
const STRIP_D = 1.1;
const HDA_Z0 = DRV.z0 + STRIP_D;
const HDA_D = DRV.d - STRIP_D;
const CTRL = new THREE.Vector3(4.15, 0, 7.45);
const DBUF = new THREE.Vector3(5.3, 0, 7.45);
const CONN = new THREE.Vector3(6.6, 0, 7.05);
const PLATTER = new THREE.Vector3(5.05, 0, 10.75);
const PLATTER_R = 1.95;
const PIVOT = new THREE.Vector3(6.95, 0, 8.55);
const HDA_Y = 0.55;

// ---- Registers plate (in front of the board, left of the drive) -------------------------------------------
const DY = 0.5;
const RW = 1.45;
const RG = 0.1;
const RD = 0.92;
const HEAD_D = 0.46;
const REG_COLS = 4;
const REG_W = REG_COLS * RW + (REG_COLS - 1) * RG;
const REG_X = -0.75;
const REG_Z0 = 6.55;
const regRowZ = [REG_Z0 + HEAD_D + RG, REG_Z0 + 2 * HEAD_D + RD + 3 * RG, REG_Z0 + 2 * HEAD_D + 2 * RD + 4 * RG];
const REG_D = 2 * HEAD_D + 3 * RD + 4 * RG;
/** Cell i: 0–2 bus master (row 0), 3–10 task file (rows 1–2). */
const regPos = (i: number) => {
  const row = i < 3 ? 0 : i < 7 ? 1 : 2;
  const col = i < 3 ? i : (i - 3) % 4;
  return new THREE.Vector3(REG_X - REG_W / 2 + RW / 2 + col * (RW + RG), DY, regRowZ[row] + RD / 2);
};

// ---- RAM contents (in front of the board, at the left) ------------------------------------------------------
const PLATE_Y = DY;
const MW = 5.4;
const MRD = 0.88;
const ROWG = 0.12;
const MROWS = 4;
const BUF_COLS = 4;
const BUF_ROWS = 2;
const BW = (MW - (BUF_COLS - 1) * 0.1) / BUF_COLS;
const BD = 0.82;
const BUF_HEAD = 0.5;
const memD = MROWS * MRD + (MROWS - 1) * ROWG + 0.3 + BUF_HEAD + BUF_ROWS * BD + 0.1 + 0.45;
const memC = () => new THREE.Vector3(REG_X - REG_W / 2 - 0.2 - 0.5 - (MW + 0.4) / 2, PLATE_Y, REG_Z0 + memD / 2);
const memZ0 = () => memC().z - memD / 2 + 0.225;
const rowZ = (r: number) => memZ0() + MRD / 2 + r * (MRD + ROWG);
const bufZ0 = () => memZ0() + MROWS * MRD + (MROWS - 1) * ROWG + 0.3;
const bufPos = (i: number) => new THREE.Vector3(memC().x - MW / 2 + BW / 2 + (i % BUF_COLS) * (BW + 0.1), PLATE_Y, bufZ0() + BUF_HEAD + BD / 2 + Math.floor(i / BUF_COLS) * (BD + 0.1));

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-1.3, 1.0, 4.2), home: new THREE.Vector3(-0.8, 24, 30) };
const PLAN_TARGET = new THREE.Vector3(-1.3, 0, 4.2);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 220, 0.08)) };

export function IoPc3D(props: IoMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildIoScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`io:${props.buffer.length}`}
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

/** A grey ribbon with fine ridges and the red stripe that marks wire 1. */
function ribbonTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9bdc4';
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = 'rgba(60,64,72,0.35)';
  for (let x = 0; x < 256; x += 6.4) g.fillRect(x, 0, 1.2, 32);
  g.fillStyle = '#c0392b';
  g.fillRect(0, 0, 6, 32);
  return canvasTex(c);
}

type Cell = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments; wide: number };

function buildIoScene(stage: LabStage, get: () => IoMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const first = get();
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: first.layers.spreader, litColor: first.color });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const freeCol = new THREE.Color(stage.dark ? '#2b3550' : '#f4f6fb');
  const cells: Cell[] = [];
  const owned: Array<{ dispose: () => void }> = [plateMat];

  const makeCell = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3, h = 0.13): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, h, d, { mat });
    b.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, d * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, h + 0.012, 0);
    b.add(top);
    parent.add(b);
    const c = { mat, top, key: '', edge: b.userData.edges as THREE.LineSegments, wide: (w * 0.94) / (d * 0.9) };
    cells.push(c);
    return c;
  };
  const setText = (c: Cell, top: string, sub: string, light: boolean) => {
    const key = `${top}|${sub}|${light}`;
    if (key === c.key) return;
    c.key = key;
    const tm = c.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    const ink = light ? '#ffffff' : stage.dark ? '#dbe4f5' : '#1e2a4a';
    tm.map = c.wide > 3.2 ? rowLabelTexture(top, sub, ink, c.wide) : labelTexture(top, sub, ink, true);
    tm.needsUpdate = true;
  };

  // ---- Chipset: the IDE controller with its bus-master engine, and the I/O APIC ------------------------------
  const chipset = new THREE.Group();
  chipset.userData.part = 'chipset';
  scene.add(chipset);
  const chipMat = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.55 });
  const chipFace = chipMarkTexture(['CHIPSET', 'IDE  I/O APIC'], 1.3, 1.2, '#1d2027');
  owned.push(chipMat, chipFace);
  {
    const face = new THREE.MeshStandardMaterial({ map: chipFace, roughness: 0.6 });
    owned.push(face);
    const c = solid(rk, 1.3, 0.14, 1.2, [chipMat, chipMat, face, chipMat, chipMat, chipMat]);
    c.position.copy(CHIP).setY(0.18);
    chipset.add(c);
    const sh = contactShadow(rk, 1.55, 1.45);
    sh.position.set(CHIP.x, 0.1825, CHIP.z);
    chipset.add(sh);
  }
  // DMI: four lanes from the CPU package to the chipset.
  const dmiTraces: THREE.Mesh[] = [];
  const ideTraces: THREE.Mesh[] = [];
  const trace = (pts: THREE.Vector3[], w: number, list: THREE.Mesh[], part: string) => {
    const dir = new THREE.Vector3();
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      dir.subVectors(b, a);
      const len = dir.length();
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(dir.x) > 1e-6 ? len + w : w, 0.012, Math.abs(dir.z) > 1e-6 ? len + w : w), traceMat);
      m.position.set((a.x + b.x) / 2, 0.19, (a.z + b.z) / 2);
      m.userData.part = part;
      scene.add(m);
      list.push(m);
    }
  };
  for (let i = 0; i < 4; i++) {
    const x = CHIP.x - 0.36 + i * 0.24;
    trace([new THREE.Vector3(x, 0, 2.28), new THREE.Vector3(x, 0, CHIP.z - 0.62)], 0.05, dmiTraces, 'dmi');
  }
  for (let i = 0; i < 6; i++) {
    const x = CHIP.x - 0.5 + i * 0.2;
    trace([new THREE.Vector3(x, 0, CHIP.z + 0.62), new THREE.Vector3(x, 0, HDR.z - 0.3)], 0.04, ideTraces, 'cable');
  }

  // ---- IDE header, ribbon cable ---------------------------------------------------------------------------------
  const cableGroup = new THREE.Group();
  cableGroup.userData.part = 'cable';
  scene.add(cableGroup);
  {
    const shroud = solid(rk, 1.55, 0.3, 0.42, rk.m.plastic);
    shroud.position.copy(HDR).setY(0.18);
    cableGroup.add(shroud);
    const pins: Array<[number, number, number]> = [];
    for (let i = 0; i < 20; i++) for (const dz of [-0.07, 0.07]) pins.push([HDR.x - 0.69 + i * 0.0726, 0.3, HDR.z + dz]);
    cableGroup.add(many(0.025, 0.14, 0.025, rk.m.gold, pins));
  }
  const ribbonTex = ribbonTexture();
  const ribbonMat = new THREE.MeshStandardMaterial({ map: ribbonTex, roughness: 0.7, emissive: '#000000' });
  owned.push(ribbonTex, ribbonMat);
  {
    // Plug on the header, the flat cable, plug on the drive.
    const plugA = solid(rk, 1.6, 0.22, 0.5, rk.m.plastic);
    plugA.position.copy(HDR).setY(0.48);
    const plugB = solid(rk, 1.6, 0.22, 0.5, rk.m.plastic);
    plugB.position.copy(CONN).setY(0.4);
    const a = new THREE.Vector3(HDR.x, 0.62, HDR.z + 0.2);
    const b = new THREE.Vector3(CONN.x, 0.54, CONN.z - 0.2);
    const len = a.distanceTo(b);
    const flat = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.035, len), ribbonMat);
    flat.position.copy(a).add(b).multiplyScalar(0.5);
    flat.lookAt(b.x, b.y, b.z);
    flat.castShadow = true;
    cableGroup.add(plugA, plugB, flat);
  }

  // ---- The drive: circuit board strip at the back, then the head-disk assembly with its cover off -----------
  const drive = new THREE.Group();
  drive.userData.part = 'drive';
  scene.add(drive);
  const castMat = new THREE.MeshStandardMaterial({ color: '#9aa1ab', roughness: 0.45, metalness: 0.7 });
  const platterMat = new THREE.MeshStandardMaterial({ color: '#e7eaef', roughness: 0.12, metalness: 1 });
  const ctrlMat = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.55 });
  const bufMat = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.55 });
  const ctrlFace = chipMarkTexture(['DRIVE', 'CONTROLLER'], 0.95, 0.75, '#1d2027');
  const bufFace = chipMarkTexture(['DRAM', 'BUFFER'], 0.85, 0.6, '#1d2027');
  owned.push(castMat, platterMat, ctrlMat, bufMat, ctrlFace, bufFace);
  const dctrl = new THREE.Group();
  dctrl.userData.part = 'dctrl';
  const dbuf = new THREE.Group();
  dbuf.userData.part = 'dbuf';
  scene.add(dctrl, dbuf);
  {
    const strip = solid(rk, DRV.w, 0.1, STRIP_D, rk.m.dimmPcb);
    strip.position.set(DRV.x, 0.02, DRV.z0 + STRIP_D / 2);
    drive.add(strip);
    const cf = new THREE.MeshStandardMaterial({ map: ctrlFace, roughness: 0.6 });
    const bf = new THREE.MeshStandardMaterial({ map: bufFace, roughness: 0.6 });
    owned.push(cf, bf);
    const c = solid(rk, 0.95, 0.1, 0.75, [ctrlMat, ctrlMat, cf, ctrlMat, ctrlMat, ctrlMat]);
    c.position.copy(CTRL).setY(0.12);
    dctrl.add(c);
    const m = solid(rk, 0.85, 0.08, 0.6, [bufMat, bufMat, bf, bufMat, bufMat, bufMat]);
    m.position.copy(DBUF).setY(0.12);
    dbuf.add(m);
    // Small parts on the strip, and the drive's 40-pin connector at its back edge.
    const smd: Array<[number, number, number]> = [];
    for (let i = 0; i < 9; i++) smd.push([DRV.x - 1.95 + i * 0.13, 0.12, DRV.z0 + 0.95]);
    for (let i = 0; i < 5; i++) smd.push([DBUF.x + 0.6, 0.12, DRV.z0 + 0.25 + i * 0.17]);
    drive.add(many(0.07, 0.04, 0.05, rk.m.smd, smd));
    const conn = solid(rk, 1.5, 0.26, 0.36, rk.m.plastic);
    conn.position.copy(CONN).setY(0.12);
    drive.add(conn);
    // The head-disk assembly: cast base, platter on its spindle, head arm on its pivot, voice-coil magnet.
    const base = solid(rk, DRV.w, HDA_Y, HDA_D, castMat);
    base.position.set(DRV.x, 0, HDA_Z0 + HDA_D / 2);
    drive.add(base);
    const platter = cyl(rk, PLATTER_R, 0.05, platterMat, 64);
    platter.position.copy(PLATTER).setY(HDA_Y);
    drive.add(platter);
    const hub = cyl(rk, 0.42, 0.16, rk.m.nickel, 32);
    hub.position.copy(PLATTER).setY(HDA_Y + 0.05);
    drive.add(hub);
    const magnet = solid(rk, 0.8, 0.2, 0.75, rk.m.choke);
    magnet.position.set(PIVOT.x + 0.15, HDA_Y, PIVOT.z - 0.55);
    drive.add(magnet);
    // Cover removed: drawn as a dashed outline above the drive.
    const lid = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(DRV.w, 0.04, HDA_D)), dashMat);
    lid.computeLineDistances();
    lid.position.set(DRV.x, HDA_Y + 0.95, HDA_Z0 + HDA_D / 2);
    drive.add(lid);
    const sh = contactShadow(rk, DRV.w + 0.4, DRV.d + 0.4);
    sh.position.set(DRV.x, 0.005, DRV.z0 + DRV.d / 2);
    drive.add(sh);
  }
  // The arm turns about its pivot to move the head across the platter; the platter spins all the time.
  const arm = new THREE.Group();
  arm.position.copy(PIVOT).setY(HDA_Y + 0.12);
  {
    const pivot = cyl(rk, 0.28, 0.2, rk.m.nickel, 24);
    pivot.position.y = -0.1;
    const reach = PIVOT.distanceTo(PLATTER) * 0.95;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, reach), rk.m.nickel);
    beam.position.set(0, 0.06, reach / 2);
    beam.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.16), rk.m.chip);
    head.position.set(0, 0.02, reach);
    arm.add(pivot, beam, head);
    arm.userData.reach = reach;
  }
  drive.add(arm);
  const spinner = new THREE.Group();
  spinner.position.copy(PLATTER).setY(HDA_Y + 0.055);
  {
    // A faint radial mark, so the spin can be seen.
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.005, PLATTER_R - 0.55), new THREE.MeshBasicMaterial({ color: '#8b94a3' }));
    mark.position.set(0, 0, 0.45 + (PLATTER_R - 0.55) / 2);
    spinner.add(mark);
    owned.push(mark.material as THREE.Material);
  }
  drive.add(spinner);
  const armToPlatter = Math.atan2(PLATTER.x - PIVOT.x, PLATTER.z - PIVOT.z);
  // Parked (head off the platter) and reading (head over a track part-way in).
  const ARM_PARK = armToPlatter - 0.55;
  const ARM_READ = armToPlatter - 0.12;
  arm.rotation.y = ARM_PARK;

  // ---- Registers plate ---------------------------------------------------------------------------------------
  const regPlate = new THREE.Group();
  regPlate.userData.part = 'regplate';
  scene.add(regPlate);
  {
    const plate = box(kit, REG_W + 0.4, 0.05, REG_D + 0.3, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(REG_X, DY - 0.08, REG_Z0 + REG_D / 2);
    regPlate.add(plate);
    // Dashed lines: the bus-master row to the chipset, the task file to the drive controller.
    const l1 = polyline([new THREE.Vector3(REG_X + REG_W / 2 - 0.4, DY, REG_Z0 + 0.1), new THREE.Vector3(CHIP.x - 0.65, 0.3, CHIP.z + 0.3)], dashMat);
    const l2 = polyline([new THREE.Vector3(REG_X + REG_W / 2 + 0.2, DY, regRowZ[1] + 0.3), new THREE.Vector3(CTRL.x - 0.48, 0.25, CTRL.z)], dashMat);
    l1.computeLineDistances();
    l2.computeLineDistances();
    regPlate.add(l1, l2);
  }
  const bmHead = makeCell(regPlate, REG_W, HEAD_D - 0.06, new THREE.Vector3(REG_X, DY, REG_Z0 + HEAD_D / 2), 0.04);
  const tfHead = makeCell(regPlate, REG_W, HEAD_D - 0.06, new THREE.Vector3(REG_X, DY, regRowZ[0] + RD + RG + HEAD_D / 2), 0.04);
  const regCells = Array.from({ length: 11 }, (_, i) => makeCell(regPlate, RW, RD, regPos(i)));

  // ---- RAM contents ----------------------------------------------------------------------------------------------
  const kmem = new THREE.Group();
  kmem.userData.part = 'kmem';
  scene.add(kmem);
  {
    const C = memC();
    const plate = box(kit, MW + 0.4, 0.06, memD, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(C).setY(PLATE_Y - 0.06);
    kmem.add(plate);
    // Dashed lines from the plate's back edge to the front ends of the two RAM sticks.
    for (const [cx, rx] of [[-MW / 2, RAM_X[0]], [MW / 2, RAM_X[1]]]) {
      const g = polyline([new THREE.Vector3(C.x + cx, PLATE_Y - 0.06, C.z - memD / 2), new THREE.Vector3(rx, 1.6, -0.3 + RAM_LEN / 2 - 0.2)], dashMat);
      g.computeLineDistances();
      kmem.add(g);
    }
  }
  const rowCells = first.rows.map((_, i) => makeCell(kmem, MW, MRD, new THREE.Vector3(memC().x, PLATE_Y, rowZ(i))));
  const bufHead = makeCell(kmem, MW, BUF_HEAD - 0.08, new THREE.Vector3(memC().x, PLATE_Y, bufZ0() + BUF_HEAD / 2 - 0.04), 0.04);
  const bufCells = first.buffer.map((_, i) => makeCell(kmem, BW, BD, bufPos(i)));

  // ---- Points the data passes ----------------------------------------------------------------------------------
  const P = M.paths.P;
  const dmiCpu = new THREE.Vector3(CHIP.x, 0.3, 2.3);
  const chipTop = CHIP.clone().setY(0.42);
  const hdrTop = HDR.clone().setY(0.75);
  const connTop = CONN.clone().setY(0.68);
  const ctrlTop = CTRL.clone().setY(0.3);
  const bufTop = DBUF.clone().setY(0.28);
  const coreSide = [M.coreTop(0), ...M.paths.ring('io')];
  /** Core → ring → system agent → DMI → chipset → header → cable → drive controller. */
  const coreToDrive = [...coreSide, P.io, dmiCpu, chipTop, hdrTop, connTop, ctrlTop];
  const regTop = (i: number) => regPos(i).setY(DY + 0.3);
  const dramAt = (to: THREE.Vector3) => [ringAt('io'), ringAt('imc'), P.imc, ...M.paths.coreToRam(to).slice(-4)];

  const coreGlow = stage.partGlow(new THREE.Vector3(CPU_C.x, 1.0, CPU_C.z), 3.4);
  const driveGlow = stage.partGlow(new THREE.Vector3(CTRL.x + 0.6, 0.6, CTRL.z), 2.6);
  let armTarget = ARM_PARK;
  let spinOn = true;
  stage.onFrame = (f) => {
    if (!f.frozen) {
      if (spinOn) spinner.rotation.y += f.dt * 0.004;
      arm.rotation.y += (armTarget - arm.rotation.y) * Math.min(1, f.dt / 260);
    } else arm.rotation.y = armTarget;
  };

  // ---- Apply one step -------------------------------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, flow, color } = props;
    const theme = stage.dark ? 'dark' : 'light';
    const drivePath = flow === 'cmd' || flow === 'spin' || flow === 'ready' || flow === 'irq' || flow === 'copy' || flow === 'dma';
    const ramOn = flow === 'copy' || flow === 'dma' || flow === 'cpu' || props.row !== null;
    const cpuOn = props.cpuColor !== null;
    // The core: the reading program's colour while it works on the read, another program's while it waits.
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      const on = unit === 'core' || unit === 'regs' ? cpuOn : unit === 'io' ? drivePath : unit === 'imc' ? ramOn : false;
      const c = unit === 'core' || unit === 'regs' ? (props.cpuColor ?? color) : color;
      m.color.set(on ? c : unit === 'core' ? '#2a2f3a' : BLOCK_BASE[unit]);
      setGlow(m, on, c);
    }
    coreGlow.target = cpuOn ? 0.35 : 0;
    coreGlow.m.color.set(props.cpuColor ?? color);
    M.ramGlow.target = ramOn ? 0.45 : 0;
    M.ramGlow.m.color.set(color);
    M.ssdGlow.target = 0;

    // Chipset, cable, drive.
    chipMat.color.set(drivePath ? color : '#1d2027');
    setGlow(chipMat, drivePath, color);
    ribbonMat.emissive.set(drivePath || props.irqLine ? color : '#000000');
    ribbonMat.emissiveIntensity = drivePath || props.irqLine ? 0.45 : 0;
    const ctrlOn = drivePath || flow === 'work';
    ctrlMat.color.set(ctrlOn ? color : '#1d2027');
    setGlow(ctrlMat, ctrlOn, color);
    bufMat.color.set(props.driveBuf ? color : '#1d2027');
    setGlow(bufMat, props.driveBuf, color);
    driveGlow.target = flow === 'work' || flow === 'spin' ? 0.5 : 0;
    driveGlow.m.color.set(color);
    // The head stays over the track from the first sector to the last.
    armTarget = flow !== null && flow !== 'cpu' && flow !== 'cmd' ? ARM_READ : ARM_PARK;

    // Registers.
    const hotCol = new THREE.Color(color);
    const regBase = new THREE.Color(stage.dark ? '#3d4b6b' : '#6b7a94');
    props.regs.forEach((r, i) => {
      const c = regCells[i];
      c.mat.color.copy(r.hot ? hotCol : regBase);
      setGlow(c.mat, r.hot, color);
      c.edge.material = r.hot ? litLine : kit.line;
      setText(c, r.top, r.sub, true);
    });
    setText(bmHead, 'IDE controller · bus master', '', false);
    setText(tfHead, 'Drive controller · task file', '', false);

    // RAM rows and the buffer.
    props.rows.forEach((row, i) => {
      const c = rowCells[i];
      c.mat.color.copy(row.hot ? hotCol : regBase);
      setGlow(c.mat, row.hot, color);
      c.edge.material = row.hot ? litLine : kit.line;
      setText(c, row.top, row.sub, true);
    });
    setText(bufHead, `buf @ 0x00100000 · ${props.buffer.filter((b) => b.full).length}/${props.buffer.length}`, '', false);
    props.buffer.forEach((b, i) => {
      const c = bufCells[i];
      if (!c) return;
      if (b.full || b.hot) c.mat.color.set(b.hot ? color : stage.dark ? '#2f7d4f' : '#3f8f5f');
      else c.mat.color.copy(freeCol);
      setGlow(c.mat, b.hot, color);
      c.edge.material = b.hot ? litLine : b.full ? kit.line : kit.faint;
      setText(c, b.top, b.sub, b.full || b.hot);
    });

    // Wires.
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = layers.flow && ramOn ? busLit : traceMat;
    for (const t of dmiTraces) t.material = layers.flow && drivePath ? busLit : traceMat;
    for (const t of ideTraces) t.material = layers.flow && (drivePath || props.irqLine) ? busLit : traceMat;
    for (const r of ringParts) r.material = layers.flow && (drivePath || ramOn) ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    if (cpuOn) busy.add('core');
    if (drivePath) for (const p of ['io', 'dmi', 'chipset', 'cable', 'dctrl', 'regplate', 'drive']) busy.add(p);
    if (flow === 'work') for (const p of ['drive', 'dctrl', 'dbuf']) busy.add(p);
    if (props.driveBuf) busy.add('dbuf');
    if (ramOn) for (const p of ['imc', 'bus', 'ram', 'kmem']) busy.add(p);
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);
    void theme;

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    spinOn = props.freeze === undefined;
    const cell = props.sector !== null ? bufPos(props.sector).setY(PLATE_Y + 0.2) : null;
    const rowIdx = props.row ? props.rows.findIndex((r) => r.id === props.row) : -1;
    const rowTop = rowIdx >= 0 ? new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, rowZ(rowIdx)) : null;
    const statusReg = regTop(9);
    let path: THREE.Vector3[] | null = null;
    switch (flow) {
      case 'cmd':
        path = [...coreToDrive, statusReg];
        break;
      case 'spin':
      case 'ready':
        path = [...coreToDrive, statusReg];
        break;
      case 'irq':
        path = [ctrlTop, connTop, hdrTop, chipTop, dmiCpu, P.io, ...[...coreSide].reverse()];
        break;
      case 'copy':
        path = cell ? [regTop(3), ctrlTop, connTop, hdrTop, chipTop, dmiCpu, P.io, ...[...coreSide].reverse(), ...M.paths.coreToRam(cell)] : null;
        break;
      case 'dma':
        path = cell ? [bufTop, ctrlTop, connTop, hdrTop, chipTop, dmiCpu, P.io, ...dramAt(cell)] : null;
        break;
      case 'work': {
        const head = PIVOT.clone().add(new THREE.Vector3(Math.sin(ARM_READ), 0, Math.cos(ARM_READ)).multiplyScalar(arm.userData.reach as number)).setY(HDA_Y + 0.3);
        path = [head, PIVOT.clone().setY(HDA_Y + 0.3), new THREE.Vector3(DBUF.x, HDA_Y + 0.3, HDA_Z0 + 0.2), bufTop];
        break;
      }
      case 'cpu':
        path = rowTop ? M.paths.coreToRam(rowTop) : null;
        break;
      default:
        path = null;
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  // ---- Callouts ---------------------------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as IoPartId) {
      case 'dmi':
        return new THREE.Vector3(CHIP.x + 0.36, 0.2, 2.45);
      case 'chipset':
        return CHIP.clone().setY(0.35).setX(CHIP.x + 0.5);
      case 'cable':
        return new THREE.Vector3(HDR.x + 0.6, 0.6, (HDR.z + CONN.z) / 2);
      case 'drive':
        return new THREE.Vector3(DRV.x + DRV.w / 2, HDA_Y, HDA_Z0 + HDA_D * 0.7);
      case 'dctrl':
        return CTRL.clone().setY(0.25);
      case 'dbuf':
        return DBUF.clone().setY(0.22);
      case 'regplate':
        return new THREE.Vector3(REG_X - REG_W / 2, DY + 0.1, REG_Z0 + REG_D * 0.6);
      case 'kmem':
        return new THREE.Vector3(memC().x - (MW + 0.4) / 2 + 0.2, PLATE_Y, memZ0());
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    const C = memC();
    for (const x of [-(MW + 0.4) / 2, (MW + 0.4) / 2]) for (const z of [-memD / 2, memD / 2]) pts.push(new THREE.Vector3(C.x + x, PLATE_Y, C.z + z));
    pts.push(new THREE.Vector3(REG_X - REG_W / 2 - 0.3, DY, REG_Z0 + REG_D + 0.2), new THREE.Vector3(DRV.x + DRV.w / 2, HDA_Y + 1, DRV.z0 + DRV.d), new THREE.Vector3(DRV.x - DRV.w / 2, 0, DRV.z0 + DRV.d));
    return pts;
  };

  stage.finalize(
    [...M.dynamic, ...dmiTraces, ...ideTraces, arm, spinner],
    [kmem, regPlate, spreader, chipset, dctrl, dbuf, cableGroup],
  );

  return {
    update,
    dispose: () => {
      M.dispose();
      for (const o of owned) o.dispose();
      for (const c of cells) {
        const tm = c.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        c.mat.dispose();
      }
    },
  };
}
