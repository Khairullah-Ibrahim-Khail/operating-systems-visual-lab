import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Move, Plus } from "lucide-react";
import type { AllocOs, AllocStep } from "@/simulations/memory/allocators";
import { ZONE_PAGES } from "@/simulations/memory/allocators";
import {
  PALETTES,
  addLights,
  box,
  kernelModule,
  lgaCpu,
  makeKit,
  moduleGlyph,
  polyline,
} from "./hardware";
import { eventColor, type EventKind } from "../eventColors";

export interface AllocDiagramLabels {
  caller: string;
  callerSub: string;
  objAlloc: string;
  objAllocSub: string;
  pageAlloc: string;
  pageAllocSub: string;
  zeroThread: string;
  ram: string;
  freeArea: (order: number) => string;
  zeroed: string;
  free: string;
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
const LEFT = -8.5;
const CARD = { w: 2.6, h: 1.35, gap: 0.3 };
const PAGE = { w: 2.05, gap: 0.22, u: -11.4, h: 1.7 };
const pageR = (p: number) => LEFT + p * (PAGE.w + PAGE.gap) + PAGE.w / 2;
const STRIP_RIGHT = LEFT + ZONE_PAGES * (PAGE.w + PAGE.gap) - PAGE.gap;
const N = {
  caller: [-28.5, 1.5],
  obj: [-19.5, 8.6],
  page: [-19.5, -1.4],
  zero: [-19.5, -7.2],
} as const;

/** Colour of what a page holds. */
export const pageColor = (kind: string, owner?: string) =>
  kind === "slab"
    ? "#79d0d6"
    : kind === "page"
      ? owner === "DMA"
        ? "#f5a76b"
        : "#9fb3f0"
      : kind === "zeroed"
        ? "#f3f4f6"
        : "#ffffff";

export function AllocDiagram({
  os,
  step,
  labels,
  freeze,
}: {
  os: AllocOs;
  step: AllocStep | null;
  labels: AllocDiagramLabels;
  freeze?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{
    update: (s: AllocStep | null) => void;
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
    const nodeLabels = new Map<string, HTMLElement>();
    const label = (
      key: string,
      R: number,
      u: number,
      name: string,
      sub: string,
      side: "center" | "right" = "center",
    ) => {
      const o = css(
        "leading-tight whitespace-nowrap" +
          (side === "right" ? "" : " text-center"),
      );
      if (side === "right") o.center.set(0, 0.5);
      o.position.copy(at(R, u));
      o.element.innerHTML = `<div style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)">${name}</div><div style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${sub}</div>`;
      scene.add(o);
      nodeLabels.set(key, o.element.firstChild as HTMLElement);
    };

    // ---- Parts ----
    const cpu = lgaCpu(kit);
    cpu.position.copy(at(...N.caller));
    cpu.scale.setScalar(0.8);
    scene.add(cpu);
    edgesOf(cpu, "caller");
    label("caller", N.caller[0], N.caller[1] - 1.9, L.caller, L.callerSub);
    const module = (
      key: string,
      pos: readonly [number, number],
      name: string,
      sub: string,
      glyph: "scheduler" | "dispatcher" | "handler",
    ) => {
      const g = kernelModule(kit, 1.8, 1.8);
      g.position.copy(at(pos[0], pos[1]));
      scene.add(g);
      edgesOf(g, key);
      mark(key, g.children[0] as THREE.Mesh, kit.fill, moduleOn);
      const gl = moduleGlyph(glyph, 1.25, 0.226, kit.line);
      g.add(gl);
      gl.traverse((o) => {
        if ((o as THREE.Line).isLine)
          mark(key, o as THREE.Line, kit.line, accentLine);
      });
      label(key, pos[0] + 1.7, pos[1] + 0.95, name, sub, "right");
    };
    module("obj", N.obj, L.objAlloc, L.objAllocSub, "scheduler");
    module("page", N.page, L.pageAlloc, L.pageAllocSub, "dispatcher");
    if (os === "windows") module("zero", N.zero, L.zeroThread, "", "handler");

    // Lanes: object caches (top) and page lists (middle).
    const laneTitles: HTMLElement[] = [];
    const laneU: number[] = [];
    const lane = (u: number, slots: number, key: string) => {
      const right = LEFT + slots * (CARD.w + CARD.gap) - CARD.gap;
      const l = polyline(
        [
          [LEFT - 0.35, u + 0.85],
          [right + 0.35, u + 0.85],
          [right + 0.35, u - 0.85],
          [LEFT - 0.35, u - 0.85],
          [LEFT - 0.35, u + 0.85],
        ].map(([R, uu]) => at(R, uu, 0.03)),
        new THREE.LineDashedMaterial({
          color: palette.line,
          dashSize: 0.16,
          gapSize: 0.1,
        }),
      );
      scene.add(l);
      mark(key, l, l.material as THREE.Material, linkOn);
      const t = css("leading-tight whitespace-nowrap");
      t.center.set(0, 0.5);
      t.position.copy(at(LEFT - 0.35, u + 1.55));
      scene.add(t);
      laneTitles.push(t.element as HTMLElement);
      laneU.push(u);
    };
    const cacheLanes = [10.3, 7.1];
    cacheLanes.forEach((u, i) => lane(u, 6, `cache:${i}`));
    const pageLanes =
      os === "linux" ? [3.6, 0.8, -2.0, -4.8, -7.6] : [2.0, -1.6];
    pageLanes.forEach((u, i) => lane(u, os === "linux" ? 5 : 10, `plist:${i}`));

    // Physical memory: the zone's pages in a row.
    const tiles = Array.from({ length: ZONE_PAGES }, (_, p) => {
      const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
      const g = box(kit, PAGE.w, 0.1, PAGE.h * S3, { mat });
      g.rotation.y = Math.PI / 4;
      g.position.copy(at(pageR(p), PAGE.u, 0.05));
      scene.add(g);
      const lab = css("text-center leading-tight whitespace-nowrap font-mono");
      lab.position.copy(at(pageR(p), PAGE.u, 0.2));
      scene.add(lab);
      return {
        g,
        mat,
        edges: g.children[1] as THREE.LineSegments,
        label: lab.element as HTMLElement,
      };
    });
    const outline = polyline(
      [
        [LEFT - 0.4, PAGE.u + PAGE.h / 2 + 0.4],
        [STRIP_RIGHT + 0.4, PAGE.u + PAGE.h / 2 + 0.4],
        [STRIP_RIGHT + 0.4, PAGE.u - PAGE.h / 2 - 0.4],
        [LEFT - 0.4, PAGE.u - PAGE.h / 2 - 0.4],
        [LEFT - 0.4, PAGE.u + PAGE.h / 2 + 0.4],
      ].map(([R, u]) => at(R, u, 0.03)),
      new THREE.LineDashedMaterial({
        color: palette.line,
        dashSize: 0.2,
        gapSize: 0.12,
      }),
    );
    scene.add(outline);
    mark("ram", outline, outline.material as THREE.Material, linkOn);
    const ramT = css("whitespace-nowrap");
    ramT.center.set(0, 0.5);
    ramT.position.copy(at(LEFT - 0.4, PAGE.u - PAGE.h / 2 - 1.1));
    ramT.element.innerHTML = `<span style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)">${L.ram}</span>`;
    scene.add(ramT);
    // Block brackets over the strip (which pages form one allocation or one free block).
    const brackets = new THREE.Group();
    scene.add(brackets);

    // ---- Links ----
    const [cR, cu] = N.caller;
    const LINKS: Record<string, Array<[number, number]>> = {
      toObj: [
        [cR, cu + 1.9],
        [cR, N.obj[1]],
        [N.obj[0] - 1.5, N.obj[1]],
      ],
      toPage: [
        [cR + 2.0, cu],
        [cR + 4.4, cu],
        [cR + 4.4, N.page[1]],
        [N.page[0] - 1.5, N.page[1]],
      ],
      objToPage: [
        [N.obj[0], N.obj[1] - 1.1],
        [N.obj[0], N.page[1] + 1.1],
      ],
      objLanes: [
        [N.obj[0] + 1.5, N.obj[1]],
        [LEFT - 0.35, N.obj[1]],
      ],
      pageLanes: [
        [N.page[0] + 1.5, N.page[1]],
        [LEFT - 0.35, N.page[1]],
      ],
      toRam: [
        [N.page[0], N.page[1] - 1.1],
        [N.page[0], PAGE.u],
        [LEFT - 0.4, PAGE.u],
      ],
    };
    if (os === "windows")
      LINKS.zeroRam = [
        [N.zero[0] + 1.5, N.zero[1]],
        [LEFT - 2.2, N.zero[1]],
        [LEFT - 2.2, PAGE.u + PAGE.h / 2 + 0.4],
      ];
    const linkPts = (k: string, y = 0.04) =>
      LINKS[k].map(([R, u]) => at(R, u, y));
    for (const k of Object.keys(LINKS)) {
      const g = linkPts(k);
      const line = polyline(g, linkOff);
      scene.add(line);
      mark(`link:${k}`, line, linkOff, linkOn);
      const end = g[g.length - 1];
      const dir = end
        .clone()
        .sub(g[g.length - 2])
        .normalize();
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
    const cards = new THREE.Group();
    scene.add(cards);

    const FIT = [
      at(-32, 11.9),
      at(STRIP_RIGHT + 1, 11.9),
      at(-32, -13.6),
      at(STRIP_RIGHT + 1, -13.6),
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
    const card = (
      R: number,
      u: number,
      text: string,
      sub: string,
      color: string,
      hot: boolean,
    ) => {
      const g = box(kit, CARD.w, 0.08, CARD.h * S3, {
        mat: new THREE.MeshLambertMaterial({ color }),
        lineMat: hot ? accentLine : kit.line,
      });
      g.rotation.y = Math.PI / 4;
      g.position.copy(at(R, u, hot ? 0.16 : 0.06));
      cards.add(g);
      const lab = css("text-center leading-tight whitespace-nowrap font-mono");
      lab.position.copy(at(R, u, 0.25));
      lab.element.innerHTML = `<div style="font-size:10px;font-weight:700;color:#1f2937">${text}</div>${sub ? `<div style="font-size:9px;color:#374151">${sub}</div>` : ""}`;
      cards.add(lab);
    };
    const slotR = (i: number) => LEFT + i * (CARD.w + CARD.gap) + CARD.w / 2;

    const update = (s: AllocStep | null) => {
      const ev: EventKind = !s
        ? "decision"
        : s.kind === "fail"
          ? "interrupt"
          : s.kind === "free" ||
              s.kind === "merge" ||
              s.kind === "objFree" ||
              s.kind === "slabFree" ||
              s.kind === "zero"
            ? "exit"
            : s.kind === "request"
              ? "arrival"
              : "run";
      const active = eventColor(ev, dark);
      for (const m of [accentLine, linkOn, headOn]) m.color.set(active);
      moduleOn.color
        .set(active)
        .lerp(new THREE.Color(palette.bg), dark ? 0.55 : 0.78);
      const lit = new Set<string>();
      const op = s?.op;
      const objOp = op?.op === "obj" || op?.op === "freeObj";
      if (s) {
        if (s.kind === "request") {
          lit.add("caller");
          lit.add(objOp ? "link:toObj" : "link:toPage");
        }
        if (
          ["split", "alloc", "merge", "free", "scan", "take", "fail"].includes(
            s.kind,
          )
        ) {
          lit.add("page").add("link:pageLanes").add("link:toRam").add("ram");
          if (objOp) lit.add("link:objToPage").add("obj");
        }
        if (["objAlloc", "objFree", "newSlab", "slabFree"].includes(s.kind))
          lit.add("obj").add("link:objLanes");
        if (s.kind === "newSlab" || s.kind === "slabFree")
          lit.add("link:objToPage");
        if (s.kind === "zero") lit.add("zero").add("link:zeroRam").add("ram");
        if (s.cache)
          lit.add(`cache:${s.caches.findIndex((c) => c.name === s.cache)}`);
        if (
          os === "linux" &&
          s.order !== undefined &&
          ["split", "merge", "free"].includes(s.kind)
        )
          lit.add(`plist:${4 - Math.min(s.order, 4)}`);
        if (
          os === "windows" &&
          (s.kind === "take" || s.kind === "free" || s.kind === "zero")
        )
          lit.add("plist:0").add("plist:1");
      }
      for (const [key, items] of regions)
        for (const it of items)
          it.obj.material = lit.has(key) ? it.on : it.base;
      for (const [key, elx] of nodeLabels)
        elx.style.color = lit.has(key) ? active : "var(--ink)";

      // Lanes
      cards.clear();
      const caches = s?.caches ?? [];
      caches.forEach((c, i) => {
        laneTitles[i].innerHTML =
          `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:${lit.has(`cache:${i}`) ? active : "var(--ink)"}">${c.name}</span><span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)"> · ${4096 / c.size} × ${c.size} B per page</span>`;
        c.slabs.forEach((sl, k) =>
          card(
            slotR(k),
            cacheLanes[i],
            `p${sl.pfn} · ${sl.used.length}/${sl.total}`,
            sl.used.join(" "),
            "#79d0d6",
            s?.start === sl.pfn && !!s?.cache,
          ),
        );
      });
      if (os === "linux") {
        (s?.freeArea ?? [])
          .slice()
          .reverse()
          .forEach((list, li) => {
            const order = 4 - li;
            laneTitles[2 + li].innerHTML =
              `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:${lit.has(`plist:${li}`) ? active : "var(--ink)"}">free_area[${order}]</span><span style="font-family:var(--font-tech);font-size:10.5px;color:var(--ink-soft)"> · ${L.freeArea(order)}</span>`;
            list.forEach((b, k) =>
              card(
                slotR(k),
                pageLanes[li],
                `${b}–${b + (1 << order) - 1}`,
                "",
                "#ffffff",
                s?.start === b && s?.order === order,
              ),
            );
          });
      } else if (s) {
        const lists: Array<[string, number[]]> = [
          [L.zeroed, s.lists.zeroed],
          [L.free, s.lists.free],
        ];
        lists.forEach(([name, list], li) => {
          laneTitles[2 + li].innerHTML =
            `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:${lit.has(`plist:${li}`) ? active : "var(--ink)"}">${name}</span>`;
          list
            .slice(0, 10)
            .forEach((p, k) =>
              card(
                slotR(k),
                pageLanes[li],
                `p${p}`,
                "",
                li === 0 ? "#f3f4f6" : "#ffffff",
                false,
              ),
            );
        });
      }

      // Pages and block brackets
      brackets.clear();
      const fr = s?.frames ?? [];
      tiles.forEach((t, p) => {
        const f = fr[p];
        t.mat.color.set(f ? pageColor(f.kind, f.owner) : "#ffffff");
        const inBlock =
          s?.start !== undefined &&
          s.pages !== undefined &&
          p >= s.start &&
          p < s.start + s.pages;
        t.edges.material = inBlock ? accentLine : kit.line;
        t.g.position.y = inBlock ? 0.16 : 0.05;
        const own = f?.owner
          ? f.kind === "slab"
            ? f.owner.replace(/^(kmalloc-|bucket )/, "").replace(/#\d+$/, "")
            : f.owner
          : "";
        t.label.innerHTML = `<div style="font-size:9.5px;font-weight:700;color:${inBlock ? active : "#1f2937"}">${p}</div><div style="font-size:9px;color:#374151">${own}</div>`;
      });
      if (os === "linux" && s) {
        // Each free block of free_area, and each allocation, as a bracket under the strip.
        const blocks: Array<[number, number, string]> = [];
        s.freeArea.forEach((list, o) =>
          list.forEach((b) => blocks.push([b, 1 << o, `o${o}`])),
        );
        const seen = new Set<number>();
        fr.forEach((f) => {
          if (f.block !== undefined && !seen.has(f.block)) {
            seen.add(f.block);
            const n = fr.filter((x) => x.block === f.block).length;
            blocks.push([f.block, n, `o${Math.log2(n)}`]);
          }
        });
        for (const [b, n, tag] of blocks) {
          const r0 = pageR(b) - PAGE.w / 2;
          const r1 = pageR(b + n - 1) + PAGE.w / 2;
          const u = PAGE.u + PAGE.h / 2 + 0.25;
          brackets.add(
            polyline(
              [
                at(r0 + 0.05, u - 0.12, 0.04),
                at(r0 + 0.05, u, 0.04),
                at(r1 - 0.05, u, 0.04),
                at(r1 - 0.05, u - 0.12, 0.04),
              ],
              kit.line,
            ),
          );
          const t = css("font-mono text-[9px] whitespace-nowrap");
          t.position.copy(at((r0 + r1) / 2, u + 0.32, 0.04));
          (t.element as HTMLElement).style.color = "var(--ink-soft)";
          t.element.textContent = tag;
          brackets.add(t);
        }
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
    void latest.current.freeze;
    return () => {
      cancelAnimationFrame(raf);
      controls.dispose();
      scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labelRenderer.domElement);
      api.current = null;
    };
  }, [dark, os]);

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
