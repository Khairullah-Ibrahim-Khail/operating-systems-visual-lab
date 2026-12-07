/**
 * The boot process, step by step, for three real boot paths:
 *   uefi-linux    UEFI firmware → GPT disk → EFI System Partition → shim + GRUB → Linux kernel →
 *                 initramfs → systemd (PID 1) → services → login screen.
 *   uefi-windows  UEFI firmware → Windows Boot Manager (bootmgfw.efi, BCD) → winload.efi →
 *                 ntoskrnl.exe → smss.exe → csrss/wininit/winlogon → services → sign-in screen.
 *   bios-mbr      legacy BIOS in 16-bit real mode → POST → MBR at 0x7C00 → GRUB core.img →
 *                 Linux kernel (switches the CPU to 64-bit mode itself) → initramfs → systemd.
 *
 * Every step says what the CPU runs, in which mode and privilege, what moves where (a firmware
 * fetch, a file read from the disk into RAM, a jump), which file on the disk is read, what is in
 * RAM afterwards, what the screen shows and which processes exist. The lab draws it on a
 * motherboard (SPI flash, CPU, RAM, NVMe SSD, chipset, monitor) with the disk's partitions and the
 * RAM's contents enlarged above it.
 */

export type Loc =
  | "flash"
  | "nvram"
  | "cpu"
  | "ram"
  | "ssd"
  | "pch"
  | "screen"
  | "psu"
  | "button"
  | "tpm"
  | "gpu"
  | "kbd";
export type CpuMode = "off" | "real" | "protected" | "long";
export type Priv = "none" | "firmware" | "kernel" | "user";
export type RegionKind = "fw" | "boot" | "kernel" | "initrd" | "user";

export interface Region {
  id: string;
  label: string;
  kind: RegionKind;
}

export interface Partition {
  id: string;
  label: string;
  files: string[];
}

export interface BootStep {
  /** Explanation key: `boot.step.<key>`. */
  key: string;
  stage: "power" | "firmware" | "loader" | "kernel" | "user";
  /** What the CPU is executing. */
  run: string;
  mode: CpuMode;
  priv: Priv;
  /** Data or control moving in this step. */
  move?: { from: Loc; to: Loc; label: string };
  /** File read from the disk in this step. */
  file?: { part: string; name: string };
  /** RAM contents after this step (bottom to top). `null` = RAM not usable yet. */
  ram: Region[] | null;
  screen: string;
  procs: string[];
}

export interface BootScenario {
  id: "uefi-linux" | "uefi-windows" | "bios-mbr";
  disk: { scheme: string; parts: Partition[] };
  steps: BootStep[];
}

const R = (id: string, label: string, kind: RegionKind): Region => ({
  id,
  label,
  kind,
});
const FW_RT = R("fwrt", "UEFI runtime services", "fw");
const FW_BS = R("fwbs", "UEFI boot services + drivers", "fw");

/** Builds a step whose RAM is the previous step's RAM plus `add`, minus `drop`. */
function chain(
  steps: Array<
    Omit<BootStep, "ram"> & {
      add?: Region[];
      drop?: string[];
      ramReady?: boolean;
    }
  >,
): BootStep[] {
  let ram: Region[] | null = null;
  return steps.map(({ add, drop, ramReady, ...s }) => {
    if (ramReady && !ram) ram = [];
    if (ram)
      ram = [
        ...ram.filter((r) => !(drop ?? []).includes(r.id)),
        ...(add ?? []),
      ];
    return { ...s, ram: ram ? [...ram] : null };
  });
}

