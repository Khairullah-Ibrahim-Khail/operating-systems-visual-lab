/**
 * Page sharing between two processes: copy-on-write and memory-mapped files.
 *
 * Linux
 *   fork() copies the parent's page tables, not its memory: every private writable page becomes
 *   read-only in both processes and its frame's reference count goes to 2. The first write by
 *   either process is a protection fault; do_wp_page() copies the page into a new frame for the
 *   writer (count 2 → 1 each). When the count is already 1, the kernel just makes the page
 *   writable again — no copy ("reuse").
 *   mmap(MAP_SHARED) maps the file's pages from the page cache: the first access reads the page
 *   from the SSD (major fault), another process mapping the same file gets the same frame (minor
 *   fault). Writes dirty the page-cache page; flusher threads write it back to the file.
 *   mmap(MAP_PRIVATE) writes get a private copy (copy-on-write); the file does not change.
 *
 * Windows
 *   There is no fork in Win32. Copy-on-write is used for image sections: a DLL's data page is
 *   mapped WriteCopy; two processes loading the DLL share its pages through prototype PTEs, and
 *   the first write gives the writer a private copy.
 *   CreateFileMapping creates a section object for a file; MapViewOfFile maps views of it. Both
 *   views share the section's pages (prototype PTEs); the mapped page writer writes dirty pages
 *   back to the file; a FILE_MAP_COPY view gets private copies on write.
 */

export type ShareOs = "linux" | "windows";

export interface Pte {
  /** Name of the virtual page in this process. */
  name: string;
  frame: number;
  /** r = read-only, w = writable. */
  perm: "r" | "rw" | "rx";
  /** Copy-on-write: read-only now, a write will copy. */
  cow?: boolean;
  shared?: boolean;
}

export interface FrameInfo {
  label: string;
  refs: number;
  kind: "anon" | "image" | "cache" | "private";
  dirty?: boolean;
}

export type ShareKind =
  | "start"
  | "fork"
  | "load"
  | "cowFault"
  | "copy"
  | "reuse"
  | "read"
  | "mapShared"
  | "majorFault"
  | "minorFault"
  | "write"
  | "writeback"
  | "mapPrivate";

export interface ShareStep {
  kind: ShareKind;
  /** Process acting (0 or 1). */
  proc: number | null;
  page?: string;
  frame?: number;
  from?: number;
  procs: Array<{ name: string; ptes: Pte[] } | null>;
  frames: Array<FrameInfo | null>;
  /** File blocks on the SSD, with their current contents version. */
  file: { name: string; version: number };
  data: Record<string, string | number>;
}

const NFRAMES = 10;

