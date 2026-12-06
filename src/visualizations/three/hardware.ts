import * as THREE from 'three';

/**
 * Procedural hardware models in a technical line-art style: light solid faces
 * with crisp dark edges, like an engineering illustration.
 */

export interface Palette {
  bg: string;
  fill: string;
  board: string;
  line: string;
  faint: string;
  accent: string;
  grid: string;
  chip: string;
  /** Dark plastic: connectors, slots, ports. */
  plastic: string;
  /** Silkscreen text printed on the board. */
  silk: string;
  /** Inactive paths: quiet but clearly visible. */
  link: string;
}

export const PALETTES: Record<'light' | 'dark', Palette> = {
  light: { bg: '#fdfdfe', fill: '#ffffff', board: '#eef3fc', line: '#1e3a8a', faint: '#b4c3ec', accent: '#2563eb', grid: '#e4e9f5', chip: '#dfe7f8', plastic: '#c9d5f0', silk: '#5b6fae', link: '#8396cf' },
  dark: { bg: '#0b1020', fill: '#1a2440', board: '#111a2f', line: '#8fb0ff', faint: '#2f3f66', accent: '#6d97ff', grid: '#18213a', chip: '#223056', plastic: '#2a3a63', silk: '#7f97d6', link: '#4d63a0' },
};

export interface Kit {
  palette: Palette;
  fill: THREE.Material;
  board: THREE.Material;
  chip: THREE.Material;
  plastic: THREE.Material;
  line: THREE.LineBasicMaterial;
  faint: THREE.LineBasicMaterial;
}

/** Shaded (Lambert) faces so tops read lighter than sides, with crisp outlines on top. */
export function makeKit(palette: Palette): Kit {
  const poly = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
  const mat = (color: string) => new THREE.MeshLambertMaterial({ color, ...poly });
  return {
    palette,
    fill: mat(palette.fill),
    board: mat(palette.board),
    chip: mat(palette.chip),
    plastic: mat(palette.plastic),
    line: new THREE.LineBasicMaterial({ color: palette.line }),
    faint: new THREE.LineBasicMaterial({ color: palette.faint }),
  };
}

/** Soft studio lighting for the shaded materials. */
export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe6f7, 2.3));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9);
  sun.position.set(6, 14, 9);
  scene.add(sun);
}

/** A box with outlined edges. Position is the centre of its base. */
export function box(kit: Kit, w: number, h: number, d: number, opts: { mat?: THREE.Material; lineMat?: THREE.LineBasicMaterial } = {}) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, opts.mat ?? kit.fill);
  mesh.position.y = h / 2;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), opts.lineMat ?? kit.line);
  edges.position.y = h / 2;
  g.add(mesh, edges);
  g.userData.edges = edges;
  return g;
}

function cylinder(kit: Kit, r: number, h: number, mat?: THREE.Material) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(r, r, h, 24);
  const mesh = new THREE.Mesh(geo, mat ?? kit.fill);
  mesh.position.y = h / 2;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), kit.line);
  edges.position.y = h / 2;
  g.add(mesh, edges);
  return g;
}

/** Flat outline drawn on a surface (e.g. a circuit trace or slot marking). */
export function polyline(points: THREE.Vector3[], mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial) {
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), mat);
  line.computeLineDistances();
  return line;
}

export function motherboard(kit: Kit, w: number, d: number) {
  const g = box(kit, w, 0.18, d, { mat: kit.board });
  // Mounting holes
  for (const [x, z] of [
    [-w / 2 + 0.5, -d / 2 + 0.5],
    [w / 2 - 0.5, -d / 2 + 0.5],
    [-w / 2 + 0.5, d / 2 - 0.5],
    [w / 2 - 0.5, d / 2 - 0.5],
  ]) {
    const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CircleGeometry(0.16, 16)), kit.faint);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.185, z);
    g.add(ring);
  }
  return g;
}

