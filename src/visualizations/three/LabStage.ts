import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PALETTES } from './hardware';
import { addRealLights, makeRealKit, type RealKit } from './realHardware';
import { Mover, smoothK } from './motion';
import { balanceSides, columnCapacity, layoutCallouts } from '../sheet/calloutLayout';
import { mergeStatic } from './mergeStatic';

/**
 * The shared 3D stage of every lab (the testit3d-style machine view).
 *
 * A lab scene only builds its own parts, says where its labels point (`anchorOf`), what the whole
 * machine covers (`bounds`), and, on each engine step, what lights up and what travels. Everything
 * else is here, the same in every lab:
 *
 * - renderer, studio lights, shadows drawn once per step, WebGL context loss and restore;
 * - the camera that frames the machine between the two label columns and below the panel drawn
 *   over the top, a follow camera that glides to the part the step uses, the opening shot;
 * - numbered callouts outside the model with leader lines, never on top of each other;
 * - a train of glowing dots that carries a value tag along a path (one Mover, the engine's step);
 * - parts that glow while in use, fading in and out;
 * - hover cards: what the part under the pointer is, and whether it works in this step;
 * - static parts merged into a few draw calls (mergeStatic) so it runs on laptop graphics.
 *
 * Nothing here decides what happens: the lab passes the engine's step in, the stage only draws it.
 */

export interface StageCallout {
  id: string;
  n: number;
  label: string;
}

export interface StagePartInfo {
  names: Partial<Record<string, string>>;
  about: Partial<Record<string, string>>;
  busy: string;
  idle: string;
}

export interface StageLayers {
  labels: boolean;
  flow: boolean;
  orbit: boolean;
  follow?: boolean;
}

/** What the stage reads every frame from the React side. */
export interface StageInputs {
  callouts: StageCallout[];
  layers: StageLayers;
  compact: boolean;
  topInset?: number;
  bottomInset?: number;
  freeze?: number;
  partInfo?: StagePartInfo;
  /** Milliseconds one step may take on screen (MotionBudget). */
  budget: number;
}

export interface StageDom {
  host: HTMLDivElement;
  overlay: SVGSVGElement | null;
  labels: HTMLDivElement | null;
  tag: HTMLDivElement | null;
  hover: HTMLDivElement | null;
}

export interface StageCamera {
  /** Field of view in degrees. */
  fov: number;
  near: number;
  home: THREE.Vector3;
  target: THREE.Vector3;
}

export interface StageConfig {
  dark: boolean;
  /** 2D plan: the same scene from straight above, nearly without perspective. */
  flat: boolean;
  camera: StageCamera;
  /** Play the opening camera shot (first open only, never for screenshots). */
  intro: boolean;
  /** Called when the browser gives a lost WebGL context back: the view should rebuild. */
  onContextRestored: () => void;
}

/** Passed to the lab's per-frame hook. `prog` is how far through the current step we are. */
export interface StageFrame {
  now: number;
  dt: number;
  frozen: boolean;
  prog: number;
  ease: number;
}

export type TravelLeg = { path: THREE.Vector3[]; data: 'out' | 'back' };

/** Height in px kept free along the bottom of the view for the zoom buttons. */
const BOTTOM_BAR = 40;
const TRAIN = 12;
const INTRO_MS = 2200;

