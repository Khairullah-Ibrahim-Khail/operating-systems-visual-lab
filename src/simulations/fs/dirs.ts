/**
 * How names are organised (Silberschatz §13.3) and how a second file system is attached (§15.3).
 *
 * Every directory is one block on a device. To use a name the system reads the directory block and
 * looks for the name in it; a directory entry points to a file or to another directory.
 *   single  — one directory for everyone: two users cannot both have a "notes.txt".
 *   two     — a master directory (MFD) with one user directory (UFD) per user; no subdirectories.
 *   tree    — directories inside directories; absolute paths start at "/", relative paths at the
 *             current directory, and ".." leads to the parent.
 *   acyclic — a file (or directory) may have names in two directories (a link); the file lives
 *             while it has a name.
 *   general — a link may point back up the tree and make a cycle; a walk over the tree must
 *             remember where it has been, or it never ends. And a group of directories cut off
 *             from the root can still name each other, so no count ever reaches zero: only a
 *             garbage collector (mark everything reachable from the root, free the rest) finds them.
 *   mount   — a tree with a USB stick's file system attached at /mnt/usb: the path walk reaches
 *             the mount point, looks it up in the mount table and continues at the stick's root.
 * One step = one thing the system does; every step records the full state.
 */

export type Structure = "single" | "two" | "tree" | "acyclic" | "general" | "mount";
export type Dev = "ssd" | "usb";

export interface DirNode {
  id: string;
  /** Path as written by a user (for the drawings). */
  label: string;
  dev: Dev;
  block: number;
  entries: Array<{ name: string; kind: "dir" | "file"; to: string }>;
}
export interface FileNode {
  id: string;
  dev: Dev;
  block: number;
  owner: string;
  /** Number of directory entries that name it. */
  links: number;
}
export interface NamesState {
  dirs: Record<string, DirNode>;
  files: Record<string, FileNode>;
  root: string;
  /** Mount table: the directory that is covered → the root directory of the mounted file system. */
  mounts: Array<{ at: string; root: string; dev: Dev; label: string }>;
  /** Directories the system has read so far (cached in RAM). */
  cached: string[];
  /** The directory being read, or where the walk is now. */
  here: string | null;
  /** For a walk over the whole tree: directories already visited. */
  visited: string[];
}

export type NamesKind =
  | "op"
  | "readDir"
  | "found"
  | "notFound"
  | "clash"
  | "dotdot"
  | "mountCross"
  | "noSubdir"
  | "linkAdd"
  | "unlinkName"
  | "unlinkDir"
  | "visit"
  | "skipVisited"
  | "count"
  | "gcMark"
  | "gcFree"
  | "done";

export interface NamesStep {
  kind: NamesKind;
  dev: Dev | null;
  block: number | null;
  /** The directory block came from the disk (first time) or from RAM. */
  io: "read" | "cached" | null;
  data: Record<string, string | number>;
  state: NamesState;
}

export type NamesOp =
  | { op: "create"; user: string; path: string }
  | { op: "mkdir"; user: string; path: string }
  | { op: "open"; user: string; path: string; cwd?: string }
  | { op: "link"; user: string; from: string; to: string }
  | { op: "unlink"; user: string; path: string }
  | { op: "walk"; user: string; path: string; remember: boolean }
  /** Removes a name that points to a directory (only the general graph allows more than one). */
  | { op: "unlinkDir"; user: string; path: string }
  /** Garbage collection: mark every directory reachable from the root, free the others. */
  | { op: "gc"; user: string };

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** The starting tree of each structure. Block numbers: SSD directories from 6, files from 20; USB from 2. */
export function initNames(s: Structure): NamesState {
  const dirs: Record<string, DirNode> = {};
  const files: Record<string, FileNode> = {};
  let nb = 6;
  let fb = 20;
  const dir = (id: string, label: string, dev: Dev = "ssd", block?: number) => (dirs[id] = { id, label, dev, block: block ?? nb++, entries: [] });
  const file = (id: string, owner: string, dev: Dev = "ssd", block?: number) => (files[id] = { id, dev, block: block ?? fb++, owner, links: 0 });
  const add = (d: string, name: string, kind: "dir" | "file", to: string) => {
    dirs[d].entries.push({ name, kind, to });
    if (kind === "file") files[to].links++;
  };
  const mounts: NamesState["mounts"] = [];
  if (s === "single") {
    dir("root", "/");
    file("f-ali-notes", "ali");
    add("root", "notes.txt", "file", "f-ali-notes");
    file("f-ali-cv", "ali");
    add("root", "cv.pdf", "file", "f-ali-cv");
    file("f-sara-todo", "sara");
    add("root", "todo.txt", "file", "f-sara-todo");
  } else if (s === "two") {
    dir("root", "MFD");
    dir("ali", "UFD ali");
    dir("sara", "UFD sara");
    add("root", "ali", "dir", "ali");
    add("root", "sara", "dir", "sara");
    file("f-ali-notes", "ali");
    add("ali", "notes.txt", "file", "f-ali-notes");
    file("f-sara-notes", "sara");
    add("sara", "notes.txt", "file", "f-sara-notes");
  } else {
    dir("root", "/");
    dir("home", "/home");
    dir("ali", "/home/ali");
    dir("sara", "/home/sara");
    dir("docs", "/home/ali/docs");
    add("root", "home", "dir", "home");
    add("home", "ali", "dir", "ali");
    add("home", "sara", "dir", "sara");
    add("ali", "docs", "dir", "docs");
    file("f-ali-notes", "ali");
    add("ali", "notes.txt", "file", "f-ali-notes");
    file("f-ali-report", "ali");
    add("docs", "report.pdf", "file", "f-ali-report");
    file("f-sara-todo", "sara");
    add("sara", "todo.txt", "file", "f-sara-todo");
    if (s === "general") add("docs", "up", "dir", "home");
    if (s === "mount") {
      dir("mnt", "/mnt");
      dir("usbdir", "/mnt/usb");
      add("root", "mnt", "dir", "mnt");
      add("mnt", "usb", "dir", "usbdir");
      // The stick's own file system: its root directory is block 2 of the stick.
      dir("uroot", "usb:/", "usb", 2);
      dir("uphotos", "usb:/photos", "usb", 3);
      add("uroot", "photos", "dir", "uphotos");
      file("f-cat", "ali", "usb", 8);
      add("uphotos", "cat.jpg", "file", "f-cat");
      mounts.push({ at: "usbdir", root: "uroot", dev: "usb", label: "/mnt/usb" });
    }
  }
  return { dirs, files, root: "root", mounts, cached: [], here: null, visited: [] };
}

