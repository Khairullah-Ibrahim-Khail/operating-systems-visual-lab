import * as THREE from "three";
import type { BootScenario, BootStep, Loc, Region } from "@/simulations/boot/engine";
import { box, copperTrace, polyline } from "./hardware";
import type { LabStage, StageCamera } from "./LabStage";
import { LabStageView, type StageScene } from "./LabStageView";
import { BLOCK_BASE, CPU_C, DIE_Y, RAM_LEN, RAM_X, SSD_C, buildPcMachine, ringAt, tileTexture, unitOf } from "./pcMachine";
import { contactShadow } from "./realHardware";
import {
  atx24,
  bootServer,
  cableTube,
  coinCell,
  drawScreen,
  frontPanelHeader,
  graphicsCard,
  keyboard,
  markedChip,
  monitor,
  pchWithHeatsink,
  powerButton,
  powerSupply,
  rearIo,
  spiFlash,
  usbStick,
  type Owned,
} from "./bootParts";

/**
 * The boot process on a real PC. Besides the CPU, RAM and NVMe SSD of the shared machine, the board
 * carries the parts that start a computer: the chipset (PCH) that the power supply's "power good"
 * signal and the power button reach first, the SPI flash with the UEFI or BIOS firmware and its
 * NVRAM variables, the TPM, the CMOS battery, the network controller and rear USB ports, the
 * graphics card that drives the monitor, and the ATX connector from the power supply. Two enlarged
 * plates on the left show what is on the disk (partitions and files) and what is in RAM.
 *
 * Wiring follows the real links: SPI flash, TPM, USB and the network controller hang off the PCH,
 * which talks to the CPU over DMI; the SSD and the graphics card use the CPU's own PCIe lanes; a
 * disk read is DMA from the SSD into RAM through the memory controller.
 */
export type BootPart = Loc | "battery" | "mem" | "disk";

export interface BootMachineProps {
  scenario: BootScenario;
  step: BootStep;
  /** RAM of the step before (to find what this step added). */
  prevRam: Region[] | null;
  /** Hardware used in this step (from the engine's INVOLVED table). */
  hw: Loc[];
  /** The part that fails in this step, if the step is a failure. */
  failPart?: Loc | null;
  /** The part the learner asked to inspect. */
  picked?: BootPart | null;
  /** Lines shown on the monitor in this step. */
  screenLines: string[];
  /** Phase colour of the current step. */
  color: string;
  /** Labels of the disk plate rows: partition id → label. */
  notReady: string;
  callouts: Array<{ id: BootPart; n: number; label: string }>;
  flowTag?: { out: string; back?: string } | null;
  layers: { labels: boolean; flow: boolean; orbit: boolean; follow?: boolean };
  flat?: boolean;
  freeze?: number;
  compact: boolean;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
  topInset?: number;
  bottomInset?: number;
  partInfo?: { names: Partial<Record<BootPart, string>>; about: Partial<Record<BootPart, string>>; busy: string; idle: string };
}

export const FAIL_COLOR = "#dc2626";
const KIND_COLOR: Record<Region["kind"], string> = { fw: "#b45309", boot: "#2563eb", kernel: "#7c3aed", initrd: "#0e7490", user: "#15803d" };

// ---- Positions on the board (top at y = 0.18) -------------------------------------------------
const Y = 0.18;
const PCH_C = new THREE.Vector3(-4.4, Y, -1.1);
const FLASH_C = new THREE.Vector3(-6.05, Y, -0.35);
const TPM_C = new THREE.Vector3(-3.2, Y, -3.75);
const BAT_C = new THREE.Vector3(-4.75, Y, -3.75);
const NIC_C = new THREE.Vector3(-5.75, Y, -2.8);
const IO_C = new THREE.Vector3(-7.2, Y, -2.8);
const GPU_C = new THREE.Vector3(-4.85, Y, 2.85);
const GPU_LEN = 4.2;
const ATX_C = new THREE.Vector3(7.3, Y, 3.4);
const FP_C = new THREE.Vector3(4.6, Y, 5.05);
// ---- Off the board ---------------------------------------------------------------------------
const PSU_C = new THREE.Vector3(10.1, 0, 2.6);
const BTN_C = new THREE.Vector3(5.4, 0, 7.0);
/** The monitor stands behind the board, facing the viewer. */
const MON_C = new THREE.Vector3(-2.6, 0, -7.9);
const MON_W = 4.6;
const MON_H = 2.7;
const KBD_C = new THREE.Vector3(-2.6, 0, 7.3);
const STICK_C = new THREE.Vector3(-8.55, Y + 0.3, -4.0);
/** The boot server stands behind the board on the right, away from the plates. */
const SRV_C = new THREE.Vector3(7.6, 0, -8.0);
// ---- Enlarged plates (left, raised) ------------------------------------------------------------
const PLATE_Y = 3.4;
const PX = -11.6;
const PW = 4.2;
const MEM_Z = -2.3;
const MEM_D = 4.8;
const DISK_Z = 3.1;
const DISK_D = 3.6;

