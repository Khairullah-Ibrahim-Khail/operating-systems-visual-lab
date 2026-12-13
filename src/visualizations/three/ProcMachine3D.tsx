import * as THREE from 'three';
import type { PStep, Proc } from '@/simulations/process/engine';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, type BlockId, type PcPart } from './pcMachine';

/**
 * The process lab's machine. Left of the board, enlarged, each process's address space in RAM
 * (code, data, heap, stack). In front of the board, the process tree: one card per process, parent
 * on the left, children to its right. The core takes the colour of the process it runs. Every change
 * comes from the engine step: a fork adds a card and a copy of the address space, exec reloads the
 * code from the SSD, exit frees the memory and leaves only the kernel's record (zombie / object).
 */
export type ProcPartId = PcPart | 'mem' | 'tree';
export type Region = 'text' | 'data' | 'heap' | 'stack';
export const REGIONS: Region[] = ['text', 'data', 'heap', 'stack'];

export interface ProcMachineProps {
  step: PStep;
  /** Memory row of every process in the whole run (stable, so nothing jumps). */
  rowOf: Record<number, number>;
  rows: number;
  /** Tree position of every process at this step: generation (left → right) and slot (back → front). */
  treeOf: (s: PStep) => Map<number, { g: number; k: number }>;
  /** Largest generation and slot over the whole run (fixed plate size). */
  treeDims: { gens: number; slots: number };
  colorOf: (pid: number) => string;
  /** Is this process finished (zombie, exited, or a Windows object kept by a handle)? */
  ended: (p: Proc) => boolean;
  suspended: (p: Proc) => boolean;
  cardLabel: (s: PStep, p: Proc) => { top: string; sub: string };
  /** Text of a memory row: the process id, and below it the program or what is left of it. */
  rowLabel: (s: PStep, p: Proc | null, pid: number) => { top: string; sub: string };
  /** Names of the four regions, drawn on the bands of a live process's memory. */
  regionNames: Record<Region, string>;
  /** Text on the dashed tree edge of a re-parented or parentless process. */
  staleText: (ppid: number) => string;
  flowTag?: (s: PStep) => { out: string; back?: string } | null;
  callouts: Array<{ id: ProcPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<ProcPartId, string>>; about: Partial<Record<ProcPartId, string>>; busy: string; idle: string };
}

const KERNEL = { light: '#475569', dark: '#a5b4cf' };
const DISK = { light: '#dc2626', dark: '#f87171' };

// ---- Memory plate (left of the board) ----------------------------------------------------------
const PLATE_Y = 3.2;
const MW = 6.4; // one row: the id on the left, the four regions on the right
const RD = 1.3; // row depth
const ROWG = 0.16;
const memW = MW + 0.4;
const memD = (rows: number) => rows * RD + (rows - 1) * ROWG + 0.45;
const memCentre = () => new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - memW / 2, PLATE_Y, -0.3);
const rowZ = (r: number, rows: number) => memCentre().z - memD(rows) / 2 + 0.225 + RD / 2 + r * (RD + ROWG);
const rowX = () => memCentre().x;

// ---- Process tree (in front of the board) --------------------------------------------------------
const TREE_Y = 0.55;
const CW = 3.6;
const CD = 1.5;
const DX = 4.6;
const DZ = 1.85;
const treeZ0 = SSD_C.z + 2.7;
/** Room on the left for the dashed "parent exited" stub of a process whose parent is gone. */
const STUB = 1.3;
const treeW = (gens: number) => STUB + CW + (gens - 1) * DX + 0.5;
const treeD = (slots: number) => CD + (slots - 1) * DZ + 0.5;
const cardPos = (g: number, k: number, dims: { gens: number }) => new THREE.Vector3(BOARD.x - treeW(dims.gens) / 2 + 0.25 + STUB + CW / 2 + g * DX, TREE_Y, treeZ0 + CD / 2 + 0.25 + k * DZ);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3.2, 1.2, 2.0), home: new THREE.Vector3(-0.5, 21, 25) };
const PLAN_TARGET = new THREE.Vector3(-3, 0, 1.5);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 185, 0.08)) };

