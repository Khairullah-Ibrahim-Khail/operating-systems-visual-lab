/**
 * Preparing a disk (Silberschatz §11.5): low-level formatting, partitioning and logical formatting, bad-block
 * handling (sector sparing and sector slipping) and swap space.
 *
 * The disk: one platter surface with 6 tracks of 12 sectors. Each sector holds 4,096 bytes (an “Advanced
 * Format 4Kn” disk), so one sector = one 4 KiB page = one ext4 block = one NTFS cluster here. The last sector
 * of every track (sector 11) is a spare the factory keeps hidden for bad-block handling, so the computer sees
 * 6 × 11 = 66 logical blocks (LBA 0–65). Track 0 is the outermost. The disk turns at 7,200 rpm: one turn takes
 * 8.33 ms, so one sector passes under the head in 0.694 ms.
 * Real disks have hundreds of thousands of tracks and put more sectors on the outer ones; this one is tiny so
 * every sector can be seen.
 */

export const TRACKS = 6;
export const SPT = 12;
export const DATA_SPT = SPT - 1;
export const LBAS = TRACKS * DATA_SPT;
export const SECTOR_BYTES = 4096;
export const RPM = 7200;
export const TURN_MS = 60_000 / RPM;
export const SECTOR_MS = TURN_MS / SPT;

export type PrepOs = "linux" | "windows";
export type Role =
  | "mbr"
  | "sb"
  | "gdt"
  | "bbm"
  | "ibm"
  | "itab"
  | "root"
  | "data"
  | "file"
  | "swaphdr"
  | "slot"
  | "boot"
  | "mft"
  | "mftmirr"
  | "log"
  | "bootbak"
  | "pagefile";
export interface Sector {
  /** Written by the factory's low-level format (header, data area, ECC). */
  low: boolean;
  /** The hidden spare at the end of the track. */
  spare: boolean;
  bad: boolean;
  /** The logical block stored here now, or null. */
  lba: number | null;
  role: Role | null;
  /** What is in it, for the label: a file name, a page name … */
  what: string;
}
export interface Partition {
  n: number;
  /** MBR partition type: 0x83 Linux, 0x82 Linux swap, 0x07 NTFS. */
  type: number;
  first: number;
  last: number;
  fs: "ext4" | "swap" | "ntfs" | null;
}
export interface SwapState {
  /** Slot i holds this page (slot 0 is the swap header). */
  slots: Array<string | null>;
  /** Slot → LBA (for a swap file: from the file's extents, read once at swapon). */
  lbaOf: number[];
  on: boolean;
  /** Where each process page is: "ram" or a swap slot number. */
  pages: Record<string, "ram" | number>;
}
export interface PrepState {
  os: PrepOs;
  sectors: Sector[];
  /** LBA → physical sector (track × 12 + sector), or null before the firmware numbers the disk. */
  map: Array<number | null>;
  parts: Partition[];
  swap: SwapState | null;
}
export type PrepStory = "format" | "bad" | "swap";
export type BadMethod = "spare" | "slip";
export type SwapKind = "part" | "file" | "pagefile";
export type PrepKind =
  | "start"
  | "lowTrack"
  | "lbaMap"
  | "partTable"
  | "mkfs"
  | "mkswap"
  | "readOk"
  | "readFail"
  | "rewrite"
  | "spare"
  | "slipCopy"
  | "slipWrite"
  | "readSeq"
  | "fallocate"
  | "swapon"
  | "pageOut"
  | "pageIn"
  | "done";
export interface PrepStep {
  kind: PrepKind;
  data: Record<string, string | number>;
  /** Physical sectors touched in this step. */
  sectors: number[];
  state: PrepState;
}

export const phys = (t: number, s: number) => t * SPT + s;
export const trackOf = (p: number) => Math.floor(p / SPT);
export const sectorOf = (p: number) => p % SPT;
/** The factory's numbering: LBA l on track ⌊l/11⌋, sector l mod 11. */
export const homeOf = (l: number) => phys(Math.floor(l / DATA_SPT), l % DATA_SPT);

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/**
 * Time to read some sectors of one track in order, starting with the head over the first one: the disk
 * only turns one way, so going back to an earlier sector costs nearly a full turn.
 */
