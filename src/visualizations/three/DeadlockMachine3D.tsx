import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { RagSetup, RagStep } from '@/simulations/deadlock/rag';
import { PALETTES, addLights, box, cable, chipset, ddr5Module, ioPanel, lgaCpu, makeKit, motherboard, type Kit } from './hardware';
import { processHue } from '../processes/processColors';
import { Mover, smoothK } from './motion';
import { useMotionBudget } from './motionBudget';

/**
 * A real machine in a deadlock: the motherboard with CPU, RAM and the chipset's USB controller,
 * printers and scanners cabled to the USB ports (one physical unit per resource instance), and
 * kernel memory enlarged above the RAM with one PCB per process and one wait queue per device
 * type. A unit in use shows its owner's colour and works (paper feeds, the scan bar sweeps);
 * solid lines join each PCB to the units it holds, dashed lines to the device it waits for, and
 * everything on a deadlock cycle turns red.
 */
export interface DeadlockMachineLabels {
  device: Record<string, string>;
  kernel: string;
  usb: string;
  cpu: string;
  ram: string;
  uses: string;
  free: string;
  queue: string;
  state: { running: string; waiting: string; finished: string; aborted: string };
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

type Owners = Record<string, Array<string | null>>;
const RED = '#dc2626';
const ORANGE = '#d97706';
const procColor = (i: number) => new THREE.Color().setHSL(processHue(i) / 360, 0.62, 0.5);

/** Desktop laser printer: body, paper cassette, output tray, a sheet that feeds out while printing. */
export function printer(kit: Kit) {
  const g = new THREE.Group();
  const shell = new THREE.MeshLambertMaterial({ color: '#e5e7eb' });
  const dark = new THREE.MeshLambertMaterial({ color: '#4b5563' });
  g.add(box(kit, 2.2, 1.05, 1.7, { mat: shell }));
  const cassette = box(kit, 1.9, 0.22, 0.2, { mat: dark });
  cassette.position.set(0, 0.12, 0.86);
  g.add(cassette);
  const top = box(kit, 1.6, 0.06, 1.0, { mat: dark });
  top.position.set(0, 1.05, -0.1);
  g.add(top);
  const panel = box(kit, 0.5, 0.05, 0.3, { mat: new THREE.MeshLambertMaterial({ color: '#111827' }) });
  panel.position.set(0.72, 1.05, 0.6);
  g.add(panel);
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.015, 1.1), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  sheet.position.set(0, 1.12, -0.1);
  g.add(sheet);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.1), new THREE.MeshBasicMaterial({ color: '#9ca3af' }));
  led.position.set(0.55, 1.09, 0.6);
  g.add(led);
  return { g, led, work: sheet, kind: 'printer' as const };
}

/** Flatbed scanner: base, glass, lid, and the light bar that sweeps under the glass while scanning. */
export function scanner(kit: Kit) {
  const g = new THREE.Group();
  const shell = new THREE.MeshLambertMaterial({ color: '#d1d5db' });
  g.add(box(kit, 2.4, 0.34, 1.8, { mat: shell }));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.01, 1.4), new THREE.MeshLambertMaterial({ color: '#1f2937', transparent: true, opacity: 0.85 }));
  glass.position.set(0, 0.345, 0);
  g.add(glass);
  const lid = box(kit, 2.4, 0.08, 1.8, { mat: new THREE.MeshLambertMaterial({ color: '#9ca3af' }) });
  lid.position.set(0, 0.36, 0.9);
  const hinge = new THREE.Group();
  hinge.position.set(0, 0, -0.9);
  lid.position.set(0, 0.36, 0.9);
  hinge.add(lid);
  hinge.rotation.x = -0.32;
  g.add(hinge);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 1.4), new THREE.MeshBasicMaterial({ color: '#a5f3fc' }));
  bar.position.set(-0.95, 0.355, 0);
  bar.visible = false;
  g.add(bar);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.08), new THREE.MeshBasicMaterial({ color: '#9ca3af' }));
  led.position.set(1.0, 0.36, 0.86);
  g.add(led);
  return { g, led, work: bar, kind: 'scanner' as const };
}

