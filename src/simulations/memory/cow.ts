/**
 * Sharing pages between two processes: copy-on-write and memory-mapped files, on Linux and on Windows.
 * The two systems really do this differently, so each has its own model; they are never blended.
 *
 * Linux
 *   fork() copies the parent's page tables, not its memory. Every private writable page becomes
 *   read-only in BOTH processes and is marked copy-on-write; its frame's map count goes to 2. The first
 *   write by either process is a protection fault (the page is present, the write bit is 0). The
 *   kernel (do_wp_page) copies the page into a new frame for the writer, or, if the writer is now the
 *   only one mapping the frame, just makes the page writable again ("reuse", no copy).
 *   mmap(MAP_SHARED) maps a file's page from the page cache. The first access in any process reads it
 *   from the SSD (a major fault); another process then finds it in the page cache (a minor fault, no
 *   disk). A write dirties the page-cache page, and every process that maps it sees the new data.
 *   msync / the flusher threads write it back to the file.
 *   mmap(MAP_PRIVATE) shares the page-cache page for reading; a write gives the writer a private copy,
 *   and the file never sees that write.
 *
 * Windows
 *   Win32 has no fork. A second process started from the same program maps the same image section:
 *   its code and its DLL's data pages are shared through prototype PTEs (soft faults, no disk). The
 *   DLL's data page is mapped WriteCopy, so the first write gives the writer a private copy.
 *   CreateFileMapping makes a section object for a file; MapViewOfFile maps a view of it. Shared views
 *   use the same frames; the mapped page writer writes dirty pages back to the file. A FILE_MAP_COPY
 *   view gets a private copy on its first write.
 *
 * Each page holds a small value (A, B, …) so it is easy to see which process sees which data.
 * Times are real-world orders of magnitude in nanoseconds (see SHARE_NS).
 */

export type ShareOs = "linux" | "windows";
export type PageName = "code" | "data" | "heap" | "stack" | "map";
export const LINUX_PAGES: PageName[] = ["code", "data", "heap", "stack", "map"];
export const WINDOWS_PAGES: PageName[] = ["code", "data", "heap", "stack", "map"];

export type ShareOp =
  | { op: "fork" } // Linux: P0 forks P1
  | { op: "spawn" } // Windows: P1 is started from the same program
  | { op: "map"; proc: number; mode: "shared" | "private" }
  | { op: "read" | "write"; proc: number; page: PageName }
  | { op: "sync"; proc: number }
  | { op: "exit"; proc: number };

export type FrameKind = "anon" | "image" | "cache" | "copy";

export interface ShFrame {
  kind: FrameKind;
  /** What it holds: "heap", "data.bin page 0", … */
  label: string;
  /** How many page-table entries point at it (Linux mapcount / Windows share count). */
  maps: number;
  /** The data in it. */
  value: string;
  /** Changed since it was read from its file (file-backed frames only). */
  dirty: boolean;
}

export interface ShPte {
  present: boolean;
  frame: number | null;
  writable: boolean;
  /** Read-only only until the first write, which copies (Linux CoW, Windows WriteCopy / copy view). */
  cow: boolean;
  /** Maps a file page (shared mapping): writes go to the shared frame. */
  shared: boolean;
}

export interface ShProc {
  name: string;
  alive: boolean;
  ptes: Partial<Record<PageName, ShPte>>;
}

export interface ShState {
  procs: ShProc[];
  frames: (ShFrame | null)[];
  /** The file's page 0 on the SSD (data.bin). */
  file: { value: string };
  /** Page cache (Linux) / section (Windows): the frame that holds data.bin page 0, if any. */
  cacheFrame: number | null;
  stats: { ns: number; copies: number; major: number; minor: number; reuse: number; writeBacks: number };
}

export type ShKind =
  | "fork" // copy the page tables; private pages become CoW
  | "spawn" // second process maps the same image
  | "map" // mmap / MapViewOfFile: the page-table entry is set up, not present yet
  | "access" // a read or write that the MMU allows
  | "protFault" // write to a read-only (CoW) page: #PF with the page present
  | "copy" // new frame, 4 KiB copied
  | "reuse" // only one mapper left: make writable, no copy
  | "tlbFlush" // the old translation is removed from the TLB
  | "majorFault" // file page not in RAM: read it from the SSD
  | "fileRead" // the SSD copies the file page into a frame (DMA)
  | "minorFault" // file page already in RAM (page cache / prototype PTE): just map it
  | "writeBack" // dirty file page written to the SSD
  | "unmap" // exit: the process's entries are removed, frames freed when nobody maps them
  | "done";

