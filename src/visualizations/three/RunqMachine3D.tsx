import * as THREE from "three";
import type { TraceKind } from "@/simulations/cpu-scheduling/types";
import { box, polyline } from "./hardware";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { BLOCKS, BLOCK_BASE, BOARD, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, coreX, tileTexture, unitOf, type PcPart } from "./pcMachine";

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
    /** Multi-core runs: what each core holds at the end of the step. */
    cores?: Array<{ pid: string | null }>;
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
  /** Cores on the die (one run queue per core). Fixed for the life of the scene: remount to change it. */
  cores?: number;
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
/** Width of the "CPU i" label in front of each run queue when there are several cores. */
const LABEL_W = 0.9;
/** n processes; q run queues (one per core). */
const plateDims = (n: number, q = 1) => {
  const cols = Math.min(n, 3);
  const rows = Math.ceil(n / 3);
  const lw = q > 1 ? LABEL_W : 0;
  const w = Math.max(cols * (PW + PG) - PG, lw + n * (QW + QG) - QG) + 0.7;
  const qd = q * (QD + QG) - QG;
  const d = 0.35 + qd + 0.45 + rows * (PD + PG) - PG + 0.35;
  return { cols, rows, w, d, qd, lw };
};
const plateC = (n: number, q = 1) => {
  const { w } = plateDims(n, q);
  return new THREE.Vector3(BOARD.x - BOARD.w / 2 - 1.6 - w / 2, PLATE_Y, -0.3);
};
/** Slot i of run queue `row`. */
const rqAt = (i: number, n: number, q = 1, row = 0) => {
  const { w, d, lw } = plateDims(n, q);
  const c = plateC(n, q);
  return new THREE.Vector3(c.x - w / 2 + 0.35 + lw + QW / 2 + i * (QW + QG), PLATE_Y + 0.05, c.z - d / 2 + 0.35 + QD / 2 + row * (QD + QG));
};
const pcbAt = (i: number, n: number, q = 1) => {
  const { cols, d, qd } = plateDims(n, q);
  const c = plateC(n, q);
  const rowW = cols * (PW + PG) - PG;
  const col = i % cols;
  const row = Math.floor(i / cols);
  return new THREE.Vector3(c.x - rowW / 2 + PW / 2 + col * (PW + PG), PLATE_Y + 0.05, c.z - d / 2 + 0.35 + qd + 0.45 + PD / 2 + row * (PD + PG));
};

// ---- The SSD's I/O queue (beside the drive) ------------------------------------------------------
const IOQ_X = SSD_C.x + 2.0;
const IW = 1.0;
const ioqAt = (slot: number) => new THREE.Vector3(IOQ_X + slot * (IW + 0.1), 0.5, SSD_C.z);