/** CPU: socket, package with pins, heat-spreader and the die where the running context lives. */
export function cpu(kit: Kit) {
  const g = new THREE.Group();
  const socket = box(kit, 3.4, 0.16, 3.4, { mat: kit.chip });
  const pkg = box(kit, 2.8, 0.22, 2.8);
  pkg.position.y = 0.16;
  const spreader = box(kit, 2.1, 0.12, 2.1, { mat: kit.chip });
  spreader.position.y = 0.38;
  g.add(socket, pkg, spreader);
  // Contact pins along the socket edge
  const pinGeo = new THREE.BoxGeometry(0.1, 0.06, 0.18);
  const pinMat = new THREE.MeshBasicMaterial({ color: kit.palette.line });
  const pins = new THREE.InstancedMesh(pinGeo, pinMat, 4 * 11);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < 11; i++) {
    const p = -1.25 + i * 0.25;
    for (const [x, z, rot] of [
      [p, -1.6, 0],
      [p, 1.6, 0],
      [-1.6, p, Math.PI / 2],
      [1.6, p, Math.PI / 2],
    ]) {
      m.makeRotationY(rot);
      m.setPosition(x, 0.19, z);
      pins.setMatrixAt(n++, m);
    }
  }
  g.add(pins);
  g.userData.topY = 0.5;
  return g;
}

/** A DIMM: a standing board with memory chips on both sides, in a slot. */
export function ramModule(kit: Kit, length: number) {
  const g = new THREE.Group();
  const slot = box(kit, 0.42, 0.22, length + 0.3, { mat: kit.plastic });
  const pcb = box(kit, 0.08, 1.15, length);
  pcb.position.y = 0.22;
  g.add(slot, pcb);
  // Retention latches at both ends of the slot
  for (const end of [-1, 1]) {
    const latch = box(kit, 0.36, 0.55, 0.16, { mat: kit.plastic });
    latch.position.set(0, 0.22, end * (length / 2 + 0.1));
    g.add(latch);
  }
  const chips = Math.floor(length / 0.62);
  for (let i = 0; i < chips; i++) {
    const z = -length / 2 + 0.38 + i * 0.62;
    for (const side of [-1, 1]) {
      const chip = box(kit, 0.06, 0.5, 0.46, { mat: kit.chip });
      chip.position.set(side * 0.07, 0.55, z);
      g.add(chip);
    }
  }
  return g;
}

/** Programmable interval timer: a small chip with its quartz crystal. */
export function timerChip(kit: Kit) {
  const g = new THREE.Group();
  const chip = box(kit, 1.1, 0.22, 1.1, { mat: kit.chip });
  const crystal = cylinder(kit, 0.18, 0.5);
  crystal.position.set(0.95, 0, -0.2);
  const crystal2 = cylinder(kit, 0.18, 0.5);
  crystal2.position.set(0.95, 0, 0.25);
  g.add(chip, crystal, crystal2);
  return g;
}

/** Hard disk drive with a visible platter and actuator arm. */
export function disk(kit: Kit) {
  const g = new THREE.Group();
  const body = box(kit, 2.9, 0.55, 3.6);
  g.add(body);
  for (const r of [1.15, 0.28]) {
    const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CircleGeometry(r, 40)), kit.line);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.56, -0.35);
    g.add(ring);
  }
  g.add(polyline([new THREE.Vector3(1.1, 0.57, 1.4), new THREE.Vector3(0.3, 0.57, 0.15)], kit.line));
  g.userData.topY = 0.56;
  return g;
}

/** Flat tray marking an area of the board. */
export function tray(kit: Kit, w: number, d: number) {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector3(-w / 2, 0.2, -d / 2),
    new THREE.Vector3(w / 2, 0.2, -d / 2),
    new THREE.Vector3(w / 2, 0.2, d / 2),
    new THREE.Vector3(-w / 2, 0.2, d / 2),
    new THREE.Vector3(-w / 2, 0.2, -d / 2),
  ];
  g.add(polyline(pts, new THREE.LineDashedMaterial({ color: kit.palette.line, dashSize: 0.18, gapSize: 0.12 })));
  return g;
}