/** Two lines of text for a card or a cell, sized for a wide tile. */
export function labelTexture(top: string, sub: string, ink: string, wide: boolean) {
  const c = document.createElement('canvas');
  c.width = wide ? 512 : 256;
  c.height = wide ? 210 : 172;
  const g = c.getContext('2d')!;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fit = (text: string, size: number, weight: number, y: number) => {
    let s = size;
    do {
      g.font = `${weight} ${s}px ui-monospace, Consolas, monospace`;
      s -= 2;
    } while (g.measureText(text).width > c.width - 24 && s > 18);
    g.fillText(text, c.width / 2, y);
  };
  fit(top, wide ? 74 : 62, 800, wide ? 68 : 56);
  fit(sub, wide ? 56 : 46, 650, wide ? 152 : 126);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * One line of text for a long, thin row (aspect about 6:1), so the letters are not stretched: the
 * name on the left in bold, the value on the right. With no value the name is centred.
 */
export function rowLabelTexture(top: string, sub: string, ink: string, aspect = 6.3) {
  const c = document.createElement('canvas');
  c.height = 160;
  c.width = Math.round(160 * aspect);
  const g = c.getContext('2d')!;
  g.fillStyle = ink;
  g.textBaseline = 'middle';
  const font = (size: number, weight: number) => `${weight} ${size}px ui-monospace, Consolas, monospace`;
  let size = 92;
  const fits = () => {
    g.font = font(size, 800);
    const a = g.measureText(top).width;
    g.font = font(size - 8, 650);
    const b = sub ? g.measureText(sub).width : 0;
    return a + b + (sub ? 60 : 0) <= c.width - 48;
  };
  while (!fits() && size > 40) size -= 4;
  g.font = font(size, 800);
  if (!sub) {
    g.textAlign = 'center';
    g.fillText(top, c.width / 2, 84);
  } else {
    g.textAlign = 'left';
    g.fillText(top, 24, 84);
    g.font = font(size - 8, 650);
    g.textAlign = 'right';
    g.fillText(sub, c.width - 24, 84);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type RowMode = 'live' | 'swap' | 'ended' | 'free';

/** A memory row: the id and program on the left, the four regions as bands on the right. */
function rowTexture(top: string, sub: string, mode: RowMode, color: string, names: Record<Region, string>, dark: boolean) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 130;
  const g = c.getContext('2d')!;
  const split = mode === 'live' || mode === 'swap' ? 250 : 640;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = mode === 'live' || (mode === 'ended' && dark) ? '#ffffff' : '#1e2a4a';
  const fit = (text: string, size: number, weight: number, y: number, w: number) => {
    let s = size;
    do {
      g.font = `${weight} ${s}px ui-monospace, Consolas, monospace`;
      s -= 2;
    } while (g.measureText(text).width > w - 20 && s > 16);
    g.fillText(text, w / 2, y);
  };
  fit(top, 64, 800, 44, split);
  fit(sub, 42, 650, 100, split);
  if (split < 640) {
    const bw = (640 - split - 10) / REGIONS.length;
    REGIONS.forEach((r, i) => {
      const x = split + i * bw;
      const base = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), mode === 'swap' ? 0.7 : 0.08 + i * 0.14);
      g.fillStyle = base.getStyle();
      g.fillRect(x + 4, 10, bw - 8, 110);
      g.fillStyle = mode === 'swap' || i >= 2 ? '#1e2a4a' : '#ffffff';
      g.save();
      g.translate(x + bw / 2, 65);
      g.font = '700 30px ui-monospace, Consolas, monospace';
      g.fillText(names[r], 0, 0);
      g.restore();
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function ProcMachine3D(props: ProcMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildProcScene}
      updateDeps={[props.step, props.rows, props.treeDims.gens, props.treeDims.slots]}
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

type Cell = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments; group: THREE.Object3D };

function buildProcScene(stage: LabStage, get: () => ProcMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: KERNEL[theme] });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const white = new THREE.Color('#ffffff');
  const grey = new THREE.Color(stage.dark ? '#3a4152' : '#cfd5df');

  const setText = (cell: Cell, top: string, sub: string, dark: boolean, wide: boolean) => {
    const key = `${top}|${sub}|${dark}|${theme}`;
    if (key === cell.key) return;
    cell.key = key;
    const tm = cell.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    tm.map = labelTexture(top, sub, dark ? '#ffffff' : '#1e2a4a', wide);
    tm.needsUpdate = true;
  };
  const makeCell = (parent: THREE.Object3D, w: number, h: number, d: number, at: THREE.Vector3): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, h, d, { mat });
    b.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, d * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    // box() puts its base at y = 0, so the top face is at y = h.
    top.position.set(0, h + 0.012, 0);
    b.add(top);
    parent.add(b);
    return { mat, top, key: '', edge: b.userData.edges, group: b };
  };
  const disposeCell = (c: Cell) => {
    const tm = c.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    tm.dispose();
    c.top.geometry.dispose();
    c.mat.dispose();
  };

  // ---- Memory plate: one row per process ----------------------------------------------------------
  const memGroup = new THREE.Group();
  memGroup.userData.part = 'mem';
  scene.add(memGroup);
  let rowsBuilt = 0;
  const rowCells: Cell[] = [];
  const buildMem = () => {
    rowCells.forEach(disposeCell);
    rowCells.length = 0;
    memGroup.clear();
    const rows = get().rows;
    rowsBuilt = rows;
    const C = memCentre();
    const plate = box(kit, memW, 0.06, memD(rows), { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(C).setY(PLATE_Y - 0.06);
    memGroup.add(plate);
    for (const cz of [-memD(rows) / 2, memD(rows) / 2]) {
      const g = polyline([new THREE.Vector3(C.x + memW / 2, PLATE_Y - 0.06, C.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      memGroup.add(g);
    }
    for (let r = 0; r < rows; r++) rowCells.push(makeCell(memGroup, MW, 0.12, RD, new THREE.Vector3(rowX(), PLATE_Y, rowZ(r, rows))));
  };

  // ---- Process tree: a card per process, created when the process appears ---------------------------
  const treeGroup = new THREE.Group();
  treeGroup.userData.part = 'tree';
  scene.add(treeGroup);
  let treePlate: THREE.Object3D | null = null;
  let dimsBuilt = '';
  const buildTreePlate = () => {
    const d = get().treeDims;
    dimsBuilt = `${d.gens}x${d.slots}`;
    if (treePlate) treeGroup.remove(treePlate);
    treePlate = box(kit, treeW(d.gens), 0.05, treeD(d.slots), { mat: plateMat, lineMat: kit.faint });
    treePlate.position.set(BOARD.x, TREE_Y - 0.08, treeZ0 + treeD(d.slots) / 2);
    treeGroup.add(treePlate);
  };
  type Card = Cell & { pos: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; seen: boolean };
  const cards = new Map<number, Card>();
  const edgeGroup = new THREE.Group();
  treeGroup.add(edgeGroup);
  const edgeMat = new THREE.LineBasicMaterial({ color: stage.dark ? '#8fa3c8' : '#5b6b8c' });
  const edgeLit = new THREE.LineBasicMaterial({ color: '#2563eb' });
  const edgeStale = new THREE.LineDashedMaterial({ color: stage.dark ? '#8fa3c8' : '#5b6b8c', dashSize: 0.22, gapSize: 0.16 });
  const staleTexts: THREE.Mesh[] = [];

  // ---- Apply one engine step ----------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const props = get();
    const { step: s, layers } = props;
    if (props.rows !== rowsBuilt) {
      buildMem();
      stage.requestFit();
    }
    if (`${props.treeDims.gens}x${props.treeDims.slots}` !== dimsBuilt) {
      buildTreePlate();
      stage.requestFit();
    }
    const k = s.kind;
    const color = k === 'swapOut' || k === 'swapIn' || k === 'exec' || k === 'create' || k === 'block' || k === 'wake' ? DISK[theme] : props.colorOf(s.pid);
    const runColor = s.running === null ? null : props.colorOf(s.running);

    // ---- The CPU: the core in the running process's colour; registers on a switch or a trap.
    const lit = new Set<BlockId>();
    if (s.running !== null || ['fork', 'exec', 'create', 'exit', 'wait', 'closeHandle'].includes(k)) lit.add('core');
    if (k === 'dispatch' || k === 'timeout' || k === 'wait' || k === 'sleep' || k === 'block') lit.add('regs');
    if (['fork', 'exec', 'create', 'exit', 'reap', 'waitReap', 'freed', 'swapIn', 'swapOut', 'admit'].includes(k)) lit.add('imc');
    if (k === 'fork' || k === 'exec' || k === 'create') lit.add('mmu');
    if (['exec', 'create', 'swapIn', 'swapOut', 'block', 'wake'].includes(k)) lit.add('io');
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      const c = id === 'core' && runColor ? runColor : color;
      m.color.set(on ? c : id === 'core' && s.running === null ? '#2a2f3a' : BLOCK_BASE[id]);
      setGlow(m, on, c);
    }
    const ssdOn = ['exec', 'create', 'swapIn', 'swapOut', 'block', 'wake'].includes(k) && !(k === 'wake' && s.data.handle);
    M.ssdGlow.target = ssdOn ? 0.75 : 0;
    M.ssdGlow.m.color.set(DISK[theme]);
    const ramOn = lit.has('imc');
    M.ramGlow.target = ramOn ? 0.6 : 0;
    M.ramGlow.m.color.set(color);
    setGlow(rk.m.nandTop, ssdOn, DISK[theme]);

    // ---- Memory rows.
    const byPid = new Map(s.procs.map((p) => [p.pid, p]));
    const pidOfRow = new Map(Object.entries(props.rowOf).map(([pid, r]) => [r, Number(pid)]));
    rowCells.forEach((cell, r) => {
      const pid = pidOfRow.get(r);
      const p = pid === undefined ? null : (byPid.get(pid) ?? null);
      const c = pid === undefined ? '#94a3b8' : props.colorOf(pid);
      const mode: RowMode = !p ? 'free' : props.ended(p) ? 'ended' : props.suspended(p) ? 'swap' : 'live';
      const active = p?.pid === s.pid && ramOn;
      cell.mat.color.copy(mode === 'live' ? new THREE.Color(c) : mode === 'ended' ? grey : white);
      setGlow(cell.mat, active, color);
      cell.edge.material = active ? litLine : kit.line;
      const rl = props.rowLabel(s, p, pid ?? -1);
      const key = `${rl.top}|${rl.sub}|${mode}|${c}|${theme}`;
      if (key !== cell.key) {
        cell.key = key;
        const tm = cell.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = rowTexture(rl.top, rl.sub, mode, c, props.regionNames, stage.dark);
        tm.needsUpdate = true;
      }
    });

    // ---- Tree cards.
    const pos = props.treeOf(s);
    const dims = props.treeDims;
    for (const [pid, c] of cards)
      if (!byPid.has(pid)) {
        treeGroup.remove(c.group);
        disposeCell(c);
        cards.delete(pid);
      }
    for (const p of s.procs) {
      const at = pos.get(p.pid);
      if (!at) continue;
      const to = cardPos(at.g, at.k, dims);
      let card = cards.get(p.pid);
      if (!card) {
        // A new process grows out of its parent's card.
        const parent = cards.get(p.ppid);
        const from = parent ? parent.pos.clone() : to.clone();
        const cell = makeCell(treeGroup, CW, 0.14, CD, from);
        card = { ...cell, pos: from.clone(), from: from.clone(), to: to.clone(), seen: false };
        cards.set(p.pid, card);
      }
      card.from.copy(card.pos);
      card.to.copy(to);
      const ended = props.ended(p);
      const base = new THREE.Color(props.colorOf(p.pid));
      const shade = ended ? grey : props.suspended(p) ? base.clone().lerp(grey, 0.65) : p.state === 'waiting' || p.state === 'new' ? base.clone().lerp(white, 0.55) : base;
      card.mat.color.copy(shade);
      setGlow(card.mat, p.state === 'running' || p.pid === s.pid, p.pid === s.pid ? color : base.getStyle());
      card.edge.material = p.pid === s.pid ? litLine : kit.line;
      const lab = props.cardLabel(s, p);
      setText(card, lab.top, lab.sub, !ended && (p.state === 'running' || p.state === 'ready'), true);
    }
    // Edges parent → child; a missing parent (exited, or never shown) gets a short dashed stub.
    edgeGroup.children.forEach((c) => (c as THREE.Line).geometry.dispose());
    edgeGroup.clear();
    staleTexts.forEach((m) => {
      (m.material as THREE.MeshBasicMaterial).map?.dispose();
      (m.material as THREE.MeshBasicMaterial).dispose();
      m.geometry.dispose();
    });
    staleTexts.length = 0;
    const y = TREE_Y + 0.02;
    for (const p of s.procs) {
      const at = pos.get(p.pid);
      if (!at) continue;
      const c = cardPos(at.g, at.k, dims);
      const parentAt = pos.get(p.ppid);
      const litEdge = p.pid === s.pid && ['fork', 'create', 'reparent', 'reap', 'waitReap', 'wait'].includes(k);
      if (parentAt && byPid.has(p.ppid)) {
        const a = cardPos(parentAt.g, parentAt.k, dims);
        const mx = (a.x + CW / 2 + c.x - CW / 2) / 2;
        edgeGroup.add(polyline([new THREE.Vector3(a.x + CW / 2, y, a.z), new THREE.Vector3(mx, y, a.z), new THREE.Vector3(mx, y, c.z), new THREE.Vector3(c.x - CW / 2, y, c.z)], litEdge ? edgeLit : edgeMat));
      } else if (p.ppid > 0) {
        // The parent is gone: draw a dashed stub naming it.
        const l = polyline([new THREE.Vector3(c.x - CW / 2 - 0.85, y, c.z), new THREE.Vector3(c.x - CW / 2, y, c.z)], edgeStale);
        l.computeLineDistances();
        edgeGroup.add(l);
        const tex = labelTexture(props.staleText(p.ppid), '', stage.dark ? '#cdd6ea' : '#334155', true);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        m.position.set(c.x - CW / 2 - 0.95, y + 0.01, c.z - 0.42);
        edgeGroup.add(m);
        staleTexts.push(m);
      }
    }

    // ---- Wires.
    const busOn = layers.flow && ramOn;
    const pcieOn = layers.flow && ssdOn;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn || pcieOn ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (ramOn) {
      busy.add('ram');
      busy.add('mem');
    }
    if (busOn) busy.add('bus');
    if (ssdOn) {
      busy.add('ssd');
      busy.add('pcie');
    }
    busy.add('tree');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.op}:${k}:${s.pid}:${s.procs.length}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    const row = props.rowOf[s.pid];
    const rowTop = row === undefined ? null : new THREE.Vector3(rowX() + MW * 0.2, PLATE_Y + 0.2, rowZ(row, props.rows));
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case 'admit':
      case 'fork':
      case 'exit':
      case 'reap':
      case 'waitReap':
      case 'freed':
        path = rowTop ? [P.core, ...M.paths.coreToRam(rowTop).slice(1)] : null;
        break;
      case 'exec':
      case 'create':
      case 'swapIn':
        path = rowTop ? M.paths.ssdToRam(rowTop) : null;
        break;
      case 'swapOut':
        path = rowTop ? [...M.paths.ssdToRam(rowTop)].reverse() : null;
        break;
      case 'dispatch':
      case 'timeout':
      case 'sleep':
      case 'wait':
        path = [P.core, P.regs];
        break;
      case 'block':
        path = M.paths.doorbell();
        break;
      case 'wake':
        path = s.data.handle ? null : M.paths.msix();
        break;
    }
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === 'dispatch' || k === 'timeout') stage.setFocus(die, 0.6);
    else if (k === 'reparent' || k === 'closeHandle' || k === 'wait') {
      const at = pos.get(s.pid);
      stage.setFocus(at ? cardPos(at.g, at.k, dims) : stage.wholeView, at ? 0.8 : 1);
    } else stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, get().flowTag?.(s) ?? null);
  };

  // ---- Callouts ---------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as ProcPartId) {
      case 'mem':
        return new THREE.Vector3(memCentre().x - memW / 2 + 0.2, PLATE_Y, memCentre().z - memD(rowsBuilt) / 2 + 0.2);
      case 'tree': {
        const d = get().treeDims;
        return new THREE.Vector3(BOARD.x - treeW(d.gens) / 2 + 0.2, TREE_Y, treeZ0 + 0.25);
      }
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    const C = memCentre();
    const d = memD(rowsBuilt);
    for (const x of [-memW / 2, memW / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(C.x + x, PLATE_Y, C.z + z));
    const td = get().treeDims;
    for (const x of [-treeW(td.gens) / 2, treeW(td.gens) / 2]) pts.push(new THREE.Vector3(BOARD.x + x, TREE_Y, treeZ0 + treeD(td.slots)));
    return pts;
  };

  // ---- Per frame: cards slide to their place --------------------------------------------------------
  stage.onFrame = ({ ease }) => {
    for (const c of cards.values()) {
      c.pos.copy(c.from).lerp(c.to, ease);
      c.group.position.copy(c.pos);
    }
  };

  buildMem();
  buildTreePlate();
  stage.finalize([...M.dynamic], [memGroup, treeGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      plateMat.dispose();
      rowCells.forEach(disposeCell);
      for (const c of cards.values()) disposeCell(c);
      edgeGroup.children.forEach((c) => (c as THREE.Line).geometry.dispose());
      staleTexts.forEach((m) => {
        (m.material as THREE.MeshBasicMaterial).map?.dispose();
        (m.material as THREE.MeshBasicMaterial).dispose();
        m.geometry.dispose();
      });
      edgeMat.dispose();
      edgeLit.dispose();
      edgeStale.dispose();
    },
  };
}
