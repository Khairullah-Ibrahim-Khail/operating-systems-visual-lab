import * as THREE from 'three';
import { box, polyline } from './hardware';
import type { LabStage, StageCamera } from './LabStage';
import { LabStageView, type StageScene } from './LabStageView';
import { BLOCK_BASE, BOARD, CPU_C, RAM_LEN, RAM_X, buildPcMachine, ringAt, unitOf, type PcPart } from './pcMachine';
import { chipMarkTexture, contactShadow, many, solid } from './realHardware';
import { labelTexture, rowLabelTexture } from './ProcMachine3D';

/**
 * A program reading from a network socket on one PC. Behind the board: a network switch, and an Ethernet
 * cable into the board's RJ45 jack; on the board, the Ethernet controller (NIC) on PCIe lanes from the CPU.
 * Enlarged in front of the board: what RAM holds (the two programs, the NIC's receive ring, the socket's
 * receive queue, the io_uring queues and P1's buffer), and P1's window with the frames it has drawn.
 * Packets come in by DMA; the CPU copies bytes from the socket into P1's buffer. Everything is the engine step.
 */
export type NetPartId = PcPart | 'nic' | 'jack' | 'switch' | 'kmem' | 'window';
/**
 * arrive: a packet from the switch into the NIC and by DMA into RAM; copy: the CPU copies socket bytes into
 * P1's buffer; ask: the core touches a RAM row and back (EAGAIN, sleep, submit, completion); frame: P1 draws.
 */
export type NetFlow = 'arrive' | 'copy' | 'ask' | 'frame' | null;

export interface NetCell {
  top: string;
  sub: string;
  hot: boolean;
}

export interface NetMachineProps {
  stepKey: string;
  flow: NetFlow;
  color: string;
  cpuColor: string | null;
  /** RAM rows (fixed order, ids used by `row`). */
  rows: Array<NetCell & { id: string }>;
  /** P1's buffer, one cell per 100 bytes. */
  buffer: Array<{ full: boolean; hot: boolean }>;
  bufferLabel: string;
  /** P1's window: frames drawn so far out of the most, and the text on it. */
  frames: { drawn: number; total: number; title: string; sub: string; frozen: boolean };
  /** RAM row this step touches (ask/copy start), and how many buffer cells a copy fills. */
  row: string | null;
  flowTag?: { out: string; back?: string } | null;
  callouts: Array<{ id: NetPartId; n: number; label: string }>;
  layers: { labels: boolean; flow: boolean; spreader: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<NetPartId, string>>; about: Partial<Record<NetPartId, string>>; busy: string; idle: string };
}

// ---- NIC, jack, cable and switch (back-right corner) --------------------------------------------------------
const BACK_Z = BOARD.z - BOARD.d / 2;
const NIC = new THREE.Vector3(BOARD.x + BOARD.w / 2 - 0.6, 0, -3.65);
const LANE_X = NIC.x + 0.05;
const JACK = new THREE.Vector3(NIC.x, 0, BACK_Z + 0.45);
const SWITCH = new THREE.Vector3(NIC.x - 1.2, 0, BACK_Z - 3.3);

// ---- Plates in front of the board -----------------------------------------------------------------------------
const DY = 0.5;
const MW = 6.2;
const RD = 0.8;
const RG = 0.1;
const MX = -3.4;
const MZ0 = 6.6;
const ROWS = 6;
const BUF_HEAD = 0.45;
const BUF_D = 0.8;
const memD = ROWS * RD + (ROWS - 1) * RG + 0.25 + BUF_HEAD + BUF_D + 0.3;
const rowZ = (r: number) => MZ0 + 0.15 + RD / 2 + r * (RD + RG);
const bufZ0 = () => MZ0 + 0.15 + ROWS * RD + (ROWS - 1) * RG + 0.25;
const WIN_X = 3.6;
const WIN_W = 4.6;
const WIN_D = 3.4;
const WIN_Z0 = MZ0;

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(0.2, 1.0, 2.6), home: new THREE.Vector3(-0.5, 24, 29) };
const PLAN_TARGET = new THREE.Vector3(0.2, 0, 2.4);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 220, 0.08)) };

