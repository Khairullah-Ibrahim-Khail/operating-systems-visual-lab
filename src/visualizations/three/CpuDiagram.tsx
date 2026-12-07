import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Move, Plus } from 'lucide-react';
import type { SceneState } from '@/simulations/cpu-scheduling/types';
import { processHue } from '../processes/processColors';
import { PALETTES, addLights, ddr5Module, kernelModule, lgaCpu, m2Ssd, makeKit, moduleGlyph, pcbCard, polyline, timerChip, tray } from './hardware';
import { eventColor, type EventKind } from '../eventColors';
import type { MachineRegion } from './CpuMachine3D';
import { roundCorners } from './motion';

export type DiagramRegion = MachineRegion | 'requeue';

export interface DiagramLabels {
  ssd: string;
  ssdSub: string;
  queue: string;
  queueSub: string;
  scheduler: string;
  dispatcher: string;
  handler: string;
  kernelSub: string;
  cpu: string;
  timer: string;
  terminated: string;
  user: string;
  kernel: string;
  idle: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  hint: string;
  head: string;
  tail: string;
  deviceQueue: string;
}

interface Props {
  pids: string[];
  levels: number;
  state: SceneState;
  atDispatcher: string | null;
  loading: boolean;
  quantum: { slice: number; q: number } | null;
  highlight: DiagramRegion[];
  selected: string | null;
  onPcb: (pid: string) => void;
  labels: DiagramLabels;
  animMs: number;
  freeze?: number;
  /** Kind of the current event: active parts are drawn in that event's colour. */
  activeKind: EventKind | null;
  /** Number of CPU cores (1 = the classic single CPU). Each core gets its own runqueue lane. */
  cores?: number;
}

/**
 * Ground position for a point given in *screen* coordinates of the isometric
 * camera (r = right, u = up). Lets the diagram be laid out like a drawing.
 */
const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
/**
 * Horizontal spread of the layout. The panel is much wider than tall, so parts are spaced
 * further apart left-to-right; icon sizes stay the same, only the gaps grow.
 */
const SPREAD_X = 1.4;
const iso = (r: number, u: number, y = 0) => new THREE.Vector3((r * SPREAD_X * S2 - u * S6) / 2, y, (-r * SPREAD_X * S2 - u * S6) / 2);
/** Ground directions that appear as screen-right and screen-up. */
const RIGHT = new THREE.Vector3(1, 0, -1).normalize();
const UP = new THREE.Vector3(-1, 0, -1).normalize();
/** World axes: objects sit square on the isometric grid, so they read as diamonds. */
const AX = new THREE.Vector3(1, 0, 0);
const AZ = new THREE.Vector3(0, 0, 1);

// ---- Layout of the diagram, in screen units ----
const N = {
  ssd: iso(-11, -1),
  queue: iso(-4.5, -1),
  scheduler: iso(-0.5, 4.2),
  dispatcher: iso(1.2, -1),
  cpu: iso(6.6, -1),
  handler: iso(5.2, 4.6),
  timer: iso(11.6, 4.4),
  terminated: iso(12.2, -4.0),
};
const LIFT = 0.55;
const QUEUE_STEP = 2.0;
/** Queue lanes: half length and the head slot (nearest the next stage). */
const LANE_HALF = 3.9;
const HEAD_AT = 3.0;
/** Device queue: processes waiting for the I/O device (the SSD), under it. */
const DEV = iso(-11, -5.6);

/** The queue runs along the world x axis; its head (i = 0) is the end nearest the dispatcher. */
const queueSlot = (lane: number, i: number, lanes = 1, multi = false) =>
  N.queue.clone().add(AX.clone().multiplyScalar(HEAD_AT - i * QUEUE_STEP)).add(AZ.clone().multiplyScalar(laneOffset(lanes, lane, multi))).setY(0.62);
const diskSlot = (i: number) => N.ssd.clone().add(AX.clone().multiplyScalar(((i % 3) - 1) * 1.4)).setY(0.42 + Math.floor(i / 3) * 0.12);
const traySlot = (i: number) => N.terminated.clone().add(AX.clone().multiplyScalar(((i % 3) - 1) * 1.4)).add(AZ.clone().multiplyScalar(-0.5 + Math.floor(i / 3) * 1.0)).setY(0.15 + Math.floor(i / 9) * 0.1);
const waitSlot = (i: number) => DEV.clone().add(AX.clone().multiplyScalar(HEAD_AT - i * QUEUE_STEP)).setY(0.62);
const DISPATCH_TOP = N.dispatcher.clone().setY(0.62);
const CPU_TOP = N.cpu.clone().setY(0.62);

