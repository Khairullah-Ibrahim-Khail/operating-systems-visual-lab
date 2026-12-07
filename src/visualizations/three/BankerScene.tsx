import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { need, type BankerState } from '@/simulations/deadlock/banker';
import type { BankerStep } from '@/labs/deadlock/scenarios';
import { PALETTES, addLights, box, cable, chipset, ddr5Module, disk, kernelModule, lgaCpu, makeKit, motherboard } from './hardware';
import { processHue } from '../processes/processColors';
import { printer, scanner } from './DeadlockMachine3D';
import { smoothK } from './motion';

/**
 * Banker's algorithm on real devices. Each resource type is a rack of physical units
 * (A = printers, B = scanners, C = disk drives). A unit allocated to a process shows that process's
 * colour; a free unit is grey and belongs to Available. During the safety check, the units of a
 * process that could finish are shown returning to Work (green), the process being checked is
 * outlined green (Need ≤ Work) or red (Need > Work), and the Work vector is written over each rack.
 * The 3D view puts the racks next to a computer whose kernel memory holds the Banker's tables;
 * the 2D view is the same arrangement as an isometric icon diagram.
 */
export interface BankerLabels {
  device: Record<string, string>;
  available: string;
  work: string;
  alloc: string;
  need: string;
  max: string;
  kernel: string;
  cpu: string;
  ram: string;
  usb: string;
  wouldReturn: string;
  checking: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const color = (i: number) => new THREE.Color().setHSL(processHue(i) / 360, 0.6, 0.55);
const GREY = new THREE.Color('#cbd5e1');
const GREEN = new THREE.Color('#16a34a');
const vec = (v: number[]) => `(${v.join(', ')})`;

export function BankerScene({ step, base, mode, labels }: { step: BankerStep | null; base: BankerState; mode: '2d' | '3d'; labels: BankerLabels }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ step, base, labels });
  latest.current = { step, base, labels };
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  const shapeKey = JSON.stringify([base.names, base.resources, base.max]);

  useEffect(() => {
    const el = host.current!;
    const palette = PALETTES[dark ? 'dark' : 'light'];
    const kit = makeKit(palette);
    const L = latest.current.labels;
    const B0 = latest.current.base;
    const is3d = mode === '3d';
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
    controls.enableRotate = is3d;
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.maxPolarAngle = 1.4;
    controls.mouseButtons = is3d ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    const grid = new THREE.GridHelper(160, 160, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);
    const tag = (html: string, at: THREE.Vector3, cls = 'text-center leading-tight whitespace-nowrap font-mono text-[11px]') => {
      const d = document.createElement('div');
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
      return d;
    };

    // ---- Layout: three racks (one per resource type) and the processes in front ----
    const total = B0.resources.map((_, j) => B0.available[j] + B0.allocation.reduce((a, row) => a + row[j], 0));
    const rackOrigin = (j: number) => (is3d ? new THREE.Vector3(-12 + j * 11, 0, -16) : iso(-15 + j * 15, 7));
    const unitPos = (j: number, k: number) => {
      const o = rackOrigin(j);
      const col = k % 5;
      const row = Math.floor(k / 5);
      return is3d ? o.clone().add(new THREE.Vector3(col * 2.1 - 4.2, 0, row * 2.5)) : o.clone().add(iso(col * 2.7 - 5.4, -row * 3));
    };
    const models = [printer, scanner, () => ({ g: disk(kit), led: null as THREE.Mesh | null, kind: 'disk' as const })];
    type Unit = { j: number; k: number; g: THREE.Object3D; mats: THREE.MeshLambertMaterial[]; target: THREE.Color };
    const units: Unit[] = [];
    B0.resources.forEach((_r, j) => {
      for (let k = 0; k < total[j]; k++) {
        const m = models[j % 3](kit) as { g: THREE.Object3D };
        m.g.scale.setScalar(j === 2 ? 0.48 : 0.75);
        m.g.position.copy(unitPos(j, k));
        // Every unit gets its own body material, so its colour can follow its owner.
        const mats: THREE.MeshLambertMaterial[] = [];
        m.g.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && (mesh.material as THREE.Material).type === 'MeshLambertMaterial') {
            const mm = (mesh.material as THREE.MeshLambertMaterial).clone();
            mesh.material = mm;
            mats.push(mm);
          }
        });
        scene.add(m.g);
        units.push({ j, k, g: m.g, mats, target: GREY.clone() });
      }
    });
    const rackTags = B0.resources.map((_r, j) => tag('', rackOrigin(j).clone().add(is3d ? new THREE.Vector3(0, 2.2, -1.6) : iso(0, 2.6))));

    // Process stations.
    const procAt = (i: number) => (is3d ? new THREE.Vector3(-16 + i * 9, 0, -5) : iso(-22 + i * 11, -3));
    const stations = B0.names.map((p, i) => {
      const g = kernelModule(kit, 2.4, 1.6);
      g.position.copy(procAt(i));
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.05, 0.3), new THREE.MeshBasicMaterial({ color: color(i) }));
      strip.position.set(0, 0.25, -0.6);
      g.add(strip);
      scene.add(g);
      const edges: THREE.LineSegments[] = [];
      g.traverse((o) => (o as THREE.LineSegments).isLineSegments && edges.push(o as THREE.LineSegments));
      const lab = tag('', procAt(i).clone().add(is3d ? new THREE.Vector3(0, 0, 2.2) : iso(0, -2.4)));
      return { p, i, edges, lab };
    });

    // 3D: the computer whose kernel memory holds the Banker's tables, cabled to the racks.
    let tablesTag: HTMLDivElement | null = null;
    if (is3d) {
      const board = motherboard(kit, 16, 10);
      board.position.set(26, 0, -8);
      scene.add(board);
      const cpu = lgaCpu(kit);
      cpu.position.set(30, 0.18, -9);
      scene.add(cpu);
      tag(`<b style="color:var(--ink-soft)">${L.cpu}</b>`, new THREE.Vector3(30, 0.4, -6.6));
      for (const dx of [-0.35, 0.35]) {
        const m = ddr5Module(kit, 4.6);
        m.position.set(23 + dx, 0.18, -9);
        scene.add(m);
      }
      tag(`<b style="color:var(--ink-soft)">${L.ram}</b>`, new THREE.Vector3(21.4, 0.4, -6.4));
      const chip = chipset(kit);
      chip.position.set(31, 0.18, -5);
      scene.add(chip);
      tag(`<b style="color:var(--ink-soft)">${L.usb}</b>`, new THREE.Vector3(31, 0.6, -3.6));
      B0.resources.forEach((_, j) => scene.add(cable(kit, [new THREE.Vector3(31 - 0.5 + j * 0.5, 0.3, -5), new THREE.Vector3(18, 0.2, -12 + j), new THREE.Vector3(rackOrigin(j).x + 5, 0.2, -12.5), rackOrigin(j).clone().add(new THREE.Vector3(3.8, 0.2, 1))], 0.06)));
      const plate = box(kit, 13, 0.12, 6, { mat: new THREE.MeshLambertMaterial({ color: '#166534' }) });
      plate.position.set(23, 7.5, -9);
      scene.add(plate);
      tablesTag = tag('', new THREE.Vector3(23, 7.7, -9), 'font-mono text-[9.5px] text-white leading-tight');
      const beam = new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.18, gapSize: 0.12 });
      for (const [dx, dz] of [[-6.5, -3], [6.5, -3], [-6.5, 3], [6.5, 3]]) {
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(23, 1.4, -9), new THREE.Vector3(23 + dx, 7.5, -9 + dz)]), beam);
        l.computeLineDistances();
        scene.add(l);
      }
    }

    const hotGreen = new THREE.LineBasicMaterial({ color: '#16a34a' });
    const hotRed = new THREE.LineBasicMaterial({ color: '#dc2626' });
    let lastKey = '';
    const update = () => {
      const { step: s, base: B, labels: Lb } = latest.current;
      const key = JSON.stringify([s, B.available]);
      if (key === lastKey) return;
      lastKey = key;
      const st = s?.state ?? B;
      const sv = s && s.kind === 'safety' ? s.s : null;
      const finish = sv ? sv.finish : st.names.map(() => false);
      const work = sv ? sv.work : st.available;
      const nd = need(st);
      // Owner of every unit: allocation in process order, then free units.
      B.resources.forEach((_, j) => {
        let k = 0;
        st.allocation.forEach((row, i) => {
          for (let c = 0; c < row[j]; c++) {
            const kk = k++;
            const u = units.find((x) => x.j === j && x.k === kk);
            if (u) u.target.copy(finish[i] ? GREEN : color(i));
          }
        });
        for (; k < total[j]; k++) units.find((x) => x.j === j && x.k === k)?.target.copy(GREY);
      });
      rackTags.forEach((d, j) => {
        d.innerHTML = `<div style="font-weight:700;font-size:12.5px;color:var(--ink)">${Lb.device[B.resources[j]] ?? B.resources[j]} · ${B.resources[j]} (${total[j]})</div><div style="font-weight:700;color:${sv ? '#16a34a' : 'var(--ink-soft)'}">${sv ? Lb.work : Lb.available} = ${work[j]}</div>`;
      });
      stations.forEach((sn) => {
        const checking = sv && sv.i === sn.i && sv.kind === 'check';
        const fits = checking ? sv.fits : false;
        sn.edges.forEach((e) => (e.material = checking ? (fits ? hotGreen : hotRed) : finish[sn.i] ? hotGreen : kit.line));
        const status = finish[sn.i] ? `<div style="color:#16a34a;font-weight:700">✓ ${Lb.wouldReturn}</div>` : checking ? `<div style="color:${fits ? '#16a34a' : '#dc2626'};font-weight:700">${nd[sn.i].join(' ')} ${fits ? '≤' : '>'} ${work.join(' ')}</div>` : '';
        sn.lab.innerHTML = `<div style="font-weight:700;font-size:13px;color:#${color(sn.i).getHexString()}">${sn.p}</div><div style="color:var(--ink)">${Lb.alloc}: ${st.allocation[sn.i].join(' ')}</div><div style="color:var(--ink-soft)">${Lb.need}: ${nd[sn.i].join(' ')}</div>${status}`;
      });
      if (tablesTag) {
        const rows = st.names.map((p, i) => `<tr><td style="padding-right:6px;font-weight:700">${p}</td><td style="padding-right:6px">${st.allocation[i].join(' ')}</td><td>${nd[i].join(' ')}</td></tr>`).join('');
        tablesTag.innerHTML = `<div style="font-weight:700">${Lb.kernel}</div><table><tr><th></th><th style="text-align:left;padding-right:6px">${Lb.alloc}</th><th style="text-align:left">${Lb.need}</th></tr>${rows}</table><div>${sv ? Lb.work : Lb.available} = ${vec(work)}</div>`;
      }
    };

    // ---- Camera ----
    const HOME = is3d ? new THREE.Vector3(18, 34, 40) : new THREE.Vector3(30, 30, 30);
    const TARGET = is3d ? new THREE.Vector3(8, 2, -8) : new THREE.Vector3(0, 0, 0);
    const pad = (p: THREE.Vector3, r: number, u: number) => (is3d ? p.clone().add(new THREE.Vector3(r, 0, -u)) : p.clone().add(iso(r, u)));
    const FIT = [
      ...units.flatMap((u) => [pad(u.g.position, -2, 4), pad(u.g.position, 2, -1)]),
      ...stations.map((_, i) => procAt(i)).flatMap((p) => [pad(p, -4, 1), pad(p, 4, -4.5)]),
      ...(is3d ? [new THREE.Vector3(17, 0, -15), new THREE.Vector3(35, 0, -2), new THREE.Vector3(16, 8, -12), new THREE.Vector3(30, 8, -6)] : []),
    ];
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
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      const now = performance.now();
      const k = smoothK(Math.min(100, now - last), 140);
      last = now;
      // Units fade to their new owner's colour (or to green when they would return to Work).
      units.forEach((u) => u.mats.forEach((m) => m.color.lerp(u.target, k)));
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
  }, [dark, mode, shapeKey]);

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
