/**
 * How real kernels choose which page to take out of RAM, on a single process's anonymous pages.
 *
 * Shared hardware: every PTE has an Accessed bit (set by the MMU when the page walk loads the
 * translation) and a Dirty bit (set on the first write). Kernels read and clear the Accessed bit
 * to learn which pages were used recently; the Dirty bit tells them whether a copy must be written.
 *
 * Linux (two-list LRU, mm/vmscan.c): new anonymous pages go to the head of the inactive list
 * (since 5.9). kswapd wakes when free memory falls below the low watermark and scans the inactive
 * list from its tail: a page whose Accessed bit is set gets a second chance on the active list
 * (bit cleared); otherwise it is reclaimed — written to swap if it has no up-to-date swap copy,
 * or simply dropped if it was swapped in and not modified since (swap cache). When the inactive
 * list gets smaller than the active list, pages move from the active tail to the inactive head.
 * A first read of never-written anonymous memory maps the shared zero page (no frame is used);
 * the first write then gets a private zeroed frame.
 *
 * Windows (working sets, Windows Internals ch. 5): each process has a working set. A new private
 * page is a demand-zero fault and counts as modified (it has no copy on disk). When available
 * memory runs low the working-set manager ages the pages by their Accessed bits and trims the
 * oldest: a clean page goes to the standby list, a dirty one to the modified list — both stay in
 * RAM. The modified page writer writes modified pages to pagefile.sys and moves them to standby.
 * A fault on a page still on the standby or modified list is a soft fault (no disk read); new
 * pages take frames from the free list, then repurpose the oldest standby page.
 *
 * Simplified: one process, small frame counts, the background threads run right when needed.
 */

export type ReclaimOs = "linux" | "windows";
export interface Ref {
  page: number;
  write: boolean;
}

export type ReclaimKind =
  | "hit"
  | "fault"
  | "zeroPage"
  | "zeroFill"
  | "swapIn"
  | "softFault"
  | "kswapd"
  | "deactivate"
  | "activate"
  | "swapOut"
  | "drop"
  | "age"
  | "trim"
  | "write"
  | "repurpose";

export interface FrameState {
  page: number;
  a: 0 | 1;
  d: 0 | 1;
  /** Which kernel list the page is on. */
  list: "active" | "inactive" | "ws" | "standby" | "modified";
}

export interface ReclaimStep {
  kind: ReclaimKind;
  /** Index of the reference being served. */
  t: number;
  ref: Ref;
  /** Page this step is about (the referenced page, or the victim). */
  page: number;
  frame?: number;
  data: Record<string, string | number>;
  frames: Array<FrameState | null>;
  lists: {
    active: number[];
    inactive: number[];
    ws: Array<{ page: number; age: number }>;
    standby: number[];
    modified: number[];
    free: number[];
    /** Linux: pages mapped to the shared zero page (read, never written). */
    zero: number[];
  };
  /** Pages that have an up-to-date copy in swap / pagefile.sys. */
  swap: number[];
  stats: {
    refs: number;
    hits: number;
    minor: number;
    major: number;
    writes: number;
  };
}

/** "7 0 1w 2" → page 7 read, page 0 read, page 1 written, page 2 read. */
export function parseRefs(text: string): Ref[] {
  return text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((tok) => {
      const m = /^(\d{1,2})(w?)$/i.exec(tok);
      return m ? { page: Number(m[1]), write: m[2] !== "" } : null;
    })
    .filter((r): r is Ref => r !== null)
    .slice(0, 30);
}

interface Pte {
  frame?: number;
  a: 0 | 1;
  d: 0 | 1;
  swap: boolean;
  zero?: boolean;
  where?: "ws" | "standby" | "modified";
}

