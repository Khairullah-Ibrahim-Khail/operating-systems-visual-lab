import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { AInstr, ARun } from '@/simulations/cpu-arch/advanced';
import { PALETTES, addLights, box, kernelModule, makeKit, moduleGlyph, polyline } from './hardware';

/**
 * One core's back end as an isometric diagram: the front end (one per hardware thread), the
 * reorder buffer holding every instruction in program order, and the execution units. Each cycle
 * the ROB entries are coloured by state — waiting, executing, done, committed, squashed — and each
 * execution unit shows the instruction it is working on.
 */
export interface AdvancedLabels {
  front: string;
  rob: string;
  units: string;
  unit: string;
  commit: string;
  waiting: string;
  executing: string;
  done: string;
  committed: string;
  squashed: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const COL = { waiting: '#e2e8f0', executing: '#fde68a', done: '#bbf7d0', committed: '#f1f5f9', squashed: '#fecaca' };

export function AdvancedScene({ prog, run, t, width, labels }: { prog: AInstr[]; run: ARun; t: number; width: number; labels: AdvancedLabels }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ run, t, labels });
  latest.current = { run, t, labels };
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  const key = JSON.stringify([prog.map((i) => i.id + i.text), width]);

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
    const tag = (html: string, at: THREE.Vector3, left = false) => {
      const d = document.createElement('div');
      d.className = 'leading-tight whitespace-nowrap ' + (left ? '' : 'text-center');
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      if (left) o.center.set(0, 0.5);
      o.position.copy(at);
      scene.add(o);
      return d;
    };
    const title = (s: string) => `<b style="font-family:var(--font-tech);font-size:11px;letter-spacing:.12em;color:var(--ink-soft)">${s.toUpperCase()}</b>`;
    const threads = [...new Set(prog.map((i) => i.thread))];

    // Front end(s).
    threads.forEach((th, k) => {
      const g = kernelModule(kit, 3, 2.4);
      g.add(moduleGlyph('dispatcher', 1.6, 0.226, kit.line));
      g.position.copy(iso(-17, 4 - k * 5));
      scene.add(g);
      tag(`<b style="font-family:var(--font-tech);font-size:12px;color:var(--ink)">${L.front}${threads.length > 1 ? ` · T${th}` : ''}</b>`, iso(-17, 1.8 - k * 5));
    });
    // Reorder buffer: one slot per instruction.
    const rowU = (i: number) => 8 - i * Math.min(1.6, 15 / Math.max(1, prog.length));
    tag(title(L.rob), iso(-11, 9.6), true);
    const slots = prog.map((ins, i) => {
      const mat = new THREE.MeshLambertMaterial({ color: COL.waiting });
      const b = box(kit, 2, 0.25, 1.1, { mat });
      b.position.copy(iso(-9, rowU(i)));
      scene.add(b);
      const lab = tag('', iso(-7.6, rowU(i)), true);
      return { ins, mat, lab };
    });
    // Execution units.
    const nUnits = Math.max(width, 2);
    tag(title(L.units), iso(10, 9.6), true);
    const units = Array.from({ length: nUnits }, (_, u) => {
      const g = kernelModule(kit, 3.2, 2.4);
      g.add(moduleGlyph('handler', 1.4, 0.226, kit.line));
      g.position.copy(iso(13, 6 - u * 5));
      scene.add(g);
      return tag('', iso(13, 3.6 - u * 5));
    });
    scene.add(polyline([iso(-14.5, 4, 0.3), iso(-10.5, 4, 0.3)], kit.line));
    scene.add(polyline([iso(-6, 4, 0.3), iso(10.5, 4, 0.3)], kit.line));
    tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${L.commit} →</span>`, iso(-9, rowU(prog.length - 1) - 1.8));

    let last = -1;
    const update = () => {
      const { run: r, t: tt, labels: Lb } = latest.current;
      if (tt === last) return;
      last = tt;
      const executing: number[] = [];
      slots.forEach((sl) => {
        const tm = r.timing[sl.ins.id];
        let st: keyof typeof COL = 'waiting';
        if (tm.squash !== undefined && tm.squash <= tt) st = 'squashed';
        else if (tm.commit !== undefined && tm.commit <= tt) st = 'committed';
        else if (tm.done !== undefined && tm.done < tt) st = 'done';
        else if (tm.issue !== undefined && tm.issue <= tt) {
          st = 'executing';
          executing.push(sl.ins.id);
        }
        sl.mat.color.set(COL[st]);
        const textCol = st === 'squashed' ? '#dc2626' : st === 'committed' ? 'var(--ink-soft)' : 'var(--ink)';
        sl.lab.innerHTML = `<span style="font-family:var(--font-tech);font-size:11.5px;color:${textCol};${st === 'squashed' ? 'text-decoration:line-through' : ''}">${sl.ins.text}</span> <span style="font-family:var(--font-tech);font-size:10px;font-weight:700;color:${textCol}">${tt > 0 ? Lb[st] : ''}</span>`;
      });
      units.forEach((u, k) => {
        const id = executing[k];
        const ins = prog.find((i) => i.id === id);
        u.innerHTML = `<div style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:var(--ink)">${Lb.unit} ${k}</div><div style="font-family:var(--font-tech);font-size:11px;color:${ins ? '#b45309' : 'var(--ink-soft)'}">${ins ? ins.text.split('  ')[0] : '—'}</div>`;
      });
    };

    const FIT = [iso(-20, 10.5), iso(18, 10.5), iso(18, -9), iso(-20, -9)];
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
  }, [dark, key]);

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
