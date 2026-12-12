import * as THREE from 'three';
import type { FrameKind, ShStep } from '@/simulations/memory/cow';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, bytesTexture, tileTexture, type BlockId, type PcPart } from './pcMachine';

/**
 * Two processes share pages: the frames in RAM (enlarged, left of the board) show what each holds and
 * how many page-table entries point at it; the two processes sit in front of the board; the mapped
 * file's page lies in front of the SSD. Copies, file reads and write-backs are drawn as they happen.
 */
export type SharePartId = PcPart | 'frames' | 'procs' | 'file';

export interface ShareMachineProps {
  step: ShStep;
  callouts: Array<{ id: SharePartId; n: number; label: string }>;
  frameLabel: (step: ShStep, i: number) => { top: string; sub: string };
  procLabel: (step: ShStep, p: number) => { top: string; sub: string };
  fileLabel: (step: ShStep) => { top: string; sub: string };
  flowTag?: (step: ShStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<SharePartId, string>>; about: Partial<Record<SharePartId, string>>; busy: string; idle: string };
}

/** Frame colours by kind, used in the 3D tiles, Detail A and the legend. */
export const FRAME_COLOURS: Record<FrameKind, string> = { anon: '#8fb2f0', image: '#b9c2d3', cache: '#8fd6a9', copy: '#f2bd6b' };
export const PROC_COLOURS = ['#3b6fd8', '#d1407a'];
const HEX = { light: { act: '#0284c7', fault: '#d97706', disk: '#dc2626', kern: '#475569' }, dark: { act: '#38bdf8', fault: '#fbbf24', disk: '#f87171', kern: '#a5b4cf' } };

const PLATE_Y = 3.2;
const TW = 2.3;
const TD = 1.45;
const GX = 0.25;
const GZ = 0.22;
const COLS = 2;
const NF = 10;
const ROWS = NF / COLS;
const PLATE_W = COLS * TW + (COLS - 1) * GX + 0.5;
const PLATE_D = ROWS * TD + (ROWS - 1) * GZ + 0.5;
const PC = new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - PLATE_W / 2, PLATE_Y, -0.3);
const tileC = (i: number) =>
  new THREE.Vector3(PC.x - (PLATE_W - 0.5) / 2 + TW / 2 + (i % COLS) * (TW + GX), PLATE_Y + 0.05, PC.z - (PLATE_D - 0.5) / 2 + TD / 2 + Math.floor(i / COLS) * (TD + GZ));
const PROC_Y = 0.55;
const PROC_Z = SSD_C.z + 3.0;
const PW = 3.0;
const PD = 1.4;
const procC = (p: number) => new THREE.Vector3(BOARD.x - 1.2 + p * (PW + 0.3), PROC_Y, PROC_Z);
const FILE_C = new THREE.Vector3(SSD_C.x - 2.6, 0.55, SSD_C.z + 3.0);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3, 1.2, 0.8), home: new THREE.Vector3(0.5, 19, 22) };
const PLAN_TARGET = new THREE.Vector3(-2, 0, -0.5);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 170, 0.08)) };

export function SharingMachine3D(props: ShareMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildShareScene}
      updateDeps={[props.step]}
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

