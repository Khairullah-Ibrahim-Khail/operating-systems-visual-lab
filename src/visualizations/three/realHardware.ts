import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Kit } from './hardware';

/**
 * Realistic hardware parts: real material colours (green and black circuit boards, black chip
 * packages, gold, copper, nickel, silicon) with a thin dark outline, lit by a studio environment
 * so that metal looks like metal. Every builder places its part with the base at y = 0.
 */

export interface RealMats {
  board: THREE.MeshStandardMaterial;
  dimmPcb: THREE.MeshStandardMaterial;
  chip: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  latch: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  nickel: THREE.MeshStandardMaterial;
  substrate: THREE.MeshStandardMaterial;
  silicon: THREE.MeshStandardMaterial;
  smd: THREE.MeshStandardMaterial;
  choke: THREE.MeshStandardMaterial;
  pinField: THREE.MeshStandardMaterial;
  /** Chip faces with their printed markings. */
  dramFace: THREE.MeshStandardMaterial;
  nandTop: THREE.MeshStandardMaterial;
  ctrlTop: THREE.MeshStandardMaterial;
  /** Soft dark blob laid under a part, where it meets the board. */
  contact: THREE.MeshBasicMaterial;
}

export interface RealKit {
  /** Drop-in Kit so the shared box()/polyline() helpers draw with real materials. */
  kit: Kit;
  m: RealMats;
  ink: THREE.LineBasicMaterial;
  inkFaint: THREE.LineBasicMaterial;
  dispose: () => void;
}

export const std = (color: string, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...extra });

/** A grid of gold dots on black: the LGA socket's pin field. */
function pinFieldTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#17191e';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#c9a24a';
  for (let y = 4; y < 256; y += 8) for (let x = 4; x < 256; x += 8) g.fillRect(x - 1.5, y - 1.5, 3, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Seeded random numbers, so the board looks the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function canvasTex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const MONO = '"IBM Plex Mono", Consolas, "Courier New", monospace';

/**
 * The printing on a chip package: light grey laser marking on black epoxy and the pin-1 dot.
 * Size in world units, so the text keeps its shape on any chip.
 */
export function chipMarkTexture(lines: string[], w: number, h: number, base: string) {
  const W = 256;
  const H = Math.max(32, Math.round((W * h) / w));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  // Faint moulding texture so the epoxy is not a flat colour.
  const r = rng(lines.join('').length * 977);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.025})`;
    g.fillRect(r() * W, r() * H, 1.5, 1.5);
  }
  const fs = Math.min(H / (lines.length + 1.6), W / 7.2);
  g.fillStyle = '#9aa0aa';
  g.font = `600 ${fs}px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * fs * 1.15));
  // Pin-1 dot: a small moulded dimple in one corner.
  g.fillStyle = '#0c0d10';
  g.beginPath();
  g.arc(W * 0.1, H * 0.16, Math.min(W, H) * 0.05, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1;
  g.stroke();
  return canvasTex(c);
}

/** One soft shadow, shared by every part: a blurred dark square, 62.5% of the texture wide. */
function contactTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(9px)';
  g.fillStyle = 'rgba(0,0,0,0.85)';
  g.fillRect(24, 24, 80, 80);
  return canvasTex(c, false);
}

