/**
 * Demand paging with page replacement, followed through the real hardware and kernel path
 * (Silberschatz §10.2–10.4; Stallings §8.2 for the enhanced clock).
 *
 * One process runs a reference string. Every page starts on the SSD (its program file or swap).
 * Each reference goes:
 *   Reference — the core issues the access; the TLB is checked; on a miss the MMU reads the
 *               page-table entry (PTE) from RAM. Present → the access completes. Not present →
 *               the CPU raises a page fault (#PF) and writes the address into CR2.
 *   Choose    — the kernel takes a free frame, or runs the replacement algorithm to pick a victim.
 *   Evict     — the victim's PTE is cleared and its TLB entry invalidated (invlpg). A dirty victim
 *               is written to the SSD first (two transfers, as in Silberschatz §10.4.1); a clean
 *               one is dropped, because the SSD already holds an identical copy.
 *   Load      — the kernel asks the SSD to read the page (NVMe doorbell), the SSD copies it into
 *               the frame by DMA and raises an MSI-X interrupt, the PTE is filled in, the TLB is
 *               refilled and the instruction runs again.
 *
 * Reference bit: the MMU sets the PTE's Accessed bit whenever a page walk loads a translation.
 * When the clock algorithms clear the bit they also invalidate the page's TLB entry, so the next
 * use walks again and sets the bit again: the bit is then exactly "used since last cleared", as
 * the textbook algorithms assume.
 *
 * Simplified: one process, no CPU caches (every memory read goes to RAM), the kernel writes a
 * dirty victim right at fault time (real kernels write dirty pages ahead of time in the
 * background, so a fault usually waits only for the read).
 */

export type PagingAlgo = "fifo" | "second" | "clock" | "enhanced" | "lru" | "opt" | "lfu" | "mfu";
export const PAGING_ALGOS: readonly PagingAlgo[] = ["fifo", "second", "clock", "enhanced", "lru", "opt", "lfu", "mfu"];

export type PagingPhase = "reference" | "choose" | "evict" | "load";
export const PAGING_PHASES: readonly PagingPhase[] = ["reference", "choose", "evict", "load"];

export interface PRef {
  page: number;
  write: boolean;
}

export interface PagingSetup {
  refs: PRef[];
  frames: number;
  algo: PagingAlgo;
  tlbSize: number;
}

export type PagingKind =
  | "ref"
  | "tlbHit"
  | "tlbMiss"
  | "pteRead"
  | "dirtySet"
  | "access"
  | "fault"
  | "freeFrame"
  | "scan"
  | "victim"
  | "unmap"
  | "writeSubmit"
  | "writeBack"
  | "writeIrq"
  | "drop"
  | "readSubmit"
  | "readIn"
  | "readIrq"
  | "map"
  | "tlbFill"
  | "retry";

export interface PFrame {
  page: number;
  /** Referenced (Accessed) bit in the PTE. */
  r: 0 | 1;
  /** Dirty bit in the PTE. */
  d: 0 | 1;
  /** Reference index when the page was loaded. */
  loaded: number;
  /** Reference index of the last use. */
  lastUse: number;
  /** References since the page was loaded. */
  count: number;
}

export interface PagingState {
  frames: Array<PFrame | null>;
  /** Clock hand (clock, enhanced clock). */
  hand: number;
  /** Frames in load order, oldest first (FIFO, second chance). */
  queue: number[];
  /** Pages in the TLB, most recent first. */
  tlb: number[];
  /** Last page-fault address register: the page that faulted, or null. */
  cr2: number | null;
  stats: {
    refs: number;
    hits: number;
    faults: number;
    writeBacks: number;
    drops: number;
    /** Real time of everything so far, ns. */
    ns: number;
  };
}

export interface PagingStep {
  kind: PagingKind;
  phase: PagingPhase;
  /** Reference index in the string. */
  t: number;
  page: number;
  write: boolean;
  /** Frame this step works on. */
  frame?: number;
  /** Page leaving RAM (victim, unmap, write-back, drop). */
  victim?: number;
  /**
   * What the algorithm compared for each frame when it chose (victim step): load time (FIFO),
   * last use (LRU), next use or null = never (OPT), count (LFU, MFU), or the (R, D) class (enhanced).
   */
  scores?: Array<number | null>;
  /** Extra facts: scan action, enhanced-clock pass, why. */
  data: Record<string, string | number>;
  /** Real time this step takes, ns. */
  ns: number;
  /** Full state after the step. */
  state: PagingState;
}