function buildShareScene(stage: LabStage, get: () => ShareMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const H = HEX[theme];
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: H.disk });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const dataTex = bytesTexture(false);
  const owned: THREE.Material[] = [plateMat];
  const texTops: THREE.Mesh[] = [];
  const labelTop = (w: number, d: number, at: THREE.Vector3, group: THREE.Object3D) => {
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.copy(at);
    group.add(top);
    texTops.push(top);
    return top;
  };
  const setTex = (top: THREE.Mesh, a: string, b: string, ink: string) => {
    const tm = top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    tm.map = tileTexture(a, b, ink);
    tm.needsUpdate = true;
  };

  // ---- Frames plate ------------------------------------------------------------------------------
  const plateGroup = new THREE.Group();
  plateGroup.userData.part = 'frames';
  scene.add(plateGroup);
  {
    const plate = box(kit, PLATE_W, 0.06, PLATE_D, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(PC).setY(PLATE_Y - 0.06);
    plateGroup.add(plate);
    for (const cz of [-PLATE_D / 2, PLATE_D / 2]) {
      const g = polyline([new THREE.Vector3(PC.x + PLATE_W / 2, PLATE_Y - 0.06, PC.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      plateGroup.add(g);
    }
  }
  const tiles = Array.from({ length: NF }, (_, i) => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    owned.push(mat);
    const t = box(kit, TW, 0.12, TD, { mat });
    t.position.copy(tileC(i)).setY(PLATE_Y);
    plateGroup.add(t);
    return { mat, top: labelTop(TW * 0.92, TD * 0.92, tileC(i).setY(PLATE_Y + 0.135), plateGroup), key: '', edge: t.userData.edges as THREE.LineSegments };
  });

  // ---- The two processes, and the file's page in front of the SSD -----------------------------------
  const procGroup = new THREE.Group();
  procGroup.userData.part = 'procs';
  scene.add(procGroup);
  const ptiles = [0, 1].map((p) => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    owned.push(mat);
    const t = box(kit, PW, 0.12, PD, { mat });
    t.position.copy(procC(p));
    procGroup.add(t);
    return { mat, group: t, top: labelTop(PW * 0.92, PD * 0.9, procC(p).setY(PROC_Y + 0.13), procGroup), key: '' };
  });
  const fileGroup = new THREE.Group();
  fileGroup.userData.part = 'file';
  scene.add(fileGroup);
  const fileMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  owned.push(fileMat);
  {
    const t = box(kit, 2.2, 0.12, 1.3, { mat: fileMat });
    t.position.copy(FILE_C);
    fileGroup.add(t);
    const g = polyline([FILE_C.clone().add(new THREE.Vector3(1.1, -0.05, -0.6)), new THREE.Vector3(SSD_C.x - 1.2, 0.45, SSD_C.z + 0.4)], dashMat);
    g.computeLineDistances();
    fileGroup.add(g);
  }
  const fileTop = labelTop(2.0, 1.15, FILE_C.clone().setY(FILE_C.y + 0.13), fileGroup);
  let fileKey = '';

  // ---- Moving data: a page card (copy, write-back) and the fill of a frame being read ---------------
  const cardTop = new THREE.MeshBasicMaterial({ map: dataTex, color: '#ffffff', toneMapped: false });
  const cardSide = new THREE.MeshBasicMaterial({ color: '#4c5f86' });
  owned.push(cardTop, cardSide);
  const card = new THREE.Mesh(new THREE.BoxGeometry(TW * 0.6, 0.1, TD * 0.6), [cardSide, cardSide, cardTop, cardSide, cardSide, cardSide]);
  card.renderOrder = 4;
  card.visible = false;
  scene.add(card);
  const fillGeo = new THREE.PlaneGeometry(TW * 0.92, TD * 0.92);
  fillGeo.rotateX(-Math.PI / 2);
  fillGeo.translate(TW * 0.46, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({ map: dataTex, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false, color: FRAME_COLOURS.cache });
  owned.push(fillMat);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.renderOrder = -1;
  fill.visible = false;
  scene.add(fill);
  let evt: { kind: 'copy' | 'fill' | 'out'; from: THREE.Vector3; to: THREE.Vector3; frame: number } | null = null;

  // ---- Apply one engine step ------------------------------------------------------------------------
  let lastKey = '';
  const update = () => {
    const { step: s, layers, frameLabel, procLabel, fileLabel } = get();
    const st = s.state;
    const k = s.kind;
    const color = k === 'access' ? (s.proc !== null ? PROC_COLOURS[s.proc] : H.act) : k === 'protFault' || k === 'majorFault' || k === 'minorFault' ? H.fault : k === 'fileRead' || k === 'writeBack' ? H.disk : k === 'copy' ? FRAME_COLOURS.copy : H.kern;
    const lit = new Set<BlockId>();
    if (k !== 'fileRead' && k !== 'done') lit.add('core');
    if (k === 'access' || k === 'protFault' || k === 'majorFault' || k === 'minorFault' || k === 'tlbFlush') lit.add('mmu');
    if (k === 'protFault' || k === 'majorFault' || k === 'minorFault' || k === 'fork' || k === 'spawn') lit.add('regs');
    if (['access', 'copy', 'reuse', 'fork', 'spawn', 'unmap', 'fileRead', 'writeBack', 'map'].includes(k)) lit.add('imc');
    if (k === 'fileRead' || k === 'writeBack') lit.add('io');
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      m.color.set(on ? color : BLOCK_BASE[id]);
      setGlow(m, on, color);
    }
    const disk = k === 'fileRead' || k === 'writeBack';
    M.ssdGlow.target = disk ? 0.85 : 0;
    M.ssdGlow.m.color.set(H.disk);
    const ramOn = ['access', 'copy', 'reuse', 'fork', 'spawn', 'unmap', 'fileRead', 'writeBack'].includes(k);
    M.ramGlow.target = ramOn ? 0.6 : 0;
    M.ramGlow.m.color.set(color);
    setGlow(rk.m.nandTop, disk, H.disk);

    for (let i = 0; i < NF; i++) {
      const t = tiles[i];
      const f = st.frames[i];
      const active = s.frame === i || s.from === i;
      t.mat.color.set(f ? FRAME_COLOURS[f.kind] : '#ffffff');
      setGlow(t.mat, active, color);
      const { top, sub } = frameLabel(s, i);
      const key = `${top}|${sub}|${theme}`;
      if (key !== t.key) {
        t.key = key;
        setTex(t.top, top, sub, '#1e2a4a');
      }
      t.edge.material = active ? litLine : kit.line;
    }
    ptiles.forEach((t, p) => {
      const pr = st.procs[p];
      t.mat.color.set(pr.alive ? PROC_COLOURS[p] : stage.dark ? '#3a4152' : '#d5dae3');
      setGlow(t.mat, pr.alive && s.proc === p && k !== 'done', PROC_COLOURS[p]);
      t.group.visible = true;
      const { top, sub } = procLabel(s, p);
      const key = `${top}|${sub}|${pr.alive}`;
      if (key !== t.key) {
        t.key = key;
        setTex(t.top, top, sub, pr.alive ? '#ffffff' : '#1e2a4a');
      }
    });
    fileMat.color.set(disk ? H.disk : '#ffffff');
    setGlow(fileMat, disk, H.disk);
    {
      const { top, sub } = fileLabel(s);
      const key = `${top}|${sub}|${disk}`;
      if (key !== fileKey) {
        fileKey = key;
        setTex(fileTop, top, sub, disk ? '#ffffff' : '#1e2a4a');
      }
    }

    const busOn = layers.flow && ramOn;
    const pcieOn = layers.flow && disk;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn || pcieOn ? ringLit : ringMat;
    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (ramOn) busy.add('ram');
    if (s.frame !== null || s.from !== null || k === 'fork' || k === 'spawn' || k === 'unmap') busy.add('frames');
    if (s.proc !== null) busy.add('procs');
    if (disk) {
      busy.add('ssd');
      busy.add('pcie');
      busy.add('file');
    }
    if (busOn) busy.add('bus');
    if (busOn || pcieOn) busy.add('ring');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${st.stats.ns}:${k}:${s.op}:${s.frame ?? ''}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    const ft = (i: number) => tileC(i).setY(PLATE_Y + 0.2);
    const fileAt = FILE_C.clone().setY(FILE_C.y + 0.25);
    evt = null;
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case 'access':
        path = s.frame === null ? null : [P.core, P.mmu, ...M.paths.coreToRam(ft(s.frame))];
        break;
      case 'protFault':
      case 'majorFault':
      case 'minorFault':
        path = [P.mmu, P.regs, P.core];
        break;
      case 'copy':
        // The CPU reads the old frame and writes the new one: RAM → core → RAM.
        if (s.from !== null && s.frame !== null) {
          path = [...M.paths.coreToRam(ft(s.from)).reverse(), ...M.paths.coreToRam(ft(s.frame))];
          evt = { kind: 'copy', from: ft(s.from), to: ft(s.frame), frame: s.frame };
        }
        break;
      case 'reuse':
      case 'map':
      case 'fork':
      case 'spawn':
      case 'unmap':
        path = [P.core, P.imc, PC.clone().setY(PLATE_Y + 0.3)];
        break;
      case 'tlbFlush':
        path = [P.core, P.mmu];
        break;
      case 'fileRead':
        if (s.frame !== null) {
          path = M.paths.ssdToRam(ft(s.frame));
          evt = { kind: 'fill', from: fileAt, to: ft(s.frame), frame: s.frame };
        }
        break;
      case 'writeBack':
        if (s.frame !== null && s.ns > 0) {
          path = M.paths.ssdToRam(ft(s.frame)).reverse();
          evt = { kind: 'out', from: ft(s.frame), to: fileAt, frame: s.frame };
        }
        break;
    }
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === 'protFault' || k === 'majorFault' || k === 'minorFault' || k === 'tlbFlush') stage.setFocus(die, 0.55);
    else if (disk || k === 'fork' || k === 'spawn' || k === 'unmap' || k === 'done') stage.setFocus(stage.wholeView, 1);
    else if (s.frame !== null) stage.setFocus(die.clone().lerp(tileC(s.frame), 0.5).setY(1.6), 0.85);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as SharePartId) {
      case 'frames':
        return new THREE.Vector3(PC.x - PLATE_W / 2 + 0.2, PLATE_Y, PC.z - PLATE_D / 2 + 0.25);
      case 'procs':
        return procC(0).setY(PROC_Y + 0.1);
      case 'file':
        return FILE_C.clone().setY(FILE_C.y + 0.1);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    for (const x of [-PLATE_W / 2, PLATE_W / 2]) for (const z of [-PLATE_D / 2, PLATE_D / 2]) pts.push(new THREE.Vector3(PC.x + x, PLATE_Y, PC.z + z));
    pts.push(procC(0).add(new THREE.Vector3(-PW / 2, 0, PD / 2)), procC(1).add(new THREE.Vector3(PW / 2, 0, PD / 2)), FILE_C.clone().add(new THREE.Vector3(-1.1, 0, 0.7)));
    return pts;
  };

  stage.onFrame = ({ frozen, prog, ease }) => {
    card.visible = false;
    fill.visible = false;
    if (!evt) return;
    if (evt.kind === 'fill') {
      const c = tileC(evt.frame);
      fill.position.set(c.x - TW * 0.46, PLATE_Y + 0.125, c.z);
      fill.scale.x = Math.max(0.001, prog);
      fill.visible = prog < 1 || frozen;
    } else {
      cardTop.color.set(evt.kind === 'copy' ? FRAME_COLOURS.copy : FRAME_COLOURS.cache);
      card.position.copy(evt.from).lerp(evt.to, ease);
      card.position.y += Math.sin(Math.PI * ease) * 1.4;
      card.visible = prog < 1 || frozen;
    }
  };

  stage.finalize([...M.dynamic, card, fill], [plateGroup, procGroup, fileGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      dataTex.dispose();
      fillGeo.dispose();
      owned.forEach((m) => m.dispose());
      for (const t of texTops) {
        const tm = t.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
      }
    },
  };
}
