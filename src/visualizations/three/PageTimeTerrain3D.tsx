import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { PALETTES, addLights } from "./hardware";

/**
 * A process's references as terrain: time runs left to right, pages front to back, and every
 * reference raises a small block at (time, page). Localities show up as ridges; the optional
 * working-set window is a translucent box over the last Δ references.
 */
export function PageTimeTerrain3D({
  trace,
  t,
  pages,
  delta,
  ws,
  labels,
}: {
  trace: number[];
  t: number;
  pages: number;
  delta?: number;
  ws?: number[];
  labels: { time: string; page: string };
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<((t: number, ws?: number[]) => void) | null>(null);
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
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 500);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = 1.35;
    addLights(scene);

    const SX = 0.32; // per reference
    const SZ = 0.55; // per page
    const W = trace.length * SX;
    const D = pages * SZ;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 1, D + 1),
      new THREE.MeshLambertMaterial({ color: dark ? "#1d2433" : "#eef1f7" }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, D / 2);
    scene.add(floor);
    const gridMat = new THREE.LineBasicMaterial({ color: palette.grid });
    for (let p = 0; p <= pages; p += 5) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.01, p * SZ),
        new THREE.Vector3(W, 0.01, p * SZ),
      ]);
      scene.add(new THREE.Line(g, gridMat));
    }
    const tag = (text: string, at: THREE.Vector3) => {
      const d = document.createElement("div");
      d.className = "font-mono text-[10px] whitespace-nowrap";
      d.style.color = "var(--ink-soft)";
      d.textContent = text;
      const o = new CSS2DObject(d);
      o.position.copy(at);
      scene.add(o);
    };
    for (let p = 0; p < pages; p += 5)
      tag(`p${p}`, new THREE.Vector3(-0.6, 0, p * SZ + SZ / 2));
    for (let x = 0; x <= trace.length; x += 16)
      tag(`t${x}`, new THREE.Vector3(x * SX, 0, D + 0.6));
    tag(labels.time + " →", new THREE.Vector3(W / 2, 0, D + 1.3));
    tag(labels.page + " →", new THREE.Vector3(-3.4, 0, D / 2 + 1.5));

    // One block per reference, built once; shown up to the current time.
    const geo = new THREE.BoxGeometry(SX * 0.9, 0.45, SZ * 0.8);
    const past = new THREE.MeshLambertMaterial({ color: "#7b9cf0" });
    const inWin = new THREE.MeshLambertMaterial({ color: "#f59e0b" });
    const now = new THREE.MeshLambertMaterial({ color: palette.accent });
    const blocks = trace.map((page, i) => {
      // Stack repeated references to the same page in the same 8-reference stretch.
      const stack = trace
        .slice(Math.max(0, i - 7), i)
        .filter((p) => p === page).length;
      const m = new THREE.Mesh(geo, past);
      m.position.set(i * SX + SX / 2, 0.23 + stack * 0.12, page * SZ + SZ / 2);
      scene.add(m);
      return m;
    });
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1.4, D + 0.3),
      new THREE.MeshBasicMaterial({
        color: "#f59e0b",
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      }),
    );
    box.visible = false;
    scene.add(box);
    const cursor = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.04, D + 0.6),
      new THREE.MeshBasicMaterial({ color: palette.accent }),
    );
    scene.add(cursor);

    const fit = () => {
      const w = el.clientWidth;
      const h = Math.max(1, el.clientHeight);
      renderer.setSize(w, h);
      labelRenderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    // Far enough back that the whole time axis fits the view.
    camera.position.set(W / 2, 30, D / 2 + 44);
    controls.target.set(W / 2, 0, D / 2 - 1);
    controls.update();
    let size = "";

    const update = (tt: number, wsNow?: number[]) => {
      blocks.forEach((b, i) => {
        b.visible = i <= tt;
        const inside = delta !== undefined && i > tt - delta && i <= tt;
        b.material = i === tt ? now : inside ? inWin : past;
      });
      if (delta !== undefined) {
        box.visible = true;
        const from = Math.max(0, tt - delta + 1);
        box.scale.x = (tt - from + 1) * SX;
        box.position.set(from * SX + ((tt - from + 1) * SX) / 2, 0.7, D / 2);
      }
      cursor.position.set(tt * SX + SX / 2, 0.02, D / 2);
      void wsNow;
    };
    api.current = update;
    update(t, ws);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) {
        size = `${el.clientWidth}x${el.clientHeight}`;
        fit();
      }
      controls.update();
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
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
  }, [dark, trace, pages, delta]);

  useEffect(() => {
    api.current?.(t, ws);
  }, [t, ws]);

  return <div ref={host} className="relative h-full w-full overflow-hidden" />;
}
