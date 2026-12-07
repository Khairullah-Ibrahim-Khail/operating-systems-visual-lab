import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { CoherenceStep } from "@/simulations/cpu-arch/coherence";
import {
  PALETTES,
  addLights,
  box,
  ddr5Module,
  lgaCpu,
  makeKit,
  polyline,
} from "./hardware";
import { Mover, type Leg } from "./motion";
import { useMotionBudget } from "./motionBudget";

/**
 * Multicore cache coherence as an isometric diagram (CPU-scheduling style): each core with its
 * registers and its private L1 cache (the line's MESI state and value), the shared bus every L1
 * snoops, the shared L3 and memory controller, and RAM. Each bus message of a step travels as a
 * packet: requests from the requesting L1 onto the bus, flushes from the owning L1 to the
 * requester and to memory, invalidations from the bus to the other caches. With store buffers, each
 * core has a small FIFO between it and its L1: a store waits there (invisible to the other cores)
 * until the buffer drains or the core runs MFENCE.
 */
export interface CoherenceLabels {
  core: string;
  l1: string;
  bus: string;
  l3: string;
  ram: string;
  reg: string;
  sb: string;
  empty: string;
  hint: string;
  zoomIn: string;
  zoomOut: string;
  resetView: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) =>
  new THREE.Vector3(
    (r * 1.4 * S2 - u * S6) / 2,
    y,
    (-r * 1.4 * S2 - u * S6) / 2,
  );
const MESI_COLOR: Record<string, string> = {
  M: "#dc2626",
  E: "#2563eb",
  S: "#16a34a",
  I: "#94a3b8",
};

