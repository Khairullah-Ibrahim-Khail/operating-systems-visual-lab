/**
 * A hard disk serving a queue of requests (Silberschatz §11.2 “HDD scheduling”; Stallings §11.5).
 *
 * The disk: 200 cylinders (0–199), 4 heads (two platters, both sides), 63 sectors of 512 bytes on every track,
 * 7,200 rpm. A logical block address (LBA) maps to cylinder, head and sector as
 *   LBA = (cylinder × heads + head) × sectors per track + (sector − 1).
 * Every request reads 8 sectors (4 KiB) starting at its sector.
 *
 * Time for one request = seek + rotational latency + transfer:
 *   seek       — the arm moves d cylinders: 0 if d = 0, else 1 ms to start and settle + 0.05 ms per cylinder
 *                (a simple model; a real arm accelerates, so long seeks cost less per cylinder);
 *   rotation   — the platter turns once in 60,000 / 7,200 = 8.33 ms; the head waits until the first sector of the
 *                request comes under it. The platters start at sector 1 at time 0, so the wait is exact, not an average;
 *   transfer   — 8 sectors pass under the head: 8 × 8.33 / 63 = 1.06 ms.
 * Switching between heads is electronic and is counted as 0.
 *
 * Scheduling (all requests are waiting at time 0, as in the textbook examples):
 *   fcfs   — in arrival order;  sstf — the closest cylinder next (a tie goes to the earlier request);
 *   scan   — the elevator: serve everything in the current direction, go on to the disk's end, then reverse;
 *   cscan  — serve in one direction to the end, return to the other end without serving, start again;
 *   look   — like SCAN, but reverse at the last request instead of the disk's end;
 *   clook  — like C-SCAN, but jump straight to the farthest request at the other side.
 * Head movement counts every cylinder the arm crosses, the C-SCAN return and the C-LOOK jump included.
 */

export const GEOM = { cylinders: 200, heads: 4, spt: 63, rpm: 7200, sectorBytes: 512, reqSectors: 8 } as const;
export const ROT_MS = 60000 / GEOM.rpm;
export const SECTOR_MS = ROT_MS / GEOM.spt;
export const SEEK_MS = { settle: 1, perCyl: 0.05 } as const;

export type DiskAlgo = "fcfs" | "sstf" | "scan" | "cscan" | "look" | "clook";
export const DISK_ALGOS: DiskAlgo[] = ["fcfs", "sstf", "scan", "cscan", "look", "clook"];
export type Dir = "up" | "down";

export interface Chs {
  c: number;
  h: number;
  s: number;
}
export const lbaOf = ({ c, h, s }: Chs) => (c * GEOM.heads + h) * GEOM.spt + (s - 1);
export const chsOf = (lba: number): Chs => ({ c: Math.floor(lba / (GEOM.heads * GEOM.spt)), h: Math.floor(lba / GEOM.spt) % GEOM.heads, s: (lba % GEOM.spt) + 1 });
export const seekMs = (d: number) => (d === 0 ? 0 : SEEK_MS.settle + SEEK_MS.perCyl * d);

export interface DiskRequest extends Chs {
  id: string;
  lba: number;
}
/** The textbook queue (Silberschatz Fig. 11.6): cylinders 98, 183, 37, 122, 14, 124, 65, 67, head at 53. */
export const TEXTBOOK: Chs[] = [
  { c: 98, h: 1, s: 11 },
  { c: 183, h: 0, s: 41 },
  { c: 37, h: 2, s: 6 },
  { c: 122, h: 3, s: 31 },
  { c: 14, h: 0, s: 51 },
  { c: 124, h: 1, s: 21 },
  { c: 65, h: 2, s: 56 },
  { c: 67, h: 3, s: 16 },
];
export const START_HEAD = 53;
export const makeQueue = (list: Chs[] = TEXTBOOK): DiskRequest[] => list.map((x, i) => ({ ...x, id: `R${i + 1}`, lba: lbaOf(x) }));

