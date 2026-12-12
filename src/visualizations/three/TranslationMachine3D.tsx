import * as THREE from 'three';
import type { Frame, VmStep } from '@/simulations/memory/vm';
import { phaseOf, type Phase } from '@/simulations/memory/translationStory';
import { box, polyline } from './hardware';
import { solid } from './realHardware';
import { BLOCKS, BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, blockTop, buildPcMachine, bytesTexture, oneTlbChange, ringAt, tileTexture } from './pcMachine';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';

export { oneTlbChange };

/**
 * The address-translation machine: a cutaway x86-64 CPU (die enlarged), two DDR5 sticks with
 * their 4 KiB frames shown enlarged above them, and the NVMe SSD that holds swap and files.
 * What lights up and what moves is decided only by the engine step it is given.
 */
export type PartId = 'core' | 'regs' | 'io' | 'ring' | 'mmu' | 'pwc' | 'l1i' | 'l1d' | 'l2' | 'l3' | 'imc' | 'bus' | 'ram' | 'frames' | 'ssd' | 'pcie' | 'spreader';

export interface TranslationMachineProps {
  step: VmStep;
  /** Number of TLB entries (cells drawn on the MMU). */
  tlbSize: number;
  callouts: Array<{ id: PartId; n: number; label: string }>;
  frameLabel: (f: Frame, i: number) => { top: string; sub: string };
  /** Text on swap slot i of the SSD: the page it holds, or that it is free. */
  swapLabel: (page: number | undefined, i: number) => { top: string; sub: string };
  /** What travels on the wires in this step; `back` makes it a round trip (a read's answer). */
  flowTag?: (step: VmStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  /** 2D plan: the same machine seen from straight above, nearly without perspective. */
  flat?: boolean;
  /** Fixed fraction of the movement to draw (screenshots); undefined = animate. */
  freeze?: number;
  /** Narrow screens: numbered badges on the parts instead of side columns. */
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  /** Height in px of the panel drawn over the top of the view; the model and labels stay below it. */
  topInset?: number;
  /** Height in px of a caption drawn over the bottom of the view (presenter mode). */
  bottomInset?: number;
  /** Hover card text: what each part is, and the two status lines. */
  partInfo?: { names: Partial<Record<PartId, string>>; about: Partial<Record<PartId, string>>; busy: string; idle: string };
}

const PHASE_HEX: Record<'light' | 'dark', Record<Phase, string>> = {
  light: { split: '#0284c7', lookup: '#d97706', walk: '#dc2626', access: '#475569' },
  dark: { split: '#38bdf8', lookup: '#fbbf24', walk: '#f87171', access: '#a5b4cf' },
};

// ---- Layout (world units; the board lies in the x–z plane) -------------------------------------
const PLATE_Y = 4.3;
const COLS = 4;
const TW = 1.9;
const TD = 1.15;
const GX = 0.22;
const GZ = 0.2;
const PLATE_C = new THREE.Vector3(-5.1, PLATE_Y, -0.3);
const SWAP_Y = 0.55;
/** The enlarged swap plate floats in front of the SSD so it never hides the drive. */
const SWAP_DZ = 2.5;
function tileCenter(i: number, rows: number, pc: THREE.Vector3 = PLATE_C) {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const w = COLS * TW + (COLS - 1) * GX;
  const d = rows * TD + (rows - 1) * GZ;
  return new THREE.Vector3(pc.x - w / 2 + TW / 2 + col * (TW + GX), PLATE_Y + 0.05, pc.z - d / 2 + TD / 2 + row * (TD + GZ));
}

const FRAME_FILL: Record<string, string> = { kernel: '#c7ccd8', table: '#f4c66e', free: '#ffffff', cache: '#8fd3da' };
const REGION_FILL: Record<string, string> = { code: '#9db5f3', heap: '#8fdcb2', stack: '#c9a8f2', libc: '#8fd3da', ntdll: '#8fd3da' };

// The 3D view looks about 30° round from the front and 40° down; the plan looks straight down
// with a narrow lens from far away (almost no perspective).
const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-0.6, 1.4, 0.2), home: new THREE.Vector3(10.5, 19.8, 21) };
const PLAN_TARGET = new THREE.Vector3(0, 0, -2);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 160, 0.08)) };

