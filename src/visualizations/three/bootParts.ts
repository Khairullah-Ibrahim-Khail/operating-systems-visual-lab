import * as THREE from 'three';
import { MONO, canvasTex, chipMarkTexture, cyl, many, solid, std, type RealKit } from './realHardware';

/**
 * Real parts a PC needs to start: the chipset (PCH) under its heatsink, the SPI flash that holds the
 * firmware, the TPM, the CMOS battery, the rear I/O ports, the network controller, the graphics card,
 * the ATX power connector and supply, the power button, a monitor, a keyboard, a USB stick and a
 * network boot server. Every builder places its part with the base at y = 0 and records what it
 * creates in `own`, so the scene can dispose of it.
 */
export interface Owned {
  own: Array<THREE.Material | THREE.Texture | THREE.BufferGeometry>;
}

const top6 = (t: THREE.Material, side: THREE.Material) => [side, side, t, side, side, side];

/** A chip package with its printed marking on top (w along x, d along z). */
export function markedChip(rk: RealKit, o: Owned, w: number, d: number, h: number, lines: string[], base = '#1a1c21') {
  const tex = chipMarkTexture(lines, w, d, base);
  const face = std('#ffffff', 0.5, 0, { map: tex });
  o.own.push(tex, face);
  return solid(rk, w, h, d, top6(face, rk.m.chip));
}

/** SOIC-8 SPI flash: a small package with four gull-wing legs each side. */
export function spiFlash(rk: RealKit, o: Owned, lines: string[]) {
  const g = new THREE.Group();
  const body = markedChip(rk, o, 0.62, 0.42, 0.09, lines);
  body.position.y = 0.03;
  g.add(body);
  const legs: Array<[number, number, number]> = [];
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) legs.push([-0.22 + i * 0.147, 0, side * 0.25]);
  g.add(many(0.06, 0.04, 0.12, rk.m.nickel, legs));
  return g;
}

/** The PCH under a finned aluminium heatsink (the chip itself shows at the front edge). */
export function pchWithHeatsink(rk: RealKit, o: Owned, size: number) {
  const g = new THREE.Group();
  const chip = markedChip(rk, o, size * 0.62, size * 0.62, 0.1, ['PCH', 'Z790'], '#26292f');
  g.add(chip);
  const alu = std('#8e98a6', 0.35, 0.85);
  o.own.push(alu);
  const base = solid(rk, size, 0.12, size, alu);
  base.position.y = 0.1;
  g.add(base);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const fin = solid(rk, 0.07, 0.42, size * 0.92, alu);
    fin.position.set(-size / 2 + 0.12 + (i * (size - 0.24)) / (n - 1), 0.22, 0);
    g.add(fin);
  }
  g.userData.topY = 0.64;
  return g;
}

/** CR2032 coin cell in its holder. */
export function coinCell(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const holder = cyl(rk, 0.5, 0.1, rk.m.plastic, 28);
  g.add(holder);
  const cellTex = chipMarkTexture(['CR2032', '3V'], 0.8, 0.8, '#b9bfc8');
  const cellTop = std('#ffffff', 0.28, 0.9, { map: cellTex });
  o.own.push(cellTex, cellTop);
  const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 32);
  o.own.push(geo);
  const cell = new THREE.Mesh(geo, [rk.m.nickel, cellTop, rk.m.nickel]);
  cell.position.y = 0.16;
  cell.castShadow = true;
  g.add(cell);
  g.userData.topY = 0.21;
  return g;
}

/** Rear I/O, long side along z at the board's back edge: a USB stack, an RJ45 jack, another USB stack. */
export function rearIo(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const blue = std('#2f6fd6', 0.5);
  const led = std('#f6b73c', 0.4, 0, { emissive: '#f6b73c', emissiveIntensity: 0.4 });
  o.own.push(blue, led);
  const usb = (z: number) => {
    const shell = solid(rk, 0.95, 0.62, 0.62, rk.m.nickel);
    shell.position.set(0, 0, z);
    g.add(shell);
    for (const y of [0.12, 0.36]) {
      const port = solid(rk, 0.02, 0.14, 0.44, blue, null);
      port.position.set(-0.48, y, z);
      g.add(port);
    }
  };
  usb(-1.2);
  const rj = solid(rk, 0.95, 0.66, 0.72, rk.m.nickel);
  g.add(rj);
  const hole = solid(rk, 0.02, 0.3, 0.42, rk.m.plastic, null);
  hole.position.set(-0.48, 0.18, 0);
  g.add(hole);
  for (const dz of [-0.24, 0.24]) {
    const l = solid(rk, 0.02, 0.07, 0.1, led, null);
    l.position.set(-0.48, 0.52, dz);
    g.add(l);
  }
  usb(1.1);
  return g;
}

