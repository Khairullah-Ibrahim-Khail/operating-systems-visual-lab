import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, RAM_LEN, RAM_X, SSD_C, buildPcMachine, unitOf, type PcPart } from './pcMachine';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * Threads of one process interleaving on one CPU core. Left of the board, enlarged: the RAM that
 * matters here, one row per shared variable, lock word, semaphore, condition, buffer, and one
 * kernel row with the wait queues. In front of the board: every thread as a card in one of four
 * lanes (ready, inside the critical section, sleeping in the kernel, finished). The core takes the
 * colour of the thread that executes the step; the moving data goes to the row that the instruction
 * really touches (a load comes from RAM, an atomic instruction holds the line in the L1 data cache,
 * a blocking call goes to the kernel's wait queue). Everything comes from the engine step.
 */
export type SyncPartId = PcPart | 'mem' | 'kq' | 'threads' | 'cs';

export type SyncFlow = 'read' | 'write' | 'atomic' | 'reg' | 'sleep' | 'wake' | null;
export type Lane = 'ready' | 'cs' | 'wait' | 'done';

export interface SyncRow {
  id: string;
  top: string;
  sub: string;
  kind: 'data' | 'lock' | 'kernel';
}

export interface SyncMachineProps {
  /** A key that changes once per step. */
  stepKey: string;
  threads: string[];
  colorOf: (t: string) => string;
  /** The thread that executes this step (the core runs it), or null before the start. */
  runner: string | null;
  laneOf: (t: string) => Lane;
  card: (t: string) => { top: string; sub: string; alert: boolean };
  laneNames: Record<Lane, string>;
  hasCS: boolean;
  /** A thread inside the critical section together with another one. */
  violation: boolean;
  memRows: SyncRow[];
  /** The row this step touches and how. */
  touch: { row: string | null; flow: SyncFlow };
  flowTag?: { out: string } | null;
  callouts: Array<{ id: SyncPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<SyncPartId, string>>; about: Partial<Record<SyncPartId, string>>; busy: string; idle: string };
}

const DATA = { light: '#64748b', dark: '#7f8fb0' };
const LOCK = { light: '#b45309', dark: '#f59e0b' };
const KERN = { light: '#475569', dark: '#a5b4cf' };
const RED = { light: '#dc2626', dark: '#f87171' };

// ---- RAM rows (left of the board) --------------------------------------------------------------------------
const PLATE_Y = 3.2;
const MW = 5.4;
const RD = 1.15;
const ROWG = 0.12;
const memD = (rows: number) => rows * RD + (rows - 1) * ROWG + 0.45;
const memC = () => new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - (MW + 0.4) / 2, PLATE_Y, -0.3);
const rowZ = (r: number, rows: number) => memC().z - memD(rows) / 2 + 0.225 + RD / 2 + r * (RD + ROWG);

// ---- Lanes (in front of the board) -------------------------------------------------------------------------
const TY = 0.55;
const CW = 3.2;
const CD = 1.25;
const GAP = 0.25;
const LW = CW + 0.5;
const HEAD = 0.85;
const LANE_Z0 = SSD_C.z + 2.4;
const laneD = (n: number) => HEAD + n * (CD + GAP) + 0.3;

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3.2, 1.2, 2.6), home: new THREE.Vector3(-0.5, 21, 26) };
const PLAN_TARGET = new THREE.Vector3(-3, 0, 2.2);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 195, 0.08)) };

