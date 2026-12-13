import { describe, expect, it } from 'vitest';
import {
  BLOCK_SIZE,
  MAX_FILE,
  inodeBlock,
  inodeMaxBytes,
  inodeOffset,
  lookupReads,
  mkfs,
  runFs,
  type FsSetup,
  type FsStep,
} from '@/simulations/fs/inodefs';

// Hand-built disk. mkfs hands out data blocks first-free from block 6 and inodes from 12:
//   root dir → block 6 (inode 2), lost+found → block 7 (inode 11)
//   /home 12 → b8 · /home/ali 13 → b9 · notes.txt 14 (10000 B = 3 blocks) → b10,11,12
//   /etc 15 → b13 · /etc/shadow 16 (1200 B, 0640 root) → b14
//   big.bin 17 (60000 B = ⌈60000/4096⌉ = 15 blocks) → direct b15..b26, indirect b27 → b28,29,30
//   /home/ali/link 18 → fast symlink "notes.txt" (no data block)
const SETUP: FsSetup = {
  uid: 1000,
  gid: 1000,
  files: [
    { path: '/home', type: 'dir' },
    { path: '/home/ali', type: 'dir', uid: 1000 },
    { path: '/home/ali/notes.txt', type: 'file', size: 10000, uid: 1000 },
    { path: '/etc', type: 'dir' },
    { path: '/etc/shadow', type: 'file', size: 1200, mode: 0o640 },
    { path: '/home/ali/big.bin', type: 'file', size: 60000, uid: 1000 },
    { path: '/home/ali/link', type: 'symlink', target: 'notes.txt', uid: 1000 },
  ],
};
const disk = (steps: FsStep[]) => steps.filter((s) => s.io === 'diskRead').map((s) => s.block);
const ret = (steps: FsStep[]) => steps.filter((s) => s.kind === 'return' || s.kind === 'notFound' || s.kind === 'denied').map((s) => s.data);

describe('inode file system: layout (ext2-style, 4 KiB blocks, 128-byte inodes)', () => {
  it('lays out the disk as worked out by hand', () => {
    const st = mkfs(SETUP);
    expect(st.inodes[2].direct).toEqual([6]);
    expect(st.inodes[11].direct).toEqual([7]);
    expect(st.inodes[14].direct).toEqual([10, 11, 12]);
    expect(st.inodes[17].direct).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26]);
    expect(st.inodes[17].indirect).toBe(27);
    expect(st.indirect[27]).toEqual([28, 29, 30]);
    expect(st.inodes[18].target).toBe('notes.txt');
    // root: ".", its own "..", and lost+found's ".." and /home's ".." and /etc's ".." → 2 + 3 subdirs = 5
    expect(st.inodes[2].links).toBe(5);
    expect(st.blockBitmap.filter(Boolean).length).toBe(31); // blocks 0..30
  });
  it('finds an inode in the inode table (ext2: index n − 1, 32 per block)', () => {
    expect(inodeBlock(2)).toBe(4);
    expect(inodeOffset(2)).toBe(128);
    expect(inodeBlock(14)).toBe(4);
    expect(inodeOffset(14)).toBe(13 * 128); // 1664
    expect(inodeBlock(33)).toBe(5);
    expect(inodeOffset(33)).toBe(0);
  });
  it('gives the textbook maximum file sizes', () => {
    // This model: (12 + 1024) × 4096 = 4 243 456 bytes.
    expect(MAX_FILE).toBe(4_243_456);
    // Silberschatz: 4 KiB blocks, 4-byte pointers → p = 1024:
    // (12 + 1024 + 1024² + 1024³) × 4096 = 4 402 345 721 856 bytes (just over 4 TiB).
    expect(inodeMaxBytes(4096, 4)).toBe(4_402_345_721_856n);
    // 1 KiB blocks, 4-byte pointers → p = 256: (12 + 256 + 65536 + 16777216) × 1024 = 17 247 252 480.
    expect(inodeMaxBytes(1024, 4)).toBe(17_247_252_480n);
  });
  it('counts the extra disk reads to find a block', () => {
    expect(lookupReads(11, 4096, 4)).toBe(0);
    expect(lookupReads(12, 4096, 4)).toBe(1);
    expect(lookupReads(12 + 1024 - 1, 4096, 4)).toBe(1);
    expect(lookupReads(12 + 1024, 4096, 4)).toBe(2);
    expect(lookupReads(12 + 1024 + 1024 * 1024, 4096, 4)).toBe(3);
  });
});

