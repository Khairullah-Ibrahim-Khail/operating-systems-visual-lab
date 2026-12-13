import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, RAM_LEN, RAM_X, SSD_C, buildPcMachine, ringAt, unitOf, type PcPart } from './pcMachine';
import { chipMarkTexture, contactShadow, solid } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * Printers, a scanner and spooling on one PC. The CPU reaches the chipset over DMI; the chipset holds the USB
 * host controller (xHCI), whose ports at the edge of the board take the cables of a printer and a flatbed scanner.
 * The printer's output tray shows the sheets in the order they came out. Enlarged in front of the board: what RAM
 * holds (the programs, the kernel's device table and the spooler), and the spool directory on the SSD with one
 * spool file per program. Every movement is an engine step.
 */
export type PrintPartId = PcPart | 'chipset' | 'usb' | 'printer' | 'tray' | 'scanner' | 'kmem' | 'spool';
/**
 * print: a page goes from RAM (a program's buffer, or the spooler's) over DMI and USB to the printer;
 * spool: a program writes a page into its spool file on the SSD; scan: the scanner sends a page into RAM;
 * ask: the core reads or writes a RAM row (open, close, wait, queue); printed: a sheet comes out.
 */
export type PrintFlow = 'print' | 'spoolPrint' | 'spool' | 'scan' | 'ask' | 'printed' | null;

export interface PrintCell {
  top: string;
  sub: string;
  hot: boolean;
}

export interface PrintMachineProps {
  stepKey: string;
  flow: PrintFlow;
  color: string;
  cpuColor: string | null;
  /** RAM rows: one per program, then the kernel's rows (ids used by `row`). */
  rows: Array<PrintCell & { id: string; color?: string }>;
  /** The spool directory on the SSD: one file per program (empty when spooling is off). */
  spool: { title: string; sub: string; files: Array<{ id: string; top: string; sub: string; pages: number; color: string; hot: boolean }> };
  /** Sheets on the output tray, in the order they came out, and the sheet being printed. */
  tray: Array<{ label: string; color: string; hot: boolean }>;
  printing: { label: string; color: string } | null;
  scanning: string | null;
  /** RAM row this step starts from or goes to, and the spool file it touches. */
  row: string | null;
  file: string | null;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: PrintPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<PrintPartId, string>>; about: Partial<Record<PrintPartId, string>>; busy: string; idle: string };
}

// ---- Chipset with the USB host controller (back right of the board), and two USB ports on the back edge ------
const BACK_Z = BOARD.z - BOARD.d / 2;
const CHIP = new THREE.Vector3(6.75, 0, -3.3);
const LANE_X = CHIP.x + 0.05;
const PORT_P = new THREE.Vector3(5.9, 0, BACK_Z + 0.35);
const PORT_S = new THREE.Vector3(7.3, 0, BACK_Z + 0.35);

// ---- Printer and scanner behind the board, on the cables from the back ports --------------------------------
const PR = new THREE.Vector3(2.0, 0, BACK_Z - 3.95);
const PR_W = 4.4;
const PR_H = 1.5;
const PR_D = 3.0;
const TRAY_Z0 = PR.z + PR_D / 2 + 0.2;
const SHEET_W = 0.56;
const SHEET_D = 1.25;
const SHEET_G = 0.06;
const SC = new THREE.Vector3(7.1, 0, BACK_Z - 3.6);
const SC_W = 2.8;
const SC_D = 3.4;
const LID = 1.13; // the lid stands open at 65°

// ---- Plates in front of the board ------------------------------------------------------------------------------
const DY = 0.5;
const MW = 6.2;
const RD = 0.72;
const RG = 0.09;
const MX = -3.4;
const MZ0 = 6.6;
const rowZ = (r: number) => MZ0 + 0.15 + RD / 2 + r * (RD + RG);
const SPW = 5.0;
const SPX = 3.0;
const SP_HEAD = 0.75;
const FD = 0.85;
const FG = 0.1;
const NAME_W = 1.9;
const PAGE_W = (SPW - NAME_W - 0.1 - 2 * 0.08) / 3;
const fileZ = (i: number) => MZ0 + 0.15 + SP_HEAD + 0.1 + FD / 2 + i * (FD + FG);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0.6, 1.0, 0.8), home: new THREE.Vector3(0.2, 24, 27) };
const PLAN_TARGET = new THREE.Vector3(0.6, 0, 0.6);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 220, 0.08)) };

