import type { BootScenario, BootStep } from "./engine";

/**
 * The on-disk layout of each boot path's disk, in 512-byte sectors (LBAs), with the real field
 * values of the structures the firmware and boot loaders read: the MBR (446 bytes of boot code,
 * four 16-byte partition entries, the 55 AA signature) and GPT (protective MBR, header at LBA 1,
 * 128 partition entries of 128 bytes in LBAs 2–33, and the backup copies at the end of the disk).
 * Partition sizes are typical installer defaults; real disks differ.
 */

export interface DiskBlock {
  id: string;
  name: string;
  first: number;
  last: number;
  kind: "mbr" | "pmbr" | "gpthdr" | "gptents" | "gap" | "part" | "backup";
  /** GPT partition type GUID or MBR partition type byte. */
  type?: string;
  typeName?: string;
  active?: boolean;
}

export interface DiskLayout {
  scheme: "GPT" | "MBR";
  device: string;
  sectors: number;
  blocks: DiskBlock[];
}

const GUID = {
  esp: ["C12A7328-F81F-11D2-BA4B-00A0C93EC93B", "EFI System"],
  linux: ["0FC63DAF-8483-4772-8E79-3D69D8477DE4", "Linux filesystem"],
  msr: ["E3C9E316-0B5C-4DB8-817D-F92DF00215AE", "Microsoft reserved"],
  basic: ["EBD0A0A2-B9E5-4433-87C0-68B6B72699C7", "Microsoft basic data"],
  winre: ["DE94BBA4-06D1-4D40-A16A-BFD50179D6AC", "Windows recovery"],
} as const;

const MiB = 2048; // sectors per MiB
const GiB = 1024 * MiB;

function gpt(
  device: string,
  sectors: number,
  parts: Array<[string, string, keyof typeof GUID, number]>,
): DiskLayout {
  const blocks: DiskBlock[] = [
    { id: "pmbr", name: "Protective MBR", first: 0, last: 0, kind: "pmbr" },
    { id: "gpthdr", name: "GPT header", first: 1, last: 1, kind: "gpthdr" },
    {
      id: "gptents",
      name: "Partition entries (128 × 128 bytes)",
      first: 2,
      last: 33,
      kind: "gptents",
    },
  ];
  let at = MiB; // partitions start aligned at 1 MiB
  const lastUsable = sectors - 34;
  parts.forEach(([id, name, t, size], i) => {
    const last =
      i === parts.length - 1 || size <= 0 ? lastUsable : at + size - 1;
    blocks.push({
      id,
      name,
      first: at,
      last,
      kind: "part",
      type: GUID[t][0],
      typeName: GUID[t][1],
    });
    at = last + 1;
  });
  blocks.push({
    id: "bents",
    name: "Backup partition entries",
    first: sectors - 33,
    last: sectors - 2,
    kind: "backup",
  });
  blocks.push({
    id: "bhdr",
    name: "Backup GPT header",
    first: sectors - 1,
    last: sectors - 1,
    kind: "backup",
  });
  return { scheme: "GPT", device, sectors, blocks };
}

function mbr(
  device: string,
  sectors: number,
  gapName: string,
  parts: Array<[string, string, string, string, number, boolean]>,
): DiskLayout {
  const blocks: DiskBlock[] = [
    { id: "mbr", name: "MBR", first: 0, last: 0, kind: "mbr" },
    { id: "gap", name: gapName, first: 1, last: MiB - 1, kind: "gap" },
  ];
  let at = MiB;
  parts.forEach(([id, name, t, tn, size, active], i) => {
    const last = i === parts.length - 1 ? sectors - 1 : at + size - 1;
    blocks.push({
      id,
      name,
      first: at,
      last,
      kind: "part",
      type: t,
      typeName: tn,
      active,
    });
    at = last + 1;
  });
  return { scheme: "MBR", device, sectors, blocks };
}

const NVME = 1_000_215_216; // a 512 GB NVMe SSD

