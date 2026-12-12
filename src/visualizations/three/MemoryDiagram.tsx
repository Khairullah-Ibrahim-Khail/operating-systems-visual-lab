import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Move, Plus } from "lucide-react";
import {
  CACHE_LINES,
  type CacheAccess,
  type Frame,
  type VmKind,
  type VmStep,
} from "@/simulations/memory/vm";
import {
  PALETTES,
  addLights,
  box,
  kernelModule,
  lgaCpu,
  m2Ssd,
  makeKit,
  moduleGlyph,
  polyline,
} from "./hardware";
import { eventColor, type EventKind } from "../eventColors";
import { Mover } from "./motion";
import { useMotionBudget } from "./motionBudget";
import {
  frameColor,
  frameText,
  type MemoryMachineLabels,
} from "./MemoryMachine3D";

export interface MemoryDiagramLabels extends Pick<
  MemoryMachineLabels,
  "free" | "kernel" | "table" | "region"
> {
  /** Short name of cached file pages (fits on a frame tile). */
  cache: string;
  cpu: string;
  mmu: string;
  tlbHit: string;
  tlbMiss: string;
  tlbCount: string;
  notCreated: string;
  notPresent: string;
  handler: string;
  kernelSub: string;
  ram: string;
  ssd: string;
  ssdSub: string;
  swapUse: string;
  op: Record<string, string>;
  packet: {
    pte: string;
    fault: string;
    newTable: string;
    zeros: string;
    map: string;
    page: string;
    drop: string;
    doorbell: string;
  };
  regs: string;
  hit: string;
  miss: string;
  lines: string;
  imc: string;
  imcSub: string;
  irq: string;
  pwc: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

interface Props {
  step: VmStep | null;
  frameCount: number;
  labels: MemoryDiagramLabels;
  freeze?: number;
}

// The isometric camera looks from (1, 1, 1). Layout is done in *screen* units: R to the right, u up.
const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const S3 = Math.sqrt(3);
const at = (R: number, u: number, y = 0) =>
  new THREE.Vector3((R * S2 - u * S6) / 2, y, (-R * S2 - u * S6) / 2);
const UP = new THREE.Vector3(-1, 0, -1).normalize();

// ---- Layout (screen units) ----
const P = {
  cpu: [-24.5, 0],
  mmu: [-19, 0],
  l1i: [-13.5, 3.4],
  l1d: [-13.5, 0],
  l2: [-9, 0],
  l3: [-4.5, 0],
  imc: [0.5, 0],
  t4: [-15, 6.8],
  t3: [-9.5, 6.8],
  t2: [-4, 6.8],
  t1: [1.5, 6.8],
  handler: [-9, -3.9],
  ssd: [-16, -7.6],
} as const;
const CACHE_KEYS = ["l1i", "l1d", "l2", "l3"] as const;
const G = { left: 5, top: 2.2, tw: 3.0, th: 1.8, gx: 0.5, gy: 0.5, cols: 5 };
const tileRU = (i: number): [number, number] => [
  G.left + (i % G.cols) * (G.tw + G.gx) + G.tw / 2,
  G.top - Math.floor(i / G.cols) * (G.th + G.gy) - G.th / 2,
];
const TABLE_KEYS = ["t4", "t3", "t2", "t1"] as const;

/** Colour of each kind of step — the same event colours the CPU scheduling diagram uses. */
function eventOf(s: VmStep): EventKind {
  const m: Record<VmKind, EventKind> = {
    access: "arrival",
    tlbHit: "run",
    physical: "run",
    tlbMiss: "decision",
    stlbHit: "run",
    stlbMiss: "decision",
    adSet: "decision",
    nvmeSubmit: "io",
    irq: "interrupt",
    walk: "decision",
    pwcHit: "decision",
    tlbFill: "decision",
    fault: "interrupt",
    allocTable: "exit",
    zeroFill: "exit",
    mapCache: "exit",
    pteSet: "exit",
    readFile: "io",
    swapIn: "io",
    reclaim: "io",
  };
  if (s.kind === "reclaim" && s.data.action === "drop") return "exit";
  return m[s.kind];
}

const hex = (n: number) => `0x${n.toString(16)}`;

/**
 * 2D diagram of address translation, drawn like the CPU scheduling diagram: separate parts
 * (CPU core, MMU with TLB, the four page tables, the page-fault handler, RAM frames, SSD),
 * dashed links routed at right angles, and a packet travelling the link in use.
 */
export function MemoryDiagram({ step, frameCount, labels, freeze }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{
    update: (s: VmStep | null) => void;
    zoom: (f: number) => void;
    reset: () => void;
  } | null>(null);
  const latest = useRef({ step, labels, freeze });
  latest.current = { step, labels, freeze };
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

  useEffect(() => {
    const el = host.current!;
    const palette = PALETTES[dark ? "dark" : "light"];
    const kit = makeKit(palette);
    const L = latest.current.labels;
    const accentLine = new THREE.LineBasicMaterial({ color: palette.accent });
    const linkOff = new THREE.LineDashedMaterial({
      color: palette.link,
      dashSize: 0.22,
      gapSize: 0.16,
    });
    const linkOn = new THREE.LineDashedMaterial({
      color: palette.accent,
      dashSize: 0.22,
      gapSize: 0.16,
    });
    const headOff = new THREE.MeshBasicMaterial({
      color: palette.link,
      side: THREE.DoubleSide,
    });
    const headOn = new THREE.MeshBasicMaterial({
      color: palette.accent,
      side: THREE.DoubleSide,
    });
    const moduleOn = new THREE.MeshLambertMaterial({
      color: dark ? "#25386e" : "#d6e2ff",
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const packetMat = new THREE.MeshBasicMaterial({ color: palette.accent });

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
    const HOME = new THREE.Vector3(30, 30, 30);
    const TARGET = new THREE.Vector3(0, 0, 0);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableRotate = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    const grid = new THREE.GridHelper(120, 120, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);

    // Parts that light up, by key.
    const regions = new Map<
      string,
      Array<{
        obj: THREE.Mesh | THREE.Line;
        base: THREE.Material;
        on: THREE.Material;
      }>
    >();
    const mark = (
      r: string,
      obj: THREE.Mesh | THREE.Line,
      base: THREE.Material,
      on: THREE.Material,
    ) => {
      if (!regions.has(r)) regions.set(r, []);
      regions.get(r)!.push({ obj, base, on });
    };
    const edgesOf = (g: THREE.Object3D, r: string) =>
      g.traverse((o) => {
        if ((o as THREE.LineSegments).isLineSegments)
          mark(r, o as THREE.LineSegments, kit.line, accentLine);
      });
    const add = (o: THREE.Object3D, p: THREE.Vector3, scale = 1) => {
      o.position.copy(p);
      o.scale.setScalar(scale);
      scene.add(o);
      return o;
    };
    const css = (cls: string) => {
      const d = document.createElement("div");
      d.className = cls;
      d.style.pointerEvents = "none";
      return new CSS2DObject(d);
    };
    // Name + small grey line under a part.
    const nodeLabels = new Map<
      string,
      { name: HTMLElement; sub: HTMLElement }
    >();
    const nodeLabel = (
      key: string,
      R: number,
      u: number,
      name: string,
      sub = "",
    ) => {
      const lab = css("text-center leading-tight whitespace-nowrap");
      lab.position.copy(at(R, u));
      const n = document.createElement("div");
      n.style.cssText =
        "font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)";
      n.textContent = name;
      const s2 = document.createElement("div");
      s2.style.cssText =
        "font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)";
      s2.textContent = sub;
      lab.element.append(n, s2);
      scene.add(lab);
      nodeLabels.set(key, { name: n, sub: s2 });
    };
    const DROP = 1.55; // labels hang this far (screen units) under their part

    // ---- Parts ----
    const cpu = add(lgaCpu(kit), at(P.cpu[0], P.cpu[1]), 0.85);
    edgesOf(cpu, "cpu");
    nodeLabel("cpu", P.cpu[0], P.cpu[1] - DROP - 0.3, L.cpu);
    // Register file of the core, above it.
    const regsLab = css("whitespace-nowrap");
    regsLab.position.copy(at(P.cpu[0] - 1, P.cpu[1] + 3.7));
    Object.assign((regsLab.element as HTMLElement).style, {
      fontFamily: "var(--font-tech)",
      fontSize: "10.5px",
      lineHeight: "1.35",
    });
    scene.add(regsLab);

    // Integrated memory controller: turns a line request into DDR5 commands on the memory bus.
    {
      const g = add(
        box(kit, 1.6, 0.26, 1.6, { mat: kit.chip }),
        at(P.imc[0], P.imc[1]),
      );
      edgesOf(g, "imc");
      nodeLabel("imc", P.imc[0], P.imc[1] + 1.75, L.imc, L.imcSub);
    }
    // Cache hierarchy: SRAM arrays, drawn as chips with a cell grid.
    const cacheName: Record<(typeof CACHE_KEYS)[number], string> = {
      l1i: "L1i",
      l1d: "L1d",
      l2: "L2",
      l3: "L3",
    };
    for (const k of CACHE_KEYS) {
      const [R, u] = P[k];
      const g = add(box(kit, 1.8, 0.22, 1.8, { mat: kit.fill }), at(R, u));
      edgesOf(g, k);
      mark(`${k}:fill`, g.children[0] as THREE.Mesh, kit.fill, moduleOn);
      for (let r = 1; r < 4; r++) {
        const d = -0.9 + r * 0.45;
        g.add(
          polyline(
            [
              new THREE.Vector3(-0.75, 0.23, d),
              new THREE.Vector3(0.75, 0.23, d),
            ],
            kit.line,
          ),
        );
        g.add(
          polyline(
            [
              new THREE.Vector3(d, 0.23, -0.75),
              new THREE.Vector3(d, 0.23, 0.75),
            ],
            kit.line,
          ),
        );
      }
      nodeLabel(k, R, u - DROP, cacheName[k]);
    }

    const mmu = add(
      box(kit, 2.0, 0.3, 2.0, { mat: kit.chip }),
      at(P.mmu[0], P.mmu[1]),
    );
    edgesOf(mmu, "mmu");
    for (let r = 0; r < 4; r++) {
      // TLB rows drawn on the chip
      const z = -0.6 + r * 0.4;
      mmu.add(
        polyline(
          [new THREE.Vector3(-0.65, 0.31, z), new THREE.Vector3(0.65, 0.31, z)],
          kit.line,
        ),
      );
    }
    nodeLabel("mmu", P.mmu[0], P.mmu[1] - DROP, L.mmu);

    TABLE_KEYS.forEach((k, l) => {
      const [R, u] = P[k];
      const g = add(box(kit, 1.7, 0.16, 1.7, { mat: kit.fill }), at(R, u));
      edgesOf(g, k);
      mark(k, g.children[0] as THREE.Mesh, kit.fill, moduleOn);
      for (let r = 0; r < 3; r++) {
        const z = -0.45 + r * 0.45;
        const ln = polyline(
          [new THREE.Vector3(-0.5, 0.17, z), new THREE.Vector3(0.5, 0.17, z)],
          kit.line,
        );
        g.add(ln);
        mark(k, ln, kit.line, accentLine);
      }
      nodeLabel(k, R, u - DROP, L.table[4 - l]);
    });

    const handler = add(
      kernelModule(kit, 1.8, 1.8),
      at(P.handler[0], P.handler[1]),
    );
    edgesOf(handler, "handler");
    mark("handler", handler.children[0] as THREE.Mesh, kit.fill, moduleOn);
    const glyph = moduleGlyph("handler", 1.25, 0.226, kit.line);
    handler.add(glyph);
    glyph.traverse((o) => {
      if ((o as THREE.Line).isLine)
        mark("handler", o as THREE.Line, kit.line, accentLine);
    });
    nodeLabel(
      "handler",
      P.handler[0],
      P.handler[1] - DROP,
      L.handler,
      L.kernelSub,
    );

    const ssd = add(m2Ssd(kit, 4.6), at(P.ssd[0], P.ssd[1]), 0.9);
    ssd.rotation.y = Math.PI / 4; // long side along screen-right, where its wires attach
    edgesOf(ssd, "ssd");
    nodeLabel("ssd", P.ssd[0], P.ssd[1] - DROP, L.ssd, L.ssdSub);

    // RAM: one tile per 4 KiB frame, in a dashed outline.
    const rows = Math.ceil(frameCount / G.cols);
    const gRight = G.left + G.cols * (G.tw + G.gx) - G.gx;
    const gBottom = G.top - rows * (G.th + G.gy) + G.gy;
    const outline = polyline(
      [
        [G.left - 0.45, G.top + 0.45],
        [gRight + 0.45, G.top + 0.45],
        [gRight + 0.45, gBottom - 0.45],
        [G.left - 0.45, gBottom - 0.45],
        [G.left - 0.45, G.top + 0.45],
      ].map(([R, u]) => at(R, u, 0.03)),
      new THREE.LineDashedMaterial({
        color: palette.line,
        dashSize: 0.2,
        gapSize: 0.12,
      }),
    );
    scene.add(outline);
    mark("ram", outline, outline.material as THREE.Material, linkOn);
    {
      // Name of the RAM block: above its outline, left-aligned, clear of every link.
      const lab = css("whitespace-nowrap");
      lab.center.set(0, 0.5);
      lab.position.copy(at(G.left + 3.6, gBottom - 1.15));
      const n = document.createElement("div");
      n.style.cssText =
        "font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)";
      n.textContent = L.ram;
      lab.element.append(n);
      scene.add(lab);
      nodeLabels.set("ram", { name: n, sub: document.createElement("div") });
    }

    const tiles: Array<{
      g: THREE.Object3D;
      mat: THREE.MeshLambertMaterial;
      edges: THREE.LineSegments;
      label: HTMLElement;
    }> = [];
    for (let i = 0; i < frameCount; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
      // Edges along screen-right and screen-up, so a tile reads as a rectangle on screen.
      const g = box(kit, G.tw, 0.1, G.th * S3, { mat });
      g.rotation.y = Math.PI / 4;
      g.position.copy(at(...tileRU(i), 0.05));
      scene.add(g);
      const lab = css("text-center leading-tight whitespace-nowrap font-mono");
      lab.position.copy(at(...tileRU(i), 0.2));
      scene.add(lab);
      tiles.push({
        g,
        mat,
        edges: g.children[1] as THREE.LineSegments,
        label: lab.element as HTMLElement,
      });
    }

    // ---- Links (screen polylines; every segment horizontal or vertical) ----
    const [cR, cu] = P.cpu;
    const [mR, mu] = P.mmu;
    const [hR, hu] = P.handler;
    const [sR, su] = P.ssd;
    const LINKS: Record<string, Array<[number, number]>> = {
      va: [
        [cR + 2.3, cu],
        [mR - 1.6, mu],
      ],
      cr3: [
        [mR, mu + 1.4],
        [mR, P.t4[1]],
        [P.t4[0] - 1.5, P.t4[1]],
      ],
      w3: [
        [P.t4[0] + 1.5, P.t4[1]],
        [P.t3[0] - 1.5, P.t3[1]],
      ],
      w2: [
        [P.t3[0] + 1.5, P.t3[1]],
        [P.t2[0] - 1.5, P.t2[1]],
      ],
      w1: [
        [P.t2[0] + 1.5, P.t2[1]],
        [P.t1[0] - 1.5, P.t1[1]],
      ],
      leaf: [
        [P.t1[0] + 1.5, P.t1[1]],
        [G.left + (G.tw + G.gx) - G.gx / 2, P.t1[1]],
        [G.left + (G.tw + G.gx) - G.gx / 2, G.top + 0.45],
      ],
      toL1d: [
        [mR + 1.6, mu],
        [P.l1d[0] - 1.4, P.l1d[1]],
      ],
      toL1i: [
        [mR + 0.8, mu + 1.2],
        [mR + 0.8, P.l1i[1]],
        [P.l1i[0] - 1.4, P.l1i[1]],
      ],
      l1iToL2: [
        [P.l1i[0] + 1.4, P.l1i[1]],
        [P.l2[0], P.l1i[1]],
        [P.l2[0], P.l2[1] + 1.0],
      ],
      l1dToL2: [
        [P.l1d[0] + 1.4, 0],
        [P.l2[0] - 1.4, 0],
      ],
      l2ToL3: [
        [P.l2[0] + 1.4, 0],
        [P.l3[0] - 1.4, 0],
      ],
      l3ToImc: [
        [P.l3[0] + 1.4, 0],
        [P.imc[0] - 1.3, 0],
      ],
      mem: [
        [P.imc[0] + 1.3, 0],
        [G.left - 0.45, 0],
      ],
      irq: [
        [sR - 2.3, su],
        [cR + 2.4, su],
        [cR + 2.4, cu - 0.9],
        [cR + 1.6, cu - 0.9],
      ],
      fault: [
        [mR, mu - 1.4],
        [mR, hu],
        [hR - 1.5, hu],
      ],
      // Kernel stores leave the core through the memory controller (the caches on the way are not drawn).
      kfix: [
        [hR + 1.5, hu],
        [P.imc[0] - 0.6, hu],
        [P.imc[0] - 0.6, P.imc[1] - 0.95],
      ],
      // PCIe ×4 from the SSD to the CPU's root complex, next to the memory controller (both directions).
      pcie: [
        [sR + 2.3, su],
        [P.imc[0] + 0.6, su],
        [P.imc[0] + 0.6, P.imc[1] - 0.95],
      ],
    };
    const linkPts = (k: string, y = 0.04) =>
      LINKS[k].map(([R, u]) => at(R, u, y));
    // Buses that carry data both ways get an arrowhead at each end.
    const BOTH = new Set(["pcie", "mem"]);
    for (const k of Object.keys(LINKS)) {
      const ground = linkPts(k);
      const line = polyline(ground, linkOff);
      scene.add(line);
      mark(`link:${k}`, line, linkOff, linkOn);
      const heads: Array<[THREE.Vector3, THREE.Vector3]> = [
        [ground[ground.length - 1], ground[ground.length - 2]],
      ];
      if (BOTH.has(k)) heads.push([ground[0], ground[1]]);
      for (const [end, prev] of heads) {
        const dir = end.clone().sub(prev).normalize();
        const geo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.2, 0, -0.42),
          new THREE.Vector3(0.2, 0, -0.42),
        ]);
        geo.setIndex([0, 1, 2]);
        const head = new THREE.Mesh(geo, headOff);
        head.position.copy(end);
        head.rotation.y = Math.atan2(dir.x, dir.z);
        scene.add(head);
        mark(`link:${k}`, head, headOff, headOn);
      }
    }
    {
      const t = css("font-mono text-[10px] whitespace-nowrap");
      t.center.set(0, 0.5);
      t.position.copy(at(cR + 2.75, (su + cu) / 2 - 1.5));
      Object.assign((t.element as HTMLElement).style, {
        color: "var(--ink-soft)",
      });
      (t.element as HTMLElement).textContent = L.irq;
      scene.add(t);
    }
    const cr3Tag = css("font-mono text-[10px] font-bold whitespace-nowrap");
    cr3Tag.position.copy(at(mR - 1.3, 3.4));
    (cr3Tag.element as HTMLElement).style.color = "var(--ink-soft)";
    scene.add(cr3Tag);

    // ---- Packet: what travels on the link in use ----
    const packet = new THREE.Group();
    const pbox = box(kit, 1.0, 0.12, 0.7, { mat: packetMat });
    packet.add(pbox);
    const ptag = css("font-mono text-[10.5px] font-bold whitespace-nowrap");
    ptag.position.set(0, 0.5, 0);
    packet.add(ptag);
    packet.visible = false;
    scene.add(packet);
    const mover = new Mover<null>();
    let lastKey = "";
    const LIFT = 0.45;
    const lift = (k: string) => linkPts(k, LIFT);
    const tileTop = (i: number) => at(...tileRU(i), LIFT);
    const node = (k: keyof typeof P) => at(P[k][0], P[k][1], LIFT);

    // ---- Camera fit ----
    const FIT = [
      at(-30, 8.5),
      at(23, 8.5),
      at(-30, -10),
      at(23, -10),
      at(-30, gBottom - 2.6),
      at(23, gBottom - 2.6),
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
      let w = b - a;
      let h = d - c;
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
    const draw = () => {
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };

    // ---- Per-step update ----
    const update = (s: VmStep | null) => {
      // Rebuild only when the step really changes, so a redraw never restarts the movement.
      const key = JSON.stringify(s);
      if (key === lastKey) return;
      lastKey = key;
      const Lc = latest.current.labels;
      const active = s ? eventColor(eventOf(s), dark) : palette.accent;
      for (const m of [accentLine, linkOn, headOn, packetMat])
        m.color.set(active);
      moduleOn.color
        .set(active)
        .lerp(new THREE.Color(palette.bg), dark ? 0.55 : 0.78);

      // What lights up, and what travels where.
      const lit = new Set<string>();
      let path: THREE.Vector3[] | null = null;
      let ptext = "";
      let hot: number | undefined = s?.frame;
      const f = s?.frame;
      /** Path of a memory read through the caches: stops at the level that has the line, or reaches RAM. */
      const viaCaches = (c: CacheAccess, frame: number | undefined) => {
        const keys = [c.kind === "i" ? "toL1i" : "toL1d"];
        const nodes: string[] = [c.kind === "i" ? "l1i" : "l1d"];
        if (c.level !== "L1")
          (keys.push(c.kind === "i" ? "l1iToL2" : "l1dToL2"), nodes.push("l2"));
        if (c.level === "L3" || c.level === "RAM")
          (keys.push("l2ToL3"), nodes.push("l3"));
        if (c.level === "RAM")
          (keys.push("l3ToImc", "mem"), nodes.push("imc", "ram"));
        keys.forEach((k) => lit.add(`link:${k}`));
        nodes.forEach((k) => lit.add(k));
        const last = nodes[nodes.length - 1];
        if (last !== "ram") lit.add(`${last}:fill`);
        const end =
          last === "ram" ? tileTop(frame!) : node(last as keyof typeof P);
        return [node("mmu"), ...keys.flatMap((k) => lift(k)), end];
      };
      if (s) {
        const lvl = s.level ?? 0;
        switch (s.kind) {
          case "access":
            lit.add("cpu").add("link:va").add("mmu");
            path = [node("cpu"), ...lift("va"), node("mmu")];
            ptext = `${Lc.op[s.op]} ${hex(s.va)}`;
            break;
          case "tlbHit":
          case "tlbMiss":
          case "stlbHit":
          case "stlbMiss":
          case "adSet":
            lit.add("mmu");
            break;
          case "nvmeSubmit":
            // The kernel writes the SSD's doorbell register over PCIe.
            lit.add("handler").add("imc").add("link:pcie").add("ssd");
            path = [node("imc"), ...lift("pcie"), node("ssd")];
            ptext = Lc.packet.doorbell;
            break;
          case "irq":
            // The SSD's MSI-X interrupt tells the CPU the transfer is done.
            lit.add("ssd").add("link:irq").add("cpu").add("handler");
            break;
          case "walk": {
            // The MMU reads one 8-byte entry of this table; the read goes through the data caches.
            const k = TABLE_KEYS[4 - lvl];
            const link = lvl === 4 ? "cr3" : `w${lvl}`;
            lit.add("mmu").add(k).add(`link:${link}`);
            if (s.cache) path = viaCaches(s.cache, f);
            hot = s.cache?.level === "RAM" ? f : undefined;
            ptext = `[${s.data.index}]`;
            break;
          }
          case "pwcHit":
            lit.add("mmu").add(TABLE_KEYS[4 - lvl]);
            break;
          case "fault":
            lit.add("mmu").add("handler").add("link:fault");
            path = [...lift("fault"), node("handler")];
            ptext = Lc.packet.fault;
            break;
          case "allocTable":
          case "zeroFill":
            // The kernel zeroes the frame: stores go out through the memory controller to DRAM.
            lit
              .add("handler")
              .add("link:kfix")
              .add("imc")
              .add("link:mem")
              .add("ram");
            if (s.kind === "allocTable") lit.add(TABLE_KEYS[4 - lvl]);
            path = [
              node("handler"),
              ...lift("kfix"),
              node("imc"),
              ...lift("mem"),
              tileTop(f!),
            ];
            ptext =
              s.kind === "allocTable" ? Lc.packet.newTable : Lc.packet.zeros;
            break;
          case "mapCache":
            // The page is already in a frame: nothing is copied, only the mapping is made.
            lit.add("handler").add("ram");
            break;
          case "readFile":
          case "swapIn":
            // DMA into the frame; the completion interrupt is its own step.
            lit
              .add("handler")
              .add("ssd")
              .add("link:pcie")
              .add("imc")
              .add("link:mem")
              .add("ram");
            path = [
              node("ssd"),
              ...lift("pcie"),
              node("imc"),
              ...lift("mem"),
              tileTop(f!),
            ];
            ptext = Lc.packet.page;
            break;
          case "reclaim":
            lit.add("handler").add("ram");
            if (s.data.action === "drop") ptext = "";
            else {
              lit.add("ssd").add("link:pcie").add("imc").add("link:mem");
              path = [
                tileTop(f!),
                ...lift("mem").reverse(),
                node("imc"),
                ...lift("pcie").reverse(),
                node("ssd"),
              ];
              ptext = Lc.packet.page;
            }
            break;
          case "pteSet":
            // The page-table entry lives in the PT's frame in RAM.
            lit
              .add("handler")
              .add("link:kfix")
              .add("imc")
              .add("link:mem")
              .add("ram")
              .add("t1");
            hot = s.path[3] ?? undefined;
            if (hot !== undefined)
              path = [
                node("handler"),
                ...lift("kfix"),
                node("imc"),
                ...lift("mem"),
                tileTop(hot),
              ];
            ptext = Lc.packet.pte;
            break;
          case "tlbFill":
            lit
              .add("mmu")
              .add("t4")
              .add("t3")
              .add("t2")
              .add("t1")
              .add("link:cr3")
              .add("link:w3")
              .add("link:w2")
              .add("link:w1")
              .add("link:leaf");
            path = [node("t1"), ...lift("leaf"), tileTop(f!)];
            ptext = `#${f}`;
            break;
          case "physical":
            lit.add("mmu").add("cpu");
            if (s.cache) path = viaCaches(s.cache, f);
            if (s.cache?.level !== "RAM") hot = undefined;
            ptext = `PA ${hex(s.pa ?? 0)}`;
            break;
        }
      }
      for (const [key, items] of regions)
        for (const it of items)
          it.obj.material = lit.has(key) ? it.on : it.base;
      for (const [key, lab] of nodeLabels)
        lab.name.style.color = lit.has(key) ? active : "var(--ink)";

      // Labels that carry state.
      const lb = nodeLabels;
      lb.get("cpu")!.sub.textContent = "";
      const tlbSub =
        s?.kind === "tlbHit"
          ? `${Lc.tlbHit} → #${s.frame}`
          : s?.kind === "tlbMiss"
            ? Lc.tlbMiss
            : Lc.tlbCount
                .replace("{n}", String(s?.tlb.length ?? 0))
                .replace(" entries", "");
      lb.get("mmu")!.sub.textContent = tlbSub;
      lb.get("mmu")!.sub.style.color =
        s?.kind === "tlbHit" || s?.kind === "tlbMiss"
          ? active
          : "var(--ink-soft)";
      TABLE_KEYS.forEach((k, l) => {
        const fr = s?.path?.[l];
        const sub = lb.get(k)!.sub;
        const missing =
          s?.kind === "walk" && s.level === 4 - l && !s.data.present;
        if (missing) sub.innerHTML = `[${s!.idx[l]}]<br>${Lc.notPresent}`;
        else
          sub.textContent = !s
            ? ""
            : fr === null || fr === undefined
              ? Lc.notCreated
              : `#${fr} · [${s.idx[l]}]`;
        sub.style.color = missing
          ? eventColor("interrupt", dark)
          : "var(--ink-soft)";
      });
      const swapped = (s?.swap ?? []).filter((v) => v >= 0).length;
      lb.get("ssd")!.sub.textContent = swapped
        ? Lc.swapUse.replace("{n}", String(swapped))
        : Lc.ssdSub;
      (cr3Tag.element as HTMLElement).textContent = `CR3 = #${s?.cr3 ?? 3}`;
      for (const k of CACHE_KEYS) {
        const n = s?.caches[k].length ?? 0;
        const sub = lb.get(k)!.sub;
        const c = s?.cache;
        const looked = c && lit.has(k);
        const isHit = looked && lit.has(`${k}:fill`);
        sub.textContent =
          `${n}/${CACHE_LINES[k]}` +
          (looked ? ` · ${isHit ? Lc.hit : Lc.miss}` : "");
        sub.style.color = looked
          ? isHit
            ? eventColor("run", dark)
            : eventColor("interrupt", dark)
          : "var(--ink-soft)";
      }
      if (s?.kind === "pwcHit") {
        lb.get("mmu")!.sub.textContent = `${Lc.pwc}: ${s.data.cached}`;
        lb.get("mmu")!.sub.style.color = active;
      }
      {
        const r = s?.regs;
        const row = (name: string, value: string, hl = false) =>
          `<div><b style="color:${hl ? active : "var(--ink)"}">${name}</b> <span style="color:${hl ? active : "var(--ink-soft)"}">${value}</span></div>`;
        (regsLab.element as HTMLElement).innerHTML = r
          ? `<div style="font-weight:700;color:var(--ink);letter-spacing:.08em;text-transform:uppercase;font-size:10px">${Lc.regs}</div>` +
            row("RIP", hex(r.rip), s!.kind === "access" && s!.op === "fetch") +
            (r.base.name !== "RIP"
              ? row(r.base.name, hex(r.base.value), s!.kind === "access")
              : "") +
            row("", r.insn, s!.kind === "access") +
            row("CR3", hex(r.cr3), s!.kind === "walk" && s!.level === 4) +
            row("CR2", r.cr2 === null ? "—" : hex(r.cr2), s!.kind === "fault")
          : "";
      }

      // Frame tiles.
      tiles.forEach((t, i) => {
        const fr =
          s?.frames[i] ??
          ({
            kind: i < 3 ? "kernel" : i === 3 ? "table" : "free",
            level: 4,
            lastUse: -1,
          } as Frame);
        t.mat.color.set(frameColor(fr));
        const on = hot === i && lit.has("ram");
        t.edges.material = on ? accentLine : kit.line;
        t.g.position.y = on ? 0.18 : 0.05;
        const txt = frameText(fr, i, Lc);
        const a = document.createElement("div");
        a.style.cssText = `font-size:10px;font-weight:700;color:${on ? active : "#1f2937"}`;
        a.textContent = txt.top;
        const b = document.createElement("div");
        b.style.cssText = "font-size:9.5px;color:#374151";
        b.textContent = txt.sub;
        t.label.replaceChildren(a, b);
        if (txt.sub2) {
          const c = document.createElement("div");
          c.style.cssText = "font-size:9px;color:#374151";
          c.textContent = txt.sub2;
          t.label.append(c);
        }
      });

      (ptag.element as HTMLElement).textContent = ptext;
      (ptag.element as HTMLElement).style.color = active;
      if (path) {
        mover.go([{ path, data: null }], budget.current);
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
      }
      draw();
    };

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      const fz = latest.current.freeze;
      // The packet is eased and continues from where it is if the step changes mid-flight.
      if (mover.active || fz !== undefined) {
        const leg = mover.tick(performance.now(), fz);
        packet.position.copy(mover.pos);
        if (!leg && fz === undefined) packet.visible = false;
      }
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
    update(latest.current.step);
    raf = requestAnimationFrame(loop);
    void UP;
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
  }, [dark, frameCount, labels.handler]);

  useEffect(() => {
    api.current?.update(step);
  }, [step]);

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
      <div className="pointer-events-none absolute bottom-3 start-3 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
        <Move size={12} aria-hidden /> {labels.hint}
      </div>
    </div>
  );
}
