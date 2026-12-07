import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { Instr, SyncState, SyncStep } from "@/simulations/sync/engine";
import {
  PALETTES,
  addLights,
  box,
  ddr5Module,
  kernelModule,
  lgaCpu,
  makeKit,
  moduleGlyph,
  pcbCard,
  polyline,
} from "./hardware";
import { processHue } from "../processes/processColors";
import { Mover, smoothK } from "./motion";
import { useMotionBudget } from "./motionBudget";
import { rwValue, type SyncMachineLabels } from "./SyncMachine3D";

/**
 * Isometric 2D diagram of thread synchronization, in the CPU-scheduling diagram style, in three layers:
 *   User memory (top): one cell per shared variable, lock word and semaphore counter, the bounded
 *     buffer, and the critical section (a fenced area listing the threads inside it; red when two
 *     threads are inside at once).
 *   Kernel memory (middle): the scheduler with the ready queue, one wait queue per mutex, semaphore
 *     and condition variable, and the finished threads.
 *   Hardware (bottom): RAM and the CPU. Both memory layers live in RAM (dashed connectors); the
 *     running thread's record sits on the CPU core.
 * Every thread is one record that glides between its stations. A load or store travels
 * CPU → memory bus → RAM → the cell; a thread that must sleep enters the kernel (system call) and its
 * record moves to the wait queue of the object it waits for.
 */
export interface SyncDiagramLabels extends SyncMachineLabels {
  kernelLayer: string;
  hwLayer: string;
  sched: string;
  idle: string;
  runs: string;
  bus: string;
  keyMem: string;
  keyAtomic: string;
}

const S2 = Math.SQRT2;
const S6 = Math.sqrt(6);
const iso = (r: number, u: number, y = 0) =>
  new THREE.Vector3(
    (r * 1.4 * S2 - u * S6) / 2,
    y,
    (-r * 1.4 * S2 - u * S6) / 2,
  );
const UP = new THREE.Vector3(-1, 0, -1).normalize();
const RED = "#dc2626";
const ORANGE = "#d97706";
const color = (i: number) =>
  new THREE.Color().setHSL(processHue(i) / 360, 0.6, 0.5);

