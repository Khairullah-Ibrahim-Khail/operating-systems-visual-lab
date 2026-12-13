/**
 * Device allocation, device reservation and spooling (Silberschatz §12.4.4–12.4.5; Tanenbaum §5.3.4 “Spooling”,
 * §6.6.1 “Attacking the mutual-exclusion condition”).
 *
 * A printer is a device that cannot interleave work: the pages of one document must come out together.
 * Three ways for the OS to allocate it:
 *   dedicated   — the printer is reserved by one program at a time (exclusive open). Others wait until it is
 *                 closed. The printer sits idle while its owner is still preparing the next page.
 *   interleaved — no reservation: every program writes its pages to the printer when they are ready. Fast,
 *                 but the pages of different documents are mixed on the paper. This is why printers are not
 *                 shared this way.
 *   spooled     — each program writes its pages into its own spool file on the disk (a virtual printer). When
 *                 the program closes the file, the whole job joins the print queue. One spooler process is the
 *                 only user of the real printer and prints the jobs one after another.
 * The second story adds a scanner, which is a dedicated device too. With two dedicated devices, two programs
 * can each hold one and wait for the other: a deadlock. Spooling the printer removes it from the cycle.
 *
 * Model (times in ms):
 *   the printer prints one page in PRINT = 1000 ms; the scanner scans one page in SCAN = 1000 ms;
 *   writing a page into a spool file takes a few milliseconds and is counted as 0;
 *   each program runs on its own CPU core, so “work” never waits for the CPU;
 *   a program’s write to a real printer returns when the page has been printed (the printer has no big buffer);
 *   a program waiting to open a busy device waits in a first-come, first-served queue;
 *   the spooler starts a job only after its last page is spooled (the CUPS way; Windows can be set to do this).
 * At the same moment, events are handled in this order: printer, scanner, then programs by name.
 */

export type Dev = "printer" | "scanner";
export type DevMode = "dedicated" | "interleaved" | "spooled";
export type DevScenario = "three" | "deadlock";
export const DEV_MODES: DevMode[] = ["dedicated", "interleaved", "spooled"];
export const DEV_SCENARIOS: DevScenario[] = ["three", "deadlock"];
export const DEV_MS = { print: 1000, scan: 1000, prepare: 2000 } as const;

export type DevAction = { op: "open" | "close"; dev: Dev } | { op: "work"; ms: number } | { op: "page" } | { op: "scan" };
export interface DevProgram {
  id: string;
  start: number;
  actions: DevAction[];
}

const pages = (n: number): DevAction[] => Array.from({ length: n }, () => [{ op: "work", ms: DEV_MS.prepare } as DevAction, { op: "page" } as DevAction]).flat();

export const DEV_PROGRAMS: Record<DevScenario, DevProgram[]> = {
  // Three programs print documents of 3, 2 and 2 pages. Each needs 2 s to prepare a page.
  three: [
    { id: "P1", start: 0, actions: [{ op: "open", dev: "printer" }, ...pages(3), { op: "close", dev: "printer" }] },
    { id: "P2", start: 0, actions: [{ op: "open", dev: "printer" }, ...pages(2), { op: "close", dev: "printer" }] },
    { id: "P3", start: 1000, actions: [{ op: "open", dev: "printer" }, ...pages(2), { op: "close", dev: "printer" }] },
  ],
  // P1 opens the printer first and then needs the scanner; P2 takes the scanner first and then needs the printer.
  deadlock: [
    {
      id: "P1",
      start: 0,
      actions: [{ op: "open", dev: "printer" }, { op: "work", ms: 1000 }, { op: "open", dev: "scanner" }, { op: "scan" }, { op: "page" }, { op: "close", dev: "scanner" }, { op: "close", dev: "printer" }],
    },
    {
      id: "P2",
      start: 500,
      actions: [{ op: "open", dev: "scanner" }, { op: "scan" }, { op: "open", dev: "printer" }, { op: "page" }, { op: "close", dev: "printer" }, { op: "close", dev: "scanner" }],
    },
  ],
};

export type ProcStatus = "new" | "ready" | "working" | "waitOpen" | "waitPrinter" | "printing" | "scanning" | "done" | "deadlocked";
export interface ProcState {
  id: string;
  status: ProcStatus;
  holds: Dev[];
  waitsFor: Dev | null;
  /** Pages this program has sent (to the printer or to its spool file) and pages in its document. */
  sent: number;
  pages: number;
  exitAt: number | null;
}
export interface PageOut {
  p: string;
  page: number;
}
export interface DevState {
  t: number;
  procs: ProcState[];
  printer: { holder: string | null; queue: string[]; printing: (PageOut & { by: "program" | "spooler" }) | null; pageQueue: string[] };
  scanner: { holder: string | null; queue: string[]; scanning: string | null };
  /** Pages on the printer’s output tray, in the order they came out. */
  paper: PageOut[];
  spool: { files: Array<{ p: string; pages: number; closed: boolean }>; queue: string[]; job: { p: string; page: number; of: number } | null };
  printerBusy: number;
  deadlock: string[] | null;
}

