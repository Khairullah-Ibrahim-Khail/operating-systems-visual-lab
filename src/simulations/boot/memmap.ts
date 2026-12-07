import type { BootScenario, BootStep, Region } from "./engine";

/**
 * The physical address map of a PC during boot (x86-64, 16 GiB of RAM). Fixed addresses come from the
 * PC architecture (real-mode IVT, BIOS data area, 0x7C00, the legacy 640 KiB–1 MiB area, the flash at
 * the top of 4 GiB with the reset vector at FFFFFFF0h, the APICs, the TPM). Addresses that firmware or
 * loaders choose at run time are typical examples and are marked as such (`example: true`).
 */
export interface MemRow {
  id: string;
  start: number;
  end: number;
  name: string;
  kind:
    "legacy" | "fw" | "boot" | "kernel" | "initrd" | "user" | "mmio" | "free";
  example?: boolean;
  /** Present in this step. */
  used: boolean;
}

const K = 1024;
const M = 1024 * K;
const G = 1024 * M;

/** Where each kind of RAM content sits in physical memory. */
function placeOf(sc: BootScenario, r: Region): Array<Omit<MemRow, "used">> {
  const bios = sc.id === "bios-mbr" || sc.id === "bios-windows";
  switch (r.id) {
    case "bios":
      return [
        {
          id: "ivt",
          start: 0,
          end: 0x3ff,
          name: "Real-mode interrupt vector table (IVT)",
          kind: "fw",
        },
        {
          id: "bda",
          start: 0x400,
          end: 0x4ff,
          name: "BIOS data area",
          kind: "fw",
        },
        {
          id: "biosrom",
          start: 0xf0000,
          end: 0xfffff,
          name: "BIOS (shadow copy in RAM)",
          kind: "fw",
        },
      ];
    case "mbr":
      return sc.id === "bios-windows"
        ? [
            {
              id: "mbr",
              start: 0x600,
              end: 0x7ff,
              name: "MBR code (moved from 0x7C00 to 0x0600)",
              kind: "boot",
            },
          ]
        : [
            {
              id: "mbr",
              start: 0x7c00,
              end: 0x7dff,
              name: "MBR code at 0x7C00",
              kind: "boot",
            },
          ];
    case "vbr":
      return [
        {
          id: "vbr",
          start: 0x7c00,
          end: 0x7dff,
          name: "Volume boot record at 0x7C00",
          kind: "boot",
        },
      ];
    case "bootmgr":
      return bios
        ? [
            {
              id: "bootmgr",
              start: 0x20000,
              end: 0x9ffff,
              name: "bootmgr (loaded at 2000:0000)",
              kind: "boot",
            },
          ]
        : [
            {
              id: "bootmgr",
              start: 0x7a000000,
              end: 0x7a3fffff,
              name: "bootmgfw.efi + BCD",
              kind: "boot",
              example: true,
            },
          ];
    case "grub":
    case "shim":
    case "sdboot":
      return bios
        ? [
            {
              id: "grub",
              start: 0x8000,
              end: 0x7ffff,
              name: "GRUB core.img (from 0x8000)",
              kind: "boot",
            },
          ]
        : [
            {
              id: r.id,
              start: r.id === "shim" ? 0x79c00000 : 0x7a000000,
              end: r.id === "shim" ? 0x79ffffff : 0x7a7fffff,
              name: r.label,
              kind: "boot",
              example: true,
            },
          ];
    case "winload":
      return [
        {
          id: "winload",
          start: 0x7a800000,
          end: 0x7affffff,
          name: r.label,
          kind: "boot",
          example: true,
        },
      ];
    case "kernel":
      return [
        {
          id: "kernel",
          start: 16 * M,
          end: 16 * M + 48 * M - 1,
          name: "Linux kernel image (loaded at 16 MiB; KASLR may move it)",
          kind: "kernel",
        },
      ];
    case "ktables":
      return [
        {
          id: "ktables",
          start: 64 * M,
          end: 72 * M - 1,
          name: "Kernel page tables, IDT, memory map",
          kind: "kernel",
          example: true,
        },
      ];
    case "initrd":
      return [
        {
          id: "initrd",
          start: 0x76000000,
          end: 0x79bfffff,
          name: "initramfs (placed high by the loader, below 4 GiB)",
          kind: "initrd",
          example: true,
        },
      ];
    case "nt":
    case "hive":
    case "ntdata":
      return [
        {
          id: r.id,
          start:
            r.id === "nt"
              ? 0x02000000
              : r.id === "hive"
                ? 0x05000000
                : 0x08000000,
          end:
            r.id === "nt"
              ? 0x04ffffff
              : r.id === "hive"
                ? 0x07ffffff
                : 0x0fffffff,
          name: `${r.label} (address chosen by winload, randomised)`,
          kind: "kernel",
          example: true,
        },
      ];
    case "fwrt":
      return [
        {
          id: "fwrt",
          start: 0x7e000000,
          end: 0x7e7fffff,
          name: "UEFI runtime services (kept after boot)",
          kind: "fw",
          example: true,
        },
      ];
    case "fwbs":
      return [
        {
          id: "fwbs",
          start: 0x7b000000,
          end: 0x7dffffff,
          name: "UEFI boot services + drivers (freed at ExitBootServices)",
          kind: "fw",
          example: true,
        },
      ];
    default:
      return [
        {
          id: r.id,
          start: 0x100000000,
          end: 0x100000000 + 4 * G - 1,
          name: `${r.label} (pages anywhere in RAM)`,
          kind: r.kind === "user" ? "user" : r.kind,
          example: true,
        },
      ];
  }
}