describe('inode file system: open, path walk and caches', () => {
  it('a cold open reads the inode table once and one directory block per component', () => {
    const steps = runFs(SETUP, [{ op: 'open', path: '/home/ali/notes.txt' }]);
    // inode-table block 4 (root inode), then the data blocks of /, /home and /home/ali.
    expect(disk(steps)).toEqual([4, 6, 8, 9]);
    expect(steps.filter((s) => s.kind === 'dcacheMiss').length).toBe(3);
    expect(ret(steps).at(-1)).toEqual({ call: 'open', value: 3 }); // 0, 1, 2 are taken
    const last = steps.at(-1)!.state;
    expect(last.fds.at(-1)).toEqual({ fd: 3, of: 1 });
    expect(last.openFiles).toEqual([{ id: 1, ino: 14, offset: 0, flags: 'O_RDONLY', refs: 1 }]);
  });
  it('a second open of the same path hits the dentry cache and reads nothing from the disk', () => {
    const steps = runFs(SETUP, [
      { op: 'open', path: '/home/ali/notes.txt' },
      { op: 'open', path: '/home/ali/notes.txt' },
    ]);
    const second = steps.slice(steps.findIndex((s, i) => i > 0 && s.kind === 'syscall'));
    expect(disk(second)).toEqual([]);
    expect(second.filter((s) => s.kind === 'dcacheHit').length).toBe(3);
    expect(ret(second).at(-1)).toEqual({ call: 'open', value: 4 });
    expect(second.at(-1)!.state.openFiles.length).toBe(2); // each open() gets its own entry and offset
  });
  it('a missing name gives ENOENT', () => {
    const steps = runFs(SETUP, [{ op: 'open', path: '/home/ali/nope' }]);
    expect(ret(steps).at(-1)).toMatchObject({ err: 'ENOENT' });
  });
});

describe('inode file system: reading through direct and indirect pointers', () => {
  it('pread at byte 8192 of a 10000-byte file reads the third block (b12) and returns 1808 bytes', () => {
    const steps = runFs(SETUP, [
      { op: 'open', path: '/home/ali/notes.txt' },
      { op: 'read', fd: 3, offset: 8192, bytes: 4096 },
    ]);
    const map = steps.find((s) => s.kind === 'mapBlock')!;
    expect(map.data).toMatchObject({ i: 2, kind: 'direct', block: 12 });
    expect(steps.find((s) => s.kind === 'dataRead')!).toMatchObject({ block: 12, io: 'diskRead' });
    expect(ret(steps).at(-1)).toEqual({ call: 'pread', value: 10000 - 8192 });
    expect(steps.at(-1)!.state.openFiles[0].offset).toBe(0); // pread does not move the file position
  });
  it('file block 12 goes through the single-indirect block: two disk reads (b27, then b28)', () => {
    const steps = runFs(SETUP, [
      { op: 'open', path: '/home/ali/big.bin' },
      { op: 'read', fd: 3, offset: 12 * BLOCK_SIZE, bytes: 4096 },
    ]);
    const read = steps.slice(steps.findIndex((s) => s.kind === 'syscall' && String(s.data.call).startsWith('pread')));
    expect(disk(read)).toEqual([27, 28]);
    expect(read.find((s) => s.kind === 'mapBlock')!.data).toMatchObject({ kind: 'indirect', slot: 0, via: 27, block: 28 });
  });
  it('reading the same block again is a page-cache hit', () => {
    const steps = runFs(SETUP, [
      { op: 'open', path: '/home/ali/notes.txt' },
      { op: 'read', fd: 3, offset: 0, bytes: 100 },
      { op: 'read', fd: 3, offset: 0, bytes: 100 },
    ]);
    const reads = steps.filter((s) => s.kind === 'dataRead');
    expect(reads.map((s) => s.io)).toEqual(['diskRead', 'cacheHit']);
  });
});