/** Multi-core: the cores sit in one column inside the CPU package, CPU0 at the top, with room for their labels. */
const CORE_R = 7.2;
const coreU = (n: number) => (n === 2 ? -0.4 : -0.9);
const coreGap = (n: number) => (n === 2 ? 2.8 : 1.9);
const corePos = (n: number, i: number) => (n <= 1 ? N.cpu.clone() : iso(CORE_R, coreU(n) + ((n - 1) / 2 - i) * coreGap(n)));
/** Node labels hang 2.3 ground units below their point, which is 2.3/√3 ≈ 1.33 units on screen. */
const LABEL_DROP = 2.3 / Math.sqrt(3);
const coreTop = (n: number, i: number) => corePos(n, i).setY(n <= 1 ? 0.62 : 0.5);
/** Multi-core lanes: CPU0's runqueue is the upper (back) lane, like core 0 at the top of the package. */
const laneOffset = (lanes: number, lane: number, multi: boolean) => (multi ? -(lanes - 1 - lane) * 1.75 : -lane * 1.3);

type Zone = 'disk' | 'queue' | 'dispatcher' | 'cpu' | 'tray' | 'wait';

/** Screen coordinates (R right, u up) of a ground point, and back. Links are routed in these. */
const scr = (p: THREE.Vector3) => ({ R: (p.x - p.z) / S2, u: -(p.x + p.z) / S6 });
const at = (R: number, u: number) => new THREE.Vector3((R * S2 - u * S6) / 2, 0, (-R * S2 - u * S6) / 2);
/** Screen position of a point along a queue lane (offset in world-x units from its centre, `d` towards the front). */
const laneScr = (centre: THREE.Vector3, along: number, d = 0) => scr(centre.clone().add(AX.clone().multiplyScalar(along)).add(AZ.clone().multiplyScalar(d)));
/** Polyline through screen points [R, u]: every segment is horizontal or vertical on screen. */
const path = (...pts: Array<[number, number]>) => pts.map(([R, u]) => at(R, u));

const S = {
  ssd: scr(N.ssd),
  queue: scr(N.queue),
  sched: scr(N.scheduler),
  disp: scr(N.dispatcher),
  cpu: scr(N.cpu),
  handler: scr(N.handler),
  timer: scr(N.timer),
  done: scr(N.terminated),
};
const tail = laneScr(N.queue, -LANE_HALF);
const head = laneScr(N.queue, LANE_HALF);
const waitHead = laneScr(DEV, LANE_HALF);
/** Vertical line that carries returning and woken tasks up to the tail, just left of the lane. */
const JOIN = tail.R - 0.7;
const ROW_RETURN = -4.4; // return path to the ready queue
const ROW_IO = waitHead.u; // path down to the device queue