export class LabStage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  /** Realistic materials (board, chips, gold, copper…) for this theme. */
  readonly rk: RealKit;
  readonly palette: (typeof PALETTES)['light'];
  readonly flat: boolean;
  readonly dark: boolean;

  // ---- Hooks the lab scene sets -------------------------------------------------------------------
  /** Where the leader line of a callout ends. */
  anchorOf: (id: string) => THREE.Vector3 | null = () => null;
  /** Points that together cover the whole machine (used to fit the camera and place the labels). */
  bounds: () => THREE.Vector3[] = () => [];
  /** Lab animation for one frame (entries sliding, frames filling…). */
  onFrame: ((f: StageFrame) => void) | null = null;
  /** Parts that work in the current step (for the hover card). Fill it in the lab's update. */
  readonly busy = new Set<string>();

  private readonly get: () => StageInputs;
  private readonly dom: StageDom;
  private readonly home: THREE.Vector3;
  private readonly target: THREE.Vector3;
  private readonly disposers: Array<() => void> = [];
  private w = 1;
  private h = 1;
  private raf = 0;
  private lastFrame = 0;
  private lastPick = 0;
  private lastCallouts = '';
  private stepSerial = 0;
  private stepAt = performance.now();
  private fitLater = false;
  private userMoved = false;
  /** Set after the first fit: later fits glide instead of jumping. */
  private fittedOnce = false;
  private introT0 = -1;
  private labelW = 150;
  /** Width of each label (by callout id), and of each label column as last laid out. */
  private readonly labelWidths = new Map<string, number>();
  private sideW: { l: number; r: number } | null = null;
  private lastTop = 0;
  private lastBottom = 0;
  private lastLabels = true;
  private tagBand = { l: 0, r: 1e9 };
  private readonly fitted = { target: new THREE.Vector3(), center: new THREE.Vector3(), offset: new THREE.Vector3(), dist: 30, dir: new THREE.Vector3(0, 1, 0) };
  private readonly focus = { point: new THREE.Vector3(), zoom: 1 };
  private readonly ro: ResizeObserver;

  // ---- Travelling dots -------------------------------------------------------------------------
  private readonly mover = new Mover<'out' | 'back'>();
  private readonly dotGeo = new THREE.SphereGeometry(1, 18, 12);
  private readonly dots: Array<{ d: THREE.Mesh; mat: THREE.MeshBasicMaterial }>;
  private readonly haloMat: THREE.SpriteMaterial;
  private readonly halo: THREE.Sprite;
  private readonly glowTex: THREE.CanvasTexture;
  private tagText = { out: '', back: '' };

  // ---- Glows ------------------------------------------------------------------------------------
  private readonly glowing: Array<{ mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial; target: number }> = [];
  private readonly sprites: Array<{ m: THREE.SpriteMaterial; target: number; sp: THREE.Sprite }> = [];

  // ---- Hover ------------------------------------------------------------------------------------
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private pointerIn = false;
  private pointerXY = { x: 0, y: 0 };
  private pickDirty = false;

  constructor(dom: StageDom, config: StageConfig, get: () => StageInputs) {
    this.dom = dom;
    this.get = get;
    this.dark = config.dark;
    // Development only: lets the screenshot probe read the camera (never in the built site).
    if (import.meta.env.DEV) (window as unknown as { __osvlStage?: LabStage }).__osvlStage = this;
    this.flat = config.flat;
    this.palette = PALETTES[config.dark ? 'dark' : 'light'];
    this.rk = makeRealKit(config.dark);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(this.palette.bg, 0);
    dom.host.prepend(renderer.domElement);
    Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    // If the browser drops the context anyway (GPU reset, too many tabs), ask for it back and rebuild.
    const onLost = (e: Event) => e.preventDefault();
    const onRestored = () => config.onContextRestored();
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);
    this.disposers.push(() => {
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
    });
    this.disposers.push(addRealLights(this.scene, renderer));
    // The parts do not move, so the shadows are drawn once per step, not on every frame.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    // Camera. The plan uses a narrow lens from far away (almost no perspective) and a near plane
    // well away, so the board's thin printed layers never flicker.
    this.home = config.camera.home.clone();
    this.target = config.camera.target.clone();
    this.camera = new THREE.PerspectiveCamera(config.camera.fov, 1, config.camera.near, 2000);
    this.camera.position.copy(this.home);
    const controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls = controls;
    controls.target.copy(this.target);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 10;
    controls.maxDistance = 60;
    controls.enableRotate = !config.flat;
    controls.update();
    controls.addEventListener('start', () => {
      this.userMoved = true;
      this.introT0 = -1;
    });
    // Opening shot: not for screenshots (frozen), the plan, or when the system asks for less motion.
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (config.intro && get().freeze === undefined && !config.flat && !reduced) this.introT0 = performance.now();

    // What travels: a short train of glowing dots. The head leads; the dots behind it are where it
    // was a few milliseconds earlier, so the train follows every bend of the wire. Drawn over
    // everything (no depth test) so a part never hides what travels through it.
    this.dots = Array.from({ length: TRAIN }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, toneMapped: false, depthWrite: false, depthTest: false });
      const d = new THREE.Mesh(this.dotGeo, mat);
      const k = 1 - i / TRAIN;
      d.scale.setScalar(0.09 + 0.21 * k * k);
      mat.opacity = 0.25 + 0.75 * k;
      d.visible = false;
      d.renderOrder = 20;
      this.scene.add(d);
      return { d, mat };
    });
    // A white centre on the leading dot keeps it readable on any colour it passes over.
    const coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, depthWrite: false, depthTest: false, transparent: true });
    const core = new THREE.Mesh(this.dotGeo, coreMat);
    core.renderOrder = 21;
    core.scale.setScalar(0.4);
    this.dots[0].d.add(core);
    this.disposers.push(() => coreMat.dispose());
    // Soft glow: a radial gradient used by the halo round the head and by part glows.
    this.glowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    this.haloMat = new THREE.SpriteMaterial({ map: this.glowTex, color: '#38bdf8', transparent: true, opacity: 0.75, depthWrite: false, depthTest: false, toneMapped: false });
    this.halo = new THREE.Sprite(this.haloMat);
    this.halo.scale.setScalar(1.5);
    this.halo.renderOrder = 19;
    this.halo.visible = false;
    this.scene.add(this.halo);

    // Hover card.
    this.raycaster.params.Line = { threshold: 0.06 };
    const onMove = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      this.pointerXY = { x: e.clientX - r.left, y: e.clientY - r.top };
      this.pointer.set((this.pointerXY.x / r.width) * 2 - 1, -(this.pointerXY.y / r.height) * 2 + 1);
      // No card while dragging the view.
      this.pointerIn = e.buttons === 0;
      this.pickDirty = true;
    };
    const onLeave = () => {
      this.pointerIn = false;
      this.pickDirty = true;
    };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    this.disposers.push(() => {
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
    });

    this.lastTop = get().topInset ?? 0;
    this.lastBottom = get().bottomInset ?? 0;
    this.ro = new ResizeObserver(() => this.resize());
  }

  // ---- Lab API ------------------------------------------------------------------------------------

  /** A part material that glows (fading) while `on`. */
  setGlow(mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, on: boolean, color: string) {
    let g = this.glowing.find((x) => x.mat === mat);
    if (!g) {
      g = { mat, target: 0 };
      this.glowing.push(g);
    }
    g.target = on ? 1 : 0;
    if (on) mat.emissive.set(color);
  }

  /** A soft light sprite over a part; set `.target` (0…1) and `.m.color` from the lab's update. */
  partGlow(pos: THREE.Vector3, size: number) {
    const m = new THREE.SpriteMaterial({ map: this.glowTex, color: '#f87171', transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false });
    const sp = new THREE.Sprite(m);
    sp.position.copy(pos);
    sp.scale.setScalar(size);
    sp.renderOrder = 18;
    this.scene.add(sp);
    const g = { m, target: 0, sp };
    this.sprites.push(g);
    return g;
  }

  /** Colour of the dots and the halo (the phase colour). */
  setTrainColor(color: string) {
    for (const { mat } of this.dots) mat.color.set(color);
    this.haloMat.color.set(color);
  }

  /** Mark the start of a new engine step: restarts the step clock and redraws the shadows. */
  markStep() {
    this.stepAt = performance.now();
    this.stepSerial++;
  }

  /**
   * Send the dots along a path for this step, with the value they carry; `back` makes a round trip
   * (a read's answer comes back). An empty path, or the Data flow layer off, stops the train.
   */
  travel(path: THREE.Vector3[] | null, tag: { out: string; back?: string } | null) {
    this.tagText = { out: tag?.out ?? '', back: tag?.back ?? '' };
    const { layers, budget } = this.get();
    if (path && layers.flow) {
      const legs: TravelLeg[] = [{ path, data: 'out' }];
      if (tag?.back) legs.push({ path: [...path].reverse(), data: 'back' });
      this.mover.go(legs, budget);
    } else {
      this.mover.go([], budget);
      this.setTrain(false);
    }
  }

  /** Where the follow camera should look in this step; zoom 1 = the whole machine. */
  setFocus(point: THREE.Vector3, zoom: number) {
    this.focus.point.copy(point);
    this.focus.zoom = zoom;
  }

  /** The middle of the fitted whole-machine view (for steps that use the whole board). */
  get wholeView() {
    return this.fitted.center.clone();
  }

  requestFit() {
    this.fitLater = true;
  }

  /**
   * The camera shows the whole machine and is not moving. While it follows the data, labels change
   * sides as parts move on screen; re-fitting for that would make the view hunt in and out.
   */
  private atRest() {
    const { camera, controls, fitted } = this;
    if (!this.fittedOnce || this.userMoved) return true;
    const d = camera.position.distanceTo(controls.target);
    return controls.target.distanceTo(fitted.target) < fitted.dist * 0.01 && Math.abs(d - fitted.dist) < fitted.dist * 0.01;
  }

  /** Called by the view on every input change, before the lab's own update. */
  sync() {
    this.measureLabels();
    const { topInset = 0, bottomInset = 0, layers } = this.get();
    if (topInset !== this.lastTop || bottomInset !== this.lastBottom || layers.labels !== this.lastLabels) {
      this.lastTop = topInset;
      this.lastBottom = bottomInset;
      this.lastLabels = layers.labels;
      this.fitLater = true;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Merge the parts that never change into a few draw calls. `keep`: objects the lab moves, hides
   * or swaps the material of; `skipRoots`: groups that are rebuilt or toggled. Call once, after
   * building, before `start`.
   */
  finalize(keep: Iterable<THREE.Object3D> = [], skipRoots: Iterable<THREE.Object3D> = []) {
    const own: THREE.Object3D[] = [this.halo, ...this.dots.map((x) => x.d), ...this.sprites.map((s) => s.sp)];
    mergeStatic(this.scene, [...own, ...keep], skipRoots);
  }

  start() {
    this.ro.observe(this.dom.host);
    this.resize();
    this.loop();
  }

  zoom(k: number) {
    this.userMoved = true;
    const d = this.camera.position.clone().sub(this.controls.target).multiplyScalar(k);
    this.camera.position.copy(this.controls.target).add(d);
  }

  reset() {
    this.userMoved = false;
    this.camera.position.copy(this.home);
    this.controls.target.copy(this.target);
    this.fit();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    for (const d of this.disposers) d();
    this.renderer.dispose();
    // Free the GPU context now instead of waiting for garbage collection.
    this.renderer.forceContextLoss();
    this.rk.dispose();
    this.glowTex.dispose();
    this.haloMat.dispose();
    for (const { mat } of this.dots) mat.dispose();
    for (const s of this.sprites) s.m.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
    });
    this.renderer.domElement.remove();
  }

  // ---- Internals ----------------------------------------------------------------------------------

  private setTrain(on: boolean) {
    for (const { d } of this.dots) d.visible = on;
    this.halo.visible = on;
  }

  private bottomBar() {
    return BOTTOM_BAR + (this.get().bottomInset ?? 0);
  }

  /** Width of the widest callout label, measured from the real text so that no label is cut off. */
  private measureLabels() {
    const box = this.dom.labels;
    if (!box) return;
    let m = 0;
    for (const k of Array.from(box.children) as HTMLElement[]) {
      const d = k.style.display;
      const wd = k.style.width;
      k.style.display = '';
      k.style.width = 'auto';
      m = Math.max(m, k.offsetWidth);
      if (k.dataset.id) this.labelWidths.set(k.dataset.id, k.offsetWidth);
      k.style.display = d;
      k.style.width = wd;
    }
    if (m > 0 && Math.abs(m - this.labelW) > 1) {
      this.labelW = m;
      this.fitLater = true;
    }
  }

  private colWidth() {
    return this.get().compact ? 24 : Math.min(this.labelW + 6, this.w * 0.32);
  }

  /**
   * Room to keep free for the label columns on each side. Each side only needs its own widest
   * label, so a side with a few short labels gives the model more room. No labels, no columns.
   */
  private sideWidths() {
    const inp = this.get();
    if (!inp.layers.labels) return { l: 0, r: 0 };
    if (inp.compact) return { l: 24, r: 24 };
    const full = this.colWidth();
    return this.sideW ?? { l: full, r: full };
  }

  private drawCallouts() {
    const { w, h } = this;
    const svg = this.dom.overlay;
    const box = this.dom.labels;
    if (!svg || !box) return;
    const { callouts, layers, compact } = this.get();
    const tmp = new THREE.Vector3();
    const pts = callouts.flatMap((c) => {
      const a = this.anchorOf(c.id);
      if (!a) return [];
      tmp.copy(a).project(this.camera);
      return [{ c, x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h }];
    });
    const colW = this.colWidth();
    // The model's left and right edges on screen: the label columns sit just outside them.
    let mL = Infinity;
    let mR = -Infinity;
    for (const b of this.bounds()) {
      tmp.copy(b).project(this.camera);
      const x = (tmp.x * 0.5 + 0.5) * w;
      mL = Math.min(mL, x);
      mR = Math.max(mR, x);
    }
    const mid = (mL + mR) / 2;
    // Each column is as wide as its own widest label (decided after the sides are balanced below).
    let colL = colW;
    let colR = colW;
    const top = this.get().topInset ?? 0;
    const sides = balanceSides(
      pts.map((p) => ({ id: p.c.id, x: p.x, y: p.y, side: p.x < mid ? ('left' as const) : ('right' as const) })),
      columnCapacity(h - this.bottomBar(), 24, 8, top + 8),
    );
    if (!compact) {
      const widest = (side: 'left' | 'right') => Math.max(0, ...sides.filter((x) => x.side === side).map((x) => this.labelWidths.get(x.id) ?? this.labelW));
      colL = Math.min(widest('left') + 6, w * 0.32);
      colR = Math.min(widest('right') + 6, w * 0.32);
      const prev = this.sideW;
      if (layers.labels && this.atRest() && (!prev || Math.abs(prev.l - colL) > 4 || Math.abs(prev.r - colR) > 4)) {
        this.sideW = { l: colL, r: colR };
        this.fitLater = true;
      }
    }
    const leftX = Math.max(0, Math.min(mL - 14, mid) - colL);
    const rightX = Math.min(w - colR, Math.max(mR + 14, mid));
    const placed = layoutCallouts(
      sides,
      h - this.bottomBar(),
      w,
      24,
      8,
      top + 8,
    );
    // The travelling tag must stay between the two label columns.
    this.tagBand = layers.labels ? { l: compact ? 26 : leftX + colL + 4, r: compact ? w - 26 : rightX - 4 } : { l: 4, r: w - 4 };
    let lines = '';
    const kids = Array.from(box.children) as HTMLElement[];
    for (const p of pts) {
      const el = kids.find((k) => k.dataset.id === p.c.id);
      if (!el) continue;
      const pl = placed.find((q) => q.id === p.c.id)!;
      // A part outside the view (the camera is following the data elsewhere) gets no label.
      const outside = p.x < 4 || p.x > w - 4 || p.y < top + 4 || p.y > h - this.bottomBar();
      if (!layers.labels || outside) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      // On phones only the number badges show (names are in the legend below), still in side
      // columns with leader lines so that they never pile up on small parts.
      el.dataset.compact = compact ? '1' : '';
      const left = pl.side === 'left';
      const lx = left ? leftX + colL : rightX;
      el.style.top = `${pl.y - 11}px`;
      el.style.left = `${left ? leftX : rightX}px`;
      el.style.width = `${left ? colL : colR}px`;
      el.style.textAlign = left ? 'right' : 'left';
      el.style.flexDirection = left ? 'row-reverse' : 'row';
      const bx = left ? lx + 4 : lx - 4;
      lines += `<polyline points="${bx},${pl.y} ${left ? bx + 10 : bx - 10},${pl.y} ${p.x},${p.y}" fill="none" stroke="${this.palette.line}" stroke-width="0.9"/><circle cx="${p.x}" cy="${p.y}" r="2.4" fill="${this.palette.line}"/>`;
    }
    for (const k of kids) if (!pts.some((p) => p.c.id === k.dataset.id)) k.style.display = 'none';
    svg.innerHTML = layers.labels ? lines : '';
  }

  private pick() {
    this.pickDirty = false;
    const card = this.dom.hover;
    const info = this.get().partInfo;
    if (!card || !info) return;
    const shown = (o: THREE.Object3D | null) => {
      for (let x = o; x; x = x.parent) if (!x.visible) return false;
      return true;
    };
    const partOf = (o: THREE.Object3D | null): string | null => {
      for (let x = o; x; x = x.parent) if (x.userData.part) return x.userData.part as string;
      return null;
    };
    let id: string | null = null;
    if (this.pointerIn) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      for (const hit of this.raycaster.intersectObjects(this.scene.children, true)) {
        // Skip what is not drawn (a hidden layer, a faded glow) and the see-through sprites.
        if (!shown(hit.object) || (hit.object as THREE.Sprite).isSprite) continue;
        const p = partOf(hit.object);
        if (p) {
          id = p;
          break;
        }
        // Solid unnamed parts (the board, the socket) stop the ray: no card for what is behind them.
        const m = (hit.object as THREE.Mesh).material as THREE.Material | undefined;
        if ((hit.object as THREE.Mesh).isMesh && m && !Array.isArray(m) && !m.transparent) break;
      }
    }
    const c = id ? this.get().callouts.find((x) => x.id === id) : undefined;
    const about = id ? info.about[id] : undefined;
    const name = id ? (c ? `${c.n}  ${c.label}` : info.names[id]) : undefined;
    if (!id || !name || !about) {
      card.style.display = 'none';
      return;
    }
    const busy = this.busy.has(id);
    card.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'xl-hover-head';
    head.textContent = name;
    const body = document.createElement('div');
    body.textContent = about;
    const st = document.createElement('div');
    st.className = busy ? 'xl-hover-busy' : 'xl-hover-idle';
    st.textContent = busy ? info.busy : info.idle;
    card.append(head, body, st);
    card.style.display = '';
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const x = this.pointerXY.x + 16 + cw > this.w ? this.pointerXY.x - 16 - cw : this.pointerXY.x + 16;
    const y = Math.max(4, Math.min(this.h - ch - 4, this.pointerXY.y + 14));
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  /** Frame the model so it fills the space between the two callout columns, never under them. */
  private fit() {
    const { w, h, camera, controls, fitted } = this;
    const side = this.sideWidths();
    // Free band between the two label columns, in NDC x, and its middle.
    const xL = -1 + (2 * (side.l ? side.l + 16 : 8)) / w;
    const xR = 1 - (2 * (side.r ? side.r + 16 : 8)) / w;
    const allowX = Math.max(0.3, (xR - xL) / 2);
    const cxN = (xL + xR) / 2;
    // Free area: below the panel drawn over the top of the view, above the zoom buttons.
    const top = this.get().topInset ?? 0;
    const freeH = Math.max(80, h - top - this.bottomBar() - 16);
    const allowY = Math.max(0.2, freeH / h);
    // Where the model's centre should sit on screen (NDC y), the middle of the free area.
    const cyN = 1 - (2 * (top + 8 + freeH / 2)) / h;
    const pts = this.bounds();
    const v = new THREE.Vector3();
    // Fit from the resting view, not from wherever the follow camera has glided to: otherwise every
    // refit during play starts somewhere else and the framing creeps in and out. After the first fit,
    // the camera is put back and the loop glides to the new framing instead of jumping there.
    const fromRest = this.fittedOnce && !this.userMoved;
    const keepPos = camera.position.clone();
    const keepTarget = controls.target.clone();
    const dir = fromRest ? fitted.dir.clone() : camera.position.clone().sub(controls.target).normalize();
    const target = fromRest ? fitted.target.clone() : controls.target.clone();
    // Screen extents of the model with the camera `d` away, or null if any corner is not in view.
    const extents = (d: number) => {
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        v.copy(p).project(camera);
        if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z < -1 || v.z > 1) return null;
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
      }
      return { minX, maxX, minY, maxY };
    };
    let dist = 60;
    for (let pass = 0; pass < 3; pass++) {
      // Smallest distance at which the model's width and height fit the free area.
      let lo = 3;
      let hi = this.flat ? 900 : 150;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        const e = extents(mid);
        if (e && (e.maxX - e.minX) / 2 <= allowX && (e.maxY - e.minY) / 2 <= allowY) hi = mid;
        else lo = mid;
      }
      dist = hi;
      const e = extents(dist);
      if (!e) break;
      // Move the orbit centre to the middle of the model as seen on screen.
      const depth = v.copy(target).project(camera).z;
      target.copy(v.set((e.minX + e.maxX) / 2 - cxN, (e.minY + e.maxY) / 2 - cyN, depth).unproject(camera));
    }
    camera.position.copy(target).addScaledVector(dir, dist);
    controls.target.copy(target);
    {
      // The world point that appears at the middle of the free area.
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const depth = v.copy(target).project(camera).z;
      fitted.center.copy(v.set(cxN, cyN, depth).unproject(camera));
      fitted.offset.copy(target).sub(fitted.center);
    }
    fitted.target.copy(target);
    fitted.dist = dist;
    fitted.dir.copy(dir);
    // The orbit limits must follow the fitted distance, or controls.update() pulls the camera back in.
    controls.minDistance = dist * 0.35;
    const { freeze, layers } = this.get();
    if (fromRest && freeze === undefined && !layers.orbit) {
      camera.position.copy(keepPos);
      controls.target.copy(keepTarget);
      camera.lookAt(keepTarget);
      camera.updateMatrixWorld();
    }
    this.fittedOnce = true;
    controls.maxDistance = dist * 1.8;
    if (![camera.position.x, camera.position.y, camera.position.z, target.x, target.y, target.z].every(Number.isFinite)) {
      camera.position.copy(this.home);
      controls.target.copy(this.target);
    }
    controls.update();
  }

  private resize() {
    const el = this.dom.host;
    this.w = el.clientWidth || 1;
    this.h = el.clientHeight || 1;
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.measureLabels();
    this.camera.position.copy(this.home);
    this.controls.target.copy(this.target);
    this.fit();
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const { camera, controls, fitted, focus, mover, dots, halo } = this;
    const inp = this.get();
    const L = inp.layers;
    controls.autoRotate = L.orbit;
    controls.autoRotateSpeed = 0.6;
    controls.update();
    if (this.fitLater) {
      this.fitLater = false;
      this.fit();
    }
    const f = inp.freeze;
    const now = performance.now();
    const dt = Math.min(100, now - (this.lastFrame || now));
    this.lastFrame = now;
    // Follow the data: glide toward this step's focus (or back to the whole machine).
    let ie = 1;
    if (this.introT0 >= 0) {
      const u = Math.min(1, (now - this.introT0) / INTRO_MS);
      ie = 1 - Math.pow(1 - u, 3);
      if (u >= 1) this.introT0 = -1;
    }
    if (!this.userMoved && !L.orbit) {
      const on = L.follow !== false;
      const wantD = fitted.dist * (on ? focus.zoom : 1);
      // Put the focus where the model's centre was (middle of the free area), at the new distance.
      const want = on ? fitted.center.clone().lerp(focus.point, 0.85).addScaledVector(fitted.offset, wantD / fitted.dist) : fitted.target.clone();
      const k = f !== undefined || ie < 1 ? 1 : smoothK(dt, 700);
      controls.target.lerp(want, k);
      const d = camera.position.distanceTo(controls.target);
      const nd = ie < 1 ? wantD : d + (wantD - d) * k;
      // Opening shot: start far out and a quarter turn round, glide into place.
      const dir = ie < 1 ? fitted.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (1 - ie) * 0.9) : fitted.dir;
      camera.position.copy(controls.target).addScaledVector(dir, nd * (1 + 1.8 * (1 - ie)));
    }
    // Glows fade toward their targets.
    const gk = f !== undefined ? 1 : smoothK(dt, 220);
    for (const g of this.glowing) g.mat.emissiveIntensity += (g.target * 0.55 - g.mat.emissiveIntensity) * gk;
    for (const g of this.sprites) g.m.opacity += (g.target - g.m.opacity) * gk;
    mover.tick(now, f);
    const total = mover.totalMs;
    const t = mover.elapsed(now, f);
    // Spacing between dots: short enough to read as one packet on the shortest hop.
    const lag = Math.min(30, total / 34);
    let headLeg: 'out' | 'back' | null = null;
    if (total > 0 && L.flow && t - (TRAIN - 1) * lag < total) {
      dots.forEach(({ d }, i) => {
        const ti = t - i * lag;
        d.visible = ti >= 0 && (i === 0 || ti < total);
        const leg = mover.sample(ti, d.position);
        if (i === 0) headLeg = leg?.data ?? null;
      });
      halo.visible = t < total;
      halo.position.copy(dots[0].d.position);
    } else if (dots[0].d.visible || halo.visible) {
      this.setTrain(false);
    }
    // Progress through this step, 0 → 1: with the dots when they run, else by the clock.
    const prog = f !== undefined ? f : total > 0 ? Math.min(1, t / total) : Math.min(1, (now - this.stepAt) / 900);
    this.onFrame?.({ now, dt, frozen: f !== undefined, prog, ease: prog * prog * (3 - 2 * prog) });
    this.renderer.render(this.scene, camera);
    // The labels only move when the view does: skip the DOM work on still frames.
    const calloutKey = `${camera.matrixWorld.elements.join(',')}|${this.w}|${this.h}|${this.stepSerial}|${JSON.stringify(L)}|${inp.compact}|${inp.topInset}|${inp.bottomInset}|${inp.callouts.length}`;
    if (calloutKey !== this.lastCallouts) {
      this.lastCallouts = calloutKey;
      this.drawCallouts();
    }
    // Re-pick when the pointer moved, and now and then while the camera glides or the step changes.
    if (this.pickDirty || (this.pointerIn && now - this.lastPick > 250)) {
      this.lastPick = now;
      this.pick();
    }
    // The tag rides just above the head of the train.
    const tagEl = this.dom.tag;
    if (tagEl) {
      const text = headLeg === 'back' ? this.tagText.back : headLeg === 'out' ? this.tagText.out : '';
      if (text && halo.visible) {
        const sp = dots[0].d.position.clone().project(camera);
        const x = (sp.x * 0.5 + 0.5) * this.w;
        const y = (-sp.y * 0.5 + 0.5) * this.h;
        const top = inp.compact ? 0 : (inp.topInset ?? 0);
        if (y > top + 18 && x > 0 && x < this.w) {
          if (tagEl.textContent !== text) tagEl.textContent = text;
          tagEl.style.borderColor = '#' + this.haloMat.color.getHexString();
          // Right of the dot if it fits before the label column, else left of it.
          const tw = tagEl.offsetWidth;
          let tx = x + 12;
          if (tx + tw > this.tagBand.r) tx = x - 12 - tw;
          tx = Math.max(this.tagBand.l, Math.min(tx, this.tagBand.r - tw));
          tagEl.style.transform = `translate(${Math.round(tx)}px, ${Math.round(y - 30)}px)`;
          tagEl.style.display = '';
        } else tagEl.style.display = 'none';
      } else tagEl.style.display = 'none';
    }
  };
}