export function layoutOf(sc: BootScenario): DiskLayout | null {
  switch (sc.id) {
    case "uefi-linux":
    case "secure-boot":
    case "secure-boot-fail":
    case "uefi-sdboot":
      return gpt("NVMe SSD, 512 GB", NVME, [
        ["esp", "EFI System Partition", "esp", 512 * MiB],
        ["root", "Linux root (ext4)", "linux", 0],
      ]);
    case "vm":
      return gpt("virtio disk (disk.qcow2), 40 GiB", 40 * GiB, [
        ["esp", "EFI System Partition", "esp", 512 * MiB],
        ["root", "Linux root (ext4)", "linux", 0],
      ]);
    case "uefi-windows":
      return {
        ...gpt("NVMe SSD, 512 GB", NVME, [
          ["esp", "EFI System Partition", "esp", 100 * MiB],
          ["msr", "Microsoft reserved (MSR)", "msr", 16 * MiB],
          [
            "c",
            "Windows C: (NTFS)",
            "basic",
            NVME - 34 - MiB - 116 * MiB - GiB,
          ],
          ["winre", "Windows Recovery (WinRE)", "winre", 0],
        ]),
      };
    case "dual-boot":
      return gpt("NVMe SSD, 512 GB", NVME, [
        ["esp", "EFI System Partition", "esp", 512 * MiB],
        ["root", "Linux root (ext4)", "linux", 200 * GiB],
        ["c", "Windows C: (NTFS)", "basic", 0],
      ]);
    case "bios-mbr":
      return mbr(
        "SATA/NVMe disk, 512 GB",
        NVME,
        "GRUB core.img (embedded after the MBR)",
        [["root", "Linux root (ext4)", "0x83", "Linux", 0, false]],
      );
    case "bios-windows":
      return mbr("SATA/NVMe disk, 512 GB", NVME, "unused gap", [
        [
          "sysres",
          "System Reserved (NTFS)",
          "0x07",
          "NTFS / exFAT",
          549 * MiB,
          true,
        ],
        ["c", "Windows C: (NTFS)", "0x07", "NTFS / exFAT", 0, false],
      ]);
    default:
      return null;
  }
}

/** Which structures the current step reads, which are damaged, and which are used as a fallback. */
export function diskState(
  sc: BootScenario,
  step: BootStep | null,
  failureId?: string,
) {
  const read = new Set<string>();
  const bad = new Set<string>();
  const backup = new Set<string>();
  if (!step) return { read, bad, backup };
  const lay = layoutOf(sc);
  if (!lay) return { read, bad, backup };
  if (step.file && lay.blocks.some((b) => b.id === step.file!.part))
    read.add(step.file.part);
  if (["mbr", "mbrWin", "core"].includes(step.baseKey ?? step.key)) {
    read.add("mbr");
    if ((step.baseKey ?? step.key) === "core") read.add("gap");
  }
  // UEFI reads the partition table before it can open the EFI System Partition.
  if (
    lay.scheme === "GPT" &&
    step.file?.part === "esp" &&
    step.stage === "loader"
  ) {
    read.add("pmbr");
    read.add("gpthdr");
    read.add("gptents");
  }
  if (failureId === "corruptGpt" && step.key.startsWith("fail."))
    bad.add("gpthdr");
  if (failureId === "corruptGpt" && step.key.startsWith("next.")) {
    bad.add("gpthdr");
    backup.add("bhdr");
    backup.add("bents");
    read.add("esp");
  }
  if (
    failureId === "corruptMbr" &&
    (step.key.startsWith("fail.") || step.key.startsWith("next."))
  )
    bad.add("mbr");
  if (failureId === "missingEsp" && step.key.startsWith("fail."))
    bad.add("esp");
  return { read, bad, backup };
}

/** The 92-byte GPT header fields (offsets from the start of LBA 1). */
export function gptHeader(lay: DiskLayout) {
  const usableFirst = 34;
  const usableLast = lay.sectors - 34;
  return [
    ["0", "8", "Signature", '"EFI PART" (45 46 49 20 50 41 52 54)'],
    ["8", "4", "Revision", "1.0 (00 00 01 00)"],
    ["12", "4", "Header size", "92"],
    ["16", "4", "Header CRC32", "checksum of these 92 bytes"],
    ["24", "8", "My LBA", "1"],
    ["32", "8", "Alternate (backup) LBA", String(lay.sectors - 1)],
    ["40", "8", "First usable LBA", String(usableFirst)],
    ["48", "8", "Last usable LBA", String(usableLast)],
    ["56", "16", "Disk GUID", "random, unique per disk"],
    ["72", "8", "Partition entries LBA", "2"],
    ["80", "4", "Number of entries", "128"],
    ["84", "4", "Size of an entry", "128"],
    ["88", "4", "Entries CRC32", "checksum of the entry array"],
  ];
}

/** The four 16-byte entries of an MBR partition table (protective MBR for GPT). */
export function mbrEntries(lay: DiskLayout) {
  if (lay.scheme === "GPT")
    return [
      {
        n: 1,
        boot: "00",
        type: "0xEE",
        typeName: "GPT protective",
        first: 1,
        count: Math.min(lay.sectors - 1, 0xffffffff),
      },
    ];
  return lay.blocks
    .filter((b) => b.kind === "part")
    .map((b, i) => ({
      n: i + 1,
      boot: b.active ? "80" : "00",
      type: b.type!,
      typeName: b.typeName!,
      first: b.first,
      count: b.last - b.first + 1,
    }));
}

export const sizeOf = (sectors: number) => {
  const bytes = sectors * 512;
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(2)} TB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KiB`;
  return `${bytes} bytes`;
};
