import * as THREE from 'three';
import type { Block } from '@/simulations/memory/allocation';
import { box, polyline } from './hardware';
import type { LabStage } from './LabStage';
import { BOARD, RAM_LEN, RAM_X, bytesTexture } from './pcMachine';

/**
 * The whole RAM as one memory map, standing behind the board and turned towards the viewer: address 0
 * on the left, the top address on the right, one block per owner, holes in white. Used by every lab
 * where programs sit in one piece of memory (contiguous allocation, binding and relocation). In the 2D
 * plan it lies flat so it reads upright from above.
 *
 * The lab decides colours and words; the panel draws them, plus an address ruler, a bracket above the
 * panel (base to base + limit), a probe line at one address, a marker under one address, the bytes
 * arriving from the SSD (fill) and a block sliding to a new address (move).
 */
export const PANEL_LEN = 16;
export const PANEL_H = 3.2;
const PT = 0.3;
const TILT = -0.62;
const POOL = 26;
const PANEL = new THREE.Vector3(BOARD.x, 1.7, BOARD.z - BOARD.d / 2 - 1.1);

export interface BlockStyle {
  color: string;
  ink: string;
  top: string;
  sub: string;
  /** Lit outline and glow. */
  lit: boolean;
  glow: string;
  /** Holes are thin, the OS a little thicker. */
  thick: 'hole' | 'os' | 'normal';
  /** Fixed partitions: KB at the end that the owner does not use (hatched). */
  waste?: number;
  used?: number;
}