export function trackReadMs(sectors: number[]): number {
  if (!sectors.length) return 0;
  let slots = 1;
  for (let i = 1; i < sectors.length; i++) slots += ((sectorOf(sectors[i]) - sectorOf(sectors[i - 1]) - 1 + SPT) % SPT) + 1;
  return slots * SECTOR_MS;
}

// ---- Layouts (relative to the partition's first LBA) --------------------------------------------------------
/** Linux: P1 ext4 (LBA 1–43) and P2 Linux swap (LBA 44–65), or one ext4 partition for the swap-file story. */
export const LINUX_PARTS = (swapPart: boolean): Partition[] =>
  swapPart
    ? [
        { n: 1, type: 0x83, first: 1, last: 43, fs: "ext4" },
        { n: 2, type: 0x82, first: 44, last: 65, fs: "swap" },
      ]
    : [{ n: 1, type: 0x83, first: 1, last: 65, fs: "ext4" }];
export const WINDOWS_PARTS: Partition[] = [{ n: 1, type: 0x07, first: 1, last: 65, fs: "ntfs" }];
/** ext4 with 4 KiB blocks and a single block group (a real one has many). */
export const EXT4: Array<{ role: Role; from: number; to: number }> = [
  { role: "sb", from: 0, to: 0 },
  { role: "gdt", from: 1, to: 1 },
  { role: "bbm", from: 2, to: 2 },
  { role: "ibm", from: 3, to: 3 },
  { role: "itab", from: 4, to: 7 },
  { role: "root", from: 8, to: 8 },
];
/** NTFS with 4 KiB clusters; the boot sector says where $MFT and $MFTMirr are; its backup is the last sector. */
export const NTFS = (size: number): Array<{ role: Role; from: number; to: number }> => [
  { role: "boot", from: 0, to: 1 },
  { role: "mft", from: 4, to: 11 },
  { role: "mftmirr", from: 12, to: 12 },
  { role: "log", from: 13, to: 16 },
  { role: "bootbak", from: size - 1, to: size - 1 },
];

function blank(os: PrepOs): PrepState {
  return {
    os,
    sectors: Array.from({ length: TRACKS * SPT }, (_, p) => ({ low: false, spare: sectorOf(p) === SPT - 1, bad: false, lba: null, role: null, what: "" })),
    map: Array.from({ length: LBAS }, () => null),
    parts: [],
    swap: null,
  };
}

/** Runs the whole preparation at once (used as the starting point of the bad-block and swap stories). */
function formatted(os: PrepOs, swapPart: boolean): PrepState {
  const st = blank(os);
  for (const s of st.sectors) s.low = true;
  for (let l = 0; l < LBAS; l++) {
    st.map[l] = homeOf(l);
    const sec = st.sectors[homeOf(l)];
    sec.lba = l;
    sec.role = "data";
  }
  const set = (l: number, role: Role, what = "") => {
    const sec = st.sectors[st.map[l]!];
    sec.role = role;
    sec.what = what;
  };
  set(0, "mbr");
  st.parts = os === "linux" ? LINUX_PARTS(swapPart) : WINDOWS_PARTS;
  for (const p of st.parts) {
    const size = p.last - p.first + 1;
    const layout = p.fs === "ext4" ? EXT4 : p.fs === "ntfs" ? NTFS(size) : [{ role: "swaphdr" as Role, from: 0, to: 0 }];
    for (const r of layout) for (let x = r.from; x <= r.to; x++) set(p.first + x, r.role);
  }
  return st;
}

