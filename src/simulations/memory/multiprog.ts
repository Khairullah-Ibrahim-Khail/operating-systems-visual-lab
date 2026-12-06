/**
 * Several processes share RAM, one CPU and one paging device (an SSD). Each tick the CPU runs one
 * memory reference of the running process; a page fault blocks the process until the SSD has
 * read the page (ioTime ticks, one request at a time, FIFO). CPU utilization falls when every
 * process is waiting for the SSD — thrashing — which happens when the processes' working sets
 * together no longer fit in the frames.
 *
 * Policies
 *   global        any process may take any frame; the victim is the least recently used frame
 *                 in the whole machine (Linux reclaims globally per node / memory cgroup)
 *   equal         local replacement: each process owns frames / n frames
 *   proportional  local replacement: frames in proportion to process size (s_i / S × m)
 *   ws            working-set model (Denning): a process keeps the pages it referenced in its
 *                 last Δ references; if the working sets do not fit, a process is suspended
 *                 (load control) and resumed when there is room
 *   pff           page-fault frequency: a process whose fault rate rises above the upper bound
 *                 gets a frame, one below the lower bound gives one back
 * Prepaging loads the next page of the locality together with the faulting one.
 */

export type MpPolicy = "global" | "equal" | "proportional" | "ws" | "pff";

export interface MpConfig {
  n: number;
  frames: number;
  policy: MpPolicy;
  delta: number;
  pffLow: number;
  pffHigh: number;
  prepage: boolean;
  ticks: number;
  ioTime: number;
}

export interface MpProc {
  pid: number;
  size: number;
  state: "ready" | "running" | "blocked" | "suspended" | "done";
  /** Frames this process may use (local policies). */
  alloc: number;
  resident: number;
  /** Pages referenced in its last Δ references (its working set). */
  ws: number[];
  faults: number;
  refs: number;
  /** Faults in the last PFF window. */
  rate: number;
  /** Current locality: the pages it is using now. */
  locality: number[];
}

export interface MpStep {
  t: number;
  event:
    | "hit"
    | "fault"
    | "ioDone"
    | "idle"
    | "suspend"
    | "resume"
    | "grow"
    | "shrink"
    | "switch";
  pid: number | null;
  page: number | null;
  frame: number | null;
  frames: Array<{ pid: number; page: number } | null>;
  procs: MpProc[];
  ready: number[];
  cpu: number | null;
  disk: { busy: number | null; left: number; queue: number[] };
  stats: { busy: number; ticks: number; faults: number; util: number };
}

/** Deterministic pseudo-random numbers (so every run is the same). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Each process moves through localities: a few neighbouring pages used for a while, then the next. */
export function makeTrace(
  pid: number,
  size: number,
  length: number,
): { page: number; loc: number[] }[] {
  const r = rng(7919 * (pid + 1));
  const out: { page: number; loc: number[] }[] = [];
  let base = 0;
  while (out.length < length) {
    const width = 2 + Math.floor(r() * 3); // 2–4 pages in a locality
    const phase = 18 + Math.floor(r() * 14);
    const loc = Array.from({ length: width }, (_, i) => (base + i) % size);
    for (let k = 0; k < phase && out.length < length; k++) {
      // Mostly sequential through the locality, sometimes a jump inside it.
      const page = r() < 0.75 ? loc[k % width] : loc[Math.floor(r() * width)];
      out.push({ page, loc });
    }
    base = (base + width + Math.floor(r() * 3)) % size;
  }
  return out;
}