export function DeadlockMachine3D({ setup, step, steps, idx, owners, labels, picked = null, onPick }: { setup: RagSetup; step: RagStep | null; steps: RagStep[]; idx: number; owners: Owners; labels: DeadlockMachineLabels; picked?: string | null; onPick?: (id: string | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ update: () => void; zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ step, steps, idx, owners, labels, picked, onPick });
  latest.current = { step, steps, idx, owners, labels, picked, onPick };
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  const setupKey = JSON.stringify(setup);

  useEffect(() => {
    const el = host.current!;
    const palette = PALETTES[dark ? 'dark' : 'light'];
    const kit = makeKit(palette);
    const L = latest.current.labels;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(palette.bg);
    el.appendChild(renderer.domElement);
    const labelRenderer = new CSS2DRenderer();
    Object.assign(labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    el.appendChild(labelRenderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 400);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.maxPolarAngle = 1.4;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    const grid = new THREE.GridHelper(90, 90, palette.grid, palette.grid);
    grid.position.y = -0.01;
    scene.add(grid);
    addLights(scene);
    const tag = (html: string, at: THREE.Vector3, cls = 'font-mono text-[10px] whitespace-nowrap text-center leading-tight', left = false) => {
      const d = document.createElement('div');
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      if (left) o.center.set(0, 0.5);
      o.position.copy(at);
      scene.add(o);
      return d;
    };
    const DEV = 'font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)] whitespace-nowrap';

    // ---- The computer ----
    const board = motherboard(kit, 16, 10);
    scene.add(board);
    const CPU_P = new THREE.Vector3(4.2, 0.18, -1.6);
    // Parts that can be clicked for the inspector.
    const pickables: Array<{ id: string; obj: THREE.Object3D }> = [];
    const cpu = lgaCpu(kit);
    pickables.push({ id: 'cpu', obj: cpu });
    cpu.position.copy(CPU_P);
    scene.add(cpu);
    tag(L.cpu, CPU_P.clone().add(new THREE.Vector3(0, 0.3, 2.3)), DEV);
    for (const x of [-2.4, -1.7]) {
      const m = ddr5Module(kit, 4.6);
      pickables.push({ id: 'ram', obj: m });
      m.position.set(x, 0.18, -1.6);
      scene.add(m);
    }
    tag(L.ram, new THREE.Vector3(-3.9, 0.4, 1.2), DEV);
    const CHIP_P = new THREE.Vector3(3.6, 0.18, 2.8);
    const chip = chipset(kit);
    pickables.push({ id: 'usb', obj: chip });
    chip.position.copy(CHIP_P);
    scene.add(chip);
    tag(L.usb, CHIP_P.clone().add(new THREE.Vector3(0, 0.6, 1.3)), DEV);
    // Rear I/O panel turned to face the devices in front of the computer.
    const IO_P = new THREE.Vector3(-4.2, 0.18, 4.4);
    const io = ioPanel(kit);
    io.position.copy(IO_P);
    io.rotation.y = Math.PI / 2;
    scene.add(io);

    // ---- Devices: one physical unit per resource instance, cabled to a USB port ----
    type Unit = { r: string; k: number; dev: ReturnType<typeof printer> | ReturnType<typeof scanner>; at: THREE.Vector3; label: HTMLDivElement; path: THREE.Vector3[]; ledColor: THREE.Color };
    const units: Unit[] = [];
    let row = 0;
    setup.resources.forEach((r, j) => {
      for (let k = 0; k < r.instances; k++) {
        const isScanner = j % 2 === 1;
        const dev = isScanner ? scanner(kit) : printer(kit);
        const at = new THREE.Vector3(-9 + row * 4.4, 0, 11);
        dev.g.position.copy(at);
        scene.add(dev.g);
        pickables.push({ id: `${r.id}-${k}`, obj: dev.g });
        const port = IO_P.clone().add(new THREE.Vector3(1.9 - (row % 5) * 0.9, 0.35, 0.5));
        const path = [at.clone().add(new THREE.Vector3(0, 0.2, -1.0)), new THREE.Vector3(at.x, 0.2, 8), new THREE.Vector3(port.x, 0.2, 6.4), port];
        scene.add(cable(kit, path, 0.06));
        const label = tag('', at.clone().add(new THREE.Vector3(0, isScanner ? 1.6 : 2.5, -0.4)));
        units.push({ r: r.id, k, dev, at, label, path: [CPU_P.clone().setY(0.9), CHIP_P.clone().setY(0.9), port, ...[...path].reverse().slice(1)], ledColor: new THREE.Color('#9ca3af') });
        row++;
      }
    });

    // ---- Kernel memory, enlarged above the RAM: PCBs and device wait queues ----
    const KY = 6.2;
    const K = { x: -0.5, z: -2.4, w: 12, d: 5.6 };
    const kplate = box(kit, K.w, 0.12, K.d, { mat: new THREE.MeshLambertMaterial({ color: '#166534' }) });
    kplate.position.set(K.x, KY, K.z);
    scene.add(kplate);
    pickables.push({ id: 'mgr', obj: kplate });
    tag(L.kernel, new THREE.Vector3(K.x - K.w / 2 + 0.3, KY + 0.15, K.z - K.d / 2 + 0.4), 'font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white whitespace-nowrap', true);
    const beamMat = new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.18, gapSize: 0.12 });
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2.05 + dx * 0.5, 1.4, -1.6 + dz * 2.3), new THREE.Vector3(K.x + (dx * K.w) / 2, KY, K.z + (dz * K.d) / 2)]), beamMat);
      l.computeLineDistances();
      scene.add(l);
    }
    const nP = setup.processes.length;
    const pcbAt = (i: number) => new THREE.Vector3(K.x - K.w / 2 + 2 + i * ((K.w - 4) / Math.max(1, nP - 1)), KY + 0.12, K.z - 1.1);
    const pcbs = setup.processes.map((p, i) => {
      const mat = new THREE.MeshLambertMaterial({ color: procColor(i).clone().lerp(new THREE.Color('#ffffff'), 0.45) });
      const g = box(kit, 1.6, 0.16, 1.3, { mat });
      g.position.copy(pcbAt(i));
      scene.add(g);
      pickables.push({ id: p, obj: g });
      const label = tag('', pcbAt(i).clone().setY(KY + 0.35));
      return { p, g, mat, label, edges: g.userData.edges as THREE.LineSegments };
    });
    const qRowZ = (j: number) => K.z + 0.9 + j * 1.1;
    const qLabels = setup.resources.map((_r, j) => tag('', new THREE.Vector3(K.x - K.w / 2 + 0.4, KY + 0.15, qRowZ(j)), 'font-mono text-[10px] font-bold text-white whitespace-nowrap', true));
    const qTokens = new THREE.Group();
    scene.add(qTokens);

    // ---- Relation lines (PCB ↔ device) and the request packet ----
    const lines = new THREE.Group();
    scene.add(lines);
    const packet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: palette.accent }));
    packet.visible = false;
    scene.add(packet);
    const mover = new Mover<null>();
    let lastKey = '';

    const red = new THREE.LineBasicMaterial({ color: RED });
    const head = (a: THREE.Vector3, b: THREE.Vector3, col: string | THREE.Color) => {
      const dir = b.clone().sub(a).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 12), new THREE.MeshBasicMaterial({ color: col }));
      cone.position.copy(b.clone().sub(dir.clone().multiplyScalar(0.3)));
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      return cone;
    };
    const update = () => {
      const { step: s, steps: all, idx: i0, owners: own, labels: Lb } = latest.current;
      // Selection ring around the inspected part.
      const sel = pickables.find((x) => x.id === latest.current.picked);
      selRing.visible = !!sel;
      if (sel) new THREE.Box3().setFromObject(sel.obj).getCenter(selRing.position);
      const key = JSON.stringify([i0, own]);
      if (key === lastKey) return;
      lastKey = key;
      const st = s?.state;
      const waiting = st?.waiting ?? [];
      const cycle = new Set(s?.cycle ?? []);
      const dead = new Set(s?.deadlocked ?? []);
      const aborted = new Set(all.slice(0, i0 + 1).filter((x) => x.kind === 'abort').map((x) => x.p));
      const finished = new Set(st?.finished ?? []);

      // Devices: owner colour, label, working animation.
      units.forEach((u) => {
        const o = own[u.r]?.[u.k] ?? null;
        const i = o ? setup.processes.indexOf(o) : -1;
        u.ledColor.copy(o ? (dead.has(o) ? new THREE.Color(RED) : procColor(i)) : new THREE.Color('#9ca3af'));
        const name = `${Lb.device[u.r] ?? u.r} ${u.k + 1}`;
        u.label.innerHTML = `<div style="font-weight:700;color:var(--ink)">${name} <span style="color:var(--ink-soft)">· ${u.r}</span></div><div style="font-weight:700;color:${o ? (dead.has(o) ? RED : '#' + procColor(i).getHexString()) : 'var(--ink-soft)'}">${o ? `${Lb.uses}: ${o}` : Lb.free}</div>`;
      });

      // PCBs.
      pcbs.forEach((c) => {
        const wants = waiting.filter((w) => w.p === c.p).map((w) => Lb.device[w.r] ?? w.r);
        const stName = aborted.has(c.p) ? 'aborted' : finished.has(c.p) ? 'finished' : wants.length ? 'waiting' : 'running';
        const col = stName === 'waiting' ? ORANGE : stName === 'aborted' ? RED : stName === 'finished' ? '#6b7280' : '#2563eb';
        c.edges.material = dead.has(c.p) ? red : kit.line;
        c.g.visible = !finished.has(c.p) || aborted.has(c.p);
        c.label.innerHTML = `<div style="font-weight:700;font-size:11px;color:#111827">${c.p}</div><div style="font-weight:700;color:${col}">${Lb.state[stName as keyof typeof Lb.state]}</div>`;
      });

      // Wait queues.
      qTokens.clear();
      setup.resources.forEach((r, j) => {
        const q = waiting.filter((w) => w.r === r.id).map((w) => w.p);
        qLabels[j].innerHTML = `${Lb.device[r.id] ?? r.id} ${Lb.queue}:`;
        q.forEach((p, n) => {
          const i = setup.processes.indexOf(p);
          const t = box(kit, 0.8, 0.14, 0.7, { mat: new THREE.MeshLambertMaterial({ color: procColor(i) }), lineMat: dead.has(p) ? red : kit.line });
          t.position.set(K.x - K.w / 2 + 6.2 + n * 1.0, KY + 0.12, qRowZ(j));
          qTokens.add(t);
        });
      });

      // Who holds what (solid) and who waits for what (dashed); red on the cycle.
      lines.clear();
      setup.processes.forEach((p, i) => {
        const from = pcbAt(i).clone().setY(KY);
        units.forEach((u) => {
          if (own[u.r]?.[u.k] !== p) return;
          const hot = dead.has(p) || (cycle.has(p) && waiting.some((w) => w.r === u.r && cycle.has(w.p)));
          // Allocation edge: from the device to the process that holds it (arrowhead at the PCB).
          const devTop = u.at.clone().setY(u.dev.kind === 'printer' ? 1.15 : 0.45);
          const col = hot ? RED : procColor(i);
          lines.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([devTop, from]), new THREE.LineBasicMaterial({ color: col })));
          lines.add(head(devTop, from, col));
        });
        waiting
          .filter((w) => w.p === p)
          .forEach((w) => {
            const tgt = units.filter((u) => u.r === w.r);
            const mid = tgt.reduce((a, u) => a.add(u.at), new THREE.Vector3()).divideScalar(Math.max(1, tgt.length));
            // Request edge: from the process to the device it waits for (arrowhead at the device).
            const to = mid.setY(1.6);
            const col = cycle.has(p) ? RED : ORANGE;
            const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), new THREE.LineDashedMaterial({ color: col, dashSize: 0.3, gapSize: 0.2 }));
            l.computeLineDistances();
            lines.add(l, head(from, to, col));
          });
      });

      // The request or release travels between the CPU and the device over the USB link.
      if (s && s.r && (s.kind === 'grant' || s.kind === 'release' || s.kind === 'preempt')) {
        const u = units.find((x) => x.r === s.r && (own[x.r]?.[x.k] === s.p || s.kind !== 'grant')) ?? units.find((x) => x.r === s.r)!;
        const path = s.kind === 'grant' ? u.path : [...u.path].reverse();
        (packet.material as THREE.MeshBasicMaterial).color.set(s.kind === 'preempt' ? RED : palette.accent);
        mover.go([{ path, data: null }], budget.current);
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
      }
    };

    // ---- Camera ----
    const HOME = new THREE.Vector3(10, 24, 32);
    const TARGET = new THREE.Vector3(-1, 2, 3);
    const lastX = -9 + (row - 1) * 4.4;
    const FIT = [new THREE.Vector3(-10.5, 0, 12.5), new THREE.Vector3(Math.max(8, lastX + 1.5), 0, 12.5), new THREE.Vector3(8, 0, -5), new THREE.Vector3(-8, 0, -5), new THREE.Vector3(K.x - K.w / 2, KY, K.z - K.d / 2), new THREE.Vector3(K.x + K.w / 2, KY, K.z - K.d / 2), new THREE.Vector3(-9, 2.2, 11)];
    const fit = () => {
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      let [a, b, c, d] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of FIT) {
        const v = p.clone().sub(camera.position);
        a = Math.min(a, v.dot(right));
        b = Math.max(b, v.dot(right));
        c = Math.min(c, v.dot(upv));
        d = Math.max(d, v.dot(upv));
      }
      let w = b - a + 1;
      let h = d - c + 1;
      const aspect = el.clientWidth / Math.max(1, el.clientHeight);
      if (w / h < aspect) w = h * aspect;
      else h = w / aspect;
      Object.assign(camera, { left: (a + b) / 2 - w / 2, right: (a + b) / 2 + w / 2, top: (c + d) / 2 + h / 2, bottom: (c + d) / 2 - h / 2 });
      camera.updateProjectionMatrix();
    };
    const home = () => {
      camera.position.copy(HOME);
      camera.zoom = 1;
      camera.lookAt(TARGET);
      controls.target.copy(TARGET);
      controls.update();
      fit();
    };
    let size = '';
    const resize = () => {
      size = `${el.clientWidth}x${el.clientHeight}`;
      renderer.setSize(el.clientWidth, el.clientHeight);
      labelRenderer.setSize(el.clientWidth, el.clientHeight);
      fit();
    };

    const selRing = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: '#f59e0b' }));
    selRing.rotation.x = Math.PI / 2;
    selRing.visible = false;
    scene.add(selRing);
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(pickables.map((x) => x.obj), true)[0];
      const inside = (o: THREE.Object3D | null, root: THREE.Object3D): boolean => (o ? o === root || inside(o.parent, root) : false);
      const owner = hit ? pickables.find((x) => inside(hit.object, x.obj)) : undefined;
      latest.current.onPick?.(owner ? owner.id : null);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      const now = performance.now();
      const dt = Math.min(100, now - last);
      last = now;
      const k = smoothK(dt, 120);
      // Units in use work: the sheet feeds out of the printer, the light bar sweeps the glass.
      units.forEach((u) => {
        const led = u.dev.led.material as THREE.MeshBasicMaterial;
        led.color.lerp(u.ledColor, k);
        const busy = u.ledColor.getHex() !== new THREE.Color('#9ca3af').getHex();
        const t = (now / 1600 + u.k * 0.37) % 1;
        if (u.dev.kind === 'printer') u.dev.work.position.z = busy ? -0.1 + Math.sin(t * Math.PI) * 0.75 : -0.1;
        else {
          u.dev.work.visible = busy;
          u.dev.work.position.x = -0.95 + t * 1.9;
        }
      });
      if (mover.active) {
        const leg = mover.tick(now);
        packet.position.copy(mover.pos);
        if (!leg) packet.visible = false;
      }
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    api.current = {
      update,
      zoom: (f) => {
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom);
        camera.updateProjectionMatrix();
      },
      reset: home,
    };
    resize();
    home();
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labelRenderer.domElement);
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, setupKey]);

  const btn = 'grid h-8 w-8 place-items-center border border-border bg-surface text-muted hover:text-text';
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden" role="img" aria-label={labels.hint}>
      <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      <div className="absolute bottom-3 end-3 flex flex-col">
        <button className={btn} onClick={() => api.current?.zoom(1.25)} aria-label={labels.zoomIn} title={labels.zoomIn}>
          <Plus size={15} />
        </button>
        <button className={`${btn} border-t-0`} onClick={() => api.current?.zoom(0.8)} aria-label={labels.zoomOut} title={labels.zoomOut}>
          <Minus size={15} />
        </button>
        <button className={`${btn} border-t-0`} onClick={() => api.current?.reset()} aria-label={labels.resetView} title={labels.resetView}>
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
}
