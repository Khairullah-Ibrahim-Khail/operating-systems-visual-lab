import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Move, Plus } from "lucide-react";
import type { ShareStep } from "@/simulations/memory/sharing";
import {
  PALETTES,
  addLights,
  box,
  kernelModule,
  m2Ssd,
  makeKit,
  moduleGlyph,
  polyline,
} from "./hardware";
import { eventColor, type EventKind } from "../eventColors";

export interface ShareLabels {
  pageTable: string;
  handler: string;
  imc: string;
  ram: string;
  ssd: string;
  refs: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const S3 = Math.sqrt(3);
const at = (R: number, u: number, y = 0) =>
  new THREE.Vector3((R * S2 - u * S6) / 2, y, (-R * S2 - u * S6) / 2);
const LANE = { left: -16, cw: 4.2, ch: 1.4, gap: 0.45, u: [8.4, 4.6] };
const G = { left: -16, top: 0.6, tw: 4.0, th: 2.0, gx: 0.6, gy: 0.6, cols: 5 };
const tileRU = (i: number): [number, number] => [
  G.left + (i % G.cols) * (G.tw + G.gx) + G.tw / 2,
  G.top - Math.floor(i / G.cols) * (G.th + G.gy) - G.th / 2,
];
const cardRU = (p: number, i: number): [number, number] => [
  LANE.left + i * (LANE.cw + LANE.gap) + LANE.cw / 2,
  LANE.u[p],
];
const N = { handler: [-24.5, 6.5], imc: [14, -2.0], ssd: [14, -8.0] } as const;
export const FRAME_COLOR = {
  anon: "#9fb3f0",
  image: "#c7ccd8",
  cache: "#79d0d6",
  private: "#f5a76b",
} as const;

export function ShareDiagram({
  step,
  labels,
}: {
  step: ShareStep | null;
  labels: ShareLabels;
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{
    update: (s: ShareStep | null) => void;
    zoom: (f: number) => void;
    reset: () => void;
  } | null>(null);
  const latest = useRef({ step, labels });
  latest.current = { step, labels };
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
    const mapLine = new THREE.LineBasicMaterial({ color: palette.link });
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
    const css = (cls: string) => {
      const d = document.createElement("div");
      d.className = cls;
      d.style.pointerEvents = "none";
      return new CSS2DObject(d);
    };
    const NAME = (s: string, sub = "") =>
      `<div style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)">${s}</div>${sub ? `<div style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${sub}</div>` : ""}`;
    const text = (R: number, u: number, html: string, left = false) => {
      const o = css(
        "leading-tight whitespace-nowrap" + (left ? "" : " text-center"),
      );
      if (left) o.center.set(0, 0.5);
      o.position.copy(at(R, u));
      o.element.innerHTML = html;
      scene.add(o);
      return o.element as HTMLElement;
    };

    // Page-table lanes
    const laneTitles = LANE.u.map((u, p) => {
      const right = LANE.left + 6 * (LANE.cw + LANE.gap) - LANE.gap;
      void p;
      const l = polyline(
        [
          [LANE.left - 0.35, u + 0.95],
          [right + 0.35, u + 0.95],
          [right + 0.35, u - 0.95],
          [LANE.left - 0.35, u - 0.95],
          [LANE.left - 0.35, u + 0.95],
        ].map(([R, uu]) => at(R, uu, 0.03)),
        new THREE.LineDashedMaterial({
          color: palette.line,
          dashSize: 0.16,
          gapSize: 0.1,
        }),
      );
      scene.add(l);
      mark(`lane:${p}`, l, l.material as THREE.Material, linkOn);
      return text(LANE.left - 0.35, u + 1.5, "", true);
    });
    const handler = kernelModule(kit, 1.8, 1.8);
    handler.position.copy(at(...N.handler));
    scene.add(handler);
    edgesOf(handler, "handler");
    mark("handler", handler.children[0] as THREE.Mesh, kit.fill, moduleOn);
    const gl = moduleGlyph("handler", 1.25, 0.226, kit.line);
    handler.add(gl);
    text(N.handler[0], N.handler[1] - 1.6, NAME(L.handler));
    const imc = box(kit, 1.6, 0.26, 1.6, { mat: kit.chip });
    imc.position.copy(at(...N.imc));
    scene.add(imc);
    edgesOf(imc, "imc");
    text(N.imc[0], N.imc[1] - 1.55, NAME(L.imc));
    const ssd = m2Ssd(kit, 4.6);
    ssd.position.copy(at(...N.ssd));
    ssd.scale.setScalar(0.9);
    ssd.rotation.y = Math.PI / 4;
    scene.add(ssd);
    edgesOf(ssd, "ssd");
    const ssdLab = text(N.ssd[0], N.ssd[1] - 1.55, NAME(L.ssd));

    const tiles = Array.from({ length: 10 }, (_, i) => {
      const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
      const g = box(kit, G.tw, 0.1, G.th * S3, { mat });
      g.rotation.y = Math.PI / 4;
      g.position.copy(at(...tileRU(i), 0.05));
      scene.add(g);
      const lab = css("text-center leading-tight whitespace-nowrap font-mono");
      lab.position.copy(at(...tileRU(i), 0.2));
      scene.add(lab);
      return {
        g,
        mat,
        edges: g.children[1] as THREE.LineSegments,
        label: lab.element as HTMLElement,
      };
    });
    const gRight = G.left + G.cols * (G.tw + G.gx) - G.gx;
    const gBottom = G.top - 2 * (G.th + G.gy) + G.gy;
    const outline = polyline(
      [
        [G.left - 0.4, G.top + 0.4],
        [gRight + 0.4, G.top + 0.4],
        [gRight + 0.4, gBottom - 0.4],
        [G.left - 0.4, gBottom - 0.4],
        [G.left - 0.4, G.top + 0.4],
      ].map(([R, u]) => at(R, u, 0.03)),
      new THREE.LineDashedMaterial({
        color: palette.line,
        dashSize: 0.2,
        gapSize: 0.12,
      }),
    );
    scene.add(outline);
    mark("ram", outline, outline.material as THREE.Material, linkOn);
    text(gRight + 0.8, (G.top + gBottom) / 2, NAME(L.ram), true);

    // Buses: SSD ↔ memory controller ↔ RAM
    const LINKS: Record<string, Array<[number, number]>> = {
      pcie: [
        [N.ssd[0], N.ssd[1] + 0.7],
        [N.imc[0], N.imc[1] - 0.95],
      ],
      mem: [
        [N.imc[0] - 1.3, N.imc[1]],
        [gRight + 0.4, N.imc[1]],
      ],
    };
    for (const k of Object.keys(LINKS)) {
      const g = LINKS[k].map(([R, u]) => at(R, u, 0.04));
      const line = polyline(g, linkOff);
      scene.add(line);
      mark(`link:${k}`, line, linkOff, linkOn);
      for (const [end, prev] of [
        [g[g.length - 1], g[g.length - 2]],
        [g[0], g[1]],
      ] as const) {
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
    const dynamic = new THREE.Group();
    scene.add(dynamic);

    const FIT = [at(-27.5, 10.6), at(18, 10.6), at(-27.5, -9.8), at(18, -9.8)];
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

    const update = (s: ShareStep | null) => {
      const ev: EventKind = !s
        ? "decision"
        : s.kind === "cowFault" || s.kind === "majorFault"
          ? "interrupt"
          : s.kind === "copy" || s.kind === "write"
            ? "exit"
            : s.kind === "writeback"
              ? "io"
              : s.kind === "minorFault" || s.kind === "reuse"
                ? "decision"
                : "run";
      const active = eventColor(ev, dark);
      for (const m of [accentLine, linkOn, headOn]) m.color.set(active);
      moduleOn.color
        .set(active)
        .lerp(new THREE.Color(palette.bg), dark ? 0.55 : 0.78);
      const lit = new Set<string>();
      if (s) {
        if (s.proc !== null) lit.add(`lane:${s.proc}`);
        if (
          ["cowFault", "copy", "reuse", "majorFault", "minorFault"].includes(
            s.kind,
          )
        )
          lit.add("handler");
        if (s.kind === "majorFault" || s.kind === "writeback")
          ["link:pcie", "link:mem", "ssd", "imc", "ram"].forEach((x) =>
            lit.add(x),
          );
        if (s.kind === "copy") lit.add("ram");
      }
      for (const [key, items] of regions)
        for (const it of items)
          it.obj.material = lit.has(key) ? it.on : it.base;
      ssdLab.innerHTML = NAME(
        L.ssd,
        s ? `${s.file.name} · v${s.file.version}` : "",
      );

      dynamic.clear();
      // Page-table cards and one arrow from each PTE to its frame.
      (s?.procs ?? []).forEach((p, pi) => {
        laneTitles[pi].innerHTML = p
          ? `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:${lit.has(`lane:${pi}`) ? active : "var(--ink)"}">${p.name}</span><span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)"> · ${L.pageTable}</span>`
          : "";
        p?.ptes.forEach((e, i) => {
          const hot = s!.proc === pi && s!.page === e.name;
          const [R, u] = cardRU(pi, i);
          const g = box(kit, LANE.cw, 0.08, LANE.ch * S3, {
            mat: new THREE.MeshLambertMaterial({
              color: e.cow ? "#fde68a" : "#ffffff",
            }),
            lineMat: hot ? accentLine : kit.line,
          });
          g.rotation.y = Math.PI / 4;
          g.position.copy(at(R, u, hot ? 0.16 : 0.06));
          dynamic.add(g);
          const lab = css(
            "text-center leading-tight whitespace-nowrap font-mono",
          );
          lab.position.copy(at(R, u, 0.25));
          lab.element.innerHTML = `<div style="font-size:10px;font-weight:700;color:#1f2937">${e.name}</div><div style="font-size:9.5px;color:#374151">→ #${e.frame} · ${e.perm}${e.cow ? " · CoW" : ""}</div>`;
          dynamic.add(lab);
          const [fr, fu] = tileRU(e.frame);
          // The PTE points to its frame: an arrow from the card down to the frame.
          const line = polyline(
            [at(R, u - LANE.ch / 2, 0.05), at(fr, fu + G.th / 2, 0.05)],
            hot ? accentLine : mapLine,
          );
          dynamic.add(line);
        });
      });
      tiles.forEach((t, i) => {
        const f = s?.frames[i];
        t.mat.color.set(f ? FRAME_COLOR[f.kind] : "#ffffff");
        const on = s?.frame === i || (s?.kind === "copy" && s.from === i);
        t.edges.material = on ? accentLine : kit.line;
        t.g.position.y = on ? 0.18 : 0.05;
        t.label.innerHTML = f
          ? `<div style="font-size:10px;font-weight:700;color:#1f2937">#${i} · ${f.label}</div><div style="font-size:9.5px;color:#374151">${L.refs} ${f.refs}${f.dirty ? " · dirty" : ""}</div>`
          : `<div style="font-size:9.5px;color:#6b7280">#${i}</div>`;
      });
      if (s?.kind === "copy" && s.from !== undefined && s.frame !== undefined) {
        // The kernel copies the 4 KiB page from the shared frame into the new one.
        const [a1, b1] = tileRU(s.from);
        const [a2, b2] = tileRU(s.frame);
        dynamic.add(
          polyline(
            [
              at(a1, b1 - G.th / 2, 0.3),
              at(a1, b1 - G.th / 2 - 0.35, 0.3),
              at(a2, b2 + G.th / 2 + 0.35, 0.3),
              at(a2, b2 + G.th / 2, 0.3),
            ],
            accentLine,
          ),
        );
      }
      draw();
    };

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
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
    return () => {
      cancelAnimationFrame(raf);
      controls.dispose();
      scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labelRenderer.domElement);
      api.current = null;
    };
  }, [dark]);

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
