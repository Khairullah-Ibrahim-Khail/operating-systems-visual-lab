/**
 * Crash consistency: appending one block to a file needs three writes to three different places
 * on the disk (Arpaci-Dusseau, OSTEP ch. 42; Silberschatz §14.7):
 *   D — the new data block (block 12)
 *   I — the file's inode, which gets the new size and a pointer to block 12 (inode-table block 4)
 *   B — the block bitmap, where bit 12 becomes 1 (block 2)
 * The disk writes one block at a time, so a power cut can leave any subset of them on the disk.
 *
 * Modes:
 *   none     — no journal (ext2). After the crash, fsck scans the metadata and repairs what it can.
 *   ordered  — the default of ext3/ext4 (data=ordered): D goes to its home first; then the journal
 *              gets a transaction (descriptor, I, B); after a flush the commit block is written;
 *              then I and B are copied to their homes (checkpoint) and the journal space is freed.
 *   journal  — full data journaling (data=journal): D is journaled too, so it is written twice.
 * On reboot a journaling file system replays every committed transaction and ignores one without
 * a commit block. One step = one thing the kernel or the disk does; every step records the state.
 */

export type CrashMode = "none" | "ordered" | "journal";
export type Blk = "D" | "I" | "B";
export const HOME: Record<Blk, number> = { D: 12, I: 4, B: 2 };
export const JOURNAL0 = 20;

export interface CrashState {
  /** What is on the disk at each home location. */
  home: Record<Blk, "old" | "new">;
  /** The journal blocks on the disk, in order (from JOURNAL0). */
  journal: Array<"TxB" | Blk | "TxE">;
  /** Dirty copies in RAM (lost at the crash). */
  ram: Blk[];
  powered: boolean;
  /** fsck findings or the result after recovery. */
  notes: string[];
}

export type CrashKind =
  | "update"
  | "write"
  | "flush"
  | "crash"
  | "reboot"
  | "scanJournal"
  | "replay"
  | "discard"
  | "freeJournal"
  | "fsckCheck"
  | "fsckFix"
  | "result";

export interface CrashStep {
  kind: CrashKind;
  /** Disk block written or read (null: no block). */
  block: number | null;
  io: "read" | "write" | null;
  data: Record<string, string | number>;
  state: CrashState;
}