export interface ShStep {
  kind: ShKind;
  /** Index of the operation this step belongs to. */
  op: number;
  proc: number | null;
  page: PageName | null;
  frame: number | null;
  /** Copy source frame. */
  from: number | null;
  write: boolean;
  ns: number;
  state: ShState;
}

/** Real times (ns), typical for a desktop PC. */
export const SHARE_NS = {
  /** A load or store the MMU allows (TLB hit, data from RAM). */
  access: 62.5,
  /** Trap into the kernel and find out why (page-fault handler). */
  fault: 400,
  /** Allocate a frame and copy 4 KiB. */
  copy: 1_000,
  /** Just set the write bit. */
  reuse: 100,
  /** Invalidate one TLB entry (INVLPG). */
  tlbFlush: 100,
  /** Find the page in the page cache / prototype PTE and map it. */
  minor: 500,
  /** Read 4 KiB from the NVMe SSD: submit, flash read and DMA, interrupt. */
  fileRead: 80_000,
  /** Write 4 KiB to the NVMe SSD: submit, write, interrupt. */
  writeBack: 20_000,
  /** fork() of a small process: copy the page tables and the process structures. */
  fork: 40_000,
  /** CreateProcess: create the process, map the image, start the first thread. */
  spawn: 2_000_000,
  /** Set up a mapping (mmap / MapViewOfFile), no page read yet. */
  map: 2_000,
  /** Tear down a process's mappings. */
  exit: 20_000,
} as const;

export const NFRAMES = 10;
const NAMES = { linux: ["parent (pid 4242)", "child (pid 4243)"], windows: ["app.exe (PID 5120)", "app.exe (PID 6840)"] };
const nextValue = (v: string) => String.fromCharCode(v.charCodeAt(0) + 1);

export function validateShare(os: ShareOs, ops: ShareOp[]): string[] {
  const issues: string[] = [];
  if (ops.length > 40) issues.push("at most 40 operations");
  let two = false;
  const alive = [true, false];
  const mapped = [false, false];
  ops.forEach((o, i) => {
    if (o.op === "fork" || o.op === "spawn") {
      if (o.op === "fork" && os !== "linux") issues.push(`op ${i}: Windows has no fork; use spawn`);
      if (o.op === "spawn" && os !== "windows") issues.push(`op ${i}: spawn is the Windows model; Linux uses fork`);
      if (two) issues.push(`op ${i}: there are already two processes`);
      two = true;
      alive[1] = true;
      return;
    }
    if (o.proc !== 0 && o.proc !== 1) issues.push(`op ${i}: process 0 or 1`);
    else if (!alive[o.proc]) issues.push(`op ${i}: process ${o.proc} is not running`);
    if (o.op === "map") {
      if (mapped[o.proc]) issues.push(`op ${i}: already mapped`);
      mapped[o.proc] = true;
    }
    if ((o.op === "read" || o.op === "write") && o.page === "map" && !mapped[o.proc]) issues.push(`op ${i}: map the file first`);
    if (o.op === "write" && o.page === "code") issues.push(`op ${i}: code pages are read-only`);
    if (o.op === "exit") {
      if (o.proc === 0) issues.push(`op ${i}: only the second process exits here`);
      alive[o.proc] = false;
    }
  });
  return issues;
}

