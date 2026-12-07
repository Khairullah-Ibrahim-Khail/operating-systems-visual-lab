import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { RagSetup, RagStep } from '@/simulations/deadlock/rag';
import { PALETTES, addLights, kernelModule, lgaCpu, makeKit, pcbCard, polyline, tray } from './hardware';
import { processHue } from '../processes/processColors';
import { printer, scanner, type DeadlockMachineLabels } from './DeadlockMachine3D';
import { smoothK } from './motion';
import { useMotionBudget } from './motionBudget';

/**
 * Isometric 2D diagram of a deadlock, in the style of the CPU scheduling diagram: device icons
 * (CPU, the kernel's resource manager, each printer and scanner unit, the terminated tray),
 * dashed links between them, and one PCB card per process that slides between the CPU, the wait
 * queue of a device and the tray. A unit that is held is joined to its holder's card by a line
 * in the holder's colour; everything on a deadlock cycle turns red.
 */
const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const UP = new THREE.Vector3(-1, 0, -1).normalize();
const RED = '#dc2626';
const color = (i: number) => new THREE.Color().setHSL(processHue(i) / 360, 0.6, 0.55);

export function DeadlockDiagram({ setup, step, steps, idx, owners, labels }: { setup: RagSetup; step: RagStep | null; steps: RagStep[]; idx: number; owners: Record<string, Array<string | null>>; labels: DeadlockMachineLabels & { manager: string; terminated: string; running: string } }) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ step, steps, idx, owners, labels });
  latest.current = { step, steps, idx, owners, labels };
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
    const grid = new THREE.GridHelper(140, 140, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);
    const linkOff = new THREE.LineDashedMaterial({ color: palette.link, dashSize: 0.22, gapSize: 0.16 });
    const linkOn = new THREE.LineDashedMaterial({ color: palette.accent, dashSize: 0.22, gapSize: 0.16 });
    const add = (o: THREE.Object3D, at: THREE.Vector3, scale = 1) => {
      o.position.copy(at);
      o.scale.setScalar(scale);
      scene.add(o);
      return o;
    };
    const label = (at: THREE.Vector3, name: string, sub = '') => {
      const d = document.createElement('div');
      d.className = 'text-center leading-tight whitespace-nowrap';
      d.innerHTML = `<div style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)">${name}</div><div data-sub style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${sub}</div>`;
      const o = new CSS2DObject(d);
      o.position.copy(at.clone().add(UP.clone().multiplyScalar(-2.2))).setY(0);
      scene.add(o);
      return d.querySelector('[data-sub]') as HTMLDivElement;
    };
    const link = (pts: THREE.Vector3[]) => {
      const l = polyline(pts.map((p) => p.clone().setY(0.5)), linkOff);
      l.computeLineDistances();
      scene.add(l);
      return l;
    };

    // ---- Layout ----
    const N = { cpu: iso(-12, 0.5), mgr: iso(-4.5, 0.5), tray: iso(-12, -6) };
    add(lgaCpu(kit), N.cpu, 0.85);
    label(N.cpu, L.cpu, L.running);
    add(kernelModule(kit, 2.2, 2.2), N.mgr);
    label(N.mgr, L.manager);
    add(tray(kit, 4, 2.4), N.tray);
    label(N.tray, L.terminated);
    const mgrLink = link([N.cpu, N.mgr]);

    // One icon per physical unit; printers on the upper row, scanners on the lower.
    type Unit = { r: string; k: number; at: THREE.Vector3; sub: HTMLDivElement; link: THREE.Line; qAt: (n: number) => THREE.Vector3 };
    const units: Unit[] = [];
    const rowU = (j: number) => 4.6 - j * 9.2;
    setup.resources.forEach((r, j) => {
      for (let k = 0; k < r.instances; k++) {
        const at = iso(3 + k * 5, rowU(j));
        add((j % 2 ? scanner(kit) : printer(kit)).g, at, 0.85);
        const sub = label(at, `${L.device[r.id] ?? r.id} ${k + 1} · ${r.id}`, L.free);
        units.push({ r: r.id, k, at, sub, link: link([N.mgr, iso(-1, rowU(j)), at]), qAt: (n) => iso(3 + n * 2, rowU(j) - 3.6, 0.3) });
      }
      label(iso(3 - 2.5, rowU(j) - 3.6), `${L.device[r.id] ?? r.id} ${L.queue}`);
    });

    // ---- PCB cards ----
    const cards = setup.processes.map((p, i) => {
      const g = pcbCard(kit, color(i));
      g.position.copy(N.cpu).setY(0.62);
      scene.add(g);
      const d = document.createElement('div');
      d.className = 'font-mono text-[11px] font-bold whitespace-nowrap';
      d.textContent = p;
      const o = new CSS2DObject(d);
      g.add(o);
      o.position.set(0, 0.5, 0);
      return { p, g, d, target: g.position.clone() };
    });
    const holds = new THREE.Group();
    scene.add(holds);
    let lastKey = '';

    const update = () => {
      const { step: s, steps: all, idx: i0, owners: own, labels: Lb } = latest.current;
      const key = JSON.stringify([i0, own]);
      if (key === lastKey) return;
      lastKey = key;
      const st = s?.state;
      const waiting = st?.waiting ?? [];
      const cycle = new Set(s?.cycle ?? []);
      const dead = new Set(s?.deadlocked ?? []);
      const finished = new Set(st?.finished ?? []);
      const aborted = new Set(all.slice(0, i0 + 1).filter((x) => x.kind === 'abort').map((x) => x.p));

      // Where each card goes: a device wait queue, the terminated tray, or the CPU.
      const run: string[] = [];
      let done = 0;
      const qCount: Record<string, number> = {};
      cards.forEach((c) => {
        const w = waiting.find((x) => x.p === c.p);
        if (finished.has(c.p)) {
          c.target.copy(N.tray).add(new THREE.Vector3((done++ - 0.5) * 1.5, 0.25, 0));
        } else if (w) {
          const u = units.find((x) => x.r === w.r)!;
          const n = (qCount[w.r] = (qCount[w.r] ?? 0) + 1) - 1;
          c.target.copy(u.qAt(n)).setY(0.62);
        } else run.push(c.p);
        c.d.style.color = dead.has(c.p) ? RED : aborted.has(c.p) ? RED : 'var(--ink)';
        c.d.textContent = aborted.has(c.p) ? `${c.p} ✕` : c.p;
      });
      run.forEach((p, n) => cards.find((c) => c.p === p)!.target.copy(N.cpu).add(new THREE.Vector3(0, 0.62 + n * 0.14, 0)));

      // Units: holder label, link lit when used in this step.
      units.forEach((u) => {
        const o = own[u.r]?.[u.k] ?? null;
        const i = o ? setup.processes.indexOf(o) : -1;
        u.sub.innerHTML = o ? `<span style="font-weight:700;color:${dead.has(o) ? RED : '#' + color(i).getHexString()}">${Lb.uses} ${o}</span>` : Lb.free;
        u.link.material = s?.r === u.r ? linkOn : linkOff;
      });
      mgrLink.material = s ? linkOn : linkOff;

      // Holding lines: unit → holder's card (drawn each frame from the card's current position).
      holds.userData.pairs = units
        .map((u) => ({ u, o: own[u.r]?.[u.k] ?? null }))
        .filter((x) => x.o)
        .map(({ u, o }) => ({ u, card: cards.find((c) => c.p === o)!, hot: dead.has(o!) || (cycle.has(o!) && waiting.some((w) => w.r === u.r && cycle.has(w.p))), col: color(setup.processes.indexOf(o!)) }));
    };

    // ---- Camera ----
    const FIT = [N.cpu, N.tray, iso(3 + 5 * Math.max(...setup.resources.map((r) => r.instances)), rowU(0) + 2), iso(3, rowU(setup.resources.length - 1) - 6)].flatMap((p) => [p.clone().add(UP.clone().multiplyScalar(2)), p.clone().add(UP.clone().multiplyScalar(-3))]);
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
      let w = b - a + 2;
      let h = d - c + 2;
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
      const k = smoothK(dt, Math.max(60, budget.current / 4));
      cards.forEach((c) => c.g.position.lerp(c.target, k));
      holds.clear();
      for (const h of (holds.userData.pairs ?? []) as Array<{ u: Unit; card: (typeof cards)[number]; hot: boolean; col: THREE.Color }>) {
        holds.add(polyline([h.u.at.clone().setY(0.9), h.card.g.position.clone().setY(0.75)], new THREE.LineBasicMaterial({ color: h.hot ? RED : h.col })));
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
