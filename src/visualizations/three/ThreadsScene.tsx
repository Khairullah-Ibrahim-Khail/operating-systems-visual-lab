import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { ThreadsSetup, ThreadsStep } from '@/simulations/threads/engine';
import { PALETTES, addLights, box, ddr5Module, kernelModule, lgaCpu, m2Ssd, makeKit, pcbCard, polyline } from './hardware';
import { processHue } from '../processes/processColors';
import { smoothK } from './motion';
import { useMotionBudget } from './motionBudget';

/**
 * Isometric diagram of one multithreaded process (CPU-scheduling style).
 *   User space: the process box with what all threads share (code, data, heap, open files) and,
 *     for every thread, its own stack. Each thread is a card; a ready thread waits in its slot.
 *   Kernel: the kernel threads. Lines join each user thread to the kernel thread it is mapped
 *     onto, so one-to-one, many-to-one and many-to-many look different.
 *   Hardware: the CPU cores and the SSD. A running thread's card sits on its core; a thread
 *     blocked on I/O sits at the SSD; a finished thread leaves.
 * A thread pool's task queue is drawn next to the process.
 */
export interface ThreadsLabels {
  process: string;
  shared: string;
  code: string;
  data: string;
  heap: string;
  files: string;
  stack: string;
  kernel: string;
  kthread: string;
  core: string;
  ssd: string;
  idle: string;
  tasks: string;
  done: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const UP = new THREE.Vector3(-1, 0, -1).normalize();
const color = (i: number) => new THREE.Color().setHSL(processHue(i) / 360, 0.6, 0.6);

export function ThreadsScene({ setup, step, labels }: { setup: ThreadsSetup; step: ThreadsStep | null; labels: ThreadsLabels }) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ step, labels });
  latest.current = { step, labels };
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
    controls.enableRotate = false;
    controls.enableDamping = true;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    const grid = new THREE.GridHelper(160, 160, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);
    const tag = (html: string, at: THREE.Vector3, cls = 'text-center leading-tight whitespace-nowrap', left = false) => {
      const d = document.createElement('div');
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      if (left) o.center.set(0, 0.5);
      o.position.copy(at);
      scene.add(o);
      return { d, o };
    };
    const name = (t: string, sub = '') => `<div style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:var(--ink)">${t}</div>${sub ? `<div style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${sub}</div>` : ''}`;
    const frame = (r0: number, u0: number, r1: number, u1: number, title: string, col: string) => {
      const pts = [iso(r0, u0, 0.05), iso(r1, u0, 0.05), iso(r1, u1, 0.05), iso(r0, u1, 0.05)];
      const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col }));
      scene.add(l);
      tag(`<span style="font-family:var(--font-tech);font-size:10.5px;font-weight:700;letter-spacing:.12em;color:${col}">${title.toUpperCase()}</span>`, iso(r0 + 0.4, u1 - 0.7), undefined, true);
    };

    const n = setup.threads.length;
    const nK = setup.model === 'one-to-one' ? n : setup.model === 'many-to-one' ? 1 : setup.kernelThreads ?? 2;
    const span = Math.max(n, 3);
    const slotR = (i: number) => -19 + (i * 15) / Math.max(1, span - 1);

    // ---- User space: the process ----
    frame(-22, -1.5, -2, 12, L.process, '#2563eb');
    const sharedParts = [L.code, L.data, L.heap, L.files];
    sharedParts.forEach((p, i) => {
      const b = box(kit, 2.4, 0.3, 1.6, { mat: new THREE.MeshLambertMaterial({ color: '#dbeafe' }) });
      b.position.copy(iso(-18 + i * 4.2, 9));
      scene.add(b);
      tag(name(p), iso(-18 + i * 4.2, 7.3));
    });
    tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${L.shared}</span>`, iso(-11.7, 6.2));
    const slots = setup.threads.map((th, i) => {
      const stack = box(kit, 1.8, 0.25, 1.1, { mat: new THREE.MeshLambertMaterial({ color: color(i).clone().lerp(new THREE.Color('#ffffff'), 0.6) }) });
      stack.position.copy(iso(slotR(i), 0.6));
      scene.add(stack);
      tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${L.stack} ${th.id}</span>`, iso(slotR(i), -0.6));
      return iso(slotR(i), 3.6, 0.6);
    });

    // ---- Kernel threads ----
    frame(-0.5, -1.5, 9, 12, L.kernel, '#7c3aed');
    const kAt = (k: number) => iso(4.5, 9 - (k * 9.5) / Math.max(1, Math.max(nK, 3) - 1));
    const kLabs = Array.from({ length: nK }, (_, k) => {
      const g = kernelModule(kit, 2.2, 1.6);
      g.position.copy(kAt(k));
      scene.add(g);
      return tag('', kAt(k).clone().add(UP.clone().multiplyScalar(-1.7)));
    });

    // ---- Hardware: cores and the SSD ----
    const coreAt = (c: number) => iso(16, 8 - (c * 8) / Math.max(1, Math.max(setup.cores, 2) - 1));
    const coreLabs = Array.from({ length: setup.cores }, (_, c) => {
      const cpu = lgaCpu(kit);
      cpu.scale.setScalar(0.6);
      cpu.position.copy(coreAt(c));
      scene.add(cpu);
      return tag('', coreAt(c).clone().add(UP.clone().multiplyScalar(-2.2)));
    });
    const ssdAt = iso(4.5, -6);
    const ssd = m2Ssd(kit, 4.6);
    ssd.position.copy(ssdAt);
    ssd.scale.setScalar(0.8);
    scene.add(ssd);
    tag(name(L.ssd), ssdAt.clone().add(UP.clone().multiplyScalar(-1.6)));
    const ram = ddr5Module(kit, 4.6);
    ram.position.copy(iso(-12, -6));
    ram.scale.setScalar(0.75);
    scene.add(ram);
    tag(name('RAM'), iso(-12, -7.8));

    // Thread pool queue.
    const taskBoxes: THREE.Object3D[] = [];
    if (setup.tasks) {
      for (let i = 0; i < setup.tasks; i++) {
        const b = box(kit, 0.9, 0.3, 0.9, { mat: new THREE.MeshLambertMaterial({ color: '#fde68a' }) });
        b.position.copy(iso(-19 + i * 1.3, -3.6));
        scene.add(b);
        taskBoxes.push(b);
      }
    }
    const taskTag = setup.tasks ? tag('', iso(-19 + setup.tasks * 1.3 + 0.8, -3.6), undefined, true) : null;

    // ---- Thread cards and mapping lines ----
    const cards = setup.threads.map((th, i) => {
      const g = pcbCard(kit, color(i));
      g.scale.setScalar(1.3);
      g.position.copy(slots[i]);
      scene.add(g);
      const lab = tag(`<b style="font-family:var(--font-tech);font-size:12px;color:var(--ink);background:var(--panel);padding:0 3px">${th.id}</b>`, slots[i]);
      return { g, lab, target: slots[i].clone(), gone: false };
    });
    const mapMat = new THREE.LineBasicMaterial({ color: '#a78bfa' });
    const maps = new THREE.Group();
    scene.add(maps);
    let lastT = -1;
    const update = () => {
      const { step: s, labels: Lb } = latest.current;
      const t = s?.t ?? -1;
      if (t === lastT) return;
      lastT = t;
      const st = s?.state;
      setup.threads.forEach((_, i) => {
        const u = st?.users[i];
        const c = cards[i];
        c.g.visible = !!u && u.state !== 'new';
        c.lab.o.visible = c.g.visible;
        if (!u) return;
        const core = st!.cores.findIndex((x) => x.ut === u.id);
        if (u.state === 'done') c.target.copy(slots[i]).setY(-3);
        else if (core >= 0) c.target.copy(coreAt(core)).setY(1.4);
        else if (u.state === 'blocked' && setup.threads[i].code[u.pc]?.k === 'io') c.target.copy(ssdAt).add(iso((i % 3) - 1, 1.4)).setY(0.9);
        else c.target.copy(slots[i]);
        c.lab.d.innerHTML = `<b style="font-family:var(--font-tech);font-size:12px;color:${u.state === 'blocked' ? '#d97706' : u.state === 'done' ? 'var(--ink-soft)' : 'var(--ink)'};background:var(--panel);padding:0 3px">${setup.threads[i].id}${u.task ? ` · task ${u.task}` : ''}</b>`;
      });
      kLabs.forEach((lab, k) => {
        const kt = st?.kernels[k];
        const col = kt?.state === 'running' ? '#2563eb' : kt?.state === 'blocked' ? '#d97706' : 'var(--ink-soft)';
        lab.d.innerHTML = name(`${Lb.kthread} ${k}`, `<span style="color:${col};font-weight:700">${kt ? kt.state : 'idle'}</span>`);
      });
      coreLabs.forEach((lab, c) => {
        const x = st?.cores[c];
        lab.d.innerHTML = name(`${Lb.core} ${c}`, x?.ut ? `<span style="color:#2563eb;font-weight:700">${x.ut} (KT ${x.kt})</span>` : Lb.idle);
      });
      taskBoxes.forEach((b, i) => (b.visible = !!st && st.taskQueue.includes(i + 1)));
      taskBoxes.forEach((b, i) => !st && (b.visible = true) && void i);
      if (taskTag && st) taskTag.d.innerHTML = name(`${Lb.tasks}: ${st.taskQueue.length}`, `${Lb.done}: ${st.tasksDone.length}`);
    };

    // ---- Camera ----
    const FIT = [iso(-23, 13), iso(20, 13), iso(20, -9), iso(-23, -9)];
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
      camera.position.set(30, 30, 30);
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
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      const now = performance.now();
      const k = smoothK(Math.min(100, now - last), Math.max(60, budget.current / 4));
      last = now;
      cards.forEach((c) => {
        c.g.position.lerp(c.target, k);
        c.lab.o.position.copy(c.g.position).add(new THREE.Vector3(0, 0.5, 0));
      });
      // Mapping lines follow the cards: user thread → its kernel thread.
      maps.clear();
      const st = latest.current.step?.state;
      st?.users.forEach((u, i) => {
        if (u.state === 'new' || u.state === 'done') return;
        const k = setup.model === 'one-to-one' ? i : setup.model === 'many-to-one' ? 0 : st.kernels.findIndex((x) => x.ut === u.id);
        if (k < 0) return;
        maps.add(polyline([cards[i].g.position.clone().setY(0.7), kAt(k).clone().setY(0.4)], mapMat));
      });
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