export function runSharing(os: ShareOs): ShareStep[] {
  const frames: Array<FrameInfo | null> = Array.from(
    { length: NFRAMES },
    () => null,
  );
  const procs: Array<{ name: string; ptes: Pte[] } | null> = [null, null];
  const file = { name: os === "linux" ? "data.bin" : "data.bin", version: 1 };
  const steps: ShareStep[] = [];
  const push = (
    kind: ShareKind,
    proc: number | null,
    extra: Partial<ShareStep> = {},
  ) =>
    steps.push({
      kind,
      proc,
      procs: procs.map((p) =>
        p ? { name: p.name, ptes: p.ptes.map((e) => ({ ...e })) } : null,
      ),
      frames: frames.map((f) => (f ? { ...f } : null)),
      file: { ...file },
      data: {},
      ...extra,
    });
  const newFrame = (info: FrameInfo) => {
    const f = frames.indexOf(null);
    frames[f] = info;
    return f;
  };
  const pte = (p: number, name: string) =>
    procs[p]!.ptes.find((e) => e.name === name)!;

  /** A write to a copy-on-write page: copy, or reuse when nobody else maps the frame. */
  const cowWrite = (p: number, name: string) => {
    const e = pte(p, name);
    push("cowFault", p, { page: name, frame: e.frame });
    const old = e.frame;
    if (frames[old]!.refs > 1) {
      frames[old]!.refs--;
      const f = newFrame({
        label: `${name}′`,
        refs: 1,
        kind: "private",
        dirty: true,
      });
      e.frame = f;
      e.perm = "rw";
      e.cow = false;
      e.shared = false;
      push("copy", p, { page: name, frame: f, from: old });
    } else {
      e.perm = "rw";
      e.cow = false;
      frames[old]!.dirty = true;
      push("reuse", p, { page: name, frame: old });
    }
  };

  if (os === "linux") {
    // The parent already runs with its code (from the program file), data, heap and stack.
    const code = newFrame({ label: "code", refs: 1, kind: "image" });
    const data = newFrame({ label: "data", refs: 1, kind: "anon" });
    const heap = newFrame({ label: "heap", refs: 1, kind: "anon" });
    const stack = newFrame({ label: "stack", refs: 1, kind: "anon" });
    procs[0] = {
      name: "parent (4242)",
      ptes: [
        { name: "code", frame: code, perm: "rx", shared: true },
        { name: "data", frame: data, perm: "rw" },
        { name: "heap", frame: heap, perm: "rw" },
        { name: "stack", frame: stack, perm: "rw" },
      ],
    };
    push("start", 0);
    // fork(): copy the page tables; private writable pages become read-only CoW in both.
    procs[1] = {
      name: "child (4243)",
      ptes: procs[0].ptes.map((e) => ({ ...e })),
    };
    for (const p of [0, 1])
      for (const e of procs[p]!.ptes)
        if (e.perm === "rw") {
          e.perm = "r";
          e.cow = true;
        }
    for (const f of [code, data, heap, stack]) frames[f]!.refs = 2;
    push("fork", 0);
    cowWrite(1, "heap");
    cowWrite(0, "heap");
    push("read", 0, { page: "data", frame: pte(0, "data").frame });
    cowWrite(1, "stack");
    // mmap(MAP_SHARED) of a file in the parent, then in the child.
    push("mapShared", 0, { data: { call: "mmap(data.bin, MAP_SHARED)" } });
    const cache = newFrame({ label: "data.bin p0", refs: 1, kind: "cache" });
    procs[0].ptes.push({ name: "map", frame: cache, perm: "rw", shared: true });
    push("majorFault", 0, { page: "map", frame: cache });
    push("mapShared", 1, { data: { call: "mmap(data.bin, MAP_SHARED)" } });
    frames[cache]!.refs = 2;
    procs[1]!.ptes.push({
      name: "map",
      frame: cache,
      perm: "rw",
      shared: true,
    });
    push("minorFault", 1, { page: "map", frame: cache });
    frames[cache]!.dirty = true;
    push("write", 1, { page: "map", frame: cache });
    frames[cache]!.dirty = false;
    file.version++;
    push("writeback", null, { frame: cache });
    // MAP_PRIVATE in the parent: the write gets a private copy, the file stays as it is.
    push("mapPrivate", 0, { data: { call: "mmap(data.bin, MAP_PRIVATE)" } });
    frames[cache]!.refs++;
    procs[0].ptes.push({
      name: "priv",
      frame: cache,
      perm: "r",
      cow: true,
      shared: true,
    });
    cowWrite(0, "priv");
  } else {
    // Process A runs app.exe, which loaded app.dll: code (execute-read) and data (WriteCopy).
    const exe = newFrame({ label: "exe code", refs: 1, kind: "image" });
    const dllCode = newFrame({ label: "dll code", refs: 1, kind: "image" });
    const dllData = newFrame({ label: "dll data", refs: 1, kind: "image" });
    procs[0] = {
      name: "A (app.exe)",
      ptes: [
        { name: "exe", frame: exe, perm: "rx", shared: true },
        { name: "dll code", frame: dllCode, perm: "rx", shared: true },
        {
          name: "dll data",
          frame: dllData,
          perm: "r",
          cow: true,
          shared: true,
        },
      ],
    };
    push("start", 0);
    // Process B loads the same DLL: same physical pages through the image's prototype PTEs.
    procs[1] = {
      name: "B (tool.exe)",
      ptes: [
        { name: "dll code", frame: dllCode, perm: "rx", shared: true },
        {
          name: "dll data",
          frame: dllData,
          perm: "r",
          cow: true,
          shared: true,
        },
      ],
    };
    frames[dllCode]!.refs = 2;
    frames[dllData]!.refs = 2;
    push("load", 1);
    cowWrite(1, "dll data");
    push("read", 0, { page: "dll data", frame: pte(0, "dll data").frame });
    // A section object for a file, viewed by both.
    push("mapShared", 0, {
      data: { call: "CreateFileMapping + MapViewOfFile" },
    });
    const sec = newFrame({ label: "data.bin p0", refs: 1, kind: "cache" });
    procs[0].ptes.push({ name: "view", frame: sec, perm: "rw", shared: true });
    push("majorFault", 0, { page: "view", frame: sec });
    push("mapShared", 1, { data: { call: "OpenFileMapping + MapViewOfFile" } });
    frames[sec]!.refs = 2;
    procs[1]!.ptes.push({ name: "view", frame: sec, perm: "rw", shared: true });
    push("minorFault", 1, { page: "view", frame: sec });
    frames[sec]!.dirty = true;
    push("write", 1, { page: "view", frame: sec });
    frames[sec]!.dirty = false;
    file.version++;
    push("writeback", null, { frame: sec });
    push("mapPrivate", 0, { data: { call: "MapViewOfFile(FILE_MAP_COPY)" } });
    frames[sec]!.refs++;
    procs[0].ptes.push({
      name: "copy view",
      frame: sec,
      perm: "r",
      cow: true,
      shared: true,
    });
    cowWrite(0, "copy view");
  }
  return steps;
}