export function CoherenceScene({
  cores,
  addrs,
  buffers = false,
  step,
  labels,
}: {
  cores: number;
  addrs: string[];
  buffers?: boolean;
  step: CoherenceStep | null;
  labels: CoherenceLabels;
}) {
  const addr = addrs[0];
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(
    null,
  );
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
    const grid = new THREE.GridHelper(160, 160, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);
    const tag = (html: string, at: THREE.Vector3) => {
      const d = document.createElement("div");
      d.className = "text-center leading-tight whitespace-nowrap";
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
      return d;
    };
    const name = (t: string) =>
      `<b style="font-family:var(--font-tech);font-size:12px;color:var(--ink)">${t}</b>`;

    const xOf = (c: number) => -((cores - 1) * 9) / 2 + c * 9;
    const BUS_U = -1.5;
    // With store buffers the core sits higher and its buffer sits between it and the L1.
    const CORE_U = buffers ? 11.5 : 8;
    const SB_U = 6.6;
    const sbTags: HTMLDivElement[] = [];
    const sbMats: THREE.MeshLambertMaterial[] = [];
    const coreTags: HTMLDivElement[] = [];
    const l1Tags: HTMLDivElement[] = [];
    const l1Mats: THREE.MeshLambertMaterial[] = [];
    for (let c = 0; c < cores; c++) {
      const cpu = lgaCpu(kit);
      cpu.scale.setScalar(0.6);
      cpu.position.copy(iso(xOf(c), CORE_U));
      scene.add(cpu);
      coreTags.push(tag("", iso(xOf(c) + 2.8, CORE_U)));
      (scene.children[scene.children.length - 1] as CSS2DObject).center.set(
        0,
        0.5,
      );
      coreTags[c].style.textAlign = "left";
      if (buffers) {
        const m = new THREE.MeshLambertMaterial({ color: "#fef3c7" });
        sbMats.push(m);
        const sbBox = box(kit, 2.6, 0.3, 1.2, { mat: m });
        sbBox.position.copy(iso(xOf(c), SB_U));
        scene.add(sbBox);
        const d = tag("", iso(xOf(c) + 3.2, SB_U));
        (scene.children[scene.children.length - 1] as CSS2DObject).center.set(
          0,
          0.5,
        );
        d.style.textAlign = "left";
        sbTags.push(d);
        scene.add(
          polyline(
            [iso(xOf(c), CORE_U - 2.9, 0.3), iso(xOf(c), SB_U + 0.7, 0.3)],
            kit.line,
          ),
        );
        scene.add(
          polyline(
            [iso(xOf(c), SB_U - 0.7, 0.3), iso(xOf(c), 3.8, 0.3)],
            kit.line,
          ),
        );
      }
      const mat = new THREE.MeshLambertMaterial({ color: "#e2e8f0" });
      l1Mats.push(mat);
      const l1 = box(kit, 3.2, 0.4, 2.2, { mat });
      l1.position.copy(iso(xOf(c), 2.6));
      scene.add(l1);
      l1Tags.push(tag("", iso(xOf(c) + 3.2, 2.6)));
      (scene.children[scene.children.length - 1] as CSS2DObject).center.set(
        0,
        0.5,
      );
      l1Tags[c].style.textAlign = "left";
      if (!buffers)
        scene.add(
          polyline([iso(xOf(c), 6.5, 0.3), iso(xOf(c), 3.8, 0.3)], kit.line),
        );
      scene.add(
        polyline([iso(xOf(c), 1.4, 0.3), iso(xOf(c), BUS_U, 0.3)], kit.line),
      );
    }
    const busFrom = iso(xOf(0) - 4, BUS_U, 0.3);
    const busTo = iso(xOf(cores - 1) + 4, BUS_U, 0.3);
    const busMat = new THREE.MeshBasicMaterial({ color: palette.link });
    scene.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.LineCurve3(busFrom, busTo),
          1,
          0.14,
          6,
        ),
        busMat,
      ),
    );
    tag(
      `<span style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${L.bus}</span>`,
      busTo.clone().add(iso(2.2, 0)),
    );
    const l3 = box(kit, 6, 0.5, 2.6, { mat: kit.chip });
    l3.position.copy(iso(0, -5));
    scene.add(l3);
    tag(name(L.l3), iso(0, -7));
    scene.add(polyline([iso(0, BUS_U, 0.3), iso(0, -3.6, 0.3)], kit.line));
    const ram = ddr5Module(kit, 4.6);
    ram.scale.setScalar(0.8);
    ram.position.copy(iso(10, -5.5));
    scene.add(ram);
    const ramTag = tag("", iso(10, -7.5));
    scene.add(polyline([iso(3, -5, 0.3), iso(8, -5.5, 0.3)], kit.line));

    // Bus message packets.
    const packet = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.28, 0.55),
      new THREE.MeshBasicMaterial({ color: palette.accent }),
    );
    packet.visible = false;
    scene.add(packet);
    const ptag = tag("", new THREE.Vector3());
    const pobj = scene.children[scene.children.length - 1] as CSS2DObject;
    const mover = new Mover<string>();
    let lastStep: CoherenceStep | null | undefined = undefined;
    const update = () => {
      const { step: s, labels: Lb } = latest.current;
      if (s === lastStep) return;
      lastStep = s;
      for (let c = 0; c < cores; c++) {
        const focus =
          s?.op.core === c && addrs.includes(s.op.addr) ? s.op.addr : addr;
        const l = s?.state.caches[c][focus];
        const st = l?.state ?? "I";
        l1Mats[c].color
          .set(st === "I" ? "#e2e8f0" : MESI_COLOR[st])
          .lerp(new THREE.Color("#ffffff"), 0.55);
        l1Tags[c].innerHTML = `${name(`${Lb.l1} ${c}`)}${addrs
          .map((a) => {
            const la = s?.state.caches[c][a];
            const sa = la?.state ?? "I";
            return `<div style="font-family:var(--font-tech);font-size:12px;font-weight:700;color:${MESI_COLOR[sa]}">${a}: ${sa}${sa !== "I" && la ? ` = ${la.value}` : ""}</div>`;
          })
          .join("")}`;
        if (buffers) {
          const q = s?.state.sb[c] ?? [];
          sbMats[c].color.set(q.length ? "#fcd34d" : "#fef3c7");
          sbTags[c].innerHTML =
            `${name(Lb.sb)}<div style="font-family:var(--font-tech);font-size:12px;font-weight:700;color:${q.length ? "#b45309" : "var(--ink-soft)"}">${q.length ? q.map((e) => `${e.addr} = ${e.value}`).join(", ") : Lb.empty}</div>`;
        }
        const active = s?.op.core === c;
        coreTags[c].innerHTML =
          `${name(`${Lb.core} ${c}`)}<div style="font-family:var(--font-tech);font-size:11px;color:${active ? "#2563eb" : "var(--ink-soft)"};font-weight:${active ? 700 : 400}">${Lb.reg} = ${s?.state.regs[c] ?? 0}${active ? ` · ${s!.op.op.toUpperCase()}` : ""}</div>`;
      }
      ramTag.innerHTML = `${name(Lb.ram)}<div style="font-family:var(--font-tech);font-size:11px;color:var(--ink-soft)">${addrs.map((a) => `${a} = ${s?.state.memory[a] ?? "—"}`).join(" · ")}</div>`;
      const pre: Leg<string>[] = [];
      if (s && buffers) {
        const c = s.op.core;
        const corePt = iso(xOf(c), CORE_U - 2.9, 0.6);
        const sbPt = iso(xOf(c), SB_U, 0.6);
        const l1Pt = iso(xOf(c), 3.8, 0.6);
        if (s.key === "bufferStore")
          pre.push({
            path: [corePt, sbPt],
            data: `${s.op.addr} = ${s.op.n ?? 1}`,
          });
        if (s.key === "readForward")
          pre.push({
            path: [sbPt, corePt],
            data: `${s.op.addr} = ${s.state.regs[c]}`,
          });
        for (const e of s.drained)
          pre.push({ path: [sbPt, l1Pt], data: `${e.addr} = ${e.value}` });
      }
      const legs: Leg<string>[] = [
        ...pre,
        ...(s?.bus ?? []).map((b) => {
          const src = iso(xOf(b.from), 1.4, 0.6);
          const onBus = iso(xOf(b.from), BUS_U, 0.6);
          if (b.kind === "Flush" && b.to !== undefined)
            return {
              path: [
                src,
                onBus,
                iso(xOf(b.to), BUS_U, 0.6),
                iso(xOf(b.to), 1.4, 0.6),
              ],
              data: `Flush ${b.addr}`,
            };
          if (b.kind === "Invalidate" && b.to !== undefined)
            return {
              path: [
                onBus,
                iso(xOf(b.to), BUS_U, 0.6),
                iso(xOf(b.to), 1.4, 0.6),
              ],
              data: `Invalidate`,
            };
          return {
            path: [src, onBus, iso(0, BUS_U, 0.6), iso(0, -3.6, 0.6)],
            data: `${b.kind} ${b.addr}`,
          };
        }),
      ];
      if (legs.length) {
        mover.go(legs, budget.current * Math.min(2, 0.7 + legs.length * 0.35));
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
        ptag.textContent = "";
      }
    };

    const FIT = [
      iso(xOf(0) - 5, CORE_U + 2.5),
      iso(xOf(cores - 1) + 9, CORE_U + 2.5),
      iso(xOf(cores - 1) + 14, BUS_U),
      iso(xOf(cores - 1) + 6, -8.5),
      iso(xOf(0) - 5, -8.5),
      iso(13, -8.5),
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
      let w = b - a + 1;
      let h = d - c + 1;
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
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      if (mover.active) {
        const leg = mover.tick(performance.now());
        packet.position.copy(mover.pos);
        pobj.position.copy(mover.pos).add(new THREE.Vector3(0, 0.6, 0));
        ptag.innerHTML = leg
          ? `<span style="font-family:var(--font-tech);font-size:11px;font-weight:700;color:${palette.accent};background:var(--panel);padding:0 3px">${leg.data}</span>`
          : "";
        if (!leg) packet.visible = false;
      }
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    api.current = {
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
  }, [dark, cores, addrs.join(","), buffers]);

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
    </div>
  );
}
