import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Maximize2, Minus, Move, Plus } from 'lucide-react';
import type { SceneState } from '@/simulations/cpu-scheduling/types';
import { processHue } from '../processes/processColors';
import { eventColor, type EventKind } from '../eventColors';
import {
  PALETTES,
  addLights,
  apicChip,
  box,
  copperTrace,
  ddr5Module,
  kernelModule,
  lgaCpu,
  m2Ssd,
  makeKit,
  moduleGlyph,
  motherboard,
  pcbCard,
  polyline,
  timerChip,
  tray,
} from './hardware';

export type MachineRegion =
  | 'new'
  | 'timer'
  | 'ready'
  | 'scheduler'
  | 'dispatcher'
  | 'handler'
  | 'cpu'
  | 'terminated'
  | 'admitted'
  | 'dispatch'
  | 'interrupt'
  | 'exit'
  | 'io'
  | 'wait'
  | 'wakeup';

export interface MachineLabels {
  disk: string;
  ram: string;
  cpu: string;
  timer: string;
  terminated: string;
  readyQueue: string;
  dispatcher: string;
  scheduler: string;
  handler: string;
  apic: string;
  kernelSpace: string;
  selects: string;
  waitQueue: string;
  head: string;
  user: string;
  kernel: string;
  idle: string;
  loading: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  hint: string;
  hintTop: string;
}

interface Props {
  pids: string[];
  levels: number;
  state: SceneState;
  /** PCB held by the dispatcher at this step (scheduler decision). */
  atDispatcher: string | null;
  /** Context being loaded (context switch in progress). */
  loading: boolean;
  quantum: { slice: number; q: number } | null;
  /** What the CPU registers hold right now (shown under the CPU). */
  context: string;
  highlight: MachineRegion[];
  selected: string | null;
  onPcb: (pid: string) => void;
  labels: MachineLabels;
  arrivals: Record<string, number>;
  /** Longest a PCB move may take (ms), so moves finish before the next step. */
  animMs: number;
  /** Hold every move at this progress (0–1). Used to inspect motion frame by frame. */
  freeze?: number;
  /** `3d`: rotatable perspective of the board. `top`: the same board seen from above (2D). */
  view: '3d' | 'top';
  /** What each kernel module is doing at this step (shown under its name). */
  notes: Partial<Record<'scheduler' | 'dispatcher' | 'handler', string>>;
  /** Kind of the current event: active parts are drawn in that event's colour. */
  activeKind: EventKind | null;
  /** Number of CPU cores on the package (1 = single core). Each core has its own runqueue lane. */
  cores?: number;
}

/** True when the browser can create a WebGL context. */
let webglSupport: boolean | undefined;
/**
 * Whether this browser can draw WebGL. Checked once: every check opens a WebGL context, and a
 * browser keeps only about 16 alive, dropping the oldest. Calling this on every render while a lab
 * plays used to drop the 3D machine's own context, leaving a blank or black stage.
 */
