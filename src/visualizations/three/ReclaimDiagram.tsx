import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Move, Plus } from "lucide-react";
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

/** One step of page replacement as the 2D diagram draws it. */
export interface ReclaimDiagramState {
  frames: Array<{ top: string; sub: string; sub2?: string; color: string }>;
  /** Kernel lists (or the algorithm's order), top to bottom; cards head → tail. */
  lanes: Array<{
    name: string;
    note?: string;
    cards: Array<{ text: string; sub?: string; color: string; hot?: boolean }>;
  }>;
  active?: number;
  /** Parts that light up: cpu, mmu, imc, handler, reclaimer, ssd, zero, ram, and lane:<i>. */
  lit: string[];
  /** Data that moves in this step. */
  move: "none" | "access" | "fault" | "kernel" | "dmaIn" | "dmaOut";
  packet: string;
  event: EventKind;
  swap: string[];
  zero: string[] | null;
  labels: {
    reclaimer: string;
    reclaimerSub: string;
    handler: string;
    ssdSub: string;
    swap: string;
    zero: string;
    cpu: string;
    mmu: string;
    mmuSub: string;
    imc: string;
    imcSub: string;
    ram: string;
    ssd: string;
  };
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const S3 = Math.sqrt(3);
const at = (R: number, u: number, y = 0) =>
  new THREE.Vector3((R * S2 - u * S6) / 2, y, (-R * S2 - u * S6) / 2);

const P = {
  cpu: [-23, 0],
  mmu: [-17, 0],
  imc: [-11, 0],
  handler: [-11, -5.2],
  reclaimer: [-12.5, 3.6],
  ssd: [-20, -8.6],
  zero: [-5.5, -4.6],
} as const;
const F = { left: -4, tw: 3.6, th: 2.1, gx: 0.7 };
const frameRU = (i: number): [number, number] => [
  F.left + i * (F.tw + F.gx) + F.tw / 2,
  0,
];
const laneU = (i: number, n: number) => 3.6 + (n - 1 - i) * 2.9;
const CARD = { w: 2.3, h: 1.1, gap: 0.35 };

/**
 * 2D diagram of page replacement, in the same style as the other diagrams: the CPU and MMU (which
 * set the Accessed and Dirty bits), the memory controller and RAM frames, the kernel's page lists as
 * lanes of cards, the reclaimer thread, the page-fault handler and the SSD with swap.
 */
export function ReclaimDiagram({
  state,
  frameCount,
  laneCount,
  freeze,
  hint,
  zoom,
}: {
  state: ReclaimDiagramState | null;
  frameCount: number;
  laneCount: number;
  freeze?: number;
  hint: string;
  zoom: { in: string; out: string; reset: string };
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{
    update: (s: ReclaimDiagramState | null) => void;
    zoom: (f: number) => void;
    reset: () => void;
  } | null>(null);
  const latest = useRef({ state, freeze });
  latest.current = { state, freeze };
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
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableRotate = false;
    controls.enableDamping = true;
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
    const labels = new Map<string, { name: HTMLElement; sub: HTMLElement }>();
    const nodeLabel = (key: string, R: number, u: number) => {
      const lab = css("text-center leading-tight whitespace-nowrap");
      lab.position.copy(at(R, u));
      const n = document.createElement("div");
      n.style.cssText =
        "font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)";
      const s2 = document.createElement("div");
      s2.style.cssText =
        "font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)";
      lab.element.append(n, s2);
      scene.add(lab);
      labels.set(key, { name: n, sub: s2 });
    };
    const DROP = 1.55;

    // ---- Parts ----
    edgesOf(add(lgaCpu(kit), at(...P.cpu), 0.85), "cpu");
    nodeLabel("cpu", P.cpu[0], P.cpu[1] - DROP - 0.3);
    const mmu = add(box(kit, 2.0, 0.3, 2.0, { mat: kit.chip }), at(...P.mmu));
    edgesOf(mmu, "mmu");
    nodeLabel("mmu", P.mmu[0], P.mmu[1] - DROP);
    edgesOf(
      add(box(kit, 1.6, 0.26, 1.6, { mat: kit.chip }), at(...P.imc)),
      "imc",
    );
    nodeLabel("imc", P.imc[0], P.imc[1] + 1.75);
    // The reclaimer sits level with the list it works on: Linux the inactive list, Windows the working set.
    const scanLane = laneCount === 2 ? 1 : 0;
    const RP: [number, number] = [
      P.reclaimer[0],
      laneU(scanLane, Math.max(1, laneCount)),
    ];
    const pos = (key: "handler" | "reclaimer"): [number, number] =>
      key === "reclaimer" ? RP : [P.handler[0], P.handler[1]];
    for (const key of ["handler", "reclaimer"] as const) {
      const g = add(kernelModule(kit, 1.8, 1.8), at(...pos(key)));
      edgesOf(g, key);
      mark(key, g.children[0] as THREE.Mesh, kit.fill, moduleOn);
      const glyph = moduleGlyph(
        key === "handler" ? "handler" : "scheduler",
        1.25,
        0.226,
        kit.line,
      );
      g.add(glyph);
      glyph.traverse((o) => {
        if ((o as THREE.Line).isLine)
          mark(key, o as THREE.Line, kit.line, accentLine);
      });
      if (key === "handler") nodeLabel(key, P.handler[0], P.handler[1] - DROP);
    }
    {
      const lab = css("text-end leading-tight whitespace-nowrap");
      lab.center.set(1, 0.5);
      lab.position.copy(at(RP[0] - 1.9, RP[1]));
      const n = document.createElement("div");
      n.style.cssText =
        "font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)";
      const s2 = document.createElement("div");
      s2.style.cssText =
        "font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)";
      lab.element.append(n, s2);
      scene.add(lab);
      labels.set("reclaimer", { name: n, sub: s2 });
    }
    const ssd = add(m2Ssd(kit, 4.6), at(...P.ssd), 0.9);
    ssd.rotation.y = Math.PI / 4;
    edgesOf(ssd, "ssd");
    nodeLabel("ssd", P.ssd[0], P.ssd[1] - DROP);
    const swapLab = css("font-mono text-[11px] whitespace-nowrap");
    swapLab.center.set(0, 0.5);
    swapLab.position.copy(at(P.ssd[0] + 3.2, P.ssd[1] + 0.9));
    scene.add(swapLab);

    // Shared zero page (Linux only): one read-only kernel frame many pages can map.
    const zeroTile = box(kit, 2.6, 0.1, 1.4 * S3, {
      mat: new THREE.MeshLambertMaterial({ color: "#e5e7eb" }),
    });
    zeroTile.rotation.y = Math.PI / 4;
    zeroTile.position.copy(at(...P.zero, 0.05));
    edgesOf(zeroTile, "zero");
    scene.add(zeroTile);
    const zeroLab = css(
      "text-center leading-tight whitespace-nowrap font-mono",
    );
    zeroLab.position.copy(at(...P.zero, 0.2));
    scene.add(zeroLab);

    // RAM frames
    const fRight = F.left + frameCount * (F.tw + F.gx) - F.gx;
    const outline = polyline(
      [
        [F.left - 0.45, F.th / 2 + 0.45],
        [fRight + 0.45, F.th / 2 + 0.45],
        [fRight + 0.45, -F.th / 2 - 0.45],
        [F.left - 0.45, -F.th / 2 - 0.45],
        [F.left - 0.45, F.th / 2 + 0.45],
      ].map(([R, u]) => at(R, u, 0.03)),
      new THREE.LineDashedMaterial({
        color: palette.line,
        dashSize: 0.2,
        gapSize: 0.12,
      }),
    );
    scene.add(outline);
    mark("ram", outline, outline.material as THREE.Material, linkOn);
    const ramLab = css("whitespace-nowrap");
    ramLab.center.set(0, 0.5);
    ramLab.position.copy(at(F.left - 0.45, -F.th / 2 - 1.2));
    scene.add(ramLab);
    const tiles = Array.from({ length: frameCount }, (_, i) => {
      const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
      const g = box(kit, F.tw, 0.1, F.th * S3, { mat });
      g.rotation.y = Math.PI / 4;
      g.position.copy(at(...frameRU(i), 0.05));
      scene.add(g);
      const lab = css("text-center leading-tight whitespace-nowrap font-mono");
      lab.position.copy(at(...frameRU(i), 0.2));
      scene.add(lab);
      return {
        g,
        mat,
        edges: g.children[1] as THREE.LineSegments,
        label: lab.element as HTMLElement,
      };
    });

    // Kernel lists: dashed lanes above the frames; cards are created per step.
    const laneRight = Math.max(fRight, F.left + 6 * (CARD.w + CARD.gap));
    const laneNames: HTMLElement[] = [];
    for (let i = 0; i < laneCount; i++) {
      const u = laneU(i, laneCount);
      const lane = polyline(
        [
          [F.left - 0.45, u + 0.8],
          [laneRight + 0.45, u + 0.8],
          [laneRight + 0.45, u - 0.8],
          [F.left - 0.45, u - 0.8],
          [F.left - 0.45, u + 0.8],
        ].map(([R, uu]) => at(R, uu, 0.03)),
        new THREE.LineDashedMaterial({
          color: palette.line,
          dashSize: 0.16,
          gapSize: 0.1,
        }),
      );
      scene.add(lane);
      mark(`lane:${i}`, lane, lane.material as THREE.Material, linkOn);
      const nm = css("leading-tight whitespace-nowrap");
      nm.center.set(0, 0.5);
      nm.position.copy(at(F.left - 0.45, u + 1.25));
      scene.add(nm);
      laneNames.push(nm.element as HTMLElement);
    }
    const cards = new THREE.Group();
    scene.add(cards);

    // ---- Links ----
    const [cR] = P.cpu;
    const [mR] = P.mmu;
    const [iR] = P.imc;
    const [hR, hu] = P.handler;
    const [sR, su] = P.ssd;
    const [rR, ru] = RP;
    const LINKS: Record<string, Array<[number, number]>> = {
      va: [
        [cR + 2.3, 0],
        [mR - 1.6, 0],
      ],
      toImc: [
        [mR + 1.6, 0],
        [iR - 1.3, 0],
      ],
      mem: [
        [iR + 1.3, 0],
        [F.left - 0.45, 0],
      ],
      fault: [
        [mR, -1.4],
        [mR, hu],
        [hR - 1.5, hu],
      ],
      kfix: [
        [hR, hu + 1.0],
        [hR, -1.0],
      ],
      pcie: [
        [sR + 2.3, su],
        [iR + 0.6, su],
        [iR + 0.6, -0.95],
      ],
      scan: [
        [rR + 1.5, ru],
        [F.left - 0.45, ru],
      ],
    };
    const BOTH = new Set(["mem", "pcie"]);
    const linkPts = (k: string, y = 0.04) =>
      LINKS[k].map(([R, u]) => at(R, u, y));
    for (const k of Object.keys(LINKS)) {
      const g = linkPts(k);
      const line = polyline(g, linkOff);
      scene.add(line);
      mark(`link:${k}`, line, linkOff, linkOn);
      const heads: Array<[THREE.Vector3, THREE.Vector3]> = [
        [g[g.length - 1], g[g.length - 2]],
      ];
      if (BOTH.has(k)) heads.push([g[0], g[1]]);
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

    // ---- Packet ----
    const packet = new THREE.Group();
    packet.add(box(kit, 1.0, 0.12, 0.7, { mat: packetMat }));
    const ptag = css("font-mono text-[10.5px] font-bold whitespace-nowrap");
    ptag.position.set(0, 0.5, 0);
    packet.add(ptag);
    packet.visible = false;
    scene.add(packet);
    let flight: { path: THREE.Vector3[]; start: number; dur: number } | null =
      null;
    const along = (pts: THREE.Vector3[], k: number) => {
      const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
      let d = THREE.MathUtils.clamp(k, 0, 1) * lens.reduce((a, b) => a + b, 0);
      for (let i = 0; i < lens.length; i++) {
        if (d <= lens[i])
          return pts[i].clone().lerp(pts[i + 1], lens[i] ? d / lens[i] : 0);
        d -= lens[i];
      }
      return pts[pts.length - 1].clone();
    };
    const ease = (x: number) =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const lift = (k: string) => linkPts(k, 0.45);
    const node = (k: keyof typeof P) => at(P[k][0], P[k][1], 0.45);
    const tileTop = (i: number) => at(...frameRU(i), 0.45);

    // ---- Camera ----
    const topU = laneU(0, Math.max(1, laneCount)) + 2.0;
    const FIT = [
      at(-27, topU),
      at(laneRight + 1.5, topU),
      at(-27, -11),
      at(laneRight + 1.5, -11),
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
      camera.position.set(30, 30, 30);
      camera.zoom = 1;
      camera.lookAt(0, 0, 0);
      controls.target.set(0, 0, 0);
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
    const setLabel = (key: string, name: string, sub: string) => {
      const l = labels.get(key)!;
      l.name.textContent = name;
      l.sub.textContent = sub;
    };

    const update = (s: ReclaimDiagramState | null) => {
      const active = s ? eventColor(s.event, dark) : palette.accent;
      for (const m of [accentLine, linkOn, headOn, packetMat])
        m.color.set(active);
      moduleOn.color
        .set(active)
        .lerp(new THREE.Color(palette.bg), dark ? 0.55 : 0.78);
      const lit = new Set(s?.lit ?? []);
      const move = s?.move ?? "none";
      const f = s?.active;
      let path: THREE.Vector3[] | null = null;
      if (move === "access") {
        [
          "link:va",
          "link:toImc",
          "link:mem",
          "cpu",
          "mmu",
          "imc",
          "ram",
        ].forEach((x) => lit.add(x));
        path = [
          node("cpu"),
          ...lift("va"),
          node("mmu"),
          ...lift("toImc"),
          node("imc"),
          ...lift("mem"),
          tileTop(f!),
        ];
      } else if (move === "fault") {
        ["link:fault", "mmu", "handler"].forEach((x) => lit.add(x));
        path = [node("mmu"), ...lift("fault"), node("handler")];
      } else if (move === "kernel") {
        ["link:kfix", "link:mem", "handler", "imc", "ram"].forEach((x) =>
          lit.add(x),
        );
        path = [
          node("handler"),
          ...lift("kfix"),
          node("imc"),
          ...lift("mem"),
          tileTop(f!),
        ];
      } else if (move === "dmaIn") {
        ["link:pcie", "link:mem", "ssd", "imc", "ram"].forEach((x) =>
          lit.add(x),
        );
        path = [
          node("ssd"),
          ...lift("pcie"),
          node("imc"),
          ...lift("mem"),
          tileTop(f!),
        ];
      } else if (move === "dmaOut") {
        ["link:pcie", "link:mem", "ssd", "imc", "ram"].forEach((x) =>
          lit.add(x),
        );
        path = [
          tileTop(f!),
          ...lift("mem").reverse(),
          node("imc"),
          ...lift("pcie").reverse(),
          node("ssd"),
        ];
      }
      if (lit.has("reclaimer")) lit.add("link:scan");
      for (const [key, items] of regions)
        for (const it of items)
          it.obj.material = lit.has(key) ? it.on : it.base;

      const L = s?.labels;
      if (L) {
        setLabel("cpu", L.cpu, "");
        setLabel("mmu", L.mmu, L.mmuSub);
        setLabel("imc", L.imc, L.imcSub);
        setLabel("handler", L.handler, "");
        setLabel("reclaimer", L.reclaimer, L.reclaimerSub);
        setLabel("ssd", L.ssd, L.ssdSub);
        ramLab.element.innerHTML = `<span style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:${lit.has("ram") ? active : "var(--ink)"}">${L.ram}</span>`;
        swapLab.element.innerHTML = `<span style="color:var(--ink-soft)">${L.swap}:</span> <b style="color:var(--ink)">${s!.swap.length ? s!.swap.join(" ") : "—"}</b>`;
      }
      for (const [key, l] of labels)
        l.name.style.color = lit.has(key) ? active : "var(--ink)";
      zeroTile.visible = !!s?.zero;
      zeroLab.element.style.display = s?.zero ? "" : "none";
      if (s?.zero)
        zeroLab.element.innerHTML = `<div style="font-size:10px;font-weight:700;color:#1f2937">${L!.zero}</div><div style="font-size:9.5px;color:#374151">${s.zero.length ? s.zero.join(" ") : "—"}</div>`;

      tiles.forEach((t, i) => {
        const fr = s?.frames[i] ?? { top: `#${i}`, sub: "", color: "#ffffff" };
        t.mat.color.set(fr.color);
        const on = f === i && lit.has("ram");
        t.edges.material = on ? accentLine : kit.line;
        t.g.position.y = on ? 0.18 : 0.05;
        t.label.innerHTML = `<div style="font-size:10px;font-weight:700;color:${on ? active : "#1f2937"}">${fr.top}</div><div style="font-size:10px;color:#1f2937">${fr.sub}</div>${fr.sub2 ? `<div style="font-size:9.5px;color:#374151">${fr.sub2}</div>` : ""}`;
      });

      // Lanes and their cards.
      cards.clear();
      (s?.lanes ?? []).forEach((lane, li) => {
        const u = laneU(li, laneCount);
        const nameEl = laneNames[li];
        if (nameEl)
          nameEl.innerHTML = `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:${lit.has(`lane:${li}`) ? active : "var(--ink)"}">${lane.name}</span>${lane.note ? `<span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)"> · ${lane.note}</span>` : ""}`;
        lane.cards.forEach((c, ci) => {
          const R = F.left + ci * (CARD.w + CARD.gap) + CARD.w / 2;
          const g = box(kit, CARD.w, 0.08, CARD.h * S3, {
            mat: new THREE.MeshLambertMaterial({ color: c.color }),
            lineMat: c.hot ? accentLine : kit.line,
          });
          g.rotation.y = Math.PI / 4;
          g.position.copy(at(R, u, c.hot ? 0.16 : 0.06));
          cards.add(g);
          const lab = css(
            "text-center leading-tight whitespace-nowrap font-mono",
          );
          lab.position.copy(at(R, u, 0.25));
          lab.element.innerHTML = `<div style="font-size:10px;font-weight:700;color:${c.hot ? active : "#1f2937"}">${c.text}</div>${c.sub ? `<div style="font-size:9px;color:#374151">${c.sub}</div>` : ""}`;
          cards.add(lab);
        });
      });

      (ptag.element as HTMLElement).textContent = s?.packet ?? "";
      (ptag.element as HTMLElement).style.color = active;
      if (path) {
        flight = {
          path,
          start: performance.now(),
          dur: Math.min(1400, Math.max(600, path.length * 150)),
        };
        packet.visible = true;
      } else {
        flight = null;
        packet.visible = false;
      }
      draw();
    };

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      if (flight) {
        const fz = latest.current.freeze;
        const k =
          fz !== undefined
            ? fz
            : (performance.now() - flight.start) / flight.dur;
        packet.position.copy(along(flight.path, ease(Math.min(1, k))));
        if (k >= 1 && fz === undefined) {
          packet.visible = false;
          flight = null;
        }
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
    update(latest.current.state);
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
  }, [dark, frameCount, laneCount]);

  useEffect(() => {
    api.current?.update(state);
  }, [state]);

  const btn =
    "grid h-8 w-8 place-items-center border border-border bg-surface text-muted hover:text-text";
  return (
    <div
      className="relative h-full min-h-0 w-full overflow-hidden"
      role="img"
      aria-label={hint}
    >
      <div
        ref={host}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />
      <div className="absolute bottom-3 end-3 flex flex-col">
        <button
          className={btn}
          onClick={() => api.current?.zoom(1.25)}
          aria-label={zoom.in}
          title={zoom.in}
        >
          <Plus size={15} />
        </button>
        <button
          className={`${btn} border-t-0`}
          onClick={() => api.current?.zoom(0.8)}
          aria-label={zoom.out}
          title={zoom.out}
        >
          <Minus size={15} />
        </button>
        <button
          className={`${btn} border-t-0`}
          onClick={() => api.current?.reset()}
          aria-label={zoom.reset}
          title={zoom.reset}
        >
          <Maximize2 size={14} />
        </button>
      </div>
      <div className="pointer-events-none absolute bottom-3 start-3 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
        <Move size={12} aria-hidden /> {hint}
      </div>
    </div>
  );
}
