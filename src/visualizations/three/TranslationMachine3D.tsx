import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { Frame, VmStep } from '@/simulations/memory/vm';
import { phaseOf, type Phase } from '@/simulations/memory/translationStory';
import { layoutCallouts } from '@/visualizations/sheet/calloutLayout';
import { PALETTES, box, copperTrace, polyline } from './hardware';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addRealLights, boardSilk, contactShadow, dieTexture, ihsTexture, makeRealKit, packagePads, realBoard, realDimm, realSocket, realSsd, realVrm, solid } from './realHardware';
import { Mover, smoothK } from './motion';
import { useMotionBudget } from './motionBudget';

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
const CPU_C = new THREE.Vector3(4.6, 0, -0.4);
const DIE_Y = 0.38;
/** Die blocks: centre (x, z) relative to the CPU, size (w, d), height. */
const BLOCKS: Record<'core' | 'regs' | 'mmu' | 'pwc' | 'l1i' | 'l1d' | 'l2' | 'l3' | 'imc' | 'io', [number, number, number, number, number]> = {
  core: [-1.175, -1.05, 1.05, 1.2, 0.22],
  /** Control registers: CR3 (where the PML4 is) and CR2 (the address of the last page fault). */
  regs: [-0.42, -1.05, 0.4, 1.2, 0.2],
  mmu: [0.85, -1.05, 1.6, 1.2, 0.16],
  pwc: [0.85, -0.12, 1.6, 0.46, 0.14],
  l1i: [-1.33, -0.12, 0.74, 0.46, 0.14],
  l1d: [-0.57, -0.12, 0.74, 0.46, 0.14],
  l2: [-0.95, 0.55, 1.5, 0.66, 0.14],
  imc: [0.85, 0.55, 1.6, 0.66, 0.14],
  l3: [-0.55, 1.5, 2.3, 0.6, 0.1],
  /** PCIe root port: where the lanes from the SSD enter the chip. */
  io: [1.2, 1.5, 1.0, 0.6, 0.1],
};
const RAM_X = [-1.9, -1.1];
const RAM_LEN = 8.2;
const PLATE_Y = 4.3;
const COLS = 4;
const TW = 1.9;
const TD = 1.15;
const GX = 0.22;
const GZ = 0.2;
const PLATE_C = new THREE.Vector3(-5.1, PLATE_Y, -0.3);
const SSD_C = new THREE.Vector3(-4.6, 0.18, 4.5);
const SWAP_Y = 0.55;
/** The enlarged swap plate floats in front of the SSD so it never hides the drive. */
const SWAP_DZ = 2.5;
/** Height in px kept free along the bottom of the view for the playback and zoom buttons. */
const BOTTOM_BAR = 40;
/** Board: centre (x, z) and size. Just covers the SSD slot (x −7.1), the RAM slots (z −4.9…4.2), the SSD (z 5.0) and the socket lever (x 7.5). */
const BOARD = { x: 0.15, z: 0.2, w: 15.5, d: 10.4 };

/** z of the on-die ring (in the gap between the L2 / memory-controller row and the L3 / root-port row). */
const RING_Z = 1.0;
/** Ring stops: where each unit joins the ring (x relative to the CPU centre). */
const RING_STOP = { core: -0.95, l3: -0.55, imc: 0.85, io: 1.2 } as const;
const ringAt = (k: keyof typeof RING_STOP, dz = 0) => new THREE.Vector3(CPU_C.x + RING_STOP[k], DIE_Y + 0.03, CPU_C.z + RING_Z + dz);
const blockTop = (id: keyof typeof BLOCKS) => {
  const [x, z, , , h] = BLOCKS[id];
  return new THREE.Vector3(CPU_C.x + x, DIE_Y + h + 0.02, CPU_C.z + z);
};

function tileCenter(i: number, rows: number, pc: THREE.Vector3 = PLATE_C) {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const w = COLS * TW + (COLS - 1) * GX;
  const d = rows * TD + (rows - 1) * GZ;
  return new THREE.Vector3(pc.x - w / 2 + TW / 2 + col * (TW + GX), PLATE_Y + 0.05, pc.z - d / 2 + TD / 2 + row * (TD + GZ));
}

/** Text drawn on a canvas, used as the label on top of a frame tile. */
/**
 * True when `b` follows from `a` by one TLB operation of the engine: an entry put first (a fill,
 * dropping the last one if full, or an LRU move on a hit), or one entry removed (invalidation).
 */
export function oneTlbChange(a: number[], b: number[]): boolean {
  if (a.length === b.length && a.every((v, i) => v === b[i])) return false;
  if (b.length === a.length - 1) return a.filter((v) => b.includes(v)).length === b.length && a.filter((v) => !b.includes(v)).length === 1 && a.filter((v) => b.includes(v)).every((v, i) => b[i] === v);
  if (b.length === 0) return false;
  const rest = a.filter((v) => v !== b[0]);
  const tail = b.slice(1);
  return tail.length <= rest.length && tail.every((v, i) => v === rest[i]) && (tail.length === rest.length || tail.length === rest.length - 1);
}

/**
 * What a 4 KiB page holds, as a hex dump: random-looking bytes for a page read from its file or
 * from swap, all zeros for a fresh anonymous page (the kernel zero-fills it before mapping).
 */