/** A label drawn to the block's own proportions (w × h), never stretched; narrow blocks get it on its side. */
export function labelTexture(top: string, sub: string, ink: string, w: number, h: number) {
  const side = w < h * 0.75;
  const long = side ? h : w;
  const short = side ? w : h;
  const c = document.createElement('canvas');
  const L = 512;
  const S = Math.max(48, Math.min(512, Math.round((L * short) / long)));
  c.width = side ? S : L;
  c.height = side ? L : S;
  const g = c.getContext('2d')!;
  if (side) {
    g.translate(0, L);
    g.rotate(-Math.PI / 2);
  }
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fit = (text: string, px: number, weight: number) => {
    let size = px;
    g.font = `${weight} ${size}px ui-monospace, Consolas, monospace`;
    while (size > 12 && g.measureText(text).width > L * 0.92) {
      size -= 2;
      g.font = `${weight} ${size}px ui-monospace, Consolas, monospace`;
    }
  };
  const two = sub && S >= 120;
  if (two) {
    fit(top, Math.min(S * 0.34, 92), 800);
    g.fillText(top, L / 2, S * 0.34);
    fit(sub, Math.min(S * 0.24, 64), 700);
    g.fillText(sub, L / 2, S * 0.72);
  } else {
    const text = sub ? `${top} ${sub}` : top;
    fit(text, Math.min(S * 0.62, 84), 800);
    g.fillText(text, L / 2, S / 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function hatchTexture(dark: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = dark ? '#3a2f1c' : '#fff3dc';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = dark ? '#c99a4a' : '#d99a2b';
  g.lineWidth = 7;
  for (let k = -64; k < 128; k += 22) {
    g.beginPath();
    g.moveTo(k, 64);
    g.lineTo(k + 64, 0);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildMemoryPanel(stage: LabStage, dashMat: THREE.LineDashedMaterial | THREE.LineBasicMaterial, litLine: THREE.LineBasicMaterial) {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const owned: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const texs: THREE.Texture[] = [];
  const dataTex = bytesTexture(false);
  const hatch = hatchTexture(stage.dark);
  texs.push(dataTex, hatch);
  let total = 1;
  const xOf = (addr: number) => -PANEL_LEN / 2 + (addr / total) * PANEL_LEN;
  const lenOf = (n: number) => (n / total) * PANEL_LEN;

  const group = new THREE.Group();
  group.userData.part = 'memory';
  group.position.copy(PANEL);
  if (stage.flat) group.position.z -= 0.5;
  group.rotation.x = stage.flat ? -Math.PI / 2 : TILT;
  scene.add(group);
  const world = (x: number, y: number, z = PT) => {
    group.updateMatrixWorld(true);
    return group.localToWorld(new THREE.Vector3(x, y, z));
  };
  const backMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.9 });
  owned.push(backMat);
  {
    const back = box(kit, PANEL_LEN + 0.6, PANEL_H + 1.6, 0.06, { mat: backMat, lineMat: kit.faint });
    back.position.set(0, -0.95, -0.08);
    group.add(back);
  }
  // Dashed lines from the panel down to the RAM sticks it enlarges.
  const dashed: THREE.Object3D[] = [];
  for (const x of [-PANEL_LEN / 2 - 0.3, PANEL_LEN / 2 + 0.3]) {
    const g = polyline([world(x, -0.95 - (PANEL_H + 1.6) / 2, -0.08), new THREE.Vector3(RAM_X[x < 0 ? 0 : 1], 1.6, -0.3 - RAM_LEN * 0.45)], dashMat);
    g.computeLineDistances();
    scene.add(g);
    dashed.push(g);
  }

  const unit = new THREE.BoxGeometry(1, 1, 1);
  unit.translate(0.5, 0.5, 0.5);
  const unitEdges = new THREE.EdgesGeometry(unit);
  const plane = new THREE.PlaneGeometry(1, 1);
  plane.translate(0.5, 0.5, 0);
  geos.push(unit, unitEdges, plane);
  const setTex = (lm: THREE.MeshBasicMaterial, tex: THREE.Texture) => {
    lm.map?.dispose();
    lm.map = tex;
    lm.needsUpdate = true;
  };
  const pool = Array.from({ length: POOL }, () => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(unit, mat);
    const edge = new THREE.LineSegments(unitEdges, kit.line);
    const lm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const label = new THREE.Mesh(plane, lm);
    label.renderOrder = 2;
    const hm = new THREE.MeshBasicMaterial({ map: hatch.clone(), transparent: true, opacity: 0.95, depthWrite: false });
    texs.push(hm.map!);
    const hatchMesh = new THREE.Mesh(plane, hm);
    hatchMesh.renderOrder = 1;
    owned.push(mat, lm, hm);
    const g = new THREE.Group();
    g.add(mesh, edge, hatchMesh, label);
    group.add(g);
    return { g, mesh, mat, edge, label, lm, hatchMesh, hm, key: '', owner: null as string | null, x0: 0 };
  });
  const ticks = Array.from({ length: POOL + 1 }, () => {
    const lm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    owned.push(lm);
    const m = new THREE.Mesh(plane, lm);
    group.add(m);
    return { m, lm, key: '' };
  });
  const bracketMat = new THREE.MeshBasicMaterial({ color: '#0284c7', toneMapped: false });
  const bracket = new THREE.Mesh(plane, bracketMat);
  const probeMat = new THREE.MeshBasicMaterial({ color: '#b45309', toneMapped: false });
  const probe = new THREE.Mesh(plane, probeMat);
  probe.renderOrder = 5;
  const markerMat = new THREE.MeshBasicMaterial({ color: '#7c4dd6', side: THREE.DoubleSide });
  const markerGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.3, -0.5, 0), new THREE.Vector3(0.3, -0.5, 0)]);
  markerGeo.setIndex([0, 1, 2]);
  const marker = new THREE.Mesh(markerGeo, markerMat);
  owned.push(bracketMat, probeMat, markerMat);
  geos.push(markerGeo);
  group.add(bracket, probe, marker);
  bracket.visible = probe.visible = marker.visible = false;
  const fillMat = new THREE.MeshBasicMaterial({ map: dataTex, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false });
  owned.push(fillMat);
  const fill = new THREE.Mesh(plane, fillMat);
  fill.renderOrder = 4;
  fill.visible = false;
  group.add(fill);

  let evt: { kind: 'fill' | 'move'; owner: string; x0: number; x1: number; w: number } | null = null;

  return {
    group,
    dashed,
    /** Where a wire meets the panel: its bottom edge at that address. */
    at: (addr: number) => world(xOf(addr), 0.15, PT + 0.1),
    anchor: () => world(-PANEL_LEN / 2, PANEL_H, PT),
    bounds: () => {
      const pts: THREE.Vector3[] = [];
      for (const x of [-PANEL_LEN / 2 - 0.3, PANEL_LEN / 2 + 0.3]) for (const y of [-0.9, PANEL_H + 0.5]) pts.push(world(x, y, 0));
      return pts;
    },
    setTotal(t: number) {
      total = t;
    },
    setBlocks(blocks: Block[], style: (b: Block) => BlockStyle) {
      blocks.forEach((b, i) => {
        const t = pool[i];
        if (!t) return;
        const st = style(b);
        t.g.visible = true;
        const w = lenOf(b.size);
        const th = st.thick === 'hole' ? 0.06 : st.thick === 'os' ? PT * 1.5 : PT;
        t.mesh.scale.set(Math.max(0.02, w - 0.05), PANEL_H, th);
        t.edge.scale.copy(t.mesh.scale);
        t.g.position.set(xOf(b.start) + 0.025, 0, 0);
        t.x0 = t.g.position.x;
        t.owner = b.owner;
        t.mat.color.set(st.color);
        stage.setGlow(t.mat, st.lit && st.thick !== 'hole', st.glow);
        t.edge.material = st.lit ? litLine : st.thick === 'hole' ? kit.faint : kit.line;
        const waste = st.waste ?? 0;
        t.hatchMesh.visible = waste > 0;
        const usedW = st.used !== undefined ? lenOf(st.used) : w;
        if (waste > 0) {
          const ww = lenOf(waste);
          t.hatchMesh.scale.set(ww - 0.1, PANEL_H - 0.12, 1);
          t.hatchMesh.position.set(usedW, 0.06, th + 0.012);
          t.hm.map!.repeat.set(Math.max(0.3, ww / 0.5), PANEL_H / 0.5);
        }
        const lw = Math.max(0.1, Math.min(usedW, w) - 0.12);
        const lh = PANEL_H - 0.2;
        const key = `${st.top}|${st.sub}|${st.ink}|${lw.toFixed(2)}`;
        if (key !== t.key) {
          t.key = key;
          setTex(t.lm, labelTexture(st.top, st.sub, st.ink, lw, lh));
        }
        t.label.scale.set(lw, lh, 1);
        t.label.position.set(0.06, 0.1, th + 0.02);
      });
      for (let i = blocks.length; i < POOL; i++) pool[i].g.visible = false;
    },
    /** Start addresses under the panel, skipping ones that would touch. */
    setRuler(marks: number[], format: (a: number) => string) {
      const ink = stage.dark ? '#c7d2ea' : '#475569';
      let lastX = -Infinity;
      let n = 0;
      const last = marks[marks.length - 1];
      for (const a of marks) {
        const x = xOf(a);
        if (x - lastX < 1.0 && a !== last) continue;
        if (a === last && x - lastX < 1.0 && n > 0) n--;
        lastX = x;
        const tk = ticks[n++];
        tk.m.visible = true;
        tk.m.scale.set(1.4, 0.56, 1);
        tk.m.position.set(x - 0.7, -0.68, 0.02);
        const text = format(a);
        const key = `${text}|${ink}`;
        if (key !== tk.key) {
          tk.key = key;
          setTex(tk.lm, labelTexture(text, '', ink, 1.4, 0.56));
        }
      }
      for (let i = n; i < ticks.length; i++) ticks[i].m.visible = false;
    },
    /** A bar above the panel from `from` to `from + len` (base to base + limit). */
    setBracket(range: { from: number; len: number } | null, color: string) {
      bracket.visible = !!range;
      if (!range) return;
      bracketMat.color.set(color);
      bracket.scale.set(lenOf(range.len), 0.16, 1);
      bracket.position.set(xOf(range.from), PANEL_H + 0.18, PT);
    },
    /** A line across the panel at one physical address. */
    setProbe(addr: number | null, color: string) {
      probe.visible = addr !== null;
      if (addr === null) return;
      probeMat.color.set(color);
      probe.scale.set(0.07, PANEL_H + 0.55, 1);
      probe.position.set(xOf(addr) - 0.035, -0.05, PT + 0.04);
    },
    /** A small triangle under one address (for example the next-fit rover). */
    setMarker(addr: number | null, color = '#7c4dd6') {
      marker.visible = addr !== null;
      if (addr === null) return;
      markerMat.color.set(color);
      marker.position.set(xOf(addr), -0.05, PT * 0.5);
    },
    /** The bytes arriving from the SSD fill [start, start + size). */
    fill(owner: string, start: number, size: number) {
      evt = { kind: 'fill', owner, x0: xOf(start), x1: 0, w: lenOf(size) };
    },
    /** `owner`'s block slides from one start address to another. */
    move(owner: string, from: number, to: number) {
      evt = { kind: 'move', owner, x0: xOf(from) + 0.025, x1: xOf(to) + 0.025, w: 0 };
    },
    clearEvent() {
      evt = null;
    },
    onFrame({ frozen, prog, ease }: { frozen: boolean; prog: number; ease: number }) {
      fill.visible = false;
      for (const t of pool) if (t.g.visible) t.g.position.x = t.x0;
      if (!evt) return;
      if (evt.kind === 'fill') {
        fill.scale.set(Math.max(0.001, (evt.w - 0.1) * prog), PANEL_H - 0.1, 1);
        fill.position.set(evt.x0 + 0.05, 0.05, PT + 0.03);
        fill.visible = prog < 1 || frozen;
      } else {
        const e = evt;
        const t = pool.find((x) => x.g.visible && x.owner === e.owner);
        if (t) t.g.position.x = e.x0 + (e.x1 - e.x0) * ease;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      for (const d of dashed) (d as THREE.Line).geometry.dispose();
      owned.forEach((m) => {
        const mm = m as THREE.MeshBasicMaterial;
        if (mm.map && !texs.includes(mm.map)) mm.map.dispose();
        m.dispose();
      });
      texs.forEach((t) => t.dispose());
    },
  };
}

export type MemoryPanel = ReturnType<typeof buildMemoryPanel>;