/** A PCB drawn as a small card: coloured header strip on a light body. */
export function pcbCard(kit: Kit, color: THREE.Color) {
  const g = new THREE.Group();
  const w = 1.25;
  const d = 0.8;
  const body = box(kit, w, 0.08, d);
  const stripMat = new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.2), stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, 0.081, -d / 2 + 0.1);
  g.userData.size = { w, d };
  g.add(body, strip);
  g.userData.bodyMesh = body.children[0];
  return g;
}

// ---------------------------------------------------------------------------
// Board-level detail
// ---------------------------------------------------------------------------

/** Text printed on the board (silkscreen), lying flat so it rotates with the board. */
export function silk(kit: Kit, text: string, height = 0.32, rotate = 0) {
  const canvas = document.createElement('canvas');
  const px = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = `600 ${px}px ui-monospace, Consolas, monospace`;
  const w = Math.ceil(ctx.measureText(text).width) + 16;
  canvas.width = w;
  canvas.height = px + 16;
  ctx.font = `600 ${px}px ui-monospace, Consolas, monospace`;
  ctx.fillStyle = kit.palette.silk;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 8, canvas.height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rotate;
  return mesh;
}

/** Copper trace on the board with 45° bends between a and b (x/z plane). */
export function bentTrace(kit: Kit, a: [number, number], b: [number, number], y = 0.185) {
  const [ax, az] = a;
  const [bx, bz] = b;
  const dx = bx - ax;
  const dz = bz - az;
  const diag = Math.min(Math.abs(dx), Math.abs(dz));
  const mid1: [number, number] = [ax + Math.sign(dx) * (Math.abs(dx) - diag) / 2, az];
  const mid2: [number, number] = [mid1[0] + Math.sign(dx) * diag, az + Math.sign(dz) * diag];
  const pts = [a, mid1, mid2, b].map(([x, z]) => new THREE.Vector3(x, y, z));
  return polyline(pts, kit.faint);
}

/** Inductor (choke) and capacitor rows of a CPU voltage-regulator module. */
export function vrmRow(kit: Kit, count: number, along: 'x' | 'z') {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const choke = box(kit, 0.42, 0.34, 0.42, { mat: kit.chip });
    const cap = cylinder(kit, 0.11, 0.42, kit.fill);
    const o = i * 0.58;
    if (along === 'x') {
      choke.position.set(o, 0, 0);
      cap.position.set(o, 0, 0.45);
    } else {
      choke.position.set(0, 0, o);
      cap.position.set(-0.45, 0, o);
    }
    g.add(choke, cap);
  }
  return g;
}

/** Platform controller hub with a finned heatsink. */
export function chipset(kit: Kit) {
  const g = new THREE.Group();
  g.add(box(kit, 1.5, 0.1, 1.5, { mat: kit.chip }));
  const base = box(kit, 1.3, 0.12, 1.3);
  base.position.y = 0.1;
  g.add(base);
  for (let i = 0; i < 6; i++) {
    const fin = box(kit, 1.3, 0.32, 0.06);
    fin.position.set(0, 0.22, -0.55 + i * 0.22);
    g.add(fin);
  }
  return g;
}

/** Expansion slot (PCIe) of the given length. */
export function pcieSlot(kit: Kit, length: number) {
  const g = new THREE.Group();
  g.add(box(kit, length, 0.22, 0.26, { mat: kit.plastic }));
  const key = box(kit, 0.05, 0.23, 0.27, { mat: kit.chip });
  key.position.x = -length / 2 + 0.6;
  g.add(key);
  return g;
}

/** ATX 24-pin (or CPU 8-pin) power connector with its pin grid. */
export function powerConnector(kit: Kit, cols: number, rows = 2) {
  const g = new THREE.Group();
  const w = rows * 0.26 + 0.1;
  const d = cols * 0.21 + 0.1;
  g.add(box(kit, w, 0.42, d, { mat: kit.plastic }));
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const hole = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.14, 0.14)), kit.line);
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(-w / 2 + 0.18 + r * 0.26, 0.425, -d / 2 + 0.15 + c * 0.21);
      g.add(hole);
    }
  return g;
}