export function canUseWebGL(): boolean {
  if (typeof window === 'undefined' || /jsdom/i.test(navigator.userAgent)) return false;
  if (webglSupport !== undefined) return webglSupport;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    webglSupport = !!gl;
    // Give the test context back at once.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

// ---- Layout (world units; y is up). Components keep their size; the board gives them room. ----
/** The board covers the parts involved, with a clean margin (no decorative parts). */
const BOARD = { w: 24.6, d: 11.6, cx: 0.4, cz: 2.15 };
/** Program storage: an NVMe M.2 SSD on the board (programs are loaded from it into RAM). */
const DISK = new THREE.Vector3(-8.6, 0.18, 4.6);
const RAM_X = [-3.0, -2.4, -1.8, -1.2];
const RAM_Z = 0.8;
const CPU_P = new THREE.Vector3(7.4, 0.18, -1.0);
const TIMER = new THREE.Vector3(10.6, 0.18, 3.6);
const APIC = new THREE.Vector3(9.4, 0.18, 3.6);
const TRAY = new THREE.Vector3(5.6, 0, 5.7);
/** Height of the kernel-space layer drawn above the RAM. */
const MEM_Y = 3.6;
/** PCBs travel just above the copper they follow. */
const BUS_Y = 0.62;
/** The memory bus runs along x from the RAM to the CPU socket, on the CPU's centre line. */
const BUS_Z = CPU_P.z;
/** Kernel modules sit in a column of kernel space, right above the memory bus. */
const KX = 1.6;
const DISPATCH = new THREE.Vector3(KX, MEM_Y + 0.26, BUS_Z);
const SCHED = new THREE.Vector3(KX, MEM_Y, BUS_Z + 2.0);
const HANDLER = new THREE.Vector3(KX, MEM_Y, BUS_Z + 4.0);
/** Where a context goes down to / comes up from the memory bus (under the dispatcher). */
const BUS_IN = new THREE.Vector3(KX, BUS_Y, BUS_Z);
const CPU_IN = new THREE.Vector3(CPU_P.x - 2.0, BUS_Y, BUS_Z);
/** Where the I/O path from the SSD rises into kernel memory. */
const IO_X = RAM_X[0] - 0.55;
const EXIT_X = CPU_P.x - 0.8;
const IRQ_X = CPU_P.x + 1.2;
const CARD_STEP = 1.35;
const QUEUE_Z0 = -1.6;
const LANE_X = (lane: number) => RAM_X[0] + 0.3 + lane * 1.7;
/** I/O wait queue: a kernel list of processes blocked on the device, left of the ready queue. */
const WAIT_X = RAM_X[0] - 2.2;

export const MACHINE_POINTS = { DISPATCH, BUS_IN, CPU_IN, MEM_Y, BUS_Y };

/** Queue runs along the RAM sticks: the head (i = 0) is at the back, next to the memory bus. */
const queueSlot = (lane: number, i: number) => new THREE.Vector3(LANE_X(lane) + Math.floor(i / 8) * 0.25, MEM_Y + Math.floor(i / 8) * 0.12, QUEUE_Z0 + (i % 8) * CARD_STEP);
const waitSlot = (i: number) => new THREE.Vector3(WAIT_X, MEM_Y + Math.floor(i / 8) * 0.12, QUEUE_Z0 + (i % 8) * CARD_STEP);
const diskSlot = (i: number) => new THREE.Vector3(DISK.x - 1.45 + (i % 3) * 1.45, DISK.y + 0.3 + Math.floor(i / 3) * 0.12, DISK.z + Math.floor(i / 3) * 0.06);
const traySlot = (i: number) => new THREE.Vector3(TRAY.x - 2.0 + (i % 4) * 1.35, 0.2 + Math.floor(i / 8) * 0.12, TRAY.z - 0.5 + (Math.floor(i / 4) % 2) * 0.95);
const CPU_TOP = new THREE.Vector3(CPU_P.x, CPU_P.y + 0.5, CPU_P.z);

function label(text: string, cls: string) {
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  el.style.pointerEvents = 'none';
  return new CSS2DObject(el);
}

const DEVICE_LABEL = 'font-mono text-[10px] [.osvl-top_&]:text-[12px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)] bg-[var(--surface)]/85 px-1 whitespace-nowrap';
const MODULE_LABEL = 'font-mono text-[10px] [.osvl-top_&]:text-[12px] font-bold uppercase tracking-[0.12em] whitespace-nowrap px-1';

export type Zone = 'disk' | 'queue' | 'dispatcher' | 'cpu' | 'tray' | 'wait';

interface Card {
  group: THREE.Group;
  label: CSS2DObject;
  zone: Zone;
  to: THREE.Vector3;
  /** Waypoints of the current move (follows the real hardware path). */
  path: THREE.Vector3[];
  start: number;
  dur: number;
  /** Cards shrink slightly to fit on one core of a multi-core package. */
  scaleFrom?: number;
  scaleTo?: number;
}

/** Where core i sits on the package (2 cores side by side, 4 in a 2×2 grid). */
const coreOffset = (n: number, i: number) => (n === 2 ? { x: i === 0 ? -0.55 : 0.55, z: 0 } : { x: i % 2 ? 0.55 : -0.55, z: i < 2 ? -0.52 : 0.52 });
/** Multi-core: CPU0's runqueue is next to the kernel modules; higher CPUs further left. */
const MULTI_LANE_X0 = -0.6;
const MULTI_LANE_STEP = 1.45;

const up = (v: THREE.Vector3, h: number) => v.clone().setY(v.y + h);

/**
 * Route a PCB takes between two places. Every leg follows a line drawn in the
 * scene: the PCIe lanes from the SSD, the rise into kernel space, the move to
 * the dispatcher, down onto the memory bus, along it into the CPU socket, and
 * the exit path.
 */
export function route(from: Zone, to: Zone, a: THREE.Vector3, b: THREE.Vector3, waitX = WAIT_X): THREE.Vector3[] {
  const memHop = MEM_Y + 0.55;
  // Along the drawn selection path: queue head → dispatcher, just above kernel space.
  const toDispatcher = [up(a, 0.3), new THREE.Vector3(KX - 0.85, MEM_Y + 0.3, BUS_Z), new THREE.Vector3(KX, memHop, BUS_Z)];
  const ontoCpu = [BUS_IN.clone(), CPU_IN.clone(), up(CPU_TOP, 0.35)];
  const offCpu = [a, up(a, 0.35), CPU_IN.clone(), BUS_IN.clone(), new THREE.Vector3(KX, memHop, BUS_Z)];

  if (from === 'disk' && to === 'queue')
    return [a, up(a, 0.4), new THREE.Vector3(DISK.x + 2.4, BUS_Y, DISK.z), new THREE.Vector3(IO_X, BUS_Y, DISK.z), new THREE.Vector3(IO_X, memHop, DISK.z), new THREE.Vector3(b.x, memHop, b.z), b];
  if (from === 'queue' && to === 'dispatcher') return [a, ...toDispatcher, b];
  if (from === 'queue' && to === 'cpu') return [a, ...toDispatcher, ...ontoCpu, b];
  if (from === 'dispatcher' && to === 'cpu') return [a, ...ontoCpu, b];
  if (from === 'cpu' && to === 'queue') return [...offCpu, new THREE.Vector3(b.x, memHop, BUS_Z), new THREE.Vector3(b.x, memHop, b.z), b];
  if (from === 'cpu' && to === 'wait') return [...offCpu, new THREE.Vector3(waitX, memHop, BUS_Z), new THREE.Vector3(waitX, memHop, b.z), b];
  if (from === 'wait' && to === 'queue') return [a, up(a, 0.3), new THREE.Vector3(b.x, MEM_Y + 0.3, a.z), new THREE.Vector3(b.x, MEM_Y + 0.3, b.z), b];
  if (from === 'cpu' && to === 'tray') return [a, up(a, 0.35), new THREE.Vector3(EXIT_X, BUS_Y, CPU_P.z + 1.85), new THREE.Vector3(EXIT_X, BUS_Y, TRAY.z - 1.3), up(b, 0.3), b];
  const mid = a.clone().lerp(b, 0.5);
  return [a, up(mid, Math.min(0.8, a.distanceTo(b) * 0.2)), b];
}

const pathLength = (pts: THREE.Vector3[]) => pts.slice(1).reduce((n, p, i) => n + p.distanceTo(pts[i]), 0);

/**
 * Interactive 3D model of the machine running the scheduler. Hardware buses
 * are copper traces; software paths (kernel space ↔ RAM, exit) are dashed.
 * The kernel modules light up when they act. Every PCB move follows a line.
 */
export function CpuMachine3D(props: Props) {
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
    const nCores = Math.max(1, latest.current.cores ?? 1);
    const multi = nCores > 1;
    // Lane positions depend on the number of lanes; set when kernel space is built.
    let laneXRef: (lane: number) => number = LANE_X;
    let waitXRef = WAIT_X;
    const qSlot = (lane: number, i: number) => queueSlot(lane, i).setX(laneXRef(lane) + Math.floor(i / 8) * 0.25);
    const wSlot = (i: number) => waitSlot(i).setX(waitXRef);
    const coreTop = (i: number) => new THREE.Vector3(CPU_P.x + coreOffset(nCores, i).x, CPU_TOP.y - 0.05, CPU_P.z + coreOffset(nCores, i).z);
    const top = latest.current.view === 'top';
    const palette = PALETTES[dark ? 'dark' : 'light'];
    const kit = makeKit(palette);
    const accentLine = new THREE.LineBasicMaterial({ color: palette.accent });
    const busMat = new THREE.MeshBasicMaterial({ color: palette.link, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const busOn = new THREE.MeshBasicMaterial({ color: palette.accent, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const dashed = (color: string, dash = 0.2, gap = 0.12) => new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: gap });
    const softDash = dashed(palette.link, 0.14, 0.1);
    const softDashOn = dashed(palette.accent, 0.14, 0.1);
    const strongDash = dashed(palette.line);
    const strongDashOn = dashed(palette.accent);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(palette.bg);
    el.appendChild(renderer.domElement);
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.inset = '0';
    labelRenderer.domElement.style.pointerEvents = 'none';
    el.appendChild(labelRenderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 400);
    const TARGET = new THREE.Vector3(BOARD.cx, top ? 0 : 1.2, BOARD.cz);
    const HOME = top ? new THREE.Vector3(BOARD.cx, 60, BOARD.cz + 0.0001) : new THREE.Vector3(BOARD.cx + 12, 19, BOARD.cz + 25);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    if (top) {
      // 2D: the same board seen from above — pan and zoom, no rotation.
      controls.enableRotate = false;
      controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    } else {
      // Left-drag rotates, right-drag moves, wheel zooms.
      controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
      controls.rotateSpeed = 0.7;
      controls.minPolarAngle = 0.2;
      controls.maxPolarAngle = 1.4;
    }

    const grid = new THREE.GridHelper(80, 80, palette.grid, palette.grid);
    grid.position.y = -0.01;
    scene.add(grid);
    addLights(scene);

    // Region → objects with their normal and active look.
    const regions = new Map<MachineRegion, Array<{ obj: THREE.Mesh | THREE.Line; base: THREE.Material; on: THREE.Material }>>();
    const mark = (region: MachineRegion, obj: THREE.Mesh | THREE.Line, base: THREE.Material, on: THREE.Material) => {
      if (!regions.has(region)) regions.set(region, []);
      regions.get(region)!.push({ obj, base, on });
    };
    const markEdges = (region: MachineRegion, group: THREE.Object3D) => {
      const e = group.userData.edges as THREE.LineSegments | undefined;
      if (e) mark(region, e, kit.line, accentLine);
    };
    const L = latest.current.labels;
    const place = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.position.set(x, y, z);
      scene.add(o);
      return o;
    };
    const tag = (text: string, cls: string, x: number, y: number, z: number) => place(label(text, cls), x, y, z) as CSS2DObject;

    // ---- Board ----
    place(motherboard(kit, BOARD.w, BOARD.d), BOARD.cx, 0, BOARD.cz);

    // ---- Parts involved in scheduling ----
    const ssd = place(m2Ssd(kit, 4.6), DISK.x, DISK.y, DISK.z);
    markEdges('new', ssd.children[1]);
    markEdges('io', ssd.children[1]);
    const ioBusy = tag('', 'font-mono text-[10px] font-bold uppercase tracking-[0.1em] whitespace-nowrap px-1', DISK.x, 1.0, DISK.z - 0.9);
    tag(L.disk, DEVICE_LABEL, DISK.x, 0.5, DISK.z + 1.15);

    for (const x of RAM_X) place(ddr5Module(kit, 4.6), x, 0.18, RAM_Z);
    tag(L.ram, DEVICE_LABEL, RAM_X[0] - 1.6, 0.4, RAM_Z + 0.4);

    const chip = place(lgaCpu(kit), CPU_P.x, CPU_P.y, CPU_P.z);
    [chip.children[0], chip.children[2], chip.children[3]].forEach((c) => markEdges(multi ? ('package' as MachineRegion) : 'cpu', c));
    tag(multi ? `${L.cpu} · ${nCores} cores` : L.cpu, DEVICE_LABEL, CPU_P.x + 1.3, 0.4, CPU_P.z + 2.25);
    // Multi-core: the cores are areas of one die under the heat spreader; each runs one task.
    const coreTags: HTMLElement[] = [];
    if (multi) {
      for (let i = 0; i < nCores; i++) {
        const o = coreOffset(nCores, i);
        const [w, d] = nCores === 2 ? [0.98, 1.9] : [0.98, 0.94];
        const tile = place(box(kit, w, 0.04, d), CPU_P.x + o.x, CPU_P.y + 0.38, CPU_P.z + o.z);
        markEdges(`cpu${i}` as MachineRegion, tile);
      }
      // One status block in the free board space right of the CPU: one line per core.
      const status = tag('', 'font-mono text-[10.5px] leading-snug whitespace-nowrap', CPU_P.x + 2.6, 0.3, CPU_P.z - 1.9);
      status.center.set(0, 0.5);
      coreTags.push(status.element as HTMLElement);
    }
    const modeLabel = tag('', 'font-mono text-[11px] font-bold px-1.5 py-0.5 border whitespace-nowrap', CPU_P.x, 2.25, CPU_P.z);
    // Multi-core: the status block replaces the single-CPU mode badge (the label renderer controls display).
    if (multi) modeLabel.visible = false;

    const tmr = place(timerChip(kit), TIMER.x, TIMER.y, TIMER.z);
    markEdges('timer', tmr.children[0]);
    const timerLabel = tag('', DEVICE_LABEL, TIMER.x + 0.4, 0.9, TIMER.z + 1.1);
    const apic = place(apicChip(kit), APIC.x, APIC.y, APIC.z);
    markEdges('interrupt', apic.children[0]);
    tag(L.apic, DEVICE_LABEL, APIC.x, 0.7, APIC.z - 0.8);

    const exitTray = place(tray(kit, 5.6, 2.4), TRAY.x, TRAY.y, TRAY.z);
    const trayLine = exitTray.children[0] as THREE.Line;
    trayLine.material = strongDash;
    trayLine.computeLineDistances();
    mark('terminated', trayLine, strongDash, strongDashOn);
    tag(L.terminated, DEVICE_LABEL, TRAY.x, 0.3, TRAY.z + 1.6);

    // ---- Hardware buses: copper bundles ----
    const bus = (region: MachineRegion, pts: Array<[number, number]>, width = 0.055) => {
      for (const m of copperTrace(pts.map(([x, z]) => new THREE.Vector3(x, 0.188, z)), width, busMat)) {
        scene.add(m);
        mark(region, m, busMat, busOn);
      }
    };
    for (let i = 0; i < 6; i++) {
      const dz = (i - 2.5) * 0.14;
      bus('dispatch', [[RAM_X[3] + 0.25, BUS_Z + dz], [CPU_IN.x + 0.3, BUS_Z + dz]]);
    }
    for (let i = 0; i < 4; i++) {
      const dz = (i - 1.5) * 0.14;
      bus('admitted', [[DISK.x + 2.35, DISK.z + dz], [IO_X + 0.25 - i * 0.14, DISK.z + dz], [IO_X + 0.25 - i * 0.14, RAM_Z + 2.9]]);
      for (const it of regions.get('admitted')!.slice(-4)) mark('io', it.obj, it.base, it.on);
    }
    bus('interrupt', [[TIMER.x - 0.55, TIMER.z], [IRQ_X, TIMER.z], [IRQ_X, CPU_P.z + 1.75]], 0.075);

    // ---- Software paths: dashed ----
    const path = (region: MachineRegion | null, pts: Array<[number, number, number]>) => {
      const line = polyline(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), softDash);
      scene.add(line);
      if (region) mark(region, line, softDash, softDashOn);
    };
    path('admitted', [[IO_X, 0.2, DISK.z], [IO_X, MEM_Y - 0.06, DISK.z]]);
    path('dispatch', [[KX, 0.2, BUS_Z], [KX, MEM_Y - 0.06, BUS_Z]]);
    path('exit', [[EXIT_X, 0.2, CPU_P.z + 1.75], [EXIT_X, 0.2, TRAY.z - 1.2]]);

    // ---- Kernel space above the RAM: ready queue + scheduler, dispatcher, interrupt handler ----
    const levels = latest.current.levels;
    const slots = Math.min(8, Math.max(4, latest.current.pids.length));
    const laneX = (lane: number) => (multi ? MULTI_LANE_X0 - lane * MULTI_LANE_STEP : LANE_X(lane));
    const laneHalf = multi ? 0.68 : 0.78;
    const waitX = multi ? laneX(levels - 1) - 2.2 : WAIT_X;
    laneXRef = laneX;
    waitXRef = waitX;
    const x0 = waitX - 0.95;
    const x1 = KX + 1.15;
    const z0 = QUEUE_Z0 - 0.75;
    const z1 = Math.max(QUEUE_Z0 + (slots - 1) * CARD_STEP, HANDLER.z) + 0.75;
    const space = polyline(
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
        [x0, z0],
      ].map(([x, z]) => new THREE.Vector3(x, MEM_Y - 0.06, z)),
      strongDash,
    );
    scene.add(space);
    // Name of the region, just outside its back-right corner (clear of the lane labels).
    const ksTag = tag(L.kernelSpace, DEVICE_LABEL, x1 + 0.3, MEM_Y + 0.05, z0 + 0.2);
    ksTag.center.set(0, 0.5);
    for (const [x, z] of [[RAM_X[3], RAM_Z + 2.2]]) {
      scene.add(polyline([new THREE.Vector3(x, 1.5, z), new THREE.Vector3(x, MEM_Y - 0.06, z)], softDash));
    }
    // Queue lanes
    for (let lane = 0; lane < levels; lane++) {
      const lx = laneX(lane);
      const laneBox = polyline(
        [
          [lx - laneHalf, QUEUE_Z0 - 0.55],
          [lx + laneHalf, QUEUE_Z0 - 0.55],
          [lx + laneHalf, QUEUE_Z0 + (slots - 1) * CARD_STEP + 0.55],
          [lx - laneHalf, QUEUE_Z0 + (slots - 1) * CARD_STEP + 0.55],
          [lx - laneHalf, QUEUE_Z0 - 0.55],
        ].map(([x, z]) => new THREE.Vector3(x, MEM_Y - 0.04, z)),
        softDash,
      );
      scene.add(laneBox);
      mark('ready', laneBox, softDash, softDashOn);
      // Which CPU owns this runqueue, at the back end of the lane.
      if (multi) tag(`CPU${lane}`, 'font-mono text-[10px] font-bold whitespace-nowrap text-[var(--muted)]', lx, MEM_Y + 0.05, QUEUE_Z0 - 1.0);
    }
    // I/O wait queue lane and the wake-up path to the ready queue
    const waitBox = polyline(
      [
        [waitX - 0.78, QUEUE_Z0 - 0.55],
        [waitX + 0.78, QUEUE_Z0 - 0.55],
        [waitX + 0.78, QUEUE_Z0 + (slots - 1) * CARD_STEP + 0.55],
        [waitX - 0.78, QUEUE_Z0 + (slots - 1) * CARD_STEP + 0.55],
        [waitX - 0.78, QUEUE_Z0 - 0.55],
      ].map(([x, z]) => new THREE.Vector3(x, MEM_Y - 0.04, z)),
      softDash,
    );
    scene.add(waitBox);
    mark('wait', waitBox, softDash, softDashOn);
    tag(L.waitQueue, MODULE_LABEL + ' text-[var(--muted)]', waitX, MEM_Y + 0.05, QUEUE_Z0 + (slots - 1) * CARD_STEP + 0.95);
    const nearLane = multi ? laneX(levels - 1) : LANE_X(0);
    const wakePath = polyline([new THREE.Vector3(waitX + 0.8, MEM_Y - 0.03, QUEUE_Z0 + 1), new THREE.Vector3(nearLane - laneHalf - 0.02, MEM_Y - 0.03, QUEUE_Z0 + 1)], strongDash);
    scene.add(wakePath);
    mark('wakeup', wakePath, strongDash, strongDashOn);

    tag(L.readyQueue, MODULE_LABEL + ' text-[var(--muted)]', multi ? (laneX(0) + laneX(levels - 1)) / 2 : LANE_X(0), MEM_Y + 0.05, QUEUE_Z0 + (slots - 1) * CARD_STEP + 0.95);

    // Selection path (queue head → dispatcher) and the scheduler's control arrow (scheduler → dispatcher).
    const arrowHead = (at: THREE.Vector3, dir: THREE.Vector3, region: MachineRegion) => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.0), new THREE.Vector3(-0.16, 0, -0.34), new THREE.Vector3(0.16, 0, -0.34)]);
      geo.setIndex([0, 1, 2]);
      const off = new THREE.MeshBasicMaterial({ color: palette.faint, side: THREE.DoubleSide });
      const onM = new THREE.MeshBasicMaterial({ color: palette.accent, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, off);
      m.position.copy(at);
      m.rotation.y = Math.atan2(dir.x, dir.z);
      scene.add(m);
      mark(region, m, off, onM);
    };
    const headSlot = queueSlot(0, 0);
    const selStart = new THREE.Vector3(headSlot.x + 0.7, MEM_Y - 0.03, headSlot.z);
    const selEnd = new THREE.Vector3(KX - 0.9, MEM_Y - 0.03, BUS_Z);
    const selPath = polyline([selStart, new THREE.Vector3(selStart.x + 0.6, MEM_Y - 0.03, selStart.z), new THREE.Vector3(selEnd.x - 0.6, MEM_Y - 0.03, selEnd.z), selEnd], strongDash);
    scene.add(selPath);
    mark('scheduler', selPath, strongDash, strongDashOn);
    arrowHead(selEnd, new THREE.Vector3(1, 0, 0), 'scheduler');
    const ctrlFrom = new THREE.Vector3(KX, MEM_Y - 0.03, SCHED.z - 0.55);
    const ctrlTo = new THREE.Vector3(KX, MEM_Y - 0.03, BUS_Z + 0.55);
    const ctrl = polyline([ctrlFrom, ctrlTo], strongDash);
    scene.add(ctrl);
    mark('scheduler', ctrl, strongDash, strongDashOn);
    arrowHead(ctrlTo, new THREE.Vector3(0, 0, -1), 'scheduler');

    // Active kernel modules fill with a blue tint and their label turns blue.
    const moduleOn = new THREE.MeshLambertMaterial({ color: dark ? '#25386e' : '#d6e2ff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const moduleLabels: Array<[MachineRegion, CSS2DObject, string]> = [];
    const module = (region: MachineRegion, at: THREE.Vector3, name: string) => {
      const g = place(kernelModule(kit, 1.7, 1.0), at.x, MEM_Y - 0.26, at.z);
      markEdges(region, g);
      mark(region, g.children[0] as THREE.Mesh, kit.fill, moduleOn);
      const glyph = moduleGlyph(region as 'scheduler' | 'dispatcher' | 'handler', 0.8, 0.226, kit.line);
      g.add(glyph);
      glyph.traverse((o) => {
        if ((o as THREE.Line).isLine) mark(region, o as THREE.Line, kit.line, accentLine);
      });
      moduleLabels.push([region, tag(name, MODULE_LABEL + ' text-[var(--text)] text-start', at.x + 1.9, MEM_Y + 0.1, at.z + 0.3), name]);
      return g;
    };
    module('dispatcher', new THREE.Vector3(KX, MEM_Y, BUS_Z), L.dispatcher);
    module('scheduler', SCHED, L.scheduler);
    module('handler', HANDLER, L.handler);

    // Pointer links between PCBs (the queue's next pointers)
    const links = new THREE.Group();
    scene.add(links);

    // PCB cards
    const cards = new Map<string, Card>();
    latest.current.pids.forEach((pid, i) => {
      const color = new THREE.Color().setHSL(processHue(i) / 360, 0.58, 0.7);
      const g = pcbCard(kit, color);
      const lab = label(pid, 'font-mono text-[11px] font-bold text-[var(--text)] whitespace-nowrap text-center leading-tight');
      lab.position.set(0, 0.32, 0.08);
      g.add(lab);
      g.userData.pid = pid;
      g.position.copy(diskSlot(i));
      scene.add(g);
      cards.set(pid, { group: g, label: lab, zone: 'disk', to: g.position.clone(), path: [g.position.clone()], start: 0, dur: 1 });
    });

    // ---- Camera: fit the whole board into the panel ----
    const FIT_POINTS = [
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => new THREE.Vector3(BOARD.cx + (sx * BOARD.w) / 2, 0, BOARD.cz + (sz * BOARD.d) / 2))),
      new THREE.Vector3(x0, MEM_Y + 0.6, z0),
      new THREE.Vector3(x1 + 2.2, MEM_Y + 0.6, z1),
      new THREE.Vector3(CPU_P.x, 2.6, CPU_P.z),
    ];
    const fit = () => {
      const w = el.clientWidth;
      const h = Math.max(el.clientHeight, 1);
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const upv = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      let minR = Infinity;
      let maxR = -Infinity;
      let minU = Infinity;
      let maxU = -Infinity;
      for (const p of FIT_POINTS) {
        const d = p.clone().sub(camera.position);
        const r = d.dot(right);
        const u = d.dot(upv);
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
      }
      const margin = 0.6;
      let width = maxR - minR + 2 * margin;
      let height = maxU - minU + 2 * margin;
      const cr = (minR + maxR) / 2;
      const cu = (minU + maxU) / 2;
      const aspect = w / h;
      if (width / height < aspect) width = height * aspect;
      else height = width / aspect;
      camera.left = cr - width / 2;
      camera.right = cr + width / 2;
      camera.top = cu + height / 2;
      camera.bottom = cu - height / 2;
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
    const resize = () => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      labelRenderer.setSize(el.clientWidth, el.clientHeight);
      fit();
      dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // ---- Animation ----
    let raf = 0;
    const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const along = (pts: THREE.Vector3[], u: number) => {
      const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
      const total = lens.reduce((a, b) => a + b, 0);
      let d = THREE.MathUtils.clamp(u, 0, 1) * total;
      for (let i = 0; i < lens.length; i++) {
        if (d <= lens[i]) return pts[i].clone().lerp(pts[i + 1], lens[i] === 0 ? 0 : d / lens[i]);
        d -= lens[i];
      }
      return pts[pts.length - 1].clone();
    };
    /** Positions every card for the current instant; returns whether any is moving. */
    const placeCards = () => {
      const now = performance.now();
      let moving = false;
      for (const [pid, c] of cards) {
        const fz = latest.current.freeze;
        const k = fz !== undefined ? fz : THREE.MathUtils.clamp((now - c.start) / c.dur, 0, 1);
        const isMoving = k < 1 && c.path.length > 1;
        if (isMoving) moving = true;
        c.group.position.copy(c.path.length > 1 ? along(c.path, ease(k)) : c.to);
        if (c.scaleTo !== undefined) c.group.scale.setScalar(THREE.MathUtils.lerp(c.scaleFrom ?? 1, c.scaleTo, ease(k)));
        const edges = c.group.children[0].userData.edges as THREE.LineSegments;
        edges.material = isMoving || pid === latest.current.selected ? accentLine : kit.line;
      }
      return moving;
    };
    const draw = () => {
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      // Also catch size changes the observer can miss, so the drawing and its labels never drift apart.
      if (el.clientWidth !== renderer.domElement.clientWidth || el.clientHeight !== renderer.domElement.clientHeight) resize();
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
      const hits = ray.intersectObjects([...cards.values()].map((c) => c.group), true);
      let o: THREE.Object3D | null = hits[0]?.object ?? null;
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
      s.readyQueues.forEach((q, lane) => q.forEach((pid, i) => target.set(pid, ['queue', qSlot(lane, i)])));
      s.completed.forEach((pid, i) => target.set(pid, ['tray', traySlot(i)]));
      (s.deviceQueue ?? []).forEach((pid, i) => target.set(pid, ['wait', wSlot(i)]));
      if (p.atDispatcher) target.set(p.atDispatcher, ['dispatcher', DISPATCH.clone()]);
      if (multi && s.cores) s.cores.forEach((c, i) => c.pid && target.set(c.pid, ['cpu', coreTop(i)]));
      else if (s.cpu.pid) target.set(s.cpu.pid, ['cpu', CPU_TOP.clone()]);

      for (const [pid, c] of cards) {
        const dest = target.get(pid);
        if (!dest) continue;
        const [zone, to] = dest;
        if (!to.equals(c.to)) {
          c.path = route(c.zone, zone, c.group.position.clone(), to, waitXRef);
          c.dur = Math.min(p.animMs, Math.max(450, pathLength(c.path) * 110));
          c.scaleFrom = c.group.scale.x;
          c.scaleTo = multi && zone === 'cpu' ? 0.72 : 1;
          c.zone = zone;
          c.to = to;
          c.start = now;
        }
        const loadingHere = p.loading && s.cpu.pid === pid && !multi;
        // On a multi-core package the status block names the task on each core; card names would overlap.
        c.label.visible = !(multi && c.zone === 'cpu');
        const labEl = c.label.element as HTMLElement;
        labEl.textContent = loadingHere ? `${pid} · ${p.labels.loading}` : pid;
      }

      // Queue links and head marker
      links.clear();
      s.readyQueues.forEach((q, lane) => {
        for (let i = 0; i + 1 < q.length; i++) {
          const a = qSlot(lane, i);
          const b = qSlot(lane, i + 1);
          links.add(polyline([new THREE.Vector3(a.x, a.y + 0.04, a.z + 0.42), new THREE.Vector3(b.x, b.y + 0.04, b.z - 0.42)], kit.line));
        }
      });

      // Active parts take the colour of the current event (same colours as the event flow).
      const active = p.activeKind ? eventColor(p.activeKind, dark) : palette.accent;
      for (const m of [accentLine, busOn, softDashOn, strongDashOn]) m.color.set(active);
      moduleOn.color.set(active).lerp(new THREE.Color(palette.bg), dark ? 0.55 : 0.78);
      // Highlights
      const lit = new Set<THREE.Object3D>();
      const hl: string[] = [...p.highlight];
      if (multi && hl.includes('cpu')) hl.push(`cpu${s.cpuIndex ?? 0}`);
      for (const [region, items] of regions) if (hl.includes(region)) items.forEach((it) => lit.add(it.obj));
      for (const items of regions.values()) for (const it of items) it.obj.material = lit.has(it.obj) ? it.on : it.base;
      // Device I/O only when the scene models it (a recorded trace's sleepers may wait for anything).
      const head0 = s.deviceQueue?.[0];
      const served = head0 !== undefined && s.ioRemaining[head0] !== undefined ? head0 : undefined;
      (ioBusy.element as HTMLElement).textContent = served ? `I/O · ${served} (${s.ioRemaining[served]})` : '';
      (ioBusy.element as HTMLElement).style.color = eventColor('io', dark);

      for (const [region, lab, name] of moduleLabels) {
        const el = lab.element as HTMLElement;
        const on = p.highlight.includes(region);
        const note = undefined as string | undefined;
        el.style.color = on ? active : '';
        el.replaceChildren(document.createTextNode(name));
        if (note) {
          const span = document.createElement('span');
          span.style.cssText = 'display:block;font-weight:600;text-transform:none;letter-spacing:0;font-size:0.95em;';
          span.textContent = note;
          el.appendChild(span);
        }
      }

      // CPU readouts
      if (multi && s.cores && coreTags[0]) {
        const lines = s.cores.map((c, i) => {
          const on = i === (s.cpuIndex ?? 0);
          const line = document.createElement('div');
          const mode = c.mode === 'user' ? p.labels.user : c.mode === 'kernel' ? p.labels.kernel : p.labels.idle;
          line.textContent = `CPU${i} · ${mode.toLowerCase()}${c.pid && c.mode !== 'idle' ? ` · ${c.pid}` : ''}`;
          line.style.fontWeight = on ? '700' : '500';
          line.style.color = on ? active : 'var(--ink-soft)';
          return line;
        });
        coreTags[0].replaceChildren(...lines);
      }
      const mode = s.cpu.mode;
      const modeEl = modeLabel.element as HTMLElement;
      modeEl.textContent = mode === 'user' ? `${p.labels.user} · ${s.cpu.pid}` : mode === 'kernel' ? p.labels.kernel : p.labels.idle;
      modeEl.style.color = mode === 'user' ? palette.accent : palette.line;
      modeEl.style.borderColor = mode === 'user' ? palette.accent : palette.faint;
      modeEl.style.background = palette.bg;
      (timerLabel.element as HTMLElement).textContent = p.quantum ? `${p.labels.timer}  ${p.quantum.slice}/${p.quantum.q}` : p.labels.timer;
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
    // Snap cards to their first positions without animating.
    for (const c of cards.values()) {
      c.path = [c.to.clone()];
      c.group.position.copy(c.to);
      c.scaleFrom = c.scaleTo;
      if (c.scaleTo !== undefined) c.group.scale.setScalar(c.scaleTo);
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
    // Rebuild when the theme, the view, the set of processes or the number of queues changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, pidKey, props.levels, props.view, props.cores]);

  useEffect(() => {
    api.current?.update(props);
  });

  const btn = 'grid h-8 w-8 place-items-center border border-border bg-surface text-muted hover:text-text';
  return (
    <div className={`relative h-full min-h-0 w-full overflow-hidden ${props.view === 'top' ? 'osvl-top' : ''}`} role="img" aria-label={props.view === 'top' ? props.labels.hintTop : props.labels.hint}>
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
        <Move size={12} aria-hidden /> {props.view === 'top' ? props.labels.hintTop : props.labels.hint}
      </div>
    </div>
  );
}
