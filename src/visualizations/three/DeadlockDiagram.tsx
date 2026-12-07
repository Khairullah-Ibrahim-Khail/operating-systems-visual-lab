import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { RagSetup, RagStep } from '@/simulations/deadlock/rag';
import { PALETTES, addLights, chipset, ddr5Module, kernelModule, lgaCpu, makeKit, moduleGlyph, polyline } from './hardware';
import { processHue } from '../processes/processColors';
import { printer, scanner, type DeadlockMachineLabels } from './DeadlockMachine3D';
import { Mover } from './motion';
import { useMotionBudget } from './motionBudget';

/**
 * Isometric 2D diagram of a deadlock in three layers, in the CPU-scheduling diagram style.
 *   Resource-allocation layer (top): processes (left) and device units (right). Allocation edges
 *     point from the resource to the process (solid, holder's colour); request edges point from
 *     the process to the resource (dashed, orange; red on the deadlock cycle).
 *   Kernel layer (middle): scheduler, resource manager with its allocation table, I/O subsystem,
 *     printer driver and scanner driver, joined by software-call links.
 *   Hardware layer (bottom): RAM, CPU with two cores, the chipset's USB controller, and one USB
 *     cable from the controller to every device (physical wiring, grey dashed).
 * A request travels process → resource manager → I/O subsystem → driver → USB controller → device;
 * a refused request goes process → resource manager → scheduler (the process blocks).
 * Every part can be clicked; the lab shows its details in the inspector.
 */
const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const UP = new THREE.Vector3(-1, 0, -1).normalize();
const RED = '#dc2626';
const ORANGE = '#d97706';
const color = (i: number) => new THREE.Color().setHSL(processHue(i) / 360, 0.6, 0.5);

export interface DeadlockDiagramLabels extends DeadlockMachineLabels {
  pcbs: string;
  holdsKey: string;
  waitsKey: string;
  wireKey: string;
  callKey: string;
  sched: string;
  mgr: string;
  io: string;
  drvP: string;
  drvS: string;
  cores: string;
  idle: string;
  kernelLayer: string;
  hwLayer: string;
  ragLayer: string;
}