export function makeRealKit(dark: boolean): RealKit {
  const pinTex = pinFieldTexture();
  pinTex.repeat.set(6, 6);
  const dramTex = chipMarkTexture(['DDR5 16Gb', 'x8 4800', '2523'], 0.72, 0.6, '#1a1c21');
  const nandTex = chipMarkTexture(['3D NAND', '512GB TLC'], 0.98, 0.74, '#1a1c21');
  const ctrlTex = chipMarkTexture(['NVMe', 'PCIe 4.0'], 0.72, 0.72, '#24272e');
  const shadowTex = contactTexture();
  // Solder mask is a thin glossy lacquer over the board: a clear coat on a matte base.
  const lacquer = (color: string, roughness: number) =>
    new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.55, clearcoatRoughness: 0.32, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const m: RealMats = {
    board: lacquer('#24302c', 0.8),
    dimmPcb: lacquer('#1f6a47', 0.65),
    chip: std('#1a1c21', 0.55),
    plastic: std('#202329', 0.75),
    latch: std('#d9dde3', 0.6),
    gold: std('#d8ad4a', 0.32, 0.9),
    copper: std('#b9773d', 0.45, 0.8),
    nickel: std('#c3c8cf', 0.3, 0.9),
    substrate: std('#3f6a3a', 0.65),
    silicon: std('#2c3242', 0.35, 0.25),
    smd: std('#b89b72', 0.6),
    choke: std('#59606b', 0.55, 0.3),
    pinField: std('#ffffff', 0.5, 0.4, { map: pinTex }),
    dramFace: std('#ffffff', 0.55, 0, { map: dramTex }),
    nandTop: std('#ffffff', 0.55, 0, { map: nandTex }),
    ctrlTop: std('#ffffff', 0.4, 0.15, { map: ctrlTex }),
    contact: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false, opacity: dark ? 0.75 : 0.55 }),
  };
  const ink = new THREE.LineBasicMaterial({ color: dark ? '#0b0d12' : '#151a24', transparent: true, opacity: 0.75 });
  const inkFaint = new THREE.LineBasicMaterial({ color: dark ? '#9fb3dc' : '#7d8db0', transparent: true, opacity: 0.6 });
  const kit: Kit = {
    palette: {
      bg: dark ? '#0b1020' : '#fdfdfe',
      fill: '#f2f4f8',
      board: '#24302c',
      line: dark ? '#9fb3dc' : '#1e3a8a',
      faint: '#7d8db0',
      accent: '#2563eb',
      grid: '#e4e9f5',
      chip: '#1a1c21',
      plastic: '#202329',
      silk: '#e8ecf2',
      link: '#b9773d',
    },
    fill: std('#f2f4f8', 0.6),
    board: m.board,
    chip: m.chip,
    plastic: m.plastic,
    line: ink,
    faint: inkFaint,
  };
  return {
    kit,
    m,
    ink,
    inkFaint,
    dispose: () => {
      for (const t of [pinTex, dramTex, nandTex, ctrlTex, shadowTex]) t.dispose();
      for (const mat of Object.values(m)) mat.dispose();
      kit.fill.dispose();
      ink.dispose();
      inkFaint.dispose();
    },
  };
}

/** Studio lighting: a soft environment for reflections, a sky/ground fill and one key light with soft shadows. */
export function addRealLights(scene: THREE.Scene, renderer: THREE.WebGLRenderer, shadowSize = 14) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a6, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(9, 18, 11);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -shadowSize;
  key.shadow.camera.right = key.shadow.camera.top = shadowSize;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 60;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 4;
  scene.add(key);
  return () => {
    env.dispose();
    pmrem.dispose();
  };
}

/** A solid with a thin ink outline. Base at y = 0. */
export function solid(rk: RealKit, w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], outline: THREE.LineBasicMaterial | null = rk.ink) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = h / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  if (outline) {
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), outline);
    edges.position.y = h / 2;
    g.add(edges);
    g.userData.edges = edges;
  }
  g.userData.mesh = mesh;
  return g;
}

export function cyl(rk: RealKit, r: number, h: number, mat: THREE.Material, seg = 20) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(r, r, h, seg);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = h / 2;
  mesh.castShadow = true;
  g.add(mesh);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), rk.ink);
  edges.position.y = h / 2;
  g.add(edges);
  return g;
}

