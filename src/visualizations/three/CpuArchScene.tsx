import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { CpuStep, Part } from '@/simulations/cpu-arch/machine';
import { PALETTES, addLights, apicChip, box, ddr5Module, kernelModule, lgaCpu, m2Ssd, makeKit, moduleGlyph, motherboard, polyline, timerChip } from './hardware';
import { Mover, type Leg } from './motion';
import { useMotionBudget } from './motionBudget';

/**
 * The CPU datapath for the instruction cycle.
 *   2D: isometric diagram (CPU-scheduling style). Registers, the control unit, the ALU and the
 *       L1 caches hang off the CPU's internal bus; the L1 caches connect to RAM over the memory
 *       bus; the timer raises IRQs through the interrupt controller to the control unit.
 *   3D: the same datapath on the CPU die, enlarged above the socket on a motherboard, with the
 *       DIMM, the memory bus and the timer.
 * Each step's register transfers animate one after another: source → internal bus → destination
 * (RAM traffic leaves the die and travels over the memory bus).
 */
export interface CpuArchLabels {
  parts: Record<string, string>;
  bus: string;
  memBus: string;
  die: string;
  user: string;
  kernel: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * 1.4 * S2 - u * S6) / 2, y, (-r * 1.4 * S2 - u * S6) / 2);
const UP = new THREE.Vector3(-1, 0, -1).normalize();

/** Datapath layout in screen units (r right, u up). */
const LAYOUT: Record<string, [number, number]> = {
  PC: [-6, 7],
  IR: [-1, 7],
  CU: [5, 7.5],
  PIC: [11, 7.5],
  TIMER: [16, 7.5],
  DISK: [16, 3],
  MAR: [-6, 2.5],
  MDR: [-1, 2.5],
  ALU: [5, -3],
  FLAGS: [10, -3],
  CR3: [10, 2.5],
  R0: [-6, -3],
  R1: [-3, -3],
  R2: [0, -3],
  R3: [-6, -6.5],
  SP: [0, -6.5],
  L1I: [-12, 5],
  L1D: [-12, 0],
  L2: [-17.5, 2.5],
  L3: [-17.5, -5.5],
  MC: [-25, -5.5],
  RAM: [-32.5, -5.5],
  MMU: [-12, 9.5],
  BPU: [-6, 11],
  CLK: [1, 11],
  FPU: [5, -7.5],
  PCIE: [9.5, -9],
  DMA: [17, -9],
};
const BUS_U = -0.2;
/** In 3D the memory path is folded closer, so the whole die fits on one plate. */
const LAYOUT_3D: Record<string, [number, number]> = { L2: [-16, 2.5], L3: [-16, -3.5], MC: [-16, -8.5] };
/** Parts that are not on the CPU die (drawn off the plate in 3D). */
const OFF_DIE = ['RAM', 'DISK', 'DMA'];
const REG_PARTS: Part[] = ['PC', 'IR', 'MAR', 'MDR', 'R0', 'R1', 'R2', 'R3', 'SP', 'FLAGS', 'CR3'];

