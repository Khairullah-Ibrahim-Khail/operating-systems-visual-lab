import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, RAM_LEN, RAM_X, SSD_C, buildPcMachine, unitOf, type PcPart } from './pcMachine';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * Deadlocks on a real PC. Left of the board, enlarged: the kernel's records in RAM (one PCB row per
 * process, one row per resource with its owner and wait queue, or the Banker's tables). In front of
 * the board: the processes (front row) and the resources (back row). For a resource-allocation graph
 * the resources are devices with one slot per instance, joined to the processes by the graph's edges:
 * a solid line from an instance to the process that holds it, a dashed line from a process to the
 * resource it waits for, red when the edge is on a deadlocked cycle. For the Banker's algorithm the
 * resources are pools of instances, each in the colour of the process that holds it. A USB host
 * controller on the board carries a granted device request out to the device. Everything comes from
 * the engine step.
 */
export type DlPartId = PcPart | 'core0' | 'core1' | 'mem' | 'procs' | 'devices' | 'usb' | 'edges';

export interface DlRes {
  id: string;
  label: string;
  instances: number;
  /** Who holds each instance (null = free), in instance order. */
  holders: Array<string | null>;
}
export interface DlProc {
  id: string;
  top: string;
  sub: string;
  tone: 'run' | 'ready' | 'blocked' | 'done' | 'dead' | 'ok' | 'bad' | 'new';
}
export interface DlEdge {
  kind: 'hold' | 'request';
  p: string;
  r: string;
  /** Instance index for a hold edge. */
  i?: number;
  hot: 'deadlock' | 'cycle' | null;
}
export type DlFlow = 'device' | 'toRam' | 'fromRam' | null;

export interface DlMachineProps {
  stepKey: string;
  mode: 'rag' | 'banker';
  procs: DlProc[];
  res: DlRes[];
  edges: DlEdge[];
  colorOf: (p: string) => string;
  /** The process this step is about (its core runs it), or null. */
  actor: string | null;
  memRows: Array<{ id: string; top: string; sub: string; kind: 'pcb' | 'res' | 'vec' }>;
  /** Where the data goes in this step: out to the device of resource `r`, or to/from a RAM row. */
  flow: { kind: DlFlow; row?: string; r?: string };
  flowTag?: { out: string } | null;
  callouts: Array<{ id: DlPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<DlPartId, string>>; about: Partial<Record<DlPartId, string>>; busy: string; idle: string };
}

const KERN = { light: '#475569', dark: '#a5b4cf' };
const RED = { light: '#dc2626', dark: '#f87171' };
const AMBER = { light: '#d97706', dark: '#fbbf24' };
const GREEN = { light: '#16a34a', dark: '#4ade80' };
const DEV = { light: '#e5e7eb', dark: '#374151' };

// ---- Kernel rows (left of the board) ---------------------------------------------------------------------
const PLATE_Y = 3.2;
const MW = 5.6;
const RD = 0.9;
const ROWG = 0.12;
const memD = (rows: number) => rows * RD + (rows - 1) * ROWG + 0.45;
const memC = () => new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - (MW + 0.4) / 2, PLATE_Y, -0.3);
const rowZ = (r: number, rows: number) => memC().z - memD(rows) / 2 + 0.225 + RD / 2 + r * (RD + ROWG);

// ---- Processes and resources (in front of the board) -------------------------------------------------------
const TY = 0.55;
const PW = 2.6;
const PD = 1.2;
const P_Z = SSD_C.z + 3.3;
const R_Z = P_Z + 3.6;
const USB = new THREE.Vector3(2.2, 0, 3.4);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3.2, 1.2, 3.0), home: new THREE.Vector3(-0.5, 22, 28) };
const PLAN_TARGET = new THREE.Vector3(-3, 0, 2.6);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 205, 0.08)) };