/** Many small identical boxes in one draw call (pins, contacts, SMD parts). */
export function many(w: number, h: number, d: number, mat: THREE.Material, at: Array<[number, number, number]>) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, h / 2, 0);
  const im = new THREE.InstancedMesh(geo, mat, at.length);
  const o = new THREE.Object3D();
  at.forEach(([x, y, z], i) => {
    o.position.set(x, y, z);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

/** The motherboard: matte green-black PCB with gold-ringed mounting holes. Top surface at y = 0.18. */
export function realBoard(rk: RealKit, w: number, d: number) {
  const g = solid(rk, w, 0.18, d, rk.m.board);
  g.userData.mesh.castShadow = false;
  for (const [x, z] of [
    [-w / 2 + 0.45, -d / 2 + 0.45],
    [w / 2 - 0.45, -d / 2 + 0.45],
    [-w / 2 + 0.45, d / 2 - 0.45],
    [w / 2 - 0.45, d / 2 - 0.45],
  ]) {
    const ringGeo = new THREE.RingGeometry(0.1, 0.2, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, rk.m.gold);
    ring.position.set(x, 0.182, z);
    const holeGeo = new THREE.CircleGeometry(0.1, 20);
    holeGeo.rotateX(-Math.PI / 2);
    const hole = new THREE.Mesh(holeGeo, new THREE.MeshBasicMaterial({ color: '#0c0e12' }));
    hole.position.set(x, 0.183, z);
    g.add(ring, hole);
  }
  return g;
}

/**
 * DIMM slot with a DDR5 stick standing in it, long side along z. DDR5 puts its power chip
 * (PMIC) on the stick; 8 DRAM chips sit on each face, 4 either side of the centre.
 */
export function realDimm(rk: RealKit, length: number) {
  const g = new THREE.Group();
  g.add(solid(rk, 0.46, 0.3, length + 0.5, rk.m.plastic));
  for (const end of [-1, 1]) {
    const latch = solid(rk, 0.4, 0.62, 0.22, rk.m.latch);
    latch.position.set(0, 0.18, end * (length / 2 + 0.16));
    g.add(latch);
  }
  const pcbH = 1.35;
  const pcb = solid(rk, 0.07, pcbH, length, rk.m.dimmPcb);
  pcb.position.y = 0.22;
  g.add(pcb);
  // Eight DRAM packages per face, with a gap in the middle for the PMIC.
  const chipZ = [-3.35, -2.5, -1.65, -0.8, 0.8, 1.65, 2.5, 3.35].map((z) => (z * length) / 8.2);
  for (const side of [-1, 1]) {
    for (const z of chipZ) {
      const face = rk.m.dramFace;
      const c = solid(rk, 0.06, 0.6, 0.72, [face, face, rk.m.chip, rk.m.chip, rk.m.chip, rk.m.chip]);
      c.position.set(side * 0.065, 0.62, z);
      g.add(c);
    }
    // A row of tiny termination resistors and decoupling caps along the top edge.
    const smd: Array<[number, number, number]> = [];
    for (let i = 0; i < 26; i++) smd.push([side * 0.05, 1.3, -length / 2 + 0.35 + (i * (length - 0.7)) / 25]);
    g.add(many(0.03, 0.06, 0.1, rk.m.smd, smd));
  }
  const pmic = solid(rk, 0.06, 0.3, 0.3, rk.m.chip);
  pmic.position.set(0.065, 0.95, 0);
  const spd = solid(rk, 0.05, 0.16, 0.16, rk.m.chip);
  spd.position.set(0.065, 0.5, 0.05);
  g.add(pmic, spd);
  g.userData.topY = 0.22 + pcbH;
  return g;
}

/**
 * M.2 2280 NVMe SSD in its slot, long side along x: a black PCB with the controller, two NAND
 * flash packages, a DRAM cache chip, and a nickel screw on its standoff at the far end.
 */
export function realSsd(rk: RealKit, length: number) {
  const g = new THREE.Group();
  const conn = solid(rk, 0.36, 0.28, 1.05, rk.m.plastic);
  conn.position.x = -length / 2 - 0.12;
  g.add(conn);
  const pcb = solid(rk, length, 0.05, 0.92, rk.m.chip);
  pcb.position.y = 0.2;
  g.add(pcb);
  const top = 0.25;
  const top4 = (t: THREE.Material, side: THREE.Material) => [side, side, t, side, side, side];
  const ctrl = solid(rk, 0.72, 0.07, 0.72, top4(rk.m.ctrlTop, rk.m.silicon));
  ctrl.position.set(-length / 2 + 0.75, top, 0);
  const dram = solid(rk, 0.38, 0.05, 0.5, rk.m.chip);
  dram.position.set(-length / 2 + 1.45, top, 0);
  g.add(ctrl, dram);
  for (const x of [0.15, 1.3]) {
    const nand = solid(rk, 0.98, 0.07, 0.74, top4(rk.m.nandTop, rk.m.chip));
    nand.position.set(x, top, 0);
    g.add(nand);
  }
  const caps: Array<[number, number, number]> = [];
  for (let i = 0; i < 9; i++) caps.push([-length / 2 + 0.35 + i * 0.12, top, 0.4]);
  g.add(many(0.06, 0.04, 0.04, rk.m.smd, caps));
  const standoff = cyl(rk, 0.13, 0.2, rk.m.nickel);
  standoff.position.x = length / 2 - 0.02;
  const screw = cyl(rk, 0.16, 0.08, rk.m.nickel);
  screw.position.set(length / 2 - 0.02, 0.25, 0);
  g.add(standoff, screw);
  g.userData.topY = top + 0.07;
  return g;
}

/** VRM: a row of power chokes with a solid capacitor beside each, as found next to every CPU socket. */
export function realVrm(rk: RealKit, count: number, along: 'x' | 'z') {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const o = (i - (count - 1) / 2) * 0.62;
    const choke = solid(rk, 0.48, 0.42, 0.48, rk.m.choke);
    const cap = cyl(rk, 0.13, 0.36, rk.m.nickel, 16);
    if (along === 'x') {
      choke.position.set(o, 0, 0);
      cap.position.set(o, 0, 0.55);
    } else {
      choke.position.set(0, 0, o);
      cap.position.set(0.55, 0, o);
    }
    g.add(choke, cap);
  }
  return g;
}

/** LGA socket: black frame and the gold pin field the CPU package sits on. Returns its inner top height. */
export function realSocket(rk: RealKit, size: number) {
  const g = new THREE.Group();
  const field = solid(rk, size - 0.3, 0.06, size - 0.3, rk.m.pinField, null);
  g.add(field);
  const t = 0.32;
  for (const [x, z, w, d] of [
    [0, -(size - t) / 2, size, t],
    [0, (size - t) / 2, size, t],
    [-(size - t) / 2, 0, t, size - 2 * t],
    [(size - t) / 2, 0, t, size - 2 * t],
  ]) {
    const bar = solid(rk, w, 0.16, d, rk.m.plastic);
    bar.position.set(x, 0, z);
    g.add(bar);
  }
  // Steel retention lever along one side.
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, size, 12), rk.m.nickel);
  lever.rotation.x = Math.PI / 2;
  lever.position.set(size / 2 + 0.16, 0.12, 0);
  lever.castShadow = true;
  g.add(lever);
  g.userData.topY = 0.06;
  return g;
}

