import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Plus } from "lucide-react";
import {
  CACHE_LINES,
  type CacheAccess,
  type CacheState,
  type Frame,
  type VmStep,
} from "@/simulations/memory/vm";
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
import { Mover, pulseFade, smoothK } from "./motion";
import { useMotionBudget } from "./motionBudget";

export interface MemoryMachineLabels {
  cpu: string;
  ram: string;
  ssd: string;
  swap: string;
  files: string;
  physical: string;
  free: string;
  kernel: string;
  cache: string;
  table: Record<number, string>;
  region: Record<string, string>;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  memBus: string;
  pcie: string;
  die: string;
  block: Record<"regs" | "mmu" | "l1i" | "l1d" | "l2" | "l3" | "imc", string>;
}

/** What the machine shows in one step: frame contents and which parts carry traffic. */
export interface MachineState {
  frames: Array<{ top: string; sub: string; sub2?: string; color: string }>;
  /** Frame in focus. */
  active?: number;
  /** The frame itself is read or written in DRAM in this step. */
  ramFocus: boolean;
  /**
   * core = a read served inside the CPU (cache hit); mem = a read that reaches DRAM;
   * kernel = a kernel store to the frame; ssdIn / ssdOut = DMA between the SSD and the frame.
   */
  flow: "none" | "core" | "mem" | "kernel" | "ssdIn" | "ssdOut";
  cache?: CacheAccess;
  caches?: CacheState;
  /** Extra die blocks to light (registers, MMU...). */
  lit: Array<"regs" | "mmu" | "l1i" | "l1d" | "l2" | "l3" | "imc">;
  /** Pages held in swap / pagefile.sys. */
  swapUsed: number;
}

/** Address translation -> machine state. */
export function vmMachineState(
  s: VmStep | null,
  L: Pick<
    MemoryMachineLabels,
    "free" | "kernel" | "cache" | "table" | "region"
  >,
  frameCount: number,
): MachineState | null {
  if (!s) return null;
  const frames = Array.from({ length: frameCount }, (_, i) => {
    const f = s.frames[i];
    return { ...frameText(f, i, L), color: frameColor(f) };
  });
  const c = s.cache;
  const io =
    s.frame !== undefined &&
    (s.kind === "readFile" ||
      s.kind === "swapIn" ||
      (s.kind === "reclaim" && s.data.action !== "drop"));
  const flow: MachineState["flow"] = io
    ? s.kind === "reclaim"
      ? "ssdOut"
      : "ssdIn"
    : (s.kind === "walk" || s.kind === "physical") && c
      ? c.level === "RAM"
        ? "mem"
        : "core"
      : s.kind === "allocTable" || s.kind === "pteSet"
        ? "kernel"
        : "none";
  return {
    frames,
    active: s.frame,
    ramFocus: s.kind !== "tlbFill" && (!c || c.level === "RAM"),
    flow,
    cache: c,
    caches: s.caches,
    lit: ["access", "tlbHit", "tlbMiss", "pwcHit", "tlbFill", "fault"].includes(
      s.kind,
    )
      ? ["mmu", "regs"]
      : [],
    swapUsed: s.swap.filter((v) => v >= 0).length,
  };
}

const BOARD = { w: 23, d: 12.5, cx: 0, cz: 1.5 };
const CPU_P = new THREE.Vector3(7.2, 0.18, -0.4);
const MMU = new THREE.Vector3(7.2, 1.1, -0.4);
const RAM_X = [-2.6, -1.9];
const RAM_Z = 0.6;
const SSD_P = new THREE.Vector3(-8.2, 0.18, 4.6);
const LAYER_Y = 3.6;
const COLS = 5;
const TW = 2.05;
const TD = 1.25;
const GAP = 0.32;
const GAP_X = 0.8; // wider horizontal spacing so frame labels never touch
const LAYER_X0 = -7.6;
const LAYER_Z0 = -3.4;
const SWAP_P = new THREE.Vector3(-8.2, 0.55, 2.2);

const REGION_COLOR: Record<string, string> = {
  code: "#7b9cf0",
  heap: "#7fd6a8",
  stack: "#c39bf0",
  libc: "#79d0d6",
  ntdll: "#79d0d6",
};
const KIND_COLOR = {
  kernel: "#c7ccd8",
  table: "#f2c46b",
  cache: "#79d0d6",
  free: "#ffffff",
} as const;