export function runSharing(os: ShareOs, ops: ShareOp[]): ShStep[] {
  const issues = validateShare(os, ops);
  if (issues.length) throw new Error(`invalid operations: ${issues.join("; ")}`);
  const frames: (ShFrame | null)[] = Array.from({ length: NFRAMES }, () => null);
  const file = { value: "F" };
  let cacheFrame: number | null = null;
  const stats = { ns: 0, copies: 0, major: 0, minor: 0, reuse: 0, writeBacks: 0 };
  const procs: ShProc[] = [
    { name: NAMES[os][0], alive: true, ptes: {} },
    { name: NAMES[os][1], alive: false, ptes: {} },
  ];
  const steps: ShStep[] = [];
  let opIdx = 0;

  const alloc = (f: ShFrame) => {
    const i = frames.indexOf(null);
    if (i < 0) throw new Error("out of frames");
    frames[i] = f;
    return i;
  };
  const snap = (): ShState => ({
    procs: procs.map((p) => ({ ...p, ptes: Object.fromEntries(Object.entries(p.ptes).map(([k, v]) => [k, { ...v! }])) })),
    frames: frames.map((f) => (f ? { ...f } : null)),
    file: { ...file },
    cacheFrame,
    stats: { ...stats },
  });
  const push = (kind: ShKind, ns: number, x: { proc?: number | null; page?: PageName | null; frame?: number | null; from?: number | null; write?: boolean } = {}) => {
    stats.ns += ns;
    steps.push({ kind, op: opIdx, proc: x.proc ?? null, page: x.page ?? null, frame: x.frame ?? null, from: x.from ?? null, write: x.write ?? false, ns, state: snap() });
  };

  // ---- The first process, already running ---------------------------------------------------------
  // Code comes from the program file (read-only, executable). On Windows the DLL's data page is an
  // image page mapped WriteCopy; on Linux "data" is the program's private writable data.
  const p0 = procs[0];
  p0.ptes.code = { present: true, frame: alloc({ kind: "image", label: "code", maps: 1, value: "C", dirty: false }), writable: false, cow: false, shared: true };
  if (os === "windows") p0.ptes.data = { present: true, frame: alloc({ kind: "image", label: "DLL data", maps: 1, value: "D", dirty: false }), writable: false, cow: true, shared: false };
  else p0.ptes.data = { present: true, frame: alloc({ kind: "anon", label: "data", maps: 1, value: "D", dirty: false }), writable: true, cow: false, shared: false };
  p0.ptes.heap = { present: true, frame: alloc({ kind: "anon", label: "heap", maps: 1, value: "A", dirty: false }), writable: true, cow: false, shared: false };
  p0.ptes.stack = { present: true, frame: alloc({ kind: "anon", label: "stack", maps: 1, value: "S", dirty: false }), writable: true, cow: false, shared: false };

  const fault = (p: number, page: PageName, write: boolean) => {
    const e = procs[p].ptes[page]!;
    // A mapped file page not yet in this process: major or minor fault.
    if (!e.present) {
      push(cacheFrame === null ? "majorFault" : "minorFault", cacheFrame === null ? SHARE_NS.fault : SHARE_NS.minor, { proc: p, page, write });
      if (cacheFrame === null) {
        cacheFrame = alloc({ kind: "cache", label: "data.bin p0", maps: 0, value: file.value, dirty: false });
        stats.major++;
        push("fileRead", SHARE_NS.fileRead, { proc: p, page, frame: cacheFrame, write });
      } else stats.minor++;
      e.present = true;
      e.frame = cacheFrame;
      frames[cacheFrame]!.maps++;
      // Shared: writable straight away. Private / copy view: read-only until the first write.
      e.writable = e.shared;
      e.cow = !e.shared;
    }
    if (write && !e.writable) {
      const old = e.frame!;
      push("protFault", SHARE_NS.fault, { proc: p, page, frame: old, write });
      const f = frames[old]!;
      // Linux reuses a private anonymous page that only this process maps. A file page (page cache
      // or image) is never reused for a private write: the file must not change.
      const reusable = f.maps === 1 && (f.kind === "anon" || f.kind === "copy");
      if (reusable) {
        e.writable = true;
        e.cow = false;
        stats.reuse++;
        push("reuse", SHARE_NS.reuse, { proc: p, page, frame: old, write });
      } else {
        f.maps--;
        const nf = alloc({ kind: "copy", label: `${f.kind === "cache" ? "map" : f.label} (copy)`, maps: 1, value: f.value, dirty: false });
        e.frame = nf;
        e.writable = true;
        e.cow = false;
        e.shared = false;
        stats.copies++;
        push("copy", SHARE_NS.copy, { proc: p, page, frame: nf, from: old, write });
        push("tlbFlush", SHARE_NS.tlbFlush, { proc: p, page, frame: nf, write });
      }
    }
  };

  ops.forEach((o, i) => {
    opIdx = i;
    switch (o.op) {
      case "fork": {
        // Copy every entry; private writable pages become read-only CoW in both processes.
        const p1 = procs[1];
        p1.alive = true;
        for (const [name, e] of Object.entries(p0.ptes) as [PageName, ShPte][]) {
          if (e.present && e.frame !== null) frames[e.frame]!.maps++;
          if (!e.shared && e.writable) {
            e.writable = false;
            e.cow = true;
          }
          p1.ptes[name] = { ...e };
        }
        push("fork", SHARE_NS.fork, { proc: 0 });
        // The parent's own TLB still allows writes to those pages: they are flushed.
        push("tlbFlush", SHARE_NS.tlbFlush, { proc: 0 });
        break;
      }
      case "spawn": {
        // The same program: code and the DLL's data come from the same image section (prototype PTEs).
        const p1 = procs[1];
        p1.alive = true;
        for (const name of ["code", "data"] as PageName[]) {
          const e = p0.ptes[name]!;
          // If P0 already has its own copy of the DLL data, P1 still maps the original image page.
          const image = e.cow || name === "code" ? e.frame! : frames.findIndex((f) => f?.kind === "image" && f.label === "DLL data");
          frames[image]!.maps++;
          p1.ptes[name] = { present: true, frame: image, writable: false, cow: name === "data", shared: name === "code" };
        }
        p1.ptes.heap = { present: true, frame: alloc({ kind: "anon", label: "heap", maps: 1, value: "A", dirty: false }), writable: true, cow: false, shared: false };
        p1.ptes.stack = { present: true, frame: alloc({ kind: "anon", label: "stack", maps: 1, value: "S", dirty: false }), writable: true, cow: false, shared: false };
        push("spawn", SHARE_NS.spawn, { proc: 1 });
        break;
      }
      case "map":
        procs[o.proc].ptes.map = { present: false, frame: null, writable: false, cow: false, shared: o.mode === "shared" };
        push("map", SHARE_NS.map, { proc: o.proc, page: "map" });
        break;
      case "read":
      case "write": {
        const w = o.op === "write";
        fault(o.proc, o.page, w);
        const e = procs[o.proc].ptes[o.page]!;
        const f = frames[e.frame!]!;
        if (w) {
          f.value = nextValue(f.value);
          if (f.kind === "cache") f.dirty = true;
        }
        push("access", SHARE_NS.access, { proc: o.proc, page: o.page, frame: e.frame, write: w });
        break;
      }
      case "sync":
        if (cacheFrame !== null && frames[cacheFrame]!.dirty) {
          file.value = frames[cacheFrame]!.value;
          frames[cacheFrame]!.dirty = false;
          stats.writeBacks++;
          push("writeBack", SHARE_NS.writeBack, { proc: o.proc, page: "map", frame: cacheFrame });
        } else push("writeBack", 0, { proc: o.proc, page: "map", frame: cacheFrame });
        break;
      case "exit": {
        const p = procs[o.proc];
        for (const e of Object.values(p.ptes)) {
          if (!e?.present || e.frame === null) continue;
          const f = frames[e.frame]!;
          f.maps--;
          // A frame nobody maps is freed, except page-cache / image pages, which stay cached.
          if (f.maps === 0 && (f.kind === "anon" || f.kind === "copy")) frames[e.frame] = null;
        }
        p.alive = false;
        p.ptes = {};
        push("unmap", SHARE_NS.exit, { proc: o.proc });
        break;
      }
    }
  });
  opIdx = ops.length;
  push("done", 0);
  return steps;
}

