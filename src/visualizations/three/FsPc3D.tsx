import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, RAM_LEN, RAM_X, SSD_C, buildPcMachine, unitOf, type PcPart } from './pcMachine';
import { chipMarkTexture, contactShadow, solid } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * A file system at work on one PC. In front of the board, enlarged: the file system's blocks on the
 * SSD (logical block numbers 0–63), coloured by what each block holds. Left of the board, enlarged:
 * the kernel's tables in RAM (the process's file-descriptor table, the open-file table, the dentry
 * cache, the inode cache) and the page cache, one slot per disk block that has been copied into RAM.
 * A disk read moves from the block, up the PCIe link and the memory bus into a page-cache slot (DMA);
 * a cache hit moves from that slot to the core; a write only changes the slot (dirty) until fsync or
 * sync writes it back down to its block. Everything comes from the engine step.
 */
export type FsPartId = PcPart | 'kmem' | 'pcache' | 'disk' | 'usb' | 'stick' | 'usbdisk';
export type FsDev = 'ssd' | 'usb';
/** A kernel-table row in RAM (each lab names its own rows). */
export type FsRowId = string;
/**
 * copyOut: SSD block → RAM → USB block (a backup copy); copyIn: USB block → RAM → SSD block (a restore);
 * directRead: SSD block → straight into a RAM row (no page cache); copyUser: page-cache slot → core → a RAM row.
 */
export type FsFlow = 'diskRead' | 'cacheHit' | 'dirty' | 'diskWrite' | 'cpu' | 'copyOut' | 'copyIn' | 'directRead' | 'copyUser' | null;

export interface FsTile {
  top: string;
  sub: string;
  color: string;
  free: boolean;
  /** Has a copy in the page cache, and is that copy newer than the disk? */
  cached: boolean;
  dirty: boolean;
}
export interface FsSlot {
  b: number;
  top: string;
  sub: string;
  color: string;
  dirty: boolean;
}

export interface FsMachineProps {
  stepKey: string;
  tiles: FsTile[];
  /** A USB stick's blocks (only when the lab plugs one in). */
  usbTiles?: FsTile[];
  rows: Array<{ id: FsRowId; top: string; sub: string }>;
  slots: FsSlot[];
  /** What this step touches: a kernel table row, a disk block (and its page-cache slot), and how. */
  touch: { row: FsRowId | null; block: number | null; flow: FsFlow; color: string; dev?: FsDev; usbBlock?: number | null };
  flowTag?: { out: string } | null;
  /** The SSD is busy in this step even though the step itself is about something else (a read in the background). */
  ssdBusy?: boolean;
  callouts: Array<{ id: FsPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<FsPartId, string>>; about: Partial<Record<FsPartId, string>>; busy: string; idle: string };
}

const KERN = { light: '#475569', dark: '#a5b4cf' };
const DIRTY = { light: '#d97706', dark: '#fbbf24' };
const WRITE = { light: '#2563eb', dark: '#60a5fa' };

// ---- Kernel memory (left of the board) -----------------------------------------------------------------
const PLATE_Y = 3.2;
const MW = 5.4;
const RD = 0.95;
const ROWG = 0.12;
const SLOTS_PER_ROW = 6;
const SLOT_ROWS = 3;
const SG = 0.1;
const SW = (MW - (SLOTS_PER_ROW - 1) * SG) / SLOTS_PER_ROW;
const SD = 0.82;
const PC_HEAD = 0.5;
const TEXT_ROWS = 4;
const memD = TEXT_ROWS * RD + (TEXT_ROWS - 1) * ROWG + 0.3 + PC_HEAD + SLOT_ROWS * SD + (SLOT_ROWS - 1) * SG + 0.45;
const memC = () => new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - (MW + 0.4) / 2, PLATE_Y, -0.3);
const memZ0 = () => memC().z - memD / 2 + 0.225;
const rowZ = (r: number) => memZ0() + RD / 2 + r * (RD + ROWG);
const pcZ0 = () => memZ0() + TEXT_ROWS * RD + (TEXT_ROWS - 1) * ROWG + 0.3;
const slotPos = (i: number) =>
  new THREE.Vector3(memC().x - MW / 2 + SW / 2 + (i % SLOTS_PER_ROW) * (SW + SG), PLATE_Y, pcZ0() + PC_HEAD + SD / 2 + Math.floor(i / SLOTS_PER_ROW) * (SD + SG));

