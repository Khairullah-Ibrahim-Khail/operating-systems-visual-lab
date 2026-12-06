import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Box, Network } from "lucide-react";
import { canUseWebGL } from "@/visualizations/three/CpuMachine3D";
import { PALETTES, addLights } from "@/visualizations/three/hardware";
import {
  ENTRIES,
  type HashStep,
  type InvStep,
  type TableNode,
} from "@/simulations/memory/pagetables";

type K = (key: string, p?: Record<string, string | number>) => string;
const NAMES = { 4: "PML4", 3: "PDPT", 2: "PD", 1: "PT" } as const;
const SOFT = "var(--ink-soft)";
const INK = "var(--ink)";
const PLAY = "var(--play)";
const fmt = (b: number) =>
  b >= 2 ** 30 ? `${b / 2 ** 30} GiB` : `${b / 1024} KiB`;

/** The tables a process really has: four columns (levels), each table drawn as its 512 entries. */
function Tree2D({
  tables,
  path,
  k,
}: {
  tables: TableNode[];
  path: number[] | null;
  k: K;
}) {
  const W = 860;
  const levels = [4, 3, 2, 1] as const;
  const colX = (l: number) => 40 + (4 - l) * 205;
  const TW = 118;
  const byLevel = levels.map((l) => tables.filter((t) => t.level === l));
  const H = Math.max(300, Math.max(...byLevel.map((x) => x.length)) * 130 + 40);
  const pos = new Map<string, { x: number; y: number; h: number }>();
  byLevel.forEach((list, li) => {
    const n = list.length;
    list.forEach((t, i) =>
      pos.set(`${t.level}:${t.path.join(".")}`, {
        x: colX(levels[li]),
        y: 30 + ((H - 60) / n) * i + 6,
        h: Math.min(110, (H - 60) / n - 14),
      }),
    );
  });
  const entryY = (p: { y: number; h: number }, e: number) =>
    p.y + 6 + (e / ENTRIES) * (p.h - 12);
  const onPath = (t: TableNode) =>
    path !== null && t.path.every((v, i) => path[i] === v);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label={k("pt.ml.title")}
    >
      {levels.map((l) => (
        <text
          key={l}
          x={colX(l) + TW / 2}
          y={18}
          textAnchor="middle"
          fontSize={12}
          fontWeight={700}
          fill={INK}
        >
          {NAMES[l]}
        </text>
      ))}
      {tables.map((t) => {
        const p = pos.get(`${t.level}:${t.path.join(".")}`)!;
        const hot = onPath(t);
        return (
          <g key={`${t.level}:${t.path.join(".")}`}>
            <rect
              x={p.x}
              y={p.y}
              width={TW}
              height={p.h}
              fill="var(--panel)"
              stroke={hot ? PLAY : "var(--hair)"}
              strokeWidth={hot ? 2 : 1}
            />
            <text
              x={p.x + TW / 2}
              y={p.y + p.h + 12}
              textAnchor="middle"
              fontSize={9.5}
              fill={SOFT}
            >
              {k("pt.ml.entries", { n: t.used.length })}
            </text>
            {t.used.map((e) => {
              const y = entryY(p, e);
              const sel = hot && path![4 - t.level] === e;
              const childKey =
                t.level > 1
                  ? `${t.level - 1}:${[...t.path, e].join(".")}`
                  : null;
              const child = childKey ? pos.get(childKey) : null;
              return (
                <g key={e}>
                  <rect
                    x={p.x + 4}
                    y={y - 3}
                    width={TW - 8}
                    height={6}
                    fill={sel ? PLAY : "#9fb3f0"}
                  />
                  <text
                    x={p.x + TW - 6}
                    y={y - 5}
                    textAnchor="end"
                    fontSize={9}
                    fill={sel ? INK : SOFT}
                  >
                    [{e}]
                  </text>
                  {child && (
                    <path
                      d={`M${p.x + TW},${y} C${p.x + TW + 40},${y} ${child.x - 40},${child.y + child.h / 2} ${child.x},${child.y + child.h / 2}`}
                      fill="none"
                      stroke={sel ? PLAY : SOFT}
                      strokeWidth={sel ? 2 : 1}
                    />
                  )}
                  {!child && t.level === 1 && (
                    <text
                      x={p.x + TW + 8}
                      y={y + 3}
                      fontSize={9.5}
                      fill={sel ? INK : SOFT}
                    >
                      → {k("pt.ml.frame")}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

/** The same tables in 3D: one layer per level, used entries as bars, links down to the next level. */
function Tree3D({
  tables,
  path,
}: {
  tables: TableNode[];
  path: number[] | null;
}) {
  const host = useRef<HTMLDivElement>(null);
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
    const labels = new CSS2DRenderer();
    Object.assign(labels.domElement.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
    });
    el.appendChild(labels.domElement);
    const scene = new THREE.Scene();
    addLights(scene);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    const LAYER = 4.2;
    const slabMat = new THREE.MeshLambertMaterial({
      color: dark ? "#2a3142" : "#e8ecf5",
      transparent: true,
      opacity: 0.9,
    });
    const usedMat = new THREE.MeshLambertMaterial({ color: "#9fb3f0" });
    const hotMat = new THREE.MeshLambertMaterial({ color: palette.accent });
    const lineMat = new THREE.LineBasicMaterial({ color: palette.link });
    const hotLine = new THREE.LineBasicMaterial({ color: palette.accent });
    const pos = new Map<string, THREE.Vector3>();
    const levels = [4, 3, 2, 1] as const;
    levels.forEach((l) => {
      const list = tables.filter((t) => t.level === l);
      list.forEach((t, i) =>
        pos.set(
          `${l}:${t.path.join(".")}`,
          new THREE.Vector3(
            (i - (list.length - 1) / 2) * 7,
            (l - 1) * LAYER,
            0,
          ),
        ),
      );
    });
    const onPath = (t: TableNode) =>
      path !== null && t.path.every((v, i) => path[i] === v);
    for (const t of tables) {
      const p = pos.get(`${t.level}:${t.path.join(".")}`)!;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.15, 3), slabMat);
      slab.position.copy(p);
      scene.add(slab);
      const d = document.createElement("div");
      d.className = "font-mono text-[11px] font-bold whitespace-nowrap";
      d.style.color = "var(--ink)";
      d.textContent = NAMES[t.level];
      const o = new CSS2DObject(d);
      o.position.copy(p).add(new THREE.Vector3(-3.3, 0, 0));
      scene.add(o);
      for (const e of t.used) {
        const x = -2.5 + (e / ENTRIES) * 5;
        const sel = onPath(t) && path![4 - t.level] === e;
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.6, 2.6),
          sel ? hotMat : usedMat,
        );
        bar.position.copy(p).add(new THREE.Vector3(x, 0.35, 0));
        scene.add(bar);
        if (t.level > 1) {
          const c = pos.get(`${t.level - 1}:${[...t.path, e].join(".")}`);
          if (c)
            scene.add(
              new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([
                  p.clone().add(new THREE.Vector3(x, 0, 0)),
                  c.clone().add(new THREE.Vector3(0, 0.1, 0)),
                ]),
                sel ? hotLine : lineMat,
              ),
            );
        }
      }
    }
    camera.position.set(14, 12, 22);
    controls.target.set(0, LAYER * 1.5, 0);
    controls.update();
    let size = "";
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) {
        size = `${el.clientWidth}x${el.clientHeight}`;
        renderer.setSize(el.clientWidth, el.clientHeight);
        labels.setSize(el.clientWidth, el.clientHeight);
        camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
        camera.updateProjectionMatrix();
      }
      controls.update();
      renderer.render(scene, camera);
      labels.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      controls.dispose();
      scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labels.domElement);
    };
  }, [dark, tables, path]);
  return <div ref={host} className="relative h-full w-full overflow-hidden" />;
}

