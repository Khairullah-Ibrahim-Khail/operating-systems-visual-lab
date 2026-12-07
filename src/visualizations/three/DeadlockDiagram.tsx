import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { RagSetup, RagStep } from '@/simulations/deadlock/rag';
import { PALETTES, addLights, chipset, ddr5Module, kernelModule, lgaCpu, makeKit, polyline } from './hardware';
import { processHue } from '../processes/processColors';
import { printer, scanner, type DeadlockMachineLabels } from './DeadlockMachine3D';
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

export function DeadlockDiagram({ setup, step, steps, idx, owners, labels }: { setup: RagSetup; step: RagStep | null; steps: RagStep[]; idx: number; owners: Record<string, Array<string | null>>; labels: DeadlockMachineLabels & { pcbs: string; holdsKey: string; waitsKey: string; wireKey: string } }) {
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
    void budget;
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

    // ---- Physical layer: RAM — memory bus — CPU — DMI — USB controller — one cable per device ----
    const nP = setup.processes.length;
    const units0: Array<{ r: string; k: number; j: number }> = [];
    setup.resources.forEach((r, j) => {
      for (let k = 0; k < r.instances; k++) units0.push({ r: r.id, k, j });
    });
    const rows = Math.max(nP, units0.length);
    const rowU = (i: number, n: number) => ((n - 1) / 2 - i) * Math.min(4.6, 15 / Math.max(1, rows - 1 || 1));
    const N = { ram: iso(-15, 9), cpu: iso(-1, 9), usb: iso(13, 0) };
    add(ddr5Module(kit, 4.6), N.ram, 0.8);
    label(N.ram, L.ram, L.pcbs);
    add(lgaCpu(kit), N.cpu, 0.85);
    label(N.cpu, L.cpu);
    add(chipset(kit), N.usb, 1);
    label(N.usb, L.usb);
    link([N.ram, N.cpu]);
    link([N.cpu, iso(13, 9), N.usb]);

    // Devices: fixed places, each with its own cable to its own USB port (a star, not a chain).
    type Unit = { r: string; k: number; at: THREE.Vector3; sub: HTMLDivElement; cable: THREE.Line };
    const units: Unit[] = units0.map(({ r, k, j }, n) => {
      const at = iso(5, rowU(n, units0.length));
      add((j % 2 ? scanner(kit) : printer(kit)).g, at, 0.8);
      const sub = label(at, `${L.device[r] ?? r} ${k + 1} · ${r}`, L.free);
      const port = N.usb.clone().add(iso(-1.2, rowU(n, units0.length) * 0.18));
      return { r, k, at, sub, cable: link([at, iso(9, rowU(n, units0.length)), port]) };
    });

    // Processes: fixed stations (their PCBs live in RAM).
    const stations = setup.processes.map((p, i) => {
      const at = iso(-9, rowU(i, nP));
      const g = add(kernelModule(kit, 2.0, 1.4), at);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.05, 0.3), new THREE.MeshBasicMaterial({ color: color(i) }));
      strip.position.set(0, 0.24, -0.55);
      g.add(strip);
      const sub = label(at, p, '');
      return { p, at, g, sub };
    });
    const beam = new THREE.LineDashedMaterial({ color: palette.faint, dashSize: 0.14, gapSize: 0.14 });
    stations.forEach((st) => {
      const l = polyline([N.ram.clone().setY(0.3), st.at.clone().setY(0.3)], beam);
      l.computeLineDistances();
      scene.add(l);
    });
    // Key for the two kinds of line.
    {
      const d = document.createElement('div');
      d.className = 'font-mono text-[11px] whitespace-nowrap';
      d.innerHTML = `<span style="color:var(--ink)">━━ ${L.holdsKey}</span> &nbsp; <span style="color:#dc2626">╍╍▶ ${L.waitsKey}</span> &nbsp; <span style="color:var(--ink-soft)">┄┄ ${L.wireKey}</span>`;
      const o = new CSS2DObject(d);
      o.position.copy(iso(0, rowU(rows - 1, rows) - 5));
      scene.add(o);
    }
    const relations = new THREE.Group();
    scene.add(relations);
    let lastKey = '';

    const arrowHead = (from: THREE.Vector3, to: THREE.Vector3, col: string) => {
      const dir = to.clone().sub(from).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 12), new THREE.MeshBasicMaterial({ color: col }));
      cone.position.copy(to.clone().sub(dir.clone().multiplyScalar(0.3)));
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      return cone;
    };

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

      stations.forEach((sn, i) => {
        const wants = waiting.filter((w) => w.p === sn.p).map((w) => Lb.device[w.r] ?? w.r);
        const state = aborted.has(sn.p) ? 'aborted' : finished.has(sn.p) ? 'finished' : wants.length ? 'waiting' : 'running';
        const col = dead.has(sn.p) || state === 'aborted' ? RED : state === 'waiting' ? '#d97706' : state === 'finished' ? '#6b7280' : '#' + color(i).getHexString();
        sn.sub.innerHTML = `<span style="font-weight:700;color:${col}">${Lb.state[state as keyof typeof Lb.state]}</span>`;
        sn.g.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined) && (((o as THREE.Mesh).material as THREE.Material).transparent = true));
        sn.g.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material & { opacity?: number };
          if (m && 'opacity' in m) m.opacity = finished.has(sn.p) ? 0.35 : 1;
        });
      });

      relations.clear();
      units.forEach((u) => {
        const o = own[u.r]?.[u.k] ?? null;
        const i = o ? setup.processes.indexOf(o) : -1;
        u.sub.innerHTML = o ? `<span style="font-weight:700;color:${dead.has(o) ? RED : '#' + color(i).getHexString()}">${Lb.uses} ${o}</span>` : Lb.free;
        u.cable.material = s?.r === u.r && (o === s.p || s.kind !== 'grant') ? linkOn : linkOff;
        if (!o) return;
        // Holds: a solid line in the holder's colour, from the process to the unit it uses.
        const hot = dead.has(o) || (cycle.has(o) && waiting.some((w) => w.r === u.r && cycle.has(w.p)));
        const a = stations[i].at.clone().add(iso(1.6, 0)).setY(0.6);
        const b = u.at.clone().add(iso(-1.6, 0.25)).setY(0.6);
        const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.07, 6), new THREE.MeshBasicMaterial({ color: hot ? RED : color(i) }));
        relations.add(line);
      });
      // Waits for: a dashed arrow from the process to the unit(s) of the resource it wants.
      waiting.forEach((w) => {
        const i = setup.processes.indexOf(w.p);
        const tgt = units.filter((u) => u.r === w.r);
        const a = stations[i].at.clone().add(iso(1.6, -0.35)).setY(0.6);
        const b = tgt[0].at.clone().add(iso(-1.6, -0.35)).setY(0.6);
        const col = cycle.has(w.p) ? RED : '#d97706';
        const l = polyline([a, b], new THREE.LineDashedMaterial({ color: col, dashSize: 0.3, gapSize: 0.2 }));
        l.computeLineDistances();
        relations.add(l, arrowHead(a, b, col));
      });
    };

    // ---- Camera ----
    const FIT = [N.ram.clone().add(iso(-4, 0)), N.ram.clone().add(iso(3, 0)), N.cpu, N.usb.clone().add(iso(6, 0)), ...units.map((u) => u.at), ...stations.map((x) => x.at)].flatMap((p) => [p.clone().add(UP.clone().multiplyScalar(2.2)), p.clone().add(UP.clone().multiplyScalar(-3.2))]);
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
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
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
