import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Move, Plus } from "lucide-react";
import type { MpStep } from "@/simulations/memory/multiprog";
import {
  PALETTES,
  addLights,
  box,
  lgaCpu,
  m2Ssd,
  makeKit,
  polyline,
} from "./hardware";
import { eventColor, type EventKind } from "../eventColors";

export interface MultiprogLabels {
  ready: string;
  cpu: string;
  idle: string;
  ssd: string;
  ssdSub: string;
  deviceQueue: string;
  suspended: string;
  imc: string;
  ram: string;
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
const P = { cpu: [3.4, 3.2], imc: [9.4, 3.2], ssd: [-17.5, -4.6] } as const;
const READY = { left: -15.5, u: 3.2 };
const DEVQ = { left: -11.5, u: -4.6 };
const SUSP = { left: -15.5, u: 7.4 };
const CARD = { w: 1.6, h: 1.0, gap: 0.25 };
const G = {
  left: 13.2,
  top: 6.4,
  tw: 2.9,
  th: 1.7,
  gx: 0.45,
  gy: 0.45,
  cols: 4,
};
const tileRU = (i: number): [number, number] => [
  G.left + (i % G.cols) * (G.tw + G.gx) + G.tw / 2,
  G.top - Math.floor(i / G.cols) * (G.th + G.gy) - G.th / 2,
];
const slot = (
  lane: { left: number; u: number },
  i: number,
): [number, number] => [
  lane.left + i * (CARD.w + CARD.gap) + CARD.w / 2,
  lane.u,
];

/** Process colours (pastel, never an event colour). */
export const procColor = (pid: number) =>
  `hsl(${(pid * 47 + 200) % 360}, 62%, 74%)`;

/**
 * Several processes sharing one CPU, the RAM frames and the paging SSD: the ready queue, the CPU,
 * the SSD's queue of page reads, frames coloured by owner, and suspended processes.
 */
export function MultiprogDiagram({
  step,
  frameCount,
  labels,
  freeze,
}: {
  step: MpStep | null;
  frameCount: number;
  labels: MultiprogLabels;
  freeze?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{
    update: (s: MpStep | null) => void;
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
    const css = (cls: string) => {
      const d = document.createElement("div");
      d.className = cls;
      d.style.pointerEvents = "none";
      return new CSS2DObject(d);
    };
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
    const NAME = (s: string) =>
      `<span style="font-family:var(--font-tech);font-weight:700;font-size:13px;color:var(--ink)">${s}</span>`;
    const SUB = (s: string) =>
      `<div style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${s}</div>`;
    const lane = (
      ln: { left: number; u: number },
      slots: number,
      key: string,
      title: string,
    ) => {
      const right = ln.left + slots * (CARD.w + CARD.gap) - CARD.gap;
      const l = polyline(
        [
          [ln.left - 0.35, ln.u + 0.75],
          [right + 0.35, ln.u + 0.75],
          [right + 0.35, ln.u - 0.75],
          [ln.left - 0.35, ln.u - 0.75],
          [ln.left - 0.35, ln.u + 0.75],
        ].map(([R, u]) => at(R, u, 0.03)),
        new THREE.LineDashedMaterial({
          color: palette.line,
          dashSize: 0.16,
          gapSize: 0.1,
        }),
      );
      scene.add(l);
      mark(key, l, l.material as THREE.Material, linkOn);
      text(
        ln.left - 0.35,
        ln.u + 1.2,
        `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:var(--ink)">${title}</span>`,
        true,
      );
      return right;
    };

    // ---- Parts ----
    const readyRight = lane(READY, 8, "ready", L.ready);
    const devRight = lane(DEVQ, 8, "devq", L.deviceQueue);
    lane(SUSP, 8, "susp", L.suspended);
    const cpu = lgaCpu(kit);
    cpu.position.copy(at(...P.cpu));
    cpu.scale.setScalar(0.85);
    scene.add(cpu);
    edgesOf(cpu, "cpu");
    const cpuLab = text(P.cpu[0], P.cpu[1] - 1.9, NAME(L.cpu));
    const imc = box(kit, 1.6, 0.26, 1.6, { mat: kit.chip });
    imc.position.copy(at(...P.imc));
    scene.add(imc);
    edgesOf(imc, "imc");
    text(P.imc[0], P.imc[1] - 1.55, NAME(L.imc));
    const ssd = m2Ssd(kit, 4.6);
    ssd.position.copy(at(...P.ssd));
    ssd.scale.setScalar(0.9);
    ssd.rotation.y = Math.PI / 4;
    scene.add(ssd);
    edgesOf(ssd, "ssd");
    const ssdLab = text(P.ssd[0], P.ssd[1] - 1.55, NAME(L.ssd) + SUB(L.ssdSub));

    const rows = Math.ceil(frameCount / G.cols);
    const gRight = G.left + G.cols * (G.tw + G.gx) - G.gx;
    const gBottom = G.top - rows * (G.th + G.gy) + G.gy;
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
    text(G.left - 0.4, gBottom - 1.1, NAME(L.ram), true);
    const tiles = Array.from({ length: frameCount }, (_, i) => {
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

    // ---- Links ----
    const [cR, cu] = P.cpu;
    const [iR, iu] = P.imc;
    const [sR, su] = P.ssd;
    const LINKS: Record<string, Array<[number, number]>> = {
      dispatch: [
        [readyRight + 0.35, READY.u],
        [cR - 2.1, cu],
      ],
      access: [
        [cR + 2.1, cu],
        [iR - 1.3, iu],
      ],
      mem: [
        [iR + 1.3, iu],
        [G.left - 0.4, iu],
      ],
      fault: [
        [cR, cu - 2.6],
        [cR, DEVQ.u + 1.7],
        [devRight + 1.4, DEVQ.u + 1.7],
        [devRight + 1.4, DEVQ.u],
        [devRight + 0.35, DEVQ.u],
      ],
      serve: [
        [DEVQ.left - 0.35, DEVQ.u],
        [sR + 2.3, su],
      ],
      pcie: [
        [sR, su - 0.6],
        [sR, su - 2.6],
        [iR, su - 2.6],
        [iR, iu - 1.0],
      ],
      wake: [
        [sR - 2.3, su],
        [READY.left - 2.2, su],
        [READY.left - 2.2, READY.u],
        [READY.left - 0.35, READY.u],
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

    const cards = new THREE.Group();
    scene.add(cards);
    const packet = new THREE.Group();
    packet.add(box(kit, 0.9, 0.12, 0.65, { mat: packetMat }));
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
    const lift = (k: string) => linkPts(k, 0.45);

    const FIT = [
      at(-21.5, 9.2),
      at(gRight + 1, 9.2),
      at(-21.5, -9.6),
      at(gRight + 1, -9.6),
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
      pid: number,
      R: number,
      u: number,
      hot: boolean,
      sub = "",
    ) => {
      const g = box(kit, CARD.w, 0.08, CARD.h * S3, {
        mat: new THREE.MeshLambertMaterial({ color: procColor(pid) }),
        lineMat: hot ? accentLine : kit.line,
      });
      g.rotation.y = Math.PI / 4;
      g.position.copy(at(R, u, hot ? 0.16 : 0.06));
      cards.add(g);
      const lab = css("text-center leading-tight whitespace-nowrap font-mono");
      lab.position.copy(at(R, u, 0.25));
      lab.element.innerHTML = `<div style="font-size:10.5px;font-weight:700;color:#1f2937">P${pid}</div>${sub ? `<div style="font-size:9px;color:#374151">${sub}</div>` : ""}`;
      cards.add(lab);
    };

    const update = (s: MpStep | null) => {
      const ev: EventKind = !s
        ? "decision"
        : s.event === "hit"
          ? "run"
          : s.event === "fault"
            ? "interrupt"
            : s.event === "ioDone"
              ? "io"
              : s.event === "idle"
                ? "idle"
                : "decision";
      const active = eventColor(ev, dark);
      for (const m of [accentLine, linkOn, headOn, packetMat])
        m.color.set(active);
      const lit = new Set<string>();
      let path: THREE.Vector3[] | null = null;
      let ptext = "";
      if (s?.event === "hit" && s.frame !== null) {
        ["cpu", "link:access", "imc", "link:mem", "ram"].forEach((x) =>
          lit.add(x),
        );
        path = [
          at(...P.cpu, 0.45),
          ...lift("access"),
          at(...P.imc, 0.45),
          ...lift("mem"),
          at(...tileRU(s.frame), 0.45),
        ];
        ptext = `p${s.page}`;
      } else if (s?.event === "fault") {
        ["cpu", "link:fault", "devq"].forEach((x) => lit.add(x));
        path = [at(...P.cpu, 0.45), ...lift("fault")];
        ptext = "#PF";
      } else if (s?.event === "ioDone") {
        [
          "ssd",
          "link:pcie",
          "imc",
          "link:mem",
          "ram",
          "link:wake",
          "ready",
        ].forEach((x) => lit.add(x));
        if (s.frame !== null)
          path = [
            at(...P.ssd, 0.45),
            ...lift("pcie"),
            at(...P.imc, 0.45),
            ...lift("mem"),
            at(...tileRU(s.frame), 0.45),
          ];
        ptext = `P${s.pid} p${s.page}`;
      } else if (s?.event === "suspend" || s?.event === "resume")
        lit.add("susp").add("ready");
      if (s?.disk.busy !== null && s?.disk.busy !== undefined)
        lit.add("link:serve");
      if (s?.cpu !== null && s?.cpu !== undefined) lit.add("link:dispatch");
      for (const [key, items] of regions)
        for (const it of items)
          it.obj.material = lit.has(key) ? it.on : it.base;

      cards.clear();
      (s?.ready ?? []).forEach((pid, i) => card(pid, ...slot(READY, i), false));
      (s?.disk.queue ?? []).forEach((pid, i) =>
        card(pid, ...slot(DEVQ, i), false),
      );
      (s?.procs.filter((p) => p.state === "suspended") ?? []).forEach((p, i) =>
        card(p.pid, ...slot(SUSP, i), s?.pid === p.pid),
      );
      if (s?.cpu) card(s.cpu, P.cpu[0], P.cpu[1], true, `p${s.page ?? ""}`);
      if (s?.disk.busy)
        card(
          s.disk.busy,
          P.ssd[0] + 0.2,
          P.ssd[1] + 0.9,
          true,
          `${s.disk.left}`,
        );
      cpuLab.innerHTML = NAME(L.cpu) + SUB(s?.cpu ? `P${s.cpu}` : L.idle);
      ssdLab.innerHTML =
        NAME(L.ssd) +
        SUB(s?.disk.busy ? `P${s.disk.busy} · ${L.ssdSub}` : L.ssdSub);
      tiles.forEach((t, i) => {
        const f = s?.frames[i];
        t.mat.color.set(f ? procColor(f.pid) : "#ffffff");
        const on =
          s?.frame === i && (s.event === "hit" || s.event === "ioDone");
        t.edges.material = on ? accentLine : kit.line;
        t.label.innerHTML = f
          ? `<div style="font-size:10px;font-weight:700;color:#1f2937">P${f.pid}</div><div style="font-size:9.5px;color:#374151">p${f.page}</div>`
          : `<div style="font-size:9.5px;color:#6b7280">#${i}</div>`;
      });
      (ptag.element as HTMLElement).textContent = ptext;
      (ptag.element as HTMLElement).style.color = active;
      if (path) {
        flight = { path, start: performance.now(), dur: 900 };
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
        packet.position.copy(along(flight.path, Math.min(1, k)));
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
  }, [dark, frameCount]);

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
