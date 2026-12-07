import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Maximize2, Minus, Plus } from "lucide-react";
import {
  involvedOf,
  type Failure,
  type BootScenario,
  type BootStep,
  type Loc,
  type RegionKind,
} from "@/simulations/boot/engine";
import {
  PALETTES,
  addLights,
  box,
  armoredPcie,
  cable,
  chipsetHeatsink,
  coinCell,
  ddr5Module,
  lgaCpu,
  m2Ssd,
  makeKit,
  motherboard,
  pinHeader,
  polyline,
  powerConnector,
  silk,
} from "./hardware";
import { Mover } from "./motion";
import { useMotionBudget } from "./motionBudget";

/**
 * The boot process on a real machine. 3D: a motherboard with the SPI flash chip (firmware and its
 * NVRAM boot variables), the CMOS battery, the chipset, the CPU, two DDR5 modules, an NVMe SSD and a
 * monitor; above it the SSD's partitions and the RAM's contents are enlarged on two plates. 2D: the
 * same parts as an isometric diagram in three layers (disk and RAM contents above, hardware below).
 * Each step moves one packet along the real path — SPI flash → chipset → CPU, SSD → CPU → RAM,
 * CPU → monitor — the file being read lights up on the disk plate, and RAM fills region by region.
 */
export interface BootLabels {
  flash: string;
  battery: string;
  pch: string;
  cpu: string;
  ram: string;
  ssd: string;
  monitor: string;
  psu: string;
  button: string;
  tpm: string;
  gpu: string;
  kbd: string;
  nic: string;
  usb: string;
  server: string;
  /** Banner for a virtual machine. */
  machine?: string;
  disk: string;
  memory: string;
  notReady: string;
  mode: Record<string, string>;
  priv: Record<string, string>;
  screen: Record<string, string>;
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
const KIND: Record<RegionKind, string> = {
  fw: "#fde68a",
  boot: "#bfdbfe",
  kernel: "#fecaca",
  initrd: "#e9d5ff",
  user: "#bbf7d0",
};

export function BootScene({
  scenario,
  step,
  prev = null,
  picked = null,
  failure,
  onPick,
  flat,
  labels,
}: {
  scenario: BootScenario;
  step: BootStep | null;
  /** The step before, to highlight what this step added to RAM. */
  prev?: BootStep | null;
  /** The part shown in the inspector, and the click handler that selects one. */
  picked?: Loc | null;
  /** The failure introduced, if any (to outline the parts of its follow-up step). */
  failure?: Failure;
  onPick?: (l: Loc | null) => void;
  flat: boolean;
  labels: BootLabels;
}) {
  const host = useRef<HTMLDivElement>(null);
  const budget = useRef(1100);
  budget.current = useMotionBudget();
  const api = useRef<{ zoom: (f: number) => void; reset: () => void } | null>(
    null,
  );
  const latest = useRef({ step, prev, labels, picked, onPick, failure });
  latest.current = { step, prev, labels, picked, onPick, failure };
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
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minZoom = 0.6;
    controls.maxZoom = 4;
    if (flat) {
      controls.enableRotate = false;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    } else {
      controls.maxPolarAngle = 1.4;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
    }
    const grid = new THREE.GridHelper(160, 160, palette.grid, palette.grid);
    grid.position.y = -0.02;
    scene.add(grid);
    addLights(scene);

    const css = (
      html: string,
      at: THREE.Vector3,
      center: [number, number] = [0.5, 0.5],
    ) => {
      const d = document.createElement("div");
      d.className = "leading-tight whitespace-nowrap text-center";
      d.innerHTML = html;
      const o = new CSS2DObject(d);
      o.center.set(...center);
      o.position.copy(at);
      scene.add(o);
      return { d, o };
    };
    const name = (s: string) =>
      `<span style="font-family:var(--font-tech);font-weight:700;font-size:12px;color:var(--ink)">${s}</span>`;
    const small = (s: string, c = "var(--ink-soft)") =>
      `<span style="font-family:var(--font-tech);font-size:11px;color:${c}">${s}</span>`;
    const put = (o: THREE.Object3D, at: THREE.Vector3, scale = 1) => {
      o.position.copy(at);
      o.scale.setScalar(scale);
      scene.add(o);
      return o;
    };
    const line = (
      pts: THREE.Vector3[],
      mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial,
    ) => {
      const l = polyline(pts, mat);
      l.computeLineDistances();
      scene.add(l);
      return l;
    };
    const wire = new THREE.LineBasicMaterial({ color: palette.link });
    const beam = new THREE.LineDashedMaterial({
      color: palette.line,
      dashSize: 0.18,
      gapSize: 0.12,
    });

    // ---- Hardware: every part that takes part in booting ----
    const HW: Record<Loc, THREE.Vector3> = flat
      ? {
          psu: iso(-17, -4),
          flash: iso(-12, -4),
          nvram: iso(-12, -4),
          pch: iso(-7, -4),
          ram: iso(-2, -4),
          cpu: iso(3, -4),
          ssd: iso(8, -4),
          screen: iso(14, -4),
          button: iso(-17, -10),
          tpm: iso(-7, -10),
          gpu: iso(8, -10),
          kbd: iso(14, -10),
          nic: iso(-2, -10),
          usb: iso(3, -10),
          server: iso(-2, -15.5),
        }
      : {
          psu: new THREE.Vector3(-12.6, 1.1, -1.5),
          button: new THREE.Vector3(-12.6, 0.3, 4.2),
          flash: new THREE.Vector3(-6.8, 0.3, 3.4),
          nvram: new THREE.Vector3(-6.8, 0.3, 3.4),
          tpm: new THREE.Vector3(-3.8, 0.3, 4.3),
          pch: new THREE.Vector3(-5.2, 0.3, -0.4),
          ram: new THREE.Vector3(-1.8, 0.3, 0.6),
          cpu: new THREE.Vector3(3.2, 0.3, 0.6),
          ssd: new THREE.Vector3(2.6, 0.3, -3.6),
          gpu: new THREE.Vector3(2.8, 0.6, 3.9),
          screen: new THREE.Vector3(13.4, 2.4, -0.6),
          kbd: new THREE.Vector3(13.4, 0.2, 4.6),
          nic: new THREE.Vector3(-5.6, 0.3, -4.3),
          usb: new THREE.Vector3(-9.7, 0.45, -3.0),
          server: new THREE.Vector3(-13.4, 2.1, -8.4),
        };
    if (!flat) scene.add(motherboard(kit, 18, 11));
    const lift = (v: THREE.Vector3, y: number) => v.clone().setY(flat ? 0 : y);
    const darkMat = new THREE.MeshLambertMaterial({ color: "#0f172a" });
    // The objects that make up each part, so a step can outline the parts it uses.
    const owned = {} as Record<Loc, THREE.Object3D[]>;
    const own = (l: Loc, o: THREE.Object3D) => ((owned[l] ??= []).push(o), o);
    const addOwn = (l: Loc, o: THREE.Object3D) => (scene.add(o), own(l, o));
    // Power supply (outside the board) with its 24-pin cable.
    own(
      "psu",
      put(
        box(kit, 3, 2.2, 4, { mat: kit.plastic }),
        flat ? HW.psu : HW.psu,
        flat ? 0.55 : 1,
      ),
    );
    if (!flat) {
      own(
        "psu",
        put(powerConnector(kit, 12), new THREE.Vector3(-8.3, 0.18, -1.5)),
      );
      addOwn(
        "psu",
        cable(
          kit,
          [
            new THREE.Vector3(-11.1, 0.9, -1.5),
            new THREE.Vector3(-9.8, 0.6, -1.5),
            new THREE.Vector3(-8.3, 0.4, -1.5),
          ],
          0.12,
        ),
      );
    }
    // Power button on the case front panel, wired to the board's front-panel header.
    own(
      "button",
      put(
        box(kit, 0.9, 0.3, 0.9, { mat: kit.chip }),
        lift(HW.button, 0.15),
        flat ? 1.4 : 1,
      ),
    );
    if (!flat) {
      own("button", put(pinHeader(kit, 5), new THREE.Vector3(-8.2, 0.18, 5)));
      addOwn(
        "button",
        cable(
          kit,
          [
            new THREE.Vector3(-12.1, 0.3, 4.2),
            new THREE.Vector3(-10, 0.3, 4.9),
            new THREE.Vector3(-8.2, 0.3, 5),
          ],
          0.05,
        ),
      );
    }
    own(
      "flash",
      put(
        box(kit, 1.1, 0.2, 0.75, { mat: kit.chip }),
        lift(HW.flash, 0.18),
        flat ? 1.6 : 1,
      ),
    );
    const battery = put(
      coinCell(kit),
      flat ? iso(-12, -10) : new THREE.Vector3(-6.8, 0.18, 1.6),
      flat ? 1.4 : 1,
    );
    own(
      "tpm",
      put(
        box(kit, 0.75, 0.16, 0.75, { mat: kit.chip }),
        lift(HW.tpm, 0.18),
        flat ? 1.6 : 1,
      ),
    );
    own("pch", put(chipsetHeatsink(kit), lift(HW.pch, 0.18), flat ? 1.2 : 1));
    own("cpu", put(lgaCpu(kit), lift(HW.cpu, 0.18), flat ? 0.9 : 1));
    for (const dx of flat ? [0] : [-0.35, 0.35])
      own(
        "ram",
        put(
          ddr5Module(kit, 4.6),
          lift(HW.ram, 0.18).add(new THREE.Vector3(dx, 0, 0)),
          flat ? 0.8 : 1,
        ),
      );
    own("ssd", put(m2Ssd(kit, 4), lift(HW.ssd, 0.18), flat ? 1.1 : 1));
    // Graphics card in the PCIe x16 slot.
    if (!flat) put(armoredPcie(kit, 7), new THREE.Vector3(2.8, 0.18, 3.9));
    own(
      "gpu",
      put(
        box(kit, 7, 0.5, 1.3, { mat: kit.chip }),
        flat ? HW.gpu : HW.gpu.clone().setY(0.55),
        flat ? 0.55 : 1,
      ),
    );
    // Onboard network controller and its RJ45 jack on the rear I/O panel.
    own(
      "nic",
      put(
        box(kit, 0.8, 0.15, 0.8, { mat: kit.chip }),
        lift(HW.nic, 0.18),
        flat ? 1.6 : 1,
      ),
    );
    if (!flat)
      own(
        "nic",
        put(
          box(kit, 0.9, 0.7, 0.8, { mat: kit.chip }),
          new THREE.Vector3(-8.3, 0.53, -4.3),
        ),
      );
    // USB stick in a rear USB port (only for the USB boot path).
    const hasUsb = !!scenario.extra?.includes("usb");
    const hasServer = !!scenario.extra?.includes("server");
    if (hasUsb) {
      if (!flat)
        put(
          box(kit, 0.7, 0.4, 0.5, { mat: kit.chip }),
          new THREE.Vector3(-8.4, 0.38, -3.0),
        );
      own(
        "usb",
        put(
          box(kit, 1.6, 0.25, 0.6, { mat: kit.plastic }),
          lift(HW.usb, 0.45),
          flat ? 1.5 : 1,
        ),
      );
    }
    // The PXE server on the network (DHCP + TFTP + NFS), cabled to the RJ45 jack.
    if (hasServer) {
      own(
        "server",
        put(
          box(kit, 2.4, 4.2, 3.2, { mat: kit.plastic }),
          HW.server,
          flat ? 0.6 : 1,
        ),
      );
      if (!flat)
        addOwn(
          "server",
          cable(
            kit,
            [
              new THREE.Vector3(-8.8, 0.55, -4.3),
              new THREE.Vector3(-10.5, 0.4, -6),
              new THREE.Vector3(-12.2, 0.8, -7.2),
            ],
            0.06,
          ),
        );
    }
    // Keyboard (USB, into the chipset's USB controller).
    own(
      "kbd",
      put(
        box(kit, 5, 0.25, 1.8, { mat: kit.plastic }),
        lift(HW.kbd, 0.12),
        flat ? 0.7 : 1,
      ),
    );
    if (!flat) {
      for (const [t, x, z] of [
        ["SPI FLASH", -6.8, 4.3],
        ["TPM", -3.8, 5.0],
      ] as const) {
        const sk = silk(kit, t, 0.3);
        sk.position.set(x, 0.2, z);
        scene.add(sk);
      }
    }
    // Monitor.
    const monitor = flat
      ? box(kit, 4.2, 0.25, 2.8, { mat: darkMat })
      : box(kit, 6, 3.8, 0.25, { mat: darkMat });
    own("screen", put(monitor, HW.screen));
    if (!flat) {
      put(
        box(kit, 0.5, 0.5, 0.5, { mat: kit.chip }),
        new THREE.Vector3(13.4, 0.25, -0.6),
      );
      put(
        box(kit, 2.4, 0.08, 1.6, { mat: kit.chip }),
        new THREE.Vector3(13.4, 0.04, -0.3),
      );
    }
    const screenTag = css(
      "",
      flat
        ? iso(14, -1.3)
        : HW.screen.clone().add(new THREE.Vector3(0, 0.3, 0.3)),
    );
    // Wiring: power, SPI, DMI, memory channel, PCIe to the SSD and the GPU, TPM, USB keyboard, display cable.
    const wy = flat ? 0.05 : 0.2;
    const W = (pts: THREE.Vector3[]) =>
      line(
        pts.map((v) => lift(v, wy)),
        wire,
      );
    const links = {
      power: W(
        flat ? [HW.psu, HW.pch] : [new THREE.Vector3(-8.3, 0, -1.5), HW.pch],
      ),
      button: W(
        flat
          ? [HW.button, HW.pch]
          : [
              new THREE.Vector3(-8.2, 0, 5),
              new THREE.Vector3(-5.2, 0, 2),
              HW.pch,
            ],
      ),
      spi: W([HW.flash, HW.pch]),
      tpm: W(
        flat
          ? [HW.tpm, HW.pch]
          : [HW.tpm, new THREE.Vector3(-3.8, 0, 1.2), HW.pch],
      ),
      dmi: W([HW.pch, HW.cpu]),
      mem: W([HW.cpu, HW.ram]),
      pcie: W([HW.cpu, HW.ssd]),
      gpu: W(
        flat ? [HW.cpu, HW.gpu] : [HW.cpu, new THREE.Vector3(3.2, 0, 3.2)],
      ),
      usb: W(
        flat
          ? [HW.kbd, iso(14, -12.5), iso(-7, -12.5), HW.pch]
          : [
              HW.kbd,
              new THREE.Vector3(9, 0, 4.6),
              new THREE.Vector3(9, 0, -5),
              new THREE.Vector3(-5.2, 0, -5),
              HW.pch,
            ],
      ),
      nicLink: W(
        flat
          ? [HW.nic, HW.pch]
          : [HW.nic, new THREE.Vector3(-5.6, 0, -1.6), HW.pch],
      ),
      usbStick: W(
        flat
          ? [HW.usb, iso(3, -7.5), iso(-7, -7.5), HW.pch]
          : [
              new THREE.Vector3(-8.4, 0, -3.0),
              new THREE.Vector3(-6.4, 0, -3.0),
              HW.pch,
            ],
      ),
      net: line(
        flat
          ? [lift(HW.nic, 0.05), lift(HW.server, 0.05)]
          : [
              new THREE.Vector3(-8.3, 0.25, -4.3),
              new THREE.Vector3(-8.3, 0.25, -4.3),
            ],
        new THREE.LineDashedMaterial({
          color: palette.link,
          dashSize: 0.3,
          gapSize: 0.2,
        }),
      ),
      dp: W(
        flat
          ? [HW.gpu, HW.screen]
          : [
              new THREE.Vector3(6.3, 0, 3.9),
              new THREE.Vector3(9.5, 0, 2.5),
              new THREE.Vector3(13.4, 0, -0.6),
            ],
      ),
    };
    links.net.visible = hasServer;
    links.usbStick.visible = hasUsb;
    // A ring under each part lights up when the step uses that part.
    const rings = {} as Record<Loc, THREE.Mesh>;
    const ringR: Partial<Record<Loc, number>> = {
      gpu: 2.3,
      kbd: 2.1,
      psu: 1.9,
      screen: 2.3,
    };
    for (const l of Object.keys(HW) as Loc[]) {
      if (l === "nvram" || !flat || !owned[l]) continue;
      const r = ringR[l] ?? 1.6;
      const m = new THREE.Mesh(
        new THREE.RingGeometry(r, r + (flat ? 0.18 : 0.12), 48),
        new THREE.MeshBasicMaterial({
          color: palette.accent,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.copy(HW[l]).setY(flat ? 0.03 : 0.2);
      if (
        !flat &&
        (l === "psu" || l === "button" || l === "kbd" || l === "screen")
      )
        m.position.y = 0.03;
      m.visible = false;
      scene.add(m);
      rings[l] = m;
    }
    const tagAt = (loc: Loc, dz = 0) =>
      flat
        ? HW[loc].clone().add(new THREE.Vector3(2.2, 0, 2.2))
        : HW[loc].clone().add(new THREE.Vector3(0, 0.4, 2.3 + dz));
    css(name(L.psu), flat ? tagAt("psu") : new THREE.Vector3(-12.6, 2.6, -1.5));
    css(
      name(L.button),
      flat ? tagAt("button") : new THREE.Vector3(-12.6, 0.4, 5.3),
    );
    css(`${name(L.flash)}<br/>${small("UEFI · NVRAM")}`, tagAt("flash", -1.1));
    css(
      name(L.battery),
      flat
        ? iso(-12, -10).add(new THREE.Vector3(1.6, 0, 1.6))
        : new THREE.Vector3(-8.4, 0.4, 1.6),
    );
    css(name(L.tpm), flat ? tagAt("tpm") : new THREE.Vector3(-3.8, 0.4, 5.6));
    css(
      name(L.pch),
      flat
        ? tagAt("pch")
        : HW.pch.clone().add(new THREE.Vector3(1.9, 0.4, 1.9)),
    );
    const cpuTag = css(
      "",
      flat
        ? tagAt("cpu")
        : HW.cpu.clone().add(new THREE.Vector3(3.4, 0.4, 0.6)),
    );
    cpuTag.o.center.set(flat ? 0.5 : 0, 0.5);
    cpuTag.d.style.textAlign = flat ? "center" : "left";
    css(
      name(L.ram),
      flat
        ? tagAt("ram")
        : HW.ram.clone().add(new THREE.Vector3(-1.6, 0.4, 3.0)),
    );
    css(name(L.ssd), tagAt("ssd", -0.8));
    css(name(L.gpu), flat ? tagAt("gpu") : new THREE.Vector3(2.8, 0.9, 5.2));
    css(name(L.kbd), flat ? tagAt("kbd") : new THREE.Vector3(13.4, 0.4, 6.1));
    css(name(L.nic), flat ? tagAt("nic") : new THREE.Vector3(-5.6, 0.4, -3.2));
    if (hasUsb)
      css(
        name(L.usb),
        flat ? tagAt("usb") : new THREE.Vector3(-10.4, 0.6, -2.2),
      );
    if (hasServer)
      css(
        `${name(L.server)}<br/>${small("DHCP · TFTP · NFS")}`,
        flat ? tagAt("server") : new THREE.Vector3(-13.4, 4.7, -8.4),
      );
    if (L.machine)
      css(
        `<span style="font-family:var(--font-tech);font-size:11px;font-weight:700;color:#7c3aed">${L.machine}</span>`,
        flat ? iso(-19, -2.2) : new THREE.Vector3(-9, 0.4, -6.4),
        [0, 0.5],
      );
    css(
      name(L.monitor),
      flat ? tagAt("screen") : new THREE.Vector3(13.4, 0.3, 1.2),
    );
    if (flat)
      css(
        `<span style="font-family:var(--font-tech);font-size:10.5px;font-weight:700;letter-spacing:.14em;color:var(--ink-soft)">HARDWARE</span>`,
        iso(-19, -0.8),
        [0, 0.5],
      );

    // Parts this machine does not have (a virtual machine has no power supply, button, TPM chip or
    // CMOS battery): hide their models, labels and wires.
    const hidden = new Set<Loc>(scenario.hide ?? []);
    if (hidden.size) {
      const gone = (l: Loc) => hidden.has(l);
      (Object.keys(owned) as Loc[]).forEach(
        (l) => gone(l) && owned[l].forEach((o) => (o.visible = false)),
      );
      if (gone("psu")) battery.visible = false;
      const texts = new Set([
        ...[...hidden].map((l) => (L as unknown as Record<string, string>)[l]),
        ...(gone("psu") ? [L.battery] : []),
      ]);
      scene.traverse((o) => {
        if (o instanceof CSS2DObject && texts.has(o.element.textContent ?? ""))
          o.visible = false;
      });
      if (gone("psu")) links.power.visible = false;
      if (gone("button")) links.button.visible = false;
      if (gone("tpm")) links.tpm.visible = false;
    }

    // ---- Plates: disk partitions and RAM contents ----
    const parts = scenario.disk.parts;
    const device: Loc = scenario.disk.device ?? "ssd";
    // Positions of a partition row / RAM region row.
    const PY = 6;
    const PSTEP = flat
      ? Math.max(...parts.map((p) => p.files.length)) >= 4
        ? 5.2
        : 4.3
      : 2.7;
    // Top row of the 2D storage plate: high enough that the last partition stays above the hardware.
    const PTOP = Math.max(14, 3.4 + (parts.length - 1) * PSTEP);
    const RSTEP = flat ? 1.3 : 1.05;
    const partAt = (k: number) =>
      flat
        ? iso(9, PTOP - k * PSTEP)
        : new THREE.Vector3(6.5, PY + 0.1, -13.2 + k * PSTEP);
    const regionAt = (k: number) =>
      flat
        ? iso(-9.5, 3.4 + k * RSTEP)
        : new THREE.Vector3(-5.5, PY + 0.1, -4.9 - k * RSTEP);
    const RAM_ROWS = 9;
    if (flat) {
      const frame = (
        r0: number,
        r1: number,
        u0: number,
        u1: number,
        c: string,
      ) =>
        line(
          [
            iso(r0, u0, 0.02),
            iso(r1, u0, 0.02),
            iso(r1, u1, 0.02),
            iso(r0, u1, 0.02),
            iso(r0, u0, 0.02),
          ],
          new THREE.LineDashedMaterial({
            color: c,
            dashSize: 0.4,
            gapSize: 0.25,
          }),
        );
      frame(
        1,
        17,
        PTOP - (parts.length - 1) * PSTEP - 1.7,
        PTOP + 1.7,
        "#2563eb",
      );
      frame(-17, -2, 2.4, 3.4 + RAM_ROWS * RSTEP, "#16a34a");
      css(
        `<span style="font-family:var(--font-tech);font-size:10.5px;font-weight:700;letter-spacing:.14em;color:var(--ink-soft)">${L.disk.toUpperCase()} · ${scenario.disk.scheme}</span>`,
        iso(1.4, PTOP + 2.4),
        [0, 0.5],
      );
      css(
        `<span style="font-family:var(--font-tech);font-size:10.5px;font-weight:700;letter-spacing:.14em;color:var(--ink-soft)">${L.memory.toUpperCase()}</span>`,
        iso(-16.6, 4 + RAM_ROWS * RSTEP),
        [0, 0.5],
      );
      line(
        [
          lift(HW[device], 0.05),
          iso(8, PTOP - (parts.length - 1) * PSTEP - 1.7, 0.05),
        ],
        beam,
      );
      line([lift(HW.ram, 0.05), iso(-5, 2.4, 0.05)], beam);
    } else {
      const plate = (
        x: number,
        z: number,
        w: number,
        d: number,
        c: string,
        title: string,
        from: THREE.Vector3,
      ) => {
        const p = box(kit, w, 0.12, d, {
          mat: new THREE.MeshLambertMaterial({ color: c }),
        });
        p.position.set(x, PY, z);
        scene.add(p);
        css(
          `<span style="font-family:var(--font-tech);font-size:10.5px;font-weight:700;letter-spacing:.1em;color:var(--ink-soft)">${title.toUpperCase()}</span>`,
          new THREE.Vector3(x - w / 2, PY + 0.2, z - d / 2 - 0.7),
          [0, 0.5],
        );
        for (const [cx, cz] of [
          [x - w / 2, z + d / 2],
          [x + w / 2, z + d / 2],
        ])
          line([from.clone().setY(1), new THREE.Vector3(cx, PY, cz)], beam);
      };
      plate(
        6.5,
        -13.2 + ((parts.length - 1) * PSTEP) / 2,
        11,
        PSTEP * parts.length + 1.2,
        "#1e3a8a",
        `${L.disk} · ${scenario.disk.scheme}`,
        HW[device],
      );
      plate(
        -5.5,
        -4.9 - ((RAM_ROWS - 1) * RSTEP) / 2,
        8.6,
        RAM_ROWS * RSTEP + 1.2,
        "#166534",
        L.memory,
        HW.ram,
      );
    }
    const partTags = parts.map((p, k) => {
      const at = partAt(k);
      const slab = box(
        kit,
        flat ? 14 : 10,
        0.18,
        flat ? PSTEP * 1.732 * 0.82 : 2.3,
        { mat: new THREE.MeshLambertMaterial({ color: "#eef2ff" }) },
      );
      slab.position.copy(at);
      if (flat) slab.rotation.y = Math.PI / 4;
      scene.add(slab);
      const tg = css(
        "",
        flat
          ? iso(4.2, PTOP - k * PSTEP + (PSTEP * 0.82) / 2 - 0.25, 0.3)
          : at.clone().add(new THREE.Vector3(-4.8, 0.2, -0.95)),
        [0, 0],
      );
      tg.d.style.textAlign = "left";
      return { p, at, tg, slab };
    });
    const regions = Array.from({ length: RAM_ROWS }, (_, k) => {
      const at = regionAt(k);
      const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
      const b = box(
        kit,
        flat ? 11 : 7.6,
        0.16,
        flat ? RSTEP * 1.732 * 0.78 : 0.85,
        { mat },
      );
      b.position.copy(at);
      if (flat) b.rotation.y = Math.PI / 4;
      b.visible = false;
      scene.add(b);
      const tg = css("", at.clone().setY(at.y + 0.3));
      return { b, mat, tg };
    });
    const ramMsg = css("", regionAt(2).setY(regionAt(2).y + 0.3));

    // ---- Packet ----
    const packet = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.26, 0.5),
      new THREE.MeshBasicMaterial({ color: palette.accent }),
    );
    packet.visible = false;
    scene.add(packet);
    const ptag = css("", new THREE.Vector3(), [0.5, 1.6]);
    const mover = new Mover<null>();
    const hot = new THREE.LineBasicMaterial({ color: palette.accent });
    const hotFail = new THREE.LineBasicMaterial({ color: "#dc2626" });
    const py = flat ? 0.6 : 1.2;
    const via = (a: Loc, b: Loc): THREE.Vector3[] => {
      const P = (l: Loc) => lift(HW[l], py);
      if ((a === "flash" || a === "nvram") && b === "cpu")
        return [P("flash"), P("pch"), P("cpu")];
      if (a === "flash" && b === "ram")
        return [P("flash"), P("pch"), P("cpu"), P("ram")];
      if (a === "ssd" && b === "ram") return [P("ssd"), P("cpu"), P("ram")];
      if (a === "usb" && b === "ram")
        return [P("usb"), P("pch"), P("cpu"), P("ram")];
      if (a === "cpu" && b === "usb") return [P("cpu"), P("pch"), P("usb")];
      if (a === "server" && b === "ram")
        return [P("server"), P("nic"), P("pch"), P("cpu"), P("ram")];
      if (a === "cpu" && b === "nic") return [P("cpu"), P("pch"), P("nic")];
      if (a === "kbd" && b === "cpu") return [P("kbd"), P("pch"), P("cpu")];
      if (a === "cpu" && b === "screen")
        return flat
          ? [P("cpu"), P("gpu"), lift(HW.screen, py)]
          : [
              P("cpu"),
              new THREE.Vector3(3.2, 1.2, 3.9),
              new THREE.Vector3(6.3, 1.2, 3.9),
              new THREE.Vector3(9.5, 1.2, 2.5),
              HW.screen.clone(),
            ];
      if (a === "psu" && b === "pch")
        return flat
          ? [P("button"), P("psu"), P("pch")]
          : [
              lift(HW.button, 1),
              new THREE.Vector3(-8.2, 1, 5),
              lift(HW.psu, 2.4),
              new THREE.Vector3(-8.3, 1, -1.5),
              P("pch"),
            ];
      return [P(a), P(b)];
    };

    let lastKey = "";
    const update = () => {
      const { step: s, prev: before, labels: Lb, picked: pk } = latest.current;
      const key = JSON.stringify([s, pk]);
      if (key === lastKey) return;
      lastKey = key;
      cpuTag.d.innerHTML = `${name(Lb.cpu)}<br/>${small(s && s.mode !== "off" ? `${s.run}` : Lb.mode.off, s && s.mode !== "off" ? palette.accent : undefined)}<br/>${s && s.mode !== "off" ? small(`${Lb.mode[s.mode]} · ${Lb.priv[s.priv]}`) : ""}`;
      const scr = s?.screenText ?? (s?.screen ? Lb.screen[s.screen] : "");
      const scrColor = s?.fail
        ? flat
          ? "#dc2626"
          : "#fca5a5"
        : flat
          ? "var(--ink)"
          : "#e2e8f0";
      screenTag.d.innerHTML = scr
        ? `<div style="font-family:var(--font-tech);font-size:${flat ? 11 : 10.5}px;color:${scrColor};text-align:center;white-space:pre-line">${scr.replace(/</g, "&lt;")}</div>`
        : "";
      // Disk plate.
      partTags.forEach(({ p, tg, slab }) => {
        const active = s?.file?.part === p.id;
        (slab.userData.edges as THREE.LineSegments).material = active
          ? hot
          : kit.line;
        const files = flat
          ? p.files
          : p.files.filter((f) => f === s?.file?.name);
        tg.d.innerHTML = `<div style="font-family:var(--font-tech);font-size:11.5px;font-weight:700;color:#0f172a">${p.label}</div>${files.map((f) => `<div style="font-family:var(--font-tech);font-size:11px;${s?.file?.name === f ? (s.file.missing ? "color:#dc2626;font-weight:700;text-decoration:line-through" : `color:${palette.accent};font-weight:700`) : "color:#475569"}">${s?.file?.name === f ? (s.file.missing ? "✗ " : "▶ ") : ""}${f}</div>`).join("")}`;
      });
      // RAM plate.
      const ram = s?.ram ?? null;
      ramMsg.d.innerHTML = ram
        ? ""
        : small(s && s.mode !== "off" ? Lb.notReady : "", "#475569");
      const fresh = new Set(
        (ram ?? [])
          .filter((r) => !(before?.ram ?? []).some((q) => q.id === r.id))
          .map((r) => r.id),
      );
      regions.forEach((rg, k) => {
        const r = ram?.[k];
        rg.b.visible = !!r;
        (rg.b.userData.edges as THREE.LineSegments).material =
          r && fresh.has(r.id) ? hot : kit.line;
        if (r) rg.mat.color.set(KIND[r.kind]);
        rg.tg.d.innerHTML = r
          ? `<span style="font-family:var(--font-tech);font-size:11px;font-weight:700;color:#0f172a">${r.label}</span>`
          : "";
      });
      // Every part this step uses.
      const inv = s ? involvedOf(s, latest.current.failure) : undefined;
      (Object.keys(rings) as Loc[]).forEach(
        (l) => (rings[l].visible = !!inv?.hw.includes(l)),
      );
      (Object.keys(owned) as Loc[]).forEach((l) => {
        const on =
          !!inv?.hw.includes(l) ||
          (l === "flash" && !!inv?.hw.includes("nvram"));
        owned[l].forEach((o) =>
          o.traverse((c) => {
            if (!(c instanceof THREE.LineSegments)) return;
            c.userData.base ??= c.material;
            c.material = on ? (s?.fail ? hotFail : hot) : c.userData.base;
          }),
        );
      });
      // Links and packet.
      Object.values(links).forEach((l) => (l.material = wire));
      const m = s?.move;
      if (!m) {
        mover.go([], 0);
        packet.visible = false;
        ptag.d.innerHTML = "";
        return;
      }
      let path = via(m.from, m.to);
      if (m.from === device && s?.file) {
        const k = parts.findIndex((p) => p.id === s.file!.part);
        if (k >= 0)
          path = [
            partAt(k).setY(flat ? py : PY + 0.5),
            ...(flat ? [] : [HW[device].clone().setY(PY - 1)]),
            ...path,
          ];
      }
      if (m.to === "ram" && ram && ram.length) {
        const top = regionAt(ram.length - 1);
        path = [
          ...path,
          ...(flat ? [] : [HW.ram.clone().setY(PY - 1)]),
          top.setY(flat ? py : PY + 0.5),
        ];
      }
      mover.go([{ path, data: null }], budget.current * 1.2);
      packet.visible = true;
      ptag.d.innerHTML = `<b style="font-family:var(--font-tech);font-size:11px;color:var(--ink);background:var(--panel);padding:0 3px">${m.label}</b>`;
      const pair = [m.from, m.to].sort().join("-");
      if (pair.includes("flash") || pair.includes("nvram")) {
        links.spi.material = hot;
        links.dmi.material = hot;
      }
      if (pair.includes("ram")) links.mem.material = hot;
      if (pair.includes("ssd")) links.pcie.material = hot;
      if (pair.includes("screen")) {
        links.gpu.material = hot;
        links.dp.material = hot;
      }
      if (pair.includes("psu")) {
        links.power.material = hot;
        links.button.material = hot;
      }
      if (inv?.hw.includes("tpm")) links.tpm.material = hot;
      if (inv?.hw.includes("kbd")) links.usb.material = hot;
      if (pair.includes("usb")) links.usbStick.material = hot;
      if (pair.includes("server") || pair.includes("nic")) {
        links.nicLink.material = hot;
        links.net.material = hot;
      }
    };

    // ---- Camera ----
    const FIT = flat
      ? [
          iso(-19, PTOP + 3),
          iso(18, PTOP + 3),
          iso(18, hasServer ? -18 : -14.5),
          iso(-19, hasServer ? -18 : -14.5),
        ]
      : [
          new THREE.Vector3(-14.5, 0, 6),
          new THREE.Vector3(-14.5, 3, -4),
          new THREE.Vector3(16.5, 0, 7),
          new THREE.Vector3(16, 5, -2),
          new THREE.Vector3(-10, PY, -15.5),
          new THREE.Vector3(12.5, PY, -15.5),
          new THREE.Vector3(-10, PY, -3.5),
          ...(hasServer
            ? [
                new THREE.Vector3(-15, 4.8, -10.5),
                new THREE.Vector3(-15, 0, -7),
              ]
            : []),
        ];
    const HOME = flat
      ? new THREE.Vector3(30, 30, 30)
      : new THREE.Vector3(12, 30, 34);
    const TARGET = flat
      ? new THREE.Vector3(0, 0, 0)
      : new THREE.Vector3(1, 2, -4);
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
    // ---- Picking: a click (not a drag) on a part opens it in the inspector ----
    const selRing = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.12, 48),
      new THREE.MeshBasicMaterial({ color: "#f59e0b", side: THREE.DoubleSide }),
    );
    selRing.rotation.x = -Math.PI / 2;
    selRing.visible = false;
    scene.add(selRing);
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)
        return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      );
      const all = (Object.keys(owned) as Loc[]).flatMap((l) =>
        owned[l].filter((o) => o.visible).map((o) => ({ l, o })),
      );
      const hit = ray.intersectObjects(
        all.map((x) => x.o),
        true,
      )[0];
      const inside = (
        o: THREE.Object3D | null,
        root: THREE.Object3D,
      ): boolean => (o ? o === root || inside(o.parent, root) : false);
      const who = hit ? all.find((x) => inside(hit.object, x.o)) : undefined;
      latest.current.onPick?.(who ? who.l : null);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    const showPick = () => {
      const pk = latest.current.picked;
      selRing.visible = !!pk && !!owned[pk];
      if (pk && owned[pk]) {
        const b = new THREE.Box3();
        owned[pk].forEach((o) => b.expandByObject(o));
        const c = b.getCenter(new THREE.Vector3());
        const sz = b.getSize(new THREE.Vector3());
        selRing.position.set(
          c.x,
          flat ? 0.04 : Math.max(0.21, b.min.y + 0.02),
          c.z,
        );
        selRing.scale.setScalar(Math.max(0.9, Math.max(sz.x, sz.z) * 0.62));
      }
    };
    const loop = () => {
      showPick();
      raf = requestAnimationFrame(loop);
      if (size !== `${el.clientWidth}x${el.clientHeight}`) resize();
      controls.update();
      update();
      if (mover.active) {
        const leg = mover.tick(performance.now());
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
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
      renderer.dispose();
      el.removeChild(renderer.domElement);
      el.removeChild(labelRenderer.domElement);
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, scenario.id, flat]);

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