export function CpuArchScene({ step, mode, labels, picked, onPick }: { step: CpuStep | null; mode: '2d' | '3d'; labels: CpuArchLabels; picked: string | null; onPick: (id: string | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef({ step, labels, picked, onPick });
  latest.current = { step, labels, picked, onPick };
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
    const pickables: Array<{ id: string; obj: THREE.Object3D }> = [];
    const tag = (html: string, at: THREE.Vector3, cls = 'text-center leading-tight whitespace-nowrap') => {
      const d = document.createElement('div');
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
      return d;
    };

    // ---- Where the datapath sits: flat on the ground (2D) or on the enlarged die (3D) ----
    const DIE_Y = is3d ? 7 : 0;
    const SCALE = is3d ? 0.62 : 1;
    const OFF = is3d ? new THREE.Vector3(2, 0, -3) : new THREE.Vector3();
    const at = (p: string) => {
      const [r, u] = (is3d && LAYOUT_3D[p]) || LAYOUT[p];
      return iso(r * SCALE, u * SCALE, DIE_Y).add(OFF);
    };
    const busAt = (p: string) => {
      const [r] = LAYOUT[p];
      return iso(r * SCALE, BUS_U * SCALE, DIE_Y).add(OFF);
    };

    // 3D: board, socket, DIMM, and the die plate with a projection beam.
    let RAM_3D = new THREE.Vector3();
    let CPU_3D = new THREE.Vector3();
    if (is3d) {
      scene.add(motherboard(kit, 18, 11));
      CPU_3D = new THREE.Vector3(3, 0.18, 1);
      const cpu = lgaCpu(kit);
      cpu.position.copy(CPU_3D);
      scene.add(cpu);
      RAM_3D = new THREE.Vector3(-5, 0.18, 1);
      for (const dx of [-0.35, 0.35]) {
        const m = ddr5Module(kit, 4.6);
        m.position.set(RAM_3D.x + dx, 0.18, RAM_3D.z);
        scene.add(m);
      }
      pickables.push({ id: 'RAM', obj: scene.children[scene.children.length - 1] });
      tag(`<b style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${L.parts.RAM}</b>`, RAM_3D.clone().add(new THREE.Vector3(-1.4, 0.4, 3)));
      for (let i = 0; i < 8; i++) {
        const lane = new THREE.Mesh(new THREE.BoxGeometry(CPU_3D.x - RAM_3D.x - 3, 0.02, 0.05), new THREE.MeshBasicMaterial({ color: palette.link }));
        lane.position.set((CPU_3D.x + RAM_3D.x) / 2 - 0.4, 0.2, RAM_3D.z - 0.5 + i * 0.14);
        scene.add(lane);
      }
      // The die plate covers every on-die part.
      const onDie = Object.keys(LAYOUT).filter((p) => !OFF_DIE.includes(p)).map(at);
      const bb = new THREE.Box3().setFromPoints(onDie).expandByScalar(1.8);
      const plate = box(kit, bb.max.x - bb.min.x, 0.14, bb.max.z - bb.min.z, { mat: new THREE.MeshLambertMaterial({ color: dark ? '#1e293b' : '#e2e8f0' }) });
      plate.position.set((bb.min.x + bb.max.x) / 2, DIE_Y - 0.16, (bb.min.z + bb.max.z) / 2);
      scene.add(plate);
      tag(`<b style="font-family:var(--font-tech);font-size:11px;letter-spacing:.1em;color:var(--ink-soft)">${L.die.toUpperCase()}</b>`, new THREE.Vector3(plate.position.x, DIE_Y, bb.min.z + 0.6));
      const beam = new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.18, gapSize: 0.12 });
      for (const [cx, cz] of [[bb.min.x, bb.min.z], [bb.max.x, bb.min.z], [bb.min.x, bb.max.z], [bb.max.x, bb.max.z]]) {
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([CPU_3D.clone().add(new THREE.Vector3(Math.sign(cx - CPU_3D.x), 0.6, Math.sign(cz - CPU_3D.z))), new THREE.Vector3(cx, DIE_Y - 0.1, cz)]), beam);
        l.computeLineDistances();
        scene.add(l);
      }
    }

    // ---- Parts ----
    const tiles = new Map<string, { g: THREE.Object3D; edges: THREE.LineSegments[]; value: HTMLDivElement | null }>();
    const edgesOf = (g: THREE.Object3D) => {
      const out: THREE.LineSegments[] = [];
      g.traverse((o) => (o as THREE.LineSegments).isLineSegments && out.push(o as THREE.LineSegments));
      return out;
    };
    const addPart = (id: string, obj: THREE.Object3D, scale = 1) => {
      obj.position.copy(at(id));
      obj.scale.setScalar(scale * SCALE);
      scene.add(obj);
      pickables.push({ id, obj });
      const isReg = REG_PARTS.includes(id as Part);
      const value = tag(`<div style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:var(--ink)">${L.parts[id] ?? id}</div>${isReg ? '<div data-v style="font-family:var(--font-tech);font-size:12px;font-weight:700;color:#2563eb">0</div>' : ''}`, at(id).clone().add(UP.clone().multiplyScalar(-1.6 * SCALE)).setY(DIE_Y)).querySelector('[data-v]') as HTMLDivElement | null;
      tiles.set(id, { g: obj, edges: edgesOf(obj), value });
    };
    for (const r of REG_PARTS) addPart(r, box(kit, r === 'FLAGS' ? 2.4 : 2.0, 0.3, 1.2, { mat: new THREE.MeshLambertMaterial({ color: r.startsWith('R') ? '#dbeafe' : '#e0e7ff' }) }));
    const cu = kernelModule(kit, 2.6, 2.6);
    cu.add(moduleGlyph('dispatcher', 1.6, 0.226, kit.line));
    addPart('CU', cu);
    const alu = new THREE.Group();
    const aluShape = new THREE.Shape([new THREE.Vector2(-1.4, -1), new THREE.Vector2(-0.3, -1), new THREE.Vector2(0, -0.6), new THREE.Vector2(0.3, -1), new THREE.Vector2(1.4, -1), new THREE.Vector2(0.8, 1), new THREE.Vector2(-0.8, 1)]);
    const aluMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(aluShape, { depth: 0.35, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: '#fde68a' }));
    aluMesh.rotation.x = -Math.PI / 2;
    alu.add(aluMesh);
    alu.add(new THREE.LineSegments(new THREE.EdgesGeometry(aluMesh.geometry), kit.line).rotateX(-Math.PI / 2));
    addPart('ALU', alu, 1.1);
    addPart('L2', box(kit, 2.6, 0.5, 2.4, { mat: kit.chip }));
    addPart('L3', box(kit, 2.8, 0.55, 3.0, { mat: kit.chip }));
    addPart('MC', kernelModule(kit, 2.2, 2.2));
    addPart('MMU', box(kit, 2.6, 0.35, 1.8, { mat: new THREE.MeshLambertMaterial({ color: '#ede9fe' }) }));
    addPart('BPU', box(kit, 2.0, 0.3, 1.4, { mat: new THREE.MeshLambertMaterial({ color: '#fce7f3' }) }));
    addPart('CLK', timerChip(kit), 1.2);
    addPart('FPU', box(kit, 2.4, 0.35, 1.6, { mat: new THREE.MeshLambertMaterial({ color: '#fef3c7' }) }));
    addPart('PCIE', box(kit, 2.2, 0.3, 1.4, { mat: kit.chip }));
    addPart('DMA', apicChip(kit), 1.5);
    addPart('L1I', box(kit, 2.6, 0.4, 2.0, { mat: kit.chip }));
    addPart('L1D', box(kit, 2.6, 0.4, 2.0, { mat: kit.chip }));
    addPart('PIC', apicChip(kit), 1.6);
    addPart('TIMER', timerChip(kit), 1.4);
    addPart('DISK', m2Ssd(kit, 4.6), 0.55);
    if (!is3d) addPart('RAM', ddr5Module(kit, 4.6), 0.8);

    // Internal bus and links.
    const busMat = new THREE.MeshBasicMaterial({ color: palette.link });
    const busFrom = iso(-14 * SCALE, BUS_U * SCALE, DIE_Y).add(OFF);
    const busTo = iso(12 * SCALE, BUS_U * SCALE, DIE_Y).add(OFF);
    const bus = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(busFrom.clone().setY(DIE_Y + 0.05), busTo.clone().setY(DIE_Y + 0.05)), 1, 0.12 * SCALE, 6), busMat);
    scene.add(bus);
    tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${L.bus}</span>`, busTo.clone().add(iso(1.6 * SCALE, 0)).setY(DIE_Y));
    const stubMat = new THREE.LineBasicMaterial({ color: palette.link });
    for (const p of Object.keys(LAYOUT)) {
      if (['RAM', 'TIMER', 'PIC', 'DISK', 'L2', 'L3', 'MC', 'MMU', 'BPU', 'CLK', 'PCIE', 'DMA'].includes(p)) continue;
      scene.add(polyline([at(p).clone().setY(DIE_Y + 0.05), busAt(p).clone().setY(DIE_Y + 0.05)], stubMat));
    }
    const dashed = new THREE.LineDashedMaterial({ color: palette.link, dashSize: 0.22, gapSize: 0.16 });
    const link = (pts: THREE.Vector3[]) => {
      const l = polyline(pts.map((p) => p.clone().setY(DIE_Y + 0.05)), dashed);
      l.computeLineDistances();
      scene.add(l);
    };
    link([at('TIMER'), at('PIC')]);
    link([at('DISK'), at('PIC')]);
    link([at('PIC'), at('CU')]);
    // Memory path: L1 caches → L2 → L3 → memory controller → RAM; MMU beside the L1s.
    link([at('L1I'), at('L2')]);
    link([at('L1D'), at('L2')]);
    link([at('L2'), at('L3')]);
    link([at('L3'), at('MC')]);
    link([at('MMU'), at('L1I')]);
    link([at('BPU'), at('PC')]);
    link([at('PCIE'), at('DMA')]);
    link([at('DMA'), at('DISK')]);
    link([at('FPU'), busAt('FPU')]);
    if (!is3d) {
      link([at('MC'), at('RAM')]);
      tag(`<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)">${L.memBus}</span>`, iso(-29, -3.8));
    }
    const modeTag = tag('', at('CU').clone().add(iso(0, 2.4 * SCALE)).setY(DIE_Y));

    // ---- Path of one transfer ----
    const toRam = (p: string) => (is3d ? [at(p), at('L2'), at('L3'), at('MC'), CPU_3D.clone().setY(1.2), new THREE.Vector3(CPU_3D.x - 2, 0.4, RAM_3D.z), RAM_3D.clone().setY(1.6)] : [at(p), at('L2'), at('L3'), at('MC'), at('RAM')]);
    const pathOf = (from: string, to: string): THREE.Vector3[] => {
      if (from === 'RAM') return [...toRam(to)].reverse();
      if (to === 'RAM') return toRam(from);
      if (from === 'TIMER' || from === 'PIC' || to === 'PIC' || from === 'DISK') return [at(from), at(to)];
      return [at(from), busAt(from), busAt(to), at(to)];
    };

    const packet = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.5), new THREE.MeshBasicMaterial({ color: palette.accent }));
    packet.visible = false;
    scene.add(packet);
    const ptag = tag('', new THREE.Vector3(), 'font-mono text-[11px] font-bold whitespace-nowrap');
    const mover = new Mover<string>();
    const hot = new THREE.LineBasicMaterial({ color: palette.accent });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.7 * SCALE, 1.9 * SCALE, 40), new THREE.MeshBasicMaterial({ color: '#f59e0b', side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    let lastKey = '';

    const update = () => {
      const { step: s, labels: Lb, picked: pk } = latest.current;
      const key = JSON.stringify([s?.state.cycle ?? -1, s?.n ?? -1, pk]);
      if (key === lastKey) return;
      const stepChanged = !lastKey || JSON.parse(lastKey)[0] !== (s?.state.cycle ?? -1);
      lastKey = key;
      const st = s?.state;
      // Register values.
      for (const r of REG_PARTS) {
        const t = tiles.get(r)!;
        if (!t.value) continue;
        const v = !st ? '0' : r === 'CR3' ? (st.cr3 ? st.cr3.replace('page tables of ', 'tables ') : '—') : r === 'IR' ? st.IR || '—' : r === 'FLAGS' ? `Z${+st.flags.Z} N${+st.flags.N} C${+st.flags.C} V${+st.flags.V}` : r.startsWith('R') ? String(st.regs[r as 'R0']) : String((st as unknown as Record<string, number>)[r]);
        t.value.textContent = v;
      }
      // Highlight parts used in this step.
      const used = new Set((s?.transfers ?? []).flatMap((x) => [x.from, x.to]));
      tiles.forEach((t, id) => t.edges.forEach((e) => (e.material = used.has(id as Part) ? hot : kit.line)));
      modeTag.innerHTML = st ? `<span style="font-family:var(--font-tech);font-size:11px;font-weight:700;color:${st.mode === 'kernel' ? '#dc2626' : '#16a34a'}">${(st.mode === 'kernel' ? Lb.kernel : Lb.user).toUpperCase()}</span>` : '';
      const sel = tiles.get(pk ?? '');
      ring.visible = !!sel;
      if (sel) ring.position.copy(sel.g.position).setY(DIE_Y + 0.02);
      if (!stepChanged) return;
      const legs: Leg<string>[] = (s?.transfers ?? []).map((x) => ({ path: pathOf(x.from, x.to).map((p) => p.clone().setY(p.y + 0.5)), data: x.value }));
      if (legs.length) {
        mover.go(legs, budget.current * Math.min(2.2, 0.8 + legs.length * 0.35));
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
        ptag.textContent = '';
      }
    };

    // ---- Camera ----
    const HOME = is3d ? new THREE.Vector3(14, 30, 30) : new THREE.Vector3(30, 30, 30);
    const TARGET = is3d ? new THREE.Vector3(0, 3.5, -1) : new THREE.Vector3(0, 0, 0);
    const FIT = is3d ? [new THREE.Vector3(-9, 0, 6.5), new THREE.Vector3(9, 0, 6.5), new THREE.Vector3(9, 0, -5), ...Object.keys(LAYOUT).filter((p) => p !== 'RAM').map(at)] : [iso(-36, 13), iso(21, 13), iso(21, -12), iso(-36, -12)];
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
      let w = b - a + (is3d ? 7 : 1);
      let h = d - c + (is3d ? 4 : 1);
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
        ptag.parentElement && ((ptag as HTMLDivElement).textContent = leg ? leg.data : '');
        (scene.children.find((o) => (o as CSS2DObject).element === ptag) as CSS2DObject | undefined)?.position.copy(mover.pos).setY(mover.pos.y + 0.6);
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
  }, [dark, mode]);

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