export function MultilevelView({
  tables,
  path,
  va,
  multilevelBytes,
  flatBytes,
  k,
  initialView,
}: {
  tables: TableNode[];
  path: number[] | null;
  va: string;
  multilevelBytes: number;
  flatBytes: number;
  k: K;
  initialView?: "3d" | "2d";
}) {
  const [view, setView] = useState<"3d" | "2d">(initialView ?? "2d");
  const webgl = canUseWebGL();
  return (
    <div className="relative h-full min-h-0 border border-hair">
      {webgl && (
        <div
          className="absolute start-2 top-2 z-10 flex border border-hair bg-panel"
          role="group"
          aria-label={k("vm.view")}
        >
          {(["3d", "2d"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] ${view === v ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
            >
              {v === "3d" ? (
                <Box size={13} aria-hidden />
              ) : (
                <Network size={13} aria-hidden />
              )}
              {k(v === "3d" ? "pt.view3d" : "pt.view2d")}
            </button>
          ))}
        </div>
      )}
      {view === "3d" && webgl ? (
        <Tree3D tables={tables} path={path} />
      ) : (
        <div className="h-full overflow-auto p-3 pt-12">
          <div className="flex flex-wrap gap-6 font-mono text-[12px] text-ink">
            <span>
              {path
                ? k("pt.ml.walk", { va, p: path.join(" → ") })
                : k("pt.ml.overview")}
            </span>
          </div>
          <Tree2D tables={tables} path={path} k={k} />
          <div className="mt-2 grid max-w-xl grid-cols-[10rem_1fr] items-center gap-x-3 gap-y-1 text-[12px]">
            <span className="text-ink-soft">{k("pt.ml.flat")}</span>
            <span className="font-mono font-bold text-ink">
              {fmt(flatBytes)}
            </span>
            <span className="text-ink-soft">
              {k("pt.ml.multi", { n: tables.length })}
            </span>
            <span className="font-mono font-bold text-ink">
              {fmt(multilevelBytes)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function HashedView({
  step,
  buckets,
  k,
}: {
  step: HashStep | null;
  buckets: number;
  k: K;
}) {
  const tbl = step?.buckets ?? Array.from({ length: buckets }, () => []);
  return (
    <div className="h-full overflow-auto border border-hair p-4">
      <div className="flex flex-wrap items-center gap-3 font-mono text-[13px] text-ink">
        <span className="border border-hair px-2 py-1">
          VPN {step ? `0x${step.vpn.toString(16)}` : "—"}
        </span>
        <span className="text-ink-soft">→</span>
        <span className="border border-active px-2 py-1">
          hash(VPN) mod {buckets}
        </span>
        <span className="text-ink-soft">→</span>
        <span className="border border-hair px-2 py-1">
          {k("pt.hash.bucket")} {step ? step.bucket : "—"}
        </span>
        {step && (
          <span className={step.found ? "text-success" : "text-danger"}>
            {step.op === "insert"
              ? k("pt.hash.inserted", { f: step.frame ?? "" })
              : step.found
                ? k("pt.hash.found", { f: step.frame ?? "", n: step.probes })
                : k("pt.hash.missing", { n: step.probes })}
          </span>
        )}
      </div>
      <div className="mt-4 space-y-1.5">
        {tbl.map((chain, b) => (
          <div key={b} className="flex items-center gap-1.5">
            <span
              className={`w-20 border px-2 py-1 text-end font-mono text-[11px] ${step?.bucket === b ? "border-active bg-play/10 font-bold" : "border-hair text-ink-soft"}`}
            >
              {k("pt.hash.bucket")} {b}
            </span>
            {chain.map((e, i) => {
              const probed =
                step?.bucket === b && step.op === "lookup" && i < step.probes;
              const hit = probed && step!.found && i === step!.probes - 1;
              const isNew =
                step?.op === "insert" &&
                step.bucket === b &&
                i === chain.length - 1;
              return (
                <span key={i} className="flex items-center gap-1.5">
                  <span className="text-ink-soft">→</span>
                  <span
                    className={`border px-2 py-1 font-mono text-[11px] ${hit ? "border-success bg-success/10 font-bold" : isNew ? "border-active bg-play/10 font-bold" : probed ? "border-[#d97706] bg-[#d97706]/10" : "border-hair"}`}
                  >
                    0x{e.vpn.toString(16)} → #{e.frame}
                  </span>
                </span>
              );
            })}
            {!chain.length && (
              <span className="font-mono text-[11px] text-ink-soft">—</span>
            )}
          </div>
        ))}
      </div>
      <p className="mt-4 max-w-3xl text-[12px] leading-relaxed text-ink-soft">
        {k("pt.hash.note")}
      </p>
    </div>
  );
}

export function InvertedView({ step, k }: { step: InvStep | null; k: K }) {
  if (!step)
    return (
      <div className="h-full border border-hair p-4 text-[12px] text-ink-soft">
        {k("pt.inv.about")}
      </div>
    );
  return (
    <div className="h-full overflow-auto border border-hair p-4">
      <div className="flex flex-wrap items-center gap-3 font-mono text-[13px] text-ink">
        <span className="border border-hair px-2 py-1">
          (pid {step.pid}, VPN {step.vpn})
        </span>
        <span className="text-ink-soft">→</span>
        <span className="border border-active px-2 py-1">
          hash → {k("pt.inv.anchor")} {step.anchor}
        </span>
        <span className="text-ink-soft">→</span>
        <span className={step.frame !== null ? "text-success" : "text-danger"}>
          {step.frame !== null
            ? k("pt.inv.found", { f: step.frame, n: step.chain.length })
            : k("pt.inv.missing", { n: step.chain.length })}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap gap-10">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
            {k("pt.inv.anchors")}
          </div>
          <table className="mt-1 font-mono text-[12px]">
            <tbody>
              {step.anchors.map((a, i) => (
                <tr
                  key={i}
                  className={i === step.anchor ? "bg-play/10 font-bold" : ""}
                >
                  <td className="border border-hair px-2 py-1">{i}</td>
                  <td className="border border-hair px-2 py-1">
                    {a === null ? "—" : `→ #${a}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
            {k("pt.inv.frames")}
          </div>
          <table className="mt-1 font-mono text-[12px]">
            <thead>
              <tr className="text-[10px] text-ink-soft">
                <th className="px-2 text-start">{k("pt.inv.frame")}</th>
                <th className="px-2 text-start">pid</th>
                <th className="px-2 text-start">VPN</th>
                <th className="px-2 text-start">{k("pt.inv.next")}</th>
              </tr>
            </thead>
            <tbody>
              {step.frames.map((f, i) => {
                const visited = step.chain.includes(i);
                const hit = step.frame === i;
                return (
                  <tr
                    key={i}
                    className={
                      hit
                        ? "bg-success/10 font-bold"
                        : visited
                          ? "bg-[#d97706]/10"
                          : ""
                    }
                  >
                    <td className="border border-hair px-2 py-1">#{i}</td>
                    <td className="border border-hair px-2 py-1">
                      {f?.pid ?? "—"}
                    </td>
                    <td className="border border-hair px-2 py-1">
                      {f?.vpn ?? "—"}
                    </td>
                    <td className="border border-hair px-2 py-1">
                      {f?.next === null || f === null ? "—" : `#${f.next}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-4 max-w-3xl text-[12px] leading-relaxed text-ink-soft">
        {k("pt.inv.note")}
      </p>
    </div>
  );
}