export function PrintPc3D(props: PrintMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildPrintScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`print:${props.rows.length}:${props.spool.files.length}`}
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

type Cell = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments; wide: number };

function buildPrintScene(stage: LabStage, get: () => PrintMachineProps): StageScene {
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
    const key = `${top}|${sub}|${light}|${stage.dark}`;
    if (key === c.key) return;
    c.key = key;
    const tm = c.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    const ink = light ? '#ffffff' : stage.dark ? '#dbe4f5' : '#1e2a4a';
    tm.map = c.wide > 3.2 ? rowLabelTexture(top, sub, ink, c.wide) : labelTexture(top, sub, ink, c.wide > 1.4);
    tm.needsUpdate = true;
  };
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

  // ---- Chipset (USB host controller) and its DMI link to the CPU --------------------------------------------
  const chipset = new THREE.Group();
  chipset.userData.part = 'chipset';
  scene.add(chipset);
  const chipMat = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.55 });
  const chipFace = chipMarkTexture(['CHIPSET', 'USB 3  xHCI'], 1.3, 1.2, '#1d2027');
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
  const dmiTraces: THREE.Mesh[] = [];
  const usbTraces: THREE.Mesh[] = [];
  // DMI: lanes from the CPU's system-agent side to the chipset.
  for (const dx of [-0.15, -0.05, 0.05, 0.15]) trace([new THREE.Vector3(CPU_C.x + 2.65, 0, CPU_C.z + 1.0 + dx), new THREE.Vector3(LANE_X + dx, 0, CPU_C.z + 1.0 + dx), new THREE.Vector3(LANE_X + dx, 0, CHIP.z + 0.62)], 0.04, dmiTraces, 'chipset');
  // A pair of data wires to each port.
  for (const dx of [-0.07, 0.07]) {
    trace([new THREE.Vector3(PORT_P.x + 0.3 + dx, 0, CHIP.z - 0.62), new THREE.Vector3(PORT_P.x + 0.3 + dx, 0, PORT_P.z + 0.3)], 0.04, usbTraces, 'usb');
    trace([new THREE.Vector3(PORT_S.x - 0.3 + dx, 0, CHIP.z - 0.62), new THREE.Vector3(PORT_S.x - 0.3 + dx, 0, PORT_S.z + 0.3)], 0.04, usbTraces, 'usb');
  }

  // ---- USB ports and cables ------------------------------------------------------------------------------------
  const usb = new THREE.Group();
  usb.userData.part = 'usb';
  scene.add(usb);
  const cableMat = new THREE.MeshStandardMaterial({ color: '#3a3f48', roughness: 0.65, emissive: '#000000' });
  owned.push(cableMat);
  const tongueMat = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.5 });
  owned.push(tongueMat);
  for (const p of [PORT_P, PORT_S]) {
    // A USB-A port facing out of the back of the board; the blue tongue marks USB 3.
    const shell = solid(rk, 0.62, 0.42, 0.7, rk.m.nickel);
    shell.position.copy(p).setY(0.18);
    usb.add(shell);
    const tongue = solid(rk, 0.44, 0.08, 0.05, tongueMat, null);
    tongue.position.set(p.x, 0.34, p.z - 0.37);
    usb.add(tongue);
  }
  const prCable = [new THREE.Vector3(PORT_P.x, 0.4, PORT_P.z - 0.45), new THREE.Vector3(PORT_P.x, 0.22, BACK_Z - 0.8), new THREE.Vector3(PR.x + PR_W / 2 + 0.6, 0.22, PR.z - 0.5), new THREE.Vector3(PR.x + PR_W / 2, 0.55, PR.z - 0.5)];
  const scCable = [new THREE.Vector3(PORT_S.x, 0.4, PORT_S.z - 0.45), new THREE.Vector3(PORT_S.x, 0.22, BACK_Z - 0.8), new THREE.Vector3(SC.x, 0.22, SC.z + SC_D / 2 + 0.5), new THREE.Vector3(SC.x, 0.3, SC.z + SC_D / 2)];
  for (const pts of [prCable, scCable]) {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.07, 8, false), cableMat);
    tube.castShadow = true;
    usb.add(tube);
  }

  // ---- Printer: body, paper input at the back, output slot, control panel, output tray ---------------------
  const printer = new THREE.Group();
  printer.userData.part = 'printer';
  scene.add(printer);
  const shellMat = new THREE.MeshStandardMaterial({ color: '#d7dbe1', roughness: 0.5 });
  const topMat = new THREE.MeshStandardMaterial({ color: '#b9bfc8', roughness: 0.55 });
  const paperMat = new THREE.MeshStandardMaterial({ color: '#fbfbf8', roughness: 0.9 });
  const ledMat = new THREE.MeshBasicMaterial({ color: '#3a3f4a' });
  const screenMat = new THREE.MeshBasicMaterial({ color: '#0f172a', toneMapped: false });
  owned.push(shellMat, topMat, paperMat, ledMat, screenMat);
  {
    const body = solid(rk, PR_W, PR_H, PR_D, [shellMat, shellMat, topMat, shellMat, shellMat, shellMat]);
    body.position.copy(PR);
    printer.add(body);
    const sh = contactShadow(rk, PR_W + 0.5, PR_D + 0.5);
    sh.position.set(PR.x, 0.01, PR.z);
    printer.add(sh);
    // Paper input: a stack of blank sheets leaning at the back.
    const stack = solid(rk, PR_W * 0.7, 0.14, 1.5, paperMat);
    stack.position.set(PR.x, PR_H + 0.35, PR.z - PR_D / 2 + 0.25);
    stack.rotation.x = -0.6;
    printer.add(stack);
    // Output slot along the front.
    const slot = solid(rk, PR_W * 0.74, 0.12, 0.05, rk.m.plastic, null);
    slot.position.set(PR.x, PR_H * 0.55, PR.z + PR_D / 2 + 0.01);
    printer.add(slot);
    // Control panel: a small screen and a status light on the top, front right.
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), screenMat);
    panel.rotation.x = -Math.PI / 2;
    panel.position.set(PR.x + PR_W / 2 - 0.75, PR_H + 0.012, PR.z + PR_D / 2 - 0.45);
    printer.add(panel);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), ledMat);
    led.rotation.x = -Math.PI / 2;
    led.position.set(PR.x + PR_W / 2 - 1.45, PR_H + 0.013, PR.z + PR_D / 2 - 0.45);
    printer.add(led);
  }
  // The sheet coming out of the slot while a page prints.
  const sheetMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  owned.push(sheetMat);
  const outSheet = solid(rk, PR_W * 0.6, 0.03, 1.1, sheetMat);
  outSheet.position.set(PR.x, PR_H * 0.55 - 0.08, PR.z + PR_D / 2 + 0.5);
  printer.add(outSheet);
  const outLabel = new THREE.Mesh(new THREE.PlaneGeometry(PR_W * 0.56, 0.95), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  outLabel.rotation.x = -Math.PI / 2;
  outLabel.position.set(PR.x, PR_H * 0.55 - 0.05, PR.z + PR_D / 2 + 0.5);
  printer.add(outLabel);
  let outKey = '';

  // Output tray: a plate in front of the printer with the sheets laid in the order they came out.
  const tray = new THREE.Group();
  tray.userData.part = 'tray';
  scene.add(tray);
  const TRAY_N = 8;
  const trayW = TRAY_N * (SHEET_W + SHEET_G) + 0.3;
  {
    const plate = box(kit, trayW, 0.05, SHEET_D + 0.4, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(PR.x, DY - 0.08 - 0.3, TRAY_Z0 + (SHEET_D + 0.4) / 2);
    tray.add(plate);
  }
  const sheetPos = (i: number) => new THREE.Vector3(PR.x - trayW / 2 + 0.15 + SHEET_W / 2 + i * (SHEET_W + SHEET_G), DY - 0.3, TRAY_Z0 + 0.2 + SHEET_D / 2);
  const sheets = Array.from({ length: TRAY_N }, (_, i) => makeCell(tray, SHEET_W, SHEET_D, sheetPos(i), 0.05));

  // ---- Scanner: a flat body, glass, a lid, and the light bar that moves under the glass ---------------------
  const scanner = new THREE.Group();
  scanner.userData.part = 'scanner';
  scene.add(scanner);
  const scanBodyMat = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#7fa6c9', roughness: 0.15, transparent: true, opacity: 0.55 });
  const barMat = new THREE.MeshBasicMaterial({ color: '#94a3b8', toneMapped: false });
  owned.push(scanBodyMat, glassMat, barMat);
  {
    const body = solid(rk, SC_W, 0.42, SC_D, scanBodyMat);
    body.position.copy(SC);
    scanner.add(body);
    const sh = contactShadow(rk, SC_W + 0.4, SC_D + 0.4);
    sh.position.set(SC.x, 0.01, SC.z);
    scanner.add(sh);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(SC_W - 0.4, SC_D - 0.5), glassMat);
    glass.rotation.x = -Math.PI / 2;
    glass.position.set(SC.x, 0.425, SC.z + 0.1);
    scanner.add(glass);
    // The lid, hinged at the back edge and standing open.
    const L = SC_D * 0.95;
    const lid = solid(rk, SC_W, 0.1, L, scanBodyMat);
    lid.rotation.x = LID;
    lid.position.set(SC.x, 0.42 + (Math.sin(LID) * L) / 2, SC.z - SC_D / 2 - (Math.cos(LID) * L) / 2);
    scanner.add(lid);
  }
  const bar = solid(rk, SC_W - 0.5, 0.04, 0.12, barMat, null);
  bar.position.set(SC.x, 0.44, SC.z - SC_D / 2 + 0.4);
  scanner.add(bar);

  // ---- RAM plate: programs and the kernel's rows ---------------------------------------------------------
  const kmem = new THREE.Group();
  kmem.userData.part = 'kmem';
  scene.add(kmem);
  const memD = first.rows.length * RD + (first.rows.length - 1) * RG + 0.3;
  {
    const plate = box(kit, MW + 0.4, 0.05, memD, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(MX, DY - 0.08, MZ0 + memD / 2);
    kmem.add(plate);
    for (const [cx, rx] of [[-MW / 2, RAM_X[0]], [MW / 2, RAM_X[1]]]) {
      const g = polyline([new THREE.Vector3(MX + cx, DY - 0.05, MZ0), new THREE.Vector3(rx, 1.6, -0.3 + RAM_LEN / 2 - 0.2)], dashMat);
      g.computeLineDistances();
      kmem.add(g);
    }
  }
  const rowCells = first.rows.map((_, i) => makeCell(kmem, MW, RD, new THREE.Vector3(MX, DY, rowZ(i))));

  // ---- Spool directory on the SSD ---------------------------------------------------------------------------
  const spool = new THREE.Group();
  spool.userData.part = 'spool';
  scene.add(spool);
  const nf = Math.max(1, first.spool.files.length);
  const spD = SP_HEAD + 0.1 + nf * FD + (nf - 1) * FG + 0.3;
  {
    const plate = box(kit, SPW + 0.4, 0.05, spD, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(SPX, DY - 0.08, MZ0 + spD / 2);
    spool.add(plate);
    const g = polyline([new THREE.Vector3(SPX - SPW / 2, DY - 0.05, MZ0), new THREE.Vector3(SSD_C.x + 1.6, 0.4, SSD_C.z + 0.4)], dashMat);
    g.computeLineDistances();
    spool.add(g);
  }
  const spHead = makeCell(spool, SPW, SP_HEAD - 0.08, new THREE.Vector3(SPX, DY, MZ0 + 0.15 + SP_HEAD / 2), 0.04);
  const fileCells = first.spool.files.map((_, i) => ({
    name: makeCell(spool, NAME_W, FD, new THREE.Vector3(SPX - SPW / 2 + NAME_W / 2, DY, fileZ(i))),
    pages: [0, 1, 2].map((j) => makeCell(spool, PAGE_W, FD * 0.8, new THREE.Vector3(SPX - SPW / 2 + NAME_W + 0.1 + PAGE_W / 2 + j * (PAGE_W + 0.08), DY, fileZ(i)))),
  }));

  // ---- Points ------------------------------------------------------------------------------------------------
  const P = M.paths.P;
  const dmiCpu = new THREE.Vector3(CPU_C.x + 2.65, 0.3, CPU_C.z + 1.0);
  const dmiBend = new THREE.Vector3(LANE_X, 0.3, CPU_C.z + 1.0);
  const chipTop = CHIP.clone().setY(0.42);
  const portP = PORT_P.clone().setY(0.6);
  const portS = PORT_S.clone().setY(0.6);
  const printerTop = new THREE.Vector3(PR.x + PR_W / 2 - 0.6, PR_H + 0.3, PR.z - 0.5);
  const scannerTop = new THREE.Vector3(SC.x, 0.7, SC.z + 0.4);
  const rowTop = (id: string | null) => {
    const i = id ? get().rows.findIndex((r) => r.id === id) : -1;
    return new THREE.Vector3(MX + MW * 0.3, DY + 0.25, rowZ(Math.max(0, i)));
  };
  const fileTop = (id: string | null) => {
    const i = id ? get().spool.files.findIndex((f) => f.id === id) : -1;
    return new THREE.Vector3(SPX - SPW / 2 + NAME_W / 2, DY + 0.25, fileZ(Math.max(0, i)));
  };
  /** RAM → memory controller → ring → system agent → DMI → chipset → port → cable → printer. */
  const ramToPrinter = (at: THREE.Vector3) => [at, P.imc, ringAt('imc'), ringAt('io'), P.io, dmiCpu, dmiBend, chipTop, portP, ...prCable.slice(1).map((p) => p.clone().setY(0.6)), printerTop];
  const ramSide = (at: THREE.Vector3) => [at, new THREE.Vector3(RAM_X[1], 1.75, CPU_C.z + 0.4), new THREE.Vector3(RAM_X[1] + 0.35, 0.3, CPU_C.z + 0.4), new THREE.Vector3(CPU_C.x - 2.6, 0.3, CPU_C.z + 0.4)];
  const coreGlow = stage.partGlow(new THREE.Vector3(CPU_C.x, 1.0, CPU_C.z), 3.4);
  const printerGlow = stage.partGlow(new THREE.Vector3(PR.x, 1.2, PR.z), 3.6);
  const scannerGlow = stage.partGlow(new THREE.Vector3(SC.x, 0.6, SC.z), 3.0);
  const chipGlow = stage.partGlow(new THREE.Vector3(CHIP.x, 0.5, CHIP.z), 1.8);

  let barT = 0;
  stage.onFrame = (f) => {
    if (!f.frozen && get().scanning) {
      // One sweep of the light bar per second: the scanner scans a page in 1 s.
      barT = (barT + f.dt / 1000) % 1;
      bar.position.z = SC.z - SC_D / 2 + 0.4 + barT * (SC_D - 0.8);
    }
  };

  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, flow, color } = props;
    const usbOn = flow === 'print' || flow === 'spoolPrint' || flow === 'scan';
    const ssdOn = flow === 'spool' || flow === 'spoolPrint';
    const ramOn = flow !== null && flow !== 'printed';
    const cpuOn = props.cpuColor !== null;
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      const on = unit === 'core' || unit === 'regs' ? cpuOn : unit === 'io' ? usbOn || ssdOn : unit === 'imc' ? ramOn : false;
      const c = unit === 'core' || unit === 'regs' ? (props.cpuColor ?? color) : color;
      m.color.set(on ? c : unit === 'core' ? '#2a2f3a' : BLOCK_BASE[unit]);
      setGlow(m, on, c);
    }
    coreGlow.target = cpuOn ? 0.35 : 0;
    coreGlow.m.color.set(props.cpuColor ?? color);
    M.ramGlow.target = ramOn ? 0.45 : 0;
    M.ramGlow.m.color.set(color);
    M.ssdGlow.target = ssdOn ? 0.6 : 0;
    M.ssdGlow.m.color.set(color);
    chipMat.color.set(usbOn ? color : '#1d2027');
    setGlow(chipMat, usbOn, color);
    chipGlow.target = usbOn ? 0.5 : 0;
    chipGlow.m.color.set(color);
    cableMat.emissive.set(usbOn ? color : '#000000');
    cableMat.emissiveIntensity = usbOn ? 0.5 : 0;
    for (const t of dmiTraces) t.material = layers.flow && usbOn ? busLit : traceMat;
    for (const t of usbTraces) t.material = layers.flow && usbOn ? busLit : traceMat;

    // Printer: lit while a page prints; the sheet in the slot shows whose page it is.
    const pr = props.printing;
    printerGlow.target = pr ? 0.3 : 0;
    printerGlow.m.color.set(pr?.color ?? color);
    ledMat.color.set(pr ? '#22c55e' : '#3a3f4a');
    screenMat.color.set(pr ? (stage.dark ? '#1e3a5f' : '#1d4ed8') : '#0f172a');
    outSheet.visible = !!pr;
    outLabel.visible = !!pr;
    const ok = pr ? `${pr.label}|${pr.color}` : '';
    if (pr && ok !== outKey) {
      outKey = ok;
      sheetMat.color.set(pr.color);
      const tm = outLabel.material as THREE.MeshBasicMaterial;
      tm.map?.dispose();
      tm.map = labelTexture(pr.label, '', '#ffffff', true);
      tm.needsUpdate = true;
    }
    props.tray.slice(-TRAY_N).forEach((s, i) => {
      const c = sheets[i];
      c.mat.color.set(s.color);
      setGlow(c.mat, s.hot, s.color);
      c.edge.material = s.hot ? litLine : kit.line;
      setText(c, s.label.split(' ')[0], s.label.split(' ').slice(1).join(' '), true);
    });
    for (let i = props.tray.length; i < TRAY_N; i++) {
      const c = sheets[i];
      c.mat.color.copy(freeCol);
      setGlow(c.mat, false, '#000000');
      c.edge.material = kit.faint;
      setText(c, '', '', false);
    }

    // Scanner.
    scannerGlow.target = props.scanning ? 0.5 : 0;
    scannerGlow.m.color.set(color);
    barMat.color.set(props.scanning ? '#e0f2fe' : '#64748b');
    bar.visible = true;

    const base = new THREE.Color(stage.dark ? '#3d4b6b' : '#6b7a94');
    props.rows.forEach((r, i) => {
      const c = rowCells[i];
      if (!c) return;
      const col = r.hot ? new THREE.Color(color) : r.color ? new THREE.Color(r.color).lerp(base, 0.35) : base;
      c.mat.color.copy(col);
      setGlow(c.mat, r.hot, color);
      c.edge.material = r.hot ? litLine : kit.line;
      setText(c, r.top, r.sub, true);
    });
    setText(spHead, props.spool.title, props.spool.sub, false);
    props.spool.files.forEach((f, i) => {
      const fc = fileCells[i];
      if (!fc) return;
      fc.name.mat.color.set(f.hot ? color : f.color);
      setGlow(fc.name.mat, f.hot, color);
      fc.name.edge.material = f.hot ? litLine : kit.line;
      setText(fc.name, f.top, f.sub, true);
      fc.pages.forEach((pc, j) => {
        const full = j < f.pages;
        if (full) pc.mat.color.set(f.color);
        else pc.mat.color.copy(freeCol);
        pc.edge.material = full ? kit.line : kit.faint;
        setGlow(pc.mat, false, '#000000');
        setText(pc, '', '', false);
      });
    });

    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = layers.flow && ramOn ? busLit : traceMat;
    for (const r of ringParts) r.material = layers.flow && ramOn ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    if (cpuOn) busy.add('core');
    if (ramOn) for (const p of ['imc', 'bus', 'ram', 'kmem']) busy.add(p);
    if (usbOn) for (const p of ['chipset', 'usb', 'io']) busy.add(p);
    if (ssdOn) for (const p of ['ssd', 'pcie', 'spool']) busy.add(p);
    if (pr) busy.add('printer');
    if (props.scanning) busy.add('scanner');
    if (props.tray.some((s) => s.hot)) busy.add('tray');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    const r = rowTop(props.row);
    let path: THREE.Vector3[] | null = null;
    switch (flow) {
      case 'print':
        path = [...ramSide(r), ...ramToPrinter(P.imc).slice(1)];
        break;
      case 'spoolPrint':
        path = [fileTop(props.file), ...M.paths.ssdToRam(r), ...ramSide(r).slice(1), ...ramToPrinter(P.imc).slice(1)];
        break;
      case 'spool':
        path = [r, ...M.paths.ssdToRam(r).reverse().slice(1), fileTop(props.file)];
        break;
      case 'scan':
        path = [scannerTop, ...scCable.slice().reverse().map((p) => p.clone().setY(0.6)), portS, chipTop, dmiBend, dmiCpu, P.io, ringAt('io'), ringAt('imc'), P.imc, ...ramSide(r).reverse()];
        break;
      case 'ask':
        path = M.paths.coreToRam(r);
        break;
      default:
        path = null;
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as PrintPartId) {
      case 'chipset':
        return CHIP.clone().setY(0.3).setX(CHIP.x + 0.65);
      case 'usb':
        return PORT_S.clone().setY(0.5).setX(PORT_S.x + 0.3);
      case 'printer':
        return new THREE.Vector3(PR.x - PR_W / 2, PR_H * 0.7, PR.z - 0.4);
      case 'tray':
        return new THREE.Vector3(PR.x - trayW / 2, DY - 0.3, TRAY_Z0 + 0.8);
      case 'scanner':
        return new THREE.Vector3(SC.x + SC_W / 2, 0.4, SC.z + 0.5);
      case 'kmem':
        return new THREE.Vector3(MX - MW / 2 - 0.2, DY + 0.1, MZ0 + memD * 0.5);
      case 'spool':
        return new THREE.Vector3(SPX + SPW / 2 + 0.2, DY + 0.1, MZ0 + spD * 0.5);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    pts.push(
      new THREE.Vector3(MX - MW / 2 - 0.3, DY, MZ0 + memD + 0.2),
      new THREE.Vector3(SPX + SPW / 2 + 0.3, DY, MZ0 + spD + 0.2),
      new THREE.Vector3(PR.x - trayW / 2 - 0.2, PR_H + 1.2, PR.z - PR_D / 2 - 1.0),
      new THREE.Vector3(PR.x + PR_W / 2 + 0.2, PR_H + 1.2, PR.z - PR_D / 2 - 1.0),
      new THREE.Vector3(SC.x + SC_W / 2 + 0.2, 0.42 + Math.sin(LID) * SC_D * 0.95, SC.z - SC_D / 2 - Math.cos(LID) * SC_D * 0.95),
    );
    return pts;
  };

  stage.finalize([...M.dynamic, ...dmiTraces, ...usbTraces], [kmem, spool, tray, printer, scanner, usb, chipset, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      for (const o of owned) o.dispose();
      const om = outLabel.material as THREE.MeshBasicMaterial;
      om.map?.dispose();
      om.dispose();
      for (const c of cells) {
        const tm = c.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        c.mat.dispose();
      }
    },
  };
}