// ---- File-system blocks on the SSD (in front of the board) ---------------------------------------------
const COLS = 16;
const TW = 0.9;
const TD = 1.05;
const TG = 0.08;
const DY = 0.5;
const DISK_W = COLS * (TW + TG) - TG;
const DISK_Z0 = BOARD.z + BOARD.d / 2 + 1.2;
const tilePos = (b: number) => new THREE.Vector3(BOARD.x - DISK_W / 2 + TW / 2 + (b % COLS) * (TW + TG), DY, DISK_Z0 + TD / 2 + Math.floor(b / COLS) * (TD + TG));

// ---- USB: host controller (xHCI) beside the socket, a stick in a rear port, its blocks enlarged -----------
// The stick sits at the back-right corner, like a port on the rear panel, so no label line crosses it.
const BACK_Z = BOARD.z - BOARD.d / 2;
const USB_C = new THREE.Vector3(BOARD.x + BOARD.w / 2 - 0.45, 0, -3.75);
const USB_LANE_X = USB_C.x + 0.1;
const PORT_Z = BACK_Z + 0.3;
const STICK = new THREE.Vector3(USB_C.x, 0.24, BACK_Z - 1.4);
/** The stick's blocks lie behind the board, just left of the stick: 4 columns, or 8 for more than 16 blocks. */
const U_ROWS_MAX = 4;
const U_Z0 = BACK_Z - 0.45 - (U_ROWS_MAX * (TD + TG) - TG);
const usbGrid = (n: number) => {
  const cols = n > 16 ? 8 : 4;
  const w = cols * (TW + TG) - TG;
  const x0 = USB_C.x - 1.05 - w;
  return { cols, w, x0, pos: (b: number) => new THREE.Vector3(x0 + TW / 2 + (b % cols) * (TW + TG), DY, U_Z0 + TD / 2 + Math.floor(b / cols) * (TD + TG)) };
};

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-2.8, 1.0, 2.6), home: new THREE.Vector3(-0.5, 22, 27) };
const PLAN_TARGET = new THREE.Vector3(-2.6, 0, 2.4);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 200, 0.08)) };

export function FsPc3D(props: FsMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildFsScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`fs:${props.tiles.length}:${props.usbTiles?.length ?? 0}`}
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

type Cell = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments; group: THREE.Object3D; wide: number };

