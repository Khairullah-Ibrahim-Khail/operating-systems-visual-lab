import * as THREE from "three";
import type { TraceKind } from "@/simulations/cpu-scheduling/types";
import { box, polyline } from "./hardware";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { BLOCKS, BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, tileTexture, type BlockId, type PcPart } from "./pcMachine";

/**
 * CPU scheduling on the PC. The core takes the colour of the process it runs; the local APIC timer
 * (part of the core) fires the timer interrupt. The scheduler's data lives in kernel memory in RAM,
 * drawn enlarged beside the RAM: the run queue in order (head first) and one process control block
 * (task_struct / KTHREAD / PCB) per process with its state. Processes waiting for I/O sit in the
 * SSD's queue. Every engine event travels its real path: timer → core, core ↔ RAM for decisions and
 * context switches, core → SSD for an I/O request (doorbell), SSD → core for its interrupt (MSI-X).
 */
export type RunqPartId = PcPart | "apic" | "kernel" | "ioq";

/**
 * What the machine draws for one scheduler event. A CPU-scheduling trace step fits as it is; the
 * real-time lab adds three events of periodic tasks: a job release (the timer fires and the job
 * becomes ready), a job completion and a deadline miss.
 */
export interface RunqStep {
  kind: TraceKind | "release" | "complete" | "miss";
  time: number;
  data: Record<string, string | number>;
  state: {
    cpu: { pid: string | null };
    readyQueues: string[][];
    deviceQueue: string[];
    completed: string[];
    ioRemaining: Record<string, number>;
  };
}

export interface RunqMachineProps {
  step: RunqStep;
  ids: string[];
  colours: Record<string, string>;
  /** Text on each PCB card: name and state line. */
  pcbLabel: (id: string) => { top: string; sub: string };
  /** Short label on a run-queue chip (the id, plus level or key when the policy has one); `i` = position, head first. */
  chipLabel: (id: string, i: number) => { top: string; sub: string };
  callouts: Array<{ id: RunqPartId; n: number; label: string }>;
  flowTag?: (s: RunqStep) => { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: {
    names: Partial<Record<RunqPartId, string>>;
    about: Partial<Record<RunqPartId, string>>;
    busy: string;
    idle: string;
  };
}

export const RUNQ_COLOURS = ["#3b6fd8", "#1f9d55", "#8b3fd1", "#e0701f", "#0e8fa8", "#d1407a", "#6b9a1d", "#a86a1c"];

const EVENT = {
  light: { kernel: "#475569", timer: "#d97706", decide: "#7c3aed", io: "#0e8fa8", arrive: "#0284c7", exit: "#16a34a", idle: "#2a2f3a" },
  dark: { kernel: "#a5b4cf", timer: "#fbbf24", decide: "#a78bfa", io: "#22d3ee", arrive: "#38bdf8", exit: "#4ade80", idle: "#2a2f3a" },
};
const MISS = "#dc2626";

// ---- Kernel memory (left of the board): run queue on top, PCB cards below ------------------------
const PLATE_Y = 3.2;
const PW = 2.0;
const PD = 1.25;
const PG = 0.15;
const QW = 1.05;
const QD = 0.8;
const QG = 0.1;
const plateDims = (n: number) => {
  const cols = Math.min(n, 3);
  const rows = Math.ceil(n / 3);
  const w = Math.max(cols * (PW + PG) - PG, n * (QW + QG) - QG) + 0.7;
  const d = 0.35 + QD + 0.45 + rows * (PD + PG) - PG + 0.35;
  return { cols, rows, w, d };
};
const plateC = (n: number) => {
  const { w } = plateDims(n);
  return new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - w / 2, PLATE_Y, -0.3);
};
const rqAt = (i: number, n: number) => {
  const { w, d } = plateDims(n);
  const c = plateC(n);
  return new THREE.Vector3(c.x - w / 2 + 0.35 + QW / 2 + i * (QW + QG), PLATE_Y + 0.05, c.z - d / 2 + 0.35 + QD / 2);
};
const pcbAt = (i: number, n: number) => {
  const { cols, d } = plateDims(n);
  const c = plateC(n);
  const rowW = cols * (PW + PG) - PG;
  const col = i % cols;
  const row = Math.floor(i / cols);
  return new THREE.Vector3(c.x - rowW / 2 + PW / 2 + col * (PW + PG), PLATE_Y + 0.05, c.z - d / 2 + 0.35 + QD + 0.45 + PD / 2 + row * (PD + PG));
};