/** Links between nodes (ground polylines). PCBs travel along them, slightly lifted. */
const LINKS: Record<'load' | 'select' | 'control' | 'dispatch' | 'requeue' | 'irq' | 'handler' | 'exit' | 'block' | 'wake', THREE.Vector3[]> = {
  // Every task that becomes ready joins at the tail: new (load), preempted/expired (requeue), woken (wake).
  load: path([S.ssd.R + 2.2, S.ssd.u], [tail.R - 1.6, S.ssd.u], [tail.R - 1.6, tail.u], [tail.R - 0.2, tail.u]),
  select: path([head.R + 0.2, head.u], [S.disp.R - 2.6, head.u], [S.disp.R - 2.6, S.disp.u], [S.disp.R - 1.35, S.disp.u]),
  control: path([S.sched.R, S.sched.u - 1.0], [S.sched.R, S.sched.u - 2.4], [S.disp.R, S.sched.u - 2.4], [S.disp.R, S.disp.u + 0.95]),
  dispatch: path([S.disp.R + 1.35, S.disp.u], [S.cpu.R - 2.1, S.cpu.u]),
  requeue: path([S.cpu.R + 0.5, S.cpu.u - 1.9], [S.cpu.R + 0.5, ROW_RETURN], [JOIN, ROW_RETURN], [JOIN, tail.u], [tail.R - 0.2, tail.u]),
  irq: path([S.timer.R - 1.3, S.timer.u], [S.cpu.R + 1.0, S.timer.u], [S.cpu.R + 1.0, S.cpu.u + 1.9]),
  handler: path([S.handler.R, S.handler.u - 1.0], [S.handler.R, S.handler.u - 2.2], [S.cpu.R - 0.6, S.handler.u - 2.2], [S.cpu.R - 0.6, S.cpu.u + 1.9]),
  exit: path([S.cpu.R + 2.1, S.cpu.u], [S.done.R, S.cpu.u], [S.done.R, S.done.u + 1.6]),
  block: path([S.cpu.R - 0.5, S.cpu.u - 1.9], [S.cpu.R - 0.5, ROW_IO], [waitHead.R + 0.3, ROW_IO]),
  wake: path([waitHead.R + 0.1, waitHead.u + 1.0], [waitHead.R + 0.1, ROW_RETURN], [JOIN, ROW_RETURN], [JOIN, tail.u], [tail.R - 0.2, tail.u]),
};

const LINK_REGION: Record<keyof typeof LINKS, DiagramRegion> = {
  load: 'admitted',
  select: 'scheduler',
  control: 'scheduler',
  dispatch: 'dispatch',
  requeue: 'requeue',
  irq: 'interrupt',
  handler: 'handler',
  exit: 'exit',
  block: 'io',
  wake: 'wakeup',
};

const lifted = (pts: THREE.Vector3[]) => pts.map((p) => p.clone().setY(LIFT));

function route(from: Zone, to: Zone, a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
  const L = (k: keyof typeof LINKS) => lifted(LINKS[k]);
  if (from === 'disk' && to === 'queue') return [a, ...L('load'), b];
  if (from === 'queue' && to === 'dispatcher') return [a, ...L('select'), b];
  if (from === 'dispatcher' && to === 'cpu') return [a, ...L('dispatch'), b];
  if (from === 'queue' && to === 'cpu') return [a, ...L('select'), ...L('dispatch'), b];
  if (from === 'cpu' && to === 'queue') return [a, ...L('requeue'), b];
  if (from === 'cpu' && to === 'tray') return [a, ...L('exit'), b];
  if (from === 'cpu' && to === 'wait') return [a, ...L('block'), b];
  if (from === 'wait' && to === 'queue') return [a, ...L('wake'), b];
  const mid = a.clone().lerp(b, 0.5).setY(Math.max(a.y, b.y) + 0.6);
  return [a, mid, b];
}

const pathLength = (pts: THREE.Vector3[]) => pts.slice(1).reduce((n, p, i) => n + p.distanceTo(pts[i]), 0);

function cssLabel(cls: string) {
  const el = document.createElement('div');
  el.className = cls;
  el.style.pointerEvents = 'none';
  return new CSS2DObject(el);
}

interface Card {
  group: THREE.Group;
  zone: Zone;
  to: THREE.Vector3;
  path: THREE.Vector3[];
  start: number;
  dur: number;
}

/**
 * Isometric diagram of the scheduling path: separate device icons, generous
 * spacing, dashed links, a short name under each part. PCB cards travel along
 * the links. Pan and zoom only — like a technical illustration.
 */