describe('inode file system: sequential read()', () => {
  it('three read() calls of 4096 bytes return 4096, 4096, 1808 and move the file position to 10000', () => {
    const steps = runFs(SETUP, [
      { op: 'open', path: '/home/ali/notes.txt' },
      { op: 'read', fd: 3, bytes: 4096 },
      { op: 'read', fd: 3, bytes: 4096 },
      { op: 'read', fd: 3, bytes: 4096 },
      { op: 'read', fd: 3, bytes: 4096 },
    ]);
    expect(ret(steps).filter((r) => r.call === 'read').map((r) => r.value)).toEqual([4096, 4096, 1808, 0]);
    expect(steps.filter((s) => s.kind === 'dataRead').map((s) => s.block)).toEqual([10, 11, 12]);
    expect(steps.at(-1)!.state.openFiles[0].offset).toBe(10000);
  });
});

describe('inode file system: permissions (owner → group → other, first match wins)', () => {
  it('uid 1000 cannot read /etc/shadow (rw-r----- root:root)', () => {
    const steps = runFs(SETUP, [{ op: 'open', path: '/etc/shadow' }]);
    expect(ret(steps).at(-1)).toMatchObject({ err: 'EACCES', mode: 'rw-r-----', need: 'r' });
  });
  it('root can', () => {
    const steps = runFs({ ...SETUP, uid: 0, gid: 0 }, [{ op: 'open', path: '/etc/shadow' }]);
    expect(ret(steps).at(-1)).toEqual({ call: 'open', value: 3 });
  });
  it('the owner bits decide for the owner even when "other" allows more', () => {
    const s: FsSetup = { uid: 1000, gid: 1000, files: [{ path: '/f', type: 'file', size: 10, mode: 0o047, uid: 1000 }] };
    expect(ret(runFs(s, [{ op: 'open', path: '/f' }])).at(-1)).toMatchObject({ err: 'EACCES', mode: '---r--rwx' });
  });
  it('a directory without x blocks the walk through it', () => {
    const s: FsSetup = {
      uid: 1000,
      gid: 1000,
      files: [
        { path: '/d', type: 'dir', mode: 0o700, uid: 0 },
        { path: '/d/f', type: 'file', size: 10, mode: 0o666 },
      ],
    };
    expect(ret(runFs(s, [{ op: 'open', path: '/d/f' }])).at(-1)).toMatchObject({ err: 'EACCES', need: 'x' });
  });
});

describe('inode file system: hard and symbolic links', () => {
  it('link adds a name and raises the link count; the inode lives until the last name goes', () => {
    const steps = runFs(SETUP, [
      { op: 'link', from: '/home/ali/notes.txt', to: '/home/ali/n2' },
      { op: 'unlink', path: '/home/ali/notes.txt' },
      { op: 'stat', path: '/home/ali/n2' },
      { op: 'unlink', path: '/home/ali/n2' },
    ]);
    const counts = steps.filter((s) => s.kind === 'linkCount').map((s) => s.data.links);
    expect(counts).toEqual([2, 1, 0]);
    expect(ret(steps).find((r) => r.call === 'stat')).toMatchObject({ ino: 14, size: 10000, links: 1 });
    const freed = steps.find((s) => s.kind === 'freeBlock')!;
    expect(freed.data.blocks).toBe('10, 11, 12');
    const end = steps.at(-1)!.state;
    expect(end.inodes[14]).toBeUndefined();
    expect([10, 11, 12].map((b) => end.blockBitmap[b])).toEqual([false, false, false]);
    expect(end.inodeBitmap[14]).toBe(false);
  });
  it('a symlink is followed by path name; after the target goes it dangles (ENOENT)', () => {
    const steps = runFs(SETUP, [
      { op: 'stat', path: '/home/ali/link' },
      { op: 'unlink', path: '/home/ali/notes.txt' },
      { op: 'stat', path: '/home/ali/link' },
    ]);
    expect(steps.some((s) => s.kind === 'followLink' && s.data.target === 'notes.txt')).toBe(true);
    const rs = ret(steps);
    expect(rs[0]).toMatchObject({ call: 'stat', ino: 14 });
    expect(rs.at(-1)).toMatchObject({ err: 'ENOENT' });
  });
  it('an open file that is unlinked is freed only at close', () => {
    const steps = runFs(SETUP, [
      { op: 'open', path: '/home/ali/notes.txt' },
      { op: 'unlink', path: '/home/ali/notes.txt' },
      { op: 'close', fd: 3 },
    ]);
    const unlinkEnd = steps.findIndex((s) => s.kind === 'return' && s.data.call === 'unlink');
    expect(steps[unlinkEnd].state.inodes[14].links).toBe(0);
    expect(steps.slice(0, unlinkEnd).some((s) => s.kind === 'freeInode')).toBe(false);
    expect(steps.slice(unlinkEnd).some((s) => s.kind === 'freeInode' && s.data.ino === 14)).toBe(true);
  });
});

