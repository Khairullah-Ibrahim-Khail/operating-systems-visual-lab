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
  | "kbd"
  | "usb"
  | "nic"
  | "server";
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
  file?: { part: string; name: string; missing?: boolean };
  /** RAM contents after this step (bottom to top). `null` = RAM not usable yet. */
  ram: Region[] | null;
  screen: string;
  procs: string[];
  /** TPM measurements made in this step (measured boot): which PCR is extended with what. */
  measure?: string[];
  /** This step is a failure (shown in red). */
  fail?: boolean;
  /** For a failure step: the normal step it replaces. */
  baseKey?: string;
  /** Text on the screen instead of a standard screen (error messages). */
  screenText?: string;
}

export type ScenarioId =
  | "uefi-linux"
  | "uefi-sdboot"
  | "bios-mbr"
  | "uefi-windows"
  | "bios-windows"
  | "secure-boot"
  | "secure-boot-fail"
  | "usb"
  | "pxe"
  | "dual-boot"
  | "vm";

export interface BootScenario {
  id: ScenarioId;
  group: "standard" | "security" | "sources";
  /** The device whose layout the storage plate shows (default: the NVMe SSD). */
  disk: { scheme: string; parts: Partition[]; device?: Loc };
  steps: BootStep[];
  /** Extra hardware this path needs (a USB stick, a PXE server). */
  extra?: Loc[];
  /** Parts that do not exist on this machine (a virtual machine has no power supply). */
  hide?: Loc[];
  /** Parts with a different name on this machine (`boot.over.<id>.<part>`). */
  relabel?: Loc[];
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

const BASE: BootScenario[] = [
  {
    id: "uefi-linux",
    group: "standard",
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
    group: "standard",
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
        { id: "msr", label: "Microsoft reserved (MSR, 16 MiB)", files: [] },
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
        {
          id: "winre",
          label: "Windows Recovery (WinRE)",
          files: ["\\Recovery\\WindowsRE\\Winre.wim"],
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
    group: "standard",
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
  "nic",
  "usb",
  "server",
];

// ---------------------------------------------------------------------------
// More boot paths
// ---------------------------------------------------------------------------

type Draft = Omit<BootStep, "ram"> & {
  add?: Region[];
  drop?: string[];
  ramReady?: boolean;
};
const KERNEL = R("kernel", "Linux kernel (vmlinuz)", "kernel");
const INITRD = R("initrd", "initramfs (initrd.img)", "initrd");
const KTABLES = R("ktables", "page tables, IDT, memory map", "kernel");
const PIDS0 = ["PID 0 idle", "PID 2 kthreadd"];
const S = (
  key: string,
  stage: BootStep["stage"],
  run: string,
  mode: CpuMode,
  priv: Priv,
  move: BootStep["move"],
  screen: string,
  procs: string[],
  extra: Partial<Draft> = {},
): Draft => ({ key, stage, run, mode, priv, move, screen, procs, ...extra });
const mv = (from: Loc, to: Loc, label: string) => ({ from, to, label });
const START_KERNEL = S(
  "startKernel",
  "kernel",
  "start_kernel()",
  "long",
  "kernel",
  mv("cpu", "ram", "page tables, IDT"),
  "text",
  PIDS0,
  { add: [KTABLES] },
);
const LINUX_TAIL: Draft[] = [
  START_KERNEL,
  S(
    "initramfs",
    "user",
    "/init (initramfs)",
    "long",
    "user",
    mv("ssd", "ram", "mount / (ext4)"),
    "text",
    [...PIDS0, "PID 1 /init"],
    { file: { part: "root", name: "/sbin/init → systemd" } },
  ),
  S(
    "systemd",
    "user",
    "systemd (PID 1)",
    "long",
    "user",
    mv("ssd", "ram", "/sbin/init"),
    "text",
    [...PIDS0, "PID 1 systemd"],
    { drop: ["initrd"], add: [R("pid1", "systemd (PID 1)", "user")] },
  ),
  S(
    "units",
    "user",
    "systemd: starting units",
    "long",
    "user",
    mv("ssd", "ram", "udevd, journald, NetworkManager…"),
    "text",
    ["PID 1 systemd", "systemd-udevd", "systemd-journald", "NetworkManager"],
    { add: [R("svc", "services (udevd, journald, …)", "user")] },
  ),
  S(
    "loginLinux",
    "user",
    "gdm (display manager)",
    "long",
    "user",
    mv("cpu", "screen", "login screen"),
    "login",
    [
      "PID 1 systemd",
      "systemd-udevd",
      "systemd-journald",
      "NetworkManager",
      "gdm",
    ],
    { add: [R("gdm", "gdm + desktop", "user")] },
  ),
];
const WINDOWS_TAIL: Draft[] = [
  S(
    "ntInit",
    "kernel",
    "ntoskrnl: phase 0 and 1",
    "long",
    "kernel",
    mv("cpu", "ram", "memory manager, objects, I/O"),
    "spinner",
    ["Idle (PID 0)", "System (PID 4)"],
    { add: [R("ntdata", "kernel pools, page tables", "kernel")] },
  ),
  S(
    "smss",
    "user",
    "smss.exe",
    "long",
    "user",
    mv("ssd", "ram", "smss.exe"),
    "spinner",
    ["Idle (PID 0)", "System (PID 4)", "smss.exe"],
    {
      file: { part: "c", name: "smss.exe, wininit.exe, winlogon.exe" },
      add: [R("smss", "smss.exe", "user")],
    },
  ),
  S(
    "wininit",
    "user",
    "wininit.exe, winlogon.exe",
    "long",
    "user",
    mv("ssd", "ram", "csrss, wininit, services, lsass, winlogon"),
    "spinner",
    [
      "System (PID 4)",
      "smss.exe",
      "csrss.exe",
      "wininit.exe",
      "services.exe",
      "lsass.exe",
      "winlogon.exe",
    ],
    {
      add: [
        R(
          "session",
          "csrss, wininit, services.exe, lsass.exe, winlogon",
          "user",
        ),
      ],
    },
  ),
  S(
    "logonWin",
    "user",
    "LogonUI.exe",
    "long",
    "user",
    mv("cpu", "screen", "sign-in screen"),
    "signin",
    [
      "System (PID 4)",
      "csrss.exe",
      "wininit.exe",
      "services.exe",
      "lsass.exe",
      "winlogon.exe",
      "LogonUI.exe",
    ],
    { add: [R("logon", "LogonUI → userinit → explorer.exe", "user")] },
  ),
];
const GPT: Partition = {
  id: "gpt",
  label: "Protective MBR + GPT header",
  files: [],
};
const LINUX_ROOT: Partition = {
  id: "root",
  label: "Linux root (ext4)",
  files: [
    "/boot/grub/grub.cfg",
    "/boot/vmlinuz",
    "/boot/initrd.img",
    "/sbin/init → systemd",
  ],
};
const UBUNTU_ESP: Partition = {
  id: "esp",
  label: "EFI System Partition (FAT32)",
  files: ["\\EFI\\ubuntu\\shimx64.efi", "\\EFI\\ubuntu\\grubx64.efi"],
};
const WIN_C: Partition = {
  id: "c",
  label: "Windows C: (NTFS)",
  files: [
    "\\Windows\\System32\\winload.efi",
    "ntoskrnl.exe, hal.dll",
    "config\\SYSTEM (registry)",
    "smss.exe, wininit.exe, winlogon.exe",
  ],
};
const FW3 = (entry: string) => firmwareStart(entry).slice(0, 3) as Draft[];
const POWER = S(
  "power",
  "power",
  "—",
  "off",
  "none",
  mv("psu", "pch", "power good"),
  "",
  [],
);
const BIOS_RESET = S(
  "biosReset",
  "firmware",
  "BIOS (from flash)",
  "real",
  "firmware",
  mv("flash", "cpu", "fetch FFFFFFF0h"),
  "",
  [],
);
const POST = S(
  "post",
  "firmware",
  "BIOS POST",
  "real",
  "firmware",
  mv("flash", "ram", "shadow BIOS, IVT"),
  "post",
  [],
  { ramReady: true, add: [R("bios", "BIOS copy, IVT, BIOS data area", "fw")] },
);
const EXIT_LINUX = (drop: string[]) =>
  S(
    "exitBootLinux",
    "kernel",
    "Linux kernel (EFI stub)",
    "long",
    "kernel",
    mv("ram", "cpu", "jump to kernel"),
    "text",
    [],
    { drop },
  );
const LOGIN_TEXT = (procs: string[]) =>
  S(
    "loginText",
    "user",
    "agetty",
    "long",
    "user",
    mv("cpu", "screen", "login:"),
    "console",
    procs,
    { add: [R("getty", "agetty (text login)", "user")] },
  );

const MORE: BootScenario[] = [
  {
    id: "uefi-sdboot",
    group: "standard",
    disk: {
      scheme: "GPT",
      parts: [
        GPT,
        {
          id: "esp",
          label: "EFI System Partition (FAT32, mounted at /boot)",
          files: [
            "\\EFI\\systemd\\systemd-bootx64.efi",
            "\\loader\\loader.conf",
            "\\loader\\entries\\arch.conf",
            "\\vmlinuz-linux",
            "\\initramfs-linux.img",
          ],
        },
        {
          id: "root",
          label: "Linux root (ext4)",
          files: ["/sbin/init → systemd"],
        },
      ],
    },
    steps: chain([
      ...(firmwareStart(
        "Boot0002 = \\EFI\\systemd\\systemd-bootx64.efi",
      ) as Draft[]),
      S(
        "loadSdboot",
        "loader",
        "UEFI boot manager",
        "long",
        "firmware",
        mv("ssd", "ram", "systemd-bootx64.efi"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\systemd\\systemd-bootx64.efi" },
          add: [R("sdboot", "systemd-boot", "boot")],
        },
      ),
      S(
        "sdbootMenu",
        "loader",
        "systemd-boot",
        "long",
        "firmware",
        mv("ssd", "ram", "loader.conf + entries/*.conf"),
        "sdboot",
        [],
        { file: { part: "esp", name: "\\loader\\entries\\arch.conf" } },
      ),
      S(
        "loadLinuxSd",
        "loader",
        "systemd-boot",
        "long",
        "firmware",
        mv("ssd", "ram", "vmlinuz-linux + initramfs-linux.img"),
        "sdboot",
        [],
        {
          file: { part: "esp", name: "\\vmlinuz-linux" },
          add: [KERNEL, INITRD],
        },
      ),
      EXIT_LINUX(["fwbs", "sdboot"]),
      ...LINUX_TAIL,
    ]),
  },
  {
    id: "bios-windows",
    group: "standard",
    disk: {
      scheme: "MBR",
      parts: [
        {
          id: "mbr",
          label: "MBR (sector 0): boot code + partition table",
          files: ["Windows MBR boot code"],
        },
        {
          id: "sysres",
          label: "System Reserved (NTFS, marked active)",
          files: ["volume boot record", "\\bootmgr", "\\Boot\\BCD"],
        },
        {
          id: "c",
          label: "Windows C: (NTFS)",
          files: [
            "\\Windows\\System32\\winload.exe",
            "ntoskrnl.exe, hal.dll",
            "config\\SYSTEM (registry)",
            "smss.exe, wininit.exe, winlogon.exe",
          ],
        },
      ],
    },
    steps: chain([
      POWER,
      BIOS_RESET,
      POST,
      S(
        "mbrWin",
        "loader",
        "BIOS: INT 13h disk read",
        "real",
        "firmware",
        mv("ssd", "ram", "sector 0 → 0x7C00"),
        "post",
        [],
        {
          file: { part: "mbr", name: "Windows MBR boot code" },
          add: [R("mbr", "MBR code (copies itself to 0x0600)", "boot")],
        },
      ),
      S(
        "vbr",
        "loader",
        "MBR boot code",
        "real",
        "firmware",
        mv("ssd", "ram", "active partition's boot sector → 0x7C00"),
        "post",
        [],
        {
          file: { part: "sysres", name: "volume boot record" },
          add: [R("vbr", "volume boot record at 0x7C00", "boot")],
        },
      ),
      S(
        "bootmgrBios",
        "loader",
        "volume boot record",
        "real",
        "firmware",
        mv("ssd", "ram", "\\bootmgr"),
        "post",
        [],
        {
          file: { part: "sysres", name: "\\bootmgr" },
          add: [R("bootmgr", "bootmgr", "boot")],
        },
      ),
      S(
        "bcdBios",
        "loader",
        "bootmgr",
        "protected",
        "firmware",
        mv("ssd", "ram", "\\Boot\\BCD"),
        "spinner",
        [],
        { file: { part: "sysres", name: "\\Boot\\BCD" } },
      ),
      S(
        "winloadBios",
        "loader",
        "winload.exe",
        "long",
        "firmware",
        mv("ssd", "ram", "ntoskrnl, hal, SYSTEM hive, boot drivers"),
        "spinner",
        [],
        {
          file: { part: "c", name: "ntoskrnl.exe, hal.dll" },
          add: [
            R("winload", "winload.exe", "boot"),
            R("nt", "ntoskrnl.exe + hal.dll", "kernel"),
            R("hive", "SYSTEM hive + boot drivers", "kernel"),
          ],
        },
      ),
      S(
        "kernelWinBios",
        "kernel",
        "ntoskrnl.exe",
        "long",
        "kernel",
        mv("ram", "cpu", "jump to ntoskrnl"),
        "spinner",
        [],
        { drop: ["mbr", "vbr", "bootmgr", "winload"] },
      ),
      ...WINDOWS_TAIL,
    ]),
  },
  {
    id: "secure-boot",
    group: "security",
    disk: { scheme: "GPT", parts: [GPT, UBUNTU_ESP, LINUX_ROOT] },
    steps: chain([
      ...(firmwareStart("Boot0001 = \\EFI\\ubuntu\\shimx64.efi") as Draft[]),
      S(
        "sbVerifyShim",
        "loader",
        "UEFI image verification",
        "long",
        "firmware",
        mv("ssd", "ram", "shimx64.efi → check against db / dbx"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\ubuntu\\shimx64.efi" },
          add: [R("shim", "shim (signed: Microsoft UEFI CA)", "boot")],
          measure: [
            "PCR 7 ← Secure Boot state and the db certificate used",
            "PCR 4 ← hash of shimx64.efi",
          ],
        },
      ),
      S(
        "sbVerifyGrub",
        "loader",
        "shim",
        "long",
        "firmware",
        mv("ssd", "ram", "grubx64.efi → check against Ubuntu's key"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\ubuntu\\grubx64.efi" },
          add: [R("grub", "GRUB (signed: Ubuntu)", "boot")],
          measure: ["PCR 4 ← hash of grubx64.efi"],
        },
      ),
      S(
        "sbVerifyKernel",
        "loader",
        "GRUB (asks shim to verify)",
        "long",
        "firmware",
        mv("ssd", "ram", "vmlinuz (signed) + initrd.img"),
        "grub",
        [],
        {
          file: { part: "root", name: "/boot/vmlinuz" },
          add: [KERNEL, INITRD],
          measure: [
            "PCR 8 ← GRUB commands and the kernel command line",
            "PCR 9 ← hashes of grub.cfg, vmlinuz and initrd.img",
            "PCR 4 ← hash of the kernel image",
          ],
        },
      ),
      S(
        "sbLockdown",
        "kernel",
        "Linux kernel (EFI stub)",
        "long",
        "kernel",
        mv("ram", "cpu", "jump to kernel"),
        "text",
        [],
        { drop: ["fwbs", "shim", "grub"] },
      ),
      ...LINUX_TAIL,
    ]),
  },
  {
    id: "secure-boot-fail",
    group: "security",
    disk: {
      scheme: "GPT",
      parts: [
        GPT,
        {
          id: "esp",
          label: "EFI System Partition (FAT32)",
          files: [
            "\\EFI\\custom\\loader.efi (unsigned)",
            "\\EFI\\ubuntu\\shimx64.efi",
            "\\EFI\\ubuntu\\grubx64.efi",
          ],
        },
        LINUX_ROOT,
      ],
    },
    steps: chain([
      ...(firmwareStart(
        "Boot0003 = \\EFI\\custom\\loader.efi (first in BootOrder)",
      ) as Draft[]),
      S(
        "sbReject",
        "loader",
        "UEFI image verification",
        "long",
        "firmware",
        mv("ssd", "ram", "loader.efi → no valid signature"),
        "sbviolation",
        [],
        {
          file: { part: "esp", name: "\\EFI\\custom\\loader.efi (unsigned)" },
          fail: true,
        },
      ),
      S(
        "sbNext",
        "loader",
        "UEFI boot manager",
        "long",
        "firmware",
        mv("ssd", "ram", "next entry: Boot0001 shimx64.efi ✓"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\ubuntu\\shimx64.efi" },
          add: [
            R("shim", "shim (signed: Microsoft UEFI CA)", "boot"),
            R("grub", "GRUB (signed: Ubuntu)", "boot"),
          ],
          measure: ["PCR 4 ← hash of shimx64.efi, then of grubx64.efi"],
        },
      ),
      S(
        "grubMenu",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("ssd", "ram", "grub.cfg"),
        "grub",
        [],
        { file: { part: "root", name: "/boot/grub/grub.cfg" } },
      ),
      S(
        "loadLinux",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("ssd", "ram", "vmlinuz + initrd.img"),
        "grub",
        [],
        {
          file: { part: "root", name: "/boot/vmlinuz" },
          add: [KERNEL, INITRD],
        },
      ),
      S(
        "sbLockdown",
        "kernel",
        "Linux kernel (EFI stub)",
        "long",
        "kernel",
        mv("ram", "cpu", "jump to kernel"),
        "text",
        [],
        { drop: ["fwbs", "shim", "grub"] },
      ),
      ...LINUX_TAIL,
    ]),
  },
  {
    id: "usb",
    group: "sources",
    extra: ["usb"],
    disk: {
      scheme: "hybrid ISO image",
      device: "usb",
      parts: [
        {
          id: "esp",
          label: "EFI partition on the stick (FAT)",
          files: [
            "\\EFI\\BOOT\\BOOTX64.EFI (shim)",
            "\\EFI\\BOOT\\grubx64.efi",
          ],
        },
        {
          id: "iso",
          label: "ISO 9660 file system",
          files: [
            "/boot/grub/grub.cfg",
            "/casper/vmlinuz",
            "/casper/initrd",
            "/casper/filesystem.squashfs",
          ],
        },
      ],
    },
    steps: chain([
      ...FW3("—"),
      S(
        "dxeUsb",
        "firmware",
        "UEFI DXE drivers",
        "long",
        "firmware",
        mv("cpu", "usb", "xHCI: USB mass storage found"),
        "logo",
        [],
        { add: [FW_BS] },
      ),
      S(
        "bootMenu",
        "firmware",
        "UEFI boot menu",
        "long",
        "firmware",
        mv("kbd", "cpu", "F12 → USB stick"),
        "bootmenu",
        [],
      ),
      S(
        "loadUsbLoader",
        "loader",
        "UEFI boot manager",
        "long",
        "firmware",
        mv("usb", "ram", "\\EFI\\BOOT\\BOOTX64.EFI"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\BOOT\\BOOTX64.EFI (shim)" },
          add: [R("grub", "shim + GRUB (from the stick)", "boot")],
        },
      ),
      S(
        "grubMenuUsb",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("usb", "ram", "grub.cfg"),
        "grubLive",
        [],
        { file: { part: "iso", name: "/boot/grub/grub.cfg" } },
      ),
      S(
        "loadLinuxUsb",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("usb", "ram", "/casper/vmlinuz + initrd"),
        "grubLive",
        [],
        {
          file: { part: "iso", name: "/casper/vmlinuz" },
          add: [KERNEL, R("initrd", "initramfs (casper)", "initrd")],
        },
      ),
      EXIT_LINUX(["fwbs", "grub"]),
      START_KERNEL,
      S(
        "liveInitramfs",
        "user",
        "/init (casper initramfs)",
        "long",
        "user",
        mv("usb", "ram", "filesystem.squashfs (read-only)"),
        "text",
        [...PIDS0, "PID 1 /init"],
        {
          file: { part: "iso", name: "/casper/filesystem.squashfs" },
          add: [
            R("overlay", "overlay: squashfs + tmpfs (changes in RAM)", "user"),
          ],
        },
      ),
      S(
        "systemdLive",
        "user",
        "systemd (PID 1)",
        "long",
        "user",
        mv("usb", "ram", "/sbin/init (from squashfs)"),
        "text",
        [...PIDS0, "PID 1 systemd"],
        { drop: ["initrd"], add: [R("pid1", "systemd (PID 1)", "user")] },
      ),
      S(
        "loginLive",
        "user",
        "gdm (automatic login)",
        "long",
        "user",
        mv("cpu", "screen", "live desktop"),
        "live",
        ["PID 1 systemd", "systemd-udevd", "gdm", "Ubuntu installer"],
        { add: [R("gdm", "live desktop session", "user")] },
      ),
    ]),
  },
  {
    id: "pxe",
    group: "sources",
    extra: ["server"],
    disk: {
      scheme: "network: DHCP + TFTP + NFS",
      device: "server",
      parts: [
        {
          id: "dhcp",
          label: "DHCP server",
          files: [
            "offer: IP 192.168.1.50, next-server 192.168.1.10, file grubnetx64.efi",
          ],
        },
        {
          id: "tftp",
          label: "TFTP root (/srv/tftp)",
          files: ["grubnetx64.efi", "grub/grub.cfg", "vmlinuz", "initrd.img"],
        },
        {
          id: "nfs",
          label: "NFS export",
          files: ["/srv/nfs/root (root file system)"],
        },
      ],
    },
    steps: chain([
      ...FW3("—"),
      S(
        "dxeNet",
        "firmware",
        "UEFI DXE drivers",
        "long",
        "firmware",
        mv("cpu", "nic", "network driver (SNP), link up"),
        "logo",
        [],
        { add: [FW_BS] },
      ),
      S(
        "pxeDhcp",
        "firmware",
        "UEFI PXE client",
        "long",
        "firmware",
        mv("server", "ram", "DHCP: DISCOVER → OFFER"),
        "pxe",
        [],
        {
          file: {
            part: "dhcp",
            name: "offer: IP 192.168.1.50, next-server 192.168.1.10, file grubnetx64.efi",
          },
        },
      ),
      S(
        "pxeTftp",
        "loader",
        "UEFI PXE client",
        "long",
        "firmware",
        mv("server", "ram", "TFTP: grubnetx64.efi"),
        "pxe",
        [],
        {
          file: { part: "tftp", name: "grubnetx64.efi" },
          add: [R("grub", "GRUB (network build)", "boot")],
        },
      ),
      S(
        "grubNet",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("server", "ram", "TFTP: grub/grub.cfg"),
        "grub",
        [],
        { file: { part: "tftp", name: "grub/grub.cfg" } },
      ),
      S(
        "loadLinuxNet",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("server", "ram", "TFTP: vmlinuz + initrd.img"),
        "grub",
        [],
        { file: { part: "tftp", name: "vmlinuz" }, add: [KERNEL, INITRD] },
      ),
      EXIT_LINUX(["fwbs", "grub"]),
      START_KERNEL,
      S(
        "nfsRoot",
        "user",
        "/init (initramfs)",
        "long",
        "user",
        mv("server", "ram", "DHCP again, then NFS mount of /"),
        "text",
        [...PIDS0, "PID 1 /init"],
        { file: { part: "nfs", name: "/srv/nfs/root (root file system)" } },
      ),
      S(
        "systemdNfs",
        "user",
        "systemd (PID 1)",
        "long",
        "user",
        mv("server", "ram", "/sbin/init over NFS"),
        "text",
        [...PIDS0, "PID 1 systemd"],
        { drop: ["initrd"], add: [R("pid1", "systemd (PID 1)", "user")] },
      ),
      LOGIN_TEXT(["PID 1 systemd", "systemd-udevd", "agetty"]),
    ]),
  },
  {
    id: "dual-boot",
    group: "sources",
    disk: {
      scheme: "GPT",
      parts: [
        GPT,
        {
          id: "esp",
          label: "EFI System Partition (FAT32, shared)",
          files: [
            "\\EFI\\ubuntu\\shimx64.efi",
            "\\EFI\\ubuntu\\grubx64.efi",
            "\\EFI\\Microsoft\\Boot\\bootmgfw.efi",
            "\\EFI\\Microsoft\\Boot\\BCD",
          ],
        },
        {
          id: "root",
          label: "Linux root (ext4)",
          files: ["/boot/grub/grub.cfg", "/boot/vmlinuz", "/boot/initrd.img"],
        },
        WIN_C,
      ],
    },
    steps: chain([
      ...(firmwareStart("Boot0001 = \\EFI\\ubuntu\\shimx64.efi") as Draft[]),
      S(
        "loadGrub",
        "loader",
        "UEFI boot manager",
        "long",
        "firmware",
        mv("ssd", "ram", "shimx64.efi + grubx64.efi"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\ubuntu\\grubx64.efi" },
          add: [R("grub", "shim + GRUB", "boot")],
        },
      ),
      S(
        "grubMenuDual",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("kbd", "cpu", "↓ Enter: Windows Boot Manager"),
        "grubDual",
        [],
        { file: { part: "root", name: "/boot/grub/grub.cfg" } },
      ),
      S(
        "chainload",
        "loader",
        "GRUB (chainloader)",
        "long",
        "firmware",
        mv("ssd", "ram", "bootmgfw.efi"),
        "logo",
        [],
        {
          file: { part: "esp", name: "\\EFI\\Microsoft\\Boot\\bootmgfw.efi" },
          add: [R("bootmgr", "bootmgfw.efi", "boot")],
        },
      ),
      S(
        "bcdDual",
        "loader",
        "Windows Boot Manager",
        "long",
        "firmware",
        mv("ssd", "ram", "BCD"),
        "logo",
        [],
        { file: { part: "esp", name: "\\EFI\\Microsoft\\Boot\\BCD" } },
      ),
      S(
        "winload",
        "loader",
        "winload.efi",
        "long",
        "firmware",
        mv("ssd", "ram", "ntoskrnl, hal, SYSTEM hive, boot drivers"),
        "spinner",
        [],
        {
          file: { part: "c", name: "ntoskrnl.exe, hal.dll" },
          add: [
            R("winload", "winload.efi", "boot"),
            R("nt", "ntoskrnl.exe + hal.dll", "kernel"),
            R("hive", "SYSTEM hive + boot drivers", "kernel"),
          ],
        },
      ),
      S(
        "exitBootWin",
        "kernel",
        "ntoskrnl.exe",
        "long",
        "kernel",
        mv("ram", "cpu", "jump to ntoskrnl"),
        "spinner",
        [],
        { drop: ["fwbs", "grub", "bootmgr", "winload"] },
      ),
      ...WINDOWS_TAIL,
    ]),
  },
  {
    id: "vm",
    group: "sources",
    hide: ["psu", "button", "tpm"],
    relabel: ["cpu", "ram", "flash", "pch", "ssd", "gpu", "kbd", "screen"],
    disk: {
      scheme: "GPT (inside disk.qcow2)",
      parts: [GPT, UBUNTU_ESP, LINUX_ROOT],
    },
    steps: chain([
      S("vmStart", "power", "—", "off", "none", undefined, "", []),
      S(
        "vmReset",
        "firmware",
        "OVMF SEC (from virtual flash)",
        "real",
        "firmware",
        mv("flash", "cpu", "fetch FFFFFFF0h"),
        "",
        [],
      ),
      S(
        "vmPei",
        "firmware",
        "OVMF PEI",
        "protected",
        "firmware",
        mv("pch", "cpu", "fw_cfg: RAM size"),
        "",
        [],
        { ramReady: true, add: [FW_RT] },
      ),
      S(
        "vmDxe",
        "firmware",
        "OVMF DXE drivers",
        "long",
        "firmware",
        mv("cpu", "ssd", "PCI scan: virtio-blk, virtio-net, virtio-gpu"),
        "tiano",
        [],
        { add: [FW_BS] },
      ),
      S(
        "bds",
        "firmware",
        "UEFI boot manager",
        "long",
        "firmware",
        mv("nvram", "cpu", "Boot0001 = \\EFI\\ubuntu\\shimx64.efi"),
        "tiano",
        [],
      ),
      S(
        "loadGrub",
        "loader",
        "UEFI boot manager",
        "long",
        "firmware",
        mv("ssd", "ram", "shimx64.efi + grubx64.efi"),
        "tiano",
        [],
        {
          file: { part: "esp", name: "\\EFI\\ubuntu\\grubx64.efi" },
          add: [R("grub", "shim + GRUB", "boot")],
        },
      ),
      S(
        "loadLinux",
        "loader",
        "GRUB",
        "long",
        "firmware",
        mv("ssd", "ram", "vmlinuz + initrd.img"),
        "grub",
        [],
        {
          file: { part: "root", name: "/boot/vmlinuz" },
          add: [KERNEL, INITRD],
        },
      ),
      EXIT_LINUX(["fwbs", "grub"]),
      START_KERNEL,
      S(
        "vmInitramfs",
        "user",
        "/init (initramfs)",
        "long",
        "user",
        mv("ssd", "ram", "virtio_blk: mount / (ext4)"),
        "text",
        [...PIDS0, "PID 1 /init"],
        { file: { part: "root", name: "/sbin/init → systemd" } },
      ),
      LINUX_TAIL[2],
      LOGIN_TEXT([
        "PID 1 systemd",
        "systemd-udevd",
        "qemu-guest-agent",
        "agetty",
      ]),
    ]),
  },
];

const ORDER: ScenarioId[] = [
  "uefi-linux",
  "uefi-sdboot",
  "bios-mbr",
  "uefi-windows",
  "bios-windows",
  "secure-boot",
  "secure-boot-fail",
  "usb",
  "pxe",
  "dual-boot",
  "vm",
];
export const BOOT_SCENARIOS: BootScenario[] = ORDER.map((id) =>
  [...BASE, ...MORE].find((s) => s.id === id)!,
);

Object.assign(INVOLVED, {
  loadSdboot: {
    hw: ["ssd", "cpu", "ram"],
    sw: [
      "UEFI boot manager",
      "systemd-bootx64.efi",
      "Secure Boot signature check (if enabled)",
    ],
  },
  sdbootMenu: {
    hw: ["ssd", "ram", "cpu", "gpu", "screen", "kbd"],
    sw: [
      "systemd-boot",
      "loader.conf",
      "loader/entries/*.conf (Boot Loader Specification)",
    ],
  },
  loadLinuxSd: {
    hw: ["ssd", "cpu", "ram"],
    sw: [
      "systemd-boot (reads files with the firmware’s FAT driver)",
      "vmlinuz-linux",
      "initramfs-linux.img",
    ],
  },
  mbrWin: {
    hw: ["ssd", "cpu", "ram"],
    sw: ["BIOS INT 13h", "Windows MBR boot code"],
  },
  vbr: {
    hw: ["ssd", "cpu", "ram"],
    sw: [
      "MBR code (reads the partition table, finds the active partition)",
      "volume boot record (NTFS boot sector)",
    ],
  },
  bootmgrBios: {
    hw: ["ssd", "cpu", "ram"],
    sw: ["volume boot record (reads NTFS)", "bootmgr"],
  },
  bcdBios: {
    hw: ["ssd", "cpu", "ram", "gpu", "screen"],
    sw: ["bootmgr", "BCD store"],
  },
  winloadBios: {
    hw: ["ssd", "cpu", "ram"],
    sw: [
      "winload.exe",
      "ntoskrnl.exe",
      "hal.dll",
      "SYSTEM registry hive",
      "boot-start drivers",
    ],
  },
  kernelWinBios: { hw: ["cpu", "ram"], sw: ["ntoskrnl.exe", "HAL"] },
  sbVerifyShim: {
    hw: ["ssd", "cpu", "ram", "flash", "tpm"],
    sw: [
      "UEFI image verification",
      "db (allowed keys and hashes)",
      "dbx (revoked)",
      "shimx64.efi",
      "TPM PCR 4 and PCR 7",
    ],
  },
  sbVerifyGrub: {
    hw: ["ssd", "cpu", "ram", "tpm"],
    sw: [
      "shim",
      "Ubuntu’s certificate built into shim",
      "MOK list (Machine Owner Keys)",
      "grubx64.efi",
    ],
  },
  sbVerifyKernel: {
    hw: ["ssd", "cpu", "ram", "tpm"],
    sw: [
      "GRUB",
      "shim verification protocol",
      "signed vmlinuz",
      "TPM PCR 8 and 9",
    ],
  },
  sbLockdown: {
    hw: ["cpu", "ram"],
    sw: [
      "Linux EFI stub",
      "ExitBootServices()",
      "kernel lockdown (integrity mode): signed modules only",
    ],
  },
  sbReject: {
    hw: ["ssd", "cpu", "ram", "flash", "gpu", "screen"],
    sw: ["UEFI image verification", "db / dbx", "EFI_SECURITY_VIOLATION"],
  },
  sbNext: {
    hw: ["ssd", "cpu", "ram", "flash", "tpm"],
    sw: [
      "UEFI boot manager (next BootOrder entry)",
      "shimx64.efi",
      "grubx64.efi",
    ],
  },
  dxeUsb: {
    hw: ["cpu", "pch", "usb", "gpu", "kbd", "flash"],
    sw: [
      "UEFI DXE drivers: xHCI USB controller, USB mass storage, FAT, GOP graphics",
    ],
  },
  bootMenu: {
    hw: ["kbd", "pch", "cpu", "gpu", "screen", "flash"],
    sw: ["UEFI one-time boot menu (F12 on many PCs)"],
  },
  loadUsbLoader: {
    hw: ["usb", "pch", "cpu", "ram"],
    sw: [
      "UEFI removable-media default path \\EFI\\BOOT\\BOOTX64.EFI",
      "shim",
      "GRUB",
    ],
  },
  grubMenuUsb: {
    hw: ["usb", "ram", "cpu", "gpu", "screen", "kbd"],
    sw: ["GRUB", "grub.cfg on the ISO 9660 file system"],
  },
  loadLinuxUsb: {
    hw: ["usb", "pch", "cpu", "ram"],
    sw: ["GRUB", "/casper/vmlinuz", "/casper/initrd"],
  },
  liveInitramfs: {
    hw: ["usb", "pch", "cpu", "ram"],
    sw: [
      "casper scripts in the initramfs",
      "squashfs (read-only, compressed)",
      "overlayfs with a tmpfs upper layer",
    ],
  },
  systemdLive: { hw: ["usb", "cpu", "ram"], sw: ["systemd (PID 1)"] },
  loginLive: {
    hw: ["cpu", "ram", "gpu", "screen", "kbd"],
    sw: ["GDM (automatic login)", "Ubuntu installer"],
  },
  dxeNet: {
    hw: ["cpu", "pch", "nic", "gpu", "flash"],
    sw: ["UEFI network stack: network card driver (SNP), IPv4, DHCP, TFTP"],
  },
  pxeDhcp: {
    hw: ["nic", "server", "pch", "cpu", "ram"],
    sw: ["UEFI PXE client", "DHCP (options 66 next-server and 67 boot file)"],
  },
  pxeTftp: {
    hw: ["nic", "server", "pch", "cpu", "ram"],
    sw: ["TFTP client", "grubnetx64.efi"],
  },
  grubNet: {
    hw: ["nic", "server", "ram", "cpu", "gpu", "screen"],
    sw: ["GRUB with network drivers (efinet)", "grub.cfg over TFTP"],
  },
  loadLinuxNet: {
    hw: ["nic", "server", "pch", "cpu", "ram"],
    sw: ["GRUB", "vmlinuz and initrd.img over TFTP"],
  },
  nfsRoot: {
    hw: ["nic", "server", "pch", "cpu", "ram"],
    sw: [
      "initramfs network scripts (DHCP)",
      "NFS client",
      "kernel network driver",
    ],
  },
  systemdNfs: {
    hw: ["nic", "server", "cpu", "ram"],
    sw: ["systemd (PID 1) from the NFS root"],
  },
  grubMenuDual: {
    hw: ["kbd", "pch", "cpu", "ram", "gpu", "screen"],
    sw: ["GRUB", "grub.cfg (os-prober added the Windows entry)"],
  },
  chainload: {
    hw: ["ssd", "cpu", "ram"],
    sw: [
      "GRUB chainloader command",
      "UEFI LoadImage() and StartImage()",
      "bootmgfw.efi",
    ],
  },
  bcdDual: {
    hw: ["ssd", "cpu", "ram"],
    sw: ["Windows Boot Manager", "BCD store"],
  },
  vmStart: {
    hw: ["cpu", "ram", "flash"],
    sw: [
      "QEMU (host process)",
      "KVM (host kernel module): creates the vCPU",
      "OVMF firmware image mapped as virtual flash",
    ],
  },
  vmReset: {
    hw: ["flash", "cpu"],
    sw: [
      "OVMF SEC",
      "KVM runs guest code directly on the host CPU (VT-x / AMD-V)",
    ],
  },
  vmPei: {
    hw: ["pch", "cpu", "ram"],
    sw: ["OVMF PEI", "QEMU fw_cfg interface (RAM size, boot order)"],
  },
  vmDxe: {
    hw: ["cpu", "pch", "ssd", "gpu", "kbd", "flash"],
    sw: ["OVMF DXE drivers: virtio-blk, virtio-net, virtio-gpu, USB keyboard"],
  },
  vmInitramfs: {
    hw: ["cpu", "ram", "ssd"],
    sw: [
      "/init in the initramfs",
      "virtio_blk and ext4 modules",
      "switch_root",
    ],
  },
});

// ---------------------------------------------------------------------------
// Boot failures: break one step of a path and see what happens next
// ---------------------------------------------------------------------------

export interface Failure {
  id: string;
  scenario: ScenarioId;
  /** The step that fails. */
  at: string;
  /** The hardware part involved. */
  part: Loc;
  /** Fatal: the boot stops at the next step. Non-fatal: the boot recovers and continues. */
  fatal: boolean;
  /** What appears on the screen when it fails. */
  message: string;
  /** What runs next, and what the screen shows then. */
  nextRun: string;
  nextPriv?: Priv;
  nextScreen: string;
  /** The load in this step still happened (only the follow-up is affected). */
  loaded?: boolean;
  /** The file that is missing or damaged. */
  missing?: { part: string; name: string };
}

export const FAILURES: Failure[] = [
  {
    id: "noBootDevice",
    scenario: "uefi-linux",
    at: "loadGrub",
    part: "ssd",
    fatal: true,
    message: "Boot0001 ubuntu: Not Found\nNo bootable device found.",
    nextRun: "UEFI firmware setup",
    nextScreen: "No bootable device found.\nPress F2 to enter Setup.",
  },
  {
    id: "missingEfiEntry",
    scenario: "uefi-linux",
    at: "bds",
    part: "flash",
    fatal: false,
    message: "BootOrder is empty (the ubuntu entry is gone).",
    nextRun: "UEFI boot manager → \\EFI\\BOOT\\BOOTX64.EFI",
    nextScreen: "Booting the fallback path\n\\EFI\\BOOT\\BOOTX64.EFI",
  },
  {
    id: "missingEsp",
    scenario: "uefi-linux",
    at: "loadGrub",
    part: "ssd",
    fatal: true,
    message: "No EFI System Partition on the disk.",
    nextRun: "UEFI firmware setup",
    nextScreen: "No bootable device found.\nPress F2 to enter Setup.",
  },
  {
    id: "corruptGpt",
    scenario: "uefi-linux",
    at: "loadGrub",
    part: "ssd",
    fatal: false,
    loaded: true,
    message: "Primary GPT header CRC32 mismatch (LBA 1).",
    nextRun: "UEFI boot manager (backup GPT)",
    nextScreen: "GPT: using the backup header\nat the last sector of the disk",
  },
  {
    id: "missingBootloader",
    missing: { part: "esp", name: "\\EFI\\ubuntu\\grubx64.efi" },
    scenario: "uefi-linux",
    at: "loadGrub",
    part: "ssd",
    fatal: true,
    message:
      "Failed to open \\EFI\\ubuntu\\grubx64.efi - Not Found\nFailed to load image \\EFI\\ubuntu\\grubx64.efi: Not Found\nstart_image() returned Not Found",
    nextRun: "UEFI firmware setup",
    nextScreen: "No bootable device found.\nPress F2 to enter Setup.",
  },
  {
    id: "corruptGrubCfg",
    missing: { part: "root", name: "/boot/grub/grub.cfg" },
    scenario: "uefi-linux",
    at: "grubMenu",
    part: "ssd",
    fatal: true,
    message: "error: file `/boot/grub/grub.cfg' not found.",
    nextRun: "GRUB command line",
    nextPriv: "firmware",
    nextScreen:
      "GNU GRUB  version 2.12\nMinimal BASH-like line editing is supported.\ngrub> _",
  },
  {
    id: "missingKernel",
    missing: { part: "root", name: "/boot/vmlinuz" },
    scenario: "uefi-linux",
    at: "loadLinux",
    part: "ssd",
    fatal: true,
    message:
      "error: file `/boot/vmlinuz' not found.\nerror: you need to load the kernel first.\nPress any key to continue...",
    nextRun: "GRUB menu",
    nextPriv: "firmware",
    nextScreen: "GRUB\n▶ Ubuntu\n  Advanced options (older kernels)",
  },
  {
    id: "missingInitramfs",
    missing: { part: "root", name: "/boot/initrd.img" },
    scenario: "uefi-linux",
    at: "loadLinux",
    part: "ssd",
    fatal: true,
    loaded: true,
    message: "error: file `/boot/initrd.img' not found.",
    nextRun: "Linux kernel (no initramfs)",
    nextPriv: "kernel",
    nextScreen:
      "Kernel panic - not syncing: VFS: Unable to mount\nroot fs on unknown-block(0,0)",
  },
  {
    id: "rootNotFound",
    scenario: "uefi-linux",
    at: "initramfs",
    part: "ssd",
    fatal: true,
    message:
      "Gave up waiting for root file system device.\nALERT! UUID=3f9c…e21a does not exist. Dropping to a shell!",
    nextRun: "BusyBox shell (initramfs)",
    nextScreen: "BusyBox v1.36 built-in shell (ash)\n(initramfs) _",
  },
  {
    id: "driverFail",
    scenario: "uefi-linux",
    at: "initramfs",
    part: "ssd",
    fatal: true,
    message: "ALERT! /dev/nvme0n1p2 does not exist. Dropping to a shell!",
    nextRun: "BusyBox shell (initramfs)",
    nextScreen:
      "(initramfs) ls /dev/nvme*\nls: /dev/nvme*: No such file or directory",
  },
  {
    id: "fsCorruption",
    scenario: "uefi-linux",
    at: "initramfs",
    part: "ssd",
    fatal: true,
    message:
      "/dev/nvme0n1p2 contains a file system with errors, check forced.\nUNEXPECTED INCONSISTENCY; RUN fsck MANUALLY.",
    nextRun: "BusyBox shell (initramfs)",
    nextScreen: "fsck exited with status code 4\n(initramfs) _",
  },
  {
    id: "kernelPanic",
    missing: { part: "root", name: "/sbin/init → systemd" },
    scenario: "uefi-linux",
    at: "systemd",
    part: "cpu",
    fatal: true,
    message: "Run /sbin/init as init process … failed (error -2)",
    nextRun: "Linux kernel (panic)",
    nextPriv: "kernel",
    nextScreen:
      "Kernel panic - not syncing: No working init found.\nTry passing init= option to kernel.",
  },
  {
    id: "serviceFail",
    scenario: "uefi-linux",
    at: "units",
    part: "cpu",
    fatal: false,
    loaded: true,
    message:
      "[FAILED] Failed to start NetworkManager.service - Network Manager.",
    nextRun: "systemd (continues with the other units)",
    nextScreen: "See 'systemctl status NetworkManager.service'\nfor details.",
  },
  {
    id: "corruptMbr",
    scenario: "bios-mbr",
    at: "mbr",
    part: "ssd",
    fatal: true,
    message: "Sector 0 does not end with 55AA.",
    nextRun: "BIOS",
    nextScreen:
      "Reboot and Select proper Boot device\nor Insert Boot Media in selected Boot device\nand press a key_",
  },
  {
    id: "invalidSignature",
    scenario: "secure-boot",
    at: "sbVerifyGrub",
    part: "ssd",
    fatal: true,
    message: "Verification failed: (0x1A) Security Violation",
    nextRun: "shim (MOK manager offered)",
    nextScreen:
      "Failed to boot both default and fallback entries.\nPress any key to enter MOK management.",
  },
  {
    id: "bcdError",
    missing: { part: "esp", name: "\\EFI\\Microsoft\\Boot\\BCD" },
    scenario: "uefi-windows",
    at: "bootmgr",
    part: "ssd",
    fatal: true,
    message: "File: \\EFI\\Microsoft\\Boot\\BCD\nError code: 0xc000000f",
    nextRun: "Windows Boot Manager (recovery screen)",
    nextScreen:
      "Recovery\nYour PC/Device needs to be repaired.\nPress Enter to try again, F8 for Startup Settings",
  },
  {
    id: "winBootFail",
    scenario: "uefi-windows",
    at: "ntInit",
    part: "ssd",
    fatal: true,
    message:
      "Your PC ran into a problem and needs to restart.\nStop code: INACCESSIBLE BOOT DEVICE",
    nextRun: "Windows Recovery Environment (WinRE)",
    nextScreen: "Preparing Automatic Repair\nDiagnosing your PC",
  },
  {
    id: "bootmgrMissing",
    missing: { part: "sysres", name: "\\bootmgr" },
    scenario: "bios-windows",
    at: "bootmgrBios",
    part: "ssd",
    fatal: true,
    message: "BOOTMGR is missing\nPress Ctrl+Alt+Del to restart",
    nextRun: "volume boot record (halted)",
    nextScreen: "BOOTMGR is missing\nPress Ctrl+Alt+Del to restart",
  },
];

/** The steps of a path with one failure introduced. */
export function withFailure(sc: BootScenario, f: Failure): BootStep[] {
  const i = sc.steps.findIndex((s) => s.key === f.at);
  const base = sc.steps[i];
  const prevRam = i > 0 ? sc.steps[i - 1].ram : null;
  const failStep: BootStep = {
    ...base,
    key: `fail.${f.id}`,
    baseKey: base.key,
    fail: true,
    ram: f.loaded ? base.ram : prevRam,
    move: base.move
      ? { ...base.move, label: `${f.loaded ? "" : "✗ "}${base.move.label}` }
      : undefined,
    screenText: f.message,
    measure: undefined,
    file: f.missing ? { ...f.missing, missing: true } : base.file,
  };
  const next: BootStep = {
    ...failStep,
    key: `next.${f.id}`,
    fail: f.fatal,
    run: f.nextRun,
    priv: f.nextPriv ?? (base.priv === "user" ? "user" : base.priv),
    move: { from: "cpu", to: "screen", label: f.fatal ? "error" : "continue" },
    file: undefined,
    screenText: f.nextScreen,
  };
  return f.fatal
    ? [...sc.steps.slice(0, i), failStep, next]
    : [...sc.steps.slice(0, i), failStep, next, ...sc.steps.slice(i + 1)];
}

/** Hardware and software used by a step, also for failure steps. */
export function involvedOf(
  step: BootStep,
  failure?: Failure,
): { hw: Loc[]; sw: string[] } {
  if (step.key.startsWith("next.") && failure)
    return { hw: [failure.part, "cpu", "gpu", "screen"], sw: [step.run] };
  return (
    INVOLVED[step.key] ?? INVOLVED[step.baseKey ?? ""] ?? { hw: [], sw: [] }
  );
}