export interface CrashOutcome {
  consistent: boolean;
  /** The file shows the new block with its real contents. */
  newData: boolean;
  /** The inode points to a block whose contents were never written (old garbage). */
  garbage: boolean;
  /** A block is marked used but no file owns it (found and freed by fsck). */
  leak: boolean;
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** The writes of one append, in the order the kernel sends them, and where a flush (barrier) waits. */
export function plan(mode: CrashMode, order: Blk[] = ["D", "I", "B"]): Array<{ what: "TxB" | Blk | "TxE"; to: "home" | "journal" | "checkpoint" } | { flush: true }> {
  if (mode === "none") return order.map((b) => ({ what: b, to: "home" as const }));
  const meta: Blk[] = ["I", "B"];
  if (mode === "ordered")
    return [
      { what: "D", to: "home" },
      { what: "TxB", to: "journal" },
      ...meta.map((b) => ({ what: b, to: "journal" as const })),
      { flush: true },
      { what: "TxE", to: "journal" },
      { flush: true },
      ...meta.map((b) => ({ what: b, to: "checkpoint" as const })),
    ];
  return [
    { what: "TxB", to: "journal" },
    ...(["I", "B", "D"] as Blk[]).map((b) => ({ what: b, to: "journal" as const })),
    { flush: true },
    { what: "TxE", to: "journal" },
    { flush: true },
    ...(["I", "B", "D"] as Blk[]).map((b) => ({ what: b, to: "checkpoint" as const })),
  ];
}
/** Number of disk writes of a full, uninterrupted append. */
export const writesOf = (mode: CrashMode) => plan(mode).filter((p) => !("flush" in p)).length;

export function outcome(st: CrashState): CrashOutcome {
  const { I, B, D } = st.home;
  return { consistent: I === B, newData: I === "new" && D === "new", garbage: I === "new" && D === "old", leak: false };
}

/**
 * Runs one append. `crashAfter` = how many disk writes finish before the power is cut
 * (≥ the number of writes: no crash).
 */
export function runCrash(mode: CrashMode, crashAfter: number, order: Blk[] = ["D", "I", "B"]): { steps: CrashStep[]; outcome: CrashOutcome } {
  const st: CrashState = { home: { D: "old", I: "old", B: "old" }, journal: [], ram: [], powered: true, notes: [] };
  const steps: CrashStep[] = [];
  const push = (kind: CrashKind, block: number | null, io: CrashStep["io"], data: Record<string, string | number> = {}) => steps.push({ kind, block, io, data, state: copy(st) });
  let leak = false;

  // The append changes the three blocks in RAM first (page cache / buffer cache).
  st.ram = ["D", "I", "B"];
  push("update", null, null, {});
  const total = writesOf(mode);
  const crashed = crashAfter < total;
  let done = 0;
  for (const p of plan(mode, order)) {
    if (crashed && done >= crashAfter) break;
    if ("flush" in p) {
      // A cache flush: the kernel waits until every earlier write is really on the disk.
      push("flush", null, null, { done });
      continue;
    }
    done++;
    if (p.to === "journal") {
      st.journal.push(p.what);
      push("write", JOURNAL0 + st.journal.length - 1, "write", { what: p.what, to: "journal", n: done });
    } else {
      const b = p.what as Blk;
      st.home[b] = "new";
      // The RAM copy is clean once the block has reached its home location.
      st.ram = st.ram.filter((x) => x !== b);
      push("write", HOME[b], "write", { what: b, to: p.to, n: done });
    }
  }
  if (!crashed && mode !== "none") {
    // Checkpoint finished: the transaction's journal space is free again.
    st.journal = [];
    push("freeJournal", JOURNAL0, "write", {});
  }

  if (crashed) {
    st.powered = false;
    st.ram = [];
    push("crash", null, null, { done, of: writesOf(mode) });
    st.powered = true;
    push("reboot", null, null, {});
    if (mode === "none") {
      // fsck: read every inode, rebuild the set of used blocks, compare with the bitmap.
      push("fsckCheck", HOME.I, "read", { inode: st.home.I, points: st.home.I === "new" ? HOME.D : -1 });
      push("fsckCheck", HOME.B, "read", { bit: st.home.B === "new" ? 1 : 0 });
      if (st.home.I === "new" && st.home.B === "old") {
        st.home.B = "new";
        st.notes.push("bitmapFixed");
        push("fsckFix", HOME.B, "write", { fix: "setBit" });
      } else if (st.home.I === "old" && st.home.B === "new") {
        st.home.B = "old";
        leak = true;
        st.notes.push("leakFreed");
        push("fsckFix", HOME.B, "write", { fix: "clearBit" });
      } else push("fsckCheck", null, null, { ok: 1 });
    } else {
      push("scanJournal", JOURNAL0, "read", { blocks: st.journal.join(" ") || "—" });
      const committed = st.journal.includes("TxE");
      if (committed) {
        const blocks = st.journal.filter((x): x is Blk => x === "I" || x === "B" || x === "D");
        for (const b of blocks) {
          st.home[b] = "new";
          push("replay", HOME[b], "write", { what: b });
        }
      } else push("discard", null, null, { blocks: st.journal.length });
      st.journal = [];
      push("freeJournal", JOURNAL0, "write", {});
    }
  }
  const out = { ...outcome(st), leak };
  push("result", null, null, { consistent: out.consistent ? 1 : 0, newData: out.newData ? 1 : 0, garbage: out.garbage ? 1 : 0, leak: leak ? 1 : 0, crashed: crashed ? 1 : 0 });
  return { steps, outcome: out };
}
