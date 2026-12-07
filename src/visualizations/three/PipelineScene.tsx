import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { STAGES, type PipeCycle, type PipeOptions, type StageName } from '@/simulations/cpu-arch/pipeline';
import { PALETTES, addLights, box, ddr5Module, kernelModule, makeKit, moduleGlyph, pcbCard, polyline } from './hardware';
import { smoothK } from './motion';
import { useMotionBudget } from './motionBudget';

/**
 * The 5-stage pipeline datapath as an isometric diagram (CPU-scheduling style): five stage units
 * with the pipeline latches between them (IF/ID, ID/EX, EX/MEM, MEM/WB), the instruction cache at
 * IF, the register file shared by ID (read) and WB (write), the data cache at MEM — or one shared
 * memory when the structural-hazard option is on — and the two forwarding paths back to the ALU.
 * Every instruction is a card that moves one stage per cycle; bubbles are empty dashed slots and
 * flushed instructions turn red before they disappear.
 */
export interface PipelineLabels {
  stage: Record<StageName, string>;
  icache: string;
  dcache: string;
  memory: string;
  regfile: string;
  bubble: string;
  flushed: string;
  fwd: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const UP = new THREE.Vector3(-1, 0, -1).normalize();
const STAGE_R: Record<StageName, number> = { IF: -13, ID: -6.5, EX: 0, MEM: 6.5, WB: 13 };
const STAGE_COLOR: Record<StageName, string> = { IF: '#2563eb', ID: '#7c3aed', EX: '#d97706', MEM: '#059669', WB: '#0891b2' };
const cardColor = (seq: number) => new THREE.Color().setHSL(((seq * 47) % 360) / 360, 0.55, 0.62);

export function PipelineScene({ cycle, options, labels }: { cycle: PipeCycle | null; options: PipeOptions; labels: PipelineLabels }) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ cycle, labels });
  latest.current = { cycle, labels };
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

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
    const tag = (html: string, at: THREE.Vector3, cls = 'text-center leading-tight whitespace-nowrap') => {
      const d = document.createElement('div');
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
      return { d, o };
    };
    const dashed = (pts: THREE.Vector3[], color: string = palette.link) => {
      const l = polyline(pts.map((p) => p.clone().setY(0.35)), new THREE.LineDashedMaterial({ color, dashSize: 0.22, gapSize: 0.16 }));
      l.computeLineDistances();
      scene.add(l);
      return l;
    };

    // ---- Stages and latches ----
    const glyphs: Record<StageName, 'scheduler' | 'dispatcher' | 'handler' | null> = { IF: 'dispatcher', ID: 'scheduler', EX: 'handler', MEM: null, WB: null };
    STAGES.forEach((s) => {
      const g = kernelModule(kit, 3.2, 3.2);
      const at = iso(STAGE_R[s], 0);
      g.position.copy(at);
      const g2 = glyphs[s];
      if (g2) g.add(moduleGlyph(g2, 1.8, 0.226, kit.line));
      scene.add(g);
      tag(`<div style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:${STAGE_COLOR[s]}">${s}</div><div style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${L.stage[s]}</div>`, at.clone().add(UP.clone().multiplyScalar(-2.6)));
    });
    const latchNames = ['IF/ID', 'ID/EX', 'EX/MEM', 'MEM/WB'];
    latchNames.forEach((n, i) => {
      const r = (STAGE_R[STAGES[i]] + STAGE_R[STAGES[i + 1]]) / 2;
      const latch = box(kit, 0.5, 0.9, 3.4, { mat: new THREE.MeshLambertMaterial({ color: '#cbd5e1' }) });
      latch.position.copy(iso(r, 0));
      latch.rotation.y = Math.PI / 4;
      scene.add(latch);
      tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${n}</span>`, iso(r, 2.6));
    });
    dashed([iso(STAGE_R.IF, 0), iso(STAGE_R.WB, 0)]);

    // ---- Memories and the register file ----
    const regfile = box(kit, 2.6, 0.5, 2.0, { mat: new THREE.MeshLambertMaterial({ color: '#dbeafe' }) });
    regfile.position.copy(iso(STAGE_R.ID, -6));
    scene.add(regfile);
    tag(`<b style="font-family:var(--font-tech);font-size:12px;color:var(--ink)">${L.regfile}</b>`, iso(STAGE_R.ID, -8.2));
    dashed([iso(STAGE_R.ID, -1.8), iso(STAGE_R.ID, -4.8)]);
    dashed([iso(STAGE_R.WB, -1.8), iso(STAGE_R.WB, -6), iso(STAGE_R.ID + 1.6, -6)]);
    if (options.unifiedMemory) {
      const mem = ddr5Module(kit, 4.6);
      mem.position.copy(iso((STAGE_R.IF + STAGE_R.MEM) / 2, 7.5));
      mem.scale.setScalar(0.8);
      scene.add(mem);
      tag(`<b style="font-family:var(--font-tech);font-size:12px;color:#dc2626">${L.memory}</b>`, iso((STAGE_R.IF + STAGE_R.MEM) / 2, 9.8));
      dashed([iso(STAGE_R.IF, 1.8), iso(STAGE_R.IF, 7.5), iso((STAGE_R.IF + STAGE_R.MEM) / 2 - 2.4, 7.5)], '#dc2626');
      dashed([iso(STAGE_R.MEM, 1.8), iso(STAGE_R.MEM, 7.5), iso((STAGE_R.IF + STAGE_R.MEM) / 2 + 2.4, 7.5)], '#dc2626');
    } else {
      for (const [s, name] of [['IF', L.icache], ['MEM', L.dcache]] as const) {
        const c = box(kit, 2.6, 0.45, 2.0, { mat: kit.chip });
        c.position.copy(iso(STAGE_R[s], 6.5));
        scene.add(c);
        tag(`<b style="font-family:var(--font-tech);font-size:12px;color:var(--ink)">${name}</b>`, iso(STAGE_R[s], 8.6));
        dashed([iso(STAGE_R[s], 1.8), iso(STAGE_R[s], 5.4)]);
      }
    }

    // ---- Forwarding paths: EX/MEM → ALU and MEM/WB → ALU ----
    const fwdMat = { off: new THREE.LineBasicMaterial({ color: '#cbd5e1' }), on: new THREE.LineBasicMaterial({ color: '#16a34a' }) };
    const fwdPath = (fromR: number, lift: number) => polyline([iso(fromR, -1.8, 0.4), iso(fromR, -2.6 - lift, 0.4), iso(STAGE_R.EX + 0.6, -2.6 - lift, 0.4), iso(STAGE_R.EX + 0.6, -1.8, 0.4)], fwdMat.off);
    const fwdExMem = fwdPath((STAGE_R.EX + STAGE_R.MEM) / 2, 0);
    const fwdMemWb = fwdPath((STAGE_R.MEM + STAGE_R.WB) / 2, 0.9);
    scene.add(fwdExMem, fwdMemWb);
    if (options.forwarding) tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:#16a34a">${L.fwd}</span>`, iso(STAGE_R.MEM, -4.2));
    fwdExMem.visible = fwdMemWb.visible = options.forwarding;

    // ---- Instruction cards ----
    const cards = new Map<number, { g: THREE.Group; lab: { d: HTMLDivElement; o: CSS2DObject }; target: THREE.Vector3; gone: boolean }>();
    const bubbles = STAGES.map((s) => {
      const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([iso(STAGE_R[s] - 1, -0.8, 0.5), iso(STAGE_R[s] + 1, -0.8, 0.5), iso(STAGE_R[s] + 1, 0.8, 0.5), iso(STAGE_R[s] - 1, 0.8, 0.5)]), new THREE.LineDashedMaterial({ color: '#94a3b8', dashSize: 0.15, gapSize: 0.12 }));
      ring.computeLineDistances();
      ring.visible = false;
      scene.add(ring);
      const lab = tag('', iso(STAGE_R[s], 0, 0.8), 'font-mono text-[10px] text-[var(--ink-soft)]');
      return { ring, lab };
    });
    let lastT = -1;
    const update = () => {
      const { cycle: c, labels: Lb } = latest.current;
      const t = c?.t ?? 0;
      if (t === lastT) return;
      lastT = t;
      const present = new Set<number>();
      STAGES.forEach((s, k) => {
        const slot = c?.stages[s] ?? null;
        bubbles[k].ring.visible = !!c && !slot;
        bubbles[k].lab.d.textContent = c && !slot ? Lb.bubble : '';
        if (!slot) return;
        present.add(slot.seq);
        let card = cards.get(slot.seq);
        if (!card) {
          const g = pcbCard(kit, cardColor(slot.seq));
          g.scale.setScalar(1.4);
          g.position.copy(iso(STAGE_R.IF - 5, 0, 0.6));
          scene.add(g);
          const lab = tag('', g.position.clone());
          card = { g, lab, target: new THREE.Vector3(), gone: false };
          cards.set(slot.seq, card);
        }
        card.target.copy(iso(STAGE_R[s], 0, 0.6));
        card.lab.d.innerHTML = `<div style="font-family:var(--font-tech);font-weight:700;font-size:11.5px;color:var(--ink);background:var(--panel);padding:0 3px">${slot.text}</div>`;
      });
      // Flushed instructions turn red where they were, then disappear.
      c?.flush?.flushed.forEach((seq) => {
        const card = cards.get(seq);
        if (card) {
          card.lab.d.innerHTML = `<div style="font-family:var(--font-tech);font-weight:700;font-size:11.5px;color:#dc2626;background:var(--panel);padding:0 3px">✕ ${Lb.flushed}</div>`;
          card.gone = true;
          present.add(seq);
          setTimeout(() => {
            scene.remove(card.g, card.lab.o);
            cards.delete(seq);
          }, budget.current);
        }
      });
      cards.forEach((card, seq) => {
        if (!present.has(seq) && !card.gone) {
          // Retired: slide out past WB.
          card.target.copy(iso(STAGE_R.WB + 5, 0, 0.6));
          card.gone = true;
          setTimeout(() => {
            scene.remove(card.g, card.lab.o);
            cards.delete(seq);
          }, budget.current);
        }
      });
      fwdExMem.material = c?.forwards.some((f) => f.from === 'EX/MEM') ? fwdMat.on : fwdMat.off;
      fwdMemWb.material = c?.forwards.some((f) => f.from === 'MEM/WB') ? fwdMat.on : fwdMat.off;
    };

    // ---- Camera ----
    const FIT = [iso(-20, 10), iso(19, 10), iso(19, -9.5), iso(-20, -9.5)];
    const fit = () => {
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      let [a, b, cc, d] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of FIT) {
        const v = p.clone().sub(camera.position);
        a = Math.min(a, v.dot(right));
        b = Math.max(b, v.dot(right));
        cc = Math.min(cc, v.dot(upv));
        d = Math.max(d, v.dot(upv));
      }
      let w = b - a + 1;
      let h = d - cc + 1;
      const aspect = el.clientWidth / Math.max(1, el.clientHeight);
      if (w / h < aspect) w = h * aspect;
      else h = w / aspect;
      Object.assign(camera, { left: (a + b) / 2 - w / 2, right: (a + b) / 2 + w / 2, top: (cc + d) / 2 + h / 2, bottom: (cc + d) / 2 - h / 2 });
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
      cards.forEach((card) => {
        card.g.position.lerp(card.target, k);
        card.lab.o.position.copy(card.g.position).add(new THREE.Vector3(0, 0.4, 0));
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
  }, [dark, options.forwarding, options.unifiedMemory]);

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
