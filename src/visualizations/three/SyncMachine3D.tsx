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
  lgaCpu,
  makeKit,
  motherboard,
} from "./hardware";
import { processHue } from "../processes/processColors";
import { Mover, smoothK } from "./motion";
import { useMotionBudget } from "./motionBudget";

/**
 * Threads synchronizing on a real machine. The running thread sits on the CPU core; RAM is
 * enlarged into two plates: user memory with the shared variables, lock words, semaphore counters
 * and the buffer (the critical section is the fenced area around the shared data), and kernel
 * memory with the ready queue, one wait queue per lock / semaphore / condition variable, and the
 * finished threads. Loads and stores travel CPU → memory bus → DIMM → cell; a thread that must
 * sleep enters the kernel through a system call and its thread record moves to a wait queue.
 */
export interface SyncMachineLabels {
  cpu: string;
  ram: string;
  user: string;
  kernel: string;
  ready: string;
  finished: string;
  cs: string;
  violation: string;
  spinning: string;
  free: string;
  sleep: string;
  wake: string;
  buffer: string;
  obj: { mutex: string; semaphore: string; cond: string; rwlock: string };
  zoomIn: string;
  zoomOut: string;
  resetView: string;
  hint: string;
}

const RED = "#dc2626";
/** What a reader-writer lock word shows: the writer, or the readers sharing it. */
export const rwValue = (l: SyncState["rwlocks"][string], free: string) =>
  l.writer
    ? `W: ${l.writer}`
    : l.readers.length
      ? `R: ${l.readers.join(" ")}`
      : free;
const color = (i: number) =>
  new THREE.Color().setHSL(processHue(i) / 360, 0.62, 0.55);