export function DeadlockDiagram({
  setup,
  step,
  steps,
  idx,
  owners,
  labels,
  picked,
  onPick,
}: {
  setup: RagSetup;
  step: RagStep | null;
  steps: RagStep[];
  idx: number;
  owners: Record<string, Array<string | null>>;
  labels: DeadlockDiagramLabels;
  picked: string | null;
  onPick: (id: string | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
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
    const HOME = new THREE.Vector3(30, 30, 30);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableRotate = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    const grid = new THREE.GridHelper(160, 160, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);
    const wireOff = new THREE.LineDashedMaterial({ color: palette.link, dashSize: 0.22, gapSize: 0.16 });
    const wireOn = new THREE.LineDashedMaterial({ color: palette.accent, dashSize: 0.22, gapSize: 0.16 });
    const callOff = new THREE.LineBasicMaterial({ color: '#94a3b8' });
    const callOn = new THREE.LineBasicMaterial({ color: palette.accent });
    const pickables: Array<{ id: string; obj: THREE.Object3D }> = [];
    const add = (o: THREE.Object3D, at: THREE.Vector3, scale = 1, id?: string) => {
      o.position.copy(at);
      o.scale.setScalar(scale);
      scene.add(o);
      if (id) pickables.push({ id, obj: o });
      return o;
    };
    const label = (at: THREE.Vector3, name: string, sub = '', dy = 2.1) => {
      const d = document.createElement('div');
      d.className = 'text-center leading-tight whitespace-nowrap';
      d.innerHTML = `<div data-name style="font-family:var(--font-tech);font-weight:700;font-size:12.5px;color:var(--ink)">${name}</div><div data-sub style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${sub}</div>`;
      const o = new CSS2DObject(d);
      o.position.copy(at.clone().add(UP.clone().multiplyScalar(-dy))).setY(0);
      scene.add(o);
      return { name: d.querySelector('[data-name]') as HTMLDivElement, sub: d.querySelector('[data-sub]') as HTMLDivElement };
    };
    const line = (pts: THREE.Vector3[], mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial, y = 0.45) => {
      const l = polyline(pts.map((p) => p.clone().setY(y)), mat);
      l.computeLineDistances();
      scene.add(l);
      return l;
    };
    const layerTitle = (at: THREE.Vector3, text: string) => {
      const d = document.createElement('div');
      d.className = 'font-mono text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--ink-soft)] whitespace-nowrap';
      d.textContent = text;
      const o = new CSS2DObject(d);
      o.center.set(0, 0.5);
      o.position.copy(at);
      scene.add(o);
    };

    // ---- Layout (screen units: r = right, u = up) ----
    const units0: Array<{ r: string; k: number; j: number }> = [];
    setup.resources.forEach((r, j) => {
      for (let k = 0; k < r.instances; k++) units0.push({ r: r.id, k, j });
    });
    const nP = setup.processes.length;
    const rows = Math.max(nP, units0.length);
    const gap = Math.min(4.4, 12 / Math.max(1, rows - 1));
    const rowU = (i: number, n: number) => 11 + ((n - 1) / 2 - i) * gap;
    const KU = 1.5; // kernel layer
    const HU = -7; // hardware layer
    layerTitle(iso(-20, rowU(0, rows) + 3), L.ragLayer);
    layerTitle(iso(-20, KU + 2.6), L.kernelLayer);
    layerTitle(iso(-20, HU + 2.6), L.hwLayer);

    // Hardware.
    const N = { ram: iso(-15, HU), cpu: iso(-3, HU), usb: iso(10, HU), sched: iso(-15, KU), mgr: iso(-8, KU), io: iso(-1.5, KU), drvP: iso(4.5, KU + 1.6), drvS: iso(4.5, KU - 1.6) };
    add(ddr5Module(kit, 4.6), N.ram, 0.8, 'ram');
    label(N.ram, L.ram, L.pcbs);
    add(lgaCpu(kit), N.cpu, 0.85, 'cpu');
    const cpuLab = label(N.cpu, `${L.cpu} · ${L.cores}`, '');
    add(chipset(kit), N.usb, 1, 'usb');
    label(N.usb, L.usb);
    line([N.ram, N.cpu], wireOff);
    const dmi = line([N.cpu, N.usb], wireOff);

    // Kernel modules.
    const module = (id: string, at: THREE.Vector3, name: string, glyph?: 'scheduler' | 'dispatcher' | 'handler') => {
      const g = add(kernelModule(kit, 1.9, 1.9), at, 1, id);
      if (glyph) g.add(moduleGlyph(glyph, 1.3, 0.226, kit.line));
      label(at, name, '', 1.9);
      return g;
    };
    module('sched', N.sched, L.sched, 'scheduler');
    module('mgr', N.mgr, L.mgr);
    module('io', N.io, L.io, 'dispatcher');
    module('drvP', N.drvP, L.drvP);
    module('drvS', N.drvS, L.drvS);
    const calls = {
      mgrIo: line([N.mgr, N.io], callOff, 0.3),
      ioP: line([N.io, N.drvP], callOff, 0.3),
      ioS: line([N.io, N.drvS], callOff, 0.3),
      mgrSched: line([N.mgr, N.sched], callOff, 0.3),
      schedCpu: line([N.sched, iso(-15, HU + 3.2), iso(-3, HU + 3.2), N.cpu], callOff, 0.3),
      drvPUsb: line([N.drvP, iso(8, KU + 1.6), iso(8, HU + 1), N.usb], callOff, 0.3),
      drvSUsb: line([N.drvS, iso(7.2, KU - 1.6), iso(7.2, HU + 0.6), N.usb], callOff, 0.3),
    };

    // Devices (top right), each with its own USB cable from the controller.
    type Unit = { r: string; k: number; j: number; at: THREE.Vector3; lab: ReturnType<typeof label>; cable: THREE.Line; port: THREE.Vector3; via: THREE.Vector3[] };
    const units: Unit[] = units0.map(({ r, k, j }, n) => {
      const at = iso(7, rowU(n, units0.length));
      add((j % 2 ? scanner(kit) : printer(kit)).g, at, 0.8, `${r}-${k}`);
      const lab = label(at, `${L.device[r] ?? r} ${k + 1} · ${r}`, L.free);
      const port = N.usb.clone().add(iso(1.6, 0.6 + n * 0.25));
      const via = [iso(13 + n * 0.5, HU + 1.2 + n * 0.25), iso(13 + n * 0.5, rowU(n, units0.length)), at.clone().add(iso(1.4, 0))];
      const cable = line([port, ...via], wireOff);
      return { r, k, j, at, lab, cable, port, via };
    });

    // Processes (top left): their PCBs live in RAM.
    const stations = setup.processes.map((p, i) => {
      const at = iso(-10, rowU(i, nP));
      const g = add(kernelModule(kit, 2.0, 1.4), at, 1, p);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.05, 0.3), new THREE.MeshBasicMaterial({ color: color(i) }));
      strip.position.set(0, 0.25, -0.55);
      g.add(strip);
      const lab = label(at, p, '', 1.8);
      return { p, i, at, g, lab };
    });
    const doneMat = new THREE.MeshLambertMaterial({ color: '#e5e7eb' });

    // Key.
    {
      const d = document.createElement('div');
      d.className = 'font-mono text-[11px] whitespace-nowrap leading-relaxed';
      d.innerHTML = `<span style="color:var(--ink)">━━▶ ${L.holdsKey}</span><br/><span style="color:${ORANGE}">╍╍▶ ${L.waitsKey}</span><br/><span style="color:#64748b">━━ ${L.callKey}</span><br/><span style="color:var(--ink-soft)">┄┄ ${L.wireKey}</span>`;
      const o = new CSS2DObject(d);
      o.center.set(0, 0);
      o.position.copy(iso(-20, HU - 4.5));
      scene.add(o);
    }

    const relations = new THREE.Group();
    scene.add(relations);
    const packet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.4), new THREE.MeshBasicMaterial({ color: palette.accent }));
    packet.visible = false;
    scene.add(packet);
    const mover = new Mover<null>();
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.7, 40), new THREE.MeshBasicMaterial({ color: palette.accent, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    const arrow = (from: THREE.Vector3, to: THREE.Vector3, col: string | THREE.Color, dashed: boolean) => {
      const a = from.clone().setY(0.6);
      const b = to.clone().setY(0.6);
      const dir = b.clone().sub(a).normalize();
      const end = b.clone().sub(dir.clone().multiplyScalar(0.55));
      if (dashed) {
        const l = polyline([a, end], new THREE.LineDashedMaterial({ color: col, dashSize: 0.32, gapSize: 0.2 }));
        l.computeLineDistances();
        relations.add(l);
      } else relations.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, end), 1, 0.07, 6), new THREE.MeshBasicMaterial({ color: col })));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.65, 14), new THREE.MeshBasicMaterial({ color: col }));
      cone.position.copy(end.clone().add(dir.clone().multiplyScalar(0.32)));
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      relations.add(cone);
    };
    let lastStep = '';
    let lastKey = '';

    const update = () => {
      const { step: s, steps: all, idx: i0, owners: own, labels: Lb, picked: pk } = latest.current;
      const key = JSON.stringify([i0, own, pk, all.length]);
      if (key === lastKey) return;
      lastKey = key;
      const stepKey = `${i0}|${all.length}`;
      const stepChanged = stepKey !== lastStep;
      lastStep = stepKey;
      const st = s?.state;
      const waiting = st?.waiting ?? [];
      const cycle = new Set(s?.cycle ?? []);
      const dead = new Set(s?.deadlocked ?? []);
      const finished = new Set(st?.finished ?? []);
      const aborted = new Set(all.slice(0, i0 + 1).filter((x) => x.kind === 'abort').map((x) => x.p));

      // Selection ring.
      const sel = pickables.find((x) => x.id === pk);
      ring.visible = !!sel;
      if (sel) ring.position.copy(sel.obj.position).setY(0.05);

      // Process stations.
      let runningOne: string | null = null;
      stations.forEach((sn) => {
        const blocked = waiting.some((w) => w.p === sn.p);
        const state = !s ? 'new' : finished.has(sn.p) ? (aborted.has(sn.p) ? 'aborted' : 'finished') : blocked ? 'waiting' : s.p === sn.p && (s.kind === 'grant' || s.kind === 'release') ? 'running' : 'ready';
        if (state === 'running') runningOne = sn.p;
        const col = dead.has(sn.p) || state === 'aborted' ? RED : state === 'waiting' ? ORANGE : state === 'finished' ? '#6b7280' : '#' + color(sn.i).getHexString();
        const txt = state === 'new' || state === 'ready' ? state : Lb.state[state as keyof typeof Lb.state];
        sn.lab.sub.innerHTML = `<span style="font-weight:700;color:${col}">${txt}</span>`;
        (sn.g.children[0] as THREE.Mesh).material = finished.has(sn.p) ? doneMat : kit.fill;
      });
      cpuLab.sub.innerHTML = runningOne ? `<span style="font-weight:700;color:${palette.accent}">core 0: ${runningOne}</span> · core 1: ${Lb.idle}` : `<span style="color:var(--ink-soft)">${Lb.idle}</span>`;

      // Devices and resource-allocation edges.
      relations.clear();
      units.forEach((u) => {
        const o = own[u.r]?.[u.k] ?? null;
        const i = o ? setup.processes.indexOf(o) : -1;
        u.lab.sub.innerHTML = o ? `<span style="font-weight:700;color:${dead.has(o) ? RED : '#' + color(i).getHexString()}">${Lb.uses} ${o}</span>` : Lb.free;
        if (!o) return;
        // Allocation edge: resource → process.
        const hot = dead.has(o) || (cycle.has(o) && waiting.some((w) => w.r === u.r && cycle.has(w.p)));
        arrow(u.at.clone().add(iso(-1.7, 0.3)), stations[i].at.clone().add(iso(1.6, 0.3)), hot ? RED : color(i), false);
      });
      // Request edges: process → resource (to the first unit of that resource).
      waiting.forEach((w) => {
        const i = setup.processes.indexOf(w.p);
        const tgt = units.find((u) => u.r === w.r)!;
        arrow(stations[i].at.clone().add(iso(1.6, -0.35)), tgt.at.clone().add(iso(-1.7, -0.35)), cycle.has(w.p) ? RED : ORANGE, true);
      });

      if (!stepChanged) return;
      // Links and the request path for this step.
      Object.values(calls).forEach((l) => (l.material = callOff));
      units.forEach((u) => (u.cable.material = wireOff));
      dmi.material = wireOff;
      if (s && (s.kind === 'grant' || s.kind === 'wait') && s.r) {
        const sn = stations.find((x) => x.p === s.p)!;
        const unit = units.find((u) => u.r === s.r && (own[u.r]?.[u.k] === s.p || s.kind === 'wait'))!;
        const scannerSide = unit.j % 2 === 1;
        const drv = scannerSide ? N.drvS : N.drvP;
        const toUsb = scannerSide ? [iso(7.2, KU - 1.6), iso(7.2, HU + 0.6)] : [iso(8, KU + 1.6), iso(8, HU + 1)];
        const path = s.kind === 'grant' ? [sn.at, N.mgr, N.io, drv, ...toUsb, N.usb, unit.port, ...unit.via] : [sn.at, N.mgr, N.sched];
        mover.go([{ path: path.map((p) => p.clone().setY(0.7)), data: null }], budget.current * (s.kind === 'grant' ? 1.4 : 1));
        (packet.material as THREE.MeshBasicMaterial).color.set(s.kind === 'grant' ? palette.accent : ORANGE);
        packet.visible = true;
        if (s.kind === 'grant') {
          calls.mgrIo.material = callOn;
          (scannerSide ? calls.ioS : calls.ioP).material = callOn;
          (scannerSide ? calls.drvSUsb : calls.drvPUsb).material = callOn;
          unit.cable.material = wireOn;
          dmi.material = wireOn;
        } else calls.mgrSched.material = callOn;
      } else {
        mover.go([], 0);
        packet.visible = false;
        if (s && ['abort', 'finish', 'preempt', 'release'].includes(s.kind)) calls.mgrSched.material = callOn;
        if (s && s.kind === 'create') calls.schedCpu.material = callOn;
      }
    };

    // ---- Camera ----
    const FIT = [iso(-21, rowU(0, rows) + 3.5), iso(15, rowU(0, rows) + 3), iso(15, HU - 3), iso(-21, HU - 8.5)];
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
      camera.lookAt(0, 0, 0);
      controls.target.set(0, 0, 0);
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

    // ---- Picking: a click (not a drag) selects the part under the pointer ----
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
      latest.current.onPick(owner ? owner.id : null);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      if (mover.active) {
        const leg = mover.tick(performance.now());
        packet.position.copy(mover.pos);
        if (!leg) packet.visible = false;
      }
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    api.current = {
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