export function CpuDiagram(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ update: (p: Props) => void; zoom: (f: number) => void; reset: () => void } | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  const pidKey = props.pids.join('|');

  useEffect(() => {
    const el = host.current!;
    const palette = PALETTES[dark ? 'dark' : 'light'];
    const kit = makeKit(palette);
    const accentLine = new THREE.LineBasicMaterial({ color: palette.accent });
    const linkOff = new THREE.LineDashedMaterial({ color: palette.link, dashSize: 0.22, gapSize: 0.16 });
    const linkOn = new THREE.LineDashedMaterial({ color: palette.accent, dashSize: 0.22, gapSize: 0.16 });
    const headOff = new THREE.MeshBasicMaterial({ color: palette.link, side: THREE.DoubleSide });
    const headOn = new THREE.MeshBasicMaterial({ color: palette.accent, side: THREE.DoubleSide });
    const moduleOn = new THREE.MeshLambertMaterial({ color: dark ? '#25386e' : '#d6e2ff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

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
    const TARGET = new THREE.Vector3(0, 0, 0);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableRotate = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };

    const grid = new THREE.GridHelper(120, 120, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);

    const regions = new Map<DiagramRegion, Array<{ obj: THREE.Mesh | THREE.Line; base: THREE.Material; on: THREE.Material }>>();
    const mark = (r: DiagramRegion, obj: THREE.Mesh | THREE.Line, base: THREE.Material, on: THREE.Material) => {
      if (!regions.has(r)) regions.set(r, []);
      regions.get(r)!.push({ obj, base, on });
    };
    const edgesOf = (g: THREE.Object3D, r: DiagramRegion) => {
      g.traverse((o) => {
        if ((o as THREE.LineSegments).isLineSegments) mark(r, o as THREE.LineSegments, kit.line, accentLine);
      });
    };
    const add = (o: THREE.Object3D, at: THREE.Vector3, scale = 1, rotY = 0) => {
      o.position.copy(at);
      o.scale.setScalar(scale);
      o.rotation.y = rotY;
      scene.add(o);
      return o;
    };

    // Node label: bold name + small grey line, under the icon (Protocol Explorer style).
    const nodeLabels = new Map<string, HTMLElement>();
    const nodeLabel = (key: string, at: THREE.Vector3, name: string, sub = '') => {
      const lab = cssLabel('text-center leading-tight whitespace-nowrap');
      lab.position.copy(at.clone().add(UP.clone().multiplyScalar(-2.3))).setY(0);
      lab.element.innerHTML = '';
      const n = document.createElement('div');
      n.style.cssText = 'font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)';
      n.textContent = name;
      const s2 = document.createElement('div');
      s2.style.cssText = 'font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)';
      s2.textContent = sub;
      lab.element.append(n, s2);
      scene.add(lab);
      nodeLabels.set(key, lab.element as HTMLElement);
      return { name: n, sub: s2 };
    };
    const L = latest.current.labels;

    // ---- Nodes ----
    const ssd = add(m2Ssd(kit, 4.6), N.ssd, 0.9);
    edgesOf(ssd, 'new');
    edgesOf(ssd, 'io');
    const ssdLab = nodeLabel('ssd', N.ssd.clone().add(UP.clone().multiplyScalar(-0.7)), L.ssd, L.ssdSub);
    // Device queue lane under the SSD
    {
      const w = LANE_HALF * 2;
      const d = 1.1;
      const corners = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
        [-w / 2, -d / 2],
      ].map(([a, b]) => DEV.clone().add(AX.clone().multiplyScalar(a)).add(AZ.clone().multiplyScalar(b)).setY(0.58));
      const lane = polyline(corners, new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.16, gapSize: 0.1 }));
      scene.add(lane);
      mark('wait', lane, lane.material as THREE.Material, linkOn);
      nodeLabel('wait', DEV.clone().add(UP.clone().multiplyScalar(0.6)), L.deviceQueue, '');
    }

    // Ready queue: a tray (the queue in kernel memory) over a RAM module.
    const levels = latest.current.levels;
    // The RAM stick lies flat under the queue tray, so the PCB cards on top stay visible.
    const ram = add(ddr5Module(kit, 4.6), N.queue.clone().add(AZ.clone().multiplyScalar(-0.5)).setY(0.18), 0.7, Math.PI / 2);
    ram.rotation.z = Math.PI / 2;
    edgesOf(ram, 'ready');
    const nCores = Math.max(1, latest.current.cores ?? 1);
    const multi = nCores > 1;
    for (let lane = 0; lane < levels; lane++) {
      const center = N.queue.clone().add(AZ.clone().multiplyScalar(laneOffset(levels, lane, multi)));
      const w = LANE_HALF * 2;
      const d = 1.1;
      const corners = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
        [-w / 2, -d / 2],
      ].map(([a, b]) => center.clone().add(AX.clone().multiplyScalar(a)).add(AZ.clone().multiplyScalar(b)).setY(0.58));
      const laneLine = polyline(corners, new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.16, gapSize: 0.1 }));
      scene.add(laneLine);
      mark('ready', laneLine, laneLine.material as THREE.Material, linkOn);
      if (multi) {
        // Which CPU this runqueue belongs to, at the tail end of the lane.
        const tag = cssLabel('font-mono text-[10px] font-bold whitespace-nowrap');
        tag.element.textContent = `CPU${lane}`;
        (tag.element as HTMLElement).style.color = 'var(--ink-soft)';
        tag.position.copy(center.clone().add(AX.clone().multiplyScalar(-LANE_HALF - 0.6))).setY(0.6);
        scene.add(tag);
      }
    }
    const markerCls = 'font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-soft)] whitespace-nowrap';
    const headTag = cssLabel(markerCls);
    headTag.element.textContent = `${L.head} ▸`;
    // Head/tail tags sit past the two ends of the lane, clear of the card names above the cards.
    const back = AZ.clone().multiplyScalar(-0.4);
    headTag.position.copy(N.queue.clone().add(AX.clone().multiplyScalar(LANE_HALF + 0.6)).add(AZ.clone().multiplyScalar(-1.5))).setY(0.6);
    const tailTag = cssLabel(markerCls);
    tailTag.element.textContent = `▸ ${L.tail}`;
    tailTag.position.copy(N.queue.clone().add(AX.clone().multiplyScalar(-LANE_HALF - 1.6)).add(back)).setY(0.6);
    scene.add(headTag);
    if (!multi) scene.add(tailTag);
    const queueLab = nodeLabel('queue', N.queue.clone().add(UP.clone().multiplyScalar(-0.4)), L.queue, L.queueSub);

    const moduleNode = (key: 'scheduler' | 'dispatcher' | 'handler', at: THREE.Vector3, name: string) => {
      const g = add(kernelModule(kit, 1.8, 1.8), at, 1);
      edgesOf(g, key);
      mark(key, g.children[0] as THREE.Mesh, kit.fill, moduleOn);
      const glyph = moduleGlyph(key, 1.25, 0.226, kit.line);
      g.add(glyph);
      glyph.traverse((o) => {
        if ((o as THREE.Line).isLine) mark(key, o as THREE.Line, kit.line, accentLine);
      });
      return nodeLabel(key, at, name, L.kernelSub);
    };
    moduleNode('scheduler', N.scheduler, L.scheduler);
    moduleNode('dispatcher', N.dispatcher, L.dispatcher);
    moduleNode('handler', N.handler, L.handler);

    const coreLabs: HTMLElement[] = [];
    if (!multi) {
      const cpu = add(lgaCpu(kit), N.cpu, 0.85);
      edgesOf(cpu, 'cpu');
    } else {
      // One package, several cores: each core runs its own task and its own copy of the scheduler code.
      const pkgR = 1.35;
      const pkgU = ((nCores - 1) / 2) * coreGap(nCores) + 1.05;
      const pts = [
        [-pkgR, pkgU],
        [pkgR, pkgU],
        [pkgR, -pkgU],
        [-pkgR, -pkgU],
        [-pkgR, pkgU],
      ].map(([r, u]) => iso(CORE_R + r / SPREAD_X, coreU(nCores) + u, 0.05));
      const pkg = polyline(pts, new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.2, gapSize: 0.12 }));
      scene.add(pkg);
      for (let i = 0; i < nCores; i++) {
        const core = add(lgaCpu(kit), corePos(nCores, i), nCores === 2 ? 0.5 : 0.42);
        edgesOf(core, `cpu${i}` as DiagramRegion);
        // The core's name and mode sit to its right (the task's own name is on its card).
        const left = false;
        const tag = cssLabel('leading-tight whitespace-nowrap');
        tag.center.set(left ? 1 : 0, 0.5);
        tag.position.copy(corePos(nCores, i).add(RIGHT.clone().multiplyScalar(left ? -1.25 : 1.25))).setY(0);
        const el2 = tag.element as HTMLElement;
        // Set single properties: replacing the whole style would drop the renderer's position:absolute.
        Object.assign(el2.style, { fontFamily: 'var(--font-tech)', fontSize: '10.5px', lineHeight: '1.15', textAlign: left ? 'right' : 'left' });
        scene.add(tag);
        coreLabs.push(el2);
      }
    }
    // Multi-core: the package's name goes just below the package outline.
    const pkgBottom = coreU(nCores) - (((nCores - 1) / 2) * coreGap(nCores) + 1.05);
    const cpuLab = nodeLabel('cpu', multi ? iso(CORE_R, pkgBottom - 0.35 + LABEL_DROP) : N.cpu.clone().add(UP.clone().multiplyScalar(-0.6)), multi ? `${L.cpu} · ${nCores} cores` : L.cpu, '');

    const timer = add(timerChip(kit), N.timer, 1.2);
    edgesOf(timer, 'timer');
    const timerLab = nodeLabel('timer', N.timer, L.timer, '');

    const done = add(tray(kit, 4.6, 2.6), N.terminated, 1);
    done.traverse((o) => {
      if ((o as THREE.Line).isLine) {
        const line = o as THREE.Line;
        const m = new THREE.LineDashedMaterial({ color: palette.line, dashSize: 0.18, gapSize: 0.12 });
        line.material = m;
        line.computeLineDistances();
        mark('terminated', line, m, linkOn);
      }
    });
    nodeLabel('terminated', N.terminated.clone().add(UP.clone().multiplyScalar(-0.3)), L.terminated, '');

    // ---- Links ----
    for (const [key, pts] of Object.entries(LINKS) as Array<[keyof typeof LINKS, THREE.Vector3[]]>) {
      const ground = pts.map((p) => p.clone().setY(0.04));
      const line = polyline(ground, linkOff);
      scene.add(line);
      mark(LINK_REGION[key], line, linkOff, linkOn);
      // Arrowhead at the end of the link
      const end = ground[ground.length - 1];
      const prev = ground[ground.length - 2];
      const dir = end.clone().sub(prev).normalize();
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.2, 0, -0.42), new THREE.Vector3(0.2, 0, -0.42)]);
      geo.setIndex([0, 1, 2]);
      const head = new THREE.Mesh(geo, headOff);
      head.position.copy(end);
      head.rotation.y = Math.atan2(dir.x, dir.z);
      scene.add(head);
      mark(LINK_REGION[key], head, headOff, headOn);
    }

    // Queue next-pointers
    const links = new THREE.Group();
    scene.add(links);

    // ---- PCB cards ----
    const cards = new Map<string, Card>();
    latest.current.pids.forEach((pid, i) => {
      const g = pcbCard(kit, new THREE.Color().setHSL(processHue(i) / 360, 0.58, 0.7));
      const lab = cssLabel('font-mono text-[11px] font-bold whitespace-nowrap');
      lab.element.textContent = pid;
      (lab.element as HTMLElement).style.color = 'var(--text)';
      lab.position.set(0, 0.35, 0);
      g.add(lab);
      g.userData.pid = pid;
      g.position.copy(diskSlot(i));
      scene.add(g);
      cards.set(pid, { group: g, zone: 'disk', to: g.position.clone(), path: [g.position.clone()], start: 0, dur: 1 });
    });

    // ---- Camera fit ----
    const FIT = [N.ssd, N.queue, N.scheduler, N.dispatcher, N.cpu, N.handler, N.timer, N.terminated, DEV, iso(5.6, -7.6), iso(-6.4, -7.6)].flatMap((p) => [
      p.clone().add(RIGHT.clone().multiplyScalar(-3.2)),
      p.clone().add(RIGHT.clone().multiplyScalar(3.2)),
      p.clone().add(UP.clone().multiplyScalar(1.8)),
      p.clone().add(UP.clone().multiplyScalar(-3.3)),
    ]);
    const fit = () => {
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      let [minR, maxR, minU, maxU] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of FIT) {
        const d = p.clone().sub(camera.position);
        minR = Math.min(minR, d.dot(right));
        maxR = Math.max(maxR, d.dot(right));
        minU = Math.min(minU, d.dot(upv));
        maxU = Math.max(maxU, d.dot(upv));
      }
      let w = maxR - minR;
      let h = maxU - minU;
      const aspect = el.clientWidth / Math.max(1, el.clientHeight);
      if (w / h < aspect) w = h * aspect;
      else h = w / aspect;
      const cr = (minR + maxR) / 2;
      const cu = (minU + maxU) / 2;
      Object.assign(camera, { left: cr - w / 2, right: cr + w / 2, top: cu + h / 2, bottom: cu - h / 2 });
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

    let dirty = true;
    let size = '';
    const resize = () => {
      size = `${el.clientWidth}x${el.clientHeight}`;
      renderer.setSize(el.clientWidth, el.clientHeight);
      labelRenderer.setSize(el.clientWidth, el.clientHeight);
      fit();
      dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // ---- Animation ----
    const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const along = (pts: THREE.Vector3[], u: number) => {
      const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
      let d = THREE.MathUtils.clamp(u, 0, 1) * lens.reduce((a, b) => a + b, 0);
      for (let i = 0; i < lens.length; i++) {
        if (d <= lens[i]) return pts[i].clone().lerp(pts[i + 1], lens[i] ? d / lens[i] : 0);
        d -= lens[i];
      }
      return pts[pts.length - 1].clone();
    };
    const placeCards = () => {
      const now = performance.now();
      let moving = false;
      for (const [pid, c] of cards) {
        const fz = latest.current.freeze;
        const k = fz !== undefined ? fz : THREE.MathUtils.clamp((now - c.start) / c.dur, 0, 1);
        const m = k < 1 && c.path.length > 1;
        moving ||= m;
        c.group.position.copy(c.path.length > 1 ? along(c.path, ease(k)) : c.to);
        (c.group.children[0].userData.edges as THREE.LineSegments).material = m || pid === latest.current.selected ? accentLine : kit.line;
      }
      return moving;
    };
    const draw = () => {
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      // Also catch size changes the observer can miss, so the drawing and its labels never drift apart.
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      if (controls.update()) dirty = true;
      const moving = placeCards() && latest.current.freeze === undefined;
      if (moving || dirty) {
        draw();
        dirty = false;
      }
    };
    raf = requestAnimationFrame(loop);
    controls.addEventListener('change', () => (dirty = true));

    // ---- Picking ----
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      let o: THREE.Object3D | null = ray.intersectObjects([...cards.values()].map((c) => c.group), true)[0]?.object ?? null;
      while (o && !o.userData.pid) o = o.parent;
      if (o) latest.current.onPcb(o.userData.pid);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    // ---- Per-step update ----
    const update = (p: Props) => {
      const s = p.state;
      const now = performance.now();
      const target = new Map<string, [Zone, THREE.Vector3]>();
      s.pending.forEach((pid, i) => target.set(pid, ['disk', diskSlot(i)]));
      const nC = Math.max(1, p.cores ?? 1);
      const mc = nC > 1;
      const lanes = s.readyQueues.length;
      s.readyQueues.forEach((q, lane) => q.forEach((pid, i) => target.set(pid, ['queue', queueSlot(lane, i, lanes, mc)])));
      s.completed.forEach((pid, i) => target.set(pid, ['tray', traySlot(i)]));
      (s.deviceQueue ?? []).forEach((pid, i) => target.set(pid, ['wait', waitSlot(i)]));
      if (p.atDispatcher) target.set(p.atDispatcher, ['dispatcher', DISPATCH_TOP.clone()]);
      if (mc && s.cores) s.cores.forEach((c, i) => c.pid && target.set(c.pid, ['cpu', coreTop(nC, i)]));
      else if (s.cpu.pid) target.set(s.cpu.pid, ['cpu', CPU_TOP.clone()]);
      for (const [pid, c] of cards) {
        const dest = target.get(pid);
        if (!dest) continue;
        const [zone, to] = dest;
        if (!to.equals(c.to)) {
          c.path = roundCorners(route(c.zone, zone, c.group.position.clone(), to), 0.3);
          c.dur = Math.min(p.animMs, Math.max(450, pathLength(c.path) * 75));
          c.zone = zone;
          c.to = to;
          c.start = now;
        }
      }
      links.clear();
      s.readyQueues.forEach((q, lane) => {
        for (let i = 0; i + 1 < q.length; i++) {
          const a = queueSlot(lane, i, lanes, mc).add(AX.clone().multiplyScalar(-0.63));
          const b = queueSlot(lane, i + 1, lanes, mc).add(AX.clone().multiplyScalar(0.63));
          links.add(polyline([a.setY(0.66), b.setY(0.66)], kit.line));
        }
      });
      // Active parts take the colour of the current event (same colours as the event flow).
      const active = p.activeKind ? eventColor(p.activeKind, dark) : palette.accent;
      for (const m of [accentLine, linkOn, headOn]) m.color.set(active);
      moduleOn.color.set(active).lerp(new THREE.Color(palette.bg), dark ? 0.55 : 0.78);
      const lit = new Set<THREE.Object3D>();
      const hl: string[] = [...p.highlight];
      if (mc && hl.includes('cpu')) hl.push(`cpu${s.cpuIndex ?? 0}`);
      for (const [region, items] of regions) if (hl.includes(region)) items.forEach((it) => lit.add(it.obj));
      for (const items of regions.values()) for (const it of items) it.obj.material = lit.has(it.obj) ? it.on : it.base;
      // Device I/O only when the scene models it (a recorded trace's sleepers may wait for anything).
      const head0 = s.deviceQueue?.[0];
      const served = head0 !== undefined && s.ioRemaining[head0] !== undefined ? head0 : undefined;
      ssdLab.sub.textContent = served ? `I/O · ${served} (${s.ioRemaining[served]})` : p.labels.ssdSub;
      ssdLab.sub.style.color = served ? eventColor('io', dark) : 'var(--ink-soft)';
      for (const [key, elx] of nodeLabels) {
        const on = p.highlight.includes(key as DiagramRegion) || (key === 'ssd' && p.highlight.includes('new')) || (key === 'queue' && p.highlight.includes('ready'));
        (elx.firstChild as HTMLElement).style.color = on ? active : 'var(--ink)';
      }
      const mode = s.cpu.mode;
      if (mc && s.cores) {
        cpuLab.sub.textContent = '';
        s.cores.forEach((c, i) => {
          const elx = coreLabs[i];
          if (!elx) return;
          const on = i === (s.cpuIndex ?? 0) && p.highlight.includes('cpu');
          const what = c.mode === 'user' ? p.labels.user : c.mode === 'kernel' ? p.labels.kernel : p.labels.idle;
          const name = document.createElement('div');
          name.style.cssText = `font-weight:700;color:${on ? active : 'var(--ink)'}`;
          name.textContent = `CPU${i}`;
          const sub = document.createElement('div');
          sub.style.color = on ? active : 'var(--ink-soft)';
          sub.textContent = what;
          elx.replaceChildren(name, sub);
        });
      } else {
        cpuLab.sub.textContent = mode === 'user' ? `${p.labels.user} · ${s.cpu.pid}` : mode === 'kernel' ? p.labels.kernel : p.labels.idle;
        cpuLab.sub.style.color = p.highlight.includes('cpu') ? active : 'var(--ink-soft)';
      }
      timerLab.sub.textContent = p.quantum ? `${p.quantum.slice} / ${p.quantum.q}` : '—';
      void queueLab;
      dirty = true;
      placeCards();
      draw();
    };

    api.current = {
      update,
      zoom: (f) => {
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom);
        camera.updateProjectionMatrix();
        dirty = true;
      },
      reset: () => {
        home();
        dirty = true;
      },
    };
    renderer.setSize(el.clientWidth, el.clientHeight);
    labelRenderer.setSize(el.clientWidth, el.clientHeight);
    home();
    update(latest.current);
    for (const c of cards.values()) {
      c.path = [c.to.clone()];
      c.group.position.copy(c.to);
    }
    draw();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labelRenderer.domElement);
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, pidKey, props.levels, props.cores]);

  useEffect(() => {
    api.current?.update(props);
  });

  const btn = 'grid h-8 w-8 place-items-center border border-border bg-surface text-muted hover:text-text';
  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden" role="img" aria-label={props.labels.hint}>
      <div ref={host} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      <div className="absolute bottom-3 end-3 flex flex-col">
        <button className={btn} onClick={() => api.current?.zoom(1.25)} aria-label={props.labels.zoomIn} title={props.labels.zoomIn}>
          <Plus size={15} />
        </button>
        <button className={`${btn} border-t-0`} onClick={() => api.current?.zoom(0.8)} aria-label={props.labels.zoomOut} title={props.labels.zoomOut}>
          <Minus size={15} />
        </button>
        <button className={`${btn} border-t-0`} onClick={() => api.current?.reset()} aria-label={props.labels.resetView} title={props.labels.resetView}>
          <Maximize2 size={14} />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-3 start-3 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
        <Move size={12} aria-hidden /> {props.labels.hint}
      </div>
    </div>
  );
}