export type DiskKind = "start" | "pick" | "seek" | "sweep" | "return" | "rotate" | "transfer" | "complete" | "done";
export interface DiskState {
  t: number;
  head: number;
  dir: Dir;
  pending: string[];
  served: string[];
  moved: number;
  current: string | null;
  /** Where each request finished (ms). */
  doneAt: Record<string, number>;
  /** Every arm position in order (the textbook head-movement chart). */
  path: number[];
}
export interface DiskStep {
  kind: DiskKind;
  t: number;
  req: string | null;
  data: Record<string, string | number>;
  state: DiskState;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function validateDisk(list: Chs[], head: number) {
  if (!Number.isInteger(head) || head < 0 || head >= GEOM.cylinders) return false;
  if (list.length < 1 || list.length > 12) return false;
  return list.every((r) => Number.isInteger(r.c) && r.c >= 0 && r.c < GEOM.cylinders && r.h >= 0 && r.h < GEOM.heads && r.s >= 1 && r.s + GEOM.reqSectors - 1 <= GEOM.spt);
}

export function runDisk(algo: DiskAlgo, dir: Dir = "up", list: Chs[] = TEXTBOOK, head = START_HEAD): DiskStep[] {
  if (!DISK_ALGOS.includes(algo) || !validateDisk(list, head)) throw new Error("invalid input");
  const reqs = makeQueue(list);
  const top = GEOM.cylinders - 1;
  const st: DiskState = { t: 0, head, dir, pending: reqs.map((r) => r.id), served: [], moved: 0, current: null, doneAt: {}, path: [head] };
  const steps: DiskStep[] = [];
  const R = (id: string) => reqs.find((r) => r.id === id)!;
  const push = (kind: DiskKind, req: string | null, data: Record<string, string | number> = {}) => steps.push({ kind, t: st.t, req, data, state: clone(st) });
  const move = (kind: "seek" | "sweep" | "return", to: number, req: string | null) => {
    const d = Math.abs(to - st.head);
    const ms = seekMs(d);
    const from = st.head;
    st.head = to;
    st.moved += d;
    // A request on the cylinder the arm is already over adds no new point to the chart.
    if (d > 0) st.path.push(to);
    // The step is shown at its start; the state records where the arm ends up.
    const t0 = st.t;
    st.t += ms;
    steps.push({ kind, t: t0, req, data: { from, to, d, ms }, state: clone(st) });
  };
  const ahead = (ids: string[], d: Dir) => ids.filter((id) => (d === "up" ? R(id).c >= st.head : R(id).c <= st.head));
  const nearest = (ids: string[]) => ids.reduce((best, id) => (Math.abs(R(id).c - st.head) < Math.abs(R(best).c - st.head) ? id : best));

  push("start", null, { head, n: reqs.length });
  for (let guard = 0; guard < 100 && st.pending.length; guard++) {
    let pick: string;
    let why: string = algo;
    if (algo === "fcfs") pick = st.pending[0];
    else if (algo === "sstf") pick = nearest(st.pending);
    else {
      const a = ahead(st.pending, st.dir);
      if (a.length) pick = nearest(a);
      else {
        // Nothing left in this direction.
        const edge = st.dir === "up" ? top : 0;
        const other = st.dir === "up" ? 0 : top;
        if (algo === "scan") {
          if (st.head !== edge) move("sweep", edge, null);
          st.dir = st.dir === "up" ? "down" : "up";
          push("pick", null, { turn: 1, dir: st.dir });
          continue;
        }
        if (algo === "look") {
          st.dir = st.dir === "up" ? "down" : "up";
          push("pick", null, { turn: 1, dir: st.dir });
          continue;
        }
        if (algo === "cscan") {
          if (st.head !== edge) move("sweep", edge, null);
          move("return", other, null);
          continue;
        }
        // C-LOOK: jump to the farthest request on the other side, then keep going the same way.
        const far = st.pending.reduce((b, id) => (st.dir === "up" ? (R(id).c < R(b).c ? id : b) : R(id).c > R(b).c ? id : b));
        move("return", R(far).c, null);
        continue;
      }
      why = "dir";
    }
    st.current = pick;
    push("pick", pick, { why, c: R(pick).c, d: Math.abs(R(pick).c - st.head) });
    move("seek", R(pick).c, pick);
    // Rotational latency: wait for the first sector of the request to come under the head.
    const pos = (st.t / SECTOR_MS) % GEOM.spt;
    const sectors = (((R(pick).s - 1 - pos) % GEOM.spt) + GEOM.spt) % GEOM.spt;
    const wait = sectors * SECTOR_MS;
    push("rotate", pick, { ms: wait, s: R(pick).s, h: R(pick).h, under: Math.floor(pos) + 1 });
    st.t += wait;
    const xfer = GEOM.reqSectors * SECTOR_MS;
    push("transfer", pick, { ms: xfer, n: GEOM.reqSectors, s: R(pick).s, h: R(pick).h });
    st.t += xfer;
    st.pending = st.pending.filter((x) => x !== pick);
    st.served.push(pick);
    st.doneAt[pick] = st.t;
    st.current = null;
    push("complete", pick, { t: st.t });
  }
  push("done", null, { moved: st.moved, t: st.t });
  return steps;
}

/** Totals for the comparison table. */
export function diskTotals(algo: DiskAlgo, dir: Dir = "up", list: Chs[] = TEXTBOOK, head = START_HEAD) {
  const run = runDisk(algo, dir, list, head);
  const end = run[run.length - 1].state;
  const waits = Object.values(end.doneAt);
  return { moved: end.moved, t: end.t, order: end.served.map((id) => makeQueue(list).find((r) => r.id === id)!.c), path: end.path, avgDone: waits.reduce((a, b) => a + b, 0) / waits.length, maxDone: Math.max(...waits) };
}