const tileCenter = (i: number) =>
  new THREE.Vector3(
    LAYER_X0 + (i % COLS) * (TW + GAP_X) + TW / 2,
    LAYER_Y,
    LAYER_Z0 + Math.floor(i / COLS) * (TD + GAP) + TD / 2,
  );

/** What a frame holds, in short words for its label. */
export function frameText(
  f: Frame,
  i: number,
  L: Pick<
    MemoryMachineLabels,
    "free" | "kernel" | "cache" | "table" | "region"
  >,
): { top: string; sub: string; sub2?: string } {
  if (f.kind === "free") return { top: `#${i}`, sub: L.free };
  if (f.kind === "kernel") return { top: `#${i}`, sub: L.kernel };
  if (f.kind === "table") return { top: `#${i}`, sub: L.table[f.level ?? 1] };
  if (f.kind === "cache")
    return {
      top: `#${i}`,
      sub: L.region[f.region ?? ""] ?? f.region ?? "",
      sub2: L.cache,
    };
  return { top: `#${i}`, sub: L.region[f.region ?? ""] ?? f.region ?? "" };
}

export function frameColor(f: Frame) {
  if (f.kind === "user") return REGION_COLOR[f.region ?? ""] ?? "#9fb3e8";
  return KIND_COLOR[f.kind];
}

/**
 * The machine behind virtual memory: CPU with its MMU, RAM whose 4 KiB frames float above the
 * DIMMs showing their contents, and the NVMe SSD holding program files and swap.
 */
