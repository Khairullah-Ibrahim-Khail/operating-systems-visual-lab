import * as THREE from 'three';
import type { Model, TEvent, ThreadsStep } from '@/simulations/threads/engine';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, RAM_LEN, RAM_X, SSD_C, buildPcMachine, unitOf, type PcPart } from './pcMachine';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * One process with several threads on a 1-, 2- or 4-core PC. Left of the board, enlarged: the
 * process's single address space (code, data, heap, open files, shared by all threads) and one
 * stack per thread. In front of the board: the user threads (back row) and the kernel threads that
 * carry them (front row), joined by a line for each mapping of the threading model. Each core takes
 * the colour of the thread it runs. Everything comes from the engine tick.
 */
export type ThrPartId = PcPart | 'core0' | 'core1' | 'core2' | 'core3' | 'mem' | 'users' | 'kernels' | 'library' | 'queue';

export interface ThrMachineProps {
  step: ThreadsStep;
  model: Model;
  cores: number;
  threads: string[];
  /** The event this tick is about (it decides the moving data). */
  main: TEvent | null;
  colorOf: (ut: string) => string;
  /** Rows of the address space: the shared parts first, then one stack per thread. */
  memRows: Array<{ id: string; top: string; sub: string; thread: string | null }>;
  utLabel: (ut: string) => { top: string; sub: string };
  ktLabel: (kt: number) => { top: string; sub: string };
  libraryLabel: { top: string; sub: string };
  flowTag?: { out: string } | null;
  callouts: Array<{ id: ThrPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<ThrPartId, string>>; about: Partial<Record<ThrPartId, string>>; busy: string; idle: string };
}

const SHARED = { light: '#64748b', dark: '#7f8fb0' };
const DISK = { light: '#dc2626', dark: '#f87171' };
const KERNEL = { light: '#475569', dark: '#a5b4cf' };

// ---- Address space (left of the board) -------------------------------------------------------------
const PLATE_Y = 3.2;
const MW = 5.4;
const RD = 0.86;
const ROWG = 0.12;
const memD = (rows: number) => rows * RD + (rows - 1) * ROWG + 0.45;
const memC = () => new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - (MW + 0.4) / 2, PLATE_Y, -0.3);
const rowZ = (r: number, rows: number) => memC().z - memD(rows) / 2 + 0.225 + RD / 2 + r * (RD + ROWG);

// ---- Threads (in front of the board) --------------------------------------------------------------
const TY = 0.55;
const CW = 2.7;
const CD = 1.15;
const DX = 3.1;
const UT_Z = SSD_C.z + 3.2;
const KT_Z = UT_Z + 2.4;
const LIB_W = 2.9;
const rowX = (i: number, n: number) => BOARD.x + (i - (n - 1) / 2) * DX;
const frontW = (n: number) => Math.max(n, 1) * DX + LIB_W + 1.2;

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3.2, 1.2, 2.4), home: new THREE.Vector3(-0.5, 21, 26) };
const PLAN_TARGET = new THREE.Vector3(-3, 0, 2);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 190, 0.08)) };