/** The fixed parts of the map that are always there. */
function fixed(bios: boolean): Array<Omit<MemRow, "used">> {
  return [
    {
      id: "low",
      start: 0x500,
      end: 0x9fbff,
      name: bios
        ? "Conventional memory (free for real-mode code)"
        : "Low memory (mostly unused by UEFI)",
      kind: "free",
    },
    {
      id: "ebda",
      start: 0x9fc00,
      end: 0x9ffff,
      name: "Extended BIOS data area",
      kind: "legacy",
    },
    {
      id: "vga",
      start: 0xa0000,
      end: 0xbffff,
      name: "Legacy VGA frame buffer",
      kind: "legacy",
    },
    {
      id: "optrom",
      start: 0xc0000,
      end: 0xeffff,
      name: "Option ROMs (video BIOS …)",
      kind: "legacy",
    },
    {
      id: "ram1",
      start: 0x100000,
      end: 0x7fffffff,
      name: "RAM (below the PCI hole)",
      kind: "free",
    },
    {
      id: "gpubar",
      start: 0xc0000000,
      end: 0xcfffffff,
      name: "Graphics card memory (PCIe BAR)",
      kind: "mmio",
      example: true,
    },
    {
      id: "ioapic",
      start: 0xfec00000,
      end: 0xfec003ff,
      name: "I/O APIC registers",
      kind: "mmio",
    },
    {
      id: "tpmio",
      start: 0xfed40000,
      end: 0xfed44fff,
      name: "TPM registers (TIS)",
      kind: "mmio",
    },
    {
      id: "lapic",
      start: 0xfee00000,
      end: 0xfee00fff,
      name: "Local APIC registers",
      kind: "mmio",
    },
    {
      id: "flash",
      start: 0xff000000,
      end: 0xffffffff,
      name: "SPI flash (firmware), reset vector at FFFFFFF0h",
      kind: "mmio",
    },
    {
      id: "ram4g",
      start: 0x100000000,
      end: 0x400000000 + 0x80000000 - 1,
      name: "RAM above 4 GiB (the part hidden by the PCI hole is remapped here)",
      kind: "free",
    },
  ];
}

export function memMap(sc: BootScenario, step: BootStep | null): MemRow[] {
  const bios = sc.id === "bios-mbr" || sc.id === "bios-windows";
  const ram = step?.ram ?? [];
  const placed = ram
    .flatMap((r) => placeOf(sc, r))
    .map((x) => ({ ...x, used: true }));
  const rows: MemRow[] = [
    ...fixed(bios).map((x) => ({
      ...x,
      used: x.kind === "mmio" || x.kind === "legacy",
    })),
    ...placed,
  ];
  // One row per distinct id (user-space rows share the same example range: keep them all, in order).
  return rows.sort((a, b) => a.start - b.start || (a.kind === "free" ? 1 : -1));
}

/** The virtual address layout once the kernel has its own page tables. */
export function virtMap(sc: BootScenario, step: BootStep | null) {
  const windows =
    sc.id === "uefi-windows" ||
    sc.id === "bios-windows" ||
    (sc.id === "dual-boot" && !!step?.ram?.some((r) => r.id === "nt"));
  const ready = !!step?.ram?.some(
    (r) => r.id === "ktables" || r.id === "ntdata",
  );
  if (!ready) return null;
  return windows
    ? [
        [
          "0x00000000'00000000 – 0x00007FFF'FFFFFFFF",
          "User space: each process has its own (128 TiB)",
        ],
        [
          "0xFFFF8000'00000000 – …",
          "Kernel space: system address space, shared by all processes",
        ],
        ["randomised", "ntoskrnl.exe, hal.dll and drivers (KASLR)"],
        ["randomised", "Paged and non-paged pools, PTE space"],
      ]
    : [
        [
          "0x0000000000000000 – 0x00007FFFFFFFFFFF",
          "User space: each process has its own (128 TiB)",
        ],
        [
          "0xFFFF888000000000 – …",
          "Direct map: all physical RAM mapped in one block",
        ],
        ["0xFFFFC90000000000 – …", "vmalloc area"],
        [
          "0xFFFFFFFF81000000",
          "Kernel text (16 MiB above 0xFFFFFFFF80000000; KASLR adds a random offset)",
        ],
      ];
}

export const hex = (n: number) =>
  `0x${n
    .toString(16)
    .toUpperCase()
    .padStart(n > 0xffffffff ? 9 : 8, "0")}`;
