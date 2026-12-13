import * as THREE from 'three';
import { copperTrace, polyline } from './hardware';
import { boardSilk, contactShadow, dieTexture, ihsTexture, packagePads, realBoard, realDimm, realSocket, realSsd, realVrm, solid } from './realHardware';
import type { LabStage } from './LabStage';

/**
 * The shared PC: a motherboard with a cutaway x86-64 CPU (die enlarged, with its units, ring,
 * control registers and TLB slots), two DDR5 sticks and an M.2 NVMe SSD, joined by the memory
 * bus and four PCIe lanes. Labs about memory, paging and I/O build on it and add their own
 * enlarged views (RAM frames, swap, pages on the SSD) and their own engine-driven updates.
 */

// ---- Layout (world units; the board lies in the x–z plane) -------------------------------------
export const CPU_C = new THREE.Vector3(4.6, 0, -0.4);
export const DIE_Y = 0.38;
/** Die blocks: centre (x, z) relative to the CPU, size (w, d), height. */
export const BLOCKS: Record<'core' | 'regs' | 'mmu' | 'pwc' | 'l1i' | 'l1d' | 'l2' | 'l3' | 'imc' | 'io', [number, number, number, number, number]> = {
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
export const RAM_X = [-1.9, -1.1];
export const RAM_LEN = 8.2;
export const SSD_C = new THREE.Vector3(-4.6, 0.18, 4.5);
/** Board: centre (x, z) and size. Just covers the SSD slot (x −7.1), the RAM slots (z −4.9…4.2), the SSD (z 5.0) and the socket lever (x 7.5). */
export const BOARD = { x: 0.15, z: 0.2, w: 15.5, d: 10.4 };

/** z of the on-die ring (in the gap between the L2 / memory-controller row and the L3 / root-port row). */
export const RING_Z = 1.0;
/** Ring stops: where each unit joins the ring (x relative to the CPU centre). */
export const RING_STOP = { core: -0.95, l3: -0.55, imc: 0.85, io: 1.2 } as const;
export const ringAt = (k: keyof typeof RING_STOP, dz = 0) => new THREE.Vector3(CPU_C.x + RING_STOP[k], DIE_Y + 0.03, CPU_C.z + RING_Z + dz);
export const blockTop = (id: keyof typeof BLOCKS) => {
  const [x, z, , , h] = BLOCKS[id];
  return new THREE.Vector3(CPU_C.x + x, DIE_Y + h + 0.02, CPU_C.z + z);
};


export type BlockId = keyof typeof BLOCKS;
export type PcPart = BlockId | 'ring' | 'bus' | 'ram' | 'ssd' | 'pcie' | 'spreader';

/** Real-looking colours of the die's units when idle (silicon tones, cache arrays slightly warmer). */
export const BLOCK_BASE: Record<string, string> = { core: '#7684a8', regs: '#5f6f9c', io: '#71806c', mmu: '#8a9bc2', pwc: '#9aa8c6', l1i: '#a99568', l1d: '#a99568', l2: '#8f8160', l3: '#6f7c66', imc: '#7d7290' };

type Block = [number, number, number, number, number];
/** The kind of unit a block id is (multi-core ids: core0…, l2c0… = that core's private L1/L2, l3s = an L3 slice). */
export const unitOf = (id: string): string => (/^core\d+$/.test(id) ? 'core' : /^l2c\d+$/.test(id) ? 'l2' : id === 'l3s' ? 'l3' : id);
/** x (relative to the CPU centre) of core i's tile on an n-core die. */
export const coreX = (n: number, i: number) => {
  const w = (3.4 - (n - 1) * 0.1) / n;
  return -1.7 + w / 2 + i * (w + 0.1);
};
/**
 * Die with n cores, as on real multi-core chips: each core has its own logic (with its registers,
 * MMU and local APIC) and its own L1/L2 caches; the L3 slices, the memory controller and the PCIe
 * root port are shared by all cores and joined to them by the ring.
 */
export function multiCoreBlocks(n: number): Record<string, Block> {
  const out: Record<string, Block> = {};
  const w = (3.4 - (n - 1) * 0.1) / n;
  for (let i = 0; i < n; i++) {
    out[`core${i}`] = [coreX(n, i), -1.05, w, 1.2, 0.22];
    out[`l2c${i}`] = [coreX(n, i), -0.12, w, 0.46, 0.14];
  }
  out.l3s = [-0.95, 0.55, 1.5, 0.66, 0.1];
  out.imc = [...BLOCKS.imc];
  out.l3 = [...BLOCKS.l3];
  out.io = [...BLOCKS.io];
  return out;
}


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
export function bytesTexture(zero: boolean) {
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

/** Text on a tile seen from above: a big top line and a smaller second line. */
export function tileTexture(top: string, sub: string, ink: string) {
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


export interface PcMachineOptions {
  tlbSize: number;
  spreader: boolean;
  /** Colour of lit wires before the first step sets it. */
  litColor: string;
  /** Number of cores on the die (1 = the detailed single-core die with MMU, TLB and registers). */
  cores?: number;
}

/** Builds the PC into the stage's scene. Call `finalize` with `machine.dynamic` among the kept objects. */
export function buildPcMachine(stage: LabStage, opts: PcMachineOptions) {
  const { scene, rk, palette } = stage;
  const kit = rk.kit;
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
  const nCores = Math.max(1, Math.min(4, Math.floor(opts.cores ?? 1)));
  const multi = nCores > 1;
  const blocks: Record<string, Block> = multi ? multiCoreBlocks(nCores) : BLOCKS;
  const topOf = (id: string) => {
    const [x, z, , , h] = blocks[id];
    return new THREE.Vector3(CPU_C.x + x, DIE_Y + h + 0.02, CPU_C.z + z);
  };
  // Caches and the page-walk cache are memory arrays; the core, registers, MMU logic, memory
  // controller and root port are logic. Each gets the matching die-photo pattern.
  const SRAM = new Set(['l1i', 'l1d', 'l2', 'l3', 'pwc']);
  const dieTex: THREE.Texture[] = [];
  for (const [id, [x, z, w, d, h]] of Object.entries(blocks)) {
    const unit = unitOf(id);
    const map = dieTexture(SRAM.has(unit) ? 'sram' : 'logic', w, d);
    dieTex.push(map);
    const m = new THREE.MeshStandardMaterial({ color: BLOCK_BASE[unit], map, roughness: 0.42, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    blockMats[id] = m;
    const b = solid(rk, w, h, d, m);
    b.position.set(CPU_C.x + x, DIE_Y, CPU_C.z + z);
    b.userData.part = unit;
    scene.add(b);
  }
  // The ring: two lanes (one each way) joining the core, the L3 slices, the memory controller and
  // the PCIe root port, with a stop for each.
  const ringMat = new THREE.MeshBasicMaterial({ color: '#d7dde9' });
  const ringLit = new THREE.MeshBasicMaterial({ color: opts.litColor, toneMapped: false });
  const ringParts: THREE.Mesh[] = [];
  for (const dz of [-0.035, 0.035]) {
    for (const m of copperTrace([new THREE.Vector3(CPU_C.x - 1.78, DIE_Y + 0.025, CPU_C.z + RING_Z + dz), new THREE.Vector3(CPU_C.x + 1.78, DIE_Y + 0.025, CPU_C.z + RING_Z + dz)], 0.04, ringMat)) {
      scene.add(m);
      m.userData.part = 'ring';
      ringParts.push(m);
    }
  }
  /** Where core i joins the ring (multi-core: under its own tile). */
  const coreStop = (i: number) => (multi ? new THREE.Vector3(CPU_C.x + coreX(nCores, i), DIE_Y + 0.03, CPU_C.z + RING_Z) : ringAt('core'));
  const stops = [...(Object.keys(RING_STOP) as Array<keyof typeof RING_STOP>).filter((k) => !multi || k !== 'core').map((k) => ringAt(k)), ...(multi ? Array.from({ length: nCores }, (_, i) => coreStop(i)) : [])];
  for (const at of stops) {
    const stop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.16), ringMat);
    stop.position.copy(at).setY(DIE_Y + 0.03);
    scene.add(stop);
    stop.userData.part = 'ring';
    ringParts.push(stop);
  }
  // Register file and ALU lanes etched on the core, ways etched on the L3.
  const etch = (x0: number, z0: number, x1: number, z1: number, y: number) => scene.add(polyline([new THREE.Vector3(x0, y, z0), new THREE.Vector3(x1, y, z1)], kit.faint));
  if (!multi) for (let i = 1; i < 6; i++) etch(CPU_C.x - 1.68, CPU_C.z - 1.62 + i * 0.19, CPU_C.x - 0.67, CPU_C.z - 1.62 + i * 0.19, DIE_Y + 0.225);
  for (let i = 1; i < 8; i++) etch(CPU_C.x - 1.7 + i * 0.2875, CPU_C.z + 1.22, CPU_C.x - 1.7 + i * 0.2875, CPU_C.z + 1.78, DIE_Y + 0.105);
  // The two control registers as two cells on their block.
  if (!multi)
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
    if (multi) return; // the multi-core die is drawn without the per-core TLB detail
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
  let tlbN = opts.tlbSize;
  makeTlb(tlbN);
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
  spreader.visible = opts.spreader;
  scene.add(spreader);


  // ---- RAM: two DDR5 sticks ------------------------------------------------------------------
  for (const x of RAM_X) {
    const dimm = realDimm(rk, RAM_LEN);
    dimm.position.set(x, 0.18, -0.3);
    dimm.userData.part = 'ram';
    scene.add(dimm);
  }

  // ---- SSD -------------------------------------------------------------------------------------
  const ssd = realSsd(rk, 4.4);
  ssd.position.copy(SSD_C);
  ssd.userData.part = 'ssd';
  scene.add(ssd);

  // ---- Wiring: memory bus and PCIe ----------------------------------------------------------
  // Idle traces are copper; a lit trace takes the colour of the phase that uses it.
  const traceMat = new THREE.MeshBasicMaterial({ color: '#c08447' });
  const busLit = new THREE.MeshBasicMaterial({ color: opts.litColor });
  const litLine = new THREE.LineBasicMaterial({ color: opts.litColor });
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

  // ---- Points the data passes -----------------------------------------------------------------
  const P = Object.fromEntries(Object.keys(blocks).map((id) => [id, topOf(id)])) as Record<BlockId, THREE.Vector3> & Record<string, THREE.Vector3>;
  if (multi) {
    // Code written for the one-core die addresses "the core": that is core 0 here.
    P.core = P.core0;
    P.regs = P.core0;
    P.l2 = P.l2c0;
  }
  /** Top of core i's tile and of its private caches. */
  const coreTop = (i: number) => (multi ? P[`core${i}`] : P.core);
  const cacheTop = (i: number) => (multi ? P[`l2c${i}`] : P.l2);
  const busOut = new THREE.Vector3(CPU_C.x - 2.6, 0.3, CPU_C.z + 0.4);
  const busIn = new THREE.Vector3(RAM_X[1] + 0.35, 0.3, CPU_C.z + 0.4);
  const dimmTop = new THREE.Vector3(RAM_X[1], 1.75, CPU_C.z + 0.4);
  const pcieCpu = new THREE.Vector3(CPU_C.x + 1.2, 0.3, CPU_C.z + 2.6);
  const pcieBend = new THREE.Vector3(CPU_C.x + 1.2, 0.3, SSD_C.z);
  const ssdTop = new THREE.Vector3(SSD_C.x + 1.4, 0.5, SSD_C.z);
  /** From the core's side of the ring to unit `to`, along the ring. */
  const ring = (to: keyof typeof RING_STOP, core = 0) => [coreStop(core), ringAt(to)];
  const paths = {
    P,
    ring,
    /** Core → L2 → ring → memory controller → memory bus → RAM stick → `at` (a point on an enlarged view). */
    coreToRam: (at: THREE.Vector3, core = 0) => [cacheTop(core), ...ring('imc', core), P.imc, busOut, busIn, dimmTop, at],
    /** SSD → PCIe lanes → root port → ring → memory controller → memory bus → `at` (DMA). */
    ssdToRam: (at: THREE.Vector3) => [ssdTop, pcieBend, pcieCpu, P.io, ringAt('io'), ringAt('imc'), P.imc, busOut, busIn, dimmTop, at],
    /** The core writes the SSD's doorbell register (MMIO over PCIe). */
    doorbell: (core = 0) => [coreTop(core), cacheTop(core), ...ring('io', core), P.io, pcieCpu, pcieBend, ssdTop],
    /** The SSD's MSI-X message back up the link to the core. */
    msix: (core = 0) => [ssdTop, pcieBend, pcieCpu, P.io, ...ring('io', core).reverse(), cacheTop(core), coreTop(core)],
  };

  // Light over the SSD and the RAM sticks while they work.
  const ssdGlow = stage.partGlow(new THREE.Vector3(SSD_C.x, 0.6, SSD_C.z), 3.2);
  const ramGlow = stage.partGlow(new THREE.Vector3((RAM_X[0] + RAM_X[1]) / 2, 1.4, -0.3), 3.4);

  /** Where each hardware part's leader line ends. */
  const anchorOf = (id: PcPart): THREE.Vector3 => {
    switch (id) {
      case 'ring':
        return ringAt('l3').setX(CPU_C.x + 0.2);
      case 'bus':
        return new THREE.Vector3((CPU_C.x - 2.6 + RAM_X[1]) / 2 + 0.5, 0.2, CPU_C.z - 1.2);
      case 'ram':
        return new THREE.Vector3(RAM_X[0], 1.2, -0.3 - RAM_LEN * 0.42);
      case 'ssd':
        return new THREE.Vector3(SSD_C.x - 1.2, 0.45, SSD_C.z + 0.3);
      case 'pcie':
        return new THREE.Vector3(CPU_C.x + 1.2, 0.2, SSD_C.z - 0.8);
      case 'spreader':
        return new THREE.Vector3(CPU_C.x + 2.05, 2.75, CPU_C.z);
      default:
        return multi ? (P[id] ?? P.core0).clone() : blockTop(id);
    }
  };
  /** Corners of the board, for fitting the camera. */
  const boardBounds = () => {
    const pts: THREE.Vector3[] = [];
    for (const x of [BOARD.x - BOARD.w / 2, BOARD.x + BOARD.w / 2]) for (const z of [BOARD.z - BOARD.d / 2, BOARD.z + BOARD.d / 2]) pts.push(new THREE.Vector3(x, 0, z));
    if (spreader.visible) pts.push(CPU_C.clone().setY(2.8));
    return pts;
  };

  /**
   * Draws the TLB entries (page numbers, most recent first) on the slots. With `anim`, entries
   * slide from where they were in `prev`, a new one drops in, and a removed one slides off and fades.
   */
  const animateTlb = (prev: number[], cur: number[], anim: boolean, ease: number, outColor: string) => {
    const shown = new Set<number>();
    const tmp = new THREE.Vector3();
    let k = 0;
    cur.forEach((e, j) => {
      const c = tlbChips[k++];
      if (!c) return;
      shown.add(e);
      const i = anim ? prev.indexOf(e) : j;
      slotPos(j, c.mesh.position);
      if (i >= 0 && i !== j) c.mesh.position.lerp(slotPos(i, tmp), 1 - ease);
      if (i < 0) c.mesh.position.y += (1 - ease) * 0.9;
      c.mat.opacity = i < 0 ? Math.min(1, 0.2 + ease) : 1;
      c.mesh.visible = true;
    });
    if (anim) {
      for (let i = 0; i < prev.length; i++) {
        if (shown.has(prev[i])) continue;
        const c = tlbChips[k++];
        if (!c) break;
        slotPos(i, c.mesh.position).lerp(slotPos(tlbN, tmp), ease);
        c.mesh.position.y -= ease * 0.15;
        c.mat.color.set(outColor);
        c.mat.opacity = 1 - ease;
        c.mesh.visible = ease < 1;
      }
    }
    for (; k < tlbChips.length; k++) tlbChips[k].mesh.visible = false;
  };

  return {
    cores: nCores,
    coreTop,
    blockMats,
    ringParts,
    ringMat,
    ringLit,
    busTraces,
    pcieTraces,
    traceMat,
    busLit,
    litLine,
    spreader,
    dashMat,
    paths,
    ssdGlow,
    ramGlow,
    anchorOf,
    boardBounds,
    tlb: {
      get n() {
        return tlbN;
      },
      resize: (n: number) => {
        tlbN = n;
        makeTlb(n);
      },
      chips: tlbChips,
      mats: tlbMats,
      slotPos,
      animate: animateTlb,
    },
    /** Objects that move, hide or change material: keep them out of the static merge. */
    get dynamic(): THREE.Object3D[] {
      return [...ringParts, ...busTraces, ...pcieTraces, ...tlbChips.map((c) => c.mesh)];
    },
    dispose: () => {
      ihsMap.dispose();
      for (const c of tlbChips) c.mat.dispose();
      for (const t of dieTex) t.dispose();
      silk.userData.dispose();
    },
  };
}