/** Rear I/O panel: USB stacks, Ethernet and display connectors. */
export function ioPanel(kit: Kit) {
  const g = new THREE.Group();
  const parts: Array<[number, number, number, number]> = [
    // [z, width(z), height, depth(x)]
    [-1.9, 0.7, 0.9, 0.9],
    [-1.0, 0.7, 0.9, 0.9],
    [-0.05, 0.8, 1.05, 1.0],
    [0.9, 0.7, 0.6, 0.8],
    [1.75, 0.7, 0.6, 0.8],
  ];
  for (const [z, wz, h, dx] of parts) {
    const b = box(kit, dx, h, wz);
    b.position.set(0, 0, z);
    g.add(b);
    const port = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(wz * 0.6, h * 0.35)), kit.line);
    port.rotation.y = -Math.PI / 2;
    port.position.set(-dx / 2 - 0.001, h * 0.5, z);
    g.add(port);
  }
  return g;
}

/** SATA data ports. */
export function sataPorts(kit: Kit, count: number) {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const p = box(kit, 0.5, 0.28, 0.32, { mat: kit.plastic });
    p.position.z = i * 0.42;
    g.add(p);
  }
  return g;
}

/** CMOS coin-cell battery in its holder. */
export function coinCell(kit: Kit) {
  const g = new THREE.Group();
  g.add(cylinder(kit, 0.42, 0.08, kit.plastic));
  const cell = cylinder(kit, 0.36, 0.1, kit.chip);
  cell.position.y = 0.08;
  g.add(cell);
  return g;
}

/** A cable drawn as a tube along a smooth curve. */
export function cable(kit: Kit, points: THREE.Vector3[], radius = 0.07) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 64, radius, 8, false);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, kit.plastic));
  g.add(polyline(curve.getPoints(64).map((p) => p.clone().setY(p.y + radius)), kit.line));
  return g;
}

// ---------------------------------------------------------------------------
// Current-generation parts
// ---------------------------------------------------------------------------

/** Parallel grooves drawn on a top face (fins / heatsink texture). */
function grooves(kit: Kit, w: number, d: number, y: number, count: number, along: 'x' | 'z') {
  const g = new THREE.Group();
  for (let i = 1; i < count; i++) {
    const t = -0.5 + i / count;
    const pts =
      along === 'x'
        ? [new THREE.Vector3(-w / 2 + 0.05, y, t * d), new THREE.Vector3(w / 2 - 0.05, y, t * d)]
        : [new THREE.Vector3(t * w, y, -d / 2 + 0.05), new THREE.Vector3(t * w, y, d / 2 - 0.05)];
    g.add(polyline(pts, kit.faint));
  }
  return g;
}

/** DDR5 DIMM with full-length heat spreaders, standing in a latched slot. */
export function ddr5Module(kit: Kit, length: number) {
  const g = new THREE.Group();
  const slot = box(kit, 0.42, 0.22, length + 0.3, { mat: kit.plastic });
  g.add(slot);
  for (const end of [-1, 1]) {
    const latch = box(kit, 0.36, 0.55, 0.16, { mat: kit.plastic });
    latch.position.set(0, 0.22, end * (length / 2 + 0.1));
    g.add(latch);
  }
  const spreader = box(kit, 0.2, 1.25, length - 0.1, { mat: kit.chip });
  spreader.position.y = 0.22;
  g.add(spreader);
  // Sculpted top edge and a label plate on the spreader
  const top = box(kit, 0.24, 0.12, length - 0.6);
  top.position.y = 1.47;
  g.add(top);
  for (const side of [-1, 1]) {
    const plate = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(length * 0.55, 0.42)), kit.line);
    plate.rotation.y = side * Math.PI / 2;
    plate.position.set(side * 0.101, 0.95, 0.15);
    g.add(plate);
  }
  return g;
}

