import type { FsOp, FsSetup } from "@/simulations/fs/inodefs";

/**
 * The disk every story starts from (a user, uid 1000, runs the system calls). mkfs hands out
 * inodes from 12 and data blocks from 6, so the layout is the same each time:
 *   / (inode 2, block 6) · lost+found (11, b7) · /home (12, b8) · /home/ali (13, b9)
 *   notes.txt (14, 10 000 bytes → b10–b12) · /etc (15, b13) · /etc/shadow (16, 0640 root, b14)
 *   big.bin (17, 60 000 bytes → direct b15–b26, indirect block b27 → b28–b30)
 *   /home/ali/link (18, symlink to "notes.txt") · /etc/passwd (19, 0644 root, b31)
 */
export const FS_SETUP: FsSetup = {
  uid: 1000,
  gid: 1000,
  files: [
    { path: "/home", type: "dir" },
    { path: "/home/ali", type: "dir", uid: 1000 },
    { path: "/home/ali/notes.txt", type: "file", size: 10000, uid: 1000 },
    { path: "/etc", type: "dir" },
    { path: "/etc/shadow", type: "file", size: 1200, mode: 0o640 },
    { path: "/home/ali/big.bin", type: "file", size: 60000, uid: 1000 },
    { path: "/home/ali/link", type: "symlink", target: "notes.txt", uid: 1000 },
    { path: "/etc/passwd", type: "file", size: 2000, mode: 0o644 },
  ],
};

export interface FsScenario {
  id: string;
  script: FsOp[];
}

export const FS_SCENARIOS: FsScenario[] = [
  {
    // open → three read() calls that follow the file position → read at the end → close.
    id: "read",
    script: [
      { op: "open", path: "/home/ali/notes.txt" },
      { op: "read", fd: 3, bytes: 4096 },
      { op: "read", fd: 3, bytes: 4096 },
      { op: "read", fd: 3, bytes: 4096 },
      { op: "read", fd: 3, bytes: 4096 },
      { op: "close", fd: 3 },
    ],
  },
  {
    // Direct access: jump to file block 12 (through the indirect block), then back to block 1.
    id: "direct",
    script: [
      { op: "open", path: "/home/ali/big.bin" },
      { op: "read", fd: 3, offset: 12 * 4096, bytes: 4096 },
      { op: "read", fd: 3, offset: 13 * 4096, bytes: 4096 },
      { op: "read", fd: 3, offset: 4096, bytes: 4096 },
      { op: "close", fd: 3 },
    ],
  },
  {
    // The second open and the second read find everything in RAM.
    id: "cache",
    script: [
      { op: "open", path: "/home/ali/notes.txt" },
      { op: "read", fd: 3, bytes: 100 },
      { op: "open", path: "/home/ali/notes.txt" },
      { op: "read", fd: 4, bytes: 100 },
      { op: "close", fd: 4 },
      { op: "close", fd: 3 },
    ],
  },
  {
    id: "perm",
    script: [
      { op: "open", path: "/etc/passwd" },
      { op: "open", path: "/etc/shadow" },
    ],
  },
  {
    id: "create",
    script: [
      { op: "open", path: "/home/ali/todo.txt", flags: "creat" },
      { op: "write", fd: 3, text: "buy milk" },
      { op: "fsync", fd: 3 },
      { op: "close", fd: 3 },
      { op: "sync" },
    ],
  },
  {
    // A second name in another directory, then both names go away.
    id: "hardlink",
    script: [
      { op: "link", from: "/home/ali/notes.txt", to: "/home/shared.txt" },
      { op: "unlink", path: "/home/ali/notes.txt" },
      { op: "stat", path: "/home/shared.txt" },
      { op: "unlink", path: "/home/shared.txt" },
    ],
  },
  {
    id: "symlink",
    script: [
      { op: "stat", path: "/home/ali/link" },
      { op: "unlink", path: "/home/ali/notes.txt" },
      { op: "stat", path: "/home/ali/link" },
    ],
  },
  {
    // An open file keeps its blocks after its last name is gone, until close().
    id: "orphan",
    script: [
      { op: "open", path: "/home/ali/notes.txt" },
      { op: "unlink", path: "/home/ali/notes.txt" },
      { op: "read", fd: 3, bytes: 100 },
      { op: "close", fd: 3 },
    ],
  },
];
