/**
 * Focused simulations for single virtual-memory ideas, each on one process:
 *   locality            — which pages a real reference trace touches over time
 *   working set         — WS(t, Δ) = pages referenced in the last Δ references (Denning)
 *   page-fault frequency — a control loop that grows / shrinks a process's frames
 *   prepaging           — demand paging vs. Linux readahead vs. Windows fault clustering
 */
import { makeTrace } from "./multiprog";

export const TRACE_LEN = 96;
export const TRACE_PAGES = 20;
export const conceptTrace = () =>
  makeTrace(1, TRACE_PAGES, TRACE_LEN).map((r) => r.page);

/** WS(t, Δ) for every t, with its size. */
export function workingSets(
  trace: number[],
  delta: number,
): Array<{ t: number; ws: number[]; size: number }> {
  return trace.map((_, t) => {
    const ws = [
      ...new Set(trace.slice(Math.max(0, t - delta + 1), t + 1)),
    ].sort((a, b) => a - b);
    return { t, ws, size: ws.length };
  });
}

export interface PffStep {
  t: number;
  page: number;
  hit: boolean;
  frames: number;
  resident: number[];
  /** Fault rate of the last completed window (faults / references). */
  rate: number | null;
  event: "hit" | "fault" | "grow" | "shrink" | "hold";
}

/** PFF: every `window` references the fault rate is compared with the bounds. */
export function runPff(
  trace: number[],
  low: number,
  high: number,
  window = 8,
  start = 2,
): PffStep[] {
  let frames = start;
  const resident: Array<{ page: number; last: number }> = [];
  const out: PffStep[] = [];
  let wFaults = 0;
  let wRefs = 0;
  let rate: number | null = null;
  trace.forEach((page, t) => {
    const r = resident.find((x) => x.page === page);
    let hit = true;
    if (r) r.last = t;
    else {
      hit = false;
      wFaults++;
      if (resident.length >= frames)
        resident.splice(
          resident.indexOf(
            resident.reduce((a, b) => (b.last < a.last ? b : a)),
          ),
          1,
        );
      resident.push({ page, last: t });
    }
    wRefs++;
    let event: PffStep["event"] = hit ? "hit" : "fault";
    if (wRefs === window) {
      rate = wFaults / wRefs;
      if (rate > high) {
        frames++;
        event = "grow";
      } else if (rate < low && frames > 1) {
        frames--;
        while (resident.length > frames)
          resident.splice(
            resident.indexOf(
              resident.reduce((a, b) => (b.last < a.last ? b : a)),
            ),
            1,
          );
        event = "shrink";
      } else event = "hold";
      wFaults = 0;
      wRefs = 0;
    }
    out.push({
      t,
      page,
      hit,
      frames,
      resident: resident.map((x) => x.page).sort((a, b) => a - b),
      rate,
      event,
    });
  });
  return out;
}

export type ReadaheadMode = "demand" | "linux" | "windows";

export interface RaStep {
  t: number;
  /** Page the process is reading (or waiting for). */
  cursor: number;
  waiting: boolean;
  cached: boolean[];
  /** Pages being read right now. */
  inflight: number[];
  /** Linux: the page carrying the PG_readahead mark. */
  marker: number | null;
  event: "read" | "fault" | "ioStart" | "ioDone" | "asyncRa" | "wait";
  io: { start: number; n: number; sync: boolean } | null;
  stats: { faults: number; requests: number; ticks: number };
}

/**
 * A process reads a file sequentially, spending COMPUTE ticks per page. A read request costs
 * LATENCY ticks plus 1 tick per page. Demand paging reads one page per fault. Linux readahead:
 * the first fault reads a window of 4 pages synchronously and marks a page in it; reaching the
 * marked page starts the next window (twice as large, up to 32) asynchronously, so the process
 * keeps running while it is read. Windows: a fault reads a cluster of 8 pages around it.
 */
export function runReadahead(mode: ReadaheadMode, pages = 32): RaStep[] {
  const LATENCY = 6;
  const COMPUTE = 2;
  const cached = Array.from({ length: pages }, () => false);
  const out: RaStep[] = [];
  const stats = { faults: 0, requests: 0, ticks: 0 };
  let cursor = 0;
  let work = 0;
  let marker: number | null = null;
  let win = 4;
  // Changed inside startIo(); the explicit type keeps TypeScript from narrowing it to null.
  let io = null as {
    start: number;
    n: number;
    sync: boolean;
    left: number;
  } | null;
  let t = 0;
  const push = (event: RaStep["event"], waiting: boolean) =>
    out.push({
      t,
      cursor,
      waiting,
      cached: [...cached],
      inflight: io ? Array.from({ length: io.n }, (_, k) => io!.start + k) : [],
      marker,
      event,
      io: io ? { start: io.start, n: io.n, sync: io.sync } : null,
      stats: { ...stats },
    });
  const startIo = (start: number, n: number, sync: boolean) => {
    n = Math.min(n, pages - start);
    if (n <= 0) return;
    io = { start, n, sync, left: LATENCY + n };
    stats.requests++;
  };
  while (cursor < pages && t < 400) {
    stats.ticks++;
    // The SSD makes progress on the current request.
    if (io) {
      io.left--;
      if (io.left <= 0) {
        for (let k = 0; k < io.n; k++) cached[io.start + k] = true;
        io = null;
        push("ioDone", false);
      }
    }
    if (!cached[cursor]) {
      const already = io && cursor >= io.start && cursor < io.start + io.n;
      if (!already) {
        stats.faults++;
        if (mode === "demand") startIo(cursor, 1, true);
        else if (mode === "windows") {
          const s = Math.floor(cursor / 8) * 8;
          startIo(s, 8, true);
        } else {
          // Synchronous readahead: this page and the next ones, marking one for later.
          startIo(cursor, win, true);
          marker = cursor + Math.floor(win / 2);
        }
        push("fault", true);
      } else push("wait", true);
      t++;
      continue;
    }
    // The page is in memory: compute on it.
    work++;
    if (mode === "linux" && marker !== null && cursor >= marker && !io) {
      // Reaching the marked page starts the next, larger window asynchronously.
      let next = cursor;
      while (next < pages && cached[next]) next++;
      win = Math.min(32, win * 2);
      startIo(next, win, false);
      marker =
        next + Math.floor(win / 2) < pages ? next + Math.floor(win / 2) : null;
      push("asyncRa", false);
    } else push("read", false);
    if (work >= COMPUTE) {
      work = 0;
      cursor++;
    }
    t++;
  }
  return out;
}