export function DlPc3D(props: DlMachineProps) {
  const callouts = props.callouts.filter((c) => (c.id !== 'spreader' || props.layers.spreader) && (c.id !== 'edges' || props.mode === 'rag'));
  return (
    <LabStageView
      scene={props}
      build={buildDlScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`${props.mode}|${props.procs.map((p) => p.id).join(',')}|${props.res.map((r) => `${r.id}${r.instances}`).join(',')}|${props.memRows.length}`}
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

function buildDlScene(stage: LabStage, get: () => DlMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const first = get();
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: first.layers.spreader, litColor: KERN[theme], cores: 2 });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const white = new THREE.Color('#ffffff');
  const grey = new THREE.Color(stage.dark ? '#3a4152' : '#cfd5df');
  const cells: Cell[] = [];
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];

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

  // ---- Kernel rows in RAM -------------------------------------------------------------------------------------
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
  const memCells = first.memRows.map((_, i) => makeCell(memGroup, MW, RD, new THREE.Vector3(memC().x, PLATE_Y, rowZ(i, rows))));

  // ---- USB host controller on the board, with a trace from the CPU's PCIe lanes ---------------------------
  const usbGroup = new THREE.Group();
  usbGroup.userData.part = 'usb';
  scene.add(usbGroup);
  const usbMat = new THREE.MeshLambertMaterial({ color: '#2b2f38' });
  mats.push(usbMat);
  const usbChip = box(kit, 1.3, 0.16, 1.3, { mat: usbMat });
  usbChip.position.copy(USB);
  usbGroup.add(usbChip);
  const pcieCpu = new THREE.Vector3(CPU_C.x + 1.2, 0.3, CPU_C.z + 2.6);
  const usbTop = USB.clone().setY(0.32);
  // Copper trace (PCIe) and USB cables, drawn as lines; lit in the colour of the moving data.
  const wireMat = new THREE.LineBasicMaterial({ color: stage.dark ? '#a8865a' : '#9a7444' });
  const wireLit = new THREE.LineBasicMaterial({ color: '#2563eb' });
  mats.push(wireMat, wireLit);
  const usbTrace = polyline([pcieCpu, new THREE.Vector3(pcieCpu.x, 0.3, USB.z), usbTop], wireMat);
  usbGroup.add(usbTrace);

  // ---- Processes ---------------------------------------------------------------------------------------------
  const front = new THREE.Group();
  scene.add(front);
  const nP = first.procs.length;
  const pGap = first.mode === 'banker' ? 3.0 : 3.6;
  const pX = (i: number) => BOARD.x + (i - (nP - 1) / 2) * pGap;
  const procGroup = new THREE.Group();
  procGroup.userData.part = 'procs';
  front.add(procGroup);
  const procCells = first.procs.map((_, i) => makeCell(procGroup, PW, PD, new THREE.Vector3(pX(i), TY, P_Z)));

  // ---- Resources: devices with instance slots (graph) or pools of instances (Banker) ------------------------------
  const devGroup = new THREE.Group();
  devGroup.userData.part = 'devices';
  front.add(devGroup);
  const nR = first.res.length;
  const SLOT = 0.62;
  const rCols = (r: DlRes) => (first.mode === 'banker' ? Math.min(5, r.instances) : r.instances);
  const rW = (r: DlRes) => Math.max(first.mode === 'banker' ? 3.4 : 2.8, rCols(r) * (SLOT + 0.18) + 0.6);
  const rD = (r: DlRes) => (first.mode === 'banker' ? 1.0 + Math.ceil(r.instances / rCols(r)) * (SLOT + 0.18) : 2.0);
  const rGap = first.mode === 'banker' ? 4.6 : 5.2;
  const rX = (j: number) => BOARD.x + (j - (nR - 1) / 2) * rGap;
  const slotAt = (j: number, i: number) => {
    const r = first.res[j];
    const cols = rCols(r);
    const col = i % cols;
    const row = Math.floor(i / cols);
    return new THREE.Vector3(rX(j) - ((cols - 1) * (SLOT + 0.18)) / 2 + col * (SLOT + 0.18), TY + 0.42, R_Z + 0.35 + row * (SLOT + 0.18));
  };
  const slotMats: THREE.MeshLambertMaterial[][] = [];
  const devHeads: Cell[] = [];
  first.res.forEach((r, j) => {
    const body = new THREE.MeshLambertMaterial({ color: DEV[theme] });
    mats.push(body);
    const b = box(kit, rW(r), 0.32, rD(r), { mat: body });
    b.position.set(rX(j), TY - 0.05, R_Z + rD(r) / 2 - 0.25);
    devGroup.add(b);
    devHeads.push(makeCell(devGroup, rW(r) - 0.3, 0.55, new THREE.Vector3(rX(j), TY + 0.27, R_Z - 0.05), 0.04));
    const ms: THREE.MeshLambertMaterial[] = [];
    for (let i = 0; i < r.instances; i++) {
      const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
      const s = box(kit, SLOT, 0.16, SLOT, { mat: m });
      s.position.copy(slotAt(j, i)).setY(TY + 0.27);
      devGroup.add(s);
      ms.push(m);
    }
    slotMats.push(ms);
    // A USB cable from the controller to each device (graph scenarios: real devices).
    if (first.mode === 'rag') {
      const cable = polyline([usbTop, new THREE.Vector3(USB.x, 0.3, BOARD.z + BOARD.d / 2 + 0.6), new THREE.Vector3(rX(j), 0.3, R_Z + rD(r) - 0.2), new THREE.Vector3(rX(j), TY + 0.27, R_Z + rD(r) - 0.3)], wireMat);
      usbGroup.add(cable);
    }
  });

  // ---- Graph edges ------------------------------------------------------------------------------------------------
  const edgeGroup = new THREE.Group();
  edgeGroup.userData.part = 'edges';
  front.add(edgeGroup);
  const holdMat = new THREE.LineBasicMaterial({ color: stage.dark ? '#cbd5e1' : '#334155' });
  const reqMat = new THREE.LineDashedMaterial({ color: stage.dark ? '#cbd5e1' : '#334155', dashSize: 0.28, gapSize: 0.18 });
  const hotMat = new THREE.LineBasicMaterial({ color: RED[theme] });
  const hotReq = new THREE.LineDashedMaterial({ color: RED[theme], dashSize: 0.28, gapSize: 0.18 });
  const cycMat = new THREE.LineBasicMaterial({ color: AMBER[theme] });
  const cycReq = new THREE.LineDashedMaterial({ color: AMBER[theme], dashSize: 0.28, gapSize: 0.18 });
  mats.push(holdMat, reqMat, hotMat, hotReq, cycMat, cycReq);
  const arrowGeo = new THREE.ConeGeometry(0.16, 0.42, 10);
  geos.push(arrowGeo);

  // ---- Apply one step ---------------------------------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, actor, flow } = props;
    const color = actor ? props.colorOf(actor) : KERN[theme];
    const core = actor ? Math.max(0, props.procs.findIndex((p) => p.id === actor)) % 2 : 0;

    // Cores: the core that runs the actor's system call; the other is idle (the scheduler runs there).
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      if (unit === 'core') {
        const on = !!actor && Number(id.slice(4)) === core && flow.kind !== null;
        m.color.set(on ? color : '#2a2f3a');
        setGlow(m, on, color);
      } else {
        const on = (unit === 'imc' && (flow.kind === 'toRam' || flow.kind === 'fromRam')) || (unit === 'io' && flow.kind === 'device');
        m.color.set(on ? color : BLOCK_BASE[unit]);
        setGlow(m, on, color);
      }
    }
    const ramOn = flow.kind === 'toRam' || flow.kind === 'fromRam';
    M.ramGlow.target = ramOn ? 0.45 : 0;
    M.ramGlow.m.color.set(color);
    M.ssdGlow.target = 0;
    const usbOn = flow.kind === 'device';
    usbMat.color.set(usbOn ? color : '#2b2f38');
    setGlow(usbMat, usbOn, color);

    // Kernel rows.
    props.memRows.forEach((row, i) => {
      const c = memCells[i];
      const base = new THREE.Color(row.kind === 'pcb' ? KERN[theme] : row.kind === 'res' ? '#64748b' : '#7c6f9c');
      const hit = flow.row === row.id;
      c.mat.color.copy(hit ? new THREE.Color(color) : base.clone().lerp(white, 0.3));
      setGlow(c.mat, hit, color);
      c.edge.material = hit ? litLine : kit.line;
      setText(c, row.top, row.sub, true);
    });

    // Processes.
    props.procs.forEach((p, i) => {
      const c = procCells[i];
      const base = new THREE.Color(props.colorOf(p.id));
      const shade =
        p.tone === 'done' || p.tone === 'new'
          ? grey
          : p.tone === 'dead'
            ? new THREE.Color(RED[theme])
            : p.tone === 'blocked'
              ? base.clone().lerp(white, 0.55)
              : p.tone === 'ok'
                ? new THREE.Color(GREEN[theme])
                : p.tone === 'bad'
                  ? new THREE.Color(RED[theme]).lerp(white, 0.35)
                  : base;
      c.mat.color.copy(shade);
      setGlow(c.mat, p.id === actor || p.tone === 'dead', p.tone === 'dead' ? RED[theme] : base.getStyle());
      c.edge.material = p.id === actor ? litLine : kit.line;
      setText(c, p.top, p.sub, p.tone !== 'done' && p.tone !== 'new' && p.tone !== 'blocked');
    });

    // Resources: each instance in the colour of its holder, white when free.
    props.res.forEach((r, j) => {
      r.holders.forEach((h, i) => {
        const m = slotMats[j]?.[i];
        if (!m) return;
        m.color.set(h ? props.colorOf(h) : '#ffffff');
        setGlow(m, !!h && h === actor, h ? props.colorOf(h) : '#000000');
      });
      const hot = props.edges.some((e) => e.r === r.id && e.hot === 'deadlock');
      setText(devHeads[j], r.label, '', false);
      devHeads[j].mat.color.set(hot ? RED[theme] : stage.dark ? '#cbd5e1' : '#ffffff');
    });

    // Graph edges: rebuilt from the engine state every step.
    edgeGroup.children.forEach((o) => {
      if ((o as THREE.Line).isLine) (o as THREE.Line).geometry.dispose();
      else ((o as THREE.Mesh).material as THREE.Material).dispose();
    });
    edgeGroup.clear();
    const pIndex = new Map(props.procs.map((p, i) => [p.id, i]));
    const rIndex = new Map(props.res.map((r, j) => [r.id, j]));
    for (const e of props.edges) {
      const i = pIndex.get(e.p);
      const j = rIndex.get(e.r);
      if (i === undefined || j === undefined) continue;
      const pAt = new THREE.Vector3(pX(i), TY + 0.35, P_Z + PD / 2);
      const rAt = e.kind === 'hold' ? slotAt(j, e.i ?? 0).setY(TY + 0.5) : new THREE.Vector3(rX(j), TY + 0.5, R_Z - 0.35);
      const [a, b] = e.kind === 'hold' ? [rAt, pAt] : [pAt, rAt];
      const mid = (a.z + b.z) / 2;
      const pts = [a, new THREE.Vector3(a.x, a.y, mid), new THREE.Vector3(b.x, b.y, mid), b];
      const mat = e.kind === 'hold' ? (e.hot === 'deadlock' ? hotMat : e.hot === 'cycle' ? cycMat : holdMat) : e.hot === 'deadlock' ? hotReq : e.hot === 'cycle' ? cycReq : reqMat;
      const line = polyline(pts, mat);
      if (e.kind === 'request') line.computeLineDistances();
      edgeGroup.add(line);
      const cone = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: (mat as THREE.LineBasicMaterial).color }));
      cone.position.copy(b);
      cone.rotation.x = b.z > mid ? Math.PI / 2 : -Math.PI / 2;
      edgeGroup.add(cone);
    }

    // Wires.
    const busOn = layers.flow && ramOn;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = traceMat;
    wireLit.color.set(color);
    usbTrace.material = layers.flow && usbOn ? wireLit : wireMat;
    for (const r of ringParts) r.material = busOn || usbOn ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    if (actor && flow.kind) busy.add(`core${core}`);
    if (ramOn) {
      busy.add('ram');
      busy.add('bus');
      busy.add('imc');
      busy.add('mem');
    }
    if (usbOn) {
      busy.add('usb');
      busy.add('devices');
      busy.add('io');
    }
    busy.add('procs');
    if (props.edges.length) busy.add('edges');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    let path: THREE.Vector3[] | null = null;
    const r = flow.row ? props.memRows.findIndex((x) => x.id === flow.row) : -1;
    if ((flow.kind === 'toRam' || flow.kind === 'fromRam') && r >= 0) {
      const out = M.paths.coreToRam(new THREE.Vector3(memC().x + MW * 0.25, PLATE_Y + 0.2, rowZ(r, rows)), core);
      path = flow.kind === 'fromRam' ? out.reverse() : out;
    } else if (flow.kind === 'device') {
      const j = props.res.findIndex((x) => x.id === flow.r);
      const toPcie = M.paths.doorbell(core).slice(0, -2);
      const dev = j >= 0 ? new THREE.Vector3(rX(j), TY + 0.6, R_Z + 0.3) : usbTop;
      path = [...toPcie, new THREE.Vector3(pcieCpu.x, 0.3, USB.z), usbTop, new THREE.Vector3(USB.x, 0.3, BOARD.z + BOARD.d / 2 + 0.6), dev];
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  // ---- Callouts ---------------------------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as DlPartId) {
      case 'mem':
        return new THREE.Vector3(memC().x - (MW + 0.4) / 2 + 0.2, PLATE_Y, memC().z - memD(rows) / 2 + 0.2);
      case 'procs':
        return new THREE.Vector3(pX(0) - PW / 2, TY + 0.1, P_Z);
      case 'devices':
        return new THREE.Vector3(rX(nR - 1) + rW(first.res[nR - 1]) / 2, TY + 0.1, R_Z + 0.4);
      case 'usb':
        return USB.clone().setY(0.3);
      case 'edges': {
        const mid = new THREE.Vector3(rX(0) - 0.6, TY + 0.4, (P_Z + R_Z) / 2);
        return mid;
      }
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    const C = memC();
    const d = memD(rows);
    for (const x of [-(MW + 0.4) / 2, (MW + 0.4) / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(C.x + x, PLATE_Y, C.z + z));
    first.res.forEach((r, j) => pts.push(new THREE.Vector3(rX(j) - rW(r) / 2, TY, R_Z + rD(r)), new THREE.Vector3(rX(j) + rW(r) / 2, TY, R_Z + rD(r))));
    pts.push(new THREE.Vector3(pX(0) - PW / 2, TY, P_Z), new THREE.Vector3(pX(nP - 1) + PW / 2, TY, P_Z));
    return pts;
  };

  stage.finalize([...M.dynamic], [memGroup, front, usbGroup, spreader]);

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
      slotMats.flat().forEach((m) => m.dispose());
      mats.forEach((m) => m.dispose());
      geos.forEach((g) => g.dispose());
      edgeGroup.children.forEach((o) => {
        if ((o as THREE.Line).isLine) (o as THREE.Line).geometry.dispose();
        else ((o as THREE.Mesh).material as THREE.Material).dispose();
      });
    },
  };
}