// ---- The SSD's I/O queue (beside the drive) ------------------------------------------------------
const IOQ_X = SSD_C.x + 2.0;
const IW = 1.0;
const ioqAt = (slot: number) => new THREE.Vector3(IOQ_X + slot * (IW + 0.1), 0.5, SSD_C.z);

// ---- The local APIC timer: a small unit at the core's corner (each core has its own) ----------------
const [cx, cz, cw, cd, ch] = BLOCKS.core;
const APIC_C = new THREE.Vector3(CPU_C.x + cx - cw / 2 + 0.2, DIE_Y + ch + 0.05, CPU_C.z + cz - cd / 2 + 0.2);

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3, 1.4, 0.4), home: new THREE.Vector3(0.5, 19, 22) };
const PLAN_TARGET = new THREE.Vector3(-3, 0, -0.3);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 175, 0.08)) };

export function RunqMachine3D(props: RunqMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== "spreader" || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildRunqScene}
      updateDeps={[props.step, props.ids]}
      camera3d={CAM3D}
      camera2d={CAM2D}
      callouts={callouts}
      layers={props.layers}
      flat={props.flat}
      freeze={props.freeze}
      compact={props.compact}
      topInset={props.topInset}
      bottomInset={props.bottomInset}
      partInfo={props.partInfo}
      zoomLabels={props.zoomLabels}
    />
  );
}