/** Small gold capacitor pads in a ring on a CPU package, between the die and the edge. */
export function packagePads(rk: RealKit, size: number, y: number) {
  const at: Array<[number, number, number]> = [];
  const r = size / 2 - 0.22;
  for (let i = 0; i < 14; i++) {
    const t = -r + 0.1 + (i * (2 * r - 0.2)) / 13;
    at.push([t, y, -r], [t, y, r], [-r, y, t], [r, y, t]);
  }
  return many(0.09, 0.03, 0.05, rk.m.gold, at);
}

/**
 * A soft contact shadow under a part of footprint w × d: darkest right under it, fading out a
 * little past its edges, so parts sit on the board instead of floating. Lay it at the board top.
 */
export function contactShadow(rk: RealKit, w: number, d: number, spread = 0.35) {
  const geo = new THREE.PlaneGeometry((w + spread) / 0.625, (d + spread) / 0.625);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, rk.m.contact);
  mesh.renderOrder = 1;
  return mesh;
}

export interface SilkMark {
  text: string;
  /** Centre, in board coordinates (board centre = 0, 0). */
  x: number;
  z: number;
  /** Letter height in world units. */
  size: number;
  /** Turned a quarter turn, reading from the front edge towards the back. */
  vertical?: boolean;
}
export interface SilkBox {
  x: number;
  z: number;
  w: number;
  d: number;
}

/**
 * The board's printed layer: fine signal traces showing through the solder mask, vias, white
 * silkscreen reference names (CPU1, DIMM_A1, M2_1) and part outlines, as on every real board.
 * A transparent sheet laid just above the board top; coordinates are board-local.
 */