// ---- The stories --------------------------------------------------------------------------------------------
export function runPrep(story: PrepStory, opt: { os?: PrepOs; method?: BadMethod; swap?: SwapKind } = {}): PrepStep[] {
  const steps: PrepStep[] = [];
  let st: PrepState;
  const push = (kind: PrepKind, data: Record<string, string | number> = {}, sectors: number[] = []) => steps.push({ kind, data, sectors, state: clone(st) });
  const sec = (l: number) => st.sectors[st.map[l]!];

  if (story === "format") {
    const os = opt.os ?? "linux";
    st = blank(os);
    push("start", { tracks: TRACKS, spt: SPT });
    // 1. Low-level (physical) formatting, done in the factory: every sector gets a header, a data area and ECC.
    for (let t = 0; t < TRACKS; t++) {
      const ps = Array.from({ length: SPT }, (_, s) => phys(t, s));
      for (const p of ps) st.sectors[p].low = true;
      push("lowTrack", { t, n: SPT }, ps);
    }
    // The drive's firmware numbers the usable sectors: LBA 0–65, track by track, skipping the spares.
    for (let l = 0; l < LBAS; l++) {
      st.map[l] = homeOf(l);
      st.sectors[homeOf(l)].lba = l;
    }
    push("lbaMap", { lbas: LBAS, spares: TRACKS }, Array.from({ length: LBAS }, (_, l) => homeOf(l)));
    // 2. Partitioning: the partition table goes into the MBR in LBA 0.
    st.parts = os === "linux" ? LINUX_PARTS(true) : WINDOWS_PARTS;
    sec(0).role = "mbr";
    push("partTable", { n: st.parts.length }, [st.map[0]!]);
    // 3. Logical formatting: the file system's own structures.
    for (const p of st.parts) {
      const size = p.last - p.first + 1;
      if (p.fs === "swap") {
        sec(p.first).role = "swaphdr";
        for (let l = p.first + 1; l <= p.last; l++) sec(l).role = "slot";
        push("mkswap", { part: p.n, lba: p.first, slots: size - 1 }, [st.map[p.first]!]);
        continue;
      }
      const layout = p.fs === "ext4" ? EXT4 : NTFS(size);
      for (const r of layout) {
        const ls = Array.from({ length: r.to - r.from + 1 }, (_, i) => p.first + r.from + i);
        for (const l of ls) sec(l).role = r.role;
        push("mkfs", { fs: p.fs!, role: r.role, from: ls[0], to: ls[ls.length - 1], part: p.n }, ls.map((l) => st.map[l]!));
      }
      for (let l = p.first; l <= p.last; l++) if (!sec(l).role) sec(l).role = "data";
    }
    push("done", { lbas: LBAS });
    return steps;
  }

  if (story === "bad") {
    // A formatted Linux disk; the file notes.txt uses LBA 15–17 (track 1, sectors 4–6).
    const method = opt.method ?? "spare";
    st = formatted("linux", true);
    for (const l of [15, 16, 17]) {
      sec(l).role = "file";
      sec(l).what = `notes.txt ${l - 14}`;
    }
    const BAD = 16;
    const before = trackReadMs([15, 16, 17].map((l) => st.map[l]!));
    push("start", { file: "notes.txt", from: 15, to: 17, ms: before.toFixed(2) });
    push("readOk", { l: 15, t: trackOf(st.map[15]!), s: sectorOf(st.map[15]!) }, [st.map[15]!]);
    const badP = st.map[BAD]!;
    st.sectors[badP].bad = true;
    push("readFail", { l: BAD, t: trackOf(badP), s: sectorOf(badP) }, [badP]);
    push("rewrite", { l: BAD }, [badP]);
    const t = trackOf(badP);
    const spareP = phys(t, SPT - 1);
    if (method === "spare") {
      // Sector sparing: the firmware points LBA 16 at the track's spare sector and writes the data there.
      st.map[BAD] = spareP;
      Object.assign(st.sectors[spareP], { lba: BAD, role: "file", what: "notes.txt 2", spare: false });
      Object.assign(st.sectors[badP], { lba: null, role: null, what: "" });
      push("spare", { l: BAD, from: sectorOf(badP), to: sectorOf(spareP), t }, [badP, spareP]);
    } else {
      // Sector slipping: every sector after the bad one, up to the spare, moves down one place (copied from the
      // last one backwards), so the logical blocks stay in order along the track.
      const lastL = t * DATA_SPT + DATA_SPT - 1;
      for (let l = lastL; l > BAD; l--) {
        const from = st.map[l]!;
        const to = from + 1;
        Object.assign(st.sectors[to], { ...st.sectors[from], spare: false, bad: false });
        st.map[l] = to;
        push("slipCopy", { l, from: sectorOf(from), to: sectorOf(to), t }, [from, to]);
      }
      const to = badP + 1;
      st.map[BAD] = to;
      Object.assign(st.sectors[to], { lba: BAD, role: "file", what: "notes.txt 2", spare: false, bad: false });
      Object.assign(st.sectors[badP], { lba: null, role: null, what: "" });
      push("slipWrite", { l: BAD, to: sectorOf(to), moved: lastL - BAD, t }, [badP, to]);
    }
    const ps = [15, 16, 17].map((l) => st.map[l]!);
    const after = trackReadMs(ps);
    push("readSeq", { from: 15, to: 17, s: ps.map(sectorOf).join(", "), ms: after.toFixed(2), before: before.toFixed(2) }, ps);
    push("done", { before: before.toFixed(2), after: after.toFixed(2) });
    return steps;
  }

  // ---- Swap space ----
  const kind = opt.swap ?? "part";
  const os: PrepOs = kind === "pagefile" ? "windows" : "linux";
  st = formatted(os, kind === "part");
  if (kind === "part") {
    const p = st.parts.find((x) => x.fs === "swap")!;
    const n = p.last - p.first + 1;
    st.swap = { slots: Array.from({ length: n }, () => null), lbaOf: Array.from({ length: n }, (_, i) => p.first + i), on: false, pages: { A: "ram", B: "ram" } };
    for (let l = p.first + 1; l <= p.last; l++) sec(l).role = "slot";
    push("start", { kind, part: p.n, from: p.first, to: p.last });
  } else if (kind === "file") {
    // fallocate gives /swapfile 4 blocks; ext4 happens to place them in two extents.
    const blocks = [30, 31, 40, 41];
    push("start", { kind });
    for (const l of blocks) {
      sec(l).role = "file";
      sec(l).what = "/swapfile";
    }
    st.swap = { slots: [null, null, null, null], lbaOf: blocks, on: false, pages: { A: "ram", B: "ram" } };
    push("fallocate", { n: blocks.length, a: "30–31", b: "40–41" }, blocks.map((l) => st.map[l]!));
    sec(blocks[0]).role = "swaphdr";
    for (const l of blocks.slice(1)) sec(l).role = "slot";
    push("mkswap", { lba: blocks[0], slots: blocks.length - 1, file: 1 }, [st.map[blocks[0]]!]);
  } else {
    // C:\pagefile.sys: an NTFS file the Memory Manager opens at boot; its clusters here are LBA 30–35.
    const blocks = [30, 31, 32, 33, 34, 35];
    for (const l of blocks) {
      sec(l).role = "pagefile";
      sec(l).what = "pagefile.sys";
    }
    st.swap = { slots: blocks.map(() => null), lbaOf: blocks, on: true, pages: { A: "ram", B: "ram" } };
    push("start", { kind, from: blocks[0], to: blocks[blocks.length - 1] });
  }
  if (kind !== "pagefile") {
    st.swap!.on = true;
    push("swapon", { kind, slots: st.swap!.slots.length - 1, hdr: st.swap!.lbaOf[0] }, [st.map[st.swap!.lbaOf[0]]!]);
  }
  // Page out A and B, then page A back in. Linux slot 0 is the header; the Windows paging file has no header.
  const firstSlot = kind === "pagefile" ? 0 : 1;
  const out = (name: string) => {
    const sw = st.swap!;
    const slot = sw.slots.findIndex((x, i) => i >= firstSlot && x === null);
    sw.slots[slot] = name;
    sw.pages[name] = slot;
    const l = sw.lbaOf[slot];
    const s = sec(l);
    s.what = `page ${name}`;
    push("pageOut", { page: name, slot, lba: l, kind }, [st.map[l]!]);
  };
  out("A");
  out("B");
  {
    const sw = st.swap!;
    const slot = sw.pages.A as number;
    const l = sw.lbaOf[slot];
    sw.slots[slot] = null;
    sw.pages.A = "ram";
    sec(l).what = kind === "pagefile" ? "pagefile.sys" : "";
    push("pageIn", { page: "A", slot, lba: l, kind }, [st.map[l]!]);
  }
  push("done", { kind });
  return steps;
}