/** PCIe ×16 slot (along x) with a graphics card standing in it; display ports on its bracket at x min. */
export function graphicsCard(rk: RealKit, o: Owned, length: number) {
  const g = new THREE.Group();
  const slot = solid(rk, length + 0.4, 0.26, 0.34, rk.m.plastic);
  g.add(slot);
  const pcb = solid(rk, length, 1.55, 0.07, rk.m.board);
  pcb.position.set(0, 0.2, -0.02);
  g.add(pcb);
  const fingers: Array<[number, number, number]> = [];
  for (let i = 0; i < 30; i++) fingers.push([-length / 2 + 0.3 + (i * (length - 0.6)) / 29, 0.12, -0.02]);
  g.add(many(0.05, 0.12, 0.09, rk.m.gold, fingers));
  // Cooler shroud on the component side (facing +z), with two fans.
  const shroudMat = std('#2b2f37', 0.45, 0.4);
  const fanMat = std('#14161b', 0.6, 0.1);
  o.own.push(shroudMat, fanMat);
  const shroud = solid(rk, length - 0.2, 1.25, 0.32, shroudMat);
  shroud.position.set(0.05, 0.32, 0.18);
  g.add(shroud);
  for (const x of [-length / 4, length / 4]) {
    const ringGeo = new THREE.TorusGeometry(0.48, 0.04, 8, 32);
    const discGeo = new THREE.CircleGeometry(0.44, 32);
    o.own.push(ringGeo, discGeo);
    const ring = new THREE.Mesh(ringGeo, rk.m.nickel);
    ring.position.set(x, 0.95, 0.35);
    const disc = new THREE.Mesh(discGeo, fanMat);
    disc.position.set(x, 0.95, 0.345);
    g.add(ring, disc);
    for (let b = 0; b < 7; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.02), fanMat);
      o.own.push(blade.geometry);
      blade.position.set(x + Math.cos((b / 7) * Math.PI * 2) * 0.22, 0.95 + Math.sin((b / 7) * Math.PI * 2) * 0.22, 0.36);
      blade.rotation.z = (b / 7) * Math.PI * 2 + 0.5;
      g.add(blade);
    }
    const hub = cyl(rk, 0.13, 0.04, rk.m.nickel, 20);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(x, 0.95, 0.38);
    g.add(hub);
  }
  // GPU chip visible on the back of the board, and the metal bracket with DisplayPort / HDMI.
  const gpu = markedChip(rk, o, 0.9, 0.9, 0.06, ['GPU', 'GDDR6'], '#24272e');
  gpu.rotation.x = -Math.PI / 2;
  gpu.position.set(0.2, 0.95, -0.06);
  g.add(gpu);
  const bracket = solid(rk, 0.05, 1.8, 0.7, rk.m.nickel);
  bracket.position.set(-length / 2 - 0.05, 0.12, 0.12);
  g.add(bracket);
  for (const y of [0.45, 0.85, 1.25]) {
    const port = solid(rk, 0.04, 0.22, 0.42, rk.m.plastic, null);
    port.position.set(-length / 2 - 0.09, y, 0.12);
    g.add(port);
  }
  g.userData.topY = 1.75;
  return g;
}

/** 24-pin ATX power connector (2 × 12), long side along z. */
export function atx24(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const white = std('#e9e6dc', 0.6);
  o.own.push(white);
  g.add(solid(rk, 0.62, 0.55, 2.7, white));
  const pins: Array<[number, number, number]> = [];
  for (const x of [-0.14, 0.14]) for (let i = 0; i < 12; i++) pins.push([x, 0.5, -1.2 + i * 0.218]);
  g.add(many(0.1, 0.06, 0.1, rk.m.chip, pins));
  return g;
}