export function runMultiprog(cfg: MpConfig): MpStep[] {
  const QUANTUM = 4;
  const WINDOW = 10;
  const procs: MpProc[] = Array.from({ length: cfg.n }, (_, i) => ({
    pid: i + 1,
    size: 20 + 4 * (i % 3),
    state: "ready",
    alloc: 0,
    resident: 0,
    ws: [],
    faults: 0,
    refs: 0,
    rate: 0,
    locality: [],
  }));
  const traces = procs.map((p) => makeTrace(p.pid, p.size, cfg.ticks + 50));
  const pc = procs.map(() => 0);
  const recent: number[][] = procs.map(() => []); // last Δ pages per process
  const windowFaults: number[] = procs.map(() => 0);
  const windowRefs: number[] = procs.map(() => 0);
  const frames: Array<{ pid: number; page: number; last: number } | null> =
    Array.from({ length: cfg.frames }, () => null);
  const ready: number[] = procs.map((p) => p.pid);
  let cpu: number | null = null;
  let slice = 0;
  const disk: { busy: number | null; left: number; queue: number[] } = {
    busy: null,
    left: 0,
    queue: [],
  };
  const want = new Map<number, number>(); // pid → page waiting to be read
  const stats = { busy: 0, ticks: 0, faults: 0, util: 0 };
  const steps: MpStep[] = [];
  const P = (pid: number) => procs[pid - 1];

  // Initial allocation for local policies.
  const totalSize = procs.reduce((a, p) => a + p.size, 0);
  procs.forEach((p) => {
    if (cfg.policy === "equal")
      p.alloc = Math.max(1, Math.floor(cfg.frames / cfg.n));
    else if (cfg.policy === "proportional")
      p.alloc = Math.max(1, Math.floor((p.size / totalSize) * cfg.frames));
    else if (cfg.policy === "pff")
      p.alloc = Math.max(1, Math.floor(cfg.frames / cfg.n));
    else p.alloc = cfg.frames;
  });

  const residentOf = (pid: number) =>
    frames.filter((f) => f?.pid === pid).length;
  const findFrame = (pid: number, page: number) =>
    frames.findIndex((f) => f?.pid === pid && f.page === page);
  const lruOf = (
    pred: (f: { pid: number; page: number; last: number }) => boolean,
  ) => {
    let best = -1;
    frames.forEach((f, i) => {
      if (f && pred(f) && (best < 0 || f.last < frames[best]!.last)) best = i;
    });
    return best;
  };
  /** A frame for pid's new page, following the policy. */
  const frameFor = (pid: number, t: number): number => {
    const free = frames.indexOf(null);
    const local =
      cfg.policy === "equal" ||
      cfg.policy === "proportional" ||
      cfg.policy === "pff";
    if (local && residentOf(pid) >= P(pid).alloc)
      return lruOf((f) => f.pid === pid);
    if (free >= 0) return free;
    if (local) {
      const own = lruOf((f) => f.pid === pid);
      if (own >= 0) return own;
    }
    void t;
    return lruOf(() => true);
  };
  const load = (pid: number, page: number, t: number) => {
    if (findFrame(pid, page) >= 0) return null;
    const f = frameFor(pid, t);
    if (f < 0) return null;
    frames[f] = { pid, page, last: t };
    return f;
  };

  const snapshot = (
    t: number,
    event: MpStep["event"],
    pid: number | null,
    page: number | null,
    frame: number | null,
  ) => {
    procs.forEach((p, i) => {
      p.resident = residentOf(p.pid);
      p.ws = [...new Set(recent[i])].sort((a, b) => a - b);
      p.locality = traces[i][Math.min(pc[i], traces[i].length - 1)].loc;
    });
    steps.push({
      t,
      event,
      pid,
      page,
      frame,
      frames: frames.map((f) => (f ? { pid: f.pid, page: f.page } : null)),
      procs: procs.map((p) => ({
        ...p,
        ws: [...p.ws],
        locality: [...p.locality],
      })),
      ready: [...ready],
      cpu,
      disk: { busy: disk.busy, left: disk.left, queue: [...disk.queue] },
      stats: { ...stats, util: stats.ticks ? stats.busy / stats.ticks : 0 },
    });
  };

  const wsLoadControl = (t: number) => {
    if (cfg.policy !== "ws") return;
    const active = procs.filter((p) => p.state !== "suspended");
    const need = active.reduce(
      (a, p) => a + new Set(recent[p.pid - 1]).size,
      0,
    );
    if (need > cfg.frames && active.length > 1) {
      // Suspend the newest process: all its frames are released.
      const victim = active[active.length - 1];
      victim.state = "suspended";
      remove(ready, victim.pid);
      remove(disk.queue, victim.pid);
      if (cpu === victim.pid) cpu = null;
      frames.forEach((f, i) => {
        if (f?.pid === victim.pid) frames[i] = null;
      });
      snapshot(t, "suspend", victim.pid, null, null);
    } else {
      const sus = procs.find((p) => p.state === "suspended");
      if (
        sus &&
        need + Math.max(2, new Set(recent[sus.pid - 1]).size) <= cfg.frames
      ) {
        sus.state = "ready";
        ready.push(sus.pid);
        snapshot(t, "resume", sus.pid, null, null);
      }
    }
  };
  const remove = (a: number[], x: number) => {
    const i = a.indexOf(x);
    if (i >= 0) a.splice(i, 1);
  };

  for (let t = 0; t < cfg.ticks; t++) {
    stats.ticks++;
    // 1. The SSD finishes a read.
    if (disk.busy !== null) {
      disk.left--;
      if (disk.left <= 0) {
        const pid = disk.busy;
        const page = want.get(pid)!;
        // A process suspended meanwhile does not get the page (its frames were released).
        const f = P(pid).state === "suspended" ? null : load(pid, page, t);
        if (cfg.prepage && f !== null) {
          const loc = traces[pid - 1][pc[pid - 1]].loc;
          const next = loc[(loc.indexOf(page) + 1) % loc.length];
          if (next !== page && frames.indexOf(null) >= 0)
            load(pid, next, t - 1);
        }
        disk.busy = null;
        if (P(pid).state === "blocked") {
          P(pid).state = "ready";
          ready.push(pid);
        }
        snapshot(t, "ioDone", pid, page, f);
      }
    }
    if (disk.busy === null && disk.queue.length) {
      disk.busy = disk.queue.shift()!;
      disk.left = cfg.ioTime;
    }
    // 2. The CPU runs one reference.
    if (cpu === null && ready.length) {
      cpu = ready.shift()!;
      P(cpu).state = "running";
      slice = 0;
    }
    if (cpu === null) {
      snapshot(t, "idle", null, null, null);
      continue;
    }
    stats.busy++;
    const pid = cpu;
    const i = pid - 1;
    const { page } = traces[i][pc[i]];
    const p = P(pid);
    p.refs++;
    windowRefs[i]++;
    const f = findFrame(pid, page);
    if (f >= 0) {
      frames[f]!.last = t;
      pc[i]++;
      recent[i].push(page);
      if (recent[i].length > cfg.delta) recent[i].shift();
      slice++;
      snapshot(t, "hit", pid, page, f);
      if (slice >= QUANTUM) {
        p.state = "ready";
        ready.push(pid);
        cpu = null;
      }
    } else {
      p.faults++;
      stats.faults++;
      windowFaults[i]++;
      p.state = "blocked";
      want.set(pid, page);
      disk.queue.push(pid);
      recent[i].push(page);
      if (recent[i].length > cfg.delta) recent[i].shift();
      cpu = null;
      snapshot(t, "fault", pid, page, null);
    }
    // 3. Working-set model: pages that left a process's window are released.
    if (cfg.policy === "ws") {
      const keep = new Set(recent[i]);
      frames.forEach((fr, k) => {
        if (fr?.pid === pid && !keep.has(fr.page)) frames[k] = null;
      });
      wsLoadControl(t);
    }
    // 4. Page-fault frequency control, once per window of references.
    if (cfg.policy === "pff" && windowRefs[i] >= WINDOW) {
      const rate = windowFaults[i] / windowRefs[i];
      p.rate = rate;
      windowFaults[i] = 0;
      windowRefs[i] = 0;
      const used = procs.reduce((a, q) => a + q.alloc, 0);
      if (rate > cfg.pffHigh && used < cfg.frames) {
        p.alloc++;
        snapshot(t, "grow", pid, null, null);
      } else if (rate < cfg.pffLow && p.alloc > 1) {
        p.alloc--;
        const lru = lruOf((fr) => fr.pid === pid);
        if (residentOf(pid) > p.alloc && lru >= 0) frames[lru] = null;
        snapshot(t, "shrink", pid, null, null);
      }
    }
  }
  return steps;
}

/** CPU utilization for 1…maxN processes under one policy: the thrashing curve. */
export function thrashingCurve(
  base: Omit<MpConfig, "n" | "ticks">,
  maxN = 8,
  ticks = 400,
): number[] {
  return Array.from({ length: maxN }, (_, k) => {
    const st = runMultiprog({ ...base, n: k + 1, ticks });
    return st.at(-1)?.stats.util ?? 0;
  });
}

export const MP_DEFAULT: MpConfig = {
  n: 4,
  frames: 12,
  policy: "global",
  delta: 8,
  pffLow: 0.05,
  pffHigh: 0.25,
  prepage: false,
  ticks: 160,
  ioTime: 6,
};