function buildFsScene(stage: LabStage, get: () => FsMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const first = get();
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: first.layers.spreader, litColor: KERN[theme] });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const freeCol = new THREE.Color(stage.dark ? '#2b3550' : '#f4f6fb');
  const cells: Cell[] = [];

  const makeCell = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3, h = 0.13): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, h, d, { mat });
    b.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, d * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, h + 0.012, 0);
    b.add(top);
    parent.add(b);
    const c = { mat, top, key: '', edge: b.userData.edges as THREE.LineSegments, group: b, wide: (w * 0.94) / (d * 0.9) };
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

  // ---- Kernel memory: four tables and the page cache --------------------------------------------------------
  const kmem = new THREE.Group();
  kmem.userData.part = 'kmem';
  scene.add(kmem);
  const pcache = new THREE.Group();
  pcache.userData.part = 'pcache';
  scene.add(pcache);
  {
    const C = memC();
    const plate = box(kit, MW + 0.4, 0.06, memD, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(C).setY(PLATE_Y - 0.06);
    kmem.add(plate);
    for (const cz of [-memD / 2, memD / 2]) {
      const g = polyline([new THREE.Vector3(C.x + (MW + 0.4) / 2, PLATE_Y - 0.06, C.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      kmem.add(g);
    }
  }
  const rowCells = first.rows.map((_, i) => makeCell(kmem, MW, RD, new THREE.Vector3(memC().x, PLATE_Y, rowZ(i))));
  const pcHead = makeCell(pcache, MW, PC_HEAD - 0.08, new THREE.Vector3(memC().x, PLATE_Y, pcZ0() + PC_HEAD / 2 - 0.04), 0.04);
  const slotCells = Array.from({ length: SLOTS_PER_ROW * SLOT_ROWS }, (_, i) => makeCell(pcache, SW, SD, slotPos(i)));

  // ---- The file system's blocks on the SSD -------------------------------------------------------------------
  const disk = new THREE.Group();
  disk.userData.part = 'disk';
  scene.add(disk);
  const nRows = Math.ceil(first.tiles.length / COLS);
  const DISK_D = nRows * (TD + TG) - TG;
  {
    const plate = box(kit, DISK_W + 0.5, 0.05, DISK_D + 0.5, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(BOARD.x, DY - 0.08, DISK_Z0 + DISK_D / 2);
    disk.add(plate);
    // Dashed lines tie the enlarged blocks to the SSD they live on.
    for (const x of [-DISK_W / 2, DISK_W / 2]) {
      const g = polyline([new THREE.Vector3(SSD_C.x + (x < 0 ? -1.3 : 1.3), 0.4, SSD_C.z + 0.5), new THREE.Vector3(BOARD.x + x, DY - 0.05, DISK_Z0 - 0.25)], dashMat);
      g.computeLineDistances();
      disk.add(g);
    }
  }
  const tileCells = first.tiles.map((_, b) => makeCell(disk, TW, TD, tilePos(b), 0.12));

  // ---- USB host controller, port and stick (only when the lab has one) --------------------------------------
  const hasUsb = !!first.usbTiles?.length;
  const usbGroup = new THREE.Group();
  usbGroup.userData.part = 'usb';
  const stickGroup = new THREE.Group();
  stickGroup.userData.part = 'stick';
  const usbDisk = new THREE.Group();
  usbDisk.userData.part = 'usbdisk';
  const usbMat = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.55 });
  const usbWire = new THREE.LineBasicMaterial({ color: stage.dark ? '#c08a4c' : '#a8743c' });
  const usbTop = USB_C.clone().setY(0.34);
  // Lanes leave the package beside the root port and run up the right edge of the socket.
  const usbCpu = new THREE.Vector3(USB_LANE_X, 0.3, CPU_C.z + 1.4);
  const usbBend = new THREE.Vector3(USB_LANE_X, 0.3, USB_C.z + 0.45);
  const portTop = new THREE.Vector3(USB_C.x, 0.5, PORT_Z);
  const stickTop = STICK.clone().setY(0.62);
  const UG = usbGrid(first.usbTiles?.length ?? 0);
  const UW = UG.w;
  const U_X0 = UG.x0;
  const uTilePos = UG.pos;
  const uRows = Math.ceil((first.usbTiles?.length ?? 0) / UG.cols);
  const U_D = uRows * (TD + TG) - TG;
  // Fewer rows sit at the back edge of the space kept for four.
  const U_D_TOP = U_ROWS_MAX * (TD + TG) - TG - U_D;
  let usbCells: Cell[] = [];
  const usbLines: THREE.Line[] = [];
  if (hasUsb) {
    scene.add(usbGroup, stickGroup, usbDisk);
    // The controller chip, with its marking, and two PCIe lanes from the CPU's I/O side.
    const face = new THREE.MeshStandardMaterial({ map: chipMarkTexture(['USB', 'xHCI'], 0.8, 1.1, '#1d2027'), roughness: 0.6 });
    const chip = solid(rk, 0.8, 0.12, 1.1, [usbMat, usbMat, face, usbMat, usbMat, usbMat]);
    chip.position.copy(USB_C).setY(0.18);
    usbGroup.add(chip);
    const sh = contactShadow(rk, 1.0, 1.3);
    sh.position.set(USB_C.x, 0.1825, USB_C.z);
    usbGroup.add(sh);
    for (const dx of [-0.1, 0.1]) {
      const l = polyline([new THREE.Vector3(CPU_C.x + 2.65, 0.2, usbCpu.z + dx), new THREE.Vector3(USB_LANE_X + dx, 0.2, usbCpu.z + dx), new THREE.Vector3(USB_LANE_X + dx, 0.2, USB_C.z + 0.55)], usbWire);
      usbGroup.add(l);
      usbLines.push(l);
    }
    // Board trace from the controller to the USB-A port on the back edge.
    const pt = polyline([new THREE.Vector3(USB_C.x, 0.2, USB_C.z - 0.55), new THREE.Vector3(USB_C.x, 0.2, PORT_Z + 0.35)], usbWire);
    usbGroup.add(pt);
    usbLines.push(pt);
    // The USB-A port: a steel shell with a blue tongue inside.
    const port = solid(rk, 0.8, 0.42, 0.7, rk.m.nickel);
    port.position.set(USB_C.x, 0.18, PORT_Z);
    usbGroup.add(port);
    // The stick: a plastic body, its steel plug in the port, and a small activity LED.
    const plug = solid(rk, 0.6, 0.22, 0.7, rk.m.nickel);
    plug.position.set(USB_C.x, 0.28, BACK_Z - 0.2);
    const body = solid(rk, 0.9, 0.36, 1.9, rk.m.plastic);
    body.position.set(USB_C.x, 0.21, STICK.z - 0.1);
    const ledMat = new THREE.MeshBasicMaterial({ color: '#3a3f4a' });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.14), ledMat);
    led.position.set(USB_C.x, 0.585, STICK.z - 0.8);
    stickGroup.add(plug, body, led);
    stickGroup.userData.led = ledMat;
    // The stick's blocks, enlarged, with dashed lines back to the stick.
    const plate = box(kit, UW + 0.5, 0.05, U_D + 0.5, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(U_X0 + UW / 2, DY - 0.08, U_Z0 + U_D_TOP + U_D / 2);
    usbDisk.add(plate);
    for (const z of [STICK.z - 0.9, STICK.z + 0.6]) {
      const g = polyline([new THREE.Vector3(USB_C.x - 0.45, 0.4, z), new THREE.Vector3(U_X0 + UW + 0.25, DY - 0.05, z)], dashMat);
      g.computeLineDistances();
      usbDisk.add(g);
    }
    usbCells = first.usbTiles!.map((_, b) => makeCell(usbDisk, TW, TD, uTilePos(b).setZ(uTilePos(b).z + U_D_TOP), 0.12));
  }

  // ---- Apply one step -------------------------------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, touch } = props;
    const flowCol = touch.flow === 'dirty' ? DIRTY[theme] : touch.flow === 'diskWrite' ? WRITE[theme] : touch.color;
    const copying = touch.flow === 'copyOut' || touch.flow === 'copyIn';
    const ioOn = touch.flow === 'diskRead' || touch.flow === 'diskWrite' || touch.flow === 'directRead' || copying;
    const usbOn = hasUsb && ioOn && (touch.dev === 'usb' || copying);
    const ssdOn = ioOn && (!usbOn || copying);
    // The USB block of this step: its own block for a USB read or write, or the other end of a copy.
    const usbHit = copying ? (touch.usbBlock ?? null) : usbOn ? touch.block : null;
    const ramOn = touch.flow !== null || touch.row !== null;
    // The core runs the system call in the kernel; the I/O block and PCIe carry disk traffic.
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      const on =
        unit === 'core' || unit === 'regs'
          ? !ioOn
          : unit === 'imc'
            ? ramOn
            : unit === 'io'
              ? ioOn
              : false;
      const c = unit === 'core' || unit === 'regs' ? touch.color : flowCol;
      m.color.set(on ? c : unit === 'core' ? '#2a2f3a' : BLOCK_BASE[unit]);
      setGlow(m, on, c);
    }
    M.ramGlow.target = ramOn ? 0.45 : 0;
    M.ramGlow.m.color.set(flowCol);
    M.ssdGlow.target = ssdOn || props.ssdBusy ? 0.6 : 0;
    M.ssdGlow.m.color.set(flowCol);

    // Kernel tables.
    props.rows.forEach((row, i) => {
      const c = rowCells[i];
      const hit = touch.row === row.id;
      // White text on a mid slate row, in both themes.
      const base = new THREE.Color(stage.dark ? '#3d4b6b' : '#6b7a94');
      c.mat.color.copy(hit ? new THREE.Color(touch.color) : base);
      setGlow(c.mat, hit, touch.color);
      c.edge.material = hit ? litLine : kit.line;
      setText(c, row.top, row.sub, true);
    });
    setText(pcHead, props.slots.length ? `${props.slots.length}` : '0', '', false);

    // Page cache slots, in the order the blocks were cached.
    slotCells.forEach((c, i) => {
      const s = props.slots[i];
      const hit = !!s && touch.block === s.b && touch.flow !== null;
      if (!s) {
        c.mat.color.copy(freeCol);
        setGlow(c.mat, false, '#000000');
        c.edge.material = kit.faint;
        setText(c, '', '', false);
        return;
      }
      // A dirty copy (newer than the disk) is tinted orange until it is written back.
      c.mat.color.set(s.color);
      if (s.dirty) c.mat.color.lerp(new THREE.Color(DIRTY[theme]), 0.45);
      setGlow(c.mat, hit, hit ? flowCol : '#000000');
      c.edge.material = hit ? litLine : kit.line;
      setText(c, s.top, s.sub, true);
    });

    // USB controller and stick.
    if (hasUsb) {
      usbMat.color.set(usbOn ? flowCol : '#1d2027');
      setGlow(usbMat, usbOn, flowCol);
      (stickGroup.userData.led as THREE.MeshBasicMaterial).color.set(usbOn ? '#22c55e' : '#3a3f4a');
      usbWire.color.set(layers.flow && usbOn ? flowCol : stage.dark ? '#c08a4c' : '#a8743c');
      (props.usbTiles ?? []).forEach((t, b) => {
        const c = usbCells[b];
        if (!c) return;
        const hit = usbOn && usbHit === b;
        if (t.free) c.mat.color.copy(freeCol);
        else c.mat.color.set(t.color);
        setGlow(c.mat, hit, flowCol);
        c.edge.material = hit ? litLine : t.free ? kit.faint : kit.line;
        setText(c, t.top, t.sub, !t.free);
      });
    }

    // Disk blocks.
    props.tiles.forEach((t, b) => {
      const c = tileCells[b];
      const hit = ssdOn && touch.block === b && touch.flow !== null;
      if (t.free) c.mat.color.copy(freeCol);
      else c.mat.color.set(t.color);
      setGlow(c.mat, hit, flowCol);
      c.edge.material = hit ? litLine : t.free ? kit.faint : kit.line;
      setText(c, t.top, t.sub, !t.free);
    });

    // Wires.
    const busOn = layers.flow && ramOn;
    busLit.color.set(flowCol);
    litLine.color.set(flowCol);
    ringLit.color.set(flowCol);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = layers.flow && ssdOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    if (!ioOn && ramOn) {
      busy.add('core');
      busy.add('regs');
    }
    if (ramOn) {
      busy.add('ram');
      busy.add('bus');
      busy.add('imc');
      busy.add(touch.row ? 'kmem' : 'pcache');
    }
    if (props.ssdBusy) busy.add('ssd');
    if (ssdOn) {
      busy.add('ssd');
      busy.add('pcie');
      busy.add('io');
      busy.add('disk');
      busy.add('pcache');
    }
    if (usbOn) {
      busy.add('usb');
      busy.add('stick');
      busy.add('usbdisk');
      busy.add('io');
      busy.add('pcache');
    }
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(flowCol);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    const si = touch.block !== null ? props.slots.findIndex((s) => s?.b === touch.block) : -1;
    const slotTop = si >= 0 ? slotPos(si).setY(PLATE_Y + 0.2) : null;
    const usbTile = (b: number) => uTilePos(b).setZ(uTilePos(b).z + U_D_TOP).setY(DY + 0.25);
    const tileTop = touch.block !== null ? (usbOn && !copying ? usbTile(touch.block) : tilePos(touch.block).setY(DY + 0.25)) : null;
    const otherTop = copying && usbHit !== null ? usbTile(usbHit) : null;
    // USB: tile → stick → port → board trace → controller → lanes to the CPU's I/O side → ring → RAM.
    const usbToRam = (at: THREE.Vector3) => [stickTop, portTop, usbTop, usbBend, usbCpu, ...M.paths.ssdToRam(at).slice(3)];
    const rowIdx = touch.row ? props.rows.findIndex((r) => r.id === touch.row) : -1;
    let path: THREE.Vector3[] | null = null;
    const toRam = usbOn ? usbToRam : M.paths.ssdToRam;
    if (touch.flow === 'copyOut' && slotTop && tileTop && otherTop) path = [tileTop, ...M.paths.ssdToRam(slotTop), ...usbToRam(slotTop).reverse(), otherTop];
    else if (touch.flow === 'copyIn' && slotTop && tileTop && otherTop) path = [otherTop, ...usbToRam(slotTop), ...M.paths.ssdToRam(slotTop).reverse(), tileTop];
    else if (touch.flow === 'diskRead' && slotTop && tileTop) path = [tileTop, ...toRam(slotTop)];
    else if (touch.flow === 'diskWrite' && slotTop && tileTop) path = [...toRam(slotTop)].reverse().concat([tileTop]);
    else if (touch.flow === 'directRead' && tileTop && rowIdx >= 0) path = [tileTop, ...M.paths.ssdToRam(new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, rowZ(rowIdx)))];
    else if (touch.flow === 'copyUser' && slotTop && rowIdx >= 0) path = [...M.paths.coreToRam(slotTop).reverse(), ...M.paths.coreToRam(new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, rowZ(rowIdx)))];
    else if (touch.flow === 'cacheHit' && slotTop) path = M.paths.coreToRam(slotTop).reverse();
    else if (touch.flow === 'dirty' && slotTop) path = M.paths.coreToRam(slotTop);
    else if (rowIdx >= 0) path = M.paths.coreToRam(new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, rowZ(rowIdx)));
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  // ---- Callouts ---------------------------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as FsPartId) {
      case 'kmem':
        return new THREE.Vector3(memC().x - (MW + 0.4) / 2 + 0.2, PLATE_Y, memZ0());
      case 'pcache':
        return new THREE.Vector3(memC().x - MW / 2, PLATE_Y + 0.1, pcZ0() + PC_HEAD + SD);
      case 'disk':
        return new THREE.Vector3(BOARD.x - DISK_W / 2, DY + 0.1, DISK_Z0 + DISK_D / 2);
      case 'usb':
        return USB_C.clone().setY(0.3);
      case 'stick':
        return new THREE.Vector3(USB_C.x + 0.45, 0.5, STICK.z);
      case 'usbdisk':
        return new THREE.Vector3(U_X0 + UW, DY + 0.1, U_Z0 + U_D_TOP + 0.2);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    const C = memC();
    for (const x of [-(MW + 0.4) / 2, (MW + 0.4) / 2]) for (const z of [-memD / 2, memD / 2]) pts.push(new THREE.Vector3(C.x + x, PLATE_Y, C.z + z));
    pts.push(new THREE.Vector3(BOARD.x - DISK_W / 2, DY, DISK_Z0 + DISK_D + 0.3), new THREE.Vector3(BOARD.x + DISK_W / 2, DY, DISK_Z0 + DISK_D + 0.3));
    if (hasUsb) pts.push(new THREE.Vector3(U_X0 - 0.3, DY, U_Z0 + U_D_TOP - 0.3), new THREE.Vector3(U_X0 + UW + 0.3, DY, U_Z0 + U_D_TOP - 0.3), STICK.clone().setZ(STICK.z - 1.2).setX(USB_C.x + 0.6));
    return pts;
  };

  stage.finalize([...M.dynamic], [kmem, pcache, disk, spreader, ...(hasUsb ? [usbGroup, stickGroup, usbDisk] : [])]);

  return {
    update,
    dispose: () => {
      M.dispose();
      plateMat.dispose();
      for (const c of cells) {
        const tm = c.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        c.mat.dispose();
      }
    },
  };
}