export function MemoryMachine3D({
  state,
  frameCount,
  labels,
  freeze,
}: {
  state: MachineState | null;
  frameCount: number;
  labels: MemoryMachineLabels;
  freeze?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{
    update: (s: MachineState | null) => void;
    zoom: (f: number) => void;
    reset: () => void;
  } | null>(null);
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
  const latest = useRef({ state, labels, freeze });
  latest.current = { state, labels, freeze };

  useEffect(() => {
    const el = host.current!;
    const top = false;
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
    const TARGET = new THREE.Vector3(BOARD.cx, top ? 0 : 1.2, BOARD.cz);
    const HOME = top
      ? new THREE.Vector3(BOARD.cx, 60, BOARD.cz + 0.0001)
      : new THREE.Vector3(BOARD.cx + 10, 19, BOARD.cz + 25);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    if (top) {
      controls.enableRotate = false;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
    } else {
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      controls.minPolarAngle = 0.2;
      controls.maxPolarAngle = 1.4;
    }
    const grid = new THREE.GridHelper(80, 80, palette.grid, palette.grid);
    grid.position.y = -0.01;
    scene.add(grid);
    addLights(scene);

    const tag = (text: string, cls: string, at: THREE.Vector3) => {
      const d = document.createElement("div");
      d.className = cls;
      d.textContent = text;
      d.style.pointerEvents = "none";
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
      return o;
    };
    const DEVICE =
      "font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)] whitespace-nowrap";

    // ---- Hardware ----
    const board = motherboard(kit, BOARD.w, BOARD.d);
    board.position.set(BOARD.cx, 0, BOARD.cz);
    scene.add(board);
    const chip = lgaCpu(kit);
    chip.position.copy(CPU_P);
    scene.add(chip);
    tag(L.cpu, DEVICE, CPU_P.clone().add(new THREE.Vector3(0, 0.3, 2.3)));
    for (const x of RAM_X) {
      const m = ddr5Module(kit, 4.6);
      m.position.set(x, 0.18, RAM_Z);
      scene.add(m);
    }
    tag(L.ram, DEVICE, new THREE.Vector3(RAM_X[0] - 1.5, 0.4, RAM_Z + 2.8));
    const ssd = m2Ssd(kit, 4.6);
    ssd.position.copy(SSD_P);
    scene.add(ssd);
    tag(L.ssd, DEVICE, SSD_P.clone().add(new THREE.Vector3(0, 0.3, 1.1)));
    tag(
      L.files,
      "font-mono text-[10px] text-[var(--ink-soft)] whitespace-nowrap",
      SSD_P.clone().add(new THREE.Vector3(0, 0.3, 1.6)),
    );

    // Memory bus (RAM ↔ CPU) and PCIe lanes (SSD ↔ RAM, via DMA).
    const busMat = new THREE.MeshBasicMaterial({ color: palette.link });
    const busOn = new THREE.MeshBasicMaterial({ color: palette.accent });
    // Memory bus: 8 parallel lanes from the CPU's memory controller to the DIMM slots.
    const BUS_Z = -0.4;
    const laneZ = Array.from({ length: 8 }, (_, i) => BUS_Z - 0.42 + i * 0.12);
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
    // PCIe x4: four lanes from the SSD to the memory side (DMA transfers).
    // PCIe ×4 from the M.2 slot to the CPU's PCIe root complex (DMA reaches DRAM through the CPU's memory controller).
    const pcieZ = [-0.27, -0.09, 0.09, 0.27].map((d) => SSD_P.z + d);
    const PCIE_X = CPU_P.x - 0.27;
    const pcieX = (i: number) => PCIE_X + i * 0.18;
    const CPU_EDGE_Z = CPU_P.z + 1.85;
    const pcie = pcieZ.flatMap((z, i) =>
      copperTrace(
        [
          new THREE.Vector3(SSD_P.x + 2.4, 0.19, z),
          new THREE.Vector3(pcieX(i), 0.19, z),
          new THREE.Vector3(pcieX(i), 0.19, CPU_EDGE_Z),
        ],
        0.07,
        busMat,
      ),
    );
    pcie.forEach((m) => scene.add(m));
    const SMALL =
      "font-mono text-[9px] text-[var(--ink-soft)] whitespace-nowrap";
    tag(
      L.memBus,
      SMALL,
      new THREE.Vector3((BUS_X0 + BUS_X1) / 2, 0.3, BUS_Z + 0.8),
    );
    tag(L.pcie, SMALL, new THREE.Vector3(SSD_P.x + 5.4, 0.3, SSD_P.z + 0.75));

    // ---- Physical memory layer: one tile per 4 KiB frame ----
    const rows = Math.ceil(frameCount / COLS);
    const layerLine = new THREE.LineDashedMaterial({
      color: palette.line,
      dashSize: 0.18,
      gapSize: 0.12,
    });
    const corners = [
      [LAYER_X0 - 0.3, LAYER_Z0 - 0.3],
      [LAYER_X0 + COLS * (TW + GAP_X) + 0.1, LAYER_Z0 - 0.3],
      [
        LAYER_X0 + COLS * (TW + GAP_X) + 0.1,
        LAYER_Z0 + rows * (TD + GAP) + 0.1,
      ],
      [LAYER_X0 - 0.3, LAYER_Z0 + rows * (TD + GAP) + 0.1],
      [LAYER_X0 - 0.3, LAYER_Z0 - 0.3],
    ].map(([x, z]) => new THREE.Vector3(x, LAYER_Y - 0.08, z));
    void corners;
    // Enlarged DIMM: green PCB, gold contact fingers with the key notch, DRAM chip packages.
    const pcbW = COLS * (TW + GAP_X) + 0.5;
    const pcbD = rows * (TD + GAP) + 1.0;
    const pcbX = LAYER_X0 - 0.35 + pcbW / 2;
    const pcbZ = LAYER_Z0 - 0.35 + pcbD / 2;
    const PCB_Y = LAYER_Y - 0.22;
    const pcb = box(kit, pcbW, 0.1, pcbD, {
      mat: new THREE.MeshLambertMaterial({
        color: dark ? "#1f5a40" : "#2e7d57",
      }),
    });
    pcb.position.set(pcbX, PCB_Y, pcbZ);
    scene.add(pcb);
    const gold = new THREE.MeshLambertMaterial({ color: "#d4a537" });
    const fingerZ = pcbZ + pcbD / 2 - 0.24;
    const fingers = Math.floor((pcbW - 0.6) / 0.22);
    const notch = Math.round(fingers * 0.42);
    for (let f = 0; f < fingers; f++) {
      if (Math.abs(f - notch) < 1) continue; // key notch
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.34), gold);
      g.position.set(pcbX - pcbW / 2 + 0.35 + f * 0.22, PCB_Y + 0.112, fingerZ);
      scene.add(g);
    }
    // Projection beam: from the RAM sticks on the board up to their enlarged view.
    const dimmTop = [
      new THREE.Vector3(RAM_X[0] - 0.3, 1.6, RAM_Z - 2.3),
      new THREE.Vector3(RAM_X[1] + 0.3, 1.6, RAM_Z - 2.3),
      new THREE.Vector3(RAM_X[1] + 0.3, 1.6, RAM_Z + 2.3),
      new THREE.Vector3(RAM_X[0] - 0.3, 1.6, RAM_Z + 2.3),
    ];
    const pcbCorners = [
      new THREE.Vector3(pcbX - pcbW / 2, PCB_Y - 0.05, pcbZ - pcbD / 2),
      new THREE.Vector3(pcbX + pcbW / 2, PCB_Y - 0.05, pcbZ - pcbD / 2),
      new THREE.Vector3(pcbX + pcbW / 2, PCB_Y - 0.05, pcbZ + pcbD / 2),
      new THREE.Vector3(pcbX - pcbW / 2, PCB_Y - 0.05, pcbZ + pcbD / 2),
    ];
    const tri: number[] = [];
    for (let q = 0; q < 4; q++) {
      const a = dimmTop[q];
      const b = dimmTop[(q + 1) % 4];
      const c = pcbCorners[(q + 1) % 4];
      const d = pcbCorners[q];
      tri.push(
        ...a.toArray(),
        ...b.toArray(),
        ...c.toArray(),
        ...a.toArray(),
        ...c.toArray(),
        ...d.toArray(),
      );
    }
    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
    scene.add(
      new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          color: palette.accent,
          transparent: true,
          opacity: 0.06,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    for (let q = 0; q < 4; q++) {
      const ln = polyline([dimmTop[q], pcbCorners[q]], layerLine);
      scene.add(ln);
    }
    const DIMM_TOP = new THREE.Vector3((RAM_X[0] + RAM_X[1]) / 2, 1.6, RAM_Z);
    // Into the DIMM: up the beam to the gold fingers, then across the board to the chip holding the frame.
    const intoChip = (i: number) => {
      const c = tileCenter(i);
      const gx = c.x - TW / 2 - GAP_X / 2; // board trace runs in the gap left of the chip's column
      const ty = PCB_Y + 0.13;
      return [
        DIMM_TOP.clone(),
        new THREE.Vector3(gx, ty, fingerZ),
        new THREE.Vector3(gx, ty, c.z),
        new THREE.Vector3(c.x - TW / 2, LAYER_Y + 0.08, c.z),
      ];
    };
    tag(
      L.physical,
      DEVICE,
      new THREE.Vector3(LAYER_X0 + 3.2, LAYER_Y + 0.1, LAYER_Z0 - 2.3),
    );

    const chipMat = new THREE.MeshLambertMaterial({ color: "#262b36" });
    const tiles: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshLambertMaterial;
      edges: THREE.LineSegments;
      label: HTMLElement;
      g: THREE.Group;
      color: THREE.Color;
      y: number;
    }> = [];
    for (let i = 0; i < frameCount; i++) {
      const pkg = new THREE.Mesh(
        new THREE.BoxGeometry(TW + 0.14, 0.08, TD + 0.14),
        chipMat,
      );
      pkg.position.copy(tileCenter(i)).setY(LAYER_Y - 0.12);
      scene.add(pkg);
      const g = box(kit, TW, 0.12, TD, {
        mat: new THREE.MeshLambertMaterial({ color: "#ffffff" }),
      });
      g.position.copy(tileCenter(i));
      scene.add(g);
      const mesh = g.children[0] as THREE.Mesh;
      const edges = g.children.find(
        (c) => (c as THREE.LineSegments).isLineSegments,
      ) as THREE.LineSegments;
      const d = document.createElement("div");
      d.className = "text-center leading-tight whitespace-nowrap font-mono";
      d.style.pointerEvents = "none";
      const o = new CSS2DObject(d);
      o.position.copy(tileCenter(i)).add(new THREE.Vector3(0, 0.12, 0));
      scene.add(o);
      tiles.push({
        mesh,
        mat: mesh.material as THREE.MeshLambertMaterial,
        edges,
        label: d,
        g,
        color: new THREE.Color("#ffffff"),
        y: LAYER_Y,
      });
    }

    // Swap area on the SSD: one slot per swapped page.
    const swapTag = tag(
      L.swap,
      DEVICE,
      SWAP_P.clone().add(new THREE.Vector3(0, 0, -0.7)),
    );
    void swapTag;
    const swapSlots: CSS2DObject[] = [];
    for (let i = 0; i < 4; i++) {
      const d = document.createElement("div");
      d.className = "font-mono text-[10px] font-bold";
      const o = new CSS2DObject(d);
      o.position.copy(SWAP_P).add(new THREE.Vector3(-1.2 + i * 0.8, 0, 0));
      scene.add(o);
      swapSlots.push(o);
    }

    // The walk line (MMU → frame) and the moving data packet.
    const walkMat = new THREE.LineBasicMaterial({ color: palette.accent });
    // Riser inside the projection beam: from the DIMM up to the addressed frame.
    const walkLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([DIMM_TOP, DIMM_TOP]),
      walkMat,
    );
    walkLine.renderOrder = 2;
    scene.add(walkLine);
    // One signal pulse per lane (8 on the memory bus, 4 on PCIe).
    const pulseMat = new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
    });
    const pulses = Array.from({ length: 8 }, () => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.12, 0.1),
        pulseMat,
      );
      m.visible = false;
      scene.add(m);
      return m;
    });
    const packet = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.18, 0.34),
      new THREE.MeshBasicMaterial({ color: palette.accent }),
    );
    packet.visible = false;
    scene.add(packet);
    const mover = new Mover<null>();
    let lastKey = "";
    let signals: {
      paths: THREE.Vector3[][];
      start: number;
      dur: number;
    } | null = null;
    const memRoute = (i: number) =>
      laneZ.map((z) => [
        MMU.clone(),
        new THREE.Vector3(BUS_X1, 0.26, z),
        new THREE.Vector3(BUS_X0, 0.26, z),
        ...intoChip(i),
      ]);
    // SSD → PCIe → CPU (root complex + memory controller) → memory bus → DIMM → chip.
    const pcieRoute = (i: number) =>
      pcieZ.map((z, k) => [
        new THREE.Vector3(SSD_P.x + 2.4, 0.26, z),
        new THREE.Vector3(pcieX(k), 0.26, z),
        new THREE.Vector3(pcieX(k), 0.26, CPU_EDGE_Z),
        new THREE.Vector3(BUS_X1, 0.26, laneZ[k * 2]),
        new THREE.Vector3(BUS_X0, 0.26, laneZ[k * 2]),
        ...intoChip(i),
      ]);
    const along = (pts: THREE.Vector3[], u: number) => {
      const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
      let d = THREE.MathUtils.clamp(u, 0, 1) * lens.reduce((a, b) => a + b, 0);
      for (let i = 0; i < lens.length; i++) {
        if (d <= lens[i])
          return pts[i].clone().lerp(pts[i + 1], lens[i] ? d / lens[i] : 0);
        d -= lens[i];
      }
      return pts[pts.length - 1].clone();
    };
    const ssdToFrame = (i: number) => [
      SSD_P.clone().setY(0.6),
      new THREE.Vector3(pcieX(1), 0.6, SSD_P.z),
      new THREE.Vector3(pcieX(1), 0.6, CPU_EDGE_Z),
      new THREE.Vector3(BUS_X1, 0.6, BUS_Z),
      new THREE.Vector3(BUS_X0, 0.6, BUS_Z),
      ...intoChip(i),
    ];

    // ---- Enlarged CPU die: registers, MMU (TLB + walk caches), L1i, L1d, L2, L3, memory controller ----
    const DS = 1.35; // die drawing scale
    const DIE = {
      cx: 10.2,
      cz: -3.6,
      w: 5.0 * DS,
      d: 5.0 * DS,
      y: LAYER_Y + 1.4,
    };
    const die = box(kit, DIE.w, 0.1, DIE.d, {
      mat: new THREE.MeshLambertMaterial({
        color: dark ? "#2a2f3a" : "#454c5c",
      }),
    });
    die.position.set(DIE.cx, DIE.y - 0.22, DIE.cz);
    scene.add(die);
    type BlockKey = "regs" | "mmu" | "l1i" | "l1d" | "l2" | "l3" | "imc";
    const BLOCKS: Array<[BlockKey, number, number, number, number]> = [
      ["regs", -1.6, -1.8, 1.4, 1.0],
      ["mmu", 0.05, -1.8, 1.6, 1.0],
      ["l1i", 1.65, -2.05, 1.2, 0.6],
      ["l1d", 1.65, -1.35, 1.2, 0.6],
      ["l2", 0.5, -0.4, 3.6, 0.8],
      ["l3", 0, 0.75, 4.6, 1.0],
      ["imc", 0, 1.9, 4.6, 0.6],
    ];
    const blockFill = new THREE.MeshLambertMaterial({ color: "#dfe4ee" });
    const blockOn = new THREE.MeshLambertMaterial({ color: palette.accent });
    const blocks = new Map<
      BlockKey,
      {
        mesh: THREE.Mesh;
        edges: THREE.LineSegments;
        label: HTMLElement;
        at: THREE.Vector3;
      }
    >();
    for (const [key, dx, dz, w, d] of BLOCKS) {
      const g = box(kit, w * DS, 0.1, d * DS, { mat: blockFill });
      const at = new THREE.Vector3(
        DIE.cx + dx * DS,
        DIE.y - 0.12,
        DIE.cz + dz * DS,
      );
      g.position.copy(at);
      scene.add(g);
      const lab = tag(
        "",
        "font-mono text-[9.5px] font-bold whitespace-nowrap",
        at.clone().setY(DIE.y + 0.05),
      );
      blocks.set(key, {
        mesh: g.children[0] as THREE.Mesh,
        edges: g.children[1] as THREE.LineSegments,
        label: lab.element as HTMLElement,
        at: at.clone().setY(DIE.y + 0.1),
      });
    }
    tag(
      L.die,
      DEVICE,
      new THREE.Vector3(DIE.cx, DIE.y, DIE.cz - DIE.d / 2 - 0.6),
    );
    {
      // Projection beam from the CPU package up to its enlarged die.
      const top = [-1, 1].flatMap((sx) =>
        [-1, 1].map(
          (sz) =>
            new THREE.Vector3(CPU_P.x + sx * 1.3, 0.75, CPU_P.z + sz * 1.3),
        ),
      );
      const dc = [-1, 1].flatMap((sx) =>
        [-1, 1].map(
          (sz) =>
            new THREE.Vector3(
              DIE.cx + (sx * DIE.w) / 2,
              DIE.y - 0.27,
              DIE.cz + (sz * DIE.d) / 2,
            ),
        ),
      );
      const order = [0, 1, 3, 2];
      const tri: number[] = [];
      for (let q = 0; q < 4; q++) {
        const a = top[order[q]];
        const b = top[order[(q + 1) % 4]];
        const c = dc[order[(q + 1) % 4]];
        const d = dc[order[q]];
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
    }
    const CPU_TOP = new THREE.Vector3(CPU_P.x, 0.8, CPU_P.z);
    const blockAt = (k: BlockKey) => blocks.get(k)!.at.clone();
    /** Path of a read inside the die: registers → MMU → L1 → L2 → L3 → memory controller, stopping where the line is found. */
    const dieRoute = (c: CacheAccess) => {
      const keys: BlockKey[] = ["regs", "mmu", c.kind === "i" ? "l1i" : "l1d"];
      if (c.level !== "L1") keys.push("l2");
      if (c.level === "L3" || c.level === "RAM") keys.push("l3");
      if (c.level === "RAM") keys.push("imc");
      return keys;
    };

    // ---- Camera fit ----
    const FIT = [
      new THREE.Vector3(BOARD.cx - BOARD.w / 2, 0, BOARD.cz - BOARD.d / 2),
      new THREE.Vector3(BOARD.cx + BOARD.w / 2, 0, BOARD.cz + BOARD.d / 2),
      new THREE.Vector3(BOARD.cx - BOARD.w / 2, 0, BOARD.cz + BOARD.d / 2),
      new THREE.Vector3(BOARD.cx + BOARD.w / 2, 0, BOARD.cz - BOARD.d / 2),
      new THREE.Vector3(LAYER_X0, LAYER_Y + 0.6, LAYER_Z0 - 1),
      new THREE.Vector3(
        LAYER_X0 + COLS * (TW + GAP_X),
        LAYER_Y + 0.6,
        LAYER_Z0 + rows * (TD + GAP),
      ),
      new THREE.Vector3(10.2 + 3.4, LAYER_Y + 1.4, -3.6 - 4.2),
      new THREE.Vector3(10.2 + 3.4, LAYER_Y + 1.4, -3.6 + 3.4),
    ];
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
      const cr = (a + b) / 2;
      const cu = (c + d) / 2;
      Object.assign(camera, {
        left: cr - w / 2,
        right: cr + w / 2,
        top: cu + h / 2,
        bottom: cu - h / 2,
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

    const draw = () => {
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };

    const update = (m: MachineState | null) => {
      // Rebuild only when the step really changes, so a redraw never restarts the movement.
      const key = JSON.stringify(m);
      if (key === lastKey) return;
      lastKey = key;
      const active = m?.active;
      tiles.forEach((t, i) => {
        const f = m?.frames[i] ?? { top: `#${i}`, sub: "", color: "#ffffff" };
        t.color.set(f.color);
        const on = active === i && !!m?.ramFocus;
        t.edges.material = on ? walkMat : kit.line;
        t.y = on ? LAYER_Y + 0.25 : LAYER_Y;
        t.label.replaceChildren();
        const a = document.createElement("div");
        a.style.cssText = `font-size:9.5px;font-weight:700;color:${on ? "var(--active)" : "#1f2937"}`;
        a.textContent = f.top;
        const b = document.createElement("div");
        b.style.cssText = "font-size:9.5px;color:#374151";
        b.textContent = f.sub;
        t.label.append(a, b);
        if (f.sub2) {
          const c = document.createElement("div");
          c.style.cssText = "font-size:9px;color:#374151";
          c.textContent = f.sub2;
          t.label.append(c);
        }
      });
      const flow = m?.flow ?? "none";
      const c = m?.cache;
      // DRAM and the memory bus are used by a read that missed every cache, or by a kernel store.
      const showLine =
        active !== undefined && (flow === "mem" || flow === "kernel");
      const inDie: BlockKey[] =
        flow === "core" || flow === "mem"
          ? c
            ? dieRoute(c)
            : ["regs", "mmu", "imc"]
          : [];
      // Die blocks: the path taken is outlined, the level that had the line is filled.
      const litBlocks = new Set<BlockKey>([...inDie, ...(m?.lit ?? [])]);
      const io =
        active !== undefined && (flow === "ssdIn" || flow === "ssdOut");
      if (io || showLine) litBlocks.add("imc");
      const hitBlock: BlockKey | null =
        c && c.level !== "RAM" ? inDie[inDie.length - 1] : null;
      for (const [k, b] of blocks) {
        b.mesh.material = k === hitBlock ? blockOn : blockFill;
        b.edges.material = litBlocks.has(k) ? walkMat : kit.line;
        const cacheKey =
          k === "l1i" || k === "l1d" || k === "l2" || k === "l3" ? k : null;
        const name = L.block[k];
        if (cacheKey && m?.caches) {
          const looked = inDie.includes(k);
          b.label.textContent = `${name} ${m.caches[cacheKey].length}/${CACHE_LINES[cacheKey]}${looked ? (k === hitBlock ? " ✓" : " ✗") : ""}`;
          b.label.style.color = looked
            ? k === hitBlock
              ? "#15803d"
              : "#b91c1c"
            : "#1f2937";
        } else {
          b.label.textContent = name;
          b.label.style.color = litBlocks.has(k) ? "var(--active)" : "#1f2937";
        }
      }
      walkLine.visible = showLine || io;
      if (showLine || io) walkLine.geometry.setFromPoints(intoChip(active!));
      memBus.forEach((x) => (x.material = showLine || io ? busOn : busMat));
      // Signal pulses travel every lane of the bus in use, then up to the frame.
      const diePath = inDie.map(blockAt);
      if (showLine)
        signals = {
          paths: memRoute(active!).map((p) =>
            diePath.length ? [...diePath, CPU_TOP.clone(), ...p.slice(1)] : p,
          ),
          start: performance.now(),
          dur: 1300,
        };
      else if (flow === "core" && diePath.length)
        signals = { paths: [diePath], start: performance.now(), dur: 800 };
      else if (io)
        signals = {
          paths:
            flow === "ssdOut"
              ? pcieRoute(active!).map((p) => [...p].reverse())
              : pcieRoute(active!),
          start: performance.now(),
          dur: 1100,
        };
      else signals = null;
      pulses.forEach(
        (x, i) => (x.visible = !!signals && i < signals.paths.length),
      );
      pcie.forEach((x) => (x.material = io ? busOn : busMat));
      // The 4 KiB page moving between the SSD and a frame.
      if (io) {
        const p = ssdToFrame(active!);
        mover.go(
          [{ path: flow === "ssdOut" ? [...p].reverse() : p, data: null }],
          budget.current,
        );
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
      }
      const used = m?.swapUsed ?? 0;
      swapSlots.forEach((o, i) => {
        const el2 = o.element as HTMLElement;
        el2.textContent = i < used ? "▣" : "";
        el2.style.color = "#16a34a";
      });
      draw();
    };

    let raf = 0;
    let lastFrame = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      const now = performance.now();
      const dt = Math.min(100, now - lastFrame);
      lastFrame = now;
      const fzAll = latest.current.freeze;
      const k = fzAll !== undefined ? 1 : smoothK(dt, Math.max(60, budget.current / 5));
      if (signals) {
        const sg = signals;
        const fz = latest.current.freeze;
        // The pulses fit in the step's time, fade in and out, and repeat while the step is shown.
        const dur = Math.min(sg.dur, budget.current);
        const kk = fz !== undefined ? fz : (now - sg.start) / dur;
        pulseMat.opacity = pulseFade(Math.min(1, kk));
        sg.paths.forEach((path, i) =>
          pulses[i].position.copy(
            along(path, Math.min(1, kk * (1 - i * 0.012))),
          ),
        );
        if (kk >= 1.25 && fz === undefined) sg.start = now;
      }
      // The page: eased, and continuing from where it is if the step changes mid-flight.
      if (mover.active || fzAll !== undefined) {
        const leg = mover.tick(now, fzAll);
        packet.position.copy(mover.pos);
        if (!leg && fzAll === undefined) packet.visible = false;
      }
      // Frames fade to their new colour and rise or settle instead of changing in one frame.
      tiles.forEach((t) => {
        t.mat.color.lerp(t.color, k);
        t.g.position.y += (t.y - t.g.position.y) * k;
      });
      draw();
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
    update(latest.current.state);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labelRenderer.domElement);
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, frameCount]);

  useEffect(() => {
    api.current?.update(state);
  }, [state]);

  const btn =
    "grid h-8 w-8 place-items-center border border-border bg-surface text-muted hover:text-text";
  return (
    <div
      className="relative h-full min-h-0 w-full overflow-hidden"
      role="img"
      aria-label={labels.hint}
    >
      <div
        ref={host}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />
      <div className="absolute bottom-3 end-3 flex flex-col">
        <button
          className={btn}
          onClick={() => api.current?.zoom(1.25)}
          aria-label={labels.zoomIn}
          title={labels.zoomIn}
        >
          <Plus size={15} />
        </button>
        <button
          className={`${btn} border-t-0`}
          onClick={() => api.current?.zoom(0.8)}
          aria-label={labels.zoomOut}
          title={labels.zoomOut}
        >
          <Minus size={15} />
        </button>
        <button
          className={`${btn} border-t-0`}
          onClick={() => api.current?.reset()}
          aria-label={labels.resetView}
          title={labels.resetView}
        >
          <Maximize2 size={14} />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-3 start-3 font-mono text-[10px] uppercase tracking-wider text-muted">
        {labels.hint}
      </div>
    </div>
  );
}
