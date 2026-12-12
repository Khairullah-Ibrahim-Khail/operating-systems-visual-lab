import * as THREE from 'three';
import type { PagingPhase, PagingStep } from '@/simulations/memory/paging';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, bytesTexture, oneTlbChange, tileTexture, type BlockId, type PcPart } from './pcMachine';

/**
 * The paging machine: the shared PC (cutaway CPU, DDR5, NVMe SSD) with the process's frames in
 * RAM shown enlarged above the sticks and the process's pages on the SSD shown enlarged in front
 * of the drive. What lights up, what moves and what each tile says comes only from the engine step.
 */
export type PagingPartId = PcPart | 'frames' | 'pages' | 'hand';

export interface PagingMachineProps {
  step: PagingStep;
  /** Number of frames the process has (tiles on the RAM plate). */
  frames: number;
  tlbSize: number;
  /** Pages of the process (tiles on the SSD plate). */
  pages: number;
  /** The clock hand is drawn for the clock algorithms only. */
  showHand: boolean;
  callouts: Array<{ id: PagingPartId; n: number; label: string }>;
  /** Text on frame tile i. */
  frameLabel: (step: PagingStep, i: number) => { top: string; sub: string };
  /** Text on the SSD tile of page p. */
  pageLabel: (step: PagingStep, page: number) => { top: string; sub: string };
  flowTag?: (step: PagingStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<PagingPartId, string>>; about: Partial<Record<PagingPartId, string>>; busy: string; idle: string };
}

const PHASE_HEX: Record<'light' | 'dark', Record<PagingPhase, string>> = {
  light: { reference: '#0284c7', choose: '#d97706', evict: '#dc2626', load: '#475569' },
  dark: { reference: '#38bdf8', choose: '#fbbf24', evict: '#f87171', load: '#a5b4cf' },
};

/** Each page keeps one soft colour wherever it is, so the eye can follow it from SSD to RAM. */
export const PAGE_COLOURS = ['#9db5f3', '#8fdcb2', '#c9a8f2', '#f4c66e', '#8fd3da', '#f2a7b8', '#b8d98a', '#e7b48f', '#a9c1f5', '#d6c38a'];

// ---- Enlarged views ------------------------------------------------------------------------------
// The program's frames float to the LEFT of the board, about level with it: the screen is wider
// than tall, so this keeps the whole machine large. One column for up to 4 frames, then two.
const PLATE_Y = 3.2;
const TW = 2.5;
const TD = 1.75;
const GX = 0.3;
const GZ = 0.3;
const PLATE_GAP = 1.6;
const PAGES_Y = 0.55;
const PAGES_DZ = 2.7;
const PW = 0.95;
const PD = 1.05;
const PGX = 0.12;

const colsFor = (n: number) => (n <= 4 ? 1 : 2);
const rowsFor = (n: number) => Math.ceil(n / colsFor(n));
/** Centre of the frames plate: just left of the board, level with the RAM sticks. */
const plateCentre = (n: number) => {
  const w = colsFor(n) * TW + (colsFor(n) - 1) * GX + 0.5;
  return new THREE.Vector3(BOARD.x - BOARD.w / 2 - PLATE_GAP - w / 2, PLATE_Y, -0.3);
};

function tileCenter(i: number, n: number, pc: THREE.Vector3) {
  const cols = colsFor(n);
  const rows = rowsFor(n);
  const col = i % cols;
  const row = Math.floor(i / cols);
  const w = cols * TW + (cols - 1) * GX;
  const d = rows * TD + (rows - 1) * GZ;
  return new THREE.Vector3(pc.x - w / 2 + TW / 2 + col * (TW + GX), PLATE_Y + 0.05, pc.z - d / 2 + TD / 2 + row * (TD + GZ));
}
const pageCenter = (p: number, n: number) => {
  const w = n * PW + (n - 1) * PGX;
  return new THREE.Vector3(SSD_C.x - w / 2 + PW / 2 + p * (PW + PGX), PAGES_Y, SSD_C.z + PAGES_DZ);
};

