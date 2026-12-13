/**
 * Backup and restore (Silberschatz §14.7.4): full, incremental and differential backups.
 *
 * Five files live on the SSD. Every night a backup program copies files to a USB backup drive. A
 * file that is written gets a "changed" mark (on Windows the archive attribute; on Linux the backup
 * tool compares change times with its own snapshot file). The three schemes differ only in what
 * they copy and whether they clear the mark:
 *   full         — copies every file and clears every mark;
 *   incremental  — copies the marked files (changed since the last backup of any kind), clears marks;
 *   differential — copies the marked files (changed since the last full backup), leaves the marks.
 * On Saturday a file changes, then the SSD dies before that night's backup. A new SSD is fitted and
 * the files are restored: the last full backup first, then every incremental after it in order, or
 * only the newest differential. The change made after the last backup is lost.
 * One step = one thing that happens; every step records the full state.
 */

export type Scheme = "full" | "incremental" | "differential";
export type FileId = "A" | "B" | "C" | "D" | "E";
export const FILES: FileId[] = ["A", "B", "C", "D", "E"];
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type Day = (typeof DAYS)[number];

/** The files written each day (before that night's backup). Saturday's change is never backed up. */
export const CHANGES: Record<Day, FileId[]> = {
  Sun: [],
  Mon: ["A", "B"],
  Tue: ["C"],
  Wed: ["A", "D"],
  Thu: ["E"],
  Fri: ["B"],
  Sat: ["D"],
};

/** SSD block of each file. */
export const FILE_BLOCK: Record<FileId, number> = { A: 20, B: 21, C: 22, D: 23, E: 24 };

export interface Copy {
  /** Backup set it belongs to (the night it was made). */
  set: Day;
  kind: "full" | "incremental" | "differential";
  file: FileId;
  version: number;
  /** Slot on the backup drive (0, 1, 2, … in the order copies were written). */
  slot: number;
}

export interface BackupState {
  day: Day;
  /** Live files on the SSD: their version, or null when the SSD is dead or not yet restored. */
  ssd: Record<FileId, number | null>;
  /** The "changed since the last backup" mark of each file. */
  mark: Record<FileId, boolean>;
  drive: Copy[];
  /** Newest version each file ever had (to see what was lost). */
  newest: Record<FileId, number>;
  ssdAlive: boolean;
}

export type BackupKind = "day" | "change" | "backupStart" | "copy" | "backupDone" | "fail" | "replace" | "restoreSet" | "restoreCopy" | "result";

export interface BackupStep {
  kind: BackupKind;
  /** The file this step moves or changes, its SSD block, and the backup-drive slot. */
  file: FileId | null;
  block: number | null;
  slot: number | null;
  /** read: from the backup drive; write: to the backup drive (copy) or to the SSD (restore). */
  data: Record<string, string | number>;
  state: BackupState;
}

/** What each night's backup is in a scheme: a full on Sunday; then full, incremental or differential. */
export const nightKind = (scheme: Scheme, day: Day): Copy["kind"] => (day === "Sun" ? "full" : scheme);

const copyState = (s: BackupState): BackupState => JSON.parse(JSON.stringify(s));

export function runBackup(scheme: Scheme): { steps: BackupStep[]; restored: Record<FileId, number | null>; lost: FileId[]; copies: number; reads: number; sets: Day[] } {
  const st: BackupState = {
    day: "Sun",
    ssd: { A: 1, B: 1, C: 1, D: 1, E: 1 },
    // Every file is new on Sunday: nothing has been backed up yet.
    mark: { A: true, B: true, C: true, D: true, E: true },
    drive: [],
    newest: { A: 1, B: 1, C: 1, D: 1, E: 1 },
    ssdAlive: true,
  };
  const steps: BackupStep[] = [];
  const push = (kind: BackupKind, file: FileId | null, slot: number | null, data: Record<string, string | number> = {}) =>
    steps.push({ kind, file, block: file ? FILE_BLOCK[file] : null, slot, data, state: copyState(st) });

  for (const day of DAYS) {
    st.day = day;
    push("day", null, null, { day });
    for (const f of CHANGES[day]) {
      st.ssd[f] = (st.ssd[f] ?? 0) + 1;
      st.newest[f] = st.ssd[f]!;
      st.mark[f] = true;
      push("change", f, null, { file: f, version: st.ssd[f]! });
    }
    if (day === "Sat") break;
    // The night's backup.
    const kind = nightKind(scheme, day);
    const pick = kind === "full" ? FILES : FILES.filter((f) => st.mark[f]);
    push("backupStart", null, null, { kind, n: pick.length });
    for (const f of pick) {
      const slot = st.drive.length;
      st.drive.push({ set: day, kind, file: f, version: st.ssd[f]!, slot });
      // Full and incremental clear the mark; differential leaves it, so tomorrow copies it again.
      const clears = kind !== "differential";
      if (clears) st.mark[f] = false;
      push("copy", f, slot, { file: f, version: st.ssd[f]!, kind, clears: clears ? 1 : 0 });
    }
    push("backupDone", null, null, { kind, n: pick.length, total: st.drive.length });
  }

  // Saturday evening: the SSD dies before the night's backup.
  st.ssdAlive = false;
  for (const f of FILES) st.ssd[f] = null;
  push("fail", null, null, {});
  st.ssdAlive = true;
  push("replace", null, null, {});

  // Restore: the last full backup, then the incrementals after it in order, or the newest differential.
  const lastFull = [...st.drive].reverse().find((c) => c.kind === "full")!.set;
  const after = (d: Day) => DAYS.indexOf(d) > DAYS.indexOf(lastFull);
  const setsAfter = [...new Set(st.drive.filter((c) => after(c.set)).map((c) => c.set))];
  const sets: Day[] = [lastFull, ...(scheme === "incremental" ? setsAfter : scheme === "differential" && setsAfter.length ? [setsAfter[setsAfter.length - 1]] : [])];
  let reads = 0;
  for (const set of sets) {
    const inSet = st.drive.filter((c) => c.set === set);
    push("restoreSet", null, null, { set, kind: inSet[0].kind, n: inSet.length });
    for (const c of inSet) {
      st.ssd[c.file] = c.version;
      reads++;
      push("restoreCopy", c.file, c.slot, { file: c.file, version: c.version, set });
    }
  }
  const restored = { ...st.ssd };
  const lost = FILES.filter((f) => restored[f] !== st.newest[f]);
  push("result", null, null, { reads, sets: sets.length, copies: st.drive.length, lost: lost.join(",") });
  return { steps, restored, lost, copies: st.drive.length, reads, sets };
}