export function runNames(s: Structure, script: NamesOp[]): NamesStep[] {
  const st = initNames(s);
  const steps: NamesStep[] = [];
  const push = (kind: NamesKind, d: DirNode | null, data: Record<string, string | number> = {}, io: NamesStep["io"] = null) =>
    steps.push({ kind, dev: d?.dev ?? null, block: d?.block ?? null, io, data, state: copy(st) });
  /** Reads a directory block (from the disk the first time, then from RAM). */
  const read = (id: string, looking: string) => {
    const d = st.dirs[id];
    const io = st.cached.includes(id) ? "cached" : "read";
    if (io === "read") st.cached.push(id);
    st.here = id;
    push("readDir", d, { dir: d.label, looking, n: d.entries.length }, io);
    return d;
  };
  const parentOf = (id: string) => Object.values(st.dirs).find((d) => d.entries.some((e) => e.kind === "dir" && e.to === id && e.name !== "up"))?.id ?? st.root;
  const homeOf = (user: string) => (s === "two" ? user : s === "single" ? st.root : st.dirs[user] ? user : st.root);

  /** Walks a path to the directory that should hold its last name. Returns [dir id, last name] or null. */
  const walkTo = (user: string, path: string, cwd?: string): [string, string] | null => {
    const parts = path.split("/").filter(Boolean);
    let cur = path.startsWith("/") || s === "single" || s === "two" ? st.root : (cwd ?? homeOf(user));
    // Two-level: a name without a user prefix is looked up in the user's own directory.
    if (s === "two" && parts.length === 1) cur = user;
    for (let i = 0; i < parts.length - 1; i++) {
      const name = parts[i];
      if (name === "..") {
        const up = parentOf(cur);
        push("dotdot", st.dirs[cur], { from: st.dirs[cur].label, to: st.dirs[up].label });
        cur = up;
        continue;
      }
      const d = read(cur, name);
      const e = d.entries.find((x) => x.name === name);
      if (!e || e.kind !== "dir") {
        push("notFound", d, { name, dir: d.label });
        return null;
      }
      push("found", d, { name, dir: d.label, to: st.dirs[e.to].label });
      cur = e.to;
      const m = st.mounts.find((x) => x.at === cur);
      if (m) {
        push("mountCross", st.dirs[cur], { at: m.label, dev: m.dev, root: st.dirs[m.root].label });
        cur = m.root;
      }
    }
    return [cur, parts[parts.length - 1]];
  };

  for (const o of script) {
    push("op", null, { op: o.op, user: o.user, path: "path" in o ? o.path : "from" in o ? `${o.from} → ${o.to}` : "/", ...(o.op === "open" && o.cwd ? { cwd: st.dirs[o.cwd].label } : {}) });
    if (o.op === "create" || o.op === "mkdir") {
      if (o.op === "mkdir" && s === "two") {
        push("noSubdir", st.dirs[o.user], { user: o.user });
        continue;
      }
      const w = walkTo(o.user, o.path);
      if (!w) continue;
      const d = read(w[0], w[1]);
      if (d.entries.some((e) => e.name === w[1])) {
        const other = d.entries.find((e) => e.name === w[1])!;
        push("clash", d, { name: w[1], dir: d.label, owner: other.kind === "file" ? st.files[other.to].owner : "—" });
        continue;
      }
      if (o.op === "mkdir") {
        const id = `d${Object.keys(st.dirs).length}`;
        const max = Math.max(...Object.values(st.dirs).filter((x) => x.dev === d.dev).map((x) => x.block));
        st.dirs[id] = { id, label: `${d.label === "/" ? "" : d.label}/${w[1]}`, dev: d.dev, block: max + 1, entries: [] };
        d.entries.push({ name: w[1], kind: "dir", to: id });
      } else {
        const id = `f${Object.keys(st.files).length}`;
        const max = Math.max(19, ...Object.values(st.files).filter((x) => x.dev === d.dev).map((x) => x.block));
        st.files[id] = { id, dev: d.dev, block: max + 1, owner: o.user, links: 1 };
        d.entries.push({ name: w[1], kind: "file", to: id });
      }
      push("linkAdd", d, { name: w[1], dir: d.label });
    } else if (o.op === "open") {
      const w = walkTo(o.user, o.path, o.cwd);
      if (!w) continue;
      const d = read(w[0], w[1]);
      const e = d.entries.find((x) => x.name === w[1]);
      if (!e) push("notFound", d, { name: w[1], dir: d.label });
      else push("found", d, { name: w[1], dir: d.label, to: e.kind === "file" ? `${st.files[e.to].dev}:${st.files[e.to].block}` : st.dirs[e.to].label, file: e.kind === "file" ? 1 : 0 });
    } else if (o.op === "link") {
      const a = walkTo(o.user, o.from);
      if (!a) continue;
      const src = read(a[0], a[1]).entries.find((x) => x.name === a[1]);
      if (!src) {
        push("notFound", st.dirs[a[0]], { name: a[1], dir: st.dirs[a[0]].label });
        continue;
      }
      const b = walkTo(o.user, o.to);
      if (!b) continue;
      const d = read(b[0], b[1]);
      d.entries.push({ name: b[1], kind: src.kind, to: src.to });
      if (src.kind === "file") st.files[src.to].links++;
      push("linkAdd", d, { name: b[1], dir: d.label, links: src.kind === "file" ? st.files[src.to].links : 0 });
    } else if (o.op === "unlink") {
      const w = walkTo(o.user, o.path);
      if (!w) continue;
      const d = read(w[0], w[1]);
      const e = d.entries.find((x) => x.name === w[1]);
      if (!e || e.kind !== "file") continue;
      d.entries = d.entries.filter((x) => x !== e);
      const f = st.files[e.to];
      f.links--;
      push("unlinkName", d, { name: w[1], dir: d.label, links: f.links });
      if (f.links === 0) delete st.files[e.to];
    } else if (o.op === "unlinkDir") {
      const w = walkTo(o.user, o.path);
      if (!w) continue;
      const d = read(w[0], w[1]);
      const e = d.entries.find((x) => x.name === w[1] && x.kind === "dir");
      if (!e) {
        push("notFound", d, { name: w[1], dir: d.label });
        continue;
      }
      d.entries = d.entries.filter((x) => x !== e);
      // How many directory entries still name it (its reference count).
      const refs = Object.values(st.dirs).flatMap((x) => x.entries).filter((x) => x.kind === "dir" && x.to === e.to).length;
      push("unlinkDir", d, { name: w[1], dir: d.label, target: st.dirs[e.to].label, refs });
    } else if (o.op === "gc") {
      // Mark: every directory reachable from the root (and from mounted roots).
      const marked: string[] = [];
      const queue = [st.root];
      while (queue.length) {
        const id = queue.shift()!;
        if (marked.includes(id)) continue;
        marked.push(id);
        const d = read(id, "*");
        push("gcMark", d, { dir: d.label, marked: marked.length });
        for (const e of d.entries) if (e.kind === "dir") queue.push(e.to);
        const m = st.mounts.find((x) => x.at === id);
        if (m) queue.push(m.root);
      }
      // Sweep: free every directory that was not reached, and every file only they named.
      for (const id of Object.keys(st.dirs)) {
        if (marked.includes(id)) continue;
        const d = st.dirs[id];
        const files = d.entries.filter((e) => e.kind === "file");
        for (const e of files) {
          const f = st.files[e.to];
          if (f && --f.links === 0) delete st.files[e.to];
        }
        delete st.dirs[id];
        st.cached = st.cached.filter((x) => x !== id);
        st.here = null;
        push("gcFree", d, { dir: d.label, files: files.length });
      }
    } else {
      // Walk the whole tree below a directory and count its files (like "find" or "du").
      const start = o.path === "/" ? st.root : walkTo(o.user, `${o.path}/x`)?.[0];
      if (!start) continue;
      st.visited = [];
      let count = 0;
      let visits = 0;
      const stack = [start];
      while (stack.length && visits < 12) {
        const id = stack.pop()!;
        if (o.remember && st.visited.includes(id)) {
          push("skipVisited", st.dirs[id], { dir: st.dirs[id].label });
          continue;
        }
        st.visited.push(id);
        visits++;
        const d = read(id, "*");
        const fs = d.entries.filter((e) => e.kind === "file").length;
        count += fs;
        push("visit", d, { dir: d.label, files: fs, count });
        for (const e of [...d.entries].reverse()) if (e.kind === "dir") stack.push(e.to);
      }
      push("count", null, { count, visits, stopped: stack.length ? 1 : 0 });
    }
  }
  st.here = null;
  push("done", null, {});
  return steps;
}
