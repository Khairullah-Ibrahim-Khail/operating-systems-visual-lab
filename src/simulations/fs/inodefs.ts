/**
 * A small UNIX inode file system with the on-disk layout of ext2 (the classic design that the
 * textbooks describe and that ext3/ext4 grew out of), 4 KiB blocks and 128-byte inodes:
 *
 *   block 0      boot area (first 1 KiB) + superblock (at byte 1024)
 *   block 1      group descriptor table
 *   block 2      block bitmap   (one bit per block)
 *   block 3      inode bitmap   (one bit per inode)
 *   blocks 4–5   inode table    (32 inodes per block; inode n is at index n − 1)
 *   blocks 6–63  data blocks    (directories, file data, indirect blocks)
 *
 * An inode holds 12 direct block pointers and one single-indirect pointer (4-byte pointers, so an
 * indirect block holds 1024 more). Inode 2 is the root directory, inode 11 is lost+found, as in
 * ext2. System calls go through the kernel's caches: the dentry cache (name → inode), the inode
 * cache and the page cache (disk blocks in RAM). A block is read from the disk only on a cache miss;
 * a write only dirties the page cache, and fsync() writes the dirty blocks to the disk.
 * One step = one thing the kernel does; every step records the full state.
 */

export const BLOCK_SIZE = 4096;
export const INODE_SIZE = 128;
export const INODES_PER_BLOCK = BLOCK_SIZE / INODE_SIZE; // 32
export const NBLOCKS = 64;
export const NINODES = 64;
export const DIRECT = 12;
export const PTRS_PER_BLOCK = BLOCK_SIZE / 4; // 1024
export const ITABLE = 4;
export const FIRST_DATA = 6;
export const ROOT = 2;

export type InodeType = "dir" | "file" | "symlink";
export interface Inode {
  ino: number;
  type: InodeType;
  /** Permission bits, e.g. 0o644. */
  mode: number;
  uid: number;
  gid: number;
  links: number;
  size: number;
  direct: number[];
  indirect: number | null;
  /** Fast symlink: the target path is stored in the inode itself (under 60 bytes). */
  target?: string;
}
export interface DirEntry {
  name: string;
  ino: number;
}
export type BlockUse = "boot+super" | "gdt" | "bbitmap" | "ibitmap" | "itable" | "dir" | "data" | "indirect" | "free";

export interface FsState {
  inodes: Record<number, Inode>;
  /** Directory contents, by the directory's data block. */
  dirBlocks: Record<number, DirEntry[]>;
  /** What each block holds. */
  use: BlockUse[];
  /** Owner inode of each data / dir / indirect block. */
  owner: Record<number, number>;
  /** Contents of an indirect block: the block numbers it points to. */
  indirect: Record<number, number[]>;
  blockBitmap: boolean[];
  inodeBitmap: boolean[];
  /** Kernel caches (RAM). */
  pageCache: number[];
  dirty: number[];
  dcache: Array<{ dir: number; name: string; ino: number }>;
  icache: number[];
  /** System-wide open-file table and the process's file-descriptor table. */
  openFiles: Array<{ id: number; ino: number; offset: number; flags: string; refs: number }>;
  fds: Array<{ fd: number; of: number }>;
}

export type FsKind =
  | "syscall"
  | "dcacheHit"
  | "dcacheMiss"
  | "inodeRead"
  | "dirScan"
  | "permCheck"
  | "notFound"
  | "denied"
  | "followLink"
  | "allocInode"
  | "allocBlock"
  | "dirAdd"
  | "dirRemove"
  | "linkCount"
  | "freeInode"
  | "freeBlock"
  | "fdOpen"
  | "fdClose"
  | "mapBlock"
  | "dataRead"
  | "dataWrite"
  | "writeback"
  | "return";