export type DevKind =
  | "start"
  | "arrive"
  | "open"
  | "openWait"
  | "openShared"
  | "spoolOpen"
  | "work"
  | "send"
  | "pageWait"
  | "printed"
  | "spoolWrite"
  | "scan"
  | "close"
  | "grant"
  | "jobQueued"
  | "jobStart"
  | "jobDone"
  | "exit"
  | "deadlock"
  | "done";

export interface DevStep {
  kind: DevKind;
  t: number;
  p: string | null;
  dev: Dev | null;
  data: Record<string, string | number>;
  state: DevState;
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function runDevices(scenario: DevScenario, mode: DevMode): DevStep[] {
  if (!DEV_SCENARIOS.includes(scenario) || !DEV_MODES.includes(mode)) throw new Error("invalid input");
  const progs = DEV_PROGRAMS[scenario];
  const pc: Record<string, number> = {};
  const until: Record<string, number> = {};
  const st: DevState = {
    t: 0,
    procs: progs.map((p) => ({ id: p.id, status: "new", holds: [], waitsFor: null, sent: 0, pages: p.actions.filter((a) => a.op === "page").length, exitAt: null })),
    printer: { holder: null, queue: [], printing: null, pageQueue: [] },
    scanner: { holder: null, queue: [], scanning: null },
    paper: [],
    spool: { files: [], queue: [], job: null },
    printerBusy: 0,
    deadlock: null,
  };
  let printEnd = 0;
  let scanEnd = 0;
  const steps: DevStep[] = [];
  const P = (id: string) => st.procs.find((x) => x.id === id)!;
  const push = (kind: DevKind, p: string | null, dev: Dev | null, data: Record<string, string | number> = {}) => steps.push({ kind, t: st.t, p, dev, data, state: clone(st) });
  const startPage = (p: string, page: number, by: "program" | "spooler") => {
    st.printer.printing = { p, page, by };
    printEnd = st.t + DEV_MS.print;
  };
  const devOf = (d: Dev) => (d === "printer" ? st.printer : st.scanner);
  /** Follow “waits for a device held by” links from p; a cycle back to p is a deadlock. */
  const cycleFrom = (p: string): string[] | null => {
    const path = [p];
    let cur = p;
    for (let i = 0; i < st.procs.length + 1; i++) {
      const w = P(cur).waitsFor;
      if (!w) return null;
      const h = devOf(w).holder;
      if (!h) return null;
      path.push(w, h);
      if (h === p) return path;
      cur = h;
    }
    return null;
  };

  push("start", null, null, { n: progs.length });

  // Run one program until it starts something that takes time, blocks, or ends.
  const runProc = (id: string) => {
    const prog = progs.find((x) => x.id === id)!;
    const me = P(id);
    while (me.status === "ready") {
      const a = prog.actions[pc[id]];
      if (!a) {
        me.status = "done";
        me.exitAt = st.t;
        push("exit", id, null);
        return;
      }
      if (a.op === "work") {
        me.status = "working";
        until[id] = st.t + a.ms;
        push("work", id, null, { ms: a.ms, page: me.sent + 1 });
        return;
      }
      if (a.op === "open") {
        const shareable = a.dev === "printer" && mode !== "dedicated";
        if (shareable && mode === "spooled") {
          st.spool.files.push({ p: id, pages: 0, closed: false });
          pc[id]++;
          push("spoolOpen", id, a.dev);
          continue;
        }
        if (shareable) {
          pc[id]++;
          push("openShared", id, a.dev);
          continue;
        }
        const d = devOf(a.dev);
        if (d.holder === null && d.queue.length === 0) {
          d.holder = id;
          me.holds.push(a.dev);
          pc[id]++;
          push("open", id, a.dev);
          continue;
        }
        d.queue.push(id);
        me.status = "waitOpen";
        me.waitsFor = a.dev;
        const cycle = cycleFrom(id);
        if (cycle) st.deadlock = cycle;
        push("openWait", id, a.dev, { holder: d.holder ?? "" });
        return;
      }
      if (a.op === "page") {
        if (mode === "spooled") {
          const f = st.spool.files.find((x) => x.p === id && !x.closed)!;
          f.pages += 1;
          me.sent += 1;
          pc[id]++;
          push("spoolWrite", id, "printer", { page: me.sent });
          continue;
        }
        if (mode === "interleaved" && (st.printer.printing || st.printer.pageQueue.length)) {
          st.printer.pageQueue.push(id);
          me.status = "waitPrinter";
          push("pageWait", id, "printer", { page: me.sent + 1, busy: st.printer.printing?.p ?? st.printer.pageQueue[0] });
          return;
        }
        me.sent += 1;
        me.status = "printing";
        startPage(id, me.sent, "program");
        push("send", id, "printer", { page: me.sent, of: me.pages });
        return;
      }
      if (a.op === "scan") {
        me.status = "scanning";
        st.scanner.scanning = id;
        scanEnd = st.t + DEV_MS.scan;
        push("scan", id, "scanner");
        return;
      }
      // close
      pc[id]++;
      if (a.dev === "printer" && mode === "spooled") {
        const f = st.spool.files.find((x) => x.p === id && !x.closed)!;
        f.closed = true;
        st.spool.queue.push(id);
        push("jobQueued", id, "printer", { pages: f.pages });
        continue;
      }
      if (a.dev === "printer" && mode === "interleaved") {
        push("close", id, "printer", { shared: 1 });
        continue;
      }
      const d = devOf(a.dev);
      d.holder = null;
      me.holds = me.holds.filter((x) => x !== a.dev);
      push("close", id, a.dev);
      const next = d.queue.shift();
      if (next) {
        const w = P(next);
        d.holder = next;
        w.holds.push(a.dev);
        w.waitsFor = null;
        w.status = "ready";
        pc[next]++;
        push("grant", next, a.dev, { from: id });
      }
    }
  };

  const spooler = () => {
    if (mode !== "spooled" || st.printer.printing) return;
    if (!st.spool.job) {
      const p = st.spool.queue.shift();
      if (!p) return;
      const f = st.spool.files.find((x) => x.p === p && x.closed)!;
      st.spool.job = { p, page: 1, of: f.pages };
      startPage(p, 1, "spooler");
      push("jobStart", p, "printer", { pages: f.pages });
      return;
    }
    const j = st.spool.job;
    startPage(j.p, j.page, "spooler");
    push("send", j.p, "printer", { page: j.page, of: j.of, spooler: 1 });
  };

  const settle = () => {
    for (let guard = 0; guard < 100; guard++) {
      const ready = st.procs.filter((x) => x.status === "ready");
      if (!ready.length) break;
      for (const r of ready) {
        runProc(r.id);
        if (st.deadlock) return;
      }
    }
    spooler();
  };

  for (const p of progs) pc[p.id] = 0;
  for (let guard = 0; guard < 1000; guard++) {
    // Programs that start now.
    for (const p of progs)
      if (P(p.id).status === "new" && p.start <= st.t) {
        P(p.id).status = "ready";
        if (p.start > 0) push("arrive", p.id, null);
      }
    settle();
    if (st.deadlock) {
      for (const id of st.deadlock.filter((_, i) => i % 2 === 0)) P(id).status = "deadlocked";
      push("deadlock", null, null, { cycle: st.deadlock.join(" → ") });
      return steps;
    }
    // Next moment something happens.
    const times = [
      st.printer.printing ? printEnd : Infinity,
      st.scanner.scanning ? scanEnd : Infinity,
      ...st.procs.filter((x) => x.status === "working").map((x) => until[x.id]),
      ...progs.filter((p) => P(p.id).status === "new").map((p) => p.start),
    ];
    const next = Math.min(...times);
    if (next === Infinity) break;
    if (st.printer.printing) st.printerBusy += next - st.t;
    st.t = next;
    if (st.printer.printing && printEnd === next) {
      const done = st.printer.printing;
      st.paper.push({ p: done.p, page: done.page });
      st.printer.printing = null;
      if (done.by === "program") {
        const me = P(done.p);
        me.status = "ready";
        pc[done.p]++;
        push("printed", done.p, "printer", { page: done.page });
        if (mode === "interleaved") {
          const w = st.printer.pageQueue.shift();
          if (w) {
            const q = P(w);
            q.sent += 1;
            q.status = "printing";
            startPage(w, q.sent, "program");
            push("send", w, "printer", { page: q.sent, of: q.pages });
          }
        }
      } else {
        const j = st.spool.job!;
        push("printed", done.p, "printer", { page: done.page, spooler: 1 });
        if (j.page >= j.of) {
          st.spool.job = null;
          st.spool.files = st.spool.files.filter((f) => !(f.p === j.p && f.closed));
          push("jobDone", j.p, "printer", { pages: j.of });
        } else j.page += 1;
      }
    }
    if (st.scanner.scanning && scanEnd === next) {
      const id = st.scanner.scanning;
      st.scanner.scanning = null;
      P(id).status = "ready";
      pc[id]++;
    }
    for (const x of st.procs)
      if (x.status === "working" && until[x.id] === next) {
        x.status = "ready";
        pc[x.id]++;
      }
  }
  push("done", null, null, { t: st.t });
  return steps;
}

/** Results for the comparison table. */
export function devTotals(scenario: DevScenario, mode: DevMode) {
  const run = runDevices(scenario, mode);
  const end = run[run.length - 1].state;
  const paper = end.paper.map((x) => x.p);
  // Mixed: some document’s pages do not come out together.
  const mixed = new Set(paper).size !== paper.filter((p, i) => i === 0 || paper[i - 1] !== p).length;
  const exits = Object.fromEntries(end.procs.map((x) => [x.id, x.exitAt]));
  return { end: end.t, exits, paper, mixed, printerBusy: end.printerBusy, deadlock: end.deadlock };
}