export function NetPc3D(props: NetMachineProps) {
  const callouts = props.callouts.filter((c) => c.id !== 'spreader' || props.layers.spreader);
  return (
    <LabStageView
      scene={props}
      build={buildNetScene}
      updateDeps={[props.stepKey, props.layers.flow]}
      key={`net:${props.buffer.length}:${props.rows.length}`}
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

/** The window's face: a title, a line of text, and one tick per frame drawn (missing ones show the freeze). */
function windowTexture(f: NetMachineProps['frames'], dark: boolean) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 470;
  const g = c.getContext('2d')!;
  g.fillStyle = dark ? '#0f172a' : '#0b1220';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1e293b';
  g.fillRect(0, 0, c.width, 64);
  g.fillStyle = '#e2e8f0';
  g.font = '700 36px ui-monospace, Consolas, monospace';
  g.textBaseline = 'middle';
  g.fillText(f.title, 22, 34);
  g.fillStyle = f.frozen ? '#fca5a5' : '#86efac';
  g.font = '800 64px ui-monospace, Consolas, monospace';
  g.fillText(f.sub, 22, 160);
  const n = f.total;
  const w = (c.width - 44 - (n - 1) * 8) / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = i < f.drawn ? '#22c55e' : '#334155';
    g.fillRect(22 + i * (w + 8), 280, w, 120);
  }
  return new THREE.CanvasTexture(c);
}

type Cell = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; key: string; edge: THREE.LineSegments; wide: number };