/** A front-panel pin header (2 × 5) for the case's power switch and LEDs. */
export function frontPanelHeader(rk: RealKit) {
  const g = new THREE.Group();
  g.add(solid(rk, 0.9, 0.08, 0.36, rk.m.plastic));
  const pins: Array<[number, number, number]> = [];
  for (const z of [-0.08, 0.08]) for (let i = 0; i < 5; i++) pins.push([-0.32 + i * 0.16, 0.08, z]);
  g.add(many(0.04, 0.3, 0.04, rk.m.gold, pins));
  return g;
}

/** ATX power supply: steel box, fan grille on top, a label and the cable exit. */
export function powerSupply(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const steel = std('#3a3f48', 0.42, 0.7);
  const grill = std('#1c1f24', 0.6, 0.3);
  o.own.push(steel, grill);
  g.add(solid(rk, 2.7, 1.6, 3.0, steel));
  const ringGeo = new THREE.TorusGeometry(0.95, 0.035, 8, 40);
  const discGeo = new THREE.CircleGeometry(0.98, 40);
  discGeo.rotateX(-Math.PI / 2);
  o.own.push(ringGeo, discGeo);
  const disc = new THREE.Mesh(discGeo, grill);
  disc.position.set(0, 1.61, 0.1);
  g.add(disc);
  for (const r of [0.3, 0.55, 0.8, 0.98]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 6, 40), rk.m.nickel);
    o.own.push(ring.geometry);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 1.62, 0.1);
    g.add(ring);
  }
  const labTex = chipMarkTexture(['ATX 3.0  750 W', '+12V  +5V  +3.3V'], 1.3, 0.5, '#d9dde3');
  const labMat = std('#ffffff', 0.7, 0, { map: labTex });
  o.own.push(labTex, labMat);
  const label = solid(rk, 1.3, 0.01, 0.5, top6(labMat, rk.m.chip), null);
  label.position.set(0, 1.6, -1.15);
  g.add(label);
  void ringGeo;
  return g;
}

/** The case's power button: a round push button on a strip of the front panel. */
export function powerButton(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const panel = std('#2c3038', 0.5, 0.5);
  const cap = std('#d7dbe2', 0.3, 0.8);
  o.own.push(panel, cap);
  g.add(solid(rk, 2.0, 0.22, 1.0, panel));
  const btn = cyl(rk, 0.3, 0.14, cap, 28);
  btn.position.set(0, 0.22, 0);
  g.add(btn);
  // The power symbol printed on the button.
  const sym = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 24, 1, Math.PI * 0.62, Math.PI * 1.76), new THREE.MeshBasicMaterial({ color: '#334155' }));
  o.own.push(sym.geometry, sym.material as THREE.Material);
  sym.rotation.x = -Math.PI / 2;
  sym.position.set(0, 0.37, 0);
  g.add(sym);
  return g;
}

/** A monitor facing +z with a canvas screen the scene draws into. */
export function monitor(rk: RealKit, o: Owned, w: number, h: number) {
  const g = new THREE.Group();
  const body = std('#1d2026', 0.45, 0.3);
  o.own.push(body);
  const foot = solid(rk, 1.6, 0.1, 1.0, body);
  const neck = solid(rk, 0.3, 1.0, 0.18, body);
  neck.position.set(0, 0.1, -0.2);
  const bezel = solid(rk, w + 0.24, h + 0.24, 0.16, body);
  bezel.position.set(0, 0.9, -0.2);
  g.add(foot, neck, bezel);
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = Math.round((640 * h) / w);
  const tex = canvasTex(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const geo = new THREE.PlaneGeometry(w, h);
  o.own.push(tex, mat, geo);
  const screen = new THREE.Mesh(geo, mat);
  screen.position.set(0, 0.9 + (h + 0.24) / 2, -0.11);
  g.add(screen);
  return { group: g, canvas, tex, screenAt: screen.position.clone() };
}

/** A keyboard lying flat, long side along x. */
export function keyboard(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const caseMat = std('#2a2e35', 0.55, 0.2);
  const keyMat = std('#e3e6ea', 0.5);
  o.own.push(caseMat, keyMat);
  g.add(solid(rk, 4.2, 0.16, 1.4, caseMat));
  const keys: Array<[number, number, number]> = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 15; c++) keys.push([-1.95 + c * 0.278, 0.16, -0.52 + r * 0.26]);
  g.add(many(0.22, 0.08, 0.2, keyMat, keys));
  return g;
}

