import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { SceneState } from "@/simulations/cpu-scheduling/types";
import {
  PALETTES,
  addLights,
  box,
  copperTrace,
  ddr5Module,
  lgaCpu,
  m2Ssd,
  makeKit,
  motherboard,
  polyline,
} from "./hardware";
import { processHue } from "../processes/processColors";
import { eventColor, type EventKind } from "../eventColors";
import { Mover, along, pulseFade, smoothK } from "./motion";

export type SchedOs = "textbook" | "linux" | "windows";

export interface SchedMachineLabels {
  die: string;
  ram: string;
  core: string;
  regs: string;
  l1: string;
  l2: string;
  l3: string;
  apic: string;
  imc: string;
  ssd: string;
  runQueue: string;
  waitQueue: string;
  task: string;
  state: Record<"running" | "ready" | "blocked" | "exited" | "new", string>;
  user: string;
  kernel: string;
  idle: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

export interface SchedMachineProps {
  os: SchedOs;
  pids: string[];
  state: SceneState;
  /** What happens in this step. */
  kind: string;
  /** Task the step is about, and the task switched away from. */
  pid: string | null;
  from: string | null;
  activeKind: EventKind | null;
  labels: SchedMachineLabels;
  cores: number;
  /** What happens now, in one line (shown over the scene). */
  caption?: string;
  /** Time budget for this step's movement (ms); it follows the playback speed. */
  animMs?: number;
  freeze?: number;
}

const BOARD = { w: 23, d: 12.5, cx: 0, cz: 1.5 };
const CPU_P = new THREE.Vector3(7.2, 0.18, -0.4);
const RAM_X = [-2.6, -1.9];
const RAM_Z = 0.6;
const SSD_P = new THREE.Vector3(-8.2, 0.18, 4.6);
const RAM_Y = 4.0;
const DIE_Y = 5.2;

/** Plausible register values for a task (stable per task, different between tasks). */
export function regsOf(pid: string, i: number) {
  const h = [...pid].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return {
    rip: `0x5555${((0x5000 + (h % 0x9000)) >>> 0).toString(16)}${(i * 0x40).toString(16).padStart(2, "0")}`.slice(
      0,
      14,
    ),
    rsp: `0x7ffd${((0x1000 + (h % 0xe000)) >>> 0).toString(16)}e0`.slice(0, 14),
    cr3: `0x${(0x1a3c000 + i * 0x7000).toString(16)}`,
  };
}

/**
 * The machine under the scheduler: the CPU die (cores with registers, L1/L2 and their local APIC
 * timers, shared L3) and kernel memory in RAM (one task record per task, the per-CPU run queue and
 * the wait queue), on a motherboard with the NVMe SSD. A context switch moves the old task's
 * registers over the memory bus into its task record and loads the new task's registers back.
 */
export function SchedMachine3D(props: SchedMachineProps) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{
    update: (p: SchedMachineProps) => void;
    zoom: (f: number) => void;
    reset: () => void;
  } | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );
  useEffect(() => {
    const mo = new MutationObserver(() =>
      setDark(document.documentElement.classList.contains("dark")),
    );
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => mo.disconnect();
  }, []);
  const nCores = Math.max(1, props.cores);
  const pidKey = props.pids.join("|");

  useEffect(() => {
    const el = host.current!;
    const palette = PALETTES[dark ? "dark" : "light"];
    const kit = makeKit(palette);
    const L = latest.current.labels;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(palette.bg);
    el.appendChild(renderer.domElement);
    const labelRenderer = new CSS2DRenderer();
    Object.assign(labelRenderer.domElement.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
    });
    el.appendChild(labelRenderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -200, 400);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = 1.4;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    const grid = new THREE.GridHelper(80, 80, palette.grid, palette.grid);
    grid.position.y = -0.01;
    scene.add(grid);
    addLights(scene);
    const tag = (cls: string, at: THREE.Vector3, text = "") => {
      const d = document.createElement("div");
      d.className = cls;
      d.style.pointerEvents = "none";
      d.textContent = text;
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
      return d;
    };
    const DEVICE =
      "font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)] whitespace-nowrap";
    const layerLine = new THREE.LineDashedMaterial({
      color: palette.line,
      dashSize: 0.18,
      gapSize: 0.12,
    });
    const walkMat = new THREE.LineBasicMaterial({ color: palette.accent });

    // ---- Board and parts ----
    const board = motherboard(kit, BOARD.w, BOARD.d);
    board.position.set(BOARD.cx, 0, BOARD.cz);
    scene.add(board);
    const cpu = lgaCpu(kit);
    cpu.position.copy(CPU_P);
    scene.add(cpu);
    tag(DEVICE, CPU_P.clone().add(new THREE.Vector3(0, 0.3, 2.3)), "CPU");
    for (const x of RAM_X) {
      const m = ddr5Module(kit, 4.6);
      m.position.set(x, 0.18, RAM_Z);
      scene.add(m);
    }
    tag(DEVICE, new THREE.Vector3(RAM_X[0] - 1.5, 0.4, RAM_Z + 2.8), "RAM");
    const ssd = m2Ssd(kit, 4.6);
    ssd.position.copy(SSD_P);
    scene.add(ssd);
    tag(DEVICE, SSD_P.clone().add(new THREE.Vector3(0, 0.3, 1.1)), L.ssd);
    const busMat = new THREE.MeshBasicMaterial({ color: palette.link });
    const busOn = new THREE.MeshBasicMaterial({ color: palette.accent });
    const laneZ = Array.from({ length: 8 }, (_, i) => -0.82 + i * 0.12);
    const BUS_X0 = RAM_X[1] + 0.45;
    const BUS_X1 = CPU_P.x - 1.95;
    const memBus = laneZ.flatMap((z) =>
      copperTrace(
        [
          new THREE.Vector3(BUS_X0, 0.19, z),
          new THREE.Vector3(BUS_X1, 0.19, z),
        ],
        0.07,
        busMat,
      ),
    );
    memBus.forEach((m) => scene.add(m));
    const pcieZ = [-0.27, -0.09, 0.09, 0.27].map((d) => SSD_P.z + d);
    const pcieX = (i: number) => CPU_P.x - 0.27 + i * 0.18;
    const pcie = pcieZ.flatMap((z, i) =>
      copperTrace(
        [
          new THREE.Vector3(SSD_P.x + 2.4, 0.19, z),
          new THREE.Vector3(pcieX(i), 0.19, z),
          new THREE.Vector3(pcieX(i), 0.19, CPU_P.z + 1.85),
        ],
        0.07,
        busMat,
      ),
    );
    pcie.forEach((m) => scene.add(m));

    // ---- Enlarged CPU die: cores (registers, L1, L2, local APIC timer), shared L3, memory controller ----
    const DIE = { cx: 9.6, cz: -4.2, w: 6.8, d: 6.4 };
    const die = box(kit, DIE.w, 0.1, DIE.d, {
      mat: new THREE.MeshLambertMaterial({
        color: dark ? "#2a2f3a" : "#454c5c",
      }),
    });
    die.position.set(DIE.cx, DIE_Y - 0.22, DIE.cz);
    scene.add(die);
    tag(
      DEVICE,
      new THREE.Vector3(DIE.cx, DIE_Y, DIE.cz - DIE.d / 2 - 0.6),
      L.die,
    );
    const blockFill = new THREE.MeshLambertMaterial({ color: "#dfe4ee" });
    const blockOn = new THREE.MeshLambertMaterial({ color: palette.accent });
    const block = (w: number, d: number, at: THREE.Vector3) => {
      const g = box(kit, w, 0.1, d, { mat: blockFill });
      g.position.copy(at);
      scene.add(g);
      return {
        mesh: g.children[0] as THREE.Mesh,
        edges: g.children[1] as THREE.LineSegments,
      };
    };
    const coreW = (DIE.w - 0.6 - (nCores - 1) * 0.25) / nCores;
    const cores = Array.from({ length: nCores }, (_, c) => {
      const x0 = DIE.cx - DIE.w / 2 + 0.3 + c * (coreW + 0.25);
      const cx = x0 + coreW / 2;
      const zTop = DIE.cz - DIE.d / 2 + 0.3;
      const frame = block(
        coreW,
        3.6,
        new THREE.Vector3(cx, DIE_Y - 0.17, zTop + 1.8),
      );
      const regs = block(
        coreW - 0.3,
        1.5,
        new THREE.Vector3(cx, DIE_Y - 0.1, zTop + 0.95),
      );
      const apic = block(
        coreW - 0.3,
        0.5,
        new THREE.Vector3(cx, DIE_Y - 0.1, zTop + 2.05),
      );
      const l12 = block(
        coreW - 0.3,
        0.9,
        new THREE.Vector3(cx, DIE_Y - 0.1, zTop + 2.9),
      );
      const regLab = tag(
        "font-mono text-[9px] leading-tight whitespace-nowrap text-center",
        new THREE.Vector3(cx, DIE_Y + 0.05, zTop + 0.95),
      );
      const apicLab = tag(
        "font-mono text-[9px] font-bold whitespace-nowrap",
        new THREE.Vector3(cx, DIE_Y + 0.05, zTop + 2.05),
        L.apic,
      );
      tag(
        "font-mono text-[8.5px] whitespace-nowrap",
        new THREE.Vector3(cx, DIE_Y + 0.05, zTop + 2.9),
        `${L.l1}/${L.l2}`,
      );
      const nameLab = tag(
        "font-mono text-[10px] font-bold whitespace-nowrap",
        new THREE.Vector3(cx, DIE_Y + 0.05, zTop - 0.05),
        `${L.core} ${c}`,
      );
      return {
        frame,
        regs,
        apic,
        l12,
        regLab,
        apicLab,
        nameLab,
        at: new THREE.Vector3(cx, DIE_Y + 0.1, zTop + 0.95),
        apicAt: new THREE.Vector3(cx, DIE_Y + 0.1, zTop + 2.05),
      };
    });
    const l3 = block(
      DIE.w - 0.6,
      0.9,
      new THREE.Vector3(DIE.cx, DIE_Y - 0.1, DIE.cz + DIE.d / 2 - 1.55),
    );
    tag(
      "font-mono text-[9.5px] font-bold whitespace-nowrap",
      new THREE.Vector3(DIE.cx, DIE_Y + 0.05, DIE.cz + DIE.d / 2 - 1.55),
      L.l3,
    );
    const imc = block(
      DIE.w - 0.6,
      0.55,
      new THREE.Vector3(DIE.cx, DIE_Y - 0.1, DIE.cz + DIE.d / 2 - 0.6),
    );
    tag(
      "font-mono text-[9.5px] font-bold whitespace-nowrap",
      new THREE.Vector3(DIE.cx, DIE_Y + 0.05, DIE.cz + DIE.d / 2 - 0.6),
      L.imc,
    );
    void l3;
    // Beam from the CPU package to its die.
    const beam = (top: THREE.Vector3[], bot: THREE.Vector3[]) => {
      const tri: number[] = [];
      for (let q = 0; q < 4; q++) {
        const a = top[q];
        const b = top[(q + 1) % 4];
        const c = bot[(q + 1) % 4];
        const d = bot[q];
        tri.push(
          ...a.toArray(),
          ...b.toArray(),
          ...c.toArray(),
          ...a.toArray(),
          ...c.toArray(),
          ...d.toArray(),
        );
        scene.add(polyline([a, d], layerLine));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
      scene.add(
        new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({
            color: palette.accent,
            transparent: true,
            opacity: 0.06,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        ),
      );
    };
    const sq = (cx: number, cz: number, hw: number, hd: number, y: number) => [
      new THREE.Vector3(cx - hw, y, cz - hd),
      new THREE.Vector3(cx + hw, y, cz - hd),
      new THREE.Vector3(cx + hw, y, cz + hd),
      new THREE.Vector3(cx - hw, y, cz + hd),
    ];
    beam(
      sq(CPU_P.x, CPU_P.z, 1.3, 1.3, 0.75),
      sq(DIE.cx, DIE.cz, DIE.w / 2, DIE.d / 2, DIE_Y - 0.27),
    );

    // ---- Enlarged RAM: kernel memory with task records, run queue(s) and the wait queue ----
    const RAMB = { cx: -4.3, cz: -3.9, w: 10.6, d: 8.6 };
    const pcb = box(kit, RAMB.w, 0.1, RAMB.d, {
      mat: new THREE.MeshLambertMaterial({
        color: dark ? "#1f5a40" : "#2e7d57",
      }),
    });
    pcb.position.set(RAMB.cx, RAM_Y - 0.22, RAMB.cz);
    scene.add(pcb);
    const gold = new THREE.MeshLambertMaterial({ color: "#d4a537" });
    for (let f = 0; f < 40; f++) {
      if (f === 17) continue;
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.02, 0.32), gold);
      g.position.set(
        RAMB.cx - RAMB.w / 2 + 0.4 + f * 0.25,
        RAM_Y - 0.11,
        RAMB.cz + RAMB.d / 2 - 0.25,
      );
      scene.add(g);
    }
    tag(
      DEVICE,
      new THREE.Vector3(RAMB.cx, RAM_Y, RAMB.cz - RAMB.d / 2 - 0.6),
      L.ram,
    );
    beam(
      sq((RAM_X[0] + RAM_X[1]) / 2, RAM_Z, 0.65, 2.3, 1.6),
      sq(RAMB.cx, RAMB.cz, RAMB.w / 2, RAMB.d / 2, RAM_Y - 0.27),
    );
    const DIMM_TOP = new THREE.Vector3((RAM_X[0] + RAM_X[1]) / 2, 1.6, RAM_Z);

    // Task records: one per task, in a row at the back of the RAM board.
    const pids = latest.current.pids;
    const TW = Math.min(2.2, (RAMB.w - 0.6) / Math.max(1, pids.length) - 0.2);
    const taskAt = (i: number) =>
      new THREE.Vector3(
        RAMB.cx - RAMB.w / 2 + 0.4 + i * (TW + 0.2) + TW / 2,
        RAM_Y - 0.1,
        RAMB.cz - RAMB.d / 2 + 1.2,
      );
    tag(
      "font-mono text-[9.5px] font-bold whitespace-nowrap",
      new THREE.Vector3(
        RAMB.cx - RAMB.w / 2 + 0.4,
        RAM_Y + 0.05,
        RAMB.cz - RAMB.d / 2 + 0.25,
      ),
      `${L.task} ×${pids.length}`,
    ).style.color = "#f8fafc";
    const tasks = pids.map((pid, i) => {
      const mat = new THREE.MeshLambertMaterial({
        color: new THREE.Color().setHSL(processHue(i) / 360, 0.58, 0.74),
      });
      const g = box(kit, TW, 0.14, 1.5, { mat });
      g.position.copy(taskAt(i));
      scene.add(g);
      const lab = tag(
        "font-mono text-[9px] leading-tight whitespace-nowrap text-center",
        taskAt(i)
          .clone()
          .setY(RAM_Y + 0.1),
      );
      return {
        g,
        edges: g.children[1] as THREE.LineSegments,
        lab,
        pid,
        targetY: RAM_Y - 0.1,
      };
    });
    // Run queue lanes (one per CPU) and the wait queue, drawn as rows of slots.
    const rqZ = (c: number) =>
      RAMB.cz - RAMB.d / 2 + 3.4 + c * (nCores > 2 ? 1.05 : 1.35);
    const rowTitle = (z: number, text = "") => {
      const d = document.createElement("div");
      d.className = "font-mono text-[9.5px] font-bold whitespace-nowrap";
      d.style.color = "#f8fafc";
      d.textContent = text;
      const o = new CSS2DObject(d);
      o.center.set(0, 0.5);
      o.position.set(RAMB.cx - RAMB.w / 2 + 0.35, RAM_Y + 0.05, z - 0.48);
      scene.add(o);
      return d;
    };
    const rqLabels = Array.from({ length: nCores }, (_, c) => rowTitle(rqZ(c)));
    const waitZ = RAMB.cz + RAMB.d / 2 - 1.05;
    rowTitle(waitZ, L.waitQueue);
    const slots = new THREE.Group();
    scene.add(slots);
    /** One card per task in a queue, kept between steps so it can glide to its new place. */
    type Card = {
      g: THREE.Group;
      label: CSS2DObject;
      target: THREE.Vector3;
      scale: number;
      leaving: boolean;
    };
    const cards = new Map<string, Card>();
    const makeCard = (pid: string, at: THREE.Vector3): Card => {
      const i = pids.indexOf(pid);
      const g = box(kit, 1.1, 0.1, 0.6, {
        mat: new THREE.MeshLambertMaterial({
          color: new THREE.Color().setHSL(processHue(i) / 360, 0.58, 0.74),
        }),
      });
      g.position.copy(at);
      g.scale.setScalar(0.01);
      slots.add(g);
      const d = document.createElement("div");
      d.className = "font-mono text-[9px] font-bold whitespace-nowrap";
      d.style.color = "#1f2937";
      d.textContent = pid;
      const label = new CSS2DObject(d);
      label.position.set(at.x, RAM_Y + 0.05, at.z);
      slots.add(label);
      return { g, label, target: at.clone(), scale: 0.01, leaving: false };
    };
    const dropCard = (pid: string, c: Card) => {
      slots.remove(c.g, c.label);
      c.label.element.remove();
      (c.g.children[0] as THREE.Mesh).geometry.dispose();
      cards.delete(pid);
    };

    // ---- Signals: register transfers, interrupts, DMA ----
    const pulseMat = new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
    });
    const packetMat = new THREE.MeshBasicMaterial({ color: palette.accent });
    const pulses = Array.from({ length: 8 }, () => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.12, 0.1),
        pulseMat,
      );
      m.visible = false;
      scene.add(m);
      return m;
    });
    const packet = new THREE.Group();
    const pbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.16, 0.5),
      packetMat,
    );
    packet.add(pbox);
    const ptagEl = document.createElement("div");
    ptagEl.className = "font-mono text-[10px] font-bold whitespace-nowrap";
    const ptag = new CSS2DObject(ptagEl);
    ptag.position.set(0, 0.45, 0);
    packet.add(ptag);
    packet.visible = false;
    scene.add(packet);
    const wire = new THREE.Line(new THREE.BufferGeometry(), walkMat);
    wire.visible = false;
    scene.add(wire);
    let flights: Array<{ path: THREE.Vector3[]; data: string }> = [];
    const mover = new Mover<string>();
    let signalStart = 0;
    let signals: THREE.Vector3[][] = [];
    let lastStep: unknown[] = [];
    const CPU_TOP = new THREE.Vector3(CPU_P.x, 0.8, CPU_P.z);
    const IMC_AT = new THREE.Vector3(
      DIE.cx,
      DIE_Y + 0.1,
      DIE.cz + DIE.d / 2 - 0.6,
    );
    /** Core registers → memory controller → down to the CPU → memory bus → DIMM → task record. */
    const coreToTask = (c: number, i: number) => [
      cores[c].at.clone(),
      IMC_AT.clone(),
      CPU_TOP.clone(),
      new THREE.Vector3(BUS_X1, 0.3, -0.4),
      new THREE.Vector3(BUS_X0, 0.3, -0.4),
      DIMM_TOP.clone(),
      taskAt(i)
        .clone()
        .setY(RAM_Y + 0.25),
    ];
    const busLanes = (reverse: boolean) =>
      laneZ.map((z) =>
        reverse
          ? [
              new THREE.Vector3(BUS_X0, 0.27, z),
              new THREE.Vector3(BUS_X1, 0.27, z),
            ]
          : [
              new THREE.Vector3(BUS_X1, 0.27, z),
              new THREE.Vector3(BUS_X0, 0.27, z),
            ],
      );

    // ---- Camera ----
    // Frame the enlarged die and kernel memory, with the CPU, DIMMs and SSD under them;
    // the front of the motherboard may fall outside the view.
    const FIT = [
      // Extra room at the back: the view buttons sit over the top of the panel.
      ...sq(RAMB.cx, RAMB.cz - 1.6, RAMB.w / 2, RAMB.d / 2 + 2.2, RAM_Y),
      ...sq(DIE.cx, DIE.cz, DIE.w / 2, DIE.d / 2 + 0.6, DIE_Y),
      CPU_P.clone().add(new THREE.Vector3(0, 0, 1.6)),
    ];
    // Steeper than the memory machine: the raised die and RAM boards are what this lab is about.
    const HOME = new THREE.Vector3(BOARD.cx + 5, 34, BOARD.cz + 17);
    const TARGET = new THREE.Vector3(BOARD.cx, 1.6, BOARD.cz - 1.5);
    const fit = () => {
      camera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(
        camera.matrixWorld,
        0,
      );
      const upv = new THREE.Vector3().setFromMatrixColumn(
        camera.matrixWorld,
        1,
      );
      let [a, b, c, d] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of FIT) {
        const v = p.clone().sub(camera.position);
        a = Math.min(a, v.dot(right));
        b = Math.max(b, v.dot(right));
        c = Math.min(c, v.dot(upv));
        d = Math.max(d, v.dot(upv));
      }
      let w = b - a + 1.2;
      let h = d - c + 1.2;
      const aspect = el.clientWidth / Math.max(1, el.clientHeight);
      if (w / h < aspect) w = h * aspect;
      else h = w / aspect;
      Object.assign(camera, {
        left: (a + b) / 2 - w / 2,
        right: (a + b) / 2 + w / 2,
        top: (c + d) / 2 + h / 2,
        bottom: (c + d) / 2 - h / 2,
      });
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
    let size = "";
    const resize = () => {
      size = `${el.clientWidth}x${el.clientHeight}`;
      renderer.setSize(el.clientWidth, el.clientHeight);
      labelRenderer.setSize(el.clientWidth, el.clientHeight);
      fit();
    };

    const update = (p: SchedMachineProps) => {
      const s = p.state;
      const active = p.activeKind
        ? eventColor(p.activeKind, dark)
        : palette.accent;
      pulseMat.color.set(active);
      packetMat.color.set(active);
      walkMat.color.set(active);
      blockOn.color.set(active);
      const coreStates = s.cores ?? [s.cpu];
      const here = s.cpuIndex ?? 0;
      // Registers and mode on every core.
      cores.forEach((c, i) => {
        const st = coreStates[i] ?? { pid: null, mode: "idle" };
        const idx = st.pid ? p.pids.indexOf(st.pid) : -1;
        const r = st.pid ? regsOf(st.pid, idx) : null;
        c.regLab.innerHTML = r
          ? `<div style="font-weight:700;color:#1f2937">${st.pid}</div><div style="color:#374151">RIP …${r.rip.slice(-5)}</div>`
          : `<div style="font-weight:700;color:#6b7280">${L.idle}</div>`;
        c.nameLab.innerHTML = `${L.core} ${i} · <span style="color:${st.mode === "kernel" ? active : "inherit"}">${st.mode === "user" ? L.user : st.mode === "kernel" ? L.kernel : L.idle}</span>`;
        const focus = i === here;
        c.regs.mesh.material =
          focus && (p.kind === "switch" || p.kind === "dispatch")
            ? blockOn
            : blockFill;
        c.apic.mesh.material =
          focus &&
          (p.kind === "timer" || p.kind === "resched" || p.kind === "preempt")
            ? blockOn
            : blockFill;
        c.frame.edges.material =
          focus && p.kind !== "intro" ? walkMat : kit.line;
      });
      imc.edges.material = p.kind === "switch" ? walkMat : kit.line;

      // Task records with their state and saved context.
      const ready = new Set(s.readyQueues.flat());
      tasks.forEach((t, i) => {
        const running = coreStates.some((c) => c.pid === t.pid);
        // Not created = has not arrived yet; a task between the ready queue and the CPU (being
        // picked or switched to) is still runnable.
        const st: keyof SchedMachineLabels["state"] = s.pending.includes(t.pid)
          ? "new"
          : s.completed.includes(t.pid)
            ? "exited"
            : running
              ? "running"
              : s.deviceQueue.includes(t.pid)
                ? "blocked"
                : "ready";
        void ready;
        const r = regsOf(t.pid, i);
        const hot = t.pid === p.pid || t.pid === p.from;
        t.edges.material = hot ? walkMat : kit.line;
        t.targetY = hot ? RAM_Y - 0.02 : RAM_Y - 0.1;
        t.g.visible = st !== "new";
        void r;
        t.lab.innerHTML = `<div style="font-weight:700;color:#1f2937">${t.pid}</div><div style="color:#374151">${L.state[st]}</div>`;
      });
      // Run queues and the wait queue: each card glides to its new place.
      const lanes = s.readyQueues;
      rqLabels.forEach(
        (lab, c) =>
          (lab.textContent =
            c < lanes.length
              ? `${L.runQueue}${nCores > 1 ? ` [${c}]` : ""}`
              : ""),
      );
      const wanted = new Map<string, { at: THREE.Vector3; hot: boolean }>();
      const rowX = (k: number) => RAMB.cx - RAMB.w / 2 + 0.95 + k * 1.25;
      lanes.slice(0, nCores).forEach((q, c) =>
        q.forEach((pid, k) =>
          wanted.set(pid, {
            at: new THREE.Vector3(rowX(k), RAM_Y - 0.1, rqZ(c)),
            hot: pid === p.pid,
          }),
        ),
      );
      s.deviceQueue.forEach((pid, k) =>
        wanted.set(pid, {
          at: new THREE.Vector3(rowX(k), RAM_Y - 0.1, waitZ),
          hot: pid === p.pid,
        }),
      );
      wanted.forEach(({ at, hot }, pid) => {
        const c = cards.get(pid) ?? makeCard(pid, at);
        cards.set(pid, c);
        c.target.copy(at);
        c.leaving = false;
        (c.g.userData.edges as THREE.LineSegments).material = hot
          ? walkMat
          : kit.line;
      });
      cards.forEach((c, pid) => {
        if (!wanted.has(pid)) c.leaving = true;
      });

      // What moves in this step.
      flights = [];
      signals = [];
      const ti = (pid: string | null) => (pid ? p.pids.indexOf(pid) : -1);
      if (p.kind === "switch" && p.pid) {
        const toI = ti(p.pid);
        const fromI = ti(p.from);
        if (fromI >= 0)
          flights.push({
            path: coreToTask(here, fromI),
            data: `save ${p.from}`,
          });
        if (toI >= 0)
          flights.push({
            path: [...coreToTask(here, toI)].reverse(),
            data: `load ${p.pid}`,
          });
        signals = busLanes(false);
      } else if (
        p.kind === "timer" ||
        p.kind === "resched" ||
        p.kind === "preempt"
      ) {
        flights.push({
          path: [
            cores[here].apicAt.clone().add(new THREE.Vector3(0, 0.6, 0)),
            cores[here].apicAt.clone(),
            cores[here].at.clone(),
          ],
          data: "IRQ",
        });
      } else if (p.kind === "arrival" && p.pid) {
        const i = ti(p.pid);
        if (i >= 0)
          flights.push({
            path: [
              SSD_P.clone().setY(0.6),
              new THREE.Vector3(pcieX(1), 0.6, SSD_P.z),
              new THREE.Vector3(pcieX(1), 0.6, CPU_P.z + 1.85),
              CPU_TOP.clone(),
              new THREE.Vector3(BUS_X1, 0.6, -0.4),
              new THREE.Vector3(BUS_X0, 0.6, -0.4),
              DIMM_TOP.clone(),
              taskAt(i)
                .clone()
                .setY(RAM_Y + 0.25),
            ],
            data: p.pid,
          });
      } else if ((p.kind === "block" || p.kind === "wake") && p.pid) {
        flights.push({
          path: [
            SSD_P.clone().setY(0.6),
            new THREE.Vector3(pcieX(1), 0.6, SSD_P.z),
            new THREE.Vector3(pcieX(1), 0.6, CPU_P.z + 1.85),
            CPU_TOP.clone(),
          ],
          data: p.kind === "wake" ? "IRQ" : "I/O",
        });
      }
      memBus.forEach(
        (m) => (m.material = p.kind === "switch" ? busOn : busMat),
      );
      pcie.forEach(
        (m) =>
          (m.material =
            p.kind === "arrival" || p.kind === "block" || p.kind === "wake"
              ? busOn
              : busMat),
      );
      // Restart the movement only when the step itself changes, not on every redraw.
      const stepKey = [s, p.kind, p.pid, p.from];
      const changed = stepKey.some((v, i) => v !== lastStep[i]);
      lastStep = stepKey;
      if (changed) {
        mover.go(flights, p.animMs ?? 1200);
        signalStart = performance.now();
      }
      packet.visible = mover.active || p.freeze !== undefined;
      pulses.forEach((m, i) => (m.visible = i < signals.length));
      wire.visible = p.kind === "switch";
      if (p.kind === "switch" && flights.length)
        wire.geometry.setFromPoints(flights[0].path);
      ptagEl.style.color = active;
    };

    let raf = 0;
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      const now = performance.now();
      const dt = Math.min(100, now - last);
      last = now;
      const fz = latest.current.freeze;
      const tau = Math.max(60, (latest.current.animMs ?? 1200) / 5);
      const k = fz !== undefined ? 1 : smoothK(dt, tau);
      // The packet: eased along its legs, continuing from where it is when a step changes.
      const leg = mover.tick(now, fz);
      if (leg) {
        packet.position.copy(mover.pos);
        ptagEl.textContent = leg.data;
      } else if (fz === undefined) packet.visible = false;
      // Bus pulses repeat while the step is shown, fading in and out instead of jumping back.
      if (signals.length) {
        const u = fz !== undefined ? fz : ((now - signalStart) % 900) / 900;
        pulseMat.opacity = pulseFade(u);
        signals.forEach((path, i) => pulses[i].position.copy(along(path, u)));
      }
      // Task records rise and settle; queue cards glide, grow in and shrink out.
      tasks.forEach((t) => {
        t.g.position.y += (t.targetY - t.g.position.y) * k;
      });
      cards.forEach((c, pid) => {
        c.g.position.lerp(c.target, k);
        c.scale += ((c.leaving ? 0 : 1) - c.scale) * k;
        c.g.scale.setScalar(Math.max(0.01, c.scale));
        c.label.position.set(c.g.position.x, RAM_Y + 0.05, c.g.position.z);
        c.label.element.style.opacity = String(Math.min(1, c.scale * 1.4));
        if (c.leaving && c.scale < 0.03) dropCard(pid, c);
      });
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    api.current = {
      update,
      zoom: (f) => {
        camera.zoom = THREE.MathUtils.clamp(
          camera.zoom * f,
          controls.minZoom,
          controls.maxZoom,
        );
        camera.updateProjectionMatrix();
      },
      reset: home,
    };
    resize();
    home();
    update(latest.current);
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
  }, [dark, pidKey, nCores]);

  useEffect(() => {
    api.current?.update(props);
  });

  const btn =
    "grid h-8 w-8 place-items-center border border-border bg-surface text-muted hover:text-text";
  return (
    <div
      className="relative h-full min-h-0 w-full overflow-hidden"
      role="img"
      aria-label={props.labels.hint}
    >
      <div
        ref={host}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />
      <div className="absolute bottom-3 end-3 flex flex-col">
        <button
          className={btn}
          onClick={() => api.current?.zoom(1.25)}
          aria-label={props.labels.zoomIn}
          title={props.labels.zoomIn}
        >
          <Plus size={15} />
        </button>
        <button
          className={`${btn} border-t-0`}
          onClick={() => api.current?.zoom(0.8)}
          aria-label={props.labels.zoomOut}
          title={props.labels.zoomOut}
        >
          <Minus size={15} />
        </button>
        <button
          className={`${btn} border-t-0`}
          onClick={() => api.current?.reset()}
          aria-label={props.labels.resetView}
          title={props.labels.resetView}
        >
          <Maximize2 size={14} />
        </button>
      </div>
      {props.caption && (
        <div className="pointer-events-none absolute end-14 top-3 max-w-md border border-hair bg-panel/95 px-3 py-1.5 text-[12px] text-ink">
          {props.caption}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-3 start-3 font-mono text-[10px] uppercase tracking-wider text-muted">
        {props.labels.hint}
      </div>
    </div>
  );
}