export interface FsStep {
  kind: FsKind;
  /** Disk block touched (the block that is read, written or changed), if any. */
  block: number | null;
  /** Did that block come from the disk (miss) or the page cache (hit)? Writes: dirty or written back. */
  io: "diskRead" | "cacheHit" | "dirty" | "diskWrite" | null;
  ino?: number;
  data: Record<string, string | number>;
  state: FsState;
}

export type FsOp =
  | { op: "open"; path: string; flags?: "r" | "w" | "creat" }
  /** read() continues at the file position in the open-file table; pread() (offset given) does not use it. */
  | { op: "read"; fd: number; offset?: number; bytes: number }
  | { op: "write"; fd: number; text: string }
  | { op: "close"; fd: number }
  | { op: "fsync"; fd: number }
  | { op: "sync" }
  | { op: "link"; from: string; to: string }
  | { op: "symlink"; target: string; path: string }
  | { op: "unlink"; path: string }
  | { op: "stat"; path: string };

export interface FsSetup {
  uid: number;
  gid: number;
  /** Pre-existing tree: path → file (size in bytes, mode, owner) or dir. */
  files: Array<{ path: string; type: InodeType; size?: number; mode?: number; uid?: number; target?: string; text?: string }>;
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
/** Where inode n lives on the disk: inode-table block and byte offset (ext2: index n − 1). */
export const inodeBlock = (n: number) => ITABLE + Math.floor((n - 1) / INODES_PER_BLOCK);
export const inodeOffset = (n: number) => ((n - 1) % INODES_PER_BLOCK) * INODE_SIZE;
/** File block i of an inode: direct pointer, or slot i − 12 of the single-indirect block. */
export const pointerFor = (i: number): { kind: "direct"; slot: number } | { kind: "indirect"; slot: number } =>
  i < DIRECT ? { kind: "direct", slot: i } : { kind: "indirect", slot: i - DIRECT };
/** Largest file with 12 direct pointers and one single-indirect block (this model). */
export const MAX_FILE = (DIRECT + PTRS_PER_BLOCK) * BLOCK_SIZE;
/**
 * Textbook limit of the full UNIX inode (12 direct + single, double and triple indirect):
 * (12 + p + p² + p³) × blockSize, with p = blockSize / pointerSize pointers per block.
 * Real ext2/ext3 files are also capped by other fields (2 TiB with 4 KiB blocks), so this is the
 * pointer-structure limit only. Uses BigInt because p³ × blockSize passes 2⁵³ for big blocks.
 */
export function inodeMaxBytes(blockSize: number, pointerSize: number): bigint {
  const p = BigInt(blockSize / pointerSize);
  return (12n + p + p * p + p * p * p) * BigInt(blockSize);
}
/** Disk reads needed to find file block i (inode already in memory): 0 direct, 1 single, 2 double, 3 triple. */
export function lookupReads(i: number, blockSize: number, pointerSize: number): number {
  const p = blockSize / pointerSize;
  if (i < 12) return 0;
  if (i < 12 + p) return 1;
  if (i < 12 + p + p * p) return 2;
  return 3;
}

/** Builds the starting disk (the state after mkfs and the setup files were created, all clean, caches cold). */
export function mkfs(setup: FsSetup): FsState {
  const st: FsState = {
    inodes: {},
    dirBlocks: {},
    use: Array.from({ length: NBLOCKS }, (_, b) => (b === 0 ? "boot+super" : b === 1 ? "gdt" : b === 2 ? "bbitmap" : b === 3 ? "ibitmap" : b < FIRST_DATA ? "itable" : "free")),
    owner: {},
    indirect: {},
    blockBitmap: Array.from({ length: NBLOCKS }, (_, b) => b < FIRST_DATA),
    inodeBitmap: Array.from({ length: NINODES + 1 }, (_, i) => i >= 1 && i <= 11),
    pageCache: [],
    dirty: [],
    dcache: [],
    icache: [],
    openFiles: [],
    fds: [
      { fd: 0, of: -1 },
      { fd: 1, of: -1 },
      { fd: 2, of: -1 },
    ],
  };
  const takeBlock = (ino: number, use: BlockUse) => {
    const b = st.blockBitmap.findIndex((x, i) => !x && i >= FIRST_DATA);
    st.blockBitmap[b] = true;
    st.use[b] = use;
    st.owner[b] = ino;
    return b;
  };
  const mkdir = (ino: number, parent: number, mode = 0o755, uid = 0) => {
    const b = takeBlock(ino, "dir");
    st.inodes[ino] = { ino, type: "dir", mode, uid, gid: uid, links: 2, size: BLOCK_SIZE, direct: [b], indirect: null };
    st.dirBlocks[b] = [
      { name: ".", ino },
      { name: "..", ino: parent },
    ];
    st.inodeBitmap[ino] = true;
  };
  mkdir(ROOT, ROOT);
  // lost+found is inode 11, as mke2fs makes it.
  mkdir(11, ROOT, 0o700);
  st.dirBlocks[st.inodes[ROOT].direct[0]].push({ name: "lost+found", ino: 11 });
  st.inodes[ROOT].links++;
  let next = 12;
  const lookup = (dir: number, name: string) => st.dirBlocks[st.inodes[dir].direct[0]].find((e) => e.name === name)?.ino;
  for (const f of setup.files) {
    const parts = f.path.split("/").filter(Boolean);
    let dir = ROOT;
    for (const p of parts.slice(0, -1)) dir = lookup(dir, p)!;
    const name = parts[parts.length - 1];
    const ino = next++;
    if (f.type === "dir") {
      mkdir(ino, dir, f.mode ?? 0o755, f.uid ?? 0);
      st.inodes[dir].links++;
    } else if (f.type === "symlink") {
      st.inodes[ino] = { ino, type: "symlink", mode: 0o777, uid: f.uid ?? 0, gid: f.uid ?? 0, links: 1, size: f.target!.length, direct: [], indirect: null, target: f.target };
      st.inodeBitmap[ino] = true;
    } else {
      const size = f.size ?? 0;
      const n = Math.ceil(size / BLOCK_SIZE);
      const inode: Inode = { ino, type: "file", mode: f.mode ?? 0o644, uid: f.uid ?? 0, gid: f.uid ?? 0, links: 1, size, direct: [], indirect: null };
      st.inodes[ino] = inode;
      st.inodeBitmap[ino] = true;
      for (let i = 0; i < n; i++) {
        if (i === DIRECT) {
          inode.indirect = takeBlock(ino, "indirect");
          st.indirect[inode.indirect] = [];
        }
        const b = takeBlock(ino, "data");
        if (i < DIRECT) inode.direct.push(b);
        else st.indirect[inode.indirect!].push(b);
      }
    }
    st.dirBlocks[st.inodes[dir].direct[0]].push({ name, ino });
  }
  return st;
}

/** Runs a script of system calls for one process (uid/gid of the setup); returns every kernel step. */
export function runFs(setup: FsSetup, script: FsOp[]): FsStep[] {
  const st = mkfs(setup);
  const steps: FsStep[] = [];
  const push = (kind: FsKind, block: number | null, io: FsStep["io"], data: Record<string, string | number> = {}, ino?: number) =>
    steps.push({ kind, block, io, ino, data, state: copy(st) });
  /** Reads a block through the page cache. */
  const readBlock = (b: number): "diskRead" | "cacheHit" => {
    if (st.pageCache.includes(b)) return "cacheHit";
    st.pageCache.push(b);
    return "diskRead";
  };
  const dirtyBlock = (b: number) => {
    if (!st.pageCache.includes(b)) st.pageCache.push(b);
    if (!st.dirty.includes(b)) st.dirty.push(b);
  };
  const getInode = (ino: number) => {
    const b = inodeBlock(ino);
    if (st.icache.includes(ino)) return;
    const io = readBlock(b);
    st.icache.push(ino);
    push("inodeRead", b, io, { ino, offset: inodeOffset(ino) }, ino);
  };
  const may = (inode: Inode, bit: 4 | 2 | 1) => {
    // root (CAP_DAC_OVERRIDE) may read, write and search anything; it may execute a regular file only
    // if at least one x bit is set.
    if (setup.uid === 0) return bit !== 1 || inode.type === "dir" || (inode.mode & 0o111) !== 0;
    const shift = inode.uid === setup.uid ? 6 : inode.gid === setup.gid ? 3 : 0;
    return ((inode.mode >> shift) & bit) !== 0;
  };
  const rwx = (m: number) => [6, 3, 0].map((s) => ["r", "w", "x"].map((c, i) => ((m >> (s + 2 - i)) & 1 ? c : "-")).join("")).join("");

  /** Path walk (namei). Returns the inode, or null after an error step. */
  const walk = (path: string, opts: { parent?: boolean; follow?: boolean } = {}, depth = 0): { ino: number; dir: number; name: string } | null => {
    const parts = path.split("/").filter(Boolean);
    let dir = ROOT;
    getInode(ROOT);
    const upto = opts.parent ? parts.length - 1 : parts.length;
    for (let i = 0; i < upto; i++) {
      const name = parts[i];
      const d = st.inodes[dir];
      // Searching a directory needs execute (search) permission on it.
      if (!may(d, 1)) {
        push("denied", null, null, { name: name, dir, mode: rwx(d.mode), need: "x", err: "EACCES" }, dir);
        return null;
      }
      push("permCheck", null, null, { dir, mode: rwx(d.mode), need: "x" }, dir);
      const hit = st.dcache.find((e) => e.dir === dir && e.name === name);
      let ino: number | undefined;
      if (hit) {
        ino = hit.ino;
        push("dcacheHit", null, null, { name, dir, ino }, ino);
      } else {
        push("dcacheMiss", null, null, { name, dir });
        const b = d.direct[0];
        const io = readBlock(b);
        ino = st.dirBlocks[b].find((e) => e.name === name)?.ino;
        push("dirScan", b, io, { name, dir, ino: ino ?? 0, entries: st.dirBlocks[b].length }, ino);
        if (ino === undefined) {
          push("notFound", null, null, { name, path, err: "ENOENT" });
          return null;
        }
        st.dcache.push({ dir, name, ino });
      }
      getInode(ino);
      const node = st.inodes[ino];
      const last = i === upto - 1;
      if (node.type === "symlink" && (!last || opts.follow !== false)) {
        if (depth >= 8) {
          push("notFound", null, null, { name, path, err: "ELOOP" });
          return null;
        }
        const rest = parts.slice(i + 1).join("/");
        const target = node.target!.startsWith("/") ? node.target! : `${parts.slice(0, i).map((p) => `/${p}`).join("")}/${node.target}`;
        const next = rest ? `${target}/${rest}` : target;
        // A fast symlink keeps its path inside the inode, which is already in the inode cache.
        push("followLink", null, null, { name, target: node.target!, next }, ino);
        return walk(next, opts, depth + 1);
      }
      if (!last && node.type !== "dir") {
        push("notFound", null, null, { name, path, err: "ENOTDIR" });
        return null;
      }
      dir = last ? dir : ino;
      if (last) return { ino, dir, name };
    }
    return { ino: dir, dir, name: parts[parts.length - 1] ?? "/" };
  };
  const addEntry = (dir: number, name: string, ino: number) => {
    const b = st.inodes[dir].direct[0];
    readBlock(b);
    st.dirBlocks[b].push({ name, ino });
    st.dcache.push({ dir, name, ino });
    dirtyBlock(b);
    push("dirAdd", b, "dirty", { name, dir, ino }, ino);
  };
  const allocInode = (type: InodeType, extra: Partial<Inode> = {}) => {
    const ino = st.inodeBitmap.findIndex((x, i) => i > 11 && !x);
    st.inodeBitmap[ino] = true;
    dirtyBlock(3);
    push("allocInode", 3, "dirty", { ino, bit: ino - 1 }, ino);
    st.inodes[ino] = { ino, type, mode: type === "file" ? 0o644 : 0o777, uid: setup.uid, gid: setup.gid, links: 1, size: 0, direct: [], indirect: null, ...extra };
    st.icache.push(ino);
    dirtyBlock(inodeBlock(ino));
    return ino;
  };
  const allocBlock = (ino: number) => {
    const b = st.blockBitmap.findIndex((x, i) => !x && i >= FIRST_DATA);
    st.blockBitmap[b] = true;
    st.use[b] = "data";
    st.owner[b] = ino;
    dirtyBlock(2);
    push("allocBlock", 2, "dirty", { block: b, bit: b, ino }, ino);
    return b;
  };
  const freeFile = (ino: number) => {
    const node = st.inodes[ino];
    const blocks = [...node.direct, ...(node.indirect !== null ? [...st.indirect[node.indirect], node.indirect] : [])];
    for (const b of blocks) {
      st.blockBitmap[b] = false;
      st.use[b] = "free";
      delete st.owner[b];
      delete st.indirect[b];
      st.pageCache = st.pageCache.filter((x) => x !== b);
      st.dirty = st.dirty.filter((x) => x !== b);
    }
    // Like ext2's truncate: clear the inode's pointers, then give the blocks back.
    node.direct = [];
    node.indirect = null;
    node.size = 0;
    if (blocks.length) {
      dirtyBlock(2);
      push("freeBlock", 2, "dirty", { blocks: blocks.join(", "), n: blocks.length, ino }, ino);
    }
    st.inodeBitmap[ino] = false;
    delete st.inodes[ino];
    st.icache = st.icache.filter((x) => x !== ino);
    dirtyBlock(3);
    push("freeInode", 3, "dirty", { ino, bit: ino - 1 }, ino);
  };

  for (const o of script) {
    if (o.op === "open") {
      push("syscall", null, null, { call: `open("${o.path}", ${o.flags === "creat" ? "O_CREAT|O_WRONLY" : o.flags === "w" ? "O_WRONLY" : "O_RDONLY"})` });
      let ino: number;
      if (o.flags === "creat") {
        const p = walk(o.path, { parent: true });
        if (!p) continue;
        const parent = p.ino;
        const name = o.path.split("/").filter(Boolean).pop()!;
        const exists = st.dirBlocks[st.inodes[parent].direct[0]].find((e) => e.name === name);
        if (exists) {
          ino = exists.ino;
          getInode(ino);
          const node = st.inodes[ino];
          if (!may(node, 2)) {
            push("denied", null, null, { name, ino, mode: rwx(node.mode), need: "w", err: "EACCES" }, ino);
            continue;
          }
          push("permCheck", null, null, { ino, mode: rwx(node.mode), need: "w" }, ino);
        } else {
          const d = st.inodes[parent];
          // Creating a name needs write and search permission on the directory.
          if (!may(d, 2)) {
            push("denied", null, null, { name, dir: parent, mode: rwx(d.mode), need: "w", err: "EACCES" }, parent);
            continue;
          }
          push("permCheck", null, null, { dir: parent, mode: rwx(d.mode), need: "w" }, parent);
          ino = allocInode("file");
          addEntry(parent, name, ino);
        }
      } else {
        const p = walk(o.path);
        if (!p) continue;
        ino = p.ino;
        const node = st.inodes[ino];
        const bit = o.flags === "w" ? 2 : 4;
        if (!may(node, bit)) {
          push("denied", null, null, { name: p.name, ino, mode: rwx(node.mode), need: bit === 2 ? "w" : "r", err: "EACCES" }, ino);
          continue;
        }
        push("permCheck", null, null, { ino, mode: rwx(node.mode), need: bit === 2 ? "w" : "r" }, ino);
      }
      const id = (st.openFiles.reduce((a, f) => Math.max(a, f.id), 0) || 0) + 1;
      st.openFiles.push({ id, ino, offset: 0, flags: o.flags === "r" || !o.flags ? "O_RDONLY" : "O_WRONLY", refs: 1 });
      const fd = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !st.fds.some((x) => x.fd === n))!;
      st.fds.push({ fd, of: id });
      push("fdOpen", null, null, { fd, of: id, ino }, ino);
      push("return", null, null, { call: "open", value: fd });
    } else if (o.op === "read" || o.op === "write") {
      const f = st.fds.find((x) => x.fd === o.fd);
      const of = f ? st.openFiles.find((x) => x.id === f.of) : undefined;
      push("syscall", null, null, { call: o.op === "read" ? (o.offset === undefined ? `read(${o.fd}, buf, ${o.bytes})` : `pread(${o.fd}, buf, ${o.bytes}, ${o.offset})`) : `write(${o.fd}, "${o.text}", ${o.text.length})` });
      if (!of) {
        push("return", null, null, { call: o.op, value: -1, err: "EBADF" });
        continue;
      }
      const node = st.inodes[of.ino];
      if (o.op === "read") {
        const start = o.offset ?? of.offset;
        const first = Math.floor(start / BLOCK_SIZE);
        const end = Math.min(node.size, start + o.bytes);
        let got = 0;
        // At or past the end of the file, read() returns 0 and touches no block.
        for (let i = first; start < end && i * BLOCK_SIZE < end; i++) {
          const ptr = pointerFor(i);
          let b: number;
          if (ptr.kind === "direct") {
            b = node.direct[i];
            push("mapBlock", null, null, { i, slot: ptr.slot, kind: "direct", block: b }, node.ino);
          } else {
            const ib = node.indirect!;
            const io = readBlock(ib);
            b = st.indirect[ib][ptr.slot];
            push("mapBlock", ib, io, { i, slot: ptr.slot, kind: "indirect", block: b, via: ib }, node.ino);
          }
          const io = readBlock(b);
          const n = Math.min(end, (i + 1) * BLOCK_SIZE) - Math.max(start, i * BLOCK_SIZE);
          got += n;
          push("dataRead", b, io, { i, block: b, bytes: n }, node.ino);
        }
        // read() moves the file position; pread() leaves it where it was.
        if (o.offset === undefined) of.offset = start + got;
        push("return", null, null, { call: o.offset === undefined ? "read" : "pread", value: got });
      } else {
        const i = Math.floor(of.offset / BLOCK_SIZE);
        if (i >= DIRECT || Math.floor((of.offset + o.text.length - 1) / BLOCK_SIZE) !== i) throw new Error("write: this model writes inside one direct block");
        let b = node.direct[i];
        if (b === undefined) {
          b = allocBlock(node.ino);
          node.direct.push(b);
        }
        dirtyBlock(b);
        of.offset += o.text.length;
        node.size = Math.max(node.size, of.offset);
        dirtyBlock(inodeBlock(node.ino));
        push("dataWrite", b, "dirty", { block: b, bytes: o.text.length, size: node.size }, node.ino);
        push("return", null, null, { call: "write", value: o.text.length });
      }
    } else if (o.op === "fsync" || o.op === "sync") {
      // fsync(fd) writes only this file's dirty blocks: its data, its indirect block and the
      // inode-table block holding its inode. The directory entry and the bitmaps are NOT included
      // (man 2 fsync: the directory needs its own fsync). sync() writes every dirty block.
      let mine = (_b: number) => true;
      if (o.op === "fsync") {
        push("syscall", null, null, { call: `fsync(${o.fd})` });
        const f = st.fds.find((x) => x.fd === o.fd);
        const ino = f ? st.openFiles.find((x) => x.id === f.of)?.ino : undefined;
        if (ino === undefined) {
          push("return", null, null, { call: "fsync", value: -1, err: "EBADF" });
          continue;
        }
        mine = (b) => st.owner[b] === ino || b === inodeBlock(ino);
      } else push("syscall", null, null, { call: "sync()" });
      for (const b of [...st.dirty].filter(mine).sort((a, c) => a - c)) {
        st.dirty = st.dirty.filter((x) => x !== b);
        push("writeback", b, "diskWrite", { block: b, use: st.use[b] });
      }
      push("return", null, null, { call: o.op, value: 0 });
    } else if (o.op === "close") {
      push("syscall", null, null, { call: `close(${o.fd})` });
      const f = st.fds.find((x) => x.fd === o.fd);
      if (f) {
        st.fds = st.fds.filter((x) => x !== f);
        const of = st.openFiles.find((x) => x.id === f.of)!;
        of.refs--;
        if (of.refs === 0) st.openFiles = st.openFiles.filter((x) => x !== of);
        push("fdClose", null, null, { fd: o.fd, of: of.id }, of.ino);
        // An unlinked file that was still open is freed at the last close.
        const node = st.inodes[of.ino];
        if (node && node.links === 0 && !st.openFiles.some((f) => f.ino === of.ino)) freeFile(of.ino);
      }
      push("return", null, null, { call: "close", value: 0 });
    } else if (o.op === "link") {
      push("syscall", null, null, { call: `link("${o.from}", "${o.to}")` });
      const src = walk(o.from, { follow: false });
      if (!src) continue;
      const dst = walk(o.to, { parent: true });
      if (!dst) continue;
      const node = st.inodes[src.ino];
      addEntry(dst.ino, o.to.split("/").filter(Boolean).pop()!, src.ino);
      node.links++;
      dirtyBlock(inodeBlock(src.ino));
      push("linkCount", inodeBlock(src.ino), "dirty", { ino: src.ino, links: node.links }, src.ino);
      push("return", null, null, { call: "link", value: 0 });
    } else if (o.op === "symlink") {
      push("syscall", null, null, { call: `symlink("${o.target}", "${o.path}")` });
      const dst = walk(o.path, { parent: true });
      if (!dst) continue;
      const ino = allocInode("symlink", { target: o.target, size: o.target.length });
      addEntry(dst.ino, o.path.split("/").filter(Boolean).pop()!, ino);
      push("return", null, null, { call: "symlink", value: 0 });
    } else if (o.op === "unlink") {
      push("syscall", null, null, { call: `unlink("${o.path}")` });
      const p = walk(o.path, { follow: false });
      if (!p) continue;
      const b = st.inodes[p.dir].direct[0];
      st.dirBlocks[b] = st.dirBlocks[b].filter((e) => !(e.name === p.name && e.ino === p.ino));
      st.dcache = st.dcache.filter((e) => !(e.dir === p.dir && e.name === p.name));
      dirtyBlock(b);
      push("dirRemove", b, "dirty", { name: p.name, ino: p.ino }, p.ino);
      const node = st.inodes[p.ino];
      node.links--;
      dirtyBlock(inodeBlock(p.ino));
      push("linkCount", inodeBlock(p.ino), "dirty", { ino: p.ino, links: node.links }, p.ino);
      // The inode and its blocks are freed only when no name and no open file refers to it.
      if (node.links === 0 && !st.openFiles.some((f) => f.ino === p.ino)) freeFile(p.ino);
      push("return", null, null, { call: "unlink", value: 0 });
    } else if (o.op === "stat") {
      push("syscall", null, null, { call: `stat("${o.path}")` });
      const p = walk(o.path);
      if (!p) continue;
      const n = st.inodes[p.ino];
      push("return", null, null, { call: "stat", value: 0, ino: n.ino, size: n.size, links: n.links, mode: rwx(n.mode) });
    }
  }
  return steps;
}