function bytesTexture(zero: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 156;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 156);
  g.fillStyle = zero ? 'rgba(125,141,176,0.7)' : 'rgba(30,42,74,0.45)';
  g.font = '600 27px "IBM Plex Mono", Consolas, monospace';
  let seed = 4242;
  const byte = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return ((seed >>> 16) & 255).toString(16).padStart(2, '0');
  };
  for (let row = 0; row < 5; row++) {
    const line = Array.from({ length: 5 }, () => (zero ? '00' : byte())).join(' ');
    g.fillText(line, 14, 32 + row * 29);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function tileTexture(top: string, sub: string, ink: string) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 156;
  const g = c.getContext('2d')!;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Big type: the tile is only about 50 px wide on screen and seen at an angle.
  g.font = '800 70px ui-monospace, Consolas, monospace';
  g.fillText(top, 128, 50);
  g.font = '700 50px ui-monospace, Consolas, monospace';
  g.fillText(sub.length > 7 ? sub.slice(0, 7) : sub, 128, 116);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const FRAME_FILL: Record<string, string> = { kernel: '#c7ccd8', table: '#f4c66e', free: '#ffffff', cache: '#8fd3da' };
/** Real-looking colours of the die's units when idle (silicon tones, cache arrays slightly warmer). */
const BLOCK_BASE: Record<string, string> = { core: '#7684a8', regs: '#5f6f9c', io: '#71806c', mmu: '#8a9bc2', pwc: '#9aa8c6', l1i: '#a99568', l1d: '#a99568', l2: '#8f8160', l3: '#6f7c66', imc: '#7d7290' };

const REGION_FILL: Record<string, string> = { code: '#9db5f3', heap: '#8fdcb2', stack: '#c9a8f2', libc: '#8fd3da', ntdll: '#8fd3da' };

export function TranslationMachine3D(props: TranslationMachineProps) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<SVGSVGElement>(null);
  const labelBox = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const budget = useMotionBudget();
  const latest = useRef({ ...props, budget });
  latest.current = { ...props, budget };
  const api = useRef<{ update: () => void; zoom: (f: number) => void; reset: () => void } | null>(null);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const introPlayed = useRef(false);
  const hoverRef = useRef<HTMLDivElement>(null);
  // Bumped when the browser restores a lost WebGL context: the scene is then built again.
  const [glEpoch, setGlEpoch] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const el = host.current!;
    const theme = dark ? 'dark' : 'light';
    const palette = PALETTES[theme];
    const PH = PHASE_HEX[theme];
    const rk = makeRealKit(dark);
    const kit = rk.kit;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(palette.bg, 0);
    el.prepend(renderer.domElement);
    // If the browser drops the context anyway (GPU reset, too many tabs), ask for it back and rebuild.
    const onLost = (e: Event) => e.preventDefault();
    const onRestored = () => setGlEpoch((n) => n + 1);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);
    Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    const scene = new THREE.Scene();
    const disposeLights = addRealLights(scene, renderer);
    // The parts do not move, so the shadows are drawn once per step, not on every frame: on a
    // laptop's built-in graphics that is most of the frame's cost.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const flat = !!latest.current.flat;
    // In the plan the enlarged frames sit above the board's far edge (over the RAM slots' end),
    // or they would hide the RAM sticks.
    const PC = flat ? new THREE.Vector3(-2.6, PLATE_Y, BOARD.z - BOARD.d / 2 - 3.5) : PLATE_C;
    const tileC = (i: number, r: number) => tileCenter(i, r, PC);
    // A narrow lens from far away is almost free of perspective: a plan drawing.
    // Near plane well away in the plan: the board's thin printed layers then never flicker.
    const camera = new THREE.PerspectiveCamera(flat ? 10 : 30, 1, flat ? 60 : 0.5, 2000);
    // About 30° round from the front and 40° down: wide enough to fill the stage, steep enough that
    // the tops of the die blocks and frame tiles stay readable.
    const TARGET = flat ? new THREE.Vector3(0, 0, -2) : new THREE.Vector3(-0.6, 1.4, 0.2);
    // Plan: straight down, with the far edge of the board at the top of the screen.
    const HOME = flat ? TARGET.clone().add(new THREE.Vector3(0, 160, 0.08)) : new THREE.Vector3(10.5, 19.8, 21);
    camera.position.copy(HOME);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(TARGET);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 10;
    controls.maxDistance = 60;
    controls.enableRotate = !flat;
    controls.update();

    // ---- Board ------------------------------------------------------------------------------
    // Only as big as the parts need: an oversized board just pushes the parts into a corner.
    const board = realBoard(rk, BOARD.w, BOARD.d);
    board.position.set(BOARD.x, 0, BOARD.z);
    scene.add(board);
    // What is printed on the board: traces under the mask, reference names and part outlines.
    const bx = (x: number) => x - BOARD.x;
    const bz = (z: number) => z - BOARD.z;
    const silk = boardSilk(
      BOARD.w,
      BOARD.d,
      [
        { text: 'CPU1', x: bx(CPU_C.x - 1.9), z: bz(CPU_C.z + 3.05), size: 0.3 },
        { text: 'DIMM_A1', x: bx(RAM_X[0] - 0.52), z: bz(-2.6), size: 0.24, vertical: true },
        { text: 'DIMM_B1', x: bx(RAM_X[1] + 0.52), z: bz(-2.6), size: 0.24, vertical: true },
        { text: 'M2_1  PCIe 4.0 x4', x: bx(SSD_C.x - 0.4), z: bz(SSD_C.z - 0.95), size: 0.22 },
        { text: 'PHASE 1-7', x: bx(CPU_C.x - 2.9), z: bz(CPU_C.z - 3.75), size: 0.18 },
        { text: 'REV 1.02', x: BOARD.w / 2 - 1.1, z: BOARD.d / 2 - 0.45, size: 0.2 },
      ],
      [
        { x: bx(CPU_C.x), z: bz(CPU_C.z), w: 5.6, d: 5.6 },
        { x: bx(SSD_C.x - 0.1), z: bz(SSD_C.z), w: 5.15, d: 1.3 },
      ],
      [{ x: bx(CPU_C.x), z: bz(CPU_C.z), w: 5.4, d: 5.4 }],
    );
    silk.position.set(BOARD.x, 0.1815, BOARD.z);
    scene.add(silk);
    // Soft shadows where each part meets the board.
    const shade = (w: number, d: number, x: number, z: number) => {
      const s = contactShadow(rk, w, d);
      s.position.set(x, 0.1825, z);
      scene.add(s);
    };
    shade(5.2, 5.2, CPU_C.x, CPU_C.z);
    for (const x of RAM_X) shade(0.46, RAM_LEN + 0.5, x, -0.3);
    shade(4.8, 1.05, SSD_C.x - 0.1, SSD_C.z);
    shade(4.4, 1.2, CPU_C.x, CPU_C.z - 3.5);
    // Power stage beside the socket: chokes and solid capacitors, as on every real board.
    const vrm = realVrm(rk, 7, 'x');
    vrm.position.set(CPU_C.x, 0.18, CPU_C.z - 3.75);
    scene.add(vrm);

    // ---- CPU cutaway: socket, package, die and its blocks ------------------------------------
    const socket = realSocket(rk, 5.2);
    socket.position.copy(CPU_C).setY(0.18);
    // Package substrate (green, with gold capacitor pads) and the bare silicon die on it.
    const pkg = solid(rk, 4.6, 0.1, 4.6, rk.m.substrate);
    pkg.position.copy(CPU_C).setY(0.24);
    const pads = packagePads(rk, 4.6, 0.34);
    pads.position.set(CPU_C.x, 0, CPU_C.z);
    const die = solid(rk, 3.7, 0.04, 3.7, rk.m.silicon);
    die.position.copy(CPU_C).setY(0.34);
    scene.add(socket, pkg, pads, die);
    const blockMats: Record<string, THREE.MeshStandardMaterial> = {};
    // Caches and the page-walk cache are memory arrays; the core, registers, MMU logic, memory
    // controller and root port are logic. Each gets the matching die-photo pattern.
    const SRAM = new Set(['l1i', 'l1d', 'l2', 'l3', 'pwc']);
    const dieTex: THREE.Texture[] = [];
    for (const [id, [x, z, w, d, h]] of Object.entries(BLOCKS)) {
      const map = dieTexture(SRAM.has(id) ? 'sram' : 'logic', w, d);
      dieTex.push(map);
      const m = new THREE.MeshStandardMaterial({ color: BLOCK_BASE[id], map, roughness: 0.42, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      blockMats[id] = m;
      const b = solid(rk, w, h, d, m);
      b.position.set(CPU_C.x + x, DIE_Y, CPU_C.z + z);
      b.userData.part = id;
      scene.add(b);
    }
    // The ring: two lanes (one each way) joining the core, the L3 slices, the memory controller and
    // the PCIe root port, with a stop for each.
    const ringMat = new THREE.MeshBasicMaterial({ color: '#d7dde9' });
    const ringLit = new THREE.MeshBasicMaterial({ color: PH.walk, toneMapped: false });
    const ringParts: THREE.Mesh[] = [];
    for (const dz of [-0.035, 0.035]) {
      for (const m of copperTrace([new THREE.Vector3(CPU_C.x - 1.78, DIE_Y + 0.025, CPU_C.z + RING_Z + dz), new THREE.Vector3(CPU_C.x + 1.78, DIE_Y + 0.025, CPU_C.z + RING_Z + dz)], 0.04, ringMat)) {
        scene.add(m);
        m.userData.part = 'ring';
        ringParts.push(m);
      }
    }
    for (const k of Object.keys(RING_STOP) as Array<keyof typeof RING_STOP>) {
      const stop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.16), ringMat);
      stop.position.copy(ringAt(k)).setY(DIE_Y + 0.03);
      scene.add(stop);
      stop.userData.part = 'ring';
      ringParts.push(stop);
    }
    // Register file and ALU lanes etched on the core, ways etched on the L3.
    const etch = (x0: number, z0: number, x1: number, z1: number, y: number) => scene.add(polyline([new THREE.Vector3(x0, y, z0), new THREE.Vector3(x1, y, z1)], kit.faint));
    for (let i = 1; i < 6; i++) etch(CPU_C.x - 1.68, CPU_C.z - 1.62 + i * 0.19, CPU_C.x - 0.67, CPU_C.z - 1.62 + i * 0.19, DIE_Y + 0.225);
    for (let i = 1; i < 8; i++) etch(CPU_C.x - 1.7 + i * 0.2875, CPU_C.z + 1.22, CPU_C.x - 1.7 + i * 0.2875, CPU_C.z + 1.78, DIE_Y + 0.105);
    // The two control registers as two cells on their block.
    for (const dz of [-0.28, 0.28]) {
      const cell = solid(rk, 0.28, 0.05, 0.46, rk.m.silicon);
      cell.position.set(CPU_C.x + BLOCKS.regs[0], DIE_Y + BLOCKS.regs[4], CPU_C.z + BLOCKS.regs[1] + dz);
      scene.add(cell);
    }
    // TLB entries as cells on the MMU.
    const tlbCells: THREE.Mesh[] = [];
    const tlbMats: THREE.MeshStandardMaterial[] = [];
    // Entries sit on the slots as small chips. When an entry is added, the others shift one slot
    // along and the least recently used one is pushed off the end: the engine's own LRU order.
    const tlbChips: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
    const chipGeo = new THREE.BoxGeometry(1, 0.1, 0.32);
    chipGeo.translate(0, 0.05, 0);
    const slotPos = (i: number, out: THREE.Vector3) => {
      const [x, z, w, , h] = BLOCKS.mmu;
      const cw = (w - 0.3) / tlbN;
      return out.set(CPU_C.x + x - w / 2 + 0.15 + cw / 2 + i * cw, DIE_Y + h + 0.08, CPU_C.z + z + 0.25);
    };
    const makeTlb = (n: number) => {
      for (const c of tlbCells) scene.remove(c.parent!);
      for (const c of tlbChips) {
        scene.remove(c.mesh);
        c.mat.dispose();
      }
      tlbChips.length = 0;
      tlbCells.length = 0;
      tlbMats.length = 0;
      const [x, z, w, , h] = BLOCKS.mmu;
      const cw = (w - 0.3) / n;
      // One chip per slot plus one for the entry being pushed out.
      for (let i = 0; i <= n; i++) {
        const mat = new THREE.MeshStandardMaterial({ color: '#dfe7f8', roughness: 0.4, metalness: 0.05, transparent: true, emissive: '#3a4a70', emissiveIntensity: 0.4 });
        const mesh = new THREE.Mesh(chipGeo, mat);
        mesh.scale.x = cw - 0.14;
        mesh.visible = false;
        mesh.renderOrder = 2;
        scene.add(mesh);
        tlbChips.push({ mesh, mat });
      }
      for (let i = 0; i < n; i++) {
        const m = new THREE.MeshStandardMaterial({ color: '#363d50', roughness: 0.5, metalness: 0.1 });
        const cell = solid(rk, cw - 0.06, 0.08, 0.42, m);
        // Rebuilt when the TLB size changes: keep its outline out of the merged one.
        cell.userData.dynamic = true;
        cell.position.set(CPU_C.x + x - w / 2 + 0.15 + cw / 2 + i * cw, DIE_Y + h, CPU_C.z + z + 0.25);
        scene.add(cell);
        tlbCells.push(cell.children[0] as THREE.Mesh);
        tlbMats.push(m);
      }
    };
    let tlbN = latest.current.tlbSize;
    makeTlb(tlbN);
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
    // The heat spreader, lifted off and drawn as a ghost.
    const spreader = new THREE.Group();
    const sg = new THREE.BoxGeometry(4.1, 0.34, 4.1);
    const dashMat = new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.18, gapSize: 0.12 });
    const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(sg), dashMat);
    ghost.computeLineDistances();
    spreader.add(ghost);
    // The integrated heat spreader is nickel-plated copper; drawn see-through so the die stays visible.
    const ihsMap = ihsTexture(['x86-64', '8 CORES  4.0 GHz']);
    const ihs = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#ffffff', map: ihsMap, metalness: 0.85, roughness: 0.38, transparent: true, opacity: 0.3, depthWrite: false }));
    spreader.add(ihs);
    spreader.position.copy(CPU_C).setY(2.6);
    spreader.userData.part = 'spreader';
    spreader.visible = latest.current.layers.spreader;
    scene.add(spreader);

    // ---- RAM: two DDR5 sticks and the enlarged frame plate ------------------------------------
    for (const x of RAM_X) {
      const dimm = realDimm(rk, RAM_LEN);
      dimm.position.set(x, 0.18, -0.3);
      dimm.userData.part = 'ram';
      scene.add(dimm);
    }
    // Dashed ghost lines from the stick to the enlarged plate.
    const plateRows = () => Math.ceil(latest.current.step.frames.length / COLS);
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
      for (let i = 0; i < latest.current.step.frames.length; i++) {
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
    const ssd = realSsd(rk, 4.4);
    ssd.position.copy(SSD_C);
    ssd.userData.part = 'ssd';
    scene.add(ssd);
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
    let stepAt = performance.now();

    // ---- Wiring: memory bus and PCIe ----------------------------------------------------------
    // Idle traces are copper; a lit trace takes the colour of the phase that uses it.
    const traceMat = new THREE.MeshBasicMaterial({ color: '#c08447' });
    const busLit = new THREE.MeshBasicMaterial({ color: PH.walk });
    const litLine = new THREE.LineBasicMaterial({ color: PH.walk });
    const busTraces: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const z = -1.2 + i * 0.32;
      for (const m of copperTrace([new THREE.Vector3(CPU_C.x - 2.6, 0.19, CPU_C.z + z), new THREE.Vector3(RAM_X[1] + 0.35, 0.19, CPU_C.z + z)], 0.06, traceMat)) {
        scene.add(m);
        m.userData.part = 'bus';
        busTraces.push(m);
      }
    }
    const pcieTraces: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const o = i * 0.16;
      for (const m of copperTrace(
        [new THREE.Vector3(CPU_C.x + 0.96 + o, 0.19, CPU_C.z + 2.6), new THREE.Vector3(CPU_C.x + 0.96 + o, 0.19, SSD_C.z - 0.2 + o), new THREE.Vector3(SSD_C.x + 2.3, 0.19, SSD_C.z - 0.2 + o)],
        0.045,
        traceMat,
      )) {
        scene.add(m);
        m.userData.part = 'pcie';
        pcieTraces.push(m);
      }
    }

    // ---- Paths the data travels ---------------------------------------------------------------
    const P = {
      core: blockTop('core'),
      regs: blockTop('regs'),
      io: blockTop('io'),
      mmu: blockTop('mmu'),
      pwc: blockTop('pwc'),
      l1i: blockTop('l1i'),
      l1d: blockTop('l1d'),
      l2: blockTop('l2'),
      l3: blockTop('l3'),
      imc: blockTop('imc'),
    };
    const busOut = new THREE.Vector3(CPU_C.x - 2.6, 0.3, CPU_C.z + 0.4);
    const busIn = new THREE.Vector3(RAM_X[1] + 0.35, 0.3, CPU_C.z + 0.4);
    const dimmTop = new THREE.Vector3(RAM_X[1], 1.75, CPU_C.z + 0.4);
    const pcieCpu = new THREE.Vector3(CPU_C.x + 1.2, 0.3, CPU_C.z + 2.6);
    const pcieBend = new THREE.Vector3(CPU_C.x + 1.2, 0.3, SSD_C.z);
    const ssdTop = new THREE.Vector3(SSD_C.x + 1.4, 0.5, SSD_C.z);
    /** From the core's side of the ring to unit `to`, along the ring. */
    const ring = (to: keyof typeof RING_STOP) => [ringAt('core'), ringAt(to)];
    // A miss in the core's L1 and L2 leaves the core on the ring to the memory controller, then the bus.
    const toFrame = (f: number) => {
      const t = tileC(f, rows).setY(PLATE_Y + 0.2);
      return [P.l2, ...ring('imc'), P.imc, busOut, busIn, dimmTop, t];
    };
    const viaCache = (level: string | undefined, from: THREE.Vector3, frame: number | undefined, kind: 'i' | 'd') => {
      if (level === 'L1') return [from, kind === 'i' ? P.l1i : P.l1d];
      if (level === 'L2') return [from, P.l2];
      if (level === 'L3') return [from, P.l2, ...ring('l3'), P.l3];
      return frame === undefined ? [from, P.l2, ...ring('imc'), P.imc] : [from, ...toFrame(frame)];
    };
    /** SSD ↔ RAM by DMA: PCIe lanes, root port, ring, memory controller, memory bus. */
    const ssdToFrame = (f: number) => [ssdTop, pcieBend, pcieCpu, P.io, ringAt('io'), ringAt('imc'), P.imc, busOut, busIn, dimmTop, tileC(f, rows).setY(PLATE_Y + 0.2)];

    // ---- What travels: a short train of glowing dots --------------------------------------------
    // The head leads; the dots behind it are where it was a few milliseconds earlier, so the train
    // follows every bend of the wire. A read goes out with its address and comes back with the answer.
    // Dots are drawn over everything (no depth test) so a part never hides what travels through it.
    const TRAIN = 12;
    const dotGeo = new THREE.SphereGeometry(1, 18, 12);
    const dots = Array.from({ length: TRAIN }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: PH.split, transparent: true, toneMapped: false, depthWrite: false, depthTest: false });
      const d = new THREE.Mesh(dotGeo, mat);
      const k = 1 - i / TRAIN;
      d.scale.setScalar(0.09 + 0.21 * k * k);
      mat.opacity = 0.25 + 0.75 * k;
      d.visible = false;
      d.renderOrder = 20;
      scene.add(d);
      return { d, mat };
    });
    // A white centre on the leading dot keeps it readable on any colour it passes over.
    const coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, depthWrite: false, depthTest: false, transparent: true });
    const core = new THREE.Mesh(dotGeo, coreMat);
    core.renderOrder = 21;
    dots[0].d.add(core);
    core.scale.setScalar(0.4);
    // Soft glow around the leading dot: a radial gradient sprite.
    const glowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const haloMat = new THREE.SpriteMaterial({ map: glowTex, color: PH.split, transparent: true, opacity: 0.75, depthWrite: false, depthTest: false, toneMapped: false });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(1.5);
    halo.renderOrder = 19;
    halo.visible = false;
    scene.add(halo);
    // Parts in use glow; the glow fades in and out instead of switching.
    const glowing: Array<{ mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial; target: number }> = [];
    const setGlow = (mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, on: boolean, color: string) => {
      let g = glowing.find((x) => x.mat === mat);
      if (!g) {
        g = { mat, target: 0 };
        glowing.push(g);
      }
      g.target = on ? 1 : 0;
      if (on) mat.emissive.set(color);
    };
    const partGlow = (pos: THREE.Vector3, size: number) => {
      const m = new THREE.SpriteMaterial({ map: glowTex, color: PH.walk, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false });
      const sp = new THREE.Sprite(m);
      sp.position.copy(pos);
      sp.scale.setScalar(size);
      sp.renderOrder = 18;
      scene.add(sp);
      return { m, target: 0 };
    };
    const ssdGlow = partGlow(new THREE.Vector3(SSD_C.x, 0.6, SSD_C.z), 3.2);
    const ramGlow = partGlow(new THREE.Vector3((RAM_X[0] + RAM_X[1]) / 2, 1.4, -0.3), 3.4);
    const mover = new Mover<'out' | 'back'>();
    let tagText = { out: '', back: '' };
    const setTrain = (on: boolean) => {
      for (const { d } of dots) d.visible = on;
      halo.visible = on;
    };
    let lastKey = '';
    let fitLater = false;
    // The fitted whole-machine view, and where the camera should look for the current step.
    // `offset` is from the model's centre to the orbit centre: the model sits in the middle of the free
    // area below Detail A, not in the middle of the canvas.
    const fitted = { target: new THREE.Vector3(), center: new THREE.Vector3(), offset: new THREE.Vector3(), dist: 30, dir: new THREE.Vector3(0, 1, 0) };
    const focus = { point: new THREE.Vector3(), zoom: 1 };
    let userMoved = false;
    controls.addEventListener('start', () => {
      userMoved = true;
      introT0 = -1;
    });
    const bottomBar = () => BOTTOM_BAR + (latest.current.bottomInset ?? 0);
    // Opening shot: the first time the lab opens, the camera swings in from far away. Not for
    // screenshots (frozen), the plan view, or when the system asks for less motion.
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let introT0 = !introPlayed.current && latest.current.freeze === undefined && !flat && !reduced ? performance.now() : -1;
    introPlayed.current = true;
    const INTRO_MS = 2200;
    // Width of the widest callout label, measured from the real text so that no label is cut off.
    let labelW = 150;
    const measureLabels = () => {
      const box2 = labelBox.current;
      if (!box2) return;
      let m = 0;
      for (const k of Array.from(box2.children) as HTMLElement[]) {
        const d = k.style.display;
        const wd = k.style.width;
        k.style.display = '';
        k.style.width = 'auto';
        m = Math.max(m, k.offsetWidth);
        k.style.display = d;
        k.style.width = wd;
      }
      if (m > 0 && Math.abs(m - labelW) > 1) {
        labelW = m;
        fitLater = true;
      }
    };
    const colWidth = () => (latest.current.compact ? 24 : Math.min(labelW + 6, w * 0.32));

    // ---- Apply one engine step ----------------------------------------------------------------
    const frameFill = (f: Frame) => (f.kind === 'user' ? (REGION_FILL[f.region ?? ''] ?? '#a9c1f5') : FRAME_FILL[f.kind]);
    let lastTop = latest.current.topInset ?? 0;
    let lastBottom = latest.current.bottomInset ?? 0;
    /** Parts that do something in the current step (for the hover card). */
    const busyParts = new Set<PartId>();
    const update = () => {
      measureLabels();
      renderer.shadowMap.needsUpdate = true;
      if ((latest.current.topInset ?? 0) !== lastTop || (latest.current.bottomInset ?? 0) !== lastBottom) {
        lastTop = latest.current.topInset ?? 0;
        lastBottom = latest.current.bottomInset ?? 0;
        fitLater = true;
      }
      const { step: s, tlbSize, layers, budget: b, frameLabel } = latest.current;
      const ph = phaseOf(s.kind);
      const color = PH[ph];
      if (tlbSize !== tlbN) {
        tlbN = tlbSize;
        makeTlb(tlbN);
      }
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
      tlbMats.forEach((m) => m.color.set(s.kind === 'stlbHit' || s.kind === 'stlbMiss' ? '#3a4360' : '#262c3a'));
      const hitVpn = s.kind === 'stlbHit' || s.kind === 'tlbFill' ? vpn : -1;
      tlbChips.forEach((c, i) => c.mat.color.set(i < s.tlb.length && s.tlb[i].vpn === hitVpn ? PH.lookup : '#dfe7f8'));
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
        const { top, sub } = latest.current.swapLabel(page, i);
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
        for (const id of lit) busyParts.add(id as PartId);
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
        fitLater = true;
      }
      // The dots: what travels in this step.
      for (const { mat } of dots) mat.color.set(color);
      haloMat.color.set(color);
      // NAND flash lights while the SSD reads or writes a page.
      setGlow(rk.m.nandTop, ssdOn && s.kind !== 'nvmeSubmit' && s.kind !== 'irq', color);
      const key = `${s.n}:${s.kind}:${s.level ?? ''}:${s.frame ?? ''}`;
      if (key === lastKey) return;
      lastKey = key;
      stepAt = performance.now();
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
          path = [P.core, P.l2, ...ring('io'), P.io, pcieCpu, pcieBend, ssdTop];
          break;
        case 'irq':
          // The SSD's MSI-X message travels back up the link to the core.
          path = [ssdTop, pcieBend, pcieCpu, P.io, ...ring('io').reverse(), P.l2, P.core];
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
          focus.point.copy(die);
          focus.zoom = 0.5;
        } else if (s.kind === 'nvmeSubmit' || s.kind === 'irq') {
          focus.point.copy(die).lerp(SSD_C, 0.5);
          focus.zoom = 0.8;
        } else if (s.kind === 'readFile' || s.kind === 'swapIn' || s.kind === 'reclaim') {
          focus.point.copy(fitted.center);
          focus.zoom = 1;
        } else {
          focus.point.copy(die).lerp(frameAt, 0.5).setY(1.6);
          focus.zoom = 0.85;
        }
      }
      const tag = latest.current.flowTag?.(s) ?? null;
      tagText = { out: tag?.out ?? '', back: tag?.back ?? '' };
      if (path && layers.flow) {
        const legs: Array<{ path: THREE.Vector3[]; data: 'out' | 'back' }> = [{ path, data: 'out' }];
        if (tag?.back) legs.push({ path: [...path].reverse(), data: 'back' });
        mover.go(legs, b);
      } else {
        mover.go([], b);
        setTrain(false);
      }
    };

    // ---- Callouts -----------------------------------------------------------------------------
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
    const tmp = new THREE.Vector3();
    let tagBand = { l: 0, r: 1e9 };
    const drawCallouts = (w: number, h: number) => {
      const svg = overlay.current;
      const box2 = labelBox.current;
      if (!svg || !box2) return;
      const { callouts, layers, compact } = latest.current;
      const list = callouts.filter((c) => c.id !== 'spreader' || layers.spreader);
      const pts = list.map((c) => {
        tmp.copy(anchorOf(c.id)).project(camera);
        return { c, x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h };
      });
      const colW = colWidth();
      // The model's left and right edges on screen: the label columns sit just outside them.
      let mL = Infinity;
      let mR = -Infinity;
      for (const b of bounds()) {
        tmp.copy(b).project(camera);
        const x = (tmp.x * 0.5 + 0.5) * w;
        mL = Math.min(mL, x);
        mR = Math.max(mR, x);
      }
      const mid = (mL + mR) / 2;
      const leftX = Math.max(0, Math.min(mL - 14, mid) - colW);
      const rightX = Math.min(w - colW, Math.max(mR + 14, mid));
      const top = latest.current.topInset ?? 0;
      const placed = layoutCallouts(
        pts.map((p) => ({ id: p.c.id, x: p.x, y: p.y, side: p.x < mid ? ('left' as const) : ('right' as const) })),
        h - bottomBar(),
        w,
        24,
        8,
        top + 8,
      );
      // The travelling tag must stay between the two label columns.
      tagBand = layers.labels ? { l: compact ? 26 : leftX + colW + 4, r: compact ? w - 26 : rightX - 4 } : { l: 4, r: w - 4 };
      let lines = '';
      const kids = Array.from(box2.children) as HTMLElement[];
      list.forEach((c, i) => {
        const el = kids.find((k) => k.dataset.id === c.id);
        if (!el) return;
        const p = pts[i];
        const pl = placed.find((q) => q.id === c.id)!;
        // A part outside the view (the camera is following the data elsewhere) gets no label.
        const outside = p.x < 4 || p.x > w - 4 || p.y < top + 4 || p.y > h - bottomBar();
        if (!layers.labels || outside) {
          el.style.display = 'none';
          return;
        }
        el.style.display = '';
        // On phones only the number badges show (names are in the legend below), but they still
        // sit in side columns with leader lines so that they never pile up on the small parts.
        el.dataset.compact = compact ? '1' : '';
        const left = pl.side === 'left';
        const lx = left ? leftX + colW : rightX;
        el.style.top = `${pl.y - 11}px`;
        el.style.left = `${left ? leftX : rightX}px`;
        el.style.width = `${colW}px`;
        el.style.textAlign = left ? 'right' : 'left';
        el.style.flexDirection = left ? 'row-reverse' : 'row';
        const bx = left ? lx + 4 : lx - 4;
        lines += `<polyline points="${bx},${pl.y} ${left ? bx + 10 : bx - 10},${pl.y} ${p.x},${p.y}" fill="none" stroke="${palette.line}" stroke-width="0.9"/><circle cx="${p.x}" cy="${p.y}" r="2.4" fill="${palette.line}"/>`;
      });
      for (const k of kids) if (!list.some((c) => c.id === k.dataset.id)) k.style.display = 'none';
      svg.innerHTML = layers.labels ? lines : '';
    };

    // ---- Hover card -------------------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    raycaster.params.Line = { threshold: 0.06 };
    const pointer = new THREE.Vector2();
    let pointerIn = false;
    let pointerXY = { x: 0, y: 0 };
    let pickDirty = false;
    const onMove = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointerXY = { x: e.clientX - r.left, y: e.clientY - r.top };
      pointer.set((pointerXY.x / r.width) * 2 - 1, -(pointerXY.y / r.height) * 2 + 1);
      // No card while dragging the view.
      pointerIn = e.buttons === 0;
      pickDirty = true;
    };
    const onLeave = () => {
      pointerIn = false;
      pickDirty = true;
    };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    const shownInScene = (o: THREE.Object3D | null) => {
      for (let x = o; x; x = x.parent) if (!x.visible) return false;
      return true;
    };
    const partOf = (o: THREE.Object3D | null): PartId | null => {
      for (let x = o; x; x = x.parent) if (x.userData.part) return x.userData.part as PartId;
      return null;
    };
    const pick = () => {
      pickDirty = false;
      const card = hoverRef.current;
      const info = latest.current.partInfo;
      if (!card || !info) return;
      let id: PartId | null = null;
      if (pointerIn) {
        raycaster.setFromCamera(pointer, camera);
        for (const hit of raycaster.intersectObjects(scene.children, true)) {
          // Skip what is not drawn (a hidden layer, a faded glow) and the see-through sprites.
          if (!shownInScene(hit.object) || (hit.object as THREE.Sprite).isSprite) continue;
          const p = partOf(hit.object);
          if (p) {
            id = p;
            break;
          }
          // Solid unnamed parts (the board, the socket) stop the ray: no card for what is behind them.
          const m = (hit.object as THREE.Mesh).material as THREE.Material | undefined;
          if ((hit.object as THREE.Mesh).isMesh && m && !Array.isArray(m) && !m.transparent) break;
        }
      }
      const c = id ? latest.current.callouts.find((x) => x.id === id) : undefined;
      const about = id ? info.about[id] : undefined;
      const name = id ? (c ? `${c.n}  ${c.label}` : info.names[id]) : undefined;
      if (!id || !name || !about) {
        card.style.display = 'none';
        return;
      }
      const busy = busyParts.has(id);
      card.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'xl-hover-head';
      head.textContent = name;
      const body = document.createElement('div');
      body.textContent = about;
      const st = document.createElement('div');
      st.className = busy ? 'xl-hover-busy' : 'xl-hover-idle';
      st.textContent = busy ? info.busy : info.idle;
      card.append(head, body, st);
      card.style.display = '';
      const cw = card.offsetWidth;
      const ch = card.offsetHeight;
      const x = pointerXY.x + 16 + cw > w ? pointerXY.x - 16 - cw : pointerXY.x + 16;
      const y = Math.max(4, Math.min(h - ch - 4, pointerXY.y + 14));
      card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    };

    // ---- Loop ---------------------------------------------------------------------------------
    let w = 1;
    let h = 1;
    // Frame the model so it fills the space between the two callout columns, never under them.
    const bounds = () => {
      const rowsNow = plateRows();
      const pw = (COLS * TW + (COLS - 1) * GX) / 2 + 0.3;
      const pd = (rowsNow * TD + (rowsNow - 1) * GZ) / 2 + 0.3;
      const pts: THREE.Vector3[] = [];
      for (const x of [BOARD.x - BOARD.w / 2, BOARD.x + BOARD.w / 2]) for (const z of [BOARD.z - BOARD.d / 2, BOARD.z + BOARD.d / 2]) pts.push(new THREE.Vector3(x, 0, z));
      for (const x of [-pw, pw]) for (const z of [-pd, pd]) pts.push(new THREE.Vector3(PC.x + x, PLATE_Y, PC.z + z));
      for (const x of [-2.3, 2.3]) pts.push(new THREE.Vector3(SSD_C.x + x, SWAP_Y, SSD_C.z + SWAP_DZ + 0.5));
      if (latest.current.layers.spreader) pts.push(CPU_C.clone().setY(2.8));
      return pts;
    };
    const fit = () => {
      const colW = colWidth();
      const allowX = Math.max(0.3, 1 - (2 * (colW + 16)) / w);
      // Free area: below the panel drawn over the top of the view, above the zoom buttons.
      const top = latest.current.topInset ?? 0;
      const freeH = Math.max(80, h - top - bottomBar() - 16);
      const allowY = Math.max(0.2, freeH / h);
      // Where the model's centre should sit on screen (NDC y), the middle of the free area.
      const cyN = 1 - (2 * (top + 8 + freeH / 2)) / h;
      const pts = bounds();
      const v = new THREE.Vector3();
      // Keep the current viewing direction; only the distance and the centre change.
      const dir = camera.position.clone().sub(controls.target).normalize();
      const target = controls.target.clone();
      // Screen extents of the model with the camera `d` away, or null if any corner is not in view.
      const extents = (d: number) => {
        camera.position.copy(target).addScaledVector(dir, d);
        camera.lookAt(target);
        camera.updateMatrixWorld();
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of pts) {
          v.copy(p).project(camera);
          if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z < -1 || v.z > 1) return null;
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        }
        return { minX, maxX, minY, maxY };
      };
      let dist = 60;
      for (let pass = 0; pass < 3; pass++) {
        // Smallest distance at which the model's width and height fit the free area.
        let lo = 3;
        let hi = flat ? 900 : 150;
        for (let i = 0; i < 30; i++) {
          const mid = (lo + hi) / 2;
          const e = extents(mid);
          if (e && (e.maxX - e.minX) / 2 <= allowX && (e.maxY - e.minY) / 2 <= allowY) hi = mid;
          else lo = mid;
        }
        dist = hi;
        const e = extents(dist);
        if (!e) break;
        // Move the orbit centre to the middle of the model as seen on screen.
        const depth = v.copy(target).project(camera).z;
        target.copy(v.set((e.minX + e.maxX) / 2, (e.minY + e.maxY) / 2 - cyN, depth).unproject(camera));
      }
      camera.position.copy(target).addScaledVector(dir, dist);
      controls.target.copy(target);
      {
        // The world point that appears at the middle of the free area.
        camera.lookAt(target);
        camera.updateMatrixWorld();
        const depth = v.copy(target).project(camera).z;
        fitted.center.copy(v.set(0, cyN, depth).unproject(camera));
        fitted.offset.copy(target).sub(fitted.center);
      }
      fitted.target.copy(target);
      fitted.dist = dist;
      fitted.dir.copy(dir);
      // The orbit limits must follow the fitted distance, or controls.update() pulls the camera back in.
      controls.minDistance = dist * 0.35;
      controls.maxDistance = dist * 1.8;
      if (![camera.position.x, camera.position.y, camera.position.z, target.x, target.y, target.z].every(Number.isFinite)) {
        camera.position.copy(HOME);
        controls.target.copy(TARGET);
      }
      controls.update();
    };
    const resize = () => {
      w = el.clientWidth || 1;
      h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      measureLabels();
      camera.position.copy(HOME);
      controls.target.copy(TARGET);
      fit();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let raf = 0;
    let lastFrame = 0;
    let lastPick = 0;
    let lastCallouts = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      controls.autoRotate = latest.current.layers.orbit;
      controls.autoRotateSpeed = 0.6;
      controls.update();
      if (fitLater) {
        fitLater = false;
        fit();
      }
      const f = latest.current.freeze;
      const now = performance.now();
      const dt = Math.min(100, now - (lastFrame || now));
      lastFrame = now;
      // Follow the data: glide toward this step's focus (or back to the whole machine).
      const L = latest.current.layers;
      let ie = 1;
      if (introT0 >= 0) {
        const u = Math.min(1, (now - introT0) / INTRO_MS);
        ie = 1 - Math.pow(1 - u, 3);
        if (u >= 1) introT0 = -1;
      }
      if (!userMoved && !L.orbit) {
        const on = L.follow !== false;
        const wantD = fitted.dist * (on ? focus.zoom : 1);
        // Put the focus where the model's centre was (middle of the free area), at the new distance.
        const want = on ? fitted.center.clone().lerp(focus.point, 0.85).addScaledVector(fitted.offset, wantD / fitted.dist) : fitted.target.clone();
        const k = f !== undefined || ie < 1 ? 1 : smoothK(dt, 700);
        controls.target.lerp(want, k);
        const d = camera.position.distanceTo(controls.target);
        const nd = ie < 1 ? wantD : d + (wantD - d) * k;
        // Opening shot: start far out and a quarter turn round, glide into place.
        const dir = ie < 1 ? fitted.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (1 - ie) * 0.9) : fitted.dir;
        camera.position.copy(controls.target).addScaledVector(dir, nd * (1 + 1.8 * (1 - ie)));
      }
      // Glows fade toward their targets.
      const gk = f !== undefined ? 1 : smoothK(dt, 220);
      for (const g of glowing) g.mat.emissiveIntensity += (g.target * 0.55 - g.mat.emissiveIntensity) * gk;
      for (const g of [ssdGlow, ramGlow]) g.m.opacity += (g.target - g.m.opacity) * gk;
      mover.tick(now, f);
      const total = mover.totalMs;
      const t = mover.elapsed(now, f);
      // Spacing between dots: short enough to read as one packet on the shortest hop.
      const lag = Math.min(30, total / 34);
      const tagEl = tagRef.current;
      let headLeg: 'out' | 'back' | null = null;
      if (total > 0 && latest.current.layers.flow && t - (TRAIN - 1) * lag < total) {
        dots.forEach(({ d }, i) => {
          const ti = t - i * lag;
          d.visible = ti >= 0 && (i === 0 || ti < total);
          const leg = mover.sample(ti, d.position);
          if (i === 0) headLeg = leg?.data ?? null;
        });
        halo.visible = t < total;
        halo.position.copy(dots[0].d.position);
      } else if (dots[0].d.visible || halo.visible) {
        setTrain(false);
      }
      // Progress through this step, 0 → 1: with the data dots when they run, else by the clock.
      const prog = f !== undefined ? f : total > 0 ? Math.min(1, t / total) : Math.min(1, (now - stepAt) / 900);
      const ease = prog * prog * (3 - 2 * prog);
      // TLB entry chips.
      {
        const shown = new Set<number>();
        const tmp = new THREE.Vector3();
        let k = 0;
        curTlb.forEach((e, j) => {
          const c = tlbChips[k++];
          if (!c) return;
          shown.add(e.vpn);
          const i = tlbAnim ? prevTlb.findIndex((p) => p.vpn === e.vpn) : j;
          slotPos(j, c.mesh.position);
          if (i >= 0 && i !== j) c.mesh.position.lerp(slotPos(i, tmp), 1 - ease);
          // A new entry drops into slot 0 from above.
          if (i < 0) c.mesh.position.y += (1 - ease) * 0.9;
          c.mat.opacity = i < 0 ? Math.min(1, 0.2 + ease) : 1;
          c.mesh.visible = true;
        });
        // The evicted (or invalidated) entry slides off the end and fades.
        if (tlbAnim) {
          for (let i = 0; i < prevTlb.length; i++) {
            if (shown.has(prevTlb[i].vpn)) continue;
            const c = tlbChips[k++];
            if (!c) break;
            slotPos(i, c.mesh.position).lerp(slotPos(tlbN, tmp), ease);
            c.mesh.position.y -= ease * 0.15;
            c.mat.color.set(PH.walk);
            c.mat.opacity = 1 - ease;
            c.mesh.visible = ease < 1;
          }
        }
        for (; k < tlbChips.length; k++) tlbChips[k].mesh.visible = false;
      }
      // Frame filling, page moving to or from swap, page dropped.
      fillBar.visible = false;
      card.visible = false;
      if (evt && evt.frame < tiles.length) {
        const fc = tileC(evt.frame, rows);
        if (evt.kind === 'fill' || evt.kind === 'zero' || evt.kind === 'in') {
          fillBar.position.set(fc.x - TW * 0.46, PLATE_Y + 0.125, fc.z);
          fillBar.scale.x = Math.max(0.001, evt.kind === 'zero' ? ease : prog);
          fillBar.visible = prog < 1 || f !== undefined;
        }
        if ((evt.kind === 'out' || evt.kind === 'in') && evt.slot >= 0) {
          const a = evt.kind === 'out' ? fc.clone().setY(PLATE_Y + 0.2) : swapAt(evt.slot);
          const b = evt.kind === 'out' ? swapAt(evt.slot) : fc.clone().setY(PLATE_Y + 0.2);
          card.position.copy(a).lerp(b, ease);
          card.position.y += Math.sin(Math.PI * ease) * 1.6;
          const sc = 1 + ((evt.kind === 'out' ? 0.6 / TW : TW / 0.6) - 1) * ease * 0.5;
          card.scale.setScalar(evt.kind === 'out' ? Math.max(0.45, 1 - ease * 0.55) : Math.min(1, 0.45 + ease * 0.55) * (sc > 0 ? 1 : 1));
          card.visible = prog < 1 || f !== undefined;
        }
        if (evt.kind === 'drop') {
          card.position.copy(fc).setY(PLATE_Y + 0.2 + ease * 0.9);
          card.scale.setScalar(1);
          cardTop.opacity = cardSide.opacity = 1 - ease;
          card.visible = ease < 1;
        } else cardTop.opacity = cardSide.opacity = 1;
      }
      renderer.render(scene, camera);
      // The labels only move when the view does: skip the DOM work on still frames.
      const Lc = latest.current;
      const calloutKey = `${camera.matrixWorld.elements.join(',')}|${w}|${h}|${lastKey}|${Lc.layers.labels}|${Lc.layers.spreader}|${Lc.compact}|${Lc.topInset}|${Lc.bottomInset}|${Lc.callouts.length}`;
      if (calloutKey !== lastCallouts) {
        lastCallouts = calloutKey;
        drawCallouts(w, h);
      }
      // Re-pick when the pointer moved, and now and then while the camera glides or the step changes.
      if (pickDirty || (pointerIn && (now - lastPick > 250))) {
        lastPick = now;
        pick();
      }
      // The tag rides just above the head of the train.
      if (tagEl) {
        const text = headLeg === 'back' ? tagText.back : headLeg === 'out' ? tagText.out : '';
        if (text && halo.visible) {
          const sp = dots[0].d.position.clone().project(camera);
          const x = (sp.x * 0.5 + 0.5) * w;
          const y = (-sp.y * 0.5 + 0.5) * h;
          const top = latest.current.compact ? 0 : (latest.current.topInset ?? 0);
          if (y > top + 18 && x > 0 && x < w) {
            if (tagEl.textContent !== text) tagEl.textContent = text;
            tagEl.style.borderColor = '#' + haloMat.color.getHexString();
            // Right of the dot if it fits before the label column, else left of it.
            const tw = tagEl.offsetWidth;
            let tx = x + 12;
            if (tx + tw > tagBand.r) tx = x - 12 - tw;
            tx = Math.max(tagBand.l, Math.min(tx, tagBand.r - tw));
            tagEl.style.transform = `translate(${Math.round(tx)}px, ${Math.round(y - 30)}px)`;
            tagEl.style.display = '';
          } else tagEl.style.display = 'none';
        } else tagEl.style.display = 'none';
      }
    };
    // The outlines of all parts that never change are drawn in one batch per material instead of
    // one draw call each (hundreds): laptop graphics are limited by draw calls, not triangles.
    const mergedLines: THREE.LineSegments[] = [];
    {
      scene.updateMatrixWorld(true);
      const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
      const gone: THREE.LineSegments[] = [];
      scene.traverse((o) => {
        const ls = o as THREE.LineSegments;
        if (!ls.isLineSegments || Array.isArray(ls.material) || ls.material instanceof THREE.LineDashedMaterial) return;
        for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x === plateGroup || x === spreader || x.userData.dynamic) return;
        const g = ls.geometry.clone().applyMatrix4(ls.matrixWorld);
        for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
        if (g.index) {
          const ng = g.toNonIndexed();
          g.dispose();
          byMat.set(ls.material, [...(byMat.get(ls.material) ?? []), ng]);
        } else byMat.set(ls.material, [...(byMat.get(ls.material) ?? []), g]);
        gone.push(ls);
      });
      for (const ls of gone) {
        ls.parent?.remove(ls);
        ls.geometry.dispose();
      }
      for (const [mat, list] of byMat) {
        const merged = mergeGeometries(list);
        for (const g of list) g.dispose();
        if (!merged) continue;
        const one = new THREE.LineSegments(merged, mat);
        one.matrixAutoUpdate = false;
        scene.add(one);
        mergedLines.push(one);
      }
    }
    // The same for solid parts that never move or swap material: one mesh per material and part
    // (so the hover card still knows which part is under the pointer).
    {
      const keep = new Set<THREE.Object3D>([...ringParts, ...busTraces, ...pcieTraces, card, fillBar, halo, ...dots.map((x) => x.d), ...tlbChips.map((c) => c.mesh)]);
      const ATTR = ['position', 'normal', 'uv'];
      const groups = new Map<string, { mat: THREE.Material; part: string | undefined; order: number; cast: boolean; recv: boolean; list: THREE.BufferGeometry[] }>();
      const matId = new Map<THREE.Material, number>();
      const gone: THREE.Mesh[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || keep.has(m)) return;
        let part: string | undefined;
        for (let x: THREE.Object3D | null = o; x; x = x.parent) {
          if (x === plateGroup || x === spreader || x.userData.dynamic || keep.has(x)) return;
          part ??= x.userData.part as string | undefined;
        }
        const g0 = m.geometry;
        if (!ATTR.every((a) => g0.getAttribute(a)) || g0.morphAttributes.position) return;
        const g = (g0.index ? g0.toNonIndexed() : g0.clone()).applyMatrix4(m.matrixWorld);
        for (const name of Object.keys(g.attributes)) if (!ATTR.includes(name)) g.deleteAttribute(name);
        // A box with one material per face (printed chip tops) is split into its faces.
        const pieces: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
        if (Array.isArray(m.material)) {
          for (const gr of g.groups) {
            const mat = m.material[gr.materialIndex ?? 0];
            if (!mat) continue;
            const piece = new THREE.BufferGeometry();
            for (const a of ATTR) {
              const src = g.getAttribute(a) as THREE.BufferAttribute;
              piece.setAttribute(a, new THREE.BufferAttribute(src.array.slice(gr.start * src.itemSize, (gr.start + gr.count) * src.itemSize), src.itemSize));
            }
            pieces.push({ geo: piece, mat });
          }
          g.dispose();
        } else {
          g.clearGroups();
          pieces.push({ geo: g, mat: m.material });
        }
        for (const { geo, mat } of pieces) {
          if (!matId.has(mat)) matId.set(mat, matId.size);
          const key = `${matId.get(mat)}|${part ?? ''}|${m.renderOrder}`;
          const e = groups.get(key) ?? { mat, part, order: m.renderOrder, cast: false, recv: false, list: [] };
          e.cast ||= m.castShadow;
          e.recv ||= m.receiveShadow;
          e.list.push(geo);
          groups.set(key, e);
        }
        gone.push(m);
      });
      for (const m of gone) m.parent?.remove(m);
      for (const e of groups.values()) {
        const merged = mergeGeometries(e.list);
        for (const g of e.list) g.dispose();
        if (!merged) continue;
        const one = new THREE.Mesh(merged, e.mat);
        one.castShadow = e.cast;
        one.receiveShadow = e.recv;
        one.renderOrder = e.order;
        one.matrixAutoUpdate = false;
        if (e.part) one.userData.part = e.part;
        scene.add(one);
      }
    }
    update();
    loop();
    api.current = {
      update,
      zoom: (k: number) => {
        userMoved = true;
        const d = camera.position.clone().sub(controls.target).multiplyScalar(k);
        camera.position.copy(controls.target).add(d);
      },
      reset: () => {
        userMoved = false;
        camera.position.copy(HOME);
        controls.target.copy(TARGET);
        fit();
      },
    };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      renderer.dispose();
      // Free the GPU context now instead of waiting for garbage collection.
      renderer.forceContextLoss();
      disposeLights();
      rk.dispose();
      glowTex.dispose();
      ihsMap.dispose();
      for (const t of [dataTex, zeroTex]) t.dispose();
      for (const m of [fillMat, cardTop, cardSide]) m.dispose();
      for (const c of tlbChips) c.mat.dispose();
      for (const t of dieTex) t.dispose();
      silk.userData.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
      renderer.domElement.remove();
      api.current = null;
    };
  }, [dark, props.flat, glEpoch]);

  useEffect(() => {
    api.current?.update();
  }, [props.step, props.tlbSize, props.layers, props.compact, props.topInset, props.bottomInset]);

  return (
    <div ref={host} className="relative h-full w-full overflow-hidden">
      <svg ref={overlay} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
      <div ref={labelBox} className="pointer-events-none absolute inset-0">
        {props.callouts.map((c) => (
          <div
            key={c.id}
            data-id={c.id}
            className="group absolute flex items-center gap-1.5 whitespace-nowrap text-[12px] leading-tight text-ink data-[compact=1]:w-auto"
            style={{ display: 'none' }}
          >
            <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border border-ink bg-panel text-[10.5px] font-semibold">{c.n}</span>
            <span className="group-data-[compact=1]:hidden">{c.label}</span>
          </div>
        ))}
      </div>
      <div
        ref={tagRef}
        className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded border-[1.5px] bg-panel/95 px-1.5 py-[1px] font-mono text-[11px] leading-[16px] text-ink shadow-sm"
        style={{ display: 'none' }}
        aria-hidden
      />
      {/* Hover card: what the part under the pointer is, and whether it works in this step. */}
      <div
        ref={hoverRef}
        className="xl-hover pointer-events-none absolute left-0 top-0 z-20 max-w-[260px] rounded-md border border-hair bg-panel/95 px-2.5 py-2 text-[12px] leading-[17px] text-ink shadow-md"
        style={{ display: 'none' }}
        aria-hidden
      />
      <div className="absolute right-2 flex overflow-hidden rounded-md border border-hair bg-panel" style={{ bottom: 8 + (props.bottomInset ?? 0) }}>
        <button className="p-1.5 text-ink hover:bg-hair/40" aria-label={props.zoomLabels.zoomIn} onClick={() => api.current?.zoom(0.85)}>
          <Plus size={15} />
        </button>
        <button className="border-l border-hair p-1.5 text-ink hover:bg-hair/40" aria-label={props.zoomLabels.zoomOut} onClick={() => api.current?.zoom(1.18)}>
          <Minus size={15} />
        </button>
        <button className="border-l border-hair p-1.5 text-ink hover:bg-hair/40" aria-label={props.zoomLabels.reset} onClick={() => api.current?.reset()}>
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
