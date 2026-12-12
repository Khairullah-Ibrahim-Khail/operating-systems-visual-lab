/**
 * Several programs share one CPU, a few frames of RAM and one SSD (the paging device).
 *
 * The CPU runs the ready programs in turn (round robin, `quantum` references each). One reference is
 * a 20 µs burst of work on one page. A reference to a page that is not in RAM is a page fault: the kernel picks
 * a frame (following the policy), asks the SSD to read the page, and the program waits. This model's
 * SSD reads one page request at a time, in arrival order. While every program waits for the SSD the
 * CPU has nothing to do: when the programs' working sets together no longer fit in the frames, the
 * CPU spends most of its time idle. That collapse of CPU use is thrashing.
 *
 * Policies (Silberschatz §10.5–10.6, Denning 1968):
 *   global        any frame may be taken; the victim is the least recently used page in all of RAM
 *   equal         local: each program owns ⌊m / n⌋ frames and replaces only its own pages (LRU)
 *   proportional  local: program i owns ⌊s_i / S × m⌋ frames, s_i = its size in pages
 *   ws            working-set model: a program keeps the pages it used in its last Δ references;
 *                 pages that leave the window are freed. If the working sets together need more than
 *                 m frames, the newest active program is suspended (all its frames freed) and resumed
 *                 when its working set fits again
 *   pff           page-fault frequency: every `pffWindow` references a program's fault rate is
 *                 compared with the bounds; above `pffHigh` it gets one more frame (if one is left),
 *                 below `pffLow` it gives one back
 * Prepaging: the read for a faulting page also brings the program's next page (page + 1) into a free
 * frame in the same SSD request, if that page is not in RAM and a frame is free.
 *
 * Simplifications, said plainly: all pages are clean (no write-back), a context switch costs nothing,
 * and the SSD serves one request at a time. The engine works in real nanoseconds.
 */

export type MpPolicy = "global" | "equal" | "proportional" | "ws" | "pff";
export const MP_POLICIES: MpPolicy[] = ["global", "equal", "proportional", "ws", "pff"];

export interface MpProgram {
  /** Its pages are 0 … size − 1. */
  size: number;
  refs: number[];
}

export interface ThrashSetup {
  programs: MpProgram[];
  frames: number;
  policy: MpPolicy;
  quantum: number;
  /** Working-set window Δ, in references of that program. */
  delta: number;
  pffWindow: number;
  pffLow: number;
  pffHigh: number;
  prepage: boolean;
}

/** Real times (ns). */
export const MP_NS = {
  /** One reference stands for a burst of the program's own work on one page that is in RAM:
   *  20 µs, about 60,000 instructions at 3 GHz. */
  hit: 20_000,
  /** The kernel's page-fault handler: trap, find the page, pick a frame, queue the read. */
  fault: 400,
  /** One 4 KiB read from an NVMe SSD: submit + flash read and DMA + interrupt (as in the paging lab). */
  read: 80_000,
  /** Each extra page in the same request (prepaging): 4 KiB more at about 3.4 GB/s. */
  extraPage: 1_200,
} as const;

export const MP_LIMITS = { programs: 8, frames: 64, refs: 400, size: 200 } as const;

export type MpKind =
  | "run" // a hit: 1 µs of work
  | "fault" // page not in RAM: the program waits for the SSD
  | "readStart" // the SSD starts reading a page
  | "readDone" // the page is in its frame; the program is ready again
  | "switch" // the CPU starts running another program
  | "idle" // nothing ready: the CPU waits for the SSD
  | "trim" // working-set model: pages that left the window are freed
  | "suspend" // load control: a program is swapped out, its frames freed
  | "resume"
  | "grow" // PFF: one more frame
  | "shrink" // PFF: one frame fewer
  | "done"; // a program finished its references

export type ProgState = "ready" | "running" | "waiting" | "suspended" | "done";

export interface MpFrame {
  prog: number;
  page: number;
  /** The SSD is still filling it. */
  loading: boolean;
  /** Time (ns) of the last reference, for LRU. */
  last: number;
}

export interface MpProgState {
  state: ProgState;
  /** Index of its next reference. */
  pc: number;
  /** Frames it may use (local policies and PFF); null when it may use any. */
  alloc: number | null;
  resident: number;
  /** Distinct pages of its last Δ references (sorted). */
  ws: number[];
  faults: number;
  refs: number;
  /** Fault rate of its last finished PFF window. */
  rate: number | null;
}

export interface MpState {
  frames: (MpFrame | null)[];
  progs: MpProgState[];
  /** Programs ready to run, in order. */
  ready: number[];
  cpu: number | null;
  ssd: { prog: number; pages: number[]; start: number; end: number } | null;
  /** Programs waiting for the SSD after the current read, in order. */
  ssdQueue: number[];
  stats: { busy: number; idle: number; faults: number; hits: number; reads: number };
}

