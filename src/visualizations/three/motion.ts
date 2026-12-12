import * as THREE from 'three';

/**
 * Shared motion for the 3D machine views, so that everything that travels or changes moves
 * smoothly instead of jumping:
 *   - eased timing (slow start, smooth middle, gentle stop);
 *   - rounded corners on wire paths;
 *   - a mover that continues from where it is when a new step arrives mid-flight;
 *   - exponential smoothing toward a target for cards and records that change place.
 */

/** Cubic ease-in-out on 0…1. */
export const easeInOut = (t: number) => {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/** Length of a polyline. */
export const pathLength = (pts: THREE.Vector3[]) =>
  pts.slice(1).reduce((a, p, i) => a + p.distanceTo(pts[i]), 0);

/** Point at fraction u (0…1) of a polyline's length. */
export function along(pts: THREE.Vector3[], u: number): THREE.Vector3 {
  if (pts.length === 0) return new THREE.Vector3();
  const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
  let d = THREE.MathUtils.clamp(u, 0, 1) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) return pts[i].clone().lerp(pts[i + 1], lens[i] ? d / lens[i] : 0);
    d -= lens[i];
  }
  return pts[pts.length - 1].clone();
}

/**
 * Replaces every inner corner of a polyline with a short quadratic curve, so an object moving
 * along it turns instead of snapping to a new direction. The ends stay where they are.
 */
export function roundCorners(pts: THREE.Vector3[], radius = 0.35, segments = 6): THREE.Vector3[] {
  if (pts.length < 3) return pts.map((p) => p.clone());
  const out: THREE.Vector3[] = [pts[0].clone()];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    const r = Math.min(radius, prev.distanceTo(cur) / 2, cur.distanceTo(next) / 2);
    if (r < 1e-3) {
      out.push(cur.clone());
      continue;
    }
    const a = cur.clone().add(prev.clone().sub(cur).setLength(r));
    const b = cur.clone().add(next.clone().sub(cur).setLength(r));
    const curve = new THREE.QuadraticBezierCurve3(a, cur, b);
    for (let s = 0; s <= segments; s++) out.push(curve.getPoint(s / segments));
  }
  out.push(pts[pts.length - 1].clone());
  return out;
}

export interface Leg<T> {
  path: THREE.Vector3[];
  data: T;
}

/**
 * Moves one object along a chain of legs within a time budget. Each leg gets a share of the
 * budget in proportion to its length and is eased on its own. If a new chain arrives while the
 * object is still moving, the first new leg starts from the object's current position, so the
 * object never jumps back.
 */
export class Mover<T> {
  pos = new THREE.Vector3();
  private legs: Array<Leg<T> & { ms: number }> = [];
  private start = 0;
  private moving = false;

  get active() {
    return this.moving;
  }

  go(legs: Leg<T>[], budgetMs: number, now = performance.now()) {
    if (!legs.length) {
      this.legs = [];
      this.moving = false;
      return;
    }
    const chain = legs.map((l) => ({ ...l, path: l.path.map((p) => p.clone()) }));
    if (this.moving && this.pos.distanceTo(chain[0].path[0]) > 0.05) chain[0].path.unshift(this.pos.clone());
    const rounded = chain.map((l) => ({ ...l, path: roundCorners(l.path) }));
    const lens = rounded.map((l) => Math.max(pathLength(l.path), 1e-3));
    const total = lens.reduce((a, b) => a + b, 0);
    // Short legs still get enough time to be seen.
    const minMs = Math.min(260, budgetMs / rounded.length);
    this.legs = rounded.map((l, i) => ({ ...l, ms: Math.max(minMs, (budgetMs * lens[i]) / total) }));
    this.start = now;
    this.moving = true;
    this.pos.copy(this.legs[0].path[0]);
  }

  /** Total time of the current chain in ms (0 when idle). */
  get totalMs() {
    return this.legs.reduce((a, l) => a + l.ms, 0);
  }

  /** Time into the chain at `now` (or at fraction `freeze`), without changing any state. */
  elapsed(now = performance.now(), freeze?: number) {
    return freeze !== undefined ? freeze * this.totalMs : now - this.start;
  }

  /**
   * Where the object was (or will be) at time `t` into the chain, clamped to the chain's ends,
   * and which leg that is. Used to draw a trail of dots behind the moving object.
   */
  sample(t: number, out: THREE.Vector3): Leg<T> | null {
    if (!this.legs.length) return null;
    let r = Math.max(0, t);
    for (const leg of this.legs) {
      if (r <= leg.ms) {
        out.copy(along(leg.path, easeInOut(r / leg.ms)));
        return leg;
      }
      r -= leg.ms;
    }
    const last = this.legs[this.legs.length - 1];
    out.copy(last.path[last.path.length - 1]);
    return last;
  }

  /**
   * Advances to time `now` (or to the fixed fraction `freeze` of the whole chain, for screenshots).
   * Returns the current leg, or null when the chain is finished.
   */
  tick(now = performance.now(), freeze?: number): Leg<T> | null {
    if (!this.legs.length) return null;
    const total = this.legs.reduce((a, l) => a + l.ms, 0);
    let t = freeze !== undefined ? freeze * total : now - this.start;
    if (t >= total) {
      const last = this.legs[this.legs.length - 1];
      this.pos.copy(last.path[last.path.length - 1]);
      if (freeze === undefined) this.moving = false;
      return freeze === undefined ? null : last;
    }
    for (const leg of this.legs) {
      if (t <= leg.ms) {
        this.pos.copy(along(leg.path, easeInOut(t / leg.ms)));
        return leg;
      }
      t -= leg.ms;
    }
    return null;
  }
}

/** Fraction to move toward a target this frame, for a smoothing time `tau` (ms). */
export const smoothK = (dtMs: number, tauMs: number) => 1 - Math.exp(-dtMs / Math.max(1, tauMs));

/** Opacity for a pulse at fraction u of its trip: fades in at the start and out at the end. */
export const pulseFade = (u: number) => THREE.MathUtils.clamp(Math.min(u, 1 - u) * 6, 0, 1);