/** What a process sees in one of its pages right now (null if not mapped / not present). */
export function seen(state: ShState, proc: number, page: PageName): string | null {
  const e = state.procs[proc].ptes[page];
  if (!e?.present || e.frame === null) return null;
  return state.frames[e.frame]?.value ?? null;
}

export interface ShareScenario {
  id: string;
  os: ShareOs;
  ops: ShareOp[];
}

export const SHARE_SCENARIOS: ShareScenario[] = [
  {
    id: "fork",
    os: "linux",
    ops: [
      { op: "fork" },
      { op: "read", proc: 1, page: "heap" },
      { op: "write", proc: 1, page: "heap" },
      { op: "read", proc: 0, page: "heap" },
      { op: "write", proc: 0, page: "data" },
      { op: "write", proc: 1, page: "data" },
      { op: "exit", proc: 1 },
    ],
  },
  {
    id: "mmap",
    os: "linux",
    ops: [
      { op: "fork" },
      { op: "map", proc: 0, mode: "shared" },
      { op: "map", proc: 1, mode: "private" },
      { op: "read", proc: 0, page: "map" },
      { op: "read", proc: 1, page: "map" },
      { op: "write", proc: 0, page: "map" },
      { op: "read", proc: 1, page: "map" },
      { op: "write", proc: 1, page: "map" },
      { op: "sync", proc: 0 },
    ],
  },
  {
    id: "dll",
    os: "windows",
    ops: [
      { op: "spawn" },
      { op: "read", proc: 1, page: "data" },
      { op: "write", proc: 1, page: "data" },
      { op: "read", proc: 0, page: "data" },
      { op: "write", proc: 0, page: "heap" },
      { op: "exit", proc: 1 },
    ],
  },
  {
    id: "section",
    os: "windows",
    ops: [
      { op: "spawn" },
      { op: "map", proc: 0, mode: "shared" },
      { op: "map", proc: 1, mode: "private" },
      { op: "read", proc: 0, page: "map" },
      { op: "read", proc: 1, page: "map" },
      { op: "write", proc: 0, page: "map" },
      { op: "read", proc: 1, page: "map" },
      { op: "write", proc: 1, page: "map" },
      { op: "sync", proc: 0 },
    ],
  },
];