export function SyncMachine3D({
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
  labels: SyncMachineLabels;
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
  // The scene is rebuilt when the set of threads and objects changes (a new scenario).
  const shapeKey = JSON.stringify([
    state.threads.map((t) => t.name),
    Object.keys(state.shared),
    Object.keys(state.mutexes),
    Object.keys(state.sems),
    Object.keys(state.conds),
    Object.keys(state.rwlocks ?? {}),
    state.bufferCap,
    hasCS,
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
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    controls.maxPolarAngle = 1.4;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    const grid = new THREE.GridHelper(90, 90, palette.grid, palette.grid);
    grid.position.y = -0.01;
    scene.add(grid);
    addLights(scene);
    const tag = (
      html: string,
      at: THREE.Vector3,
      cls = "font-mono text-[10px] whitespace-nowrap text-center leading-tight",
      left = false,
    ) => {
      const d = document.createElement("div");
      d.className = cls;
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      if (left) o.center.set(0, 0.5);
      o.position.copy(at);
      scene.add(o);
      return { d, o };
    };
    const DEV =
      "font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)] whitespace-nowrap";
    const WHITE =
      "font-mono text-[10px] font-bold text-white whitespace-nowrap";

    // ---- Computer ----
    scene.add(motherboard(kit, 16, 10));
    const CPU_P = new THREE.Vector3(4.6, 0.18, 1.2);
    const cpu = lgaCpu(kit);
    cpu.position.copy(CPU_P);
    scene.add(cpu);
    tag(L.cpu, CPU_P.clone().add(new THREE.Vector3(0, 0.3, 2.3)), DEV);
    const RAM_P = new THREE.Vector3(-2.2, 0.18, 1.2);
    for (const dx of [-0.35, 0.35]) {
      const m = ddr5Module(kit, 4.6);
      m.position.set(RAM_P.x + dx, 0.18, RAM_P.z);
      scene.add(m);
    }
    tag(L.ram, RAM_P.clone().add(new THREE.Vector3(-1.4, 0.3, 2.9)), DEV);
    const busMat = new THREE.MeshBasicMaterial({ color: palette.link });
    for (let i = 0; i < 6; i++) {
      const lane = new THREE.Mesh(
        new THREE.BoxGeometry(CPU_P.x - RAM_P.x - 2.6, 0.02, 0.06),
        busMat,
      );
      lane.position.set(
        (CPU_P.x + RAM_P.x) / 2 - 0.6,
        0.2,
        RAM_P.z - 0.4 + i * 0.16,
      );
      scene.add(lane);
    }
    const CORE = CPU_P.clone().setY(1.25);

    // ---- Memory plates, enlarged above the RAM ----
    const PYU = 8.6;
    const PYK = 4.6;
    const U = { x: -1.5, z: -19, w: 17, d: 6 };
    const K = { x: -1.5, z: -10, w: 17, d: 8.4 };
    const plate = (
      z: { x: number; z: number; w: number; d: number },
      c: string,
      title: string,
      PY: number,
    ) => {
      const p = box(kit, z.w, 0.12, z.d, {
        mat: new THREE.MeshLambertMaterial({ color: c }),
      });
      p.position.set(z.x, PY, z.z);
      scene.add(p);
      tag(
        title,
        new THREE.Vector3(z.x - z.w / 2 + 0.3, PY + 0.15, z.z - z.d / 2 + 0.4),
        `${WHITE} uppercase tracking-[0.1em]`,
        true,
      );
    };
    plate(U, "#1e3a8a", L.user, PYU);
    plate(K, "#166534", L.kernel, PYK);
    const beam = new THREE.LineDashedMaterial({
      color: palette.line,
      dashSize: 0.18,
      gapSize: 0.12,
    });
    for (const [x, z, y] of [
      [U.x - U.w / 2, U.z + U.d / 2, PYU],
      [U.x + U.w / 2, U.z + U.d / 2, PYU],
      [K.x - K.w / 2, K.z + K.d / 2, PYK],
      [K.x + K.w / 2, K.z + K.d / 2, PYK],
    ]) {
      const l = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          RAM_P.clone().setY(1.4),
          new THREE.Vector3(x, y, z),
        ]),
        beam,
      );
      l.computeLineDistances();
      scene.add(l);
    }

    // User memory: one cell per shared variable, lock word and semaphore counter, then the buffer.
    type Cell = {
      id: string;
      mesh: THREE.Group;
      at: THREE.Vector3;
      label: HTMLDivElement;
    };
    const cellIds = [
      ...Object.keys(S0.shared).map((k) => ["v", k]),
      ...Object.keys(S0.mutexes).map((k) => ["m", k]),
      ...Object.keys(S0.sems).map((k) => ["s", k]),
      ...Object.keys(S0.rwlocks ?? {}).map((k) => ["w", k]),
    ];
    const cells: Cell[] = cellIds.map(([kind, id], i) => {
      const at = new THREE.Vector3(
        U.x - U.w / 2 + 2.2 + (i % 3) * 4.2,
        PYU + 0.12,
        U.z - 1.2 + Math.floor(i / 3) * 1.6,
      );
      const mesh = box(kit, 2.9, 0.22, 1.0, {
        mat: new THREE.MeshLambertMaterial({ color: "#eef2ff" }),
      });
      mesh.position.copy(at);
      scene.add(mesh);
      const { d } = tag("", at.clone().setY(PYU + 0.45));
      return { id: `${kind}:${id}`, mesh, at, label: d };
    });
    const bufSlots = Array.from({ length: S0.bufferCap }, (_, i) => {
      const at = new THREE.Vector3(
        U.x - U.w / 2 + 2.2 + i * 1.3,
        PYU + 0.12,
        U.z + 1.6,
      );
      const mesh = box(kit, 1.1, 0.22, 0.9, {
        mat: new THREE.MeshLambertMaterial({ color: "#eef2ff" }),
      });
      mesh.position.copy(at);
      scene.add(mesh);
      return { at, mesh, label: tag("", at.clone().setY(PYU + 0.45)).d };
    });
    if (S0.bufferCap)
      tag(
        L.buffer,
        new THREE.Vector3(
          U.x - U.w / 2 + 2.2 + S0.bufferCap * 1.3,
          PYU + 0.15,
          U.z + 1.6,
        ),
        WHITE,
        true,
      );

    // Critical section: a fence on user memory; a thread inside it is executing the protected code.
    const CS = { x: U.x + U.w / 2 - 2.8, z: U.z, w: 4.4, d: 3.8 };
    const fenceMat = new THREE.LineBasicMaterial({ color: "#fbbf24" });
    const fence = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(CS.x - CS.w / 2, PYU + 0.2, CS.z - CS.d / 2),
        new THREE.Vector3(CS.x + CS.w / 2, PYU + 0.2, CS.z - CS.d / 2),
        new THREE.Vector3(CS.x + CS.w / 2, PYU + 0.2, CS.z + CS.d / 2),
        new THREE.Vector3(CS.x - CS.w / 2, PYU + 0.2, CS.z + CS.d / 2),
      ]),
      fenceMat,
    );
    fence.visible = latest.current.hasCS;
    scene.add(fence);
    const csTag = tag(
      "",
      new THREE.Vector3(CS.x, PYU + 0.2, CS.z - CS.d / 2 + 0.4),
      "font-mono text-[10px] font-bold uppercase tracking-[0.1em] whitespace-nowrap",
    );
    csTag.o.visible = latest.current.hasCS;

    // Kernel memory: ready queue, wait queues, finished.
    const rowZ = { ready: K.z - K.d / 2 + 1.3, finished: K.z + K.d / 2 - 0.7 };
    tag(
      L.ready,
      new THREE.Vector3(K.x - K.w / 2 + 0.4, PYK + 0.15, rowZ.ready),
      WHITE,
      true,
    );
    tag(
      L.finished,
      new THREE.Vector3(K.x - K.w / 2 + 0.4, PYK + 0.15, rowZ.finished),
      WHITE,
      true,
    );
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
    const qZ = (j: number) =>
      rowZ.ready +
      1.1 +
      j * ((rowZ.finished - rowZ.ready - 1.6) / Math.max(1, objs.length));
    objs.forEach((o, j) =>
      tag(
        o.name,
        new THREE.Vector3(K.x - K.w / 2 + 0.4, PYK + 0.15, qZ(j)),
        WHITE,
        true,
      ),
    );
    const slotX = (n: number) => K.x - K.w / 2 + 5.2 + n * 1.5;

    // Threads: one record each; it glides between the core, the queues and the critical section.
    const threads = S0.threads.map((t, i) => {
      const g = box(kit, 1.1, 0.34, 0.8, {
        mat: new THREE.MeshLambertMaterial({ color: color(i) }),
      });
      g.position.set(slotX(i), PYK + 0.12, rowZ.ready);
      scene.add(g);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.05, 6, 32),
        new THREE.MeshBasicMaterial({ color: "#d97706" }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.visible = false;
      g.add(ring);
      const lab = tag(`<b>${t.name}</b>`, g.position.clone().setY(PYK + 0.7));
      return { name: t.name, g, ring, lab, target: g.position.clone() };
    });

    // The access packet.
    const packet = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.2, 0.36),
      new THREE.MeshBasicMaterial({ color: palette.accent }),
    );
    packet.visible = false;
    scene.add(packet);
    const ptag = tag(
      "",
      new THREE.Vector3(),
      "font-mono text-[10px] font-bold whitespace-nowrap",
    );
    const mover = new Mover<null>();
    let lastKey = "";
    const busOn = new THREE.MeshBasicMaterial({ color: palette.accent });
    const hot = new THREE.LineBasicMaterial({ color: palette.accent });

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
        violation ? RED : inCS.length ? palette.accent : "#fbbf24",
      );
      csTag.d.innerHTML = `<span style="color:${violation ? RED : "#fbbf24"}">${violation ? Lb.violation : Lb.cs}</span>`;

      // Cells.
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
        const name =
          kind === "m"
            ? `${Lb.obj.mutex} ${id}`
            : kind === "s"
              ? `${Lb.obj.semaphore} ${id}`
              : kind === "w"
                ? `${Lb.obj.rwlock} ${id}`
                : id;
        c.label.innerHTML = `<div style="color:#1e293b">${name}</div><div style="font-size:12px;font-weight:700;color:${c.id === touched ? palette.accent : "#0f172a"}">${value}</div>`;
        (c.mesh.userData.edges as THREE.LineSegments).material =
          c.id === touched ? hot : kit.line;
      });
      bufSlots.forEach((b, i) => {
        b.label.innerHTML = `<b style="font-size:12px;color:#0f172a">${st.buffer[i] ?? ""}</b>`;
        (b.mesh.userData.edges as THREE.LineSegments).material =
          inst && (inst.k === "put" || inst.k === "get") ? hot : kit.line;
      });

      // Where each thread goes.
      const ready: string[] = [];
      const done: string[] = [];
      const csList: string[] = [];
      st.threads.forEach((t, i) => {
        const th = threads[i];
        th.ring.visible = s?.kind === "spin" && s.thread === t.name;
        if (t.state === "blocked") {
          const j = objs.findIndex((o) => o.id === t.blockedOn);
          const q =
            st.mutexes[t.blockedOn ?? ""]?.queue ??
            st.sems[t.blockedOn ?? ""]?.queue ??
            st.rwlocks?.[t.blockedOn ?? ""]?.queue.map((x) => x.t) ??
            st.conds[t.blockedOn ?? ""] ??
            [];
          th.target.set(
            slotX(Math.max(0, q.indexOf(t.name))),
            PYK + 0.12,
            qZ(Math.max(0, j)),
          );
        } else if (t.state === "done") done.push(t.name);
        else if (t.inCS) csList.push(t.name);
        else if (t.name === running) th.target.copy(CORE);
        else ready.push(t.name);
      });
      ready.forEach((n, k) =>
        threads
          .find((x) => x.name === n)!
          .target.set(slotX(k), PYK + 0.12, rowZ.ready),
      );
      done.forEach((n, k) =>
        threads
          .find((x) => x.name === n)!
          .target.set(slotX(k), PYK + 0.12, rowZ.finished),
      );
      csList.forEach((n, k) =>
        threads
          .find((x) => x.name === n)!
          .target.set(
            CS.x - (csList.length - 1) * 0.7 + k * 1.4,
            PYU + 0.12,
            CS.z + 0.3,
          ),
      );

      // What travels: a memory access over the bus, or a system call into the kernel.
      const memOp =
        s &&
        inst &&
        ["exec", "acquire", "spin", "retry"].includes(s.kind) &&
        !["work", "enter", "exit", "add", "goto"].includes(inst.k);
      const cell =
        cells.find((c) => c.id === touched)?.at ?? bufSlots[0]?.at ?? null;
      const toMem = [
        CORE.clone(),
        new THREE.Vector3(CPU_P.x - 2, 0.3, RAM_P.z),
        RAM_P.clone().setY(1.4),
        cell ? cell.clone().setY(PYU + 0.4) : RAM_P.clone().setY(PYU),
      ];
      const busy = [s?.kind === "block", s?.kind === "wake"];
      if (memOp && cell) {
        const back =
          inst!.k === "load" || inst!.k === "spinWhile" || inst!.k === "jumpIf";
        mover.go(
          [{ path: back ? [...toMem].reverse() : toMem, data: null }],
          budget.current,
        );
        (packet.material as THREE.MeshBasicMaterial).color.set(
          inst!.k === "tas" || inst!.k === "cas" ? "#7c3aed" : palette.accent,
        );
        ptag.d.textContent =
          inst!.k === "load" || inst!.k === "store" || inst!.k === "set"
            ? `${inst!.k} ${"v" in inst! ? inst!.v : ""}`
            : inst!.k === "spinWhile" || inst!.k === "jumpIf"
              ? "load"
              : inst!.k.toUpperCase();
        packet.visible = true;
      } else if (busy[0] || busy[1]) {
        const j = objs.findIndex(
          (o) => o.id === (s!.data.rw ?? s!.data.m ?? s!.data.s ?? s!.data.c),
        );
        const q = new THREE.Vector3(
          K.x - K.w / 2 + 3.6,
          PYK + 0.4,
          qZ(Math.max(0, j)),
        );
        const p = [CORE.clone(), CORE.clone().setY(PYK + 1.2), q];
        mover.go(
          [{ path: busy[0] ? p : [...p].reverse(), data: null }],
          budget.current,
        );
        (packet.material as THREE.MeshBasicMaterial).color.set("#d97706");
        ptag.d.textContent = busy[0] ? Lb.sleep : Lb.wake;
        packet.visible = true;
      } else {
        mover.go([], 0);
        packet.visible = false;
        ptag.d.textContent = "";
      }
      busMat.color.set(memOp ? (busOn.color as THREE.Color) : palette.link);
    };

    // ---- Camera ----
    const HOME = new THREE.Vector3(10, 30, 34);
    const TARGET = new THREE.Vector3(-1, 3, -7);
    const FIT = [
      new THREE.Vector3(-8, 0, 5),
      new THREE.Vector3(8, 0, 5),
      new THREE.Vector3(8, 0, -5),
      new THREE.Vector3(U.x - U.w / 2 - 1, PYU + 1.2, U.z - U.d / 2 - 1.6),
      new THREE.Vector3(U.x + U.w / 2 + 1, PYU + 1.2, U.z - U.d / 2 - 1.6),
      new THREE.Vector3(K.x - K.w / 2, PYK, K.z + K.d / 2),
      new THREE.Vector3(K.x + K.w / 2, PYK, K.z + K.d / 2),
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
        t.lab.o.position.copy(t.g.position).setY(t.g.position.y + 0.7);
        if (t.ring.visible) t.ring.rotation.z += dt * 0.006;
      });
      if (mover.active) {
        const leg = mover.tick(now);
        packet.position.copy(mover.pos);
        ptag.o.position.copy(mover.pos).setY(mover.pos.y + 0.45);
        if (!leg) {
          packet.visible = false;
          ptag.d.textContent = "";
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