export interface MpStep {
  kind: MpKind;
  /** When it starts (ns). */
  t: number;
  /** How long it lasts (ns); 0 for instant events. */
  dur: number;
  prog: number | null;
  page: number | null;
  /** The frame involved (loaded, freed, evicted into). */
  frame: number | null;
  /** The page thrown out to make room, if any. */
  victim: { prog: number; page: number } | null;
  /** Frames freed by trim / suspend / shrink. */
  freed: number[];
  state: MpState;
}

export interface MpRun {
  steps: MpStep[];
  /** CPU busy time / total time. */
  util: number;
  total: number;
  faults: number;
}

export function validateThrash(s: ThrashSetup): string[] {
  const issues: string[] = [];
  const n = s.programs.length;
  if (n < 1 || n > MP_LIMITS.programs) issues.push(`programs: 1–${MP_LIMITS.programs}`);
  if (!Number.isInteger(s.frames) || s.frames < Math.max(1, n) || s.frames > MP_LIMITS.frames)
    issues.push(`frames: at least one per program, at most ${MP_LIMITS.frames}`);
  if (!Number.isInteger(s.quantum) || s.quantum < 1) issues.push("quantum: at least 1");
  if (!Number.isInteger(s.delta) || s.delta < 1) issues.push("delta: at least 1");
  if (!Number.isInteger(s.pffWindow) || s.pffWindow < 1) issues.push("pffWindow: at least 1");
  if (!(s.pffLow >= 0 && s.pffLow < s.pffHigh && s.pffHigh <= 1)) issues.push("pff bounds: 0 ≤ low < high ≤ 1");
  s.programs.forEach((p, i) => {
    if (!Number.isInteger(p.size) || p.size < 1 || p.size > MP_LIMITS.size) issues.push(`program ${i}: size 1–${MP_LIMITS.size}`);
    if (p.refs.length < 1 || p.refs.length > MP_LIMITS.refs) issues.push(`program ${i}: 1–${MP_LIMITS.refs} references`);
    if (p.refs.some((r) => !Number.isInteger(r) || r < 0 || r >= p.size)) issues.push(`program ${i}: pages 0–${p.size - 1}`);
  });
  return issues;
}

/** Frames per program at the start: equal ⌊m/n⌋, proportional ⌊s_i/S × m⌋ (at least 1), else none. */
export function initialAlloc(policy: MpPolicy, sizes: number[], frames: number): (number | null)[] {
  const n = sizes.length;
  if (policy === "equal" || policy === "pff") return sizes.map(() => Math.max(1, Math.floor(frames / n)));
  if (policy === "proportional") {
    const S = sizes.reduce((a, b) => a + b, 0);
    return sizes.map((s) => Math.max(1, Math.floor((s / S) * frames)));
  }
  return sizes.map(() => null);
}

const sortedSet = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);