const firmwareStart = (bootEntry: string) => [
  {
    key: "power",
    stage: "power" as const,
    run: "—",
    mode: "off" as const,
    priv: "none" as const,
    move: { from: "psu" as Loc, to: "pch" as Loc, label: "power good" },
    screen: "",
    procs: [],
  },
  {
    key: "reset",
    stage: "firmware" as const,
    run: "UEFI SEC (from SPI flash)",
    mode: "real" as const,
    priv: "firmware" as const,
    move: { from: "flash" as Loc, to: "cpu" as Loc, label: "fetch FFFFFFF0h" },
    screen: "",
    procs: [],
  },
  {
    key: "memInit",
    stage: "firmware" as const,
    run: "UEFI PEI: memory init",
    mode: "protected" as const,
    priv: "firmware" as const,
    move: { from: "cpu" as Loc, to: "ram" as Loc, label: "memory training" },
    ramReady: true,
    add: [FW_RT],
    screen: "",
    procs: [],
  },
  {
    key: "dxe",
    stage: "firmware" as const,
    run: "UEFI DXE drivers",
    mode: "long" as const,
    priv: "firmware" as const,
    move: { from: "cpu" as Loc, to: "ssd" as Loc, label: "PCIe enumeration" },
    add: [FW_BS],
    screen: "logo",
    procs: [],
  },
  {
    key: "bds",
    stage: "firmware" as const,
    run: "UEFI boot manager",
    mode: "long" as const,
    priv: "firmware" as const,
    move: { from: "nvram" as Loc, to: "cpu" as Loc, label: bootEntry },
    screen: "logo",
    procs: [],
  },
];