export function TranslationMachine3D(props: TranslationMachineProps) {
  // The heat spreader's label only shows with the heat spreader.
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildTranslationScene}
      updateDeps={[props.step, props.tlbSize]}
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

/** Builds the machine's parts on the shared stage and returns how to apply one engine step. */
function buildTranslationScene(stage: LabStage, get: () => TranslationMachineProps): StageScene {
  const { scene, rk, flat } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? 'dark' : 'light';
  const dark = stage.dark;
  const PH = PHASE_HEX[theme];
  // In the plan the enlarged frames sit above the board's far edge (over the RAM slots' end),
  // or they would hide the RAM sticks.
  const PC = flat ? new THREE.Vector3(-2.6, PLATE_Y, BOARD.z - BOARD.d / 2 - 3.5) : PLATE_C;
  const tileC = (i: number, r: number) => tileCenter(i, r, PC);

  // ---- The shared PC: board, CPU cutaway, RAM sticks, SSD, wiring ----------------------------
  const M = buildPcMachine(stage, { tlbSize: get().tlbSize, spreader: get().layers.spreader, litColor: PH.walk });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  // L1 instruction TLB and L1 data TLB: one cell each, nearer the core.
  const l1Mats: Record<'L1i' | 'L1d', THREE.MeshStandardMaterial> = {
    L1i: new THREE.MeshStandardMaterial({ color: '#363d50', roughness: 0.5, metalness: 0.1 }),
    L1d: new THREE.MeshStandardMaterial({ color: '#363d50', roughness: 0.5, metalness: 0.1 }),
  };
  {
    const [x, z, w, , h] = BLOCKS.mmu;
    (['L1i', 'L1d'] as const).forEach((id, i) => {
      const cw = (w - 0.3) / 2;
      const cell = solid(rk, cw - 0.08, 0.08, 0.36, l1Mats[id]);
      cell.position.set(CPU_C.x + x - w / 2 + 0.15 + cw / 2 + i * cw, DIE_Y + h, CPU_C.z + z - 0.3);
      scene.add(cell);
    });
  }
  // ---- RAM: two DDR5 sticks and the enlarged frame plate ------------------------------------
  // Dashed ghost lines from the stick to the enlarged plate.
  const plateRows = () => Math.ceil(get().step.frames.length / COLS);
  let rows = plateRows();
  const plateGroup = new THREE.Group();
  // The enlarged plates float above their part, like an exploded view: light, slightly see-through.
  const plateMat = new THREE.MeshStandardMaterial({ color: dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  plateGroup.userData.part = 'frames';
  scene.add(plateGroup);
  const tiles: Array<{ mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments }> = [];
  const buildPlate = () => {
    plateGroup.clear();
    tiles.length = 0;
    rows = plateRows();
    const w = COLS * TW + (COLS - 1) * GX + 0.5;
    const d = rows * TD + (rows - 1) * GZ + 0.5;
    const plate = box(kit, w, 0.06, d, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(PC).setY(PLATE_Y - 0.06);
    plateGroup.add(plate);
    for (const [cx, cz] of [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [-w / 2, d / 2],
      [w / 2, d / 2],
    ]) {
      const g = polyline([new THREE.Vector3(PC.x + cx, PLATE_Y - 0.06, PC.z + cz), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(cz) * RAM_LEN * 0.35)], dashMat);
      g.computeLineDistances();
      plateGroup.add(g);
    }
    for (let i = 0; i < get().step.frames.length; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const t = box(kit, TW, 0.12, TD, { mat });
      t.position.copy(tileC(i, rows)).setY(PLATE_Y);
      const topMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      const top = new THREE.Mesh(new THREE.PlaneGeometry(TW * 0.92, TD * 0.92), topMat);
      top.rotation.x = -Math.PI / 2;
      top.position.copy(tileC(i, rows)).setY(PLATE_Y + 0.13);
      plateGroup.add(t, top);
      tiles.push({ mesh: t.children[0] as THREE.Mesh, mat, top, key: '', edge: t.userData.edges });
    }
  };
  buildPlate();

  // ---- SSD with its swap slots --------------------------------------------------------------
  // Its swap area, enlarged on a plate above it like the RAM frames.
  const swapTiles: Array<{ mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string }> = [];
  const swapPlate = box(kit, 6 * 0.72 + 0.3, 0.05, 0.95, { mat: plateMat, lineMat: kit.faint });
  swapPlate.position.set(SSD_C.x, SWAP_Y - 0.05, SSD_C.z + SWAP_DZ);
  scene.add(swapPlate);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    const t = box(kit, 0.64, 0.1, 0.72, { mat: m });
    const x = SSD_C.x - 1.8 + i * 0.72;
    t.position.set(x, SWAP_Y, SSD_C.z + SWAP_DZ);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.68), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(x, SWAP_Y + 0.11, SSD_C.z + SWAP_DZ);
    scene.add(t, top);
    swapTiles.push({ mat: m, top, key: '' });
  }
  for (const dx of [-1, 1]) {
    const sw = polyline([new THREE.Vector3(SSD_C.x + dx * 2.2, SWAP_Y - 0.05, SSD_C.z + SWAP_DZ - 0.45), new THREE.Vector3(SSD_C.x + dx * 1.6, 0.45, SSD_C.z + 0.4)], dashMat);
    sw.computeLineDistances();
    scene.add(sw);
  }
  const swapAt = (slot: number) => new THREE.Vector3(SSD_C.x - 1.8 + Math.min(5, Math.max(0, slot)) * 0.72, SWAP_Y + 0.12, SSD_C.z + SWAP_DZ);

  // ---- Hidden events ------------------------------------------------------------------------
  // A frame filling up: bytes stream in from the SSD (file or swap), or the kernel zero-fills it.
  const dataTex = bytesTexture(false);
  const zeroTex = bytesTexture(true);
  const fillGeo = new THREE.PlaneGeometry(TW * 0.92, TD * 0.92);
  fillGeo.rotateX(-Math.PI / 2);
  fillGeo.translate(TW * 0.46, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({ map: dataTex, transparent: true, opacity: 0.94, depthWrite: false, toneMapped: false });
  const fillBar = new THREE.Mesh(fillGeo, fillMat);
  // Drawn before the frame's label sheet, so the frame number stays readable while it fills.
  fillBar.renderOrder = -1;
  fillBar.visible = false;
  scene.add(fillBar);
  // A whole page in flight between a RAM frame and a swap slot.
  const cardTop = new THREE.MeshBasicMaterial({ map: dataTex, color: '#8fdcb2', toneMapped: false, transparent: true });
  const cardSide = new THREE.MeshBasicMaterial({ color: '#4c8f6c', transparent: true });
  const card = new THREE.Mesh(new THREE.BoxGeometry(TW * 0.62, 0.1, TD * 0.62), [cardSide, cardSide, cardTop, cardSide, cardSide, cardSide]);
  card.renderOrder = 4;
  card.visible = false;
  scene.add(card);
  /** What the current step does that is otherwise invisible, read from the engine's step. */
  let evt: { kind: 'fill' | 'zero' | 'out' | 'in' | 'drop'; frame: number; slot: number } | null = null;
  let prevTlb: VmStep['tlb'] = [];
  let curTlb: VmStep['tlb'] = [];
  let tlbAnim = false;
  let prevKeySet = false;

  // ---- Paths the data travels ---------------------------------------------------------------
  const { P, ring } = M.paths;
  // A miss in the core's L1 and L2 leaves the core on the ring to the memory controller, then the bus.
  const toFrame = (f: number) => M.paths.coreToRam(tileC(f, rows).setY(PLATE_Y + 0.2));
  const viaCache = (level: string | undefined, from: THREE.Vector3, frame: number | undefined, kind: 'i' | 'd') => {
    if (level === 'L1') return [from, kind === 'i' ? P.l1i : P.l1d];
    if (level === 'L2') return [from, P.l2];
    if (level === 'L3') return [from, P.l2, ...ring('l3'), P.l3];
    return frame === undefined ? [from, P.l2, ...ring('imc'), P.imc] : [from, ...toFrame(frame)];
  };
  /** SSD ↔ RAM by DMA: PCIe lanes, root port, ring, memory controller, memory bus. */
  const ssdToFrame = (f: number) => M.paths.ssdToRam(tileC(f, rows).setY(PLATE_Y + 0.2));

  const { ssdGlow, ramGlow } = M;
  const setGlow = stage.setGlow.bind(stage);
  // ---- Apply one engine step ----------------------------------------------------------------
  const frameFill = (f: Frame) => (f.kind === 'user' ? (REGION_FILL[f.region ?? ''] ?? '#a9c1f5') : FRAME_FILL[f.kind]);
  /** Parts that do something in the current step (for the hover card). */
  const busyParts = stage.busy;
  let lastKey = '';
  const update = () => {
    const { step: s, tlbSize, layers, frameLabel } = get();
    const ph = phaseOf(s.kind);
    const color = PH[ph];
    if (tlbSize !== M.tlb.n) M.tlb.resize(tlbSize);
    if (plateRows() !== rows || tiles.length !== s.frames.length) buildPlate();
    // Die blocks: light the ones this step uses.
    const lit = new Set<string>();
    if (s.kind === 'access') lit.add('core');
    if (ph === 'lookup' || s.kind === 'tlbFill') lit.add('mmu');
    if (s.kind === 'pwcHit') lit.add('pwc');
    if (s.kind === 'fault' || s.kind === 'allocTable' || s.kind === 'zeroFill' || s.kind === 'pteSet' || s.kind === 'mapCache') lit.add('core');
    if ((s.kind === 'walk' || s.kind === 'physical') && s.cache) {
      lit.add(s.kind === 'walk' ? 'mmu' : 'core');
      const lv = s.cache.level;
      lit.add(lv === 'L1' ? (s.cache.kind === 'i' ? 'l1i' : 'l1d') : lv === 'L2' ? 'l2' : lv === 'L3' ? 'l3' : 'imc');
    }
    if (s.kind === 'nvmeSubmit' || s.kind === 'irq') {
      lit.add('io');
      lit.add('core');
    }
    if (s.kind === 'adSet') lit.add('mmu');
    if (s.kind === 'readFile' || s.kind === 'swapIn' || (s.kind === 'reclaim' && s.data.action === 'swapOut')) {
      lit.add('imc');
      lit.add('io');
    }
    // CR3 gives the walk its first table; on a fault the CPU writes the address into CR2.
    if ((s.kind === 'walk' && s.level === 4) || s.kind === 'fault') lit.add('regs');
    if (s.kind === 'fault') lit.add('mmu');
    for (const [id, m] of Object.entries(blockMats)) {
      m.color.set(lit.has(id) ? color : BLOCK_BASE[id]);
      setGlow(m, lit.has(id), color);
    }
    const ssdOn = ['nvmeSubmit', 'readFile', 'swapIn', 'irq'].includes(s.kind) || (s.kind === 'reclaim' && s.data.action === 'swapOut');
    const ramOn = ssdOn || ((s.kind === 'walk' || s.kind === 'physical' || s.kind === 'adSet') && s.cache?.level === 'RAM') || ['allocTable', 'zeroFill', 'pteSet'].includes(s.kind);
    ssdGlow.target = ssdOn && s.kind !== 'irq' ? 0.85 : 0;
    ramGlow.target = ramOn && s.kind !== 'nvmeSubmit' && s.kind !== 'irq' ? 0.7 : 0;
    ssdGlow.m.color.set(color);
    ramGlow.m.color.set(color);
    // TLB cells: contents and hit.
    const vpn = Math.floor(s.va / 4096);
    // The slots stay dark; the entry chips on them show what is cached (see the loop).
    M.tlb.mats.forEach((m) => m.color.set(s.kind === 'stlbHit' || s.kind === 'stlbMiss' ? '#3a4360' : '#262c3a'));
    const hitVpn = s.kind === 'stlbHit' || s.kind === 'tlbFill' ? vpn : -1;
    M.tlb.chips.forEach((c, i) => c.mat.color.set(i < s.tlb.length && s.tlb[i].vpn === hitVpn ? PH.lookup : '#dfe7f8'));
    for (const id of ['L1i', 'L1d'] as const) {
      const e = (id === 'L1i' ? s.itlb : s.dtlb)[0];
      const mine = (s.op === 'fetch') === (id === 'L1i');
      const on = mine && ((s.kind === 'tlbHit' && e?.vpn === vpn) || s.kind === 'tlbFill' || (s.kind === 'stlbHit' && e?.vpn === vpn));
      const miss = mine && s.kind === 'tlbMiss';
      l1Mats[id].color.set(on ? PH.lookup : miss ? PH.walk : e ? '#9fb1d9' : '#363d50');
    }
    // Frame tiles.
    s.frames.forEach((f, i) => {
      const tile = tiles[i];
      if (!tile) return;
      // The frame this step reads or writes (a table during the walk, the data frame later).
      const active = s.frame === i && s.kind !== 'access' && s.kind !== 'tlbFill';
      tile.mat.color.set(active ? color : frameFill(f));
      setGlow(tile.mat, active, color);
      const { top, sub } = frameLabel(f, i);
      const key = `${top}|${sub}|${active}|${theme}`;
      if (key !== tile.key) {
        tile.key = key;
        const tm = tile.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = tileTexture(top, sub, active ? '#ffffff' : '#1e2a4a');
        tm.needsUpdate = true;
      }
      tile.edge.material = active ? litLine : kit.line;
    });
    // Swap slots.
    swapTiles.forEach((t, i) => {
      const page = s.swap[i] !== undefined && s.swap[i] >= 0 ? s.swap[i] : undefined;
      t.mat.color.set(page !== undefined ? '#8fdcb2' : '#ffffff');
      const { top, sub } = get().swapLabel(page, i);
      const k2 = `${top}|${sub}`;
      if (k2 !== t.key) {
        t.key = k2;
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.map = tileTexture(top, sub, '#1e2a4a');
        tm.needsUpdate = true;
      }
    });
    // Bus traces carry the walk / access / DMA.
    const busOn = layers.flow && ((s.cache?.level === 'RAM' && (s.kind === 'walk' || s.kind === 'physical' || s.kind === 'adSet')) || ['allocTable', 'zeroFill', 'pteSet', 'readFile', 'swapIn', 'reclaim'].includes(s.kind));
    busLit.color.set(color);
    litLine.color.set(color);
    for (const t of busTraces) t.material = busOn ? busLit : traceMat;
    const pcieOn = layers.flow && (s.kind === 'readFile' || s.kind === 'swapIn' || s.kind === 'nvmeSubmit' || s.kind === 'irq' || (s.kind === 'reclaim' && s.data.action === 'swapOut'));
    for (const t of pcieTraces) t.material = pcieOn ? busLit : traceMat;
    const ringOn = layers.flow && (busOn || pcieOn || ((s.kind === 'walk' || s.kind === 'physical' || s.kind === 'adSet') && s.cache?.level === 'L3'));
    ringLit.color.set(color);
    for (const r of ringParts) r.material = ringOn ? ringLit : ringMat;
    // What each part is doing now, independent of the Data flow switch.
    {
      const busUse = (s.cache?.level === 'RAM' && (s.kind === 'walk' || s.kind === 'physical' || s.kind === 'adSet')) || ['allocTable', 'zeroFill', 'pteSet', 'readFile', 'swapIn', 'reclaim'].includes(s.kind);
      const pcieUse = ['readFile', 'swapIn', 'nvmeSubmit', 'irq'].includes(s.kind) || (s.kind === 'reclaim' && s.data.action === 'swapOut');
      busyParts.clear();
      for (const id of lit) busyParts.add(id);
      if (lit.has('l1i') || lit.has('l1d')) busyParts.add(s.op === 'fetch' ? 'l1i' : 'l1d');
      if (ramOn) busyParts.add('ram');
      if (s.frame !== undefined && s.kind !== 'access' && s.kind !== 'tlbFill') busyParts.add('frames');
      if (ssdOn) busyParts.add('ssd');
      if (busUse) busyParts.add('bus');
      if (pcieUse) busyParts.add('pcie');
      if (busUse || pcieUse || ((s.kind === 'walk' || s.kind === 'physical' || s.kind === 'adSet') && s.cache?.level === 'L3')) busyParts.add('ring');
    }
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    // The dots: what travels in this step.
    stage.setTrainColor(color);
    // NAND flash lights while the SSD reads or writes a page.
    setGlow(rk.m.nandTop, ssdOn && s.kind !== 'nvmeSubmit' && s.kind !== 'irq', color);
    const key = `${s.n}:${s.kind}:${s.level ?? ''}:${s.frame ?? ''}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    // TLB: animate from what the previous step held to what this one holds, but only when that is
    // one real TLB operation (after a jump, or on the first draw, the entries simply sit in place).
    const shown = prevKeySet;
    prevKeySet = true;
    prevTlb = curTlb;
    curTlb = s.tlb;
    tlbAnim = shown && oneTlbChange(prevTlb.map((e) => e.vpn), curTlb.map((e) => e.vpn));
    if (!tlbAnim) prevTlb = curTlb;
    // Events the engine reports: which frame fills, which page goes to or comes from swap.
    const fr = s.frame ?? -1;
    if (s.kind === 'readFile' || (s.kind === 'swapIn' && fr >= 0)) evt = { kind: s.kind === 'readFile' ? 'fill' : 'in', frame: fr, slot: Number(s.data.slot ?? -1) };
    else if ((s.kind === 'zeroFill' || s.kind === 'allocTable') && fr >= 0) evt = { kind: 'zero', frame: fr, slot: -1 };
    else if (s.kind === 'reclaim' && fr >= 0) {
      const victim = Math.floor(Number(s.data.victim ?? 0) / 4096);
      evt = s.data.action === 'swapOut' ? { kind: 'out', frame: fr, slot: s.swap.indexOf(victim) } : { kind: 'drop', frame: fr, slot: -1 };
    } else evt = null;
    fillMat.map = evt?.kind === 'zero' ? zeroTex : dataTex;
    // Zeros on slate, data on the phase colour: the frame's white label stays readable on both.
    fillMat.color.set(evt?.kind === 'zero' ? '#6b7a99' : color);
    fillMat.needsUpdate = true;
    let path: THREE.Vector3[] | null = null;
    const kind: 'i' | 'd' = s.op === 'fetch' ? 'i' : 'd';
    switch (s.kind) {
      case 'access':
        path = [P.core, P.mmu];
        break;
      case 'pwcHit':
        path = [P.mmu, P.pwc, P.mmu];
        break;
      case 'fault':
        path = [P.mmu, P.regs, P.core];
        break;
      case 'nvmeSubmit':
        // The core writes the doorbell register in the SSD's controller (MMIO over PCIe).
        path = M.paths.doorbell();
        break;
      case 'irq':
        // The SSD's MSI-X message travels back up the link to the core.
        path = M.paths.msix();
        break;
      case 'adSet': {
        const pt = s.frame;
        path = pt === undefined ? null : s.cache?.level === 'RAM' ? [P.mmu, ...toFrame(pt)] : viaCache(s.cache?.level, P.mmu, pt, 'd');
        break;
      }
      case 'walk':
        path = s.cache?.level === 'RAM' ? [P.mmu, ...toFrame(s.frame ?? 0)] : viaCache(s.cache?.level, P.mmu, s.frame, 'd');
        break;
      case 'allocTable':
      case 'zeroFill':
        path = s.frame === undefined ? null : [P.core, ...toFrame(s.frame)];
        break;
      case 'pteSet': {
        // The new entry is written into the page table (PT), not into the page it points to.
        const pt = s.path[3] ?? s.frame;
        path = pt === undefined || pt === null ? null : [P.core, ...toFrame(pt)];
        break;
      }
      case 'readFile':
      case 'swapIn':
        path = s.frame === undefined ? null : ssdToFrame(s.frame);
        break;
      case 'reclaim':
        path = s.frame === undefined ? null : s.data.action === 'swapOut' ? ssdToFrame(s.frame).reverse() : null;
        break;
      case 'tlbFill':
        path = [P.mmu.clone().setY(P.mmu.y + 0.6), P.mmu];
        break;
      case 'physical':
        path = s.cache?.level === 'RAM' ? [P.mmu, ...toFrame(s.frame ?? 0)] : viaCache(s.cache?.level, P.mmu, s.frame, kind);
        break;
    }
    // Where the camera looks: the chip for lookups and cache hits, chip-to-RAM for memory reads and
    // kernel writes, chip-to-SSD for the doorbell and interrupt, the whole board for a DMA copy.
    {
      const die = CPU_C.clone().setY(DIE_Y);
      const frameAt = s.frame !== undefined ? tileC(s.frame, rows) : PC.clone();
      const inCache = s.cache !== undefined && s.cache.level !== 'RAM';
      if (['access', 'tlbHit', 'tlbMiss', 'stlbHit', 'stlbMiss', 'tlbFill', 'pwcHit', 'fault'].includes(s.kind) || inCache) {
        stage.setFocus(die, 0.5);
      } else if (s.kind === 'nvmeSubmit' || s.kind === 'irq') {
        stage.setFocus(die.clone().lerp(SSD_C, 0.5), 0.8);
      } else if (s.kind === 'readFile' || s.kind === 'swapIn' || s.kind === 'reclaim') {
        stage.setFocus(stage.wholeView, 1);
      } else {
        stage.setFocus(die.clone().lerp(frameAt, 0.5).setY(1.6), 0.85);
      }
    }
    stage.travel(path, get().flowTag?.(s) ?? null);
  };


  // ---- Callouts: where each leader line ends -----------------------------------------------
  const anchorOf = (id: PartId): THREE.Vector3 => {
    switch (id) {
      case 'core':
      case 'regs':
      case 'io':
        return blockTop(id);
      case 'ring':
        return ringAt('l3').setX(CPU_C.x + 0.2);
      case 'mmu':
      case 'pwc':
      case 'l1i':
      case 'l1d':
      case 'l2':
      case 'l3':
      case 'imc':
        return blockTop(id);
      case 'bus':
        return new THREE.Vector3((CPU_C.x - 2.6 + RAM_X[1]) / 2 + 0.5, 0.2, CPU_C.z - 1.2);
      case 'ram':
        return new THREE.Vector3(RAM_X[0], 1.2, -0.3 - RAM_LEN * 0.42);
      case 'frames':
        return new THREE.Vector3(PC.x - 2.3, PLATE_Y, PC.z - 2.4);
      case 'ssd':
        return new THREE.Vector3(SSD_C.x - 1.2, 0.45, SSD_C.z + 0.3);
      case 'pcie':
        return new THREE.Vector3(CPU_C.x + 1.2, 0.2, SSD_C.z - 0.8);
      case 'spreader':
        return new THREE.Vector3(CPU_C.x + 2.05, 2.75, CPU_C.z);
    }
  };
  stage.anchorOf = (id) => anchorOf(id as PartId);
  // The whole machine, for fitting the camera and placing the label columns.
  const bounds = () => {
    const rowsNow = plateRows();
    const pw = (COLS * TW + (COLS - 1) * GX) / 2 + 0.3;
    const pd = (rowsNow * TD + (rowsNow - 1) * GZ) / 2 + 0.3;
    const pts: THREE.Vector3[] = [];
    for (const x of [BOARD.x - BOARD.w / 2, BOARD.x + BOARD.w / 2]) for (const z of [BOARD.z - BOARD.d / 2, BOARD.z + BOARD.d / 2]) pts.push(new THREE.Vector3(x, 0, z));
    for (const x of [-pw, pw]) for (const z of [-pd, pd]) pts.push(new THREE.Vector3(PC.x + x, PLATE_Y, PC.z + z));
    for (const x of [-2.3, 2.3]) pts.push(new THREE.Vector3(SSD_C.x + x, SWAP_Y, SSD_C.z + SWAP_DZ + 0.5));
    if (get().layers.spreader) pts.push(CPU_C.clone().setY(2.8));
    return pts;
  };
  stage.bounds = bounds;

  // ---- Per frame: the hidden events, timed by the step's progress ---------------------------
  stage.onFrame = ({ frozen, prog, ease }) => {
    // TLB entry chips.
    M.tlb.animate(prevTlb.map((e) => e.vpn), curTlb.map((e) => e.vpn), tlbAnim, ease, PH.walk);
    // Frame filling, page moving to or from swap, page dropped.
    fillBar.visible = false;
    card.visible = false;
    if (evt && evt.frame < tiles.length) {
      const fc = tileC(evt.frame, rows);
      if (evt.kind === 'fill' || evt.kind === 'zero' || evt.kind === 'in') {
        fillBar.position.set(fc.x - TW * 0.46, PLATE_Y + 0.125, fc.z);
        fillBar.scale.x = Math.max(0.001, evt.kind === 'zero' ? ease : prog);
        fillBar.visible = prog < 1 || frozen;
      }
      if ((evt.kind === 'out' || evt.kind === 'in') && evt.slot >= 0) {
        const a = evt.kind === 'out' ? fc.clone().setY(PLATE_Y + 0.2) : swapAt(evt.slot);
        const b = evt.kind === 'out' ? swapAt(evt.slot) : fc.clone().setY(PLATE_Y + 0.2);
        card.position.copy(a).lerp(b, ease);
        card.position.y += Math.sin(Math.PI * ease) * 1.6;
        // Full frame size over RAM, swap-slot size over the SSD.
        card.scale.setScalar(evt.kind === 'out' ? 1 - ease * 0.55 : 0.45 + ease * 0.55);
        card.visible = prog < 1 || frozen;
      }
      if (evt.kind === 'drop') {
        card.position.copy(fc).setY(PLATE_Y + 0.2 + ease * 0.9);
        card.scale.setScalar(1);
        cardTop.opacity = cardSide.opacity = 1 - ease;
        card.visible = ease < 1;
      } else cardTop.opacity = cardSide.opacity = 1;
    }
  };

  // Everything that moves, hides or swaps material stays separate; the rest is merged.
  stage.finalize([...M.dynamic, card, fillBar], [plateGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      for (const t of [dataTex, zeroTex]) t.dispose();
      for (const m of [fillMat, cardTop, cardSide]) m.dispose();
    },
  };
}