export function SyncDiagram({
  state,
  step,
  ins,
  hasCS,
  labels,
}: {
  state: SyncState;
  step: SyncStep | null;
  ins: Instr | undefined;
  hasCS: boolean;
  labels: SyncDiagramLabels;
}) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(
    null,
  );
  const latest = useRef({ state, step, ins, hasCS, labels });
  latest.current = { state, step, ins, hasCS, labels };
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
  const shapeKey = JSON.stringify([
    state.threads.map((t) => t.name),
    Object.keys(state.shared),
    Object.keys(state.mutexes),
    Object.keys(state.sems),
    Object.keys(state.conds),
    Object.keys(state.rwlocks ?? {}),
    state.bufferCap,
    hasCS,
    labels.kernelLayer,
  ]);

  useEffect(() => {
    const el = host.current!;
    const palette = PALETTES[dark ? "dark" : "light"];
    const kit = makeKit(palette);
    const L = latest.current.labels;
    const S0 = latest.current.state;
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
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    const grid = new THREE.GridHelper(160, 160, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);

    const css = (
      html: string,
      at: THREE.Vector3,
      center: [number, number] = [0.5, 0.5],
      cls = "leading-tight whitespace-nowrap text-center",
    ) => {
      const d = document.createElement("div");
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      o.center.set(...center);
      o.position.copy(at);
      scene.add(o);
      return { d, o };
    };
    const name = (s: string) =>
      `<span style="font-family:var(--font-tech);font-weight:700;font-size:12.5px;color:var(--ink)">${s}</span>`;
    const small = (s: string, c = "var(--ink-soft)") =>
      `<span style="font-family:var(--font-tech);font-size:11px;color:${c}">${s}</span>`;
    const layerTitle = (at: THREE.Vector3, text: string) =>
      css(
        `<span style="font-family:var(--font-tech);font-size:10.5px;font-weight:700;letter-spacing:.14em;color:var(--ink-soft)">${text.toUpperCase()}</span>`,
        at,
        [0, 0.5],
      );
    const below = (at: THREE.Vector3, dy: number) =>
      at.clone().add(UP.clone().multiplyScalar(-dy)).setY(0);
    const line = (
      pts: THREE.Vector3[],
      mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial,
      y = 0.3,
    ) => {
      const l = polyline(
        pts.map((p) => p.clone().setY(y)),
        mat,
      );
      l.computeLineDistances();
      scene.add(l);
      return l;
    };
    const frame = (
      r0: number,
      r1: number,
      u0: number,
      u1: number,
      mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial,
    ) =>
      line(
        [iso(r0, u0), iso(r1, u0), iso(r1, u1), iso(r0, u1), iso(r0, u0)],
        mat,
        0.02,
      );

    // ---- Layout (r = right, u = up, in screen units) ----
    const objs = [
      ...Object.keys(S0.mutexes).map((m) => ({
        id: m,
        name: `${L.obj.mutex} ${m}`,
      })),
      ...Object.keys(S0.sems).map((s) => ({
        id: s,
        name: `${L.obj.semaphore} ${s}`,
      })),
      ...Object.keys(S0.conds).map((c) => ({
        id: c,
        name: `${L.obj.cond} ${c}`,
      })),
      ...Object.keys(S0.rwlocks ?? {}).map((r) => ({
        id: r,
        name: `${L.obj.rwlock} ${r}`,
      })),
    ];
    const ROW = 2.3;
    const KU = 2; // ready-queue row
    const objU = (j: number) => KU - ROW * (j + 1);
    const FINU = objU(objs.length);
    const HU = FINU - 5.6; // hardware layer
    const cellIds = [
      ...Object.keys(S0.shared).map((k) => ["v", k]),
      ...Object.keys(S0.mutexes).map((k) => ["m", k]),
      ...Object.keys(S0.sems).map((k) => ["s", k]),
      ...Object.keys(S0.rwlocks ?? {}).map((k) => ["w", k]),
    ];
    const UU = KU + 6.3; // first user-memory row
    const perRow = 3;
    const cellRows = Math.ceil(cellIds.length / perRow);
    const BUFU = UU + cellRows * 3.0;
    const TOPU = (S0.bufferCap ? BUFU : UU + (cellRows - 1) * 3.0) + 2.0;
    const slotR = (n: number) => -3.4 + n * 3.3;
    const R0 = -17;
    const R1 = Math.max(12, slotR(S0.threads.length) + 1);

    // ---- Hardware ----
    const RAM = iso(-11, HU);
    const CPU = iso(1, HU);
    layerTitle(iso(R0 + 1.6, HU + 2.6), L.hwLayer);
    const ramG = ddr5Module(kit, 4.6);
    ramG.position.copy(RAM);
    ramG.scale.setScalar(0.8);
    scene.add(ramG);
    css(name(L.ram), below(RAM, 2.2));
    const cpuG = lgaCpu(kit);
    cpuG.position.copy(CPU);
    cpuG.scale.setScalar(0.85);
    scene.add(cpuG);
    const cpuLab = css("", below(CPU, 4.0));
    const busOff = new THREE.LineDashedMaterial({
      color: palette.link,
      dashSize: 0.22,
      gapSize: 0.16,
    });
    const busOn = new THREE.LineDashedMaterial({
      color: palette.accent,
      dashSize: 0.22,
      gapSize: 0.16,
    });
    const bus = line([CPU, RAM], busOff);
    css(small(L.bus), iso(-5, HU + 0.9));

    // ---- Kernel memory ----
    const kernelFrame = new THREE.LineDashedMaterial({
      color: "#16a34a",
      dashSize: 0.4,
      gapSize: 0.25,
    });
    frame(R0 + 1, R1, FINU - 1.6, KU + 1.8, kernelFrame);
    layerTitle(iso(R0 + 1.4, KU + 2.6), L.kernelLayer);
    const rowHead = (
      u: number,
      text: string,
      glyph?: "scheduler" | "handler",
    ) => {
      const g = kernelModule(kit, 3.4, 1.5);
      if (glyph) g.add(moduleGlyph(glyph, 1.1, 0.226, kit.line));
      g.position.copy(iso(-8, u));
      scene.add(g);
      css(name(text), iso(-10.2, u), [1, 0.5]);
      for (let n = 0; n < S0.threads.length; n++) {
        const slot = box(kit, 1.5, 0.03, 1.0, {
          mat: new THREE.MeshBasicMaterial({ color: palette.bg }),
        });
        slot.position.copy(iso(slotR(n), u));
        scene.add(slot);
      }
      line([iso(-6.3, u), iso(slotR(0) - 0.9, u)], kit.line, 0.12);
      return g;
    };
    rowHead(KU, `${L.sched} · ${L.ready}`, "scheduler");
    objs.forEach((o, j) => rowHead(objU(j), o.name));
    rowHead(FINU, L.finished);

    // ---- User memory ----
    const userFrame = new THREE.LineDashedMaterial({
      color: "#2563eb",
      dashSize: 0.4,
      gapSize: 0.25,
    });
    frame(R0 + 1, R1, UU - 2.6, TOPU, userFrame);
    layerTitle(iso(R0 + 1.4, TOPU + 0.8), L.user);
    type Cell = {
      id: string;
      mesh: THREE.Group;
      at: THREE.Vector3;
      lab: HTMLDivElement;
    };
    const cells: Cell[] = cellIds.map(([kind, id], i) => {
      const at = iso(
        -11 + (i % perRow) * 5.4,
        UU + Math.floor(i / perRow) * 3.0,
      );
      const mesh = box(kit, 3.6, 0.25, 1.6, {
        mat: new THREE.MeshLambertMaterial({ color: "#eef2ff" }),
      });
      mesh.position.copy(at);
      scene.add(mesh);
      const nm =
        kind === "m"
          ? `${L.obj.mutex} ${id}`
          : kind === "s"
            ? `${L.obj.semaphore} ${id}`
            : kind === "w"
              ? `${L.obj.rwlock} ${id}`
              : id;
      css(small(nm, "var(--ink)"), below(at, 2.4));
      return {
        id: `${kind}:${id}`,
        mesh,
        at,
        lab: css("", at.clone().setY(0.5)).d,
      };
    });
    const bufSlots = Array.from({ length: S0.bufferCap }, (_, i) => {
      const at = iso(-11 + i * 2.2, BUFU);
      const mesh = box(kit, 1.8, 0.25, 1.3, {
        mat: new THREE.MeshLambertMaterial({ color: "#eef2ff" }),
      });
      mesh.position.copy(at);
      scene.add(mesh);
      return { at, mesh, lab: css("", at.clone().setY(0.5)).d };
    });
    if (S0.bufferCap)
      css(name(L.buffer), iso(-11 + S0.bufferCap * 2.2 - 0.6, BUFU), [0, 0.5]);
    // Critical section: a fenced area; the threads inside are shown as small records in it.
    const CSR = 7.5;
    const CSU = (UU + TOPU) / 2 - 0.6;
    const fenceMat = new THREE.LineBasicMaterial({ color: "#f59e0b" });
    const fence = frame(CSR - 3.4, CSR + 3.4, CSU - 1.7, CSU + 1.7, fenceMat);
    fence.position.y = 0.25;
    const csTitle = css("", iso(CSR, CSU + 2.3));
    fence.visible = latest.current.hasCS;
    csTitle.o.visible = latest.current.hasCS;
    // RAM holds both memory layers.
    const beam = new THREE.LineDashedMaterial({
      color: palette.line,
      dashSize: 0.18,
      gapSize: 0.14,
    });
    line(
      [
        RAM.clone().add(iso(-1.2, 1.2)),
        iso(R0 + 1, HU + 1.2),
        iso(R0 + 1, FINU - 1.6),
      ],
      beam,
      0.05,
    );
    line([iso(R0 + 1, KU + 1.8), iso(R0 + 1, UU - 2.6)], beam, 0.05);

    // ---- Threads ----
    const ring = (r: number) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 0.12, 40),
        new THREE.MeshBasicMaterial({ color: ORANGE, side: THREE.DoubleSide }),
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      return m;
    };
    const threads = S0.threads.map((t, i) => {
      const g = pcbCard(kit, color(i));
      g.scale.setScalar(1.15);
      g.position.copy(iso(slotR(i), KU, 0.15));
      scene.add(g);
      const spin = ring(1.05);
      scene.add(spin);
      const lab = css(name(t.name), g.position);
      const chip = pcbCard(kit, color(i));
      chip.scale.setScalar(0.9);
      chip.visible = false;
      scene.add(chip);
      const chipLab = css(small(t.name, "var(--ink)"), chip.position);
      chipLab.o.visible = false;
      return {
        name: t.name,
        g,
        spin,
        lab,
        chip,
        chipLab,
        target: g.position.clone(),
      };
    });

    // Packet.
    const packet = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.24, 0.42),
      new THREE.MeshBasicMaterial({ color: palette.accent }),
    );
    packet.visible = false;
    scene.add(packet);
    const ptag = css("", new THREE.Vector3(), [0.5, 1.4], "whitespace-nowrap");
    const mover = new Mover<null>();
    const hot = new THREE.LineBasicMaterial({ color: palette.accent });
    let lastKey = "";

    const update = () => {
      const { state: st, step: s, ins: inst, labels: Lb } = latest.current;
      const key = JSON.stringify([st, s?.kind, s?.thread, s?.pc]);
      if (key === lastKey) return;
      lastKey = key;
      const running =
        st.threads.find((t) => t.state === "running")?.name ?? null;
      const inCS = st.threads.filter((t) => t.inCS).map((t) => t.name);
      const violation = inCS.length > 1;
      fenceMat.color.set(
        violation ? RED : inCS.length ? palette.accent : "#f59e0b",
      );
      csTitle.d.innerHTML = `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:${violation ? RED : "#b45309"}">${violation ? Lb.violation : Lb.cs}</span>`;
      cpuLab.d.innerHTML = `${name(Lb.cpu)}<br/>${running ? small(`${Lb.runs} ${running}`, palette.accent) : small(Lb.idle)}`;

      // Memory cells.
      const touched =
        inst && "rw" in inst
          ? `w:${inst.rw}`
          : inst && "v" in inst
            ? `v:${inst.v}`
            : inst && "m" in inst
              ? st.mutexes[inst.m]
                ? `m:${inst.m}`
                : `v:${inst.m}`
              : inst && "s" in inst
                ? `s:${inst.s}`
                : null;
      cells.forEach((c) => {
        const [kind, id] = [c.id.slice(0, 1), c.id.slice(2)];
        const value =
          kind === "v"
            ? String(st.shared[id])
            : kind === "m"
              ? (st.mutexes[id].owner ?? Lb.free)
              : kind === "w"
                ? rwValue(st.rwlocks[id], Lb.free)
                : String(st.sems[id].value);
        c.lab.innerHTML = `<div style="font-family:var(--font-tech);font-size:13px;font-weight:700;color:${c.id === touched ? palette.accent : "#0f172a"}">${value}</div>`;
        (c.mesh.userData.edges as THREE.LineSegments).material =
          c.id === touched ? hot : kit.line;
      });
      const bufHot =
        !!inst && (inst.k === "put" || inst.k === "get") && s?.kind === "exec";
      bufSlots.forEach((b, i) => {
        b.lab.innerHTML = `<b style="font-family:var(--font-tech);font-size:13px;color:#0f172a">${st.buffer[i] ?? ""}</b>`;
        (b.mesh.userData.edges as THREE.LineSegments).material = bufHot
          ? hot
          : kit.line;
      });

      // Where each thread's record goes.
      const ready: string[] = [];
      const done: string[] = [];
      st.threads.forEach((t, i) => {
        const th = threads[i];
        th.spin.visible = s?.kind === "spin" && s.thread === t.name;
        if (t.state === "blocked") {
          const j = objs.findIndex((o) => o.id === t.blockedOn);
          const q =
            st.mutexes[t.blockedOn ?? ""]?.queue ??
            st.sems[t.blockedOn ?? ""]?.queue ??
            st.rwlocks?.[t.blockedOn ?? ""]?.queue.map((x) => x.t) ??
            st.conds[t.blockedOn ?? ""] ??
            [];
          th.target.copy(
            iso(
              slotR(Math.max(0, q.indexOf(t.name))),
              objU(Math.max(0, j)),
              0.15,
            ),
          );
        } else if (t.state === "done") done.push(t.name);
        else if (t.name === running) th.target.copy(CPU.clone().setY(1.0));
        else ready.push(t.name);
        // Inside the critical section: a small copy of the record inside the fence.
        const k = inCS.indexOf(t.name);
        th.chip.visible = k >= 0;
        th.chipLab.o.visible = k >= 0;
        if (k >= 0) {
          th.chip.position.copy(
            iso(CSR - (inCS.length - 1) * 1.3 + k * 2.6, CSU - 0.5, 0.3),
          );
          th.chipLab.o.position
            .copy(th.chip.position)
            .add(UP.clone().multiplyScalar(1.0))
            .setY(0.6);
        }
      });
      ready.forEach((n, k) =>
        threads.find((x) => x.name === n)!.target.copy(iso(slotR(k), KU, 0.15)),
      );
      done.forEach((n, k) =>
        threads
          .find((x) => x.name === n)!
          .target.copy(iso(slotR(k), FINU, 0.15)),
      );

      // What travels this step.
      const memOp =
        !!s &&
        !!inst &&
        ["exec", "acquire", "spin", "retry"].includes(s.kind) &&
        !["work", "enter", "exit", "add", "goto"].includes(inst.k);
      const cell =
        cells.find((c) => c.id === touched)?.at ??
        (inst && (inst.k === "put" || inst.k === "get")
          ? bufSlots[0]?.at
          : undefined);
      bus.material = busOff;
      if (memOp && cell) {
        const up = [
          CPU,
          RAM,
          RAM.clone().add(iso(-1.2, 1.2)),
          iso(R0 + 1, HU + 1.2),
          iso(R0 + 1, UU - 2.6),
          iso(R0 + 1, cellU(cell)),
          cell,
        ];
        const path = (
          inst!.k === "load" || inst!.k === "spinWhile" || inst!.k === "jumpIf"
            ? [...up].reverse()
            : up
        ).map((p) => p.clone().setY(0.7));
        mover.go([{ path, data: null }], budget.current);
        (packet.material as THREE.MeshBasicMaterial).color.set(
          inst!.k === "tas" || inst!.k === "cas" ? "#7c3aed" : palette.accent,
        );
        const text =
          inst!.k === "load" || inst!.k === "store" || inst!.k === "set"
            ? `${inst!.k} ${"v" in inst! ? inst!.v : ""}`
            : inst!.k === "spinWhile" || inst!.k === "jumpIf"
              ? "load"
              : inst!.k.toUpperCase();
        ptag.d.innerHTML = `<b style="font-family:var(--font-tech);font-size:11px;color:var(--ink)">${text}</b>`;
        packet.visible = true;
        bus.material = busOn;
      } else if (s && (s.kind === "block" || s.kind === "wake")) {
        const j = Math.max(
          0,
          objs.findIndex(
            (o) => o.id === (s.data.rw ?? s.data.m ?? s.data.s ?? s.data.c),
          ),
        );
        const p = [
          CPU,
          iso(1, HU + 2.4),
          iso(-8, HU + 2.4),
          iso(-8, objU(j)),
        ].map((v) => v.clone().setY(0.7));
        mover.go(
          [{ path: s.kind === "block" ? p : [...p].reverse(), data: null }],
          budget.current,
        );
        (packet.material as THREE.MeshBasicMaterial).color.set(ORANGE);
        ptag.d.innerHTML = `<b style="font-family:var(--font-tech);font-size:11px;color:${ORANGE}">${s.kind === "block" ? Lb.sleep : Lb.wake}</b>`;
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
        ptag.d.innerHTML = "";
      }
    };
    // The u coordinate of a point on the plane (inverse of iso for y = 0).
    function cellU(p: THREE.Vector3) {
      return -(p.x + p.z) / S6;
    }

    // ---- Camera ----
    const FIT = [
      iso(R0 - 0.5, TOPU + 1.4),
      iso(R1 + 0.5, TOPU + 1.4),
      iso(R1 + 0.5, HU - 3.5),
      iso(R0 - 0.5, HU - 5.5),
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
    let last = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      const now = performance.now();
      const dt = Math.min(100, now - last);
      last = now;
      const k = smoothK(dt, Math.max(60, budget.current / 4));
      threads.forEach((t) => {
        t.g.position.lerp(t.target, k);
        t.spin.position.copy(t.g.position).setY(0.1);
        t.lab.o.position
          .copy(t.g.position)
          .add(UP.clone().multiplyScalar(1.15))
          .setY(0.6);
        // On the CPU the label below the chip already names the running thread.
        t.lab.o.visible = t.g.position.distanceTo(CPU) > 1.6;
      });
      if (mover.active) {
        const leg = mover.tick(now);
        packet.position.copy(mover.pos);
        ptag.o.position.copy(mover.pos);
        if (!leg) {
          packet.visible = false;
          ptag.d.innerHTML = "";
        }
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
  }, [dark, shapeKey]);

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
      <div className="pointer-events-none absolute bottom-2 start-3 flex flex-wrap gap-x-4 font-mono text-[11px] text-ink-soft">
        <span>
          <span style={{ color: "#2563eb" }}>■</span> {labels.keyMem}
        </span>
        <span>
          <span style={{ color: "#7c3aed" }}>■</span> {labels.keyAtomic}
        </span>
        <span>
          <span style={{ color: ORANGE }}>■</span> {labels.sleep} ·{" "}
          {labels.wake}
        </span>
      </div>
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