export const BOOT_SCENARIOS: BootScenario[] = [
  {
    id: "uefi-linux",
    disk: {
      scheme: "GPT",
      parts: [
        { id: "gpt", label: "Protective MBR + GPT header", files: [] },
        {
          id: "esp",
          label: "EFI System Partition (FAT32)",
          files: ["\\EFI\\ubuntu\\shimx64.efi", "\\EFI\\ubuntu\\grubx64.efi"],
        },
        {
          id: "root",
          label: "Linux root (ext4)",
          files: [
            "/boot/grub/grub.cfg",
            "/boot/vmlinuz",
            "/boot/initrd.img",
            "/sbin/init → systemd",
          ],
        },
      ],
    },
    steps: chain([
      ...firmwareStart("Boot0001 = \\EFI\\ubuntu\\shimx64.efi"),
      {
        key: "loadGrub",
        stage: "loader",
        run: "UEFI boot manager",
        mode: "long",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "shimx64.efi + grubx64.efi" },
        file: { part: "esp", name: "\\EFI\\ubuntu\\grubx64.efi" },
        add: [R("grub", "shim + GRUB", "boot")],
        screen: "logo",
        procs: [],
      },
      {
        key: "grubMenu",
        stage: "loader",
        run: "GRUB",
        mode: "long",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "grub.cfg" },
        file: { part: "root", name: "/boot/grub/grub.cfg" },
        screen: "grub",
        procs: [],
      },
      {
        key: "loadLinux",
        stage: "loader",
        run: "GRUB",
        mode: "long",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "vmlinuz + initrd.img" },
        file: { part: "root", name: "/boot/vmlinuz" },
        add: [
          R("kernel", "Linux kernel (vmlinuz)", "kernel"),
          R("initrd", "initramfs (initrd.img)", "initrd"),
        ],
        screen: "grub",
        procs: [],
      },
      {
        key: "exitBootLinux",
        stage: "kernel",
        run: "Linux kernel (EFI stub)",
        mode: "long",
        priv: "kernel",
        move: { from: "ram", to: "cpu", label: "jump to kernel" },
        drop: ["fwbs", "grub"],
        screen: "text",
        procs: [],
      },
      {
        key: "startKernel",
        stage: "kernel",
        run: "start_kernel()",
        mode: "long",
        priv: "kernel",
        move: { from: "cpu", to: "ram", label: "page tables, IDT" },
        add: [R("ktables", "page tables, IDT, memory map", "kernel")],
        screen: "text",
        procs: ["PID 0 idle", "PID 2 kthreadd"],
      },
      {
        key: "initramfs",
        stage: "user",
        run: "/init (initramfs)",
        mode: "long",
        priv: "user",
        move: { from: "ssd", to: "ram", label: "mount / (ext4)" },
        file: { part: "root", name: "/sbin/init → systemd" },
        screen: "text",
        procs: ["PID 0 idle", "PID 2 kthreadd", "PID 1 /init"],
      },
      {
        key: "systemd",
        stage: "user",
        run: "systemd (PID 1)",
        mode: "long",
        priv: "user",
        move: { from: "ssd", to: "ram", label: "/sbin/init" },
        drop: ["initrd"],
        add: [R("pid1", "systemd (PID 1)", "user")],
        screen: "text",
        procs: ["PID 0 idle", "PID 2 kthreadd", "PID 1 systemd"],
      },
      {
        key: "units",
        stage: "user",
        run: "systemd: starting units",
        mode: "long",
        priv: "user",
        move: {
          from: "ssd",
          to: "ram",
          label: "udevd, journald, NetworkManager…",
        },
        add: [R("svc", "services (udevd, journald, …)", "user")],
        screen: "text",
        procs: [
          "PID 1 systemd",
          "systemd-udevd",
          "systemd-journald",
          "NetworkManager",
        ],
      },
      {
        key: "loginLinux",
        stage: "user",
        run: "gdm (display manager)",
        mode: "long",
        priv: "user",
        move: { from: "cpu", to: "screen", label: "login screen" },
        add: [R("gdm", "gdm + desktop", "user")],
        screen: "login",
        procs: [
          "PID 1 systemd",
          "systemd-udevd",
          "systemd-journald",
          "NetworkManager",
          "gdm",
        ],
      },
    ]),
  },
  {
    id: "uefi-windows",
    disk: {
      scheme: "GPT",
      parts: [
        { id: "gpt", label: "Protective MBR + GPT header", files: [] },
        {
          id: "esp",
          label: "EFI System Partition (FAT32)",
          files: [
            "\\EFI\\Microsoft\\Boot\\bootmgfw.efi",
            "\\EFI\\Microsoft\\Boot\\BCD",
          ],
        },
        {
          id: "c",
          label: "Windows C: (NTFS)",
          files: [
            "\\Windows\\System32\\winload.efi",
            "ntoskrnl.exe, hal.dll",
            "config\\SYSTEM (registry)",
            "smss.exe, wininit.exe, winlogon.exe",
          ],
        },
      ],
    },
    steps: chain([
      ...firmwareStart("Boot0000 = \\EFI\\Microsoft\\Boot\\bootmgfw.efi"),
      {
        key: "bootmgr",
        stage: "loader",
        run: "Windows Boot Manager",
        mode: "long",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "bootmgfw.efi + BCD" },
        file: { part: "esp", name: "\\EFI\\Microsoft\\Boot\\BCD" },
        add: [R("bootmgr", "bootmgfw.efi + BCD", "boot")],
        screen: "logo",
        procs: [],
      },
      {
        key: "winload",
        stage: "loader",
        run: "winload.efi",
        mode: "long",
        priv: "firmware",
        move: {
          from: "ssd",
          to: "ram",
          label: "ntoskrnl, hal, SYSTEM hive, boot drivers",
        },
        file: { part: "c", name: "ntoskrnl.exe, hal.dll" },
        add: [
          R("winload", "winload.efi", "boot"),
          R("nt", "ntoskrnl.exe + hal.dll", "kernel"),
          R("hive", "SYSTEM hive + boot drivers", "kernel"),
        ],
        screen: "spinner",
        procs: [],
      },
      {
        key: "exitBootWin",
        stage: "kernel",
        run: "ntoskrnl.exe",
        mode: "long",
        priv: "kernel",
        move: { from: "ram", to: "cpu", label: "jump to ntoskrnl" },
        drop: ["fwbs", "bootmgr", "winload"],
        screen: "spinner",
        procs: [],
      },
      {
        key: "ntInit",
        stage: "kernel",
        run: "ntoskrnl: phase 0 and 1",
        mode: "long",
        priv: "kernel",
        move: { from: "cpu", to: "ram", label: "memory manager, objects, I/O" },
        add: [R("ntdata", "kernel pools, page tables", "kernel")],
        screen: "spinner",
        procs: ["Idle (PID 0)", "System (PID 4)"],
      },
      {
        key: "smss",
        stage: "user",
        run: "smss.exe",
        mode: "long",
        priv: "user",
        move: { from: "ssd", to: "ram", label: "smss.exe" },
        file: { part: "c", name: "smss.exe, wininit.exe, winlogon.exe" },
        add: [R("smss", "smss.exe", "user")],
        screen: "spinner",
        procs: ["Idle (PID 0)", "System (PID 4)", "smss.exe"],
      },
      {
        key: "wininit",
        stage: "user",
        run: "wininit.exe, winlogon.exe",
        mode: "long",
        priv: "user",
        move: {
          from: "ssd",
          to: "ram",
          label: "csrss, wininit, services, lsass, winlogon",
        },
        add: [
          R(
            "session",
            "csrss, wininit, services.exe, lsass.exe, winlogon",
            "user",
          ),
        ],
        screen: "spinner",
        procs: [
          "System (PID 4)",
          "smss.exe",
          "csrss.exe",
          "wininit.exe",
          "services.exe",
          "lsass.exe",
          "winlogon.exe",
        ],
      },
      {
        key: "logonWin",
        stage: "user",
        run: "LogonUI.exe",
        mode: "long",
        priv: "user",
        move: { from: "cpu", to: "screen", label: "sign-in screen" },
        add: [R("logon", "LogonUI → userinit → explorer.exe", "user")],
        screen: "signin",
        procs: [
          "System (PID 4)",
          "csrss.exe",
          "wininit.exe",
          "services.exe",
          "lsass.exe",
          "winlogon.exe",
          "LogonUI.exe",
        ],
      },
    ]),
  },
  {
    id: "bios-mbr",
    disk: {
      scheme: "MBR",
      parts: [
        {
          id: "mbr",
          label: "MBR (sector 0): boot code + partition table",
          files: ["boot code (GRUB boot.img)"],
        },
        {
          id: "gap",
          label: "Sectors 1–2047: GRUB core.img",
          files: ["core.img"],
        },
        {
          id: "root",
          label: "Linux root (ext4)",
          files: [
            "/boot/grub/grub.cfg",
            "/boot/vmlinuz",
            "/boot/initrd.img",
            "/sbin/init → systemd",
          ],
        },
      ],
    },
    steps: chain([
      {
        key: "power",
        stage: "power",
        run: "—",
        mode: "off",
        priv: "none",
        move: { from: "psu", to: "pch", label: "power good" },
        screen: "",
        procs: [],
      },
      {
        key: "biosReset",
        stage: "firmware",
        run: "BIOS (from flash)",
        mode: "real",
        priv: "firmware",
        move: { from: "flash", to: "cpu", label: "fetch FFFFFFF0h" },
        screen: "",
        procs: [],
      },
      {
        key: "post",
        stage: "firmware",
        run: "BIOS POST",
        mode: "real",
        priv: "firmware",
        move: { from: "flash", to: "ram", label: "shadow BIOS, IVT" },
        ramReady: true,
        add: [R("bios", "BIOS copy, IVT, BIOS data area", "fw")],
        screen: "post",
        procs: [],
      },
      {
        key: "mbr",
        stage: "loader",
        run: "BIOS: INT 13h disk read",
        mode: "real",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "sector 0 → 0x7C00" },
        file: { part: "mbr", name: "boot code (GRUB boot.img)" },
        add: [R("mbr", "MBR code at 0x7C00 (512 bytes)", "boot")],
        screen: "post",
        procs: [],
      },
      {
        key: "core",
        stage: "loader",
        run: "MBR boot code",
        mode: "real",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "core.img" },
        file: { part: "gap", name: "core.img" },
        add: [R("grub", "GRUB core.img + modules", "boot")],
        screen: "post",
        procs: [],
      },
      {
        key: "grubMenuBios",
        stage: "loader",
        run: "GRUB",
        mode: "protected",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "grub.cfg" },
        file: { part: "root", name: "/boot/grub/grub.cfg" },
        screen: "grub",
        procs: [],
      },
      {
        key: "loadLinux",
        stage: "loader",
        run: "GRUB",
        mode: "protected",
        priv: "firmware",
        move: { from: "ssd", to: "ram", label: "vmlinuz + initrd.img" },
        file: { part: "root", name: "/boot/vmlinuz" },
        add: [
          R("kernel", "Linux kernel (vmlinuz)", "kernel"),
          R("initrd", "initramfs (initrd.img)", "initrd"),
        ],
        screen: "grub",
        procs: [],
      },
      {
        key: "startKernelBios",
        stage: "kernel",
        run: "start_kernel()",
        mode: "long",
        priv: "kernel",
        move: { from: "ram", to: "cpu", label: "jump to kernel" },
        drop: ["mbr", "grub"],
        add: [R("ktables", "page tables, IDT, memory map", "kernel")],
        screen: "text",
        procs: ["PID 0 idle", "PID 2 kthreadd"],
      },
      {
        key: "initramfs",
        stage: "user",
        run: "/init (initramfs)",
        mode: "long",
        priv: "user",
        move: { from: "ssd", to: "ram", label: "mount / (ext4)" },
        file: { part: "root", name: "/sbin/init → systemd" },
        screen: "text",
        procs: ["PID 0 idle", "PID 2 kthreadd", "PID 1 /init"],
      },
      {
        key: "systemd",
        stage: "user",
        run: "systemd (PID 1)",
        mode: "long",
        priv: "user",
        move: { from: "ssd", to: "ram", label: "/sbin/init" },
        drop: ["initrd"],
        add: [R("pid1", "systemd (PID 1)", "user")],
        screen: "text",
        procs: ["PID 0 idle", "PID 2 kthreadd", "PID 1 systemd"],
      },
      {
        key: "loginText",
        stage: "user",
        run: "agetty",
        mode: "long",
        priv: "user",
        move: { from: "cpu", to: "screen", label: "login:" },
        add: [R("getty", "agetty (text login)", "user")],
        screen: "console",
        procs: ["PID 1 systemd", "systemd-udevd", "agetty"],
      },
    ]),
  },
];