// Nearly from the front, so the frames plate (left) and the board lie side by side across the wide screen.
const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3, 1.2, 0.6), home: new THREE.Vector3(0.5, 19, 21) };
const PLAN_TARGET = new THREE.Vector3(0, 0, -1.5);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 160, 0.08)) };

export function PagingMachine3D(props: PagingMachineProps) {
  const callouts = props.callouts.filter((c) => (c.id !== 'spreader' || props.layers.spreader) && (c.id !== 'hand' || props.showHand));
  return (
    <LabStageView
      scene={props}
      build={buildPagingScene}
      updateDeps={[props.step, props.frames, props.tlbSize, props.showHand]}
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

function buildPagingScene(stage: LabStage, get: () => PagingMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const PH = PHASE_HEX[theme];
  let PC = plateCentre(get().frames);

  const M = buildPcMachine(stage, { tlbSize: get().tlbSize, spreader: get().layers.spreader, litColor: PH.evict });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P, ring } = M.paths;
  const setGlow = stage.setGlow.bind(stage);

  // ---- RAM frames, enlarged above the sticks -----------------------------------------------------
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const plateGroup = new THREE.Group();
  plateGroup.userData.part = 'frames';
  scene.add(plateGroup);
  const tiles: Array<{ mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments }> = [];
  let nFrames = 0;
  const tileC = (i: number) => tileCenter(i, nFrames, PC);
  const plateSize = () => {
    const cols = colsFor(nFrames);
    const rows = rowsFor(nFrames);
    return { w: cols * TW + (cols - 1) * GX + 0.5, d: rows * TD + (rows - 1) * GZ + 0.5 };
  };
  const buildPlate = () => {
    for (const t of tiles) {
      const tm = t.top.material as THREE.MeshBasicMaterial;
      tm.map?.dispose();
      tm.dispose();
      t.mat.dispose();
    }
    plateGroup.clear();
    tiles.length = 0;
    nFrames = get().frames;
    PC = plateCentre(nFrames);
    const { w, d } = plateSize();
    const plate = box(kit, w, 0.06, d, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(PC).setY(PLATE_Y - 0.06);
    plateGroup.add(plate);
    // Dashed ghost lines down to the RAM stick: the enlarged view is part of it.
    for (const cz of [-d / 2, d / 2]) {
      const g = polyline([new THREE.Vector3(PC.x + w / 2, PLATE_Y - 0.06, PC.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      plateGroup.add(g);
    }
    for (let i = 0; i < nFrames; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const t = box(kit, TW, 0.12, TD, { mat });
      t.position.copy(tileC(i)).setY(PLATE_Y);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(TW * 0.92, TD * 0.92), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      top.rotation.x = -Math.PI / 2;
      top.position.copy(tileC(i)).setY(PLATE_Y + 0.13);
      plateGroup.add(t, top);
      tiles.push({ mat, top, key: '', edge: t.userData.edges });
    }
    placeHand(get().step.state.hand, get().step.state.hand, 1);
  };

  // ---- The clock hand: an arrow on the plate, pointing at the frame it will look at next --------
  const handMat = new THREE.MeshStandardMaterial({ color: '#1e2a4a', roughness: 0.5, metalness: 0.2 });
  const hand = new THREE.Group();
  {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 12), handMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -0.35;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 16), handMat);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 0.14;
    hand.add(shaft, tip);
  }
  hand.userData.part = 'hand';
  hand.userData.dynamic = true;
  scene.add(hand);
  // The hand lies left of the frame it points at, pointing right (+x).
  const handAt = (i: number, out: THREE.Vector3) => out.copy(tileC(Math.min(Math.max(0, i), nFrames - 1))).setY(PLATE_Y + 0.3).add(new THREE.Vector3(-TW / 2 - 0.5, 0, 0));
  let handFrom = 0;
  let handTo = 0;
  const placeHand = (from: number, to: number, ease: number) => {
    const a = handAt(from, new THREE.Vector3());
    const b = handAt(to, new THREE.Vector3());
    hand.position.copy(a).lerp(b, ease);
  };

  // ---- The process's pages on the SSD, enlarged in front of the drive -----------------------------
  const pageTiles: Array<{ mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string }> = [];
  const nPages = get().pages;
  {
    const w = nPages * PW + (nPages - 1) * PGX + 0.3;
    const plate = box(kit, w, 0.05, PD + 0.3, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(pageCenter(0, nPages)).setX(SSD_C.x).setY(PAGES_Y - 0.05);
    plate.userData.part = 'pages';
    scene.add(plate);
    for (let p = 0; p < nPages; p++) {
      const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
      const t = box(kit, PW - 0.06, 0.1, PD, { mat: m });
      t.position.copy(pageCenter(p, nPages));
      t.userData.part = 'pages';
      const top = new THREE.Mesh(new THREE.PlaneGeometry(PW * 0.9, PD * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      top.rotation.x = -Math.PI / 2;
      top.position.copy(pageCenter(p, nPages)).setY(PAGES_Y + 0.11);
      scene.add(t, top);
      pageTiles.push({ mat: m, top, key: '' });
    }
    for (const dx of [-1, 1]) {
      const g = polyline([new THREE.Vector3(SSD_C.x + dx * (w / 2 - 0.2), PAGES_Y - 0.05, SSD_C.z + PAGES_DZ - PD / 2 - 0.15), new THREE.Vector3(SSD_C.x + dx * 1.6, 0.45, SSD_C.z + 0.4)], dashMat);
      g.computeLineDistances();
      scene.add(g);
    }
  }
  const pageAt = (p: number) => pageCenter(Math.min(nPages - 1, Math.max(0, p)), nPages).setY(PAGES_Y + 0.14);

  // ---- Hidden events: the DMA filling a frame, a dirty page flying to the SSD, a clean page dropped
  const dataTex = bytesTexture(false);
  const fillGeo = new THREE.PlaneGeometry(TW * 0.92, TD * 0.92);
  fillGeo.rotateX(-Math.PI / 2);
  fillGeo.translate(TW * 0.46, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({ map: dataTex, transparent: true, opacity: 0.94, depthWrite: false, toneMapped: false });
  const fillBar = new THREE.Mesh(fillGeo, fillMat);
  fillBar.renderOrder = -1;
  fillBar.visible = false;
  scene.add(fillBar);
  const cardTop = new THREE.MeshBasicMaterial({ map: dataTex, color: '#ffffff', toneMapped: false, transparent: true });
  const cardSide = new THREE.MeshBasicMaterial({ color: '#4c5f86', transparent: true });
  const card = new THREE.Mesh(new THREE.BoxGeometry(TW * 0.62, 0.1, TD * 0.62), [cardSide, cardSide, cardTop, cardSide, cardSide, cardSide]);
  card.renderOrder = 4;
  card.visible = false;
  scene.add(card);
  let evt: { kind: 'fill' | 'out' | 'drop'; frame: number; page: number } | null = null;
  let prevTlb: number[] = [];
  let curTlb: number[] = [];
  let tlbAnim = false;
  let prevKeySet = false;

  // ---- Apply one engine step --------------------------------------------------------------------
  const RAM_KINDS = new Set(['pteRead', 'dirtySet', 'access', 'retry', 'unmap', 'map']);
  const busyParts = stage.busy;
  let lastKey = '';
  const update = () => {
    const { step: s, frames, tlbSize, layers, frameLabel, pageLabel, showHand } = get();
    const st = s.state;
    const color = PH[s.phase];
    if (tlbSize !== M.tlb.n) M.tlb.resize(tlbSize);
    if (frames !== nFrames) {
      buildPlate();
      stage.requestFit();
    }
    hand.visible = showHand;
    // Die units this step uses.
    const lit = new Set<BlockId>();
    const k = s.kind;
    if (['ref', 'access', 'retry', 'fault', 'freeFrame', 'scan', 'victim', 'unmap', 'drop', 'map', 'writeSubmit', 'readSubmit', 'writeIrq', 'readIrq'].includes(k)) lit.add('core');
    if (['ref', 'tlbHit', 'tlbMiss', 'pteRead', 'dirtySet', 'tlbFill', 'fault'].includes(k)) lit.add('mmu');
    // CR3 points the walk at the page table; on a fault the CPU writes the address into CR2.
    if (k === 'pteRead' || k === 'fault') lit.add('regs');
    if (RAM_KINDS.has(k) || k === 'readIn' || k === 'writeBack') lit.add('imc');
    if (['writeSubmit', 'readSubmit', 'writeIrq', 'readIrq', 'readIn', 'writeBack'].includes(k)) lit.add('io');
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      m.color.set(on ? color : BLOCK_BASE[id]);
      setGlow(m, on, color);
    }
    const dma = k === 'readIn' || k === 'writeBack';
    const ramOn = RAM_KINDS.has(k) || dma;
    M.ssdGlow.target = dma ? 0.85 : 0;
    M.ramGlow.target = ramOn ? 0.7 : 0;
    M.ssdGlow.m.color.set(color);
    M.ramGlow.m.color.set(color);
    setGlow(rk.m.nandTop, dma, color);
    // TLB: dark slots, entry chips on them; the entry used in this step glows.
    M.tlb.mats.forEach((m) => m.color.set('#262c3a'));
    const hitPage = k === 'tlbHit' || k === 'tlbFill' ? s.page : -1;
    M.tlb.chips.forEach((c, i) => c.mat.color.set(i < st.tlb.length && st.tlb[i] === hitPage ? PH.choose : '#dfe7f8'));
    // Frame tiles.
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const f = st.frames[i];
      const active = s.frame === i && !['ref', 'tlbHit', 'tlbMiss', 'tlbFill'].includes(k);
      // While the SSD fills a frame, the frame stays light so the incoming bytes show (see onFrame).
      const filling = active && k === 'readIn';
      tile.mat.color.set(filling ? '#ffffff' : active ? color : f ? PAGE_COLOURS[f.page % PAGE_COLOURS.length] : '#ffffff');
      setGlow(tile.mat, active && !filling, color);
      const { top, sub } = frameLabel(s, i);
      const key = `${top}|${sub}|${active}|${filling}|${theme}`;
      if (key !== tile.key) {
        tile.key = key;
        const tm = tile.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = tileTexture(top, sub, active && !filling ? '#ffffff' : '#1e2a4a');
        tm.needsUpdate = true;
      }
      tile.edge.material = active ? litLine : kit.line;
    }
    // Page tiles on the SSD: coloured while the page is in RAM; the one being moved is lit.
    const inRam = new Map(st.frames.filter(Boolean).map((f) => [f!.page, f!]));
    pageTiles.forEach((t, p) => {
      const moving = (dma || k === 'drop') && (k === 'readIn' ? s.page === p : s.victim === p);
      t.mat.color.set(moving ? color : inRam.has(p) ? PAGE_COLOURS[p % PAGE_COLOURS.length] : '#ffffff');
      setGlow(t.mat, moving, color);
      const { top, sub } = pageLabel(s, p);
      const key = `${top}|${sub}|${moving}`;
      if (key !== t.key) {
        t.key = key;
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = tileTexture(top, sub, moving ? '#ffffff' : '#1e2a4a');
        tm.needsUpdate = true;
      }
    });
    // Wires.
    const busOn = layers.flow && (ramOn || k === 'pteRead');
    const pcieOn = layers.flow && (dma || ['writeSubmit', 'readSubmit', 'writeIrq', 'readIrq'].includes(k));
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    for (const r of ringParts) r.material = busOn || pcieOn ? ringLit : ringMat;
    busyParts.clear();
    for (const id of lit) busyParts.add(id);
    if (ramOn) busyParts.add('ram');
    if (s.frame !== undefined && !['ref', 'tlbHit', 'tlbMiss', 'tlbFill'].includes(k)) busyParts.add('frames');
    if (dma || k === 'drop') {
      busyParts.add('ssd');
      busyParts.add('pages');
    }
    if (busOn || dma) busyParts.add('bus');
    if (pcieOn || dma || ['writeSubmit', 'readSubmit', 'writeIrq', 'readIrq'].includes(k)) busyParts.add('pcie');
    if (busOn || pcieOn) busyParts.add('ring');
    if (k === 'scan' || (k === 'victim' && showHand)) busyParts.add('hand');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.t}:${k}:${s.frame ?? ''}:${st.hand}:${st.stats.ns}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    // TLB chips move only for one real TLB operation (fill, LRU move, invalidation).
    const shown = prevKeySet;
    prevKeySet = true;
    prevTlb = curTlb;
    curTlb = st.tlb;
    tlbAnim = shown && oneTlbChange(prevTlb, curTlb);
    if (!tlbAnim) prevTlb = curTlb;
    // The hand glides to where the engine put it.
    handFrom = shown ? handTo : st.hand;
    handTo = k === 'scan' && s.frame !== undefined ? (s.frame + 1) % nFrames : st.hand;
    if (k === 'scan' && s.frame !== undefined) handFrom = s.frame;
    // Hidden events.
    const fr = s.frame ?? -1;
    if (k === 'readIn' && fr >= 0) evt = { kind: 'fill', frame: fr, page: s.page };
    else if (k === 'writeBack' && fr >= 0) evt = { kind: 'out', frame: fr, page: s.victim ?? 0 };
    else if (k === 'drop' && fr >= 0) evt = { kind: 'drop', frame: fr, page: s.victim ?? 0 };
    else evt = null;
    // The incoming bytes have the page's own colour, the same as its tile on the SSD.
    fillMat.color.set(evt?.kind === 'fill' ? PAGE_COLOURS[evt.page % PAGE_COLOURS.length] : color);
    cardTop.color.set(evt && evt.kind !== 'fill' ? PAGE_COLOURS[evt.page % PAGE_COLOURS.length] : '#ffffff');
    // What travels on the wires.
    const frameTop = (f: number) => tileC(f).setY(PLATE_Y + 0.2);
    const pteAt = new THREE.Vector3(RAM_X[1], 1.75, -0.3 - RAM_LEN * 0.25);
    const toPte = () => [...M.paths.coreToRam(pteAt)];
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case 'ref':
        path = [P.core, P.mmu];
        break;
      case 'pteRead':
        // The MMU's page walk reads the entry from the page table in RAM.
        path = [P.mmu, ...toPte()];
        break;
      case 'dirtySet':
        path = [P.mmu, ...toPte()];
        break;
      case 'fault':
        path = [P.mmu, P.regs, P.core];
        break;
      case 'access':
      case 'retry':
        path = s.frame === undefined ? null : [P.core, P.mmu, ...M.paths.coreToRam(frameTop(s.frame))];
        break;
      case 'unmap':
      case 'map':
        path = [P.core, ...toPte()];
        break;
      case 'writeSubmit':
      case 'readSubmit':
        path = M.paths.doorbell();
        break;
      case 'writeIrq':
      case 'readIrq':
        path = M.paths.msix();
        break;
      case 'readIn':
        path = s.frame === undefined ? null : M.paths.ssdToRam(frameTop(s.frame));
        break;
      case 'writeBack':
        path = s.frame === undefined ? null : M.paths.ssdToRam(frameTop(s.frame)).reverse();
        break;
      case 'tlbFill':
        path = [P.mmu.clone().setY(P.mmu.y + 0.6), P.mmu];
        break;
      case 'scan':
      case 'victim':
      case 'freeFrame':
        path = s.frame === undefined ? null : [P.core, ...ring('imc'), P.imc, frameTop(s.frame)];
        break;
    }
    // Camera: the chip for TLB and fault work, chip-to-RAM for table and frame work, the whole
    // board while the SSD copies a page.
    {
      const die = CPU_C.clone().setY(DIE_Y);
      if (['tlbHit', 'tlbMiss', 'tlbFill', 'fault', 'ref'].includes(k)) stage.setFocus(die, 0.5);
      else if (k === 'writeSubmit' || k === 'readSubmit' || k === 'writeIrq' || k === 'readIrq') stage.setFocus(die.clone().lerp(SSD_C, 0.5), 0.8);
      else if (dma || k === 'drop') stage.setFocus(stage.wholeView, 1);
      else if (['scan', 'victim', 'freeFrame'].includes(k)) stage.setFocus(PC.clone(), 0.6);
      else stage.setFocus(die.clone().lerp(s.frame !== undefined ? tileC(s.frame) : PC, 0.5).setY(1.6), 0.85);
    }
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  // ---- Callouts --------------------------------------------------------------------------------
  stage.anchorOf = (id) => {
    switch (id as PagingPartId) {
      case 'frames': {
        const { w, d } = plateSize();
        return new THREE.Vector3(PC.x - w / 2 + 0.2, PLATE_Y, PC.z - d / 2 + 0.25);
      }
      case 'pages':
        return pageCenter(0, nPages).setY(PAGES_Y + 0.1);
      case 'hand':
        return hand.position.clone();
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const { w, d } = plateSize();
    const pts = M.boardBounds();
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(PC.x + x, PLATE_Y, PC.z + z));
    const pw = (nPages * PW + (nPages - 1) * PGX) / 2 + 0.2;
    for (const x of [-pw, pw]) pts.push(new THREE.Vector3(SSD_C.x + x, PAGES_Y, SSD_C.z + PAGES_DZ + PD / 2 + 0.2));
    return pts;
  };

  // ---- Per frame -------------------------------------------------------------------------------
  stage.onFrame = ({ frozen, prog, ease }) => {
    M.tlb.animate(prevTlb, curTlb, tlbAnim, ease, PH.evict);
    placeHand(handFrom, handTo, ease);
    fillBar.visible = false;
    card.visible = false;
    if (evt && evt.frame < tiles.length) {
      const fc = tileC(evt.frame);
      if (evt.kind === 'fill') {
        fillBar.position.set(fc.x - TW * 0.46, PLATE_Y + 0.125, fc.z);
        fillBar.scale.x = Math.max(0.001, prog);
        fillBar.visible = prog < 1 || frozen;
      } else if (evt.kind === 'out') {
        card.position.copy(fc).setY(PLATE_Y + 0.2).lerp(pageAt(evt.page), ease);
        card.position.y += Math.sin(Math.PI * ease) * 1.6;
        card.scale.setScalar(1 - ease * 0.6);
        cardTop.opacity = cardSide.opacity = 1;
        card.visible = prog < 1 || frozen;
      } else {
        // Dropped: the SSD already holds the same bytes, so the page just fades from RAM.
        card.position.copy(fc).setY(PLATE_Y + 0.2 + ease * 0.9);
        card.scale.setScalar(1);
        cardTop.opacity = cardSide.opacity = 1 - ease;
        card.visible = ease < 1;
      }
    }
  };

  buildPlate();
  stage.finalize([...M.dynamic, card, fillBar, hand, ...pageTiles.flatMap((t) => [t.top])], [plateGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      dataTex.dispose();
      for (const m of [fillMat, cardTop, cardSide, plateMat, handMat]) m.dispose();
      for (const t of [...tiles, ...pageTiles]) {
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        t.mat.dispose();
      }
    },
  };
}