export function boardSilk(w: number, d: number, marks: SilkMark[], boxes: SilkBox[], keepOut: SilkBox[] = []) {
  const W = 2048;
  const H = Math.round((W * d) / w);
  const sc = W / w;
  const px = (x: number) => (x + w / 2) * sc;
  const pz = (z: number) => (z + d / 2) * sc;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  // Traces: bundles of parallel lines with one 45° bend, a little lighter than the mask above them.
  const r = rng(20261212);
  const blocked = (x: number, z: number) => keepOut.some((k) => Math.abs(x - k.x) < k.w / 2 && Math.abs(z - k.z) < k.d / 2);
  g.lineCap = 'round';
  for (let b = 0; b < 46; b++) {
    const n = 3 + Math.floor(r() * 6);
    const x0 = (r() - 0.5) * (w - 1);
    const z0 = (r() - 0.5) * (d - 1);
    if (blocked(x0, z0)) continue;
    const horiz = r() < 0.5;
    const len1 = 0.6 + r() * 2.4;
    const len2 = 0.4 + r() * 1.8;
    const sgn = r() < 0.5 ? -1 : 1;
    const gap = 0.07;
    g.strokeStyle = 'rgba(150,196,174,0.17)';
    g.lineWidth = 0.022 * sc;
    for (let i = 0; i < n; i++) {
      const o = i * gap;
      const pts: Array<[number, number]> = horiz
        ? [[x0, z0 + o], [x0 + len1, z0 + o], [x0 + len1 + len2, z0 + o + sgn * len2]]
        : [[x0 + o, z0], [x0 + o, z0 + len1], [x0 + o + sgn * len2, z0 + len1 + len2]];
      g.beginPath();
      pts.forEach(([x, z], k) => (k ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z))));
      g.stroke();
      // A via where the trace dives to an inner layer.
      const [vx, vz] = pts[2];
      g.fillStyle = 'rgba(205,170,90,0.55)';
      g.beginPath();
      g.arc(px(vx), pz(vz), 0.028 * sc, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Silkscreen: white ink.
  g.strokeStyle = 'rgba(234,238,244,0.82)';
  g.fillStyle = 'rgba(234,238,244,0.9)';
  g.lineWidth = 0.03 * sc;
  for (const b of boxes) g.strokeRect(px(b.x - b.w / 2), pz(b.z - b.d / 2), b.w * sc, b.d * sc);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const mk of marks) {
    g.save();
    g.translate(px(mk.x), pz(mk.z));
    if (mk.vertical) g.rotate(-Math.PI / 2);
    g.font = `700 ${mk.size * sc}px ${MONO}`;
    g.fillText(mk.text, 0, 0);
    g.restore();
  }
  const tex = canvasTex(c);
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.7 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 0;
  mesh.userData.dispose = () => {
    tex.dispose();
    mat.dispose();
    geo.dispose();
  };
  return mesh;
}

/**
 * Die-photo look for a block on the silicon: 'sram' is the regular grid of memory arrays that
 * caches and TLBs are made of; 'logic' is the random-looking rows of standard cells in a core.
 * Light greys, so the block's own colour (and its glow when active) still shows through.
 * One texture tile covers `tile` world units.
 */
export function dieTexture(kind: 'sram' | 'logic', w: number, d: number, tile = 0.62) {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const r = rng(kind === 'sram' ? 7 : 13);
  if (kind === 'sram') {
    g.fillStyle = '#d6dae2';
    g.fillRect(0, 0, N, N);
    // Two by two banks, each a dense run of bit lines, with a darker decoder spine between them.
    for (const [bx, by] of [[4, 4], [68, 4], [4, 68], [68, 68]]) {
      g.fillStyle = '#e9ecf1';
      g.fillRect(bx, by, 56, 56);
      g.fillStyle = 'rgba(120,128,145,0.35)';
      for (let y = by + 2; y < by + 56; y += 3) g.fillRect(bx, y, 56, 1);
      g.fillStyle = 'rgba(120,128,145,0.18)';
      for (let x = bx + 4; x < bx + 56; x += 8) g.fillRect(x, by, 1, 56);
    }
    g.fillStyle = '#9ba3b2';
    g.fillRect(62, 0, 4, N);
    g.fillRect(0, 62, N, 4);
  } else {
    g.fillStyle = '#cfd3db';
    g.fillRect(0, 0, N, N);
    // Rows of cells of random width and shade, with thin wiring on top.
    for (let y = 0; y < N; y += 8) {
      let x = 0;
      while (x < N) {
        const cw = 3 + Math.floor(r() * 10);
        const v = 190 + Math.floor(r() * 50);
        g.fillStyle = `rgb(${v},${v + 3},${v + 9})`;
        g.fillRect(x, y + 1, cw - 1, 6);
        x += cw;
      }
    }
    g.fillStyle = 'rgba(110,118,135,0.28)';
    for (let i = 0; i < 18; i++) g.fillRect(Math.floor(r() * N), 0, 1, N);
  }
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(Math.max(1, w / tile), Math.max(1, d / tile));
  return t;
}

/** Fine, slightly uneven brushing on the nickel lid of the CPU, with its laser-etched marking. */
export function ihsTexture(lines: string[]) {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8cdd5';
  g.fillRect(0, 0, N, N);
  const r = rng(31);
  for (let i = 0; i < 1400; i++) {
    const v = 175 + Math.floor(r() * 70);
    g.fillStyle = `rgba(${v},${v + 4},${v + 10},0.35)`;
    g.fillRect(r() * N, r() * N, 30 + r() * 140, 1);
  }
  g.fillStyle = 'rgba(70,76,88,0.75)';
  g.font = `600 30px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, N / 2, N / 2 + (i - (lines.length - 1) / 2) * 40));
  return canvasTex(c);
}
