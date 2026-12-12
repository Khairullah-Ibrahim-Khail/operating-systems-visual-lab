import * as THREE from 'three';
import type { MpStep } from '@/simulations/memory/thrashing';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, bytesTexture, tileTexture, type BlockId, type PcPart } from './pcMachine';

/**
 * Several programs share the machine: the frames in RAM (enlarged, left of the board) are coloured by
 * the program that owns them, the programs themselves sit in a row in front of the board, and the
 * SSD's request queue lies beside the drive. The core takes the colour of the program it runs and
 * goes dark when it has nothing to run. Everything comes from the engine step.
 */
export type ThrashPartId = PcPart | 'frames' | 'programs' | 'queue';

export interface ThrashMachineProps {
  step: MpStep;
  frames: number;
  programs: number;
  callouts: Array<{ id: ThrashPartId; n: number; label: string }>;
  frameLabel: (step: MpStep, i: number) => { top: string; sub: string };
  programLabel: (step: MpStep, p: number) => { top: string; sub: string };
  flowTag?: (step: MpStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<ThrashPartId, string>>; about: Partial<Record<ThrashPartId, string>>; busy: string; idle: string };
}

/** One strong colour per program, used everywhere in the lab (tiles, frames, timeline). */
export const PROGRAM_COLOURS = ['#3b6fd8', '#1f9d55', '#8b3fd1', '#e0701f', '#0e8fa8', '#d1407a', '#6b9a1d', '#a86a1c'];
const KERNEL = { light: '#475569', dark: '#a5b4cf' };
const FAULT = { light: '#d97706', dark: '#fbbf24' };
const READ = { light: '#dc2626', dark: '#f87171' };

// ---- Frames plate (left of the board) --------------------------------------------------------------
const PLATE_Y = 3.2;
const PLATE_GAP = 1.6;
const layout = (n: number) => {
  const cols = n <= 4 ? 1 : n <= 12 ? 2 : 3;
  const tw = n <= 4 ? 2.5 : n <= 12 ? 2.1 : 1.6;
  const td = tw * 0.62;
  const rows = Math.ceil(n / cols);
  return { cols, rows, tw, td, gx: 0.25, gz: 0.22 };
};
const plateDims = (n: number) => {
  const L = layout(n);
  return { w: L.cols * L.tw + (L.cols - 1) * L.gx + 0.5, d: L.rows * L.td + (L.rows - 1) * L.gz + 0.5 };
};
const plateCentre = (n: number) => new THREE.Vector3(BOARD.x - BOARD.w / 2 - PLATE_GAP - plateDims(n).w / 2, PLATE_Y, -0.3);
const tileCenter = (i: number, n: number, pc: THREE.Vector3) => {
  const L = layout(n);
  const w = L.cols * L.tw + (L.cols - 1) * L.gx;
  const d = L.rows * L.td + (L.rows - 1) * L.gz;
  return new THREE.Vector3(pc.x - w / 2 + L.tw / 2 + (i % L.cols) * (L.tw + L.gx), PLATE_Y + 0.05, pc.z - d / 2 + L.td / 2 + Math.floor(i / L.cols) * (L.td + L.gz));
};

// ---- Programs row (in front of the board) and the SSD queue -----------------------------------------
const PROG_Y = 0.55;
const PROG_Z = SSD_C.z + 3.0;
const PW = 2.1;
const PD = 1.35;
const PG = 0.14;
const progCenter = (p: number, n: number) => {
  const w = n * PW + (n - 1) * PG;
  return new THREE.Vector3(BOARD.x - w / 2 + PW / 2 + p * (PW + PG), PROG_Y, PROG_Z);
};
const QUEUE_X = SSD_C.x + 2.0;
const QW = 0.55;
const queueAt = (slot: number) => new THREE.Vector3(QUEUE_X + slot * (QW + 0.08), 0.5, SSD_C.z);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3, 1.2, 0.8), home: new THREE.Vector3(0.5, 19, 22) };
const PLAN_TARGET = new THREE.Vector3(-2, 0, -0.5);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 170, 0.08)) };

export function ThrashingMachine3D(props: ThrashMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildThrashScene}
      updateDeps={[props.step, props.frames, props.programs]}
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