export function SyncPc3D(props: SyncMachineProps) {
  const callouts = props.callouts.filter((c) => (c.id !== 'spreader' || props.layers.spreader) && (c.id !== 'cs' || props.hasCS));
  return (
    <LabStageView
      scene={props}
      build={buildSyncScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`${props.threads.join(',')}|${props.memRows.map((r) => r.id).join(',')}|${props.hasCS}`}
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
type Card = Cell & { pos: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3 };

function buildSyncScene(stage: LabStage, get: () => SyncMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const first = get();
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: first.layers.spreader, litColor: KERN[theme] });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const white = new THREE.Color('#ffffff');
  const grey = new THREE.Color(stage.dark ? '#3a4152' : '#cfd5df');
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
    const ink = light ? '#ffffff' : '#1e2a4a';
    tm.map = c.wide > 3.2 ? rowLabelTexture(top, sub, ink, c.wide) : labelTexture(top, sub, ink, true);
    tm.needsUpdate = true;
  };

  // ---- RAM rows ----------------------------------------------------------------------------------------------
  const memGroup = new THREE.Group();
  memGroup.userData.part = 'mem';
  scene.add(memGroup);
  const kqGroup = new THREE.Group();
  kqGroup.userData.part = 'kq';
  scene.add(kqGroup);
  const rows = first.memRows.length;
  {
    const C = memC();
    const plate = box(kit, MW + 0.4, 0.06, memD(rows), { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(C).setY(PLATE_Y - 0.06);
    memGroup.add(plate);
    for (const cz of [-memD(rows) / 2, memD(rows) / 2]) {
      const g = polyline([new THREE.Vector3(C.x + (MW + 0.4) / 2, PLATE_Y - 0.06, C.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      memGroup.add(g);
    }
  }
  const memCells = first.memRows.map((r, i) => makeCell(r.kind === 'kernel' ? kqGroup : memGroup, MW, RD, new THREE.Vector3(memC().x, PLATE_Y, rowZ(i, rows))));

  // ---- Lanes and thread cards ----------------------------------------------------------------------------------
  const lanes: Lane[] = first.hasCS ? ['ready', 'cs', 'wait', 'done'] : ['ready', 'wait', 'done'];
  const nT = first.threads.length;
  const LD = laneD(nT);
  const laneX = (i: number) => BOARD.x + (i - (lanes.length - 1) / 2) * (LW + 0.35);
  const front = new THREE.Group();
  front.userData.part = 'threads';
  scene.add(front);
  {
    const plate = box(kit, lanes.length * (LW + 0.35) + 0.4, 0.05, LD + 0.4, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(BOARD.x, TY - 0.08, LANE_Z0 + LD / 2);
    front.add(plate);
  }
  const laneMats: Partial<Record<Lane, THREE.MeshLambertMaterial>> = {};
  const laneHeads: Partial<Record<Lane, Cell>> = {};
  lanes.forEach((l, i) => {
    const g = new THREE.Group();
    if (l === 'cs') g.userData.part = 'cs';
    if (l === 'wait') g.userData.part = 'kq';
    front.add(g);
    const m = new THREE.MeshLambertMaterial({ color: stage.dark ? '#24304d' : '#e4eaf5', transparent: true, opacity: 0.9 });
    const b = box(kit, LW, 0.04, LD, { mat: m, lineMat: kit.faint });
    b.position.set(laneX(i), TY - 0.03, LANE_Z0 + LD / 2);
    g.add(b);
    laneMats[l] = m;
    laneHeads[l] = makeCell(g, LW - 0.2, HEAD - 0.15, new THREE.Vector3(laneX(i), TY, LANE_Z0 + HEAD / 2 + 0.05), 0.05);
  });
  const slotAt = (lane: Lane, slot: number) => new THREE.Vector3(laneX(lanes.indexOf(lane)), TY + 0.04, LANE_Z0 + HEAD + 0.15 + CD / 2 + slot * (CD + GAP));
  const cards = new Map<string, Card>();
  first.threads.forEach((t) => {
    const at = slotAt('ready', first.threads.indexOf(t));
    const cell = makeCell(front, CW, CD, at);
    cards.set(t, { ...cell, pos: at.clone(), from: at.clone(), to: at.clone() });
  });

  // ---- Apply one step -------------------------------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, touch, runner } = props;
    const color = touch.flow === 'sleep' || touch.flow === 'wake' ? KERN[theme] : touch.flow === 'atomic' ? LOCK[theme] : runner ? props.colorOf(runner) : KERN[theme];
    const atomic = touch.flow === 'atomic';

    // The core runs the thread of this step; an atomic instruction holds its line in the L1 data cache.
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      if (unit === 'core' || unit === 'regs') {
        const c = runner ? props.colorOf(runner) : null;
        m.color.set(c ?? (unit === 'core' ? '#2a2f3a' : BLOCK_BASE.regs));
        setGlow(m, !!c, c ?? '#000000');
      } else {
        const on = (unit === 'l1d' && (atomic || touch.flow === 'read' || touch.flow === 'write')) || (unit === 'imc' && !!touch.row && touch.flow !== 'reg');
        const c = unit === 'l1d' && atomic ? LOCK[theme] : color;
        m.color.set(on ? c : BLOCK_BASE[unit]);
        setGlow(m, on, c);
      }
    }
    const ramOn = !!touch.row && touch.flow !== 'reg';
    M.ramGlow.target = ramOn ? 0.45 : 0;
    M.ramGlow.m.color.set(color);
    M.ssdGlow.target = 0;

    // RAM rows.
    props.memRows.forEach((row, i) => {
      const c = memCells[i];
      const base = new THREE.Color(row.kind === 'lock' ? LOCK[theme] : row.kind === 'kernel' ? KERN[theme] : DATA[theme]);
      const hit = touch.row === row.id;
      c.mat.color.copy(hit ? (atomic ? new THREE.Color(LOCK[theme]) : base) : base.clone().lerp(white, 0.35));
      setGlow(c.mat, hit, hit ? color : '#000000');
      c.edge.material = hit ? litLine : kit.line;
      setText(c, row.top, row.sub, true);
    });

    // Lanes and cards: each card slides to its lane; inside a lane the order of the thread list is kept.
    const count: Record<Lane, number> = { ready: 0, cs: 0, wait: 0, done: 0 };
    props.threads.forEach((t) => {
      const card = cards.get(t)!;
      const lane = props.laneOf(t);
      const to = slotAt(lanes.includes(lane) ? lane : 'ready', count[lane]++);
      if (!to.equals(card.to)) {
        card.from.copy(card.pos);
        card.to.copy(to);
      }
      const base = new THREE.Color(props.colorOf(t));
      const shade = lane === 'done' ? grey : lane === 'wait' ? base.clone().lerp(white, 0.55) : base;
      card.mat.color.copy(shade);
      setGlow(card.mat, runner === t, base.getStyle());
      const l = props.card(t);
      card.edge.material = runner === t || l.alert ? litLine : kit.line;
      setText(card, l.top, l.sub, lane !== 'done' && lane !== 'wait');
    });
    lanes.forEach((l) => {
      const m = laneMats[l]!;
      const bad = l === 'cs' && props.violation;
      m.color.set(bad ? RED[theme] : l === 'cs' && count.cs ? (stage.dark ? '#3a3320' : '#fdf1d8') : stage.dark ? '#24304d' : '#e4eaf5');
      setGlow(m, bad, RED[theme]);
      setText(laneHeads[l]!, props.laneNames[l], '', false);
    });

    // Wires.
    const busOn = layers.flow && ramOn;
    busLit.color.set(color);
    litLine.color.set(props.violation ? RED[theme] : color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = traceMat;
    for (const r of ringParts) r.material = busOn ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    if (runner) {
      busy.add('core');
      busy.add('regs');
      busy.add('threads');
    }
    if (atomic || touch.flow === 'read' || touch.flow === 'write') busy.add('l1d');
    if (ramOn) {
      busy.add('ram');
      busy.add('bus');
      busy.add('imc');
      busy.add(touch.flow === 'sleep' || touch.flow === 'wake' ? 'kq' : 'mem');
    }
    if (count.cs) busy.add('cs');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    const r = touch.row ? props.memRows.findIndex((x) => x.id === touch.row) : -1;
    const rowTop = new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, r >= 0 ? rowZ(r, rows) : 0);
    let path: THREE.Vector3[] | null = null;
    if (touch.flow === 'reg') path = [M.paths.P.core, M.paths.P.regs];
    else if (r >= 0 && touch.flow) {
      const out = M.paths.coreToRam(rowTop);
      path = touch.flow === 'read' || touch.flow === 'wake' ? out.reverse() : out;
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  // ---- Per frame: cards slide to their lane ----------------------------------------------------------------------
  stage.onFrame = ({ ease }) => {
    for (const c of cards.values()) {
      c.pos.copy(c.from).lerp(c.to, ease);
      c.group.position.copy(c.pos);
    }
  };

  // ---- Callouts ---------------------------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as SyncPartId) {
      case 'mem':
        return new THREE.Vector3(memC().x - (MW + 0.4) / 2 + 0.2, PLATE_Y, memC().z - memD(rows) / 2 + 0.2);
      case 'kq': {
        const k = first.memRows.findIndex((x) => x.kind === 'kernel');
        return new THREE.Vector3(memC().x - MW / 2, PLATE_Y + 0.1, rowZ(Math.max(0, k), rows));
      }
      case 'threads':
        return new THREE.Vector3(laneX(0) - LW / 2, TY + 0.1, LANE_Z0 + HEAD / 2);
      case 'cs':
        return new THREE.Vector3(laneX(lanes.indexOf('cs')) + LW / 2, TY + 0.1, LANE_Z0 + LD - 0.3);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    const C = memC();
    const d = memD(rows);
    for (const x of [-(MW + 0.4) / 2, (MW + 0.4) / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(C.x + x, PLATE_Y, C.z + z));
    const half = (lanes.length * (LW + 0.35)) / 2;
    pts.push(new THREE.Vector3(BOARD.x - half, TY, LANE_Z0 + LD + 0.2), new THREE.Vector3(BOARD.x + half, TY, LANE_Z0 + LD + 0.2));
    return pts;
  };

  stage.finalize([...M.dynamic], [memGroup, kqGroup, front, spreader]);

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
      Object.values(laneMats).forEach((m) => m?.dispose());
    },
  };
}