export function runThrashing(setup: ThrashSetup): MpRun {
  const issues = validateThrash(setup);
  if (issues.length) throw new Error(`invalid setup: ${issues.join("; ")}`);
  const { programs, policy } = setup;
  const m = setup.frames;
  const local = policy === "equal" || policy === "proportional" || policy === "pff";

  const frames: (MpFrame | null)[] = Array.from({ length: m }, () => null);
  const allocs = initialAlloc(policy, programs.map((p) => p.size), m);
  const progs: MpProgState[] = programs.map((_, i) => ({
    state: "ready",
    pc: 0,
    alloc: allocs[i],
    resident: 0,
    ws: [],
    faults: 0,
    refs: 0,
    rate: null,
  }));
  const recent: number[][] = programs.map(() => []);
  const winRefs = programs.map(() => 0);
  const winFaults = programs.map(() => 0);
  /** Working-set size a suspended program had, to know when it fits again. */
  const suspendedNeed = programs.map(() => 0);
  const ready: number[] = programs.map((_, i) => i);
  let cpu: number | null = null;
  let slice = 0;
  // Set inside the helpers below, so TypeScript must not narrow it to null in the loop.
  let ssd = null as MpState["ssd"];
  const ssdQueue: { prog: number; pages: number[] }[] = [];
  const stats = { busy: 0, idle: 0, faults: 0, hits: 0, reads: 0 };
  const steps: MpStep[] = [];
  let t = 0;

  const residentOf = (p: number) => frames.reduce((a, f) => a + (f?.prog === p ? 1 : 0), 0);
  const frameOf = (p: number, page: number) => frames.findIndex((f) => f?.prog === p && f.page === page);
  const lru = (pred: (f: MpFrame) => boolean) => {
    let best = -1;
    frames.forEach((f, i) => {
      if (f && !f.loading && pred(f) && (best < 0 || f.last < frames[best]!.last)) best = i;
    });
    return best;
  };

  const snap = (): MpState => ({
    frames: frames.map((f) => (f ? { ...f } : null)),
    progs: progs.map((p, i) => ({ ...p, resident: residentOf(i), ws: sortedSet(recent[i]) })),
    ready: [...ready],
    cpu,
    ssd: ssd ? { ...ssd, pages: [...ssd.pages] } : null,
    ssdQueue: ssdQueue.map((q) => q.prog),
    stats: { ...stats },
  });
  const push = (kind: MpKind, at: number, dur: number, extra: Partial<Omit<MpStep, "kind" | "t" | "dur" | "state">> = {}) => {
    steps.push({ kind, t: at, dur, prog: null, page: null, frame: null, victim: null, freed: [], ...extra, state: snap() });
  };

  const free = (idx: number[]) => idx.forEach((i) => (frames[i] = null));
  const remove = (a: number[], x: number) => {
    const i = a.indexOf(x);
    if (i >= 0) a.splice(i, 1);
  };

  /** A frame for program p's new page. */
  const frameFor = (p: number): { frame: number; victim: MpFrame | null } => {
    const alloc = progs[p].alloc;
    if (local && alloc !== null && residentOf(p) >= alloc) {
      const own = lru((f) => f.prog === p);
      return { frame: own, victim: frames[own] };
    }
    const empty = frames.indexOf(null);
    if (empty >= 0) return { frame: empty, victim: null };
    if (local) {
      const own = lru((f) => f.prog === p);
      if (own >= 0) return { frame: own, victim: frames[own] };
    }
    const any = lru(() => true);
    return { frame: any, victim: any >= 0 ? frames[any] : null };
  };

  const startRead = () => {
    if (ssd || !ssdQueue.length) return;
    const q = ssdQueue.shift()!;
    ssd = { prog: q.prog, pages: q.pages, start: t, end: t + MP_NS.read + (q.pages.length - 1) * MP_NS.extraPage };
    stats.reads++;
    push("readStart", t, 0, { prog: q.prog, page: q.pages[0], frame: frameOf(q.prog, q.pages[0]) });
  };

  const finishRead = () => {
    const r = ssd!;
    t = Math.max(t, r.end);
    for (const page of r.pages) {
      const f = frameOf(r.prog, page);
      if (f >= 0) frames[f]!.loading = false;
    }
    ssd = null;
    const p = progs[r.prog];
    if (p.state === "waiting") {
      p.state = "ready";
      ready.push(r.prog);
    }
    push("readDone", t, 0, { prog: r.prog, page: r.pages[0], frame: frameOf(r.prog, r.pages[0]) });
    startRead();
  };

  /** After program p's reference: its working set, trimming and load control (ws), and PFF. */
  const afterRef = (p: number, page: number, fault: boolean) => {
    recent[p].push(page);
    if (recent[p].length > setup.delta) recent[p].shift();
    if (policy === "ws") {
      const keep = new Set(recent[p]);
      const out: number[] = [];
      frames.forEach((f, i) => {
        if (f && f.prog === p && !f.loading && !keep.has(f.page)) out.push(i);
      });
      if (out.length) {
        free(out);
        push("trim", t, 0, { prog: p, freed: out });
      }
      const active = progs.map((_, i) => i).filter((i) => progs[i].state !== "suspended" && progs[i].state !== "done");
      const need = active.reduce((a, i) => a + new Set(recent[i]).size, 0);
      if (need > m && active.length > 1) {
        const v = active[active.length - 1];
        suspendedNeed[v] = new Set(recent[v]).size;
        const out2: number[] = [];
        frames.forEach((f, i) => {
          if (f?.prog === v) out2.push(i);
        });
        free(out2);
        progs[v].state = "suspended";
        remove(ready, v);
        const qi = ssdQueue.findIndex((q) => q.prog === v);
        if (qi >= 0) ssdQueue.splice(qi, 1);
        if (cpu === v) cpu = null;
        push("suspend", t, 0, { prog: v, freed: out2 });
      } else {
        const s = progs.findIndex((q) => q.state === "suspended");
        if (s >= 0 && need + Math.max(1, suspendedNeed[s]) <= m) {
          progs[s].state = "ready";
          ready.push(s);
          push("resume", t, 0, { prog: s });
        }
      }
    }
    if (policy === "pff") {
      winRefs[p]++;
      if (fault) winFaults[p]++;
      if (winRefs[p] >= setup.pffWindow) {
        const rate = winFaults[p] / winRefs[p];
        progs[p].rate = rate;
        winRefs[p] = 0;
        winFaults[p] = 0;
        const used = progs.reduce((a, q) => a + (q.alloc ?? 0), 0);
        if (rate > setup.pffHigh && used < m) {
          progs[p].alloc!++;
          push("grow", t, 0, { prog: p });
        } else if (rate < setup.pffLow && progs[p].alloc! > 1) {
          progs[p].alloc!--;
          const out: number[] = [];
          if (residentOf(p) > progs[p].alloc!) {
            const v = lru((f) => f.prog === p);
            if (v >= 0) out.push(v);
          }
          free(out);
          push("shrink", t, 0, { prog: p, freed: out });
        }
      }
    }
  };

  const liveCount = () => progs.filter((p) => p.state !== "done").length;
  let guard = 0;
  while (liveCount() > 0) {
    if (++guard > 200_000) throw new Error("simulation did not finish");
    if (ssd && ssd.end <= t) {
      finishRead();
      continue;
    }
    if (cpu === null) {
      if (ready.length) {
        cpu = ready.shift()!;
        progs[cpu].state = "running";
        slice = 0;
        push("switch", t, 0, { prog: cpu });
        continue;
      }
      if (ssd) {
        const dur = ssd.end - t;
        stats.idle += dur;
        push("idle", t, dur);
        t = ssd.end;
        continue;
      }
      // Nothing ready and the SSD is free: only suspended programs are left. Resume one.
      const s = progs.findIndex((q) => q.state === "suspended");
      if (s < 0) break;
      progs[s].state = "ready";
      ready.push(s);
      push("resume", t, 0, { prog: s });
      continue;
    }

    const p = cpu;
    const prog = programs[p];
    const st = progs[p];
    const page = prog.refs[st.pc];
    const f = frameOf(p, page);
    if (f >= 0 && !frames[f]!.loading) {
      frames[f]!.last = t;
      st.refs++;
      st.pc++;
      stats.hits++;
      stats.busy += MP_NS.hit;
      push("run", t, MP_NS.hit, { prog: p, page, frame: f });
      t += MP_NS.hit;
      slice++;
      afterRef(p, page, false);
      if (st.pc >= prog.refs.length) {
        st.state = "done";
        const out: number[] = [];
        frames.forEach((fr, i) => {
          if (fr?.prog === p) out.push(i);
        });
        free(out);
        if (cpu === p) cpu = null;
        push("done", t, 0, { prog: p, freed: out });
      } else if (cpu === p && slice >= setup.quantum) {
        st.state = "ready";
        ready.push(p);
        cpu = null;
      }
      continue;
    }

    // Page fault.
    st.faults++;
    st.refs++;
    stats.faults++;
    stats.busy += MP_NS.fault;
    const { frame, victim } = frameFor(p);
    const pages = [page];
    frames[frame] = { prog: p, page, loading: true, last: t };
    if (setup.prepage && page + 1 < prog.size && frameOf(p, page + 1) < 0) {
      const empty = frames.indexOf(null);
      const roomLocal = !local || st.alloc === null || residentOf(p) < st.alloc;
      if (empty >= 0 && roomLocal) {
        frames[empty] = { prog: p, page: page + 1, loading: true, last: t - 1 };
        pages.push(page + 1);
      }
    }
    st.state = "waiting";
    cpu = null;
    ssdQueue.push({ prog: p, pages });
    push("fault", t, MP_NS.fault, { prog: p, page, frame, victim: victim ? { prog: victim.prog, page: victim.page } : null });
    t += MP_NS.fault;
    afterRef(p, page, true);
    startRead();
  }

  const total = t;
  return { steps, util: total ? stats.busy / total : 0, total, faults: stats.faults };
}

/** A program that moves through localities: `loops` passes over each group of `width` pages. */
export function localityProgram(start: number, groups: number, width: number, loops: number, size = 40): MpProgram {
  const refs: number[] = [];
  for (let g = 0; g < groups; g++)
    for (let l = 0; l < loops; l++) for (let k = 0; k < width; k++) refs.push((start + g * width + k) % size);
  return { size, refs };
}

/** The lab's programs: each walks through 4 localities of 3 pages, 8 passes over each. */
export const MP_PROGRAMS: MpProgram[] = Array.from({ length: MP_LIMITS.programs }, (_, i) => localityProgram(i * 3, 4, 3, 8));

export const MP_DEFAULT: Omit<ThrashSetup, "programs"> = {
  frames: 12,
  policy: "global",
  quantum: 4,
  delta: 6,
  pffWindow: 6,
  pffLow: 0.1,
  pffHigh: 0.34,
  prepage: false,
};

/** CPU use with the first 1 … max programs: the thrashing curve. */
export function thrashingCurve(base: Omit<ThrashSetup, "programs">, programs = MP_PROGRAMS): number[] {
  return programs.map((_, k) => runThrashing({ ...base, programs: programs.slice(0, k + 1) }).util);
}