/** Clock of the simulated core. */
export const PAGING_GHZ = 4;
const cyc = (c: number) => c / PAGING_GHZ;

/**
 * Real costs, ns. RAM ≈ 250 cycles at 4 GHz. NVMe 4 KiB random read ≈ 60–100 µs, write ≈ 15–20 µs
 * (to the SSD's write cache). The kernel's own bookkeeping is a fraction of a microsecond and
 * varies by kernel; the figures below are typical, and tiny next to the SSD.
 */
export const PAGING_NS: Record<PagingKind, number> = {
  ref: 0,
  tlbHit: cyc(1),
  tlbMiss: cyc(1),
  pteRead: cyc(250),
  dirtySet: cyc(250),
  access: cyc(250),
  fault: 400,
  freeFrame: 100,
  scan: 20,
  victim: 100,
  unmap: 100,
  writeSubmit: 1_500,
  writeBack: 15_000,
  writeIrq: 3_500,
  drop: 300,
  readSubmit: 1_500,
  readIn: 75_000,
  readIrq: 3_500,
  map: 50,
  tlbFill: cyc(1),
  retry: cyc(250),
};

export const PAGING_LIMITS = { frames: 8, refs: 30, page: 9, tlb: 8 } as const;

export interface PagingIssue {
  field: "refs" | "frames" | "tlbSize" | "algo";
  key: string;
  params?: Record<string, number>;
}

export function validatePaging(s: PagingSetup): PagingIssue[] {
  const out: PagingIssue[] = [];
  if (!PAGING_ALGOS.includes(s.algo)) out.push({ field: "algo", key: "algo" });
  if (!Number.isInteger(s.frames) || s.frames < 1 || s.frames > PAGING_LIMITS.frames)
    out.push({ field: "frames", key: "range", params: { min: 1, max: PAGING_LIMITS.frames } });
  if (!Number.isInteger(s.tlbSize) || s.tlbSize < 1 || s.tlbSize > PAGING_LIMITS.tlb)
    out.push({ field: "tlbSize", key: "range", params: { min: 1, max: PAGING_LIMITS.tlb } });
  if (s.refs.length === 0) out.push({ field: "refs", key: "empty" });
  if (s.refs.length > PAGING_LIMITS.refs) out.push({ field: "refs", key: "tooMany", params: { max: PAGING_LIMITS.refs } });
  if (s.refs.some((r) => !Number.isInteger(r.page) || r.page < 0 || r.page > PAGING_LIMITS.page))
    out.push({ field: "refs", key: "page", params: { max: PAGING_LIMITS.page } });
  return out;
}

/** "7 0w 1 2" → page 7 read, page 0 written, page 1 read, page 2 read. Bad tokens are ignored. */
export function parsePagingRefs(text: string): PRef[] {
  return text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((tok) => {
      const m = /^(\d)(w?)$/i.exec(tok);
      return m ? { page: Number(m[1]), write: m[2] !== "" } : null;
    })
    .filter((r): r is PRef => r !== null);
}

export const formatPagingRefs = (refs: PRef[]) => refs.map((r) => `${r.page}${r.write ? "w" : ""}`).join(" ");

/** Silberschatz Fig. 10.12, with some writes so that dirty pages appear. Writes do not change the fault counts. */
export const PAGING_REFS = "7 0w 1 2 0 3w 0 4 2 3 0w 3 2 1 2w 0 1 7 0 1";
/** Belady's anomaly string: FIFO makes 9 faults with 3 frames and 10 with 4. */
export const BELADY_STRING = "1 2 3 4 1 2 5 1 2 3 4 5";