describe('inode file system: create, write and fsync', () => {
  const script = [
    { op: 'open', path: '/home/ali/new.txt', flags: 'creat' },
    { op: 'write', fd: 3, text: 'hello' },
    { op: 'fsync', fd: 3 },
  ] as const;
  it('takes the first free inode (19) and the first free block (31), and only dirties the page cache', () => {
    const steps = runFs(SETUP, [...script]);
    expect(steps.find((s) => s.kind === 'allocInode')!.data).toMatchObject({ ino: 19, bit: 18 });
    expect(steps.find((s) => s.kind === 'allocBlock')!.data).toMatchObject({ block: 31 });
    const w = steps.find((s) => s.kind === 'dataWrite')!;
    expect(w.io).toBe('dirty');
    expect(w.state.inodes[19].size).toBe(5);
    expect([...w.state.dirty].sort((a, b) => a - b)).toEqual([2, 3, 4, 9, 31]);
  });
  it('fsync writes only the file: its inode-table block (4) and its data block (31)', () => {
    const steps = runFs(SETUP, [...script]);
    expect(steps.filter((s) => s.kind === 'writeback').map((s) => s.block)).toEqual([4, 31]);
    // The directory block and the two bitmaps stay dirty until sync() or the flusher.
    expect([...steps.at(-1)!.state.dirty].sort((a, b) => a - b)).toEqual([2, 3, 9]);
  });
  it('sync writes everything that is dirty', () => {
    const steps = runFs(SETUP, [...script, { op: 'sync' }]);
    expect(steps.at(-1)!.state.dirty).toEqual([]);
  });
});

describe('inode file system: invariants', () => {
  const steps = runFs(SETUP, [
    { op: 'open', path: '/home/ali/new.txt', flags: 'creat' },
    { op: 'write', fd: 3, text: 'hi' },
    { op: 'link', from: '/home/ali/new.txt', to: '/home/new2' },
    { op: 'symlink', target: '/home/ali/big.bin', path: '/home/b' },
    { op: 'unlink', path: '/home/ali/notes.txt' },
    { op: 'close', fd: 3 },
    { op: 'sync' },
  ]);
  it('every used block is marked in the bitmap and has one owner; every live inode is marked', () => {
    for (const s of steps) {
      const st = s.state;
      const used = new Set<number>();
      for (const n of Object.values(st.inodes)) {
        expect(st.inodeBitmap[n.ino]).toBe(true);
        const bs = [...n.direct, ...(n.indirect !== null ? [n.indirect, ...st.indirect[n.indirect]] : [])];
        for (const b of bs) {
          expect(used.has(b)).toBe(false);
          used.add(b);
          expect(st.blockBitmap[b]).toBe(true);
        }
      }
      // Dirty blocks are always in the page cache.
      for (const b of st.dirty) expect(st.pageCache).toContain(b);
    }
  });
  it('link counts equal the number of directory entries naming each file', () => {
    const st = steps.at(-1)!.state;
    for (const n of Object.values(st.inodes)) {
      if (n.type === 'dir') continue;
      const names = Object.values(st.dirBlocks).flat().filter((e) => e.ino === n.ino && e.name !== '.' && e.name !== '..').length;
      expect(n.links).toBe(names);
    }
  });
  it('is deterministic', () => {
    expect(runFs(SETUP, [{ op: 'open', path: '/home/ali/big.bin' }])).toEqual(runFs(SETUP, [{ op: 'open', path: '/home/ali/big.bin' }]));
  });
});