/**
 * Every hardware part and every piece of software that takes part in each step, so nothing involved
 * is left out of the picture.
 */
export const INVOLVED: Record<string, { hw: Loc[]; sw: string[] }> = {
  power: {
    hw: ["button", "psu", "pch", "cpu"],
    sw: [
      "Intel CSME (in the chipset) or AMD PSP (in the CPU): the security processor starts first and checks the firmware (Boot Guard)",
    ],
  },
  reset: { hw: ["flash", "pch", "cpu"], sw: ["UEFI SEC phase"] },
  memInit: {
    hw: ["cpu", "ram", "flash"],
    sw: [
      "UEFI PEI phase",
      "memory reference code (reads each DIMM’s SPD chip over SMBus)",
    ],
  },
  dxe: {
    hw: ["cpu", "pch", "ssd", "gpu", "kbd", "flash"],
    sw: ["UEFI DXE drivers: PCIe, NVMe, USB keyboard, GOP graphics"],
  },
  bds: {
    hw: ["flash", "cpu", "tpm"],
    sw: [
      "UEFI boot manager",
      "NVRAM variables: BootOrder, Boot####",
      "Secure Boot keys: PK, KEK, db, dbx",
    ],
  },
  loadGrub: {
    hw: ["ssd", "cpu", "ram", "tpm"],
    sw: [
      "GPT and FAT32 readers in the firmware",
      "shimx64.efi",
      "grubx64.efi",
      "Secure Boot signature checks",
      "TPM measurements into PCRs",
    ],
  },
  grubMenu: {
    hw: ["ssd", "ram", "cpu", "gpu", "screen", "kbd"],
    sw: ["GRUB", "grub.cfg", "GRUB’s ext4 driver"],
  },
  loadLinux: {
    hw: ["ssd", "cpu", "ram"],
    sw: ["GRUB", "vmlinuz", "initrd.img", "kernel command line"],
  },
  exitBootLinux: {
    hw: ["cpu", "ram"],
    sw: ["Linux EFI stub", "ExitBootServices()", "UEFI runtime services"],
  },
  startKernel: {
    hw: ["cpu", "ram", "pch"],
    sw: [
      "start_kernel()",
      "memory manager",
      "IDT and APIC timer",
      "scheduler",
      "start of the other CPU cores (SMP)",
    ],
  },
  initramfs: {
    hw: ["cpu", "ram", "ssd"],
    sw: [
      "/init in the initramfs",
      "nvme and ext4 kernel modules",
      "switch_root",
    ],
  },
  systemd: { hw: ["cpu", "ram", "ssd"], sw: ["systemd (PID 1)"] },
  units: {
    hw: ["cpu", "ram", "ssd", "gpu", "kbd"],
    sw: [
      "systemd-udevd",
      "systemd-journald",
      "NetworkManager",
      "GPU driver (i915, amdgpu or nouveau)",
      "USB input driver",
    ],
  },
  loginLinux: {
    hw: ["cpu", "ram", "gpu", "screen", "kbd"],
    sw: ["GDM", "gnome-shell (Wayland compositor)"],
  },
  bootmgr: {
    hw: ["ssd", "cpu", "ram", "tpm"],
    sw: [
      "bootmgfw.efi",
      "BCD store",
      "Secure Boot signature check",
      "TPM measurements (used by BitLocker)",
    ],
  },
  winload: {
    hw: ["ssd", "cpu", "ram", "tpm"],
    sw: [
      "winload.efi",
      "ntoskrnl.exe",
      "hal.dll",
      "SYSTEM registry hive",
      "boot-start drivers (stornvme, NTFS)",
      "BitLocker key released by the TPM",
    ],
  },
  exitBootWin: {
    hw: ["cpu", "ram"],
    sw: ["ExitBootServices()", "UEFI runtime services"],
  },
  ntInit: {
    hw: ["cpu", "ram", "pch", "ssd"],
    sw: [
      "ntoskrnl phase 0 and 1",
      "HAL",
      "memory manager",
      "I/O and Plug and Play managers",
      "boot and system drivers",
    ],
  },
  smss: {
    hw: ["cpu", "ram", "ssd"],
    sw: ["smss.exe", "page file", "registry"],
  },
  wininit: {
    hw: ["cpu", "ram", "ssd"],
    sw: [
      "csrss.exe",
      "wininit.exe",
      "services.exe",
      "lsass.exe",
      "winlogon.exe",
    ],
  },
  logonWin: {
    hw: ["cpu", "ram", "gpu", "screen", "kbd"],
    sw: [
      "LogonUI.exe",
      "dwm.exe (desktop window manager)",
      "userinit.exe",
      "explorer.exe",
    ],
  },
  biosReset: { hw: ["flash", "pch", "cpu"], sw: ["BIOS"] },
  post: {
    hw: ["cpu", "ram", "flash", "gpu", "kbd", "ssd", "pch"],
    sw: [
      "BIOS POST",
      "video BIOS (option ROM on the graphics card)",
      "BIOS services: INT 10h (screen), INT 13h (disk), INT 16h (keyboard)",
    ],
  },
  mbr: {
    hw: ["ssd", "cpu", "ram"],
    sw: ["BIOS INT 13h", "MBR boot code (GRUB boot.img)"],
  },
  core: { hw: ["ssd", "cpu", "ram"], sw: ["GRUB core.img"] },
  grubMenuBios: {
    hw: ["ssd", "ram", "cpu", "gpu", "screen", "kbd"],
    sw: ["GRUB", "grub.cfg"],
  },
  startKernelBios: {
    hw: ["cpu", "ram", "pch"],
    sw: ["kernel setup code (protected mode → long mode)", "start_kernel()"],
  },
  loginText: {
    hw: ["cpu", "ram", "gpu", "screen", "kbd"],
    sw: ["systemd", "agetty", "virtual console (fbcon)"],
  },
};

/** The CPU's mode bits for a step (x86-64): CR0.PE (protected mode), CR0.PG (paging), EFER.LMA (64-bit long mode). */
export function cpuBits(step: BootStep) {
  const m = step.mode;
  return {
    pe: m === "protected" || m === "long" ? 1 : 0,
    pg: m === "long" ? 1 : 0,
    lma: m === "long" ? 1 : 0,
    /** Where the instruction pointer is. */
    ip:
      step.key === "reset" || step.key === "biosReset"
        ? "CS:IP = F000:FFF0 (CS base FFFF0000h) → FFFFFFF0h, inside the SPI flash"
        : step.key === "core"
          ? "CS:IP = 0000:7C00 → the MBR code just loaded into RAM"
          : step.mode === "off"
            ? "—"
            : step.run,
  };
}

/** The parts a learner can click, in the order the inspector lists them. */
export const PARTS: Loc[] = [
  "psu",
  "button",
  "flash",
  "tpm",
  "pch",
  "cpu",
  "ram",
  "ssd",
  "gpu",
  "kbd",
  "screen",
];