function buildNetScene(stage: LabStage, get: () => NetMachineProps): StageScene {
  const { scene, rk } = stage;
  const kit = rk.kit;
  const first = get();
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: first.layers.spreader, litColor: first.color });
  const { blockMats, ringParts, ringMat, ringLit, busTraces, traceMat, busLit, litLine, spreader, dashMat } = M;
  const setGlow = stage.setGlow.bind(stage);
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? '#1c2742' : '#eef3fc', roughness: 0.9, transparent: true, opacity: 0.88 });
  const freeCol = new THREE.Color(stage.dark ? '#2b3550' : '#f4f6fb');
  const cells: Cell[] = [];
  const owned: Array<{ dispose: () => void }> = [plateMat];

  const makeCell = (parent: THREE.Object3D, w: number, d: number, at: THREE.Vector3, h = 0.13): Cell => {
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const b = box(kit, w, h, d, { mat });
    b.position.copy(at);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, d * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, h + 0.012, 0);
    b.add(top);
    parent.add(b);
    const c = { mat, top, key: '', edge: b.userData.edges as THREE.LineSegments, wide: (w * 0.94) / (d * 0.9) };
    cells.push(c);
    return c;
  };
  const setText = (c: Cell, top: string, sub: string, light: boolean) => {
    const key = `${top}|${sub}|${light}`;
    if (key === c.key) return;
    c.key = key;
    const tm = c.top.material as THREE.MeshBasicMaterial;
    tm.map?.dispose();
    const ink = light ? '#ffffff' : stage.dark ? '#dbe4f5' : '#1e2a4a';
    tm.map = c.wide > 3.2 ? rowLabelTexture(top, sub, ink, c.wide) : labelTexture(top, sub, ink, true);
    tm.needsUpdate = true;
  };

  // ---- NIC on PCIe lanes from the CPU, its RJ45 jack, the cable and the switch --------------------------------
  const nicGroup = new THREE.Group();
  nicGroup.userData.part = 'nic';
  const jackGroup = new THREE.Group();
  jackGroup.userData.part = 'jack';
  const switchGroup = new THREE.Group();
  switchGroup.userData.part = 'switch';
  scene.add(nicGroup, jackGroup, switchGroup);
  const nicMat = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.55 });
  const nicFace = chipMarkTexture(['ETHERNET', '1 GbE'], 0.95, 0.95, '#1d2027');
  const laneMat = new THREE.LineBasicMaterial({ color: stage.dark ? '#c08a4c' : '#a8743c' });
  const cableMat = new THREE.MeshStandardMaterial({ color: '#2f6fd6', roughness: 0.6, emissive: '#000000' });
  owned.push(nicMat, nicFace, laneMat, cableMat);
  const laneLines: THREE.Line[] = [];
  {
    const face = new THREE.MeshStandardMaterial({ map: nicFace, roughness: 0.6 });
    owned.push(face);
    const chip = solid(rk, 0.95, 0.12, 0.95, [nicMat, nicMat, face, nicMat, nicMat, nicMat]);
    chip.position.copy(NIC).setY(0.18);
    nicGroup.add(chip);
    const sh = contactShadow(rk, 1.15, 1.15);
    sh.position.set(NIC.x, 0.1825, NIC.z);
    nicGroup.add(sh);
    // A small crystal and parts beside the controller, as on every NIC.
    const xtal = solid(rk, 0.32, 0.1, 0.16, rk.m.nickel);
    xtal.position.set(NIC.x - 0.75, 0.18, NIC.z + 0.25);
    nicGroup.add(xtal);
    nicGroup.add(many(0.07, 0.04, 0.05, rk.m.smd, Array.from({ length: 6 }, (_, i) => [NIC.x - 0.75, 0.18, NIC.z - 0.4 + i * 0.1] as [number, number, number])));
    for (const dx of [-0.1, 0.1]) {
      const l = polyline(
        [new THREE.Vector3(CPU_C.x + 2.65, 0.2, CPU_C.z + 1.0 + dx), new THREE.Vector3(LANE_X + dx, 0.2, CPU_C.z + 1.0 + dx), new THREE.Vector3(LANE_X + dx, 0.2, NIC.z + 0.55)],
        laneMat,
      );
      nicGroup.add(l);
      laneLines.push(l);
    }
    const tr = polyline([new THREE.Vector3(NIC.x, 0.2, NIC.z - 0.5), new THREE.Vector3(NIC.x, 0.2, JACK.z + 0.4)], laneMat);
    nicGroup.add(tr);
    laneLines.push(tr);
    // RJ45 jack: a metal shell with its opening facing out of the back of the board, two LEDs.
    const shell = solid(rk, 0.85, 0.7, 0.9, rk.m.nickel);
    shell.position.copy(JACK).setY(0.18);
    jackGroup.add(shell);
    const mouth = solid(rk, 0.55, 0.4, 0.05, rk.m.plastic, null);
    mouth.position.set(JACK.x, 0.3, JACK.z - 0.47);
    jackGroup.add(mouth);
    // The switch: a black box with a row of ports and link lights.
    const sw = solid(rk, 3.4, 0.6, 1.5, rk.m.plastic);
    sw.position.copy(SWITCH);
    switchGroup.add(sw);
    switchGroup.add(many(0.32, 0.26, 0.05, rk.m.nickel, Array.from({ length: 6 }, (_, i) => [SWITCH.x - 1.25 + i * 0.5, 0.15, SWITCH.z + 0.76] as [number, number, number])));
  }
  // The cable: from a switch port, along the floor, into the jack.
  const cablePts = [
    new THREE.Vector3(SWITCH.x + 1.25, 0.28, SWITCH.z + 0.8),
    new THREE.Vector3(SWITCH.x + 1.25, 0.2, SWITCH.z + 1.6),
    new THREE.Vector3(JACK.x, 0.28, JACK.z - 1.0),
    new THREE.Vector3(JACK.x, 0.42, JACK.z - 0.5),
  ];
  {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 40, 0.07, 8, false), cableMat);
    tube.castShadow = true;
    jackGroup.add(tube);
  }
  const nicTop = NIC.clone().setY(0.35);
  const jackTop = JACK.clone().setY(0.95);
  const switchTop = SWITCH.clone().setY(0.8).setX(SWITCH.x + 1.25);
  const laneCpu = new THREE.Vector3(LANE_X, 0.3, CPU_C.z + 1.0);
  const laneBend = new THREE.Vector3(LANE_X, 0.3, NIC.z + 0.45);

  // ---- RAM plate ---------------------------------------------------------------------------------------------
  const kmem = new THREE.Group();
  kmem.userData.part = 'kmem';
  scene.add(kmem);
  {
    const plate = box(kit, MW + 0.4, 0.05, memD, { mat: plateMat, lineMat: kit.faint });
    plate.position.set(MX, DY - 0.08, MZ0 + memD / 2);
    kmem.add(plate);
    for (const [cx, rx] of [[-MW / 2, RAM_X[0]], [MW / 2, RAM_X[1]]]) {
      const g = polyline([new THREE.Vector3(MX + cx, DY - 0.05, MZ0), new THREE.Vector3(rx, 1.6, -0.3 + RAM_LEN / 2 - 0.2)], dashMat);
      g.computeLineDistances();
      kmem.add(g);
    }
  }
  const rowCells = first.rows.map((_, i) => makeCell(kmem, MW, RD, new THREE.Vector3(MX, DY, rowZ(i))));
  const bufHead = makeCell(kmem, MW, BUF_HEAD - 0.06, new THREE.Vector3(MX, DY, bufZ0() + BUF_HEAD / 2 - 0.03), 0.04);
  const nb = first.buffer.length;
  const BW = (MW - (nb - 1) * 0.06) / nb;
  const bufPos = (i: number) => new THREE.Vector3(MX - MW / 2 + BW / 2 + i * (BW + 0.06), DY, bufZ0() + BUF_HEAD + BUF_D / 2);
  const bufCells = first.buffer.map((_, i) => makeCell(kmem, BW, BUF_D, bufPos(i)));

  // ---- P1's window -------------------------------------------------------------------------------------------
  const win = new THREE.Group();
  win.userData.part = 'window';
  scene.add(win);
  const bezel = solid(rk, WIN_W + 0.3, 0.14, WIN_D + 0.3, rk.m.plastic);
  bezel.position.set(WIN_X, DY - 0.08, WIN_Z0 + WIN_D / 2);
  win.add(bezel);
  const screenMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  owned.push(screenMat);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_D), screenMat);
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(WIN_X, DY + 0.075, WIN_Z0 + WIN_D / 2);
  win.add(screen);
  let winKey = '';

  // ---- Points ------------------------------------------------------------------------------------------------
  const P = M.paths.P;
  const rowTop = (id: string) => {
    const i = get().rows.findIndex((r) => r.id === id);
    return new THREE.Vector3(MX + MW * 0.3, DY + 0.25, rowZ(Math.max(0, i)));
  };
  const toRam = (at: THREE.Vector3) => [P.io, ringAt('io'), ringAt('imc'), P.imc, ...M.paths.coreToRam(at).slice(-4)];
  const coreGlow = stage.partGlow(new THREE.Vector3(CPU_C.x, 1.0, CPU_C.z), 3.4);
  const nicGlow = stage.partGlow(new THREE.Vector3(NIC.x, 0.6, NIC.z), 2.2);

  let lastKey = '';
  const update = () => {
    const props = get();
    const { layers, flow, color } = props;
    const netOn = flow === 'arrive';
    const ramOn = flow !== null;
    const cpuOn = props.cpuColor !== null;
    for (const [id, m] of Object.entries(blockMats)) {
      const unit = unitOf(id);
      const on = unit === 'core' || unit === 'regs' ? cpuOn : unit === 'io' ? netOn : unit === 'imc' ? ramOn && flow !== 'frame' : false;
      const c = unit === 'core' || unit === 'regs' ? (props.cpuColor ?? color) : color;
      m.color.set(on ? c : unit === 'core' ? '#2a2f3a' : BLOCK_BASE[unit]);
      setGlow(m, on, c);
    }
    coreGlow.target = cpuOn ? 0.35 : 0;
    coreGlow.m.color.set(props.cpuColor ?? color);
    M.ramGlow.target = ramOn && flow !== 'frame' ? 0.45 : 0;
    M.ramGlow.m.color.set(color);
    M.ssdGlow.target = 0;
    nicMat.color.set(netOn ? color : '#1d2027');
    setGlow(nicMat, netOn, color);
    nicGlow.target = netOn ? 0.55 : 0;
    nicGlow.m.color.set(color);
    cableMat.emissive.set(netOn ? color : '#000000');
    cableMat.emissiveIntensity = netOn ? 0.5 : 0;
    laneMat.color.set(layers.flow && netOn ? color : stage.dark ? '#c08a4c' : '#a8743c');

    const hotCol = new THREE.Color(color);
    const base = new THREE.Color(stage.dark ? '#3d4b6b' : '#6b7a94');
    props.rows.forEach((r, i) => {
      const c = rowCells[i];
      if (!c) return;
      c.mat.color.copy(r.hot ? hotCol : base);
      setGlow(c.mat, r.hot, color);
      c.edge.material = r.hot ? litLine : kit.line;
      setText(c, r.top, r.sub, true);
    });
    setText(bufHead, props.bufferLabel, '', false);
    props.buffer.forEach((b, i) => {
      const c = bufCells[i];
      if (!c) return;
      if (b.full) c.mat.color.set(b.hot ? color : stage.dark ? '#2f7d4f' : '#3f8f5f');
      else c.mat.color.copy(freeCol);
      setGlow(c.mat, b.hot, color);
      c.edge.material = b.hot ? litLine : b.full ? kit.line : kit.faint;
      setText(c, '', '', false);
    });
    const wk = JSON.stringify(props.frames) + stage.dark;
    if (wk !== winKey) {
      winKey = wk;
      screenMat.map?.dispose();
      screenMat.map = windowTexture(props.frames, stage.dark);
      screenMat.needsUpdate = true;
    }

    busLit.color.set(color);
    litLine.color.set(color);
    ringLit.color.set(color);
    for (const t of busTraces) t.material = layers.flow && ramOn && flow !== 'frame' ? busLit : traceMat;
    for (const r of ringParts) r.material = layers.flow && ramOn && flow !== 'frame' ? ringLit : ringMat;

    const busy = stage.busy;
    busy.clear();
    if (cpuOn) busy.add('core');
    if (netOn) for (const p of ['switch', 'jack', 'nic', 'io']) busy.add(p);
    if (ramOn && flow !== 'frame') for (const p of ['imc', 'bus', 'ram', 'kmem']) busy.add(p);
    if (flow === 'frame') busy.add('window');
    if (spreader.visible !== layers.spreader) {
      spreader.visible = layers.spreader;
      stage.requestFit();
    }
    stage.setTrainColor(color);

    if (props.stepKey === lastKey) return;
    lastKey = props.stepKey;
    stage.markStep();
    const filled = props.buffer.findIndex((b) => b.hot);
    const bufAt = filled >= 0 ? bufPos(filled).setY(DY + 0.25) : null;
    let path: THREE.Vector3[] | null = null;
    switch (flow) {
      case 'arrive':
        path = [switchTop, ...cablePts.slice(1).map((p) => p.clone().setY(0.6)), jackTop, nicTop, laneBend, laneCpu, ...toRam(rowTop('rx'))];
        break;
      case 'copy':
        path = props.row && bufAt ? [...M.paths.coreToRam(rowTop(props.row)).reverse(), ...M.paths.coreToRam(bufAt)] : null;
        break;
      case 'ask':
        path = props.row ? M.paths.coreToRam(rowTop(props.row)) : null;
        break;
      case 'frame':
        path = [M.coreTop(0), new THREE.Vector3(WIN_X, 1.6, WIN_Z0 - 0.5), new THREE.Vector3(WIN_X, DY + 0.3, WIN_Z0 + WIN_D / 2)];
        break;
      default:
        path = null;
    }
    stage.setFocus(stage.wholeView, 1);
    stage.travel(layers.flow ? path : null, props.flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as NetPartId) {
      case 'nic':
        return NIC.clone().setY(0.3);
      case 'jack':
        return JACK.clone().setY(0.85).setX(JACK.x + 0.4);
      case 'switch':
        return SWITCH.clone().setY(0.6).setX(SWITCH.x + 1.7);
      case 'kmem':
        return new THREE.Vector3(MX - MW / 2 - 0.2, DY + 0.1, MZ0 + memD * 0.5);
      case 'window':
        return new THREE.Vector3(WIN_X + WIN_W / 2 + 0.15, DY + 0.1, WIN_Z0 + WIN_D * 0.6);
      default:
        return M.anchorOf(id as PcPart);
    }
  };
  stage.bounds = () => {
    const pts = M.boardBounds();
    pts.push(
      new THREE.Vector3(MX - MW / 2 - 0.3, DY, MZ0 + memD + 0.2),
      new THREE.Vector3(WIN_X + WIN_W / 2 + 0.3, DY, WIN_Z0 + WIN_D + 0.3),
      new THREE.Vector3(SWITCH.x - 1.8, 0.6, SWITCH.z - 0.9),
      new THREE.Vector3(SWITCH.x + 1.8, 0.6, SWITCH.z - 0.9),
    );
    return pts;
  };

  stage.finalize([...M.dynamic, ...laneLines], [kmem, win, spreader, nicGroup, jackGroup]);

  return {
    update,
    dispose: () => {
      M.dispose();
      screenMat.map?.dispose();
      for (const o of owned) o.dispose();
      for (const c of cells) {
        const tm = c.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        c.mat.dispose();
      }
    },
  };
}
