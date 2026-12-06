/**
 * A red-black tree keyed by (key, tiebreak) — the structure Linux uses for
 * its CFS / EEVDF runqueue (ordered by virtual runtime). Supports insert,
 * delete, leftmost and a snapshot of the shape for drawing.
 */

export interface RbSnapshotNode {
  id: string;
  key: number;
  red: boolean;
  left: RbSnapshotNode | null;
  right: RbSnapshotNode | null;
}

interface Node {
  id: string;
  key: number;
  tie: number;
  red: boolean;
  left: Node | null;
  right: Node | null;
  parent: Node | null;
}

const less = (a: Node, key: number, tie: number) => a.key < key || (a.key === key && a.tie < tie);

export class RbTree {
  private root: Node | null = null;
  private nodes = new Map<string, Node>();

  get size() {
    return this.nodes.size;
  }

  has(id: string) {
    return this.nodes.has(id);
  }

  insert(id: string, key: number, tie: number) {
    if (this.nodes.has(id)) this.delete(id);
    const z: Node = { id, key, tie, red: true, left: null, right: null, parent: null };
    this.nodes.set(id, z);
    let y: Node | null = null;
    let x = this.root;
    while (x) {
      y = x;
      x = less(x, key, tie) ? x.right : x.left;
    }
    z.parent = y;
    if (!y) this.root = z;
    else if (less(y, key, tie)) y.right = z;
    else y.left = z;
    this.fixInsert(z);
  }

  delete(id: string) {
    const z = this.nodes.get(id);
    if (!z) return;
    this.nodes.delete(id);
    let y = z;
    let yRed = y.red;
    let x: Node | null;
    let xParent: Node | null;
    if (!z.left) {
      x = z.right;
      xParent = z.parent;
      this.transplant(z, z.right);
    } else if (!z.right) {
      x = z.left;
      xParent = z.parent;
      this.transplant(z, z.left);
    } else {
      y = z.right;
      while (y.left) y = y.left;
      yRed = y.red;
      x = y.right;
      if (y.parent === z) xParent = y;
      else {
        xParent = y.parent;
        this.transplant(y, y.right);
        y.right = z.right;
        y.right.parent = y;
      }
      this.transplant(z, y);
      y.left = z.left;
      y.left.parent = y;
      y.red = z.red;
    }
    if (!yRed) this.fixDelete(x, xParent);
  }

  /** The task the scheduler would pick: smallest key (leftmost node). */
  leftmost(): string | null {
    let x = this.root;
    if (!x) return null;
    while (x.left) x = x.left;
    return x.id;
  }

  /** In-order list of ids (ascending key). */
  inOrder(): string[] {
    const out: string[] = [];
    const walk = (n: Node | null) => {
      if (!n) return;
      walk(n.left);
      out.push(n.id);
      walk(n.right);
    };
    walk(this.root);
    return out;
  }

  snapshot(): RbSnapshotNode | null {
    const copy = (n: Node | null): RbSnapshotNode | null => (n ? { id: n.id, key: n.key, red: n.red, left: copy(n.left), right: copy(n.right) } : null);
    return copy(this.root);
  }

  /** Checks the red-black properties (used by tests). */
  validate(): boolean {
    if (this.root?.red) return false;
    const check = (n: Node | null): number => {
      if (!n) return 1;
      if (n.red && (n.left?.red || n.right?.red)) return -1;
      if (n.left && less(n, n.left.key, n.left.tie)) return -1;
      if (n.right && !less(n, n.right.key, n.right.tie)) return -1;
      const l = check(n.left);
      const r = check(n.right);
      if (l < 0 || r < 0 || l !== r) return -1;
      return l + (n.red ? 0 : 1);
    };
    return check(this.root) > 0;
  }

  // ---- internals ----
  private rotateLeft(x: Node) {
    const y = x.right!;
    x.right = y.left;
    if (y.left) y.left.parent = x;
    y.parent = x.parent;
    if (!x.parent) this.root = y;
    else if (x === x.parent.left) x.parent.left = y;
    else x.parent.right = y;
    y.left = x;
    x.parent = y;
  }

  private rotateRight(x: Node) {
    const y = x.left!;
    x.left = y.right;
    if (y.right) y.right.parent = x;
    y.parent = x.parent;
    if (!x.parent) this.root = y;
    else if (x === x.parent.right) x.parent.right = y;
    else x.parent.left = y;
    y.right = x;
    x.parent = y;
  }

  private fixInsert(z: Node) {
    while (z.parent?.red) {
      const p = z.parent;
      const g = p.parent!;
      if (p === g.left) {
        const u = g.right;
        if (u?.red) {
          p.red = false;
          u.red = false;
          g.red = true;
          z = g;
        } else {
          if (z === p.right) {
            z = p;
            this.rotateLeft(z);
          }
          z.parent!.red = false;
          g.red = true;
          this.rotateRight(g);
        }
      } else {
        const u = g.left;
        if (u?.red) {
          p.red = false;
          u.red = false;
          g.red = true;
          z = g;
        } else {
          if (z === p.left) {
            z = p;
            this.rotateRight(z);
          }
          z.parent!.red = false;
          g.red = true;
          this.rotateLeft(g);
        }
      }
    }
    this.root!.red = false;
  }

  private transplant(u: Node, v: Node | null) {
    if (!u.parent) this.root = v;
    else if (u === u.parent.left) u.parent.left = v;
    else u.parent.right = v;
    if (v) v.parent = u.parent;
  }

  private fixDelete(x: Node | null, parent: Node | null) {
    while (x !== this.root && !x?.red) {
      if (!parent) break;
      if (x === parent.left) {
        let w = parent.right!;
        if (w.red) {
          w.red = false;
          parent.red = true;
          this.rotateLeft(parent);
          w = parent.right!;
        }
        if (!w.left?.red && !w.right?.red) {
          w.red = true;
          x = parent;
          parent = x.parent;
        } else {
          if (!w.right?.red) {
            if (w.left) w.left.red = false;
            w.red = true;
            this.rotateRight(w);
            w = parent.right!;
          }
          w.red = parent.red;
          parent.red = false;
          if (w.right) w.right.red = false;
          this.rotateLeft(parent);
          x = this.root;
          parent = null;
        }
      } else {
        let w = parent.left!;
        if (w.red) {
          w.red = false;
          parent.red = true;
          this.rotateRight(parent);
          w = parent.left!;
        }
        if (!w.left?.red && !w.right?.red) {
          w.red = true;
          x = parent;
          parent = x.parent;
        } else {
          if (!w.left?.red) {
            if (w.right) w.right.red = false;
            w.red = true;
            this.rotateLeft(w);
            w = parent.left!;
          }
          w.red = parent.red;
          parent.red = false;
          if (w.left) w.left.red = false;
          this.rotateRight(parent);
          x = this.root;
          parent = null;
        }
      }
    }
    if (x) x.red = false;
  }
}