function buildRunqScene(stage: LabStage, get: () => RunqMachineProps): StageScene {
  const { rk, scene } = stage;
  const kit = rk.kit;
  const theme = stage.dark ? "dark" : "light";
  const E = EVENT[theme];
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: E.kernel });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? "#1c2742" : "#eef3fc", roughness: 0.9, transparent: true, opacity: 0.88 });
  const pale = (c: string, k: number) => new THREE.Color(c).lerp(new THREE.Color(stage.dark ? "#1c2742" : "#ffffff"), k).getStyle();

  // ---- APIC timer --------------------------------------------------------------------------------
  const apicGroup = new THREE.Group();
  apicGroup.userData.part = "apic";
  const apicMat = new THREE.MeshLambertMaterial({ color: "#8a7a4a" });
  const apic = box(kit, 0.34, 0.08, 0.3, { mat: apicMat });
  apic.position.copy(APIC_C).setY(APIC_C.y - 0.04);
  apicGroup.add(apic);
  scene.add(apicGroup);

  // ---- Kernel memory plate -----------------------------------------------------------------------
  const kernGroup = new THREE.Group();
  kernGroup.userData.part = "kernel";
  scene.add(kernGroup);
  type Tile = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; obj: THREE.Object3D; key: string };
  const pcbs: Tile[] = [];
  const chips: Tile[] = [];
  let built = "";
  const tileMesh = (w: number, d: number, at: THREE.Vector3): Tile => {
    const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
    const obj = box(kit, w, 0.1, d, { mat });
    obj.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, d * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.copy(at).setY(at.y + 0.11);
    kernGroup.add(obj, top);
    return { mat, top, obj, key: "" };
  };
  const disposeTile = (t: Tile) => {
    const tm = t.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    tm.dispose();
    t.mat.dispose();
  };
  const buildPlate = (ids: string[]) => {
    for (const t of [...pcbs, ...chips]) disposeTile(t);
    pcbs.length = 0;
    chips.length = 0;
    kernGroup.clear();
    const n = ids.length;
    const { w, d } = plateDims(n);
    const c = plateC(n);
    const plate = box(kit, w, 0.06, d, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(c).setY(PLATE_Y - 0.06);
    kernGroup.add(plate);
    // The plate is an enlarged view of RAM: dashed lines go down to the RAM sticks.
    for (const dz of [-0.35, 0.35]) kernGroup.add(polyline([new THREE.Vector3(c.x + w / 2, PLATE_Y - 0.06, c.z + dz * d), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(dz) * RAM_LEN * 0.35)], dashMat));
    // The run queue: a tray with one slot per process.
    const trayW = n * (QW + QG) - QG + 0.2;
    const tray = box(kit, trayW, 0.03, QD + 0.16, { mat: plateMat, lineMat: kit.faint });
    tray.position.copy(rqAt(0, n)).setX(rqAt(0, n).x - QW / 2 - 0.1 + trayW / 2).setY(PLATE_Y - 0.01);
    kernGroup.add(tray);
    for (let i = 0; i < n; i++) {
      const t = tileMesh(QW - 0.04, QD - 0.04, rqAt(i, n));
      t.obj.visible = false;
      t.top.visible = false;
      chips.push(t);
    }
    for (let i = 0; i < n; i++) pcbs.push(tileMesh(PW - 0.06, PD, pcbAt(i, n)));
  };

  // ---- SSD I/O queue -----------------------------------------------------------------------------
  const ioGroup = new THREE.Group();
  ioGroup.userData.part = "ioq";
  scene.add(ioGroup);
  const ioChips: Tile[] = [];
  {
    const tray = box(kit, 5 * (IW + 0.1) + 0.2, 0.05, IW * 0.8 + 0.3, { mat: plateMat, lineMat: kit.faint });
    tray.position.set(IOQ_X + 2 * (IW + 0.1), 0.42, SSD_C.z);
    ioGroup.add(tray);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
      const obj = box(kit, IW, 0.14, IW * 0.8, { mat });
      obj.position.copy(ioqAt(i));
      const top = new THREE.Mesh(new THREE.PlaneGeometry(IW * 0.9, IW * 0.72), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      top.rotation.x = -Math.PI / 2;
      top.position.copy(ioqAt(i)).setY(0.58);
      obj.visible = false;
      top.visible = false;
      ioGroup.add(obj, top);
      ioChips.push({ mat, top, obj, key: "" });
    }
  }

  const paint = (t: Tile, color: string, top: string, sub: string, ink: string) => {
    t.mat.color.set(color);
    const key = `${top}|${sub}|${ink}|${color}`;
    if (key === t.key) return;
    t.key = key;
    const tm = t.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    tm.map = tileTexture(top, sub, ink);
    tm.needsUpdate = true;
  };

  let lastKey = "";
  const update = () => {
    const { step: s, ids, colours, layers, pcbLabel, chipLabel } = get();
    const st = s.state;
    const sig = ids.join(",");
    if (sig !== built) {
      built = sig;
      buildPlate(ids);
      stage.requestFit();
    }
    const n = ids.length;
    const k = s.kind;
    const pid = (s.data.pid as string | undefined) ?? null;
    const pc = (id: string | null) => (id ? (colours[id] ?? E.kernel) : E.kernel);
    const color =
      k === "run"
        ? pc(pid)
        : k === "timer"
          ? E.timer
          : k === "select" || k === "preempt" || k === "resched"
            ? E.decide
            : k === "block" || k === "wake"
              ? E.io
              : k === "arrival" || k === "release"
                ? E.arrive
                : k === "exit" || k === "complete"
                  ? E.exit
                  : k === "miss"
                    ? MISS
                  : k === "idle"
                    ? E.idle
                    : E.kernel;

    // A "run" step that is also the scheduler's choice (real-time engine: data.pick) reads the queue head.
    const picks = k === "run" && !!s.data.pick;
    // ---- CPU die: the core runs the current context; registers light while a context is saved/loaded.
    const onCpu = st.cpu.pid;
    const lit = new Set<BlockId>();
    if (k !== "idle" && k !== "miss") lit.add("core");
    if (k === "switch" || k === "dispatch" || picks) lit.add("regs");
    // Kernel code reads or writes the scheduler's data in RAM.
    const touchesRam = picks || ["arrival", "release", "resched", "preempt", "select", "switch", "exit", "complete", "block", "wake", "timer", "migrate"].includes(k);
    if (touchesRam) lit.add("imc");
    if (k === "block" || k === "wake") lit.add("io");
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id as BlockId);
      const c = id === "core" && k === "run" ? pc(onCpu) : color;
      m.color.set(on ? c : id === "core" && k === "idle" ? E.idle : BLOCK_BASE[id]);
      setGlow(m, on, c);
    }
    const timerFires = k === "timer" || k === "release";
    apicMat.color.set(timerFires ? E.timer : "#8a7a4a");
    setGlow(apicMat, timerFires, E.timer);
    const ssdOn = st.deviceQueue.length > 0;
    M.ssdGlow.target = ssdOn ? 0.75 : 0;
    M.ssdGlow.m.color.set(E.io);
    setGlow(rk.m.nandTop, ssdOn, E.io);
    M.ramGlow.target = touchesRam ? 0.6 : 0;
    M.ramGlow.m.color.set(color);

    // ---- Run queue (head first; levels high → low).
    const queue = st.readyQueues.flat();
    for (let i = 0; i < chips.length; i++) {
      const t = chips[i];
      const id = queue[i];
      t.obj.visible = t.top.visible = !!id;
      if (!id) continue;
      const head = i === 0 && k === "select";
      const { top, sub } = chipLabel(id, i);
      paint(t, pc(id), top, sub, "#ffffff");
      setGlow(t.mat, head || ((k === "arrival" || k === "release" || k === "wake" || k === "preempt") && id === pid), color);
    }
    // ---- PCB cards: strong while running or ready, pale while waiting, grey before arrival / after exit.
    const ready = new Set(queue);
    const waiting = new Set(st.deviceQueue);
    const done = new Set(st.completed);
    for (let i = 0; i < pcbs.length; i++) {
      const id = ids[i];
      const t = pcbs[i];
      const state = onCpu === id ? "run" : ready.has(id) ? "ready" : waiting.has(id) ? "wait" : done.has(id) ? "done" : "new";
      const c = state === "run" || state === "ready" ? pc(id) : state === "wait" ? pale(pc(id), 0.55) : stage.dark ? "#3a4152" : "#d5dae3";
      const { top, sub } = pcbLabel(id);
      paint(t, c, top, sub, state === "run" || state === "ready" ? "#ffffff" : stage.dark ? "#e2e8f0" : "#1e2a4a");
      const touched = id === pid && (touchesRam || k === "miss");
      setGlow(t.mat, state === "run" || touched, touched ? color : pc(id));
    }
    // ---- I/O queue: the request being served first.
    for (let i = 0; i < ioChips.length; i++) {
      const id = st.deviceQueue[i];
      const t = ioChips[i];
      t.obj.visible = t.top.visible = !!id;
      if (!id) continue;
      paint(t, i === 0 ? pc(id) : pale(pc(id), 0.4), id.slice(0, 6), i === 0 ? `${st.ioRemaining[id] ?? ""}` : "", "#ffffff");
      setGlow(t.mat, i === 0, E.io);
    }

    // ---- Wires.
    const busOn = layers.flow && touchesRam;
    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const tr of busTraces) tr.material = busOn ? busLit : traceMat;
    for (const tr of pcieTraces) tr.material = layers.flow && (k === "block" || k === "wake") ? busLit : traceMat;
    for (const r of ringParts) r.material = layers.flow && (touchesRam || k === "block" || k === "wake") ? ringLit : ringMat;
    const busy = stage.busy;
    busy.clear();
    for (const id of lit) busy.add(id);
    if (timerFires) busy.add("apic");
    if (touchesRam) {
      busy.add("ram");
      busy.add("kernel");
      if (busOn) {
        busy.add("bus");
        busy.add("ring");
      }
    }
    if (k === "block" || k === "wake" || ssdOn) busy.add("ssd");
    if (ssdOn) busy.add("ioq");
    if (k === "block" || k === "wake") busy.add("pcie");
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    const key = `${s.time}:${k}:${pid ?? ""}:${sig}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    const pcbTop = (id: string | null) => {
      const i = id ? ids.indexOf(id) : -1;
      return (i >= 0 ? pcbAt(i, n) : plateC(n)).clone().setY(PLATE_Y + 0.3);
    };
    const tail = rqAt(Math.max(0, queue.length - 1), n).setY(PLATE_Y + 0.3);
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case "timer":
        path = [APIC_C.clone().setY(APIC_C.y + 0.1), P.core];
        break;
      case "release":
        // The timer interrupt runs the kernel on the core, which marks the job ready in RAM.
        path = [APIC_C.clone().setY(APIC_C.y + 0.1), P.core, ...M.paths.coreToRam(pcbTop(pid))];
        break;
      case "arrival":
      case "exit":
      case "complete":
        path = [P.core, ...M.paths.coreToRam(pcbTop(pid))];
        break;
      case "resched":
      case "preempt": {
        // Back into the queue where the policy puts it: the tail for round robin, its priority place otherwise.
        const at = pid ? queue.indexOf(pid) : -1;
        path = [P.core, ...M.paths.coreToRam(at >= 0 ? rqAt(at, n).setY(PLATE_Y + 0.3) : tail)];
        break;
      }
      case "select":
        path = [P.core, ...M.paths.coreToRam(rqAt(0, n).setY(PLATE_Y + 0.3))];
        break;
      case "run":
        path = picks ? [P.core, ...M.paths.coreToRam(rqAt(0, n).setY(PLATE_Y + 0.3))] : null;
        break;
      case "switch":
        // Save the old context into its PCB, load the next one from its PCB.
        path = [P.regs, ...M.paths.coreToRam(pcbTop(pid))];
        break;
      case "block":
        path = M.paths.doorbell();
        break;
      case "wake":
        path = M.paths.msix();
        break;
      default:
        path = null;
    }
    if (!layers.flow) path = null;
    const die = CPU_C.clone().setY(DIE_Y);
    if (k === "timer" || k === "dispatch" || k === "run" || k === "idle") stage.setFocus(die.clone().setY(1.2), 0.8);
    else if (k === "miss") stage.setFocus(pcbTop(pid), 0.85);
    else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, get().flowTag?.(s) ?? null);
  };

  stage.anchorOf = (id) => {
    const n = get().ids.length;
    switch (id as RunqPartId) {
      case "apic":
        return APIC_C.clone();
      case "kernel": {
        const { w, d } = plateDims(n);
        const c = plateC(n);
        return new THREE.Vector3(c.x - w / 2 + 0.2, PLATE_Y, c.z - d / 2 + 0.25);
      }
      case "ioq":
        return ioqAt(4).setY(0.6);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const n = get().ids.length;
    const { w, d } = plateDims(n);
    const c = plateC(n);
    const pts = [...M.boardBounds()];
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) pts.push(new THREE.Vector3(c.x + x, PLATE_Y, c.z + z));
    pts.push(ioqAt(4).setY(0.6));
    return pts;
  };
  stage.finalize([...M.dynamic], [kernGroup, ioGroup, apicGroup, spreader]);

  return {
    update,
    dispose: () => {
      M.dispose();
      for (const t of [...pcbs, ...chips, ...ioChips]) disposeTile(t);
      apicMat.dispose();
      plateMat.dispose();
    },
  };
}