export function runReclaim(
  os: ReclaimOs,
  refs: Ref[],
  nFrames: number,
): ReclaimStep[] {
  const frames: Array<number | null> = Array.from(
    { length: nFrames },
    () => null,
  );
  const pte = new Map<number, Pte>();
  const active: number[] = [];
  const inactive: number[] = [];
  const ws: Array<{ page: number; age: number }> = [];
  const standby: number[] = [];
  const modified: number[] = [];
  const free: number[] = frames.map((_, i) => i);
  const stats = { refs: 0, hits: 0, minor: 0, major: 0, writes: 0 };
  const steps: ReclaimStep[] = [];
  let t = 0;

  const listOf = (p: number): FrameState["list"] => {
    const e = pte.get(p)!;
    if (os === "windows") return e.where ?? "ws";
    return active.includes(p) ? "active" : "inactive";
  };
  const push = (
    kind: ReclaimKind,
    page: number,
    extra: { frame?: number; data?: ReclaimStep["data"] } = {},
  ) =>
    steps.push({
      kind,
      t,
      ref: refs[t],
      page,
      frame: extra.frame,
      data: extra.data ?? {},
      frames: frames.map((p) =>
        p === null
          ? null
          : { page: p, a: pte.get(p)!.a, d: pte.get(p)!.d, list: listOf(p) },
      ),
      lists: {
        active: [...active],
        inactive: [...inactive],
        ws: ws.map((w) => ({ ...w })),
        standby: [...standby],
        modified: [...modified],
        free: [...free],
        zero: [...pte.entries()].filter(([, e]) => e.zero).map(([p]) => p),
      },
      swap: [...pte.entries()].filter(([, e]) => e.swap).map(([p]) => p),
      stats: { ...stats },
    });
  const remove = (list: number[], p: number) => {
    const i = list.indexOf(p);
    if (i >= 0) list.splice(i, 1);
  };
  const release = (p: number) => {
    const e = pte.get(p)!;
    const f = e.frame!;
    frames[f] = null;
    e.frame = undefined;
    e.a = 0;
    free.push(f);
    return f;
  };

  // ---- Linux: reclaim one page from the inactive tail (shrink_inactive_list) ----
  const linuxReclaimOne = () => {
    for (let guard = 0; guard < 64; guard++) {
      if (inactive.length === 0 || inactive.length < active.length) {
        // Rebalance: the active tail moves to the inactive head, its Accessed bit cleared.
        const p = active.pop()!;
        pte.get(p)!.a = 0;
        inactive.unshift(p);
        push("deactivate", p, { frame: pte.get(p)!.frame });
        continue;
      }
      const p = inactive[inactive.length - 1];
      const e = pte.get(p)!;
      if (e.a) {
        // Referenced since the last scan: second chance on the active list.
        e.a = 0;
        inactive.pop();
        active.unshift(p);
        push("activate", p, { frame: e.frame });
        continue;
      }
      inactive.pop();
      const f = e.frame!;
      if (e.d || !e.swap) {
        e.swap = true;
        e.d = 0;
        stats.writes++;
        release(p);
        push("swapOut", p, { frame: f });
      } else {
        release(p);
        push("drop", p, { frame: f });
      }
      return;
    }
  };

  // ---- Windows: working-set manager and modified page writer ----
  const windowsTrim = () => {
    // Aging pass over the working set.
    for (const w of ws) {
      const e = pte.get(w.page)!;
      if (e.a) {
        w.age = 0;
        e.a = 0;
      } else w.age++;
    }
    push("age", -1);
    const oldest = ws.reduce((a, b) => (b.age > a.age ? b : a));
    ws.splice(ws.indexOf(oldest), 1);
    const e = pte.get(oldest.page)!;
    if (e.d) {
      e.where = "modified";
      modified.push(oldest.page);
    } else {
      e.where = "standby";
      standby.push(oldest.page);
    }
    push("trim", oldest.page, {
      frame: e.frame,
      data: { to: e.where, age: oldest.age },
    });
    while (modified.length) {
      const p = modified.shift()!;
      const m = pte.get(p)!;
      m.swap = true;
      m.d = 0;
      m.where = "standby";
      standby.push(p);
      stats.writes++;
      push("write", p, { frame: m.frame });
    }
  };
  const windowsFrame = (): number => {
    if (free.length) return free.shift()!;
    if (!standby.length) windowsTrim();
    // Repurpose the oldest standby page: its contents now exist only in pagefile.sys.
    const v = standby.shift()!;
    const e = pte.get(v)!;
    e.where = undefined;
    const f = release(v);
    free.splice(free.indexOf(f), 1);
    push("repurpose", v, { frame: f });
    return f;
  };

  refs.forEach((r, i) => {
    t = i;
    stats.refs++;
    const e = pte.get(r.page);
    const resident =
      e?.frame !== undefined && (os === "linux" || e.where === "ws");
    if (resident) {
      e!.a = 1;
      if (r.write) e!.d = 1;
      stats.hits++;
      push("hit", r.page, { frame: e!.frame });
      return;
    }
    if (os === "linux" && e?.zero && !r.write) {
      stats.hits++;
      push("hit", r.page, { data: { zero: 1 } });
      return;
    }
    if (os === "windows" && e?.frame !== undefined) {
      // Still in RAM on the standby or modified list: soft fault, no disk read.
      const from = e.where!;
      remove(from === "standby" ? standby : modified, r.page);
      e.where = "ws";
      e.a = 1;
      if (r.write) e.d = 1;
      ws.push({ page: r.page, age: 0 });
      stats.minor++;
      push("softFault", r.page, { frame: e.frame, data: { from } });
      return;
    }
    const major = !!e?.swap;
    push("fault", r.page, {
      data: {
        type: major
          ? "swapIn"
          : os === "linux" && !r.write && !e
            ? "zeroPage"
            : "zeroFill",
      },
    });
    if (os === "linux" && !major && !r.write && !e) {
      // Read of never-written anonymous memory: map the shared zero page, read-only.
      pte.set(r.page, { a: 1, d: 0, swap: false, zero: true });
      stats.minor++;
      push("zeroPage", r.page);
      return;
    }
    let f: number;
    if (os === "linux") {
      if (!free.length) linuxReclaimOne(); // direct reclaim (kswapd normally keeps a frame free)
      f = free.shift()!;
    } else f = windowsFrame();
    const entry: Pte = e ?? { a: 0, d: 0, swap: false };
    entry.zero = false;
    entry.frame = f;
    entry.a = 1;
    // Windows: a new private page has no copy on disk, so it starts out modified.
    entry.d = r.write || (os === "windows" && !major) ? 1 : 0;
    pte.set(r.page, entry);
    frames[f] = r.page;
    if (os === "linux") inactive.unshift(r.page);
    else {
      entry.where = "ws";
      ws.push({ page: r.page, age: 0 });
    }
    if (major) stats.major++;
    else stats.minor++;
    push(major ? "swapIn" : "zeroFill", r.page, { frame: f });
    if (os === "linux" && free.length === 0) {
      // Below the low watermark: kswapd reclaims in the background to keep a frame free.
      push("kswapd", -1);
      linuxReclaimOne();
    }
    if (os === "windows" && free.length + standby.length === 0) {
      // Available memory (free + standby) is exhausted: the working-set manager trims now.
      windowsTrim();
    }
  });
  return steps;
}

/** A workload with reads and writes over 6 anonymous pages: re-use, a phase change, and re-use. */
export const RECLAIM_REFS = "1w 2w 3 1 4w 2 5w 1 3w 6w 2 4 1w 5 2";