/** LGA socket with load plate, retention lever and the CPU's integrated heat spreader. */
export function lgaCpu(kit: Kit) {
  const g = new THREE.Group();
  g.add(box(kit, 3.5, 0.12, 3.5, { mat: kit.plastic }));
  // Load plate: a frame around the package
  const frame = new THREE.Group();
  for (const [x, z, w, d] of [
    [0, -1.55, 3.3, 0.22],
    [0, 1.55, 3.3, 0.22],
    [-1.55, 0, 0.22, 2.9],
    [1.55, 0, 0.22, 2.9],
  ]) {
    const bar = box(kit, w, 0.1, d, { mat: kit.chip });
    bar.position.set(x, 0.12, z);
    frame.add(bar);
  }
  g.add(frame);
  const pkg = box(kit, 2.8, 0.14, 2.8, { mat: kit.chip });
  pkg.position.y = 0.12;
  g.add(pkg);
  const ihs = box(kit, 2.1, 0.22, 2.1);
  ihs.position.y = 0.26;
  g.add(ihs);
  // Retention lever along the right edge with its hook
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.3, 10), kit.chip);
  lever.rotation.x = Math.PI / 2;
  lever.position.set(1.85, 0.2, 0);
  const leverEdges = new THREE.LineSegments(new THREE.EdgesGeometry(lever.geometry, 40), kit.line);
  leverEdges.rotation.copy(lever.rotation);
  leverEdges.position.copy(lever.position);
  g.add(lever, leverEdges);
  const hook = box(kit, 0.4, 0.08, 0.08, { mat: kit.chip });
  hook.position.set(2.0, 0.17, 1.65);
  g.add(hook);
  g.userData.topY = 0.48;
  return g;
}

/** Finned VRM heatsink. */
export function vrmHeatsink(kit: Kit, w: number, d: number) {
  const g = new THREE.Group();
  const body = box(kit, w, 0.75, d, { mat: kit.chip });
  g.add(body);
  g.add(grooves(kit, w, d, 0.751, Math.round(Math.max(w, d) / 0.28), w > d ? 'z' : 'x'));
  return g;
}

/** Sculpted rear-I/O shroud with ports on its outer face (facing −x). */
export function ioShroud(kit: Kit, depth: number) {
  const g = new THREE.Group();
  const body = box(kit, 1.1, 1.25, depth, { mat: kit.chip });
  g.add(body);
  const cap = box(kit, 0.7, 0.18, depth - 0.4);
  cap.position.set(0.1, 1.25, 0);
  g.add(cap);
  const ports: Array<[number, number, number, number]> = [
    [-1.9, 0.45, 0.55, 0.35],
    [-1.2, 0.45, 0.55, 0.35],
    [-0.4, 0.5, 0.7, 0.55],
    [0.5, 0.45, 0.55, 0.35],
    [1.3, 0.4, 0.6, 0.3],
  ];
  for (const [z, y, w, h] of ports) {
    if (Math.abs(z) > depth / 2 - 0.3) continue;
    const port = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h)), kit.line);
    port.rotation.y = -Math.PI / 2;
    port.position.set(-0.551, y, z);
    g.add(port);
  }
  return g;
}

/** PCIe x16 slot with steel reinforcement. */
export function armoredPcie(kit: Kit, length: number) {
  const g = new THREE.Group();
  const armor = box(kit, length + 0.2, 0.26, 0.4, { mat: kit.fill });
  g.add(armor);
  const slot = box(kit, length, 0.04, 0.2, { mat: kit.plastic });
  slot.position.y = 0.26;
  g.add(slot);
  return g;
}

/** NVMe M.2 SSD under a slim heatsink, with its mounting screw. */
export function m2Ssd(kit: Kit, length: number) {
  const g = new THREE.Group();
  const pcb = box(kit, length, 0.06, 1.0, { mat: kit.plastic });
  g.add(pcb);
  const sink = box(kit, length - 0.25, 0.22, 1.1, { mat: kit.chip });
  sink.position.set(-0.05, 0.06, 0);
  g.add(sink);
  g.add(grooves(kit, length - 0.25, 1.1, 0.281, 7, 'x'));
  const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), kit.fill);
  screw.position.set(length / 2 - 0.08, 0.12, 0);
  g.add(screw);
  g.userData.topY = 0.28;
  return g;
}