// ---- The local APIC timer: a small unit at the core's corner (each core has its own) ----------------
const [cx, cz, cw, cd, ch] = BLOCKS.core;
/** Core i's local APIC on a die with `q` cores. */
const apicAt = (q: number, i: number) => {
  if (q === 1) return new THREE.Vector3(CPU_C.x + cx - cw / 2 + 0.2, DIE_Y + ch + 0.05, CPU_C.z + cz - cd / 2 + 0.2);
  const w = (3.4 - (q - 1) * 0.1) / q;
  return new THREE.Vector3(CPU_C.x + coreX(q, i) - w / 2 + 0.2, DIE_Y + ch + 0.05, CPU_C.z + cz - cd / 2 + 0.2);
};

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
      key={props.cores ?? 1}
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
  const nC = Math.max(1, Math.min(4, get().cores ?? 1));
  const multi = nC > 1;
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: get().layers.spreader, litColor: E.kernel, cores: nC });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, pcieTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const { P } = M.paths;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? "#1c2742" : "#eef3fc", roughness: 0.9, transparent: true, opacity: 0.88 });
  const pale = (c: string, k: number) => new THREE.Color(c).lerp(new THREE.Color(stage.dark ? "#1c2742" : "#ffffff"), k).getStyle();

  // ---- APIC timer --------------------------------------------------------------------------------
  const apicGroup = new THREE.Group();
  apicGroup.userData.part = "apic";
  const apicMats: THREE.MeshLambertMaterial[] = [];
  const apicPos = Array.from({ length: nC }, (_, i) => apicAt(nC, i));
  for (const at of apicPos) {
    const m = new THREE.MeshLambertMaterial({ color: "#8a7a4a" });
    const apic = box(kit, 0.34, 0.08, 0.3, { mat: m });
    apic.position.copy(at).setY(at.y - 0.04);
    apicGroup.add(apic);
    apicMats.push(m);
  }
  scene.add(apicGroup);

  // ---- Kernel memory plate -----------------------------------------------------------------------
  const kernGroup = new THREE.Group();
  kernGroup.userData.part = "kernel";
  scene.add(kernGroup);
  type Tile = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; obj: THREE.Object3D; key: string };
  const pcbs: Tile[] = [];
  /** chips[row][slot]: one row per core's run queue. */
  const chips: Tile[][] = [];
  const rowLabels: Tile[] = [];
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
    for (const t of [...pcbs, ...chips.flat(), ...rowLabels]) disposeTile(t);
    pcbs.length = 0;
    chips.length = 0;
    rowLabels.length = 0;
    kernGroup.clear();
    const n = ids.length;
    const { w, d } = plateDims(n, nC);
    const c = plateC(n, nC);
    const plate = box(kit, w, 0.06, d, { mat: plateMat, lineMat: kit.faint });
    plate.position.copy(c).setY(PLATE_Y - 0.06);
    kernGroup.add(plate);
    // The plate is an enlarged view of RAM: dashed lines go down to the RAM sticks.
    for (const dz of [-0.35, 0.35]) kernGroup.add(polyline([new THREE.Vector3(c.x + w / 2, PLATE_Y - 0.06, c.z + dz * d), new THREE.Vector3(RAM_X[0], 1.6, -0.3 + Math.sign(dz) * RAM_LEN * 0.35)], dashMat));
    // The run queue: a tray with one slot per process (one tray per core when there are several).
    const trayW = n * (QW + QG) - QG + 0.2;
    for (let row = 0; row < nC; row++) {
      const first = rqAt(0, n, nC, row);
      const tray = box(kit, trayW, 0.03, QD + 0.08, { mat: plateMat, lineMat: kit.faint });
      tray.position.copy(first).setX(first.x - QW / 2 - 0.1 + trayW / 2).setY(PLATE_Y - 0.01);
      kernGroup.add(tray);
      if (multi) {
        const lab = tileMesh(LABEL_W - 0.12, QD - 0.1, first.clone().setX(first.x - QW / 2 - LABEL_W / 2 - 0.02));
        rowLabels.push(lab);
      }
      const row_: Tile[] = [];
      for (let i = 0; i < n; i++) {
        const t = tileMesh(QW - 0.04, QD - 0.04, rqAt(i, n, nC, row));
        t.obj.visible = false;
        t.top.visible = false;
        row_.push(t);
      }
      chips.push(row_);
    }
    for (let i = 0; i < n; i++) pcbs.push(tileMesh(PW - 0.06, PD, pcbAt(i, n, nC)));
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
    // The core this step is about (multi-core runs), and what every core holds during the step:
    // a run span says who ran on each core ("on" = "A|B|-|-"); other steps give the cores' state.
    const cpu = multi ? Math.max(0, Math.min(nC - 1, Number(s.data.cpu ?? 0))) : 0;
    const spanOn = typeof s.data.on === "string" ? (s.data.on as string).split("|").map((x) => (x === "-" ? null : x)) : null;
    const onCore = (i: number): string | null => (!multi ? st.cpu.pid : spanOn ? (spanOn[i] ?? null) : i === cpu ? st.cpu.pid : (st.cores?.[i]?.pid ?? null));
    const running = new Set(Array.from({ length: nC }, (_, i) => onCore(i)).filter((x): x is string => !!x));
    const coreId = (i: number) => (multi ? `core${i}` : "core");
    // ---- CPU die: the core runs the current context; registers light while a context is saved/loaded.
    const lit = new Set<string>();
    if (k !== "idle" && k !== "miss") lit.add(coreId(cpu));
    if (k === "switch" || k === "dispatch" || picks) lit.add(multi ? coreId(cpu) : "regs");
    // Kernel code reads or writes the scheduler's data in RAM.
    const touchesRam = picks || ["arrival", "release", "resched", "preempt", "select", "switch", "exit", "complete", "block", "wake", "timer", "migrate"].includes(k);
    if (touchesRam) lit.add("imc");
    if (k === "block" || k === "wake") lit.add("io");
    if (multi && k === "run") for (let i = 0; i < nC; i++) if (onCore(i)) lit.add(coreId(i));
    for (const [id, m] of Object.entries(blockMats)) {
      const on = lit.has(id);
      const isCore = unitOf(id) === "core";
      const ci = multi && isCore ? Number(id.slice(4)) : 0;
      const c = isCore && k === "run" ? pc(onCore(ci)) : color;
      // Other cores keep showing what they run (no glow); an empty core sits in its idle loop.
      const rest = isCore ? (onCore(ci) ? (multi ? pale(pc(onCore(ci)), 0.35) : BLOCK_BASE.core) : k === "idle" || multi ? E.idle : BLOCK_BASE.core) : BLOCK_BASE[unitOf(id)];
      m.color.set(on ? c : rest);
      setGlow(m, on, c);
    }
    const timerFires = k === "timer" || k === "release";
    apicMats.forEach((m, i) => {
      const fires = timerFires && i === cpu;
      m.color.set(fires ? E.timer : "#8a7a4a");
      setGlow(m, fires, E.timer);
    });
    const ssdOn = st.deviceQueue.length > 0;
    M.ssdGlow.target = ssdOn ? 0.75 : 0;
    M.ssdGlow.m.color.set(E.io);
    setGlow(rk.m.nandTop, ssdOn, E.io);
    M.ramGlow.target = touchesRam ? 0.6 : 0;
    M.ramGlow.m.color.set(color);

    // ---- Run queues (head first; one per core, or one with its levels high → low).
    const queues = multi ? Array.from({ length: nC }, (_, r) => st.readyQueues[r] ?? []) : [st.readyQueues.flat()];
    const queue = queues[cpu] ?? [];
    let pos = 0;
    queues.forEach((q, r) => {
      const row = chips[r] ?? [];
      for (let i = 0; i < row.length; i++) {
        const t = row[i];
        const id = q[i];
        t.obj.visible = t.top.visible = !!id;
        if (!id) continue;
        const head = i === 0 && k === "select" && r === cpu;
        const { top, sub } = chipLabel(id, multi ? pos + i : i);
        paint(t, pc(id), top, sub, "#ffffff");
        setGlow(t.mat, head || ((k === "arrival" || k === "release" || k === "wake" || k === "preempt" || k === "migrate") && id === pid), color);
      }
      pos += q.length;
    });
    rowLabels.forEach((t, r) => paint(t, r === cpu && k !== "run" && k !== "idle" ? color : stage.dark ? "#2a3550" : "#dbe3f2", `CPU${r}`, "", r === cpu && k !== "run" && k !== "idle" ? "#ffffff" : stage.dark ? "#e2e8f0" : "#1e2a4a"));
    // ---- PCB cards: strong while running or ready, pale while waiting, grey before arrival / after exit.
    const ready = new Set(queues.flat());
    const waiting = new Set(st.deviceQueue);
    const done = new Set(st.completed);
    for (let i = 0; i < pcbs.length; i++) {
      const id = ids[i];
      const t = pcbs[i];
      const state = running.has(id) ? "run" : ready.has(id) ? "ready" : waiting.has(id) ? "wait" : done.has(id) ? "done" : "new";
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
    for (const id of lit) busy.add(unitOf(id));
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
      return (i >= 0 ? pcbAt(i, n, nC) : plateC(n, nC)).clone().setY(PLATE_Y + 0.3);
    };
    const slot = (i: number, row = cpu) => rqAt(i, n, nC, multi ? row : 0).setY(PLATE_Y + 0.3);
    const tail = slot(Math.max(0, queue.length - 1));
    const core = M.coreTop(cpu);
    const toRam = (at: THREE.Vector3) => M.paths.coreToRam(at, cpu);
    const apic = apicPos[cpu].clone().setY(apicPos[cpu].y + 0.1);
    let path: THREE.Vector3[] | null = null;
    switch (k) {
      case "timer":
        path = [apic, core];
        break;
      case "release":
        // The timer interrupt runs the kernel on the core, which marks the job ready in RAM.
        path = [apic, core, ...toRam(pcbTop(pid))];
        break;
      case "arrival":
      case "exit":
      case "complete":
        path = [core, ...toRam(pcbTop(pid))];
        break;
      case "resched":
      case "preempt": {
        // Back into the queue where the policy puts it: the tail for round robin, its priority place otherwise.
        const at = pid ? queue.indexOf(pid) : -1;
        path = [core, ...toRam(at >= 0 ? slot(at) : tail)];
        break;
      }
      case "migrate": {
        // Load balancing: kernel code on this core moves the task from the busy core's run queue to this one's.
        const from = Number(s.data.from ?? cpu);
        const at = pid ? queue.indexOf(pid) : -1;
        path = [core, ...toRam(slot(0, from)), at >= 0 ? slot(at) : tail];
        break;
      }
      case "select":
        path = [core, ...toRam(slot(0))];
        break;
      case "run":
        path = picks ? [core, ...toRam(slot(0))] : null;
        break;
      case "switch":
        // Save the old context into its PCB, load the next one from its PCB.
        path = [multi ? core : P.regs, ...toRam(pcbTop(pid))];
        break;
      case "block":
        path = M.paths.doorbell(cpu);
        break;
      case "wake":
        path = M.paths.msix(cpu);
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
        return apicPos[0].clone();
      case "kernel": {
        const { w, d } = plateDims(n, nC);
        const c = plateC(n, nC);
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
    const { w, d } = plateDims(n, nC);
    const c = plateC(n, nC);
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
      for (const t of [...pcbs, ...chips.flat(), ...rowLabels, ...ioChips]) disposeTile(t);
      for (const m of apicMats) m.dispose();
      plateMat.dispose();
    },
  };
}
