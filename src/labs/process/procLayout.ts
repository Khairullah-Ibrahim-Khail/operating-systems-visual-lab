import type { PStep, Proc } from '@/simulations/process/engine';

export type TreeSpot = { g: number; k: number };

/**
 * Where each process card sits in the process tree at every step: generation g (parent left, child
 * right) and slot k (one row per leaf; a parent shares the row of its first child). A process whose
 * parent is gone keeps the generation it had (Windows does not re-parent); in Linux the kernel gives
 * it a new parent (init), so it moves under init. Sizes are the largest over the run, so the plate
 * never changes size while the lab plays.
 */
export function treeLayouts(steps: Array<{ procs: Proc[] }>) {
  const lastGen = new Map<number, number>();
  const at: Array<Map<number, TreeSpot>> = [];
  let gens = 1;
  let slots = 1;
  for (const s of steps) {
    const byPid = new Map(s.procs.map((p) => [p.pid, p]));
    const gen = new Map<number, number>();
    const genOf = (p: Proc, seen = new Set<number>()): number => {
      if (gen.has(p.pid)) return gen.get(p.pid)!;
      const parent = byPid.get(p.ppid);
      const g = parent && !seen.has(parent.pid) ? genOf(parent, new Set([...seen, p.pid])) + 1 : (lastGen.get(p.pid) ?? 0);
      gen.set(p.pid, g);
      return g;
    };
    s.procs.forEach((p) => genOf(p));
    const kids = new Map<number, Proc[]>();
    const roots: Proc[] = [];
    for (const p of [...s.procs].sort((a, b) => a.born - b.born)) {
      if (byPid.has(p.ppid) && p.ppid !== p.pid) kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p]);
      else roots.push(p);
    }
    const spots = new Map<number, TreeSpot>();
    const place = (p: Proc, k: number): number => {
      spots.set(p.pid, { g: gen.get(p.pid)!, k });
      const cs = kids.get(p.pid) ?? [];
      if (!cs.length) return k + 1;
      let next = k;
      for (const c of cs) next = place(c, next);
      return next;
    };
    let next = 0;
    for (const r of roots) next = place(r, next);
    for (const [pid, g] of gen) {
      lastGen.set(pid, g);
      gens = Math.max(gens, g + 1);
    }
    slots = Math.max(slots, next);
    at.push(spots);
  }
  return { at, dims: { gens, slots } };
}

/** One memory row per process of the run, in order of creation (a row is never reused). */
export function memRows(steps: Array<{ procs: Proc[] }>) {
  const born = new Map<number, number>();
  for (const s of steps) for (const p of s.procs) if (!born.has(p.pid)) born.set(p.pid, p.born);
  const order = [...born.entries()].sort((a, b) => a[1] - b[1]).map(([pid]) => pid);
  return { rowOf: Object.fromEntries(order.map((pid, i) => [pid, i])) as Record<number, number>, rows: Math.max(1, order.length) };
}

export type { PStep };