function buildThrashScene(stage: LabStage, get: () => ThrashMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: READ[theme] });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const dataTex = bytesTexture(false);

  // ---- Frames -----------------------------------------------------------------------------------
  const plateGroup = new THREE.Group();
  plateGroup.userData.part = 'frames';
  scene.add(plateGroup);
  type Tile = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; fill: THREE.Mesh; fillMat: THREE.MeshBasicMaterial; key: string; edge: THREE.LineSegments };
  const tiles: Tile[] = [];
  let nFrames = 0;
  let PC = plateCentre(get().frames);
  const tileC = (i: number) => tileCenter(i, nFrames, PC);
  const disposeTiles = () => {
    for (const t of tiles) {
      const tm = t.top.material as THREE.MeshBasicMaterial;
      tm.map?.dispose();
      tm.dispose();
      t.mat.dispose();
      t.fillMat.dispose();
      t.fill.geometry.dispose();
    }
  };
  const buildPlate = () => {
    disposeTiles();
    plateGroup.clear();
    tiles.length = 0;
    nFrames = get().frames;
    PC = plateCentre(nFrames);
    const L = layout(nFrames);
    const { w, d } = plateDims(nFrames);
    const plate = box(kit, w, 0.06, d, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(PC).setY(PLATE_Y - 0.06);
    plateGroup.add(plate);
    for (const cz of [-d / 2, d / 2]) {
      const g = polyline([new THREE.Vector3(PC.x + w / 2, PLATE_Y - 0.06, PC.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      plateGroup.add(g);
    }
    for (let i = 0; i < nFrames; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const t = box(kit, L.tw, 0.12, L.td, { mat });
      t.position.copy(tileC(i)).setY(PLATE_Y);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(L.tw * 0.92, L.td * 0.92), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      top.rotation.x = -Math.PI / 2;
      top.position.copy(tileC(i)).setY(PLATE_Y + 0.135);
      // The bytes arriving from the SSD fill the frame from left to right.
      const fg = new THREE.PlaneGeometry(L.tw * 0.92, L.td * 0.92);
      fg.rotateX(-Math.PI / 2);
      fg.translate(L.tw * 0.46, 0, 0);
      const fillMat = new THREE.MeshBasicMaterial({ map: dataTex, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
      const fill = new THREE.Mesh(fg, fillMat);
      fill.position.copy(tileC(i)).setY(PLATE_Y + 0.125).setX(tileC(i).x - L.tw * 0.46);
      fill.renderOrder = -1;
      fill.visible = false;
      plateGroup.add(t, top, fill);
      tiles.push({ mat, top, fill, fillMat, key: '', edge: t.userData.edges });
    }
  };

  // ---- Programs ---------------------------------------------------------------------------------
  const progGroup = new THREE.Group();
  progGroup.userData.part = 'programs';
  scene.add(progGroup);
  type PTile = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string };
  const ptiles: PTile[] = [];
  let nProgs = 0;
  const buildProgs = () => {
    for (const t of ptiles) {
      const tm = t.top.material as THREE.MeshBasicMaterial;
      tm.map?.dispose();
      tm.dispose();
      t.mat.dispose();
    }
    progGroup.clear();
    ptiles.length = 0;
    nProgs = get().programs;
    const w = nProgs * PW + (nProgs - 1) * PG + 0.3;
    const plate = box(kit, w, 0.05, PD + 0.3, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(BOARD.x, PROG_Y - 0.05, PROG_Z);
    progGroup.add(plate);
    for (let p = 0; p < nProgs; p++) {
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
      const t = box(kit, PW - 0.06, 0.1, PD, { mat });
      t.position.copy(progCenter(p, nProgs));
      const top = new THREE.Mesh(new THREE.PlaneGeometry(PW * 0.9, PD * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      top.rotation.x = -Math.PI / 2;
      top.position.copy(progCenter(p, nProgs)).setY(PROG_Y + 0.11);
      progGroup.add(t, top);
      ptiles.push({ mat, top, key: '' });
    }
  };

  // ---- The SSD's request queue: one chip per waiting request -------------------------------------
  const queueGroup = new THREE.Group();
  queueGroup.userData.part = 'queue';
  scene.add(queueGroup);
  const qMats: THREE.MeshLambertMaterial[] = [];
  const qChips: THREE.Object3D[] = [];
  {
    const tray = box(kit, 8 * (QW + 0.08) + 0.2, 0.05, QW + 0.3, { mat: plateMat, lineMat: kit.faint });
    tray.position.set(QUEUE_X + 3.5 * (QW + 0.08), 0.42, SSD_C.z);
    queueGroup.add(tray);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
      const c = box(kit, QW, 0.16, QW, { mat: m });
      c.position.copy(queueAt(i));
      c.visible = false;
      queueGroup.add(c);
      qMats.push(m);
      qChips.push(c);
    }
  }

  // ---- Apply one engine step ----------------------------------------------------------------------
  let lastKey = '';
  /** Fill of the frames being read: from p0 at the start of the step to p1 at its end. */
  let fillRange: { frames: number[]; p0: number; p1: number; color: string } | null = null;
  const update = () => {
    const { step: s, frames, programs, layers, frameLabel, programLabel } = get();
    const st = s.state;
    if (frames !== nFrames) {
      buildPlate();
      stage.requestFit();
    }
    if (programs !== nProgs) {
      buildProgs();
      stage.requestFit();
    }
    const k = s.kind;
    const progColor = (p: number | null) => (p === null ? KERNEL[theme] : PROGRAM_COLOURS[p % PROGRAM_COLOURS.length]);
    const color = k === 'fault' || k === 'readStart' ? FAULT[theme] : k === 'readDone' ? READ[theme] : k === 'run' ? progColor(s.prog) : KERNEL[theme];

    // The core runs one program (its colour) or nothing (dark).
    const lit = new Set<BlockId>();
    if (k === 'run' || k === 'fault' || k === 'switch' || ['trim', 'suspend', 'resume', 'grow', 'shrink', 'done'].includes(k)) lit.add('core');
    if (k === 'run' || k === 'fault') lit.add('mmu');
    // A switch loads the next program's page-table address into CR3; a fault writes CR2.
    if (k === 'switch' || k === 'fault') lit.add('regs');
    if (k === 'run' || k === 'readDone') lit.add('imc');
    if (k === 'readStart' || k === 'readDone') lit.add('io');
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      const c = id === 'core' && st.cpu !== null && on ? progColor(st.cpu) : color;
      m.color.set(on ? c : id === 'core' && k === 'idle' ? '#2a2f3a' : BLOCK_BASE[id]);
      setGlow(m, on, c);
    }
    const ssdOn = st.ssd !== null;
    M.ssdGlow.target = ssdOn ? 0.75 : 0;
    M.ssdGlow.m.color.set(READ[theme]);
    M.ramGlow.target = k === 'run' || k === 'readDone' ? 0.6 : 0;
    M.ramGlow.m.color.set(color);
    setGlow(rk.m.nandTop, ssdOn, READ[theme]);

    // Frames: the owner's colour; a frame still being read stays light while its bytes arrive.
    const freed = new Set(s.freed);
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const f = st.frames[i];
      const active = s.frame === i && (k === 'run' || k === 'fault' || k === 'readDone');
      t.mat.color.set(f && !f.loading ? progColor(f.prog) : freed.has(i) ? KERNEL[theme] : '#ffffff');
      setGlow(t.mat, active || freed.has(i), active ? color : KERNEL[theme]);
      const { top, sub } = frameLabel(s, i);
      const dark = !!f && !f.loading;
      const key = `${top}|${sub}|${dark}|${theme}`;
      if (key !== t.key) {
        t.key = key;
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = tileTexture(top, sub, dark ? '#ffffff' : '#1e2a4a');
        tm.needsUpdate = true;
      }
      t.edge.material = active ? litLine : kit.line;
    }
    // Programs: their colour while running or ready, pale while waiting, grey when suspended or done.
    for (let p = 0; p < ptiles.length; p++) {
      const t = ptiles[p];
      const ps = st.progs[p];
      if (!ps) continue;
      const c = progColor(p);
      const shade = ps.state === 'running' || ps.state === 'ready' ? c : ps.state === 'waiting' ? new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.6).getStyle() : stage.dark ? '#3a4152' : '#d5dae3';
      t.mat.color.set(shade);
      setGlow(t.mat, ps.state === 'running', c);
      const { top, sub } = programLabel(s, p);
      const dark = ps.state === 'running' || ps.state === 'ready';
      const key = `${top}|${sub}|${dark}`;
      if (key !== t.key) {
        t.key = key;
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = tileTexture(top, sub, dark ? '#ffffff' : '#1e2a4a');
        tm.needsUpdate = true;
      }
    }
    // SSD queue: the request being read first (lit), then the ones waiting.
    const q = [...(st.ssd ? [st.ssd.prog] : []), ...st.ssdQueue];
    qChips.forEach((c, i) => {
      c.visible = i < q.length;
      if (i < q.length) {
        qMats[i].color.set(progColor(q[i]));
        setGlow(qMats[i], i === 0 && !!st.ssd, READ[theme]);
      }
    });

    // Wires.
    const busOn = layers.flow && (k === 'run' || k === 'readDone');
    const pcieOn = layers.flow && (k === 'readStart' || k === 'readDone' || ssdOn);
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn || (layers.flow && (k === 'readStart' || k === 'readDone')) ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (k === 'run' || k === 'readDone') busy.add('ram');
    if (s.frame !== null || s.freed.length) busy.add('frames');
    if (ssdOn) {
      busy.add('ssd');
      busy.add('pcie');
    }
    if (q.length) busy.add('queue');
    if (busOn) busy.add('bus');
    if (s.prog !== null) busy.add('programs');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    // Bytes arriving into the frames of the request being read, across this step's time.
    if (st.ssd) {
      const span = st.ssd.end - st.ssd.start;
      const at = (t: number) => Math.min(1, Math.max(0, (t - st.ssd!.start) / span));
      const fr = st.ssd.pages.map((pg) => st.frames.findIndex((f) => f?.prog === st.ssd!.prog && f.page === pg)).filter((i) => i >= 0);
      fillRange = { frames: fr, p0: at(s.t), p1: at(s.t + s.dur), color: progColor(st.ssd.prog) };
    } else fillRange = null;

    const key = `${s.t}:${k}:${s.prog ?? ''}:${s.frame ?? ''}:${st.stats.hits}:${st.stats.faults}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    const frameTop = (f: number) => tileC(f).setY(PLATE_Y + 0.2);
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case 'run':
        path = s.frame === null ? null : [P.core, P.mmu, ...M.paths.coreToRam(frameTop(s.frame))];
        break;
      case 'fault':
        path = [P.mmu, P.regs, P.core];
        break;
      case 'readStart':
        path = M.paths.doorbell();
        break;
      case 'readDone':
        path = s.frame === null || s.frame < 0 ? M.paths.msix() : M.paths.ssdToRam(frameTop(s.frame));
        break;
      case 'switch':
        path = [P.core, P.regs];
        break;
      case 'trim':
      case 'suspend':
      case 'shrink':
      case 'done':
        path = s.freed.length ? [P.core, P.imc, frameTop(s.freed[0])] : null;
        break;
    }
    {
      const die = CPU_C.clone().setY(DIE_Y);
      if (k === 'fault' || k === 'switch') stage.setFocus(die, 0.55);
      else if (k === 'readStart' || k === 'readDone' || k === 'idle') stage.setFocus(stage.wholeView, 1);
      else if (s.frame !== null && s.frame >= 0) stage.setFocus(die.clone().lerp(tileC(s.frame), 0.5).setY(1.6), 0.85);
      else stage.setFocus(stage.wholeView, 1);
    }
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  // ---- Callouts ---------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as ThrashPartId) {
      case 'frames': {
        const { w, d } = plateDims(nFrames);
        return new THREE.Vector3(PC.x - w / 2 + 0.2, PLATE_Y, PC.z - d / 2 + 0.25);
      }
      case 'programs':
        return progCenter(0, nProgs).setY(PROG_Y + 0.1);
      case 'queue':
        return queueAt(0).setY(0.6);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const { w, d } = plateDims(nFrames);
    const pts = M.boardBounds();
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(PC.x + x, PLATE_Y, PC.z + z));
    const pw = (nProgs * PW + (nProgs - 1) * PG) / 2 + 0.2;
    for (const x of [-pw, pw]) pts.push(new THREE.Vector3(BOARD.x + x, PROG_Y, PROG_Z + PD / 2 + 0.2));
    pts.push(queueAt(7).setY(0.6));
    return pts;
  };

  // ---- Per frame -------------------------------------------------------------------------------
  stage.onFrame = ({ prog }) => {
    tiles.forEach((t) => (t.fill.visible = false));
    if (!fillRange) return;
    const f = fillRange.p0 + (fillRange.p1 - fillRange.p0) * prog;
    for (const i of fillRange.frames) {
      const t = tiles[i];
      if (!t) continue;
      t.fillMat.color.set(fillRange.color);
      t.fill.scale.x = Math.max(0.001, f);
      t.fill.visible = true;
    }
  };

  buildPlate();
  buildProgs();
  stage.finalize([...M.dynamic], [plateGroup, progGroup, queueGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      dataTex.dispose();
      plateMat.dispose();
      disposeTiles();
      for (const t of ptiles) {
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        t.mat.dispose();
      }
      qMats.forEach((m) => m.dispose());
    },
  };
}