/** A USB stick, long side along x, connector at x max. */
export function usbStick(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const body = std('#3b4a6b', 0.45, 0.2);
  o.own.push(body);
  g.add(solid(rk, 1.0, 0.18, 0.42, body));
  const plug = solid(rk, 0.4, 0.12, 0.3, rk.m.nickel);
  plug.position.set(0.68, 0.03, 0);
  g.add(plug);
  return g;
}

/** A small tower server for network boot (DHCP, TFTP, NFS). */
export function bootServer(rk: RealKit, o: Owned) {
  const g = new THREE.Group();
  const body = std('#2f343d', 0.45, 0.5);
  const led = std('#22c55e', 0.4, 0, { emissive: '#22c55e', emissiveIntensity: 0.8 });
  o.own.push(body, led);
  g.add(solid(rk, 1.5, 2.6, 2.2, body));
  for (let i = 0; i < 4; i++) {
    const bay = solid(rk, 1.2, 0.26, 0.04, rk.m.plastic, null);
    bay.position.set(0, 0.5 + i * 0.36, 1.11);
    g.add(bay);
  }
  const l = solid(rk, 0.08, 0.08, 0.02, led, null);
  l.position.set(0.5, 2.3, 1.11);
  g.add(l);
  return g;
}

/** A round cable through the given points (a tube). */
export function cableTube(o: Owned, points: THREE.Vector3[], radius: number, color: string) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const geo = new THREE.TubeGeometry(curve, Math.max(24, points.length * 12), radius, 8, false);
  const mat = std(color, 0.6, 0.1);
  o.own.push(geo, mat);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

/** Text drawn on the monitor canvas: a few lines in the boot screen's style. */
export function drawScreen(canvas: HTMLCanvasElement, kind: string, lines: string[], fail: boolean) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width;
  const H = canvas.height;
  const off = kind === '';
  const firmware = kind === 'post' || kind === 'tiano' || kind === 'bootmenu' || kind === 'sbviolation';
  const bg = off ? '#05070a' : kind === 'logo' || kind === 'spinner' || kind === 'signin' || kind === 'login' ? '#101521' : firmware ? '#0b1a3a' : '#000000';
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  if (off) return;
  g.textBaseline = 'top';
  const fs = Math.round(H / 15);
  g.font = `600 ${fs}px ${MONO}`;
  const color = fail ? '#ff6b6b' : kind === 'grub' || kind === 'grubLive' || kind === 'grubDual' || kind === 'sdboot' ? '#e5e7eb' : firmware ? '#dbe6ff' : '#cbd5e1';
  if (kind === 'logo' || kind === 'spinner') {
    g.fillStyle = '#e5e7eb';
    g.fillRect(W / 2 - fs * 1.6, H * 0.3, fs * 3.2, fs * 3.2);
    if (kind === 'spinner') {
      g.strokeStyle = '#e5e7eb';
      g.lineWidth = fs * 0.22;
      g.beginPath();
      g.arc(W / 2, H * 0.78, fs * 0.8, 0, Math.PI * 1.4);
      g.stroke();
    }
  }
  const boxed = kind === 'grub' || kind === 'grubLive' || kind === 'grubDual' || kind === 'sdboot' || kind === 'bootmenu';
  if (boxed) {
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.strokeRect(W * 0.06, H * 0.12, W * 0.88, H * 0.7);
  }
  g.fillStyle = color;
  const x0 = boxed ? W * 0.09 : W * 0.05;
  let y = kind === 'logo' || kind === 'spinner' ? H * 0.06 : boxed ? H * 0.16 : H * 0.07;
  for (const line of lines.slice(0, 11)) {
    g.fillText(line.length > 42 ? `${line.slice(0, 41)}…` : line, x0, y);
    y += fs * 1.25;
  }
}