/** Empty M.2 slot: connector, standoff and outline of the card area. */
export function m2Slot(kit: Kit, length: number) {
  const g = new THREE.Group();
  const conn = box(kit, 0.25, 0.14, 0.9, { mat: kit.plastic });
  conn.position.x = -length / 2;
  g.add(conn);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(length, 0.9)), kit.faint);
  outline.rotation.x = -Math.PI / 2;
  outline.position.y = 0.01;
  g.add(outline);
  return g;
}

/** Flat modern chipset heatsink with an inset plate. */
export function chipsetHeatsink(kit: Kit) {
  const g = new THREE.Group();
  g.add(box(kit, 2.0, 0.24, 2.0, { mat: kit.chip }));
  const plate = box(kit, 1.2, 0.06, 1.2);
  plate.position.y = 0.24;
  g.add(plate);
  return g;
}

/** Small multi-pin header (fan, front panel). */
export function pinHeader(kit: Kit, pins: number) {
  const g = new THREE.Group();
  g.add(box(kit, pins * 0.12 + 0.08, 0.18, 0.2, { mat: kit.plastic }));
  return g;
}

/** Row of POST debug LEDs. */
export function debugLeds(kit: Kit) {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const led = box(kit, 0.14, 0.08, 0.22, { mat: kit.fill });
    led.position.z = i * 0.3;
    g.add(led);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Buses and kernel-space modules
// ---------------------------------------------------------------------------

/**
 * A flat copper trace (ribbon) following `points` on the board, with rounded
 * joints and via pads at both ends. Returns the meshes so callers can restyle
 * them when the bus is active.
 */
export function copperTrace(points: THREE.Vector3[], width: number, mat: THREE.Material): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) continue;
    const geo = new THREE.PlaneGeometry(len, width);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set((a.x + b.x) / 2, a.y, (a.z + b.z) / 2);
    m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    meshes.push(m);
  }
  const disc = (p: THREE.Vector3, r: number) => {
    const geo = new THREE.CircleGeometry(r, 16);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(p);
    meshes.push(m);
  };
  points.slice(1, -1).forEach((p) => disc(p, width / 2));
  disc(points[0], width * 0.95);
  disc(points[points.length - 1], width * 0.95);
  return meshes;
}

/** A software module of the kernel, drawn as a flat labelled slab in kernel space. */
export function kernelModule(kit: Kit, w: number, d: number) {
  const g = box(kit, w, 0.22, d, { mat: kit.fill });
  return g;
}

/** Small interrupt-controller chip. */
export function apicChip(kit: Kit) {
  const g = new THREE.Group();
  g.add(box(kit, 0.8, 0.16, 0.8, { mat: kit.chip }));
  return g;
}

/**
 * Symbol drawn on the top face of a kernel module so it is recognisable
 * without reading: scheduler = a queue with a pointer picking the first entry,
 * dispatcher = an arrow into a bracket (send to the CPU), handler = a lightning bolt.
 * `y` is the height of the top face; the symbol spans about `size` units.
 */
export function moduleGlyph(kind: 'scheduler' | 'dispatcher' | 'handler', size: number, y: number, mat: THREE.LineBasicMaterial) {
  const g = new THREE.Group();
  const s = size / 2;
  const P = (x: number, z: number) => new THREE.Vector3(x * s, y, z * s);
  const line = (pts: THREE.Vector3[]) => g.add(polyline(pts, mat));
  if (kind === 'scheduler') {
    for (const z of [-0.5, 0, 0.5]) line([P(-0.25, z), P(0.75, z)]);
    line([P(-0.85, -0.75), P(-0.45, -0.5), P(-0.85, -0.25), P(-0.85, -0.75)]);
  } else if (kind === 'dispatcher') {
    line([P(-0.8, 0), P(0.35, 0)]);
    line([P(0.05, -0.32), P(0.4, 0), P(0.05, 0.32)]);
    line([P(0.62, -0.62), P(0.8, -0.62), P(0.8, 0.62), P(0.62, 0.62)]);
  } else {
    line([P(0.2, -0.85), P(-0.35, 0.05), P(0.15, 0.05), P(-0.25, 0.85)]);
  }
  return g;
}