const CAM3D: StageCamera = { fov: 30, near: 0.5, target: new THREE.Vector3(-3, 1.4, 1.2), home: new THREE.Vector3(-1, 21, 26) };
const PLAN_TARGET = new THREE.Vector3(-3, 0, 1);
const CAM2D: StageCamera = { fov: 10, near: 60, target: PLAN_TARGET, home: PLAN_TARGET.clone().add(new THREE.Vector3(0, 190, 0.08)) };

export function BootMachine3D(props: BootMachineProps) {
  const visible = new Set<BootPart>(visibleParts(props.scenario));
  return (
    <LabStageView
      scene={props}
      build={buildBootScene}
      updateDeps={[props.step, props.screenLines.join("\n"), props.picked, props.color]}
      key={props.scenario.id}
      camera3d={CAM3D}
      camera2d={CAM2D}
      callouts={props.callouts.filter((c) => visible.has(c.id))}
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

/** Parts drawn for a path: a virtual machine has no power supply, button or TPM; USB and PXE paths add their device. */
export function visibleParts(sc: BootScenario): BootPart[] {
  const all: BootPart[] = ["psu", "button", "pch", "flash", "tpm", "battery", "cpu", "ram", "ssd", "gpu", "screen", "kbd", "nic", "mem", "disk"];
  const hide = new Set<string>(sc.hide ?? []);
  return [...all.filter((p) => !hide.has(p)), ...((sc.extra ?? []) as BootPart[])];
}

function buildBootScene(stage: LabStage, get: () => BootMachineProps): StageScene {
  const { rk, scene } = stage;
  const kit = rk.kit;
  const o: Owned = { own: [] };
  const sc = get().scenario;
  const shown = new Set(visibleParts(sc));
  const M = buildPcMachine(stage, { tlbSize: 2, spreader: false, litColor: get().color });
  const { P } = M.paths;
  const keep: THREE.Object3D[] = [...M.dynamic];
  const skip: THREE.Object3D[] = [];
  const add = (obj: THREE.Object3D, part: BootPart, at: THREE.Vector3, rotY = 0) => {
    obj.position.copy(at);
    obj.rotation.y = rotY;
    obj.userData.part = part;
    scene.add(obj);
    return obj;
  };
  const shade = (w: number, d: number, x: number, z: number) => {
    const s = contactShadow(rk, w, d);
    s.position.set(x, Y + 0.0025, z);
    scene.add(s);
  };

  // ---- Parts on the board -------------------------------------------------------------------------
  add(pchWithHeatsink(rk, o, 1.5), "pch", PCH_C);
  shade(1.6, 1.6, PCH_C.x, PCH_C.z);
  add(spiFlash(rk, o, ["W25Q256", "BIOS"]), "flash", FLASH_C);
  if (shown.has("tpm")) add(markedChip(rk, o, 0.55, 0.55, 0.08, ["TPM 2.0", "SLB9672"]), "tpm", TPM_C);
  add(coinCell(rk, o), "battery", BAT_C);
  add(markedChip(rk, o, 0.6, 0.6, 0.08, ["LAN", "2.5 GbE"]), "nic", NIC_C);
  add(rearIo(rk, o), "nic", IO_C);
  shade(1.0, 3.4, IO_C.x, IO_C.z);
  add(graphicsCard(rk, o, GPU_LEN), "gpu", GPU_C);
  shade(GPU_LEN + 0.4, 0.8, GPU_C.x, GPU_C.z + 0.2);
  if (shown.has("psu")) add(atx24(rk, o), "psu", ATX_C);
  if (shown.has("button")) add(frontPanelHeader(rk), "button", FP_C);

  // ---- Off the board --------------------------------------------------------------------------------
  if (shown.has("psu")) add(powerSupply(rk, o), "psu", PSU_C);
  if (shown.has("button")) add(powerButton(rk, o), "button", BTN_C);
  const mon = monitor(rk, o, MON_W, MON_H);
  add(mon.group, "screen", MON_C);
  const kbd = keyboard(rk, o);
  add(kbd, "kbd", KBD_C);
  if (shown.has("usb")) add(usbStick(rk, o), "usb", STICK_C);
  if (shown.has("server")) add(bootServer(rk, o), "server", SRV_C, 0.5);
  const screenMesh = mon.group.children[mon.group.children.length - 1];
  keep.push(screenMesh);

  // Cables: power supply → ATX connector, button → front-panel header, GPU → monitor, keyboard → USB,
  // network → RJ45.
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  if (shown.has("psu")) scene.add(cableTube(o, [V(PSU_C.x - 1.35, 0.9, PSU_C.z), V(9.0, 1.3, 3.5), V(8.1, 1.1, 3.4), V(ATX_C.x + 0.2, 0.8, ATX_C.z)], 0.16, "#1f2329"));
  if (shown.has("button")) scene.add(cableTube(o, [V(FP_C.x, 0.4, FP_C.z), V(FP_C.x + 0.3, 0.3, 6.3), V(BTN_C.x - 0.3, 0.2, BTN_C.z - 0.6)], 0.05, "#4b5563"));
  const monBack = MON_C.clone().add(V(-1.4, 1.4, -0.45));
  const bracket = V(GPU_C.x - GPU_LEN / 2 - 0.2, 0.9, GPU_C.z + 0.12);
  scene.add(cableTube(o, [bracket, V(-8.4, 0.5, 2.2), V(-8.5, 0.35, -5.2), V(-5.6, 0.4, -8.5), monBack], 0.07, "#20242b"));
  const usbPort = V(IO_C.x - 0.55, 0.42, IO_C.z + 1.1);
  scene.add(cableTube(o, [usbPort, V(-8.2, 0.25, -1.2), V(-8.3, 0.12, 5.4), V(-6.2, 0.1, 7.3), V(KBD_C.x - 2.1, 0.1, KBD_C.z)], 0.05, "#20242b"));
  const rjPort = V(IO_C.x - 0.55, 0.4, IO_C.z);
  const lanRun = [V(-8.0, 0.25, -4.4), V(-6.2, 0.2, -6.0), V(4.6, 0.2, -6.4)];
  if (shown.has("server")) scene.add(cableTube(o, [rjPort, ...lanRun, SRV_C.clone().add(V(-0.75, 0.8, 0.4))], 0.06, "#2563eb"));

  // ---- Copper links on the board (lit while data uses them) ---------------------------------------------
  const traceMat = M.traceMat;
  const litMat = M.busLit;
  const links: Record<string, THREE.Mesh[]> = {};
  const link = (id: string, pts: THREE.Vector3[], lanes: number, width = 0.045) => {
    const out: THREE.Mesh[] = [];
    for (let i = 0; i < lanes; i++) {
      const off = (i - (lanes - 1) / 2) * 0.14;
      const shifted = pts.map((p, k) => {
        const a = pts[Math.max(0, k - 1)];
        const b = pts[Math.min(pts.length - 1, k + 1)];
        const dir = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
        return new THREE.Vector3(p.x - dir.z * off, Y + 0.01, p.z + dir.x * off);
      });
      for (const m of copperTrace(shifted, width, traceMat)) {
        scene.add(m);
        out.push(m);
      }
    }
    links[id] = out;
    keep.push(...out);
  };
  const SOCK_L = CPU_C.x - 2.65;
  link("dmi", [V(SOCK_L, 0, -2.35), V(-3.55, 0, -2.35), V(-3.55, 0, -1.9)], 4);
  link("spi", [V(PCH_C.x - 0.8, 0, -0.75), V(FLASH_C.x + 0.4, 0, -0.75), V(FLASH_C.x + 0.4, 0, FLASH_C.z)], 2, 0.035);
  if (shown.has("tpm")) link("tpm", [V(PCH_C.x + 0.55, 0, PCH_C.z - 0.8), V(TPM_C.x, 0, -2.0), V(TPM_C.x, 0, TPM_C.z + 0.35)], 2, 0.035);
  link("lan", [V(PCH_C.x - 0.8, 0, -1.55), V(NIC_C.x + 0.2, 0, -1.55), V(NIC_C.x + 0.2, 0, NIC_C.z + 0.35)], 2, 0.035);
  link("usb", [V(PCH_C.x - 0.8, 0, -1.25), V(-6.55, 0, -1.25), V(-6.55, 0, -1.7)], 2, 0.035);
  link("x16", [V(SOCK_L, 0, 1.55), V(-2.75, 0, 1.55), V(-2.75, 0, GPU_C.z - 0.3)], 6);
  if (shown.has("psu")) link("pwr", [V(ATX_C.x - 0.4, 0, 2.2), V(7.6, 0, -4.78), V(-3.85, 0, -4.78), V(-3.85, 0, -1.9)], 1, 0.05);
  if (shown.has("button")) link("btn", [V(FP_C.x - 0.5, 0, FP_C.z + 0.1), V(-1.55, 0, 5.2), V(-1.55, 0, 4.4), V(-0.45, 0, 4.4), V(-0.45, 0, -2.75), V(-3.4, 0, -2.75), V(-3.4, 0, -1.9)], 1, 0.035);

  // ---- Where data passes (dots fly just above the parts) ---------------------------------------------------
  const H = 0.55;
  const at = (v: THREE.Vector3, h = H) => v.clone().setY(v.y + h);
  const core = P.core;
  const ioRoot = P.io;
  const viaIo = [ioRoot, ringAt("io"), ringAt("core"), core];
  const pchTop = at(PCH_C, 0.75);
  const dmi = [V(-3.55, 0.35, -2.35), V(SOCK_L, 0.35, -2.35)];
  const toCpuFromPch = [pchTop, ...dmi, ...viaIo];
  const gpuTop = at(GPU_C, 1.95);
  const x16 = [V(-2.75, 0.35, GPU_C.z - 0.3), V(-2.75, 0.35, 1.55), V(SOCK_L, 0.35, 1.55)];
  const ramTop = new THREE.Vector3(RAM_X[1], 1.75, CPU_C.z + 0.4);
  const busOut = new THREE.Vector3(CPU_C.x - 2.6, 0.3, CPU_C.z + 0.4);
  const busIn = new THREE.Vector3(RAM_X[1] + 0.35, 0.3, CPU_C.z + 0.4);
  const ssdTop = new THREE.Vector3(SSD_C.x + 1.4, 0.5, SSD_C.z);
  const pcieBend = new THREE.Vector3(CPU_C.x + 1.2, 0.3, SSD_C.z);
  const pcieCpu = new THREE.Vector3(CPU_C.x + 1.2, 0.3, CPU_C.z + 2.6);
  /** From a part to the CPU core, along its real link. Shared points let two chains meet where their links join. */
  const chain: Record<Loc, THREE.Vector3[]> = {
    cpu: [core],
    ram: [ramTop, busIn, busOut, P.imc, ringAt("imc"), ringAt("core"), core],
    ssd: [ssdTop, pcieBend, pcieCpu, ...viaIo],
    pch: toCpuFromPch,
    flash: [at(FLASH_C, 0.4), V(FLASH_C.x + 0.4, 0.35, -0.75), ...toCpuFromPch],
    nvram: [at(FLASH_C, 0.4), V(FLASH_C.x + 0.4, 0.35, -0.75), ...toCpuFromPch],
    tpm: [at(TPM_C, 0.4), V(TPM_C.x, 0.35, -2.0), ...toCpuFromPch],
    nic: [at(NIC_C, 0.4), V(NIC_C.x + 0.2, 0.35, -1.55), ...toCpuFromPch],
    server: [SRV_C.clone().add(V(0, 2.9, 0)), ...[...lanRun].reverse().map((p) => p.clone().setY(p.y + 0.25)), rjPort, at(NIC_C, 0.4), V(NIC_C.x + 0.2, 0.35, -1.55), ...toCpuFromPch],
    usb: [STICK_C.clone().add(V(-0.2, 0.35, 0)), V(IO_C.x - 0.4, 0.6, -4.0), V(-6.55, 0.35, -1.25), ...toCpuFromPch],
    kbd: [at(KBD_C, 0.4), V(-6.2, 0.3, 7.3), V(-8.3, 0.3, 5.4), V(-8.2, 0.4, -1.2), usbPort, V(-6.55, 0.35, -1.25), ...toCpuFromPch],
    gpu: [gpuTop, ...x16, ...viaIo],
    screen: [MON_C.clone().add(V(0, 0.9 + MON_H / 2 + 0.12, 0.05)), monBack, V(-5.6, 0.6, -8.5), V(-8.5, 0.55, -5.2), V(-8.4, 0.7, 2.2), bracket.clone().setY(1.0), gpuTop, ...x16, ...viaIo],
    psu: [PSU_C.clone().add(V(0, 1.9, 0)), V(9.0, 1.5, 3.5), at(ATX_C, 0.7), V(7.6, 0.35, -4.78), V(-3.85, 0.35, -4.78), pchTop, ...dmi, ...viaIo],
    button: [BTN_C.clone().add(V(0, 0.6, 0)), at(FP_C, 0.4), V(-1.55, 0.35, 5.2), V(-0.45, 0.35, 4.4), V(-0.45, 0.35, -2.75), V(-3.4, 0.35, -2.75), pchTop, ...dmi, ...viaIo],
  };
  /** The real route from one part to another: up one chain to where it meets the other, then down it. */
  const route = (a: Loc, b: Loc): THREE.Vector3[] => {
    const A = chain[a];
    const B = chain[b];
    let i = A.length - 1;
    let j = B.length - 1;
    while (i > 0 && j > 0 && A[i - 1] === B[j - 1]) {
      i--;
      j--;
    }
    return [...A.slice(0, i + 1), ...B.slice(0, j).reverse()];
  };
  /** Which board links a route uses (for lighting). */
  const linksOf = (a: Loc, b: Loc): string[] => {
    const uses = (l: Loc): string[] => {
      switch (l) {
        case "flash":
        case "nvram":
          return ["spi", "dmi"];
        case "tpm":
          return ["tpm", "dmi"];
        case "nic":
        case "server":
          return ["lan", "dmi"];
        case "usb":
        case "kbd":
          return ["usb", "dmi"];
        case "pch":
          return ["dmi"];
        case "psu":
          return ["pwr"];
        case "button":
          return ["btn"];
        case "gpu":
        case "screen":
          return ["x16"];
        case "ssd":
          return ["pcie"];
        case "ram":
          return ["bus"];
        default:
          return [];
      }
    };
    const s = new Set([...uses(a), ...uses(b)]);
    if ((a === "psu" || a === "button") && b === "pch") s.delete("dmi");
    return [...s];
  };

  // ---- Enlarged plates: RAM contents and the disk ------------------------------------------------------------
  const plateMat = new THREE.MeshStandardMaterial({ color: stage.dark ? "#1c2742" : "#eef3fc", roughness: 0.9, transparent: true, opacity: 0.9 });
  o.own.push(plateMat);
  const dashMat = M.dashMat;
  const memGroup = new THREE.Group();
  memGroup.userData.part = "mem";
  const diskGroup = new THREE.Group();
  diskGroup.userData.part = "disk";
  scene.add(memGroup, diskGroup);
  skip.push(memGroup, diskGroup);
  const plate = (g: THREE.Group, z: number, d: number) => {
    const p = box(kit, PW, 0.06, d, { mat: plateMat, lineMat: kit.faint });
    p.position.set(PX, PLATE_Y - 0.06, z);
    g.add(p);
  };
  plate(memGroup, MEM_Z, MEM_D);
  plate(diskGroup, DISK_Z, DISK_D);
  // Dashed leaders: the RAM plate to the RAM sticks, the disk plate to the device that holds the disk.
  for (const dz of [-0.4, 0.4]) memGroup.add(polyline([V(PX + PW / 2, PLATE_Y - 0.06, MEM_Z + dz * MEM_D), V(RAM_X[0], 1.6, -0.3 + Math.sign(dz) * RAM_LEN * 0.4)], dashMat));
  const diskAt = sc.disk.device === "usb" ? STICK_C.clone().setY(0.6) : sc.disk.device === "server" ? SRV_C.clone().setY(2.6) : V(SSD_C.x - 1.6, 0.5, SSD_C.z);
  for (const dz of [-0.4, 0.4]) diskGroup.add(polyline([V(PX + PW / 2, PLATE_Y - 0.06, DISK_Z + dz * DISK_D), diskAt.clone().setZ(diskAt.z + dz * 0.6)], dashMat));

  type Tile = { mat: THREE.MeshLambertMaterial; top: THREE.Mesh; obj: THREE.Object3D; key: string };
  const tile = (g: THREE.Group, w: number, d: number, pos: THREE.Vector3): Tile => {
    const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
    const obj = box(kit, w, 0.08, d, { mat });
    obj.position.copy(pos);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, d * 0.86), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.copy(pos).setY(pos.y + 0.09);
    g.add(obj, top);
    return { mat, top, obj, key: "" };
  };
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
  // RAM rows: low addresses at the front (+z), growing toward the back, like a memory map read upward.
  const MAX_ROWS = 9;
  const rowD = (MEM_D - 0.5) / MAX_ROWS;
  const memAt = (i: number) => V(PX, PLATE_Y, MEM_Z + MEM_D / 2 - 0.25 - rowD / 2 - i * rowD);
  const memTiles: Tile[] = Array.from({ length: MAX_ROWS }, (_, i) => tile(memGroup, PW - 0.4, rowD - 0.07, memAt(i)));
  // Disk rows: one per partition (or area), in disk order from the front.
  const parts = sc.disk.parts;
  const dRow = (DISK_D - 0.5) / Math.max(1, parts.length);
  const diskAtRow = (i: number) => V(PX, PLATE_Y, DISK_Z - DISK_D / 2 + 0.25 + dRow / 2 + i * dRow);
  const diskTiles: Tile[] = parts.map((_, i) => tile(diskGroup, PW - 0.4, dRow - 0.08, diskAtRow(i)));

  // ---- Soft lights over the parts that work in a step -----------------------------------------------------------
  const glowAt: Partial<Record<BootPart, THREE.Vector3>> = {
    psu: PSU_C.clone().setY(1.9),
    button: BTN_C.clone().setY(0.6),
    pch: at(PCH_C, 0.8),
    flash: at(FLASH_C, 0.3),
    tpm: at(TPM_C, 0.3),
    gpu: at(GPU_C, 1.0),
    screen: MON_C.clone().add(V(0, 2.0, 0)),
    kbd: at(KBD_C, 0.3),
    nic: at(NIC_C, 0.3),
    usb: STICK_C.clone().setY(0.7),
    server: SRV_C.clone().setY(1.6),
  };
  const glowSize: Partial<Record<BootPart, number>> = { psu: 3.6, screen: 4.2, gpu: 4.6, kbd: 4.2, server: 3.4, pch: 2.4, button: 2.2 };
  const glows = new Map<BootPart, ReturnType<LabStage["partGlow"]>>();
  for (const [id, p] of Object.entries(glowAt) as Array<[BootPart, THREE.Vector3]>) if (shown.has(id)) glows.set(id, stage.partGlow(p, glowSize[id] ?? 1.6));

  let lastKey = "";
  let lastScreen = "";
  const update = () => {
    const { step: s, prevRam, hw, failPart, picked, screenLines, color, layers, flowTag, notReady } = get();
    const fail = !!s.fail;
    const c = fail ? FAIL_COLOR : color;
    const used = new Set<BootPart>(hw.map((h) => (h === "nvram" ? "flash" : h)) as BootPart[]);
    if (failPart) used.add(failPart);

    // ---- CPU die: the core works whenever the CPU runs code; the I/O block when a device talks to it.
    const runs = s.mode !== "off";
    for (const [id, m] of Object.entries(M.blockMats)) {
      const on = runs && used.has("cpu") && (id === "core" || (id === "imc" && used.has("ram")) || (id === "io" && [...used].some((u) => u !== "cpu" && u !== "ram")));
      m.color.set(on ? c : id === "core" && !runs ? "#2a2f3a" : BLOCK_BASE[unitOf(id)]);
      stage.setGlow(m, on, c);
    }
    for (const [id, g] of glows) {
      const on = used.has(id) || picked === id;
      g.target = on ? (id === failPart ? 0.9 : 0.6) : 0;
      g.m.color.set(id === failPart ? FAIL_COLOR : picked === id && !used.has(id) ? "#2563eb" : c);
    }
    M.ssdGlow.target = used.has("ssd") || picked === "ssd" ? 0.7 : 0;
    M.ssdGlow.m.color.set(failPart === "ssd" ? FAIL_COLOR : c);
    M.ramGlow.target = used.has("ram") || picked === "ram" ? 0.6 : 0;
    M.ramGlow.m.color.set(c);

    // ---- Monitor.
    const scr = `${s.screen}|${fail}|${screenLines.join("\n")}`;
    if (scr !== lastScreen) {
      lastScreen = scr;
      drawScreen(mon.canvas, s.screenText ? "text" : s.screen, screenLines, fail);
      mon.tex.needsUpdate = true;
    }

    // ---- RAM plate.
    const ram = s.ram;
    const before = new Set((prevRam ?? []).map((r) => r.id));
    memTiles.forEach((t, i) => {
      if (!ram) {
        t.obj.visible = t.top.visible = i === 0;
        if (i === 0) paint(t, stage.dark ? "#3a4152" : "#d5dae3", notReady.length > 34 ? `${notReady.slice(0, 33)}…` : notReady, "", stage.dark ? "#e2e8f0" : "#1e2a4a");
        stage.setGlow(t.mat, false, c);
        return;
      }
      const r = ram[i];
      t.obj.visible = t.top.visible = !!r;
      if (!r) return;
      const fresh = !before.has(r.id);
      paint(t, KIND_COLOR[r.kind], r.label.length > 30 ? `${r.label.slice(0, 29)}…` : r.label, "", "#ffffff");
      stage.setGlow(t.mat, fresh, c);
    });
    // ---- Disk plate: the partition read in this step glows; a missing or damaged file shows red.
    const fileName = s.file?.name ?? "";
    parts.forEach((p, i) => {
      const t = diskTiles[i];
      const reading = s.file?.part === p.id;
      const bad = reading && (s.file?.missing || fail);
      const sub = reading ? `${bad ? "✗ " : "▶ "}${fileName}` : p.files.slice(0, 2).join("  ");
      paint(t, bad ? FAIL_COLOR : reading ? c : stage.dark ? "#2a3550" : "#dbe3f2", p.label.length > 30 ? `${p.label.slice(0, 29)}…` : p.label, sub.length > 34 ? `${sub.slice(0, 33)}…` : sub, reading || bad ? "#ffffff" : stage.dark ? "#e2e8f0" : "#1e2a4a");
      stage.setGlow(t.mat, reading, bad ? FAIL_COLOR : c);
    });

    // ---- Board links.
    const mv = s.move;
    const litLinks = new Set(mv && layers.flow ? linksOf(mv.from, mv.to) : []);
    litMat.color.set(c);
    M.litLine.color.set(c);
    M.ringLit.color.set(c);
    for (const [id, ms] of Object.entries(links)) for (const m of ms) m.material = litLinks.has(id) ? litMat : traceMat;
    for (const tr of M.busTraces) tr.material = litLinks.has("bus") ? litMat : traceMat;
    for (const tr of M.pcieTraces) tr.material = litLinks.has("pcie") ? litMat : traceMat;
    const cpuInvolved = mv && mv.from !== "psu" && mv.from !== "button";
    for (const r of M.ringParts) r.material = layers.flow && cpuInvolved ? M.ringLit : M.ringMat;

    const busy = stage.busy;
    busy.clear();
    for (const u of used) busy.add(u);
    if (ram && mv?.to === "ram") busy.add("mem");
    if (s.file) busy.add("disk");
    stage.setTrainColor(c);

    const key = `${s.key}|${fileName}`;
    if (key === lastKey) return;
    lastKey = key;
    stage.markStep();
    // ---- The data path of this step.
    let path: THREE.Vector3[] | null = null;
    if (mv) {
      const from = mv.from;
      const to = mv.to;
      const fileRow = s.file ? parts.findIndex((p) => p.id === s.file!.part) : -1;
      const fresh = ram ? ram.findIndex((r) => !before.has(r.id)) : -1;
      const ramSpot = memAt(fresh >= 0 ? fresh : Math.max(0, (ram?.length ?? 1) - 1)).setY(PLATE_Y + 0.25);
      if (from === "ssd" && to === "ram") {
        // DMA: the SSD writes straight into RAM through the root port and the memory controller.
        path = [...(fileRow >= 0 ? [diskAtRow(fileRow).setY(PLATE_Y + 0.25), V(SSD_C.x - 1.6, 1.2, SSD_C.z)] : []), ...M.paths.ssdToRam(ramTop), ramSpot];
      } else {
        const start = fileRow >= 0 && (from === "usb" || from === "server") ? [diskAtRow(fileRow).setY(PLATE_Y + 0.25)] : [];
        path = [...start, ...route(from, to)];
        if (to === "ram") path.push(ramSpot);
      }
    }
    if (!layers.flow) path = null;
    // ---- Follow camera: look at the parts this step uses.
    const pts = [...used].map((u) => stage.anchorOf(u)).filter((p): p is THREE.Vector3 => !!p);
    if (pts.length && pts.length <= 4) {
      const centre = pts.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / pts.length);
      stage.setFocus(centre, pts.length === 1 ? 0.6 : 0.8);
    } else stage.setFocus(stage.wholeView, 1);
    stage.travel(path, flowTag ?? null);
  };

  stage.anchorOf = (id) => {
    switch (id as BootPart) {
      case "psu":
        return PSU_C.clone().add(V(-0.6, 1.6, -1.2));
      case "button":
        return BTN_C.clone().add(V(0.2, 0.4, 0));
      case "pch":
        return at(PCH_C, 0.6).add(V(0.5, 0, 0.4));
      case "flash":
        return at(FLASH_C, 0.1);
      case "tpm":
        return at(TPM_C, 0.1);
      case "battery":
        return at(BAT_C, 0.2);
      case "nic":
        return at(NIC_C, 0.1);
      case "gpu":
        return at(GPU_C, 1.6).add(V(0.8, 0, 0.3));
      case "screen":
        return MON_C.clone().add(V(MON_W / 2 - 0.3, 2.9, 0));
      case "kbd":
        return at(KBD_C, 0.2).add(V(-1.2, 0, 0));
      case "usb":
        return STICK_C.clone().add(V(-0.3, 0.2, 0));
      case "server":
        return SRV_C.clone().add(V(0, 2.4, 0));
      case "cpu":
        return CPU_C.clone().add(V(1.6, DIE_Y + 0.2, -1.6));
      case "ram":
        return M.anchorOf("ram");
      case "ssd":
        return M.anchorOf("ssd");
      case "mem":
        return V(PX - PW / 2 + 0.25, PLATE_Y, MEM_Z - MEM_D / 2 + 0.25);
      case "disk":
        return V(PX - PW / 2 + 0.25, PLATE_Y, DISK_Z + DISK_D / 2 - 0.25);
      default:
        return null;
    }
  };
  stage.bounds = () => {
    const pts = [...M.boardBounds()];
    for (const x of [PX - PW / 2, PX + PW / 2]) for (const z of [MEM_Z - MEM_D / 2, DISK_Z + DISK_D / 2]) pts.push(V(x, PLATE_Y, z));
    pts.push(MON_C.clone().add(V(-MON_W / 2, 0, -0.5)), MON_C.clone().add(V(MON_W / 2, 1.2 + MON_H, 0)), KBD_C.clone().add(V(2.1, 0, 0.7)), KBD_C.clone().add(V(-2.1, 0, 0.7)));
    if (shown.has("psu")) pts.push(PSU_C.clone().add(V(1.35, 1.6, 1.5)));
    if (shown.has("button")) pts.push(BTN_C.clone().add(V(1, 0, 0.5)));
    if (shown.has("server")) pts.push(SRV_C.clone().add(V(0, 2.6, -1.1)));
    return pts;
  };
  stage.finalize(keep, skip);

  return {
    update,
    dispose: () => {
      M.dispose();
      for (const t of [...memTiles, ...diskTiles]) {
        const tm = t.top.material as THREE.MeshBasicMaterial;
        tm.map?.dispose();
        tm.dispose();
        t.mat.dispose();
      }
      for (const x of o.own) x.dispose();
    },
  };
}