export function ThrMachine3D(props: ThrMachineProps) {
  const callouts = props.callouts.filter((c) => (c.id !== 'spreader' || props.layers.spreader) && (c.id !== 'library' || props.model !== 'one-to-one') && (!/^core\d$/.test(c.id) || Number(c.id.slice(4)) < props.cores));
  return (
    <LabStageView
      scene={props}
      build={buildThrScene}
      updateDeps={[props.step, props.main]}
      key={`${props.cores}|${props.model}|${props.threads.join(',')}`}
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

function buildThrScene(stage: LabStage, get: () => ThrMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const first = get();
  const nC = Math.max(1, Math.min(4, first.cores));
  const multi = nC > 1;
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: first.layers.spreader, litColor: KERNEL[theme], cores: nC });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const white = new THREE.Color('#ffffff');
  const grey = new THREE.Color(stage.dark ? '#3a4152' : '#cfd5df');
  const cells: Cell[] = [];

  const makeCell = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, 0.13, d, { mat });
    b.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, d * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, 0.13 + 0.012, 0);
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

  // ---- Address space ---------------------------------------------------------------------------------
  const memGroup = new THREE.Group();
  memGroup.userData.part = 'mem';
  scene.add(memGroup);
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
  const memCells = first.memRows.map((_, r) => makeCell(memGroup, MW, RD, new THREE.Vector3(memC().x, PLATE_Y, rowZ(r, rows))));

  // ---- User threads, kernel threads, the thread library and the task queue ---------------------------------
  const front = new THREE.Group();
  scene.add(front);
  const nU = first.threads.length;
  const nK = first.model === 'one-to-one' ? nU : first.model === 'many-to-one' ? 1 : Math.max(1, first.step.state.kernels.length);
  {
    const w = frontW(nU);
    const plate = box(kit, w, 0.05, KT_Z - UT_Z + CD + 0.7, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(BOARD.x - LIB_W / 2 - 0.3, TY - 0.08, (UT_Z + KT_Z) / 2);
    front.add(plate);
  }
  const utGroup = new THREE.Group();
  utGroup.userData.part = 'users';
  front.add(utGroup);
  const ktGroup = new THREE.Group();
  ktGroup.userData.part = 'kernels';
  front.add(ktGroup);
  const utAt = (i: number) => new THREE.Vector3(rowX(i, nU), TY, UT_Z);
  const ktAt = (i: number) => new THREE.Vector3(nK === nU ? rowX(i, nU) : rowX(i, nK), TY, KT_Z);
  const utCells = first.threads.map((_, i) => makeCell(utGroup, CW, CD, utAt(i)));
  const ktCells = Array.from({ length: nK }, (_, i) => makeCell(ktGroup, CW, CD, ktAt(i)));
  const libGroup = new THREE.Group();
  libGroup.userData.part = 'library';
  front.add(libGroup);
  const libAt = new THREE.Vector3(rowX(0, nU) - DX / 2 - LIB_W / 2 - 0.3, TY, (UT_Z + KT_Z) / 2);
  const libCell = makeCell(libGroup, LIB_W, KT_Z - UT_Z + CD, libAt);
  libGroup.visible = first.model !== 'one-to-one';
  const queueGroup = new THREE.Group();
  queueGroup.userData.part = 'queue';
  front.add(queueGroup);
  const QW = 0.55;
  const queueAt = (slot: number) => new THREE.Vector3(rowX(nU - 1, nU) + DX / 2 + 0.6 + slot * (QW + 0.1), TY, UT_Z);
  const qMats: THREE.MeshLambertMaterial[] = [];
  const qChips: THREE.Object3D[] = [];
  const maxTasks = first.step.state.taskQueue.length + first.step.state.tasksDone.length + first.step.state.users.filter((u) => u.task !== null).length;
  for (let i = 0; i < maxTasks; i++) {
    const m = new THREE.MeshLambertMaterial({ color: SHARED[theme] });
    const c = box(kit, QW, 0.18, QW, { mat: m });
    c.position.copy(queueAt(i));
    queueGroup.add(c);
    qMats.push(m);
    qChips.push(c);
  }
  const linkGroup = new THREE.Group();
  front.add(linkGroup);
  const linkMat = new THREE.LineBasicMaterial({ color: stage.dark ? '#8fa3c8' : '#5b6b8c' });
  const linkLit = new THREE.LineBasicMaterial({ color: '#2563eb' });

  // ---- Apply one tick ---------------------------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const props = get();
    const { step: s, layers, main } = props;
    const st = s.state;
    const users = new Map(st.users.map((u) => [u.id, u]));
    const color = main?.kind === 'block' || main?.kind === 'wake' ? DISK[theme] : main?.ut ? props.colorOf(main.ut) : KERNEL[theme];

    // Cores: the colour of the user thread each one runs during this tick.
    const coreOf = (id: string) => (multi ? Number(id.slice(4)) : 0);
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      if (unit === 'core') {
        const ut = s.ran[coreOf(id)] ?? null;
        m.color.set(ut ? props.colorOf(ut) : '#2a2f3a');
        setGlow(m, !!ut, ut ? props.colorOf(ut) : '#000000');
      } else {
        const on = (unit === 'imc' && !!main && main.kind !== 'idle') || (unit === 'io' && (main?.kind === 'block' || main?.kind === 'wake'));
        m.color.set(on ? color : BLOCK_BASE[unit]);
        setGlow(m, on, color);
      }
    }
    const ioWait = st.users.some((u) => u.state === 'blocked') && s.events.some((e) => e.kind === 'block' || e.kind === 'wake');
    const ssdBusy = st.users.some((u) => u.state === 'blocked' && u.left > 0) || ioWait;
    M.ssdGlow.target = ssdBusy ? 0.75 : 0;
    M.ssdGlow.m.color.set(DISK[theme]);
    setGlow(rk.m.nandTop, ssdBusy, DISK[theme]);
    const ramOn = s.ran.some(Boolean);
    M.ramGlow.target = ramOn ? 0.45 : 0;
    M.ramGlow.m.color.set(color);

    // Address space rows.
    props.memRows.forEach((row, r) => {
      const c = memCells[r];
      const u = row.thread ? users.get(row.thread) : null;
      const live = !row.thread || (!!u && u.state !== 'new' && u.state !== 'done');
      const base = row.thread ? new THREE.Color(props.colorOf(row.thread)) : new THREE.Color(SHARED[theme]);
      c.mat.color.copy(live ? (u?.state === 'blocked' ? base.clone().lerp(white, 0.55) : base) : white);
      const active = !!row.thread && s.ran.includes(row.thread);
      setGlow(c.mat, active, base.getStyle());
      c.edge.material = active ? litLine : kit.line;
      setText(c, row.top, row.sub, live && u?.state !== 'blocked');
    });

    // User threads.
    props.threads.forEach((id, i) => {
      const u = users.get(id);
      const c = utCells[i];
      const base = new THREE.Color(props.colorOf(id));
      const shade = !u || u.state === 'new' || u.state === 'done' ? grey : u.state === 'blocked' ? base.clone().lerp(white, 0.55) : base;
      c.mat.color.copy(shade);
      setGlow(c.mat, u?.state === 'running', base.getStyle());
      c.edge.material = main?.ut === id ? litLine : kit.line;
      const l = props.utLabel(id);
      setText(c, l.top, l.sub, !!u && (u.state === 'running' || u.state === 'ready'));
    });
    // Kernel threads.
    ktCells.forEach((c, i) => {
      const k = st.kernels[i];
      const ut = k?.ut ?? null;
      const base = ut ? new THREE.Color(props.colorOf(ut)) : grey.clone();
      const shade = !k || k.state === 'idle' ? grey : k.state === 'blocked' ? base.clone().lerp(white, 0.55) : base;
      c.mat.color.copy(shade);
      setGlow(c.mat, k?.state === 'running', base.getStyle());
      c.edge.material = main?.kt === i ? litLine : kit.line;
      const l = props.ktLabel(i);
      setText(c, l.top, l.sub, !!k && (k.state === 'running' || k.state === 'ready'));
    });
    // The library (M:1, M:N): lit when it switches a kernel thread to another user thread.
    const libOn = s.events.some((e) => e.kind === 'switchUser');
    libCell.mat.color.set(libOn ? color : stage.dark ? '#2b3550' : '#e2e8f0');
    setGlow(libCell.mat, libOn, color);
    setText(libCell, props.libraryLabel.top, props.libraryLabel.sub, libOn);
    // Task queue: waiting tasks shared, done tasks faint, taken tasks in the worker's colour.
    const taken = st.users.filter((u) => u.task !== null);
    qChips.forEach((chip, i) => {
      const m = qMats[i];
      const task = i + 1;
      const worker = taken.find((u) => u.task === task);
      chip.visible = true;
      if (worker) m.color.set(props.colorOf(worker.id));
      else if (st.tasksDone.includes(task)) m.color.copy(white);
      else m.color.set(SHARED[theme]);
      setGlow(m, !!worker, worker ? props.colorOf(worker.id) : '#000000');
    });
    // Mapping lines: each user thread to the kernel thread that carries it now.
    linkGroup.children.forEach((l) => (l as THREE.Line).geometry.dispose());
    linkGroup.clear();
    props.threads.forEach((id, i) => {
      const u = users.get(id);
      if (!u || u.kt < 0 || u.kt >= nK || u.state === 'done') return;
      // M:1 and M:N: only the user thread attached right now is really on the kernel thread.
      const attached = props.model === 'one-to-one' || st.kernels[u.kt]?.ut === id;
      const a = utAt(i).setY(TY + 0.15).setZ(UT_Z + CD / 2);
      const b = ktAt(u.kt).setY(TY + 0.15).setZ(KT_Z - CD / 2);
      const mid = (a.z + b.z) / 2;
      const line = polyline([a, new THREE.Vector3(a.x, a.y, mid), new THREE.Vector3(b.x, b.y, mid), b], u.state === 'running' ? linkLit : linkMat);
      line.visible = attached || props.model === 'many-to-one';
      linkGroup.add(line);
    });
    linkLit.color.set(color);

    // Wires.
    const busOn = layers.flow && ramOn;
    const pcieOn = layers.flow && (main?.kind === 'block' || main?.kind === 'wake');
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn || pcieOn ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    s.ran.forEach((u, i) => u && busy.add(multi ? `core${i}` : 'core'));
    if (ramOn) {
      busy.add('ram');
      busy.add('mem');
      busy.add('bus');
    }
    if (ssdBusy) {
      busy.add('ssd');
      busy.add('pcie');
    }
    busy.add('users');
    busy.add('kernels');
    if (libOn) busy.add('library');
    if (taken.length) busy.add('queue');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.t}:${main?.kind ?? ''}:${main?.ut ?? ''}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    const core = Math.max(0, Math.min(nC - 1, main?.core ?? s.ran.findIndex((x) => x === main?.ut)));
    const stackRow = main?.ut ? props.memRows.findIndex((r) => r.thread === main.ut) : -1;
    const heapRow = props.memRows.findIndex((r) => r.id === 'heap');
    const rowTop = (r: number) => new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, rowZ(r, rows));
    let path: THREE.Vector3[] | null = null;
    switch (main?.kind) {
      case 'block':
        path = M.paths.doorbell(core);
        break;
      case 'wake':
        path = M.paths.msix(0);
        break;
      case 'create':
      case 'run':
      case 'exit':
      case 'join':
      case 'joined':
        path = stackRow >= 0 ? M.paths.coreToRam(rowTop(stackRow), core) : null;
        break;
      case 'task':
      case 'taskDone':
        path = heapRow >= 0 ? M.paths.coreToRam(rowTop(heapRow), core) : null;
        break;
      case 'preempt':
        path = [M.paths.P[multi ? `core${core}` : 'core'], M.paths.P[multi ? `core${core}` : 'regs']];
        break;
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  // ---- Callouts -------------------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as ThrPartId) {
      case 'mem':
        return new THREE.Vector3(memC().x - (MW + 0.4) / 2 + 0.2, PLATE_Y, memC().z - memD(rows) / 2 + 0.2);
      case 'users':
        return utAt(0).setX(rowX(0, nU) - CW / 2).setY(TY + 0.1);
      case 'kernels':
        return ktAt(nK - 1).setX(ktAt(nK - 1).x + CW / 2).setY(TY + 0.1);
      case 'library':
        return libAt.clone().setY(TY + 0.1).setX(libAt.x - LIB_W / 2);
      case 'queue':
        return queueAt(0).setY(TY + 0.2);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    const C = memC();
    const d = memD(rows);
    for (const x of [-(MW + 0.4) / 2, (MW + 0.4) / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(C.x + x, PLATE_Y, C.z + z));
    pts.push(libAt.clone().setX(libAt.x - LIB_W / 2 - 0.3), new THREE.Vector3(rowX(nU - 1, nU) + CW / 2, TY, KT_Z + CD / 2 + 0.3));
    if (maxTasks) pts.push(queueAt(maxTasks - 1));
    return pts;
  };

  stage.finalize([...M.dynamic], [memGroup, front, spreader]);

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
      qMats.forEach((m) => m.dispose());
      linkGroup.children.forEach((l) => (l as THREE.Line).geometry.dispose());
      linkMat.dispose();
      linkLit.dispose();
    },
  };
}