/** Runs the whole reference string. Throws on invalid input; call validatePaging first. */
export function runPaging(setup: PagingSetup): PagingStep[] {
  const issues = validatePaging(setup);
  if (issues.length) throw new Error(`invalid paging setup: ${issues.map((i) => i.field).join(", ")}`);
  const { refs, frames: n, algo, tlbSize } = setup;
  const st: PagingState = {
    frames: Array.from({ length: n }, () => null),
    hand: 0,
    queue: [],
    tlb: [],
    cr2: null,
    stats: { refs: 0, hits: 0, faults: 0, writeBacks: 0, drops: 0, ns: 0 },
  };
  const steps: PagingStep[] = [];
  let cur: { t: number; page: number; write: boolean } = { t: 0, page: 0, write: false };
  const snap = (): PagingState => ({
    frames: st.frames.map((f) => (f ? { ...f } : null)),
    hand: st.hand,
    queue: [...st.queue],
    tlb: [...st.tlb],
    cr2: st.cr2,
    stats: { ...st.stats },
  });
  const push = (kind: PagingKind, phase: PagingPhase, extra: Partial<Pick<PagingStep, "frame" | "victim" | "scores" | "data">> = {}) => {
    const ns = PAGING_NS[kind];
    st.stats.ns += ns;
    steps.push({ kind, phase, t: cur.t, page: cur.page, write: cur.write, data: {}, ...extra, ns, state: snap() });
  };
  const frameOf = (page: number) => st.frames.findIndex((f) => f?.page === page);
  const tlbTouch = (page: number) => {
    st.tlb = [page, ...st.tlb.filter((p) => p !== page)].slice(0, tlbSize);
  };
  const tlbDrop = (page: number) => {
    st.tlb = st.tlb.filter((p) => p !== page);
  };
  const nextUse = (page: number, t: number) => {
    const k = refs.findIndex((r, i) => i > t && r.page === page);
    return k < 0 ? null : k;
  };
  /** The write or read of a page that is in a frame, after its translation is in the TLB. */
  const use = (f: number, t: number, write: boolean) => {
    const fr = st.frames[f]!;
    fr.lastUse = t;
    if (write && fr.d === 0) {
      // First write: the MMU sets the Dirty bit in the PTE.
      fr.d = 1;
      push("dirtySet", "reference", { frame: f });
    }
  };

  /** Clock / second chance: one look at a frame. Clearing R also invalidates its TLB entry. */
  const giveSecondChance = (f: number, data: Record<string, string | number>) => {
    const fr = st.frames[f]!;
    fr.r = 0;
    const flushed = st.tlb.includes(fr.page);
    tlbDrop(fr.page);
    push("scan", "choose", { frame: f, data: { ...data, action: "clear", flushed: flushed ? 1 : 0 } });
  };

  const chooseVictim = (t: number): number => {
    const idx = st.frames.map((_, i) => i);
    const fr = (i: number) => st.frames[i]!;
    let f: number;
    let scores: Array<number | null> | undefined;
    switch (algo) {
      case "fifo":
        scores = idx.map((i) => fr(i).loaded);
        f = st.queue[0];
        break;
      case "lru":
        scores = idx.map((i) => fr(i).lastUse);
        f = idx.reduce((a, b) => (fr(b).lastUse < fr(a).lastUse ? b : a));
        break;
      case "opt": {
        scores = idx.map((i) => nextUse(fr(i).page, t));
        const far = (i: number) => scores![i] ?? Infinity;
        // Never used again counts as furthest; ties: the earliest loaded.
        f = idx.reduce((a, b) => (far(b) > far(a) || (far(b) === far(a) && fr(b).loaded < fr(a).loaded) ? b : a));
        break;
      }
      case "lfu":
      case "mfu": {
        scores = idx.map((i) => fr(i).count);
        const better = (b: number, a: number) =>
          (algo === "lfu" ? fr(b).count < fr(a).count : fr(b).count > fr(a).count) ||
          (fr(b).count === fr(a).count && fr(b).loaded < fr(a).loaded);
        f = idx.reduce((a, b) => (better(b, a) ? b : a));
        break;
      }
      case "second":
        // The oldest page with R = 1 goes to the back of the queue with R cleared.
        while (fr(st.queue[0]).r === 1) {
          const head = st.queue.shift()!;
          st.queue.push(head);
          giveSecondChance(head, {});
        }
        f = st.queue[0];
        break;
      case "clock":
        while (fr(st.hand).r === 1) {
          giveSecondChance(st.hand, { hand: st.hand });
          st.hand = (st.hand + 1) % n;
        }
        f = st.hand;
        st.hand = (st.hand + 1) % n;
        break;
      case "enhanced": {
        // Stallings §8.2: (1) one full turn looking for (R=0, D=0), changing nothing;
        // (2) one full turn looking for (0, 1), clearing R on every frame passed;
        // repeat (1) and (2) — after a full step (2) every R is 0, so a victim is found.
        scores = idx.map((i) => fr(i).r * 2 + fr(i).d);
        let found = -1;
        for (let round = 0; found < 0 && round < 2; round++) {
          for (const pass of [1, 2] as const) {
            for (let k = 0; k < n; k++) {
              const h = st.hand;
              const want = pass === 1 ? 0 : 1;
              if (fr(h).r === 0 && fr(h).d === want) {
                found = h;
                break;
              }
              if (pass === 2) giveSecondChance(h, { hand: h, pass: 2 });
              else push("scan", "choose", { frame: h, data: { hand: h, pass: 1, action: "skip", cls: fr(h).r * 2 + fr(h).d } });
              st.hand = (h + 1) % n;
            }
            if (found >= 0) break;
          }
        }
        f = found;
        st.hand = (f + 1) % n;
        break;
      }
    }
    push("victim", "choose", { frame: f, victim: fr(f).page, scores, data: { r: fr(f).r, d: fr(f).d } });
    return f;
  };

  refs.forEach((rf, t) => {
    cur = { t, page: rf.page, write: rf.write };
    st.stats.refs++;
    push("ref", "reference");
    let f = frameOf(rf.page);
    if (st.tlb.includes(rf.page)) {
      // A page in the TLB is in RAM and already has R = 1 (clearing R removes the TLB entry).
      tlbTouch(rf.page);
      st.stats.hits++;
      fr(f).count++;
      push("tlbHit", "reference", { frame: f });
      use(f, t, rf.write);
      push("access", "reference", { frame: f });
      return;
    }
    push("tlbMiss", "reference");
    if (f >= 0) {
      // The page walk finds a present PTE and sets the Accessed bit.
      const p = fr(f);
      p.r = 1;
      p.count++;
      st.stats.hits++;
      push("pteRead", "reference", { frame: f, data: { present: 1 } });
      tlbTouch(rf.page);
      push("tlbFill", "reference", { frame: f });
      use(f, t, rf.write);
      push("access", "reference", { frame: f });
      return;
    }
    push("pteRead", "reference", { data: { present: 0 } });
    st.stats.faults++;
    st.cr2 = rf.page;
    push("fault", "reference");

    f = st.frames.indexOf(null);
    if (f >= 0) {
      push("freeFrame", "choose", { frame: f });
      if (algo === "clock" || algo === "enhanced") st.hand = (f + 1) % n;
    } else {
      f = chooseVictim(t);
      const v = fr(f);
      // The victim's translation must go before its frame is reused.
      tlbDrop(v.page);
      st.queue = st.queue.filter((q) => q !== f);
      push("unmap", "evict", { frame: f, victim: v.page });
      if (v.d === 1) {
        push("writeSubmit", "evict", { frame: f, victim: v.page });
        push("writeBack", "evict", { frame: f, victim: v.page });
        st.stats.writeBacks++;
        push("writeIrq", "evict", { frame: f, victim: v.page });
      } else {
        st.stats.drops++;
        push("drop", "evict", { frame: f, victim: v.page });
      }
      st.frames[f] = null;
    }
    push("readSubmit", "load", { frame: f });
    // The SSD's DMA fills the frame; the new page starts clean and referenced.
    st.frames[f] = { page: rf.page, r: 1, d: 0, loaded: t, lastUse: t, count: 1 };
    st.queue.push(f);
    push("readIn", "load", { frame: f });
    push("readIrq", "load", { frame: f });
    push("map", "load", { frame: f });
    tlbTouch(rf.page);
    push("tlbFill", "load", { frame: f });
    use(f, t, rf.write);
    st.cr2 = null;
    push("retry", "load", { frame: f });
  });
  return steps;

  function fr(i: number) {
    return st.frames[i]!;
  }
}

/** One reference summarised from its steps. */
export interface PagingRefStory {
  t: number;
  from: number;
  to: number;
  page: number;
  write: boolean;
  fault: boolean;
  victim: number | null;
  dirtyVictim: boolean;
  ns: number;
  phaseNs: Record<PagingPhase, number>;
}

export function pagingStories(steps: PagingStep[]): PagingRefStory[] {
  const out: PagingRefStory[] = [];
  steps.forEach((s, i) => {
    let a = out[out.length - 1];
    if (!a || a.t !== s.t) {
      a = { t: s.t, from: i, to: i, page: s.page, write: s.write, fault: false, victim: null, dirtyVictim: false, ns: 0, phaseNs: { reference: 0, choose: 0, evict: 0, load: 0 } };
      out.push(a);
    }
    a.to = i;
    a.ns += s.ns;
    a.phaseNs[s.phase] += s.ns;
    if (s.kind === "fault") a.fault = true;
    if (s.kind === "victim") a.victim = s.victim ?? null;
    if (s.kind === "writeBack") a.dirtyVictim = true;
  });
  return out;
}
