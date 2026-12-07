import { collect } from './build';
import type { Lesson } from '../lesson.types';

/** Module 1, Introduction. Simple English; every topic says what its lab shows. */
export const m01 = collect(<Lesson[]>[
  {
    "topicId": "m01-booting",
    "intro": "Booting is everything that happens between pressing the power button and seeing the login screen. Hardware wakes up, the firmware checks and prepares the machine, a boot loader finds the operating system, and the kernel starts the rest of the system.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of opening a shop in the morning. The caretaker switches on the power and checks the building (firmware). The manager opens the safe and takes out the plan for the day (boot loader). Then the staff arrive and each starts their own job (kernel and services). Only then is the shop open for customers (login screen).",
          "A computer cannot simply “start Windows” or “start Linux”, because right after power-on there is nothing in RAM and no program knows how to read a file system. Each stage prepares just enough for the next one."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "There are four big stages. **Firmware** (UEFI or BIOS) runs from a flash chip, sets up the memory and finds devices. The **boot loader** (GRUB, systemd-boot or the Windows Boot Manager) is read from the disk and loads the kernel. The **kernel** sets up memory management, interrupts, the scheduler and drivers. Finally the first user process (**systemd** on Linux, **smss.exe** on Windows) starts the services and the login screen.",
          "Each stage loads the next one into RAM and jumps to it, so control is handed along a chain."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "A modern PC with Ubuntu boots like this.",
          "**Firmware, about 4.6 s:** the CPU starts at the reset vector in the flash, the firmware trains the RAM, finds the NVMe SSD and reads the boot entry from NVRAM.",
          "**Boot loader, about 0.9 s:** shim and GRUB are loaded from the EFI System Partition; GRUB loads the kernel and the initramfs.",
          "**Kernel, about 0.9 s:** the kernel sets up its page tables, interrupts and scheduler.",
          "**User space, about 6.4 s:** the initramfs mounts the real disk, systemd starts the services, and the login screen appears."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, systemd-analyze prints exactly these four times (firmware, loader, kernel, userspace), and journalctl -b shows the messages of the current boot. On **Windows**, the Event Viewer’s Diagnostics-Performance log records boot times, and the Windows Performance Recorder can trace a boot."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Boot Process** lab with the UEFI + Linux path. Press Play and watch each part of the motherboard light up as it is used, the RAM fill up, and the files being read on the disk."
        ]
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Introduction to computer booting.** The lab has eleven complete boot paths. Each one has its own steps, its own disk layout and its own files, so you can compare how BIOS, UEFI, Linux and Windows really differ."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux",
        "label": "Open the UEFI + Linux boot"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Power-on and CPU reset.** The power supply waits until its voltages are stable, then sends “power good”. The chipset releases the CPU from reset. The CPU starts in 16-bit real mode and fetches its first instruction from FFFFFFF0h, the reset vector, which the chipset maps to the top of the flash chip. Watch CS:IP = F000:FFF0 in the CPU registers."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=2&pick=cpu",
        "label": "See the CPU reset"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Motherboard and firmware architecture.** The SPI flash holds the firmware and the NVRAM boot variables. The chipset (PCH) connects it, the TPM, USB and the power logic to the CPU. The CPU’s own memory controller drives the RAM, and its PCIe lanes reach the SSD and the graphics card. Click any part in the lab to read what it does and how it is wired."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=1&pick=pch",
        "label": "Inspect the chipset"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Memory during boot.** RAM is useless until the firmware trains the memory controller. Then the firmware, the boot loader, the kernel and the initramfs each occupy their own region. Real-mode code uses fixed addresses such as 0x7C00; later the kernel turns on paging and uses virtual addresses. The Memory map tab lists every region with its address at each step."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=8&view=memory",
        "label": "Open the memory map"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Hardware and driver initialisation.** Two sets of drivers take part. The firmware has its own small drivers (UEFI DXE drivers or the BIOS and option ROMs) only to reach the boot device, the screen and the keyboard. After the boot loader, the kernel loads its own full drivers and forgets the firmware ones (ExitBootServices on UEFI)."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=4",
        "label": "See the firmware find devices"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Network and USB boot.** A USB stick has no boot entry, so UEFI runs the fixed path \\EFI\\BOOT\\BOOTX64.EFI from it. A diskless PC can boot from the network: the network card’s firmware driver asks DHCP for an address and a file name, downloads the boot loader by TFTP, and the root file system comes over NFS."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=usb",
        "label": "Boot from a USB stick"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=pxe",
        "label": "Boot from the network (PXE)"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Dual boot and multi-boot.** Several operating systems can share one disk and one EFI System Partition. GRUB lists them all; for Windows it does not load Windows itself but chainloads the Windows Boot Manager, which then boots Windows normally."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=dual-boot",
        "label": "Watch GRUB start Windows"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Boot failures and recovery.** Pick a failure in the lab, such as a missing kernel, a wrong root UUID or a damaged BCD, and see at which stage the boot stops, which component reports it, the real message on the screen, what happens next, and how to repair it."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&fail=rootNotFound",
        "label": "Break the root file system"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-windows&fail=bcdError",
        "label": "Break the Windows BCD"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Virtual machine booting.** A virtual machine boots through the same stages, but every part is emulated: QEMU provides the board and devices, KVM runs the guest’s instructions on the real CPU, and OVMF is the UEFI firmware. There is no memory training and no power button."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=vm",
        "label": "Boot a virtual machine"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Advanced boot concepts.** **Kernel command line:** options such as root=, ro, quiet or init= change how the kernel starts; see them in the Config files tab. **Chainloading:** one boot loader starts another. **Hibernation resume:** the kernel finds a saved memory image in swap (resume=) and restores it instead of booting fresh. **Windows Fast Startup:** at shutdown Windows hibernates its kernel session, so the next start skips most kernel initialisation. **Watchdogs:** a hardware timer resets the machine if the system hangs during boot. **Firmware updates and recovery:** the flash is rewritten (capsule updates on UEFI); boards often keep a backup copy to recover from a failed update. **Containers:** starting a container does not boot anything; it is a process on an already-running kernel, so it starts in milliseconds."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=9&view=config",
        "label": "See the kernel command line"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&view=timeline",
        "label": "See the boot timeline"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Complete end-to-end case studies.** Run a whole path from power button to login and follow one thing at a time: the CPU mode bits, the RAM contents, the files read, or the processes that exist."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux",
        "label": "Ubuntu from power-on to login"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-windows",
        "label": "Windows from power-on to sign-in"
      }
    ],
    "summary": [
      "Booting hands control along a chain: firmware → boot loader → kernel → first process → services → login."
    ]
  },
  {
    "topicId": "m01-bios-uefi",
    "intro": "BIOS and UEFI are the two kinds of firmware that start a PC. BIOS is the original 1980s design; UEFI replaced it on almost all PCs sold since about 2012. Both live in the flash chip on the motherboard and run before any operating system.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of two hotel receptions. The old one (BIOS) has a fixed routine: it always takes the first page of the guest book and does whatever it says. The new one (UEFI) keeps a proper list of guests and rooms, can read files, and checks everyone’s ID before letting them in (Secure Boot)."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "**BIOS** runs in 16-bit real mode, tests the hardware (POST), then reads sector 0 of the boot disk, the 512-byte MBR, to address 0x7C00 and jumps to it. It knows nothing about files or partitions. **UEFI** runs in 32-bit and 64-bit mode in phases (SEC, PEI, DXE, BDS), has drivers for disks, file systems and the network, keeps named boot entries in NVRAM, and starts a boot loader file (an .efi program) from the FAT-formatted EFI System Partition on a GPT disk."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "The same disk booted both ways.",
          "**BIOS:** sector 0 → 446 bytes of boot code at 0x7C00 → GRUB core.img from the sectors after the MBR → GRUB reads its files.",
          "**UEFI:** NVRAM entry Boot0001 → GPT header at LBA 1 → EFI System Partition → \\EFI\\ubuntu\\shimx64.efi is loaded and checked → GRUB.",
          "The UEFI way is longer to describe but simpler in practice: no hidden code in fixed sectors, just files."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "Most PCs today are UEFI only; Windows 11 requires UEFI with Secure Boot capability and a TPM 2.0. Some still offer a Compatibility Support Module (CSM) that imitates a BIOS. On **Linux**, the folder /sys/firmware/efi exists only when the system booted in UEFI mode; on **Windows**, msinfo32 shows “BIOS Mode: UEFI” or “Legacy”."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Legacy BIOS + MBR** path. Compare it with **UEFI + GPT + Linux**, and open the Disk layout tab in both."
        ]
      },
      {
        "kind": "text",
        "paragraphs": [
          "**BIOS and POST.** POST (Power-On Self-Test) sets up the memory controller, tests RAM, finds the keyboard, graphics and disks, copies the BIOS into RAM and builds the interrupt vector table at address 0. Programs then call BIOS services with software interrupts: INT 10h for the screen, INT 13h for disks, INT 16h for the keyboard."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=bios-mbr&step=3",
        "label": "Run the BIOS POST"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**UEFI architecture.** **SEC** starts from the reset vector and uses the CPU cache as temporary RAM. **PEI** initialises the memory. **DXE** loads drivers and finds devices. **BDS** (boot device selection) reads BootOrder and starts a boot loader. **Runtime services** (clock, variables) stay in memory even after the OS takes over; **boot services** disappear at ExitBootServices."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=2",
        "label": "Follow SEC, PEI, DXE and BDS"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**MBR and GPT.** The **MBR** is one 512-byte sector: 446 bytes of code, four 16-byte partition entries and the 55 AA signature. Its 32-bit sector numbers limit disks to 2 TiB and it allows only four primary partitions. **GPT** keeps a protective MBR in sector 0, a header at LBA 1 with CRC32 checksums, 128 partition entries identified by GUIDs, and a backup copy at the end of the disk."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=bios-mbr&step=4&view=disk",
        "label": "See the MBR bytes"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=6&view=disk",
        "label": "See the GPT structures"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Boot devices and storage layout.** The firmware can boot from an NVMe or SATA SSD, a hard disk, a USB stick, an optical disc or the network. The boot order decides which one is tried first; a one-time boot menu (often F12) overrides it once. Each device must hold what that firmware expects: an MBR with boot code for BIOS, or an EFI System Partition with an .efi loader for UEFI."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=usb&step=5",
        "label": "Pick the USB stick from the boot menu"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Secure Boot and trusted boot.** **Secure Boot** stops unsigned code from running: the firmware checks every boot loader against the db (allowed) and dbx (revoked) lists, which are controlled by the KEK and PK keys. **Measured boot** does not stop anything; it records a hash of every stage into the TPM’s PCR registers, so a disk key sealed to those values is only released if nothing changed."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=secure-boot",
        "label": "Follow the chain of trust"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=secure-boot-fail",
        "label": "See an unsigned loader rejected"
      }
    ],
    "summary": [
      "BIOS jumps to the MBR’s 512-byte code; UEFI starts a signed .efi file from the EFI System Partition named in NVRAM."
    ]
  },
  {
    "topicId": "m01-bootloaders",
    "intro": "A boot loader is the program that the firmware starts and whose job is to load the operating-system kernel into RAM, give it its settings, and jump to it. Examples are GRUB, systemd-boot and the Windows Boot Manager.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a theatre stage manager. The building opens the doors (firmware), but the stage manager knows which play is on tonight, brings out the right set and actors (kernel and initramfs), tells them their cues (boot parameters), and then steps aside for the show."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "A boot loader: finds its configuration (grub.cfg, loader entries or the BCD); shows a menu if there is a choice; reads the kernel and the initial RAM disk from the disk into memory; passes the kernel command line (Linux) or the loader parameters (Windows); and transfers control to the kernel. After that it is gone.",
          "A boot loader is not a kernel: it runs before the operating system, has no processes, no scheduler and only the drivers it needs to read the disk."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "GRUB starts Ubuntu.",
          "**Find the configuration:** GRUB reads /boot/grub/grub.cfg from the ext4 partition.",
          "**Menu:** it shows Ubuntu, Advanced options and any other systems.",
          "**Load:** it copies /boot/vmlinuz and /boot/initrd.img into RAM.",
          "**Hand over:** it passes root=UUID=… ro quiet splash and jumps to the kernel."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, GRUB is configured in /etc/default/grub and installed with grub-install; update-grub regenerates grub.cfg. systemd-boot is managed with bootctl. On **Windows**, bcdedit and bcdboot manage the BCD and the boot files; msconfig’s Boot tab shows the entries."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the GRUB menu step with the **Config files** tab, where grub.cfg is outlined while GRUB uses it."
        ]
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Bootloader fundamentals.** Boot loaders work in **stages** when the first stage is too small: on BIOS, 446 bytes of MBR code load a second stage that can read file systems. They keep **boot entries** (one per kernel or OS), pass **boot parameters**, offer **recovery entries** (for example Ubuntu’s recovery mode or Windows Recovery), and are **installed** by writing their files to the disk and registering a firmware boot entry."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=bios-mbr&step=5",
        "label": "See a two-stage BIOS boot loader"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-sdboot&step=7&view=config",
        "label": "See systemd-boot’s entry files"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**GRUB architecture.** In BIOS mode GRUB has three parts: **boot.img** (446 bytes in the MBR), **core.img** (in the sectors after the MBR, with the disk and file-system drivers) and **modules and grub.cfg** in /boot/grub. In UEFI mode it is one file, grubx64.efi, usually started by shim for Secure Boot. GRUB can read ext4, Btrfs, LVM and more, chainload other loaders, and offers a command line when its configuration is missing."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=8&view=config",
        "label": "Watch GRUB load the kernel"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&fail=corruptGrubCfg",
        "label": "Break grub.cfg and use the GRUB prompt"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Windows Boot Manager.** On UEFI the firmware starts \\EFI\\Microsoft\\Boot\\bootmgfw.efi, which reads the BCD store and starts winload.efi. On BIOS, the active partition’s boot sector loads \\bootmgr, which reads \\Boot\\BCD and starts winload.exe. winload loads ntoskrnl.exe, hal.dll, the SYSTEM registry hive and the boot-start drivers before jumping to the kernel."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-windows&step=6&view=config",
        "label": "Windows Boot Manager on UEFI"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=bios-windows&step=6",
        "label": "Windows Boot Manager on BIOS"
      }
    ],
    "summary": [
      "A boot loader finds the kernel, loads it with its settings into RAM, and hands control to it."
    ]
  },
  {
    "topicId": "m01-kernel-init",
    "intro": "Kernel initialisation is the work the kernel does after the boot loader jumps to it and before the first user program runs: taking over memory, interrupts, timers, processors and devices, and then starting the first process.",
    "blocks": [
      {
        "kind": "text",
        "heading": "topic.sections.why",
        "paragraphs": [
          "Think of a new manager arriving at a factory. Before any work starts, they set up the offices (memory), the alarm system (interrupts), the clock-in machine (timer), assign the team leaders (CPU cores) and connect the machines (drivers). Only then do they call in the first worker, who brings in everyone else."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.how",
        "paragraphs": [
          "The kernel (Linux shown) first takes the final memory map from the firmware and leaves the firmware’s boot services behind. start_kernel() then sets up the memory manager and its own page tables, the interrupt descriptor table and the interrupt controllers, the timer, the scheduler and the other CPU cores. It starts kernel threads (PID 2, kthreadd), unpacks the initramfs and runs its /init as PID 1, the first user-mode process. The initramfs mounts the real root file system and hands over to /sbin/init, which is systemd."
        ]
      },
      {
        "kind": "text",
        "heading": "topic.sections.example",
        "paragraphs": [
          "Ubuntu, from the jump into the kernel to the login screen.",
          "**Kernel takes over:** the EFI stub calls ExitBootServices(); now the kernel owns the machine in ring 0.",
          "**start_kernel():** page tables, IDT, APIC timer, scheduler and SMP start of the other cores; PID 0 and PID 2 exist.",
          "**initramfs:** /init loads the NVMe and ext4 drivers, mounts the root partition and switches to it.",
          "**systemd:** PID 1 starts the services in parallel, then the display manager shows the login screen."
        ]
      },
      {
        "kind": "callout",
        "tone": "note",
        "title": "In real systems",
        "paragraphs": [
          "On **Linux**, dmesg shows the kernel’s own messages from the very first line, and /proc/cmdline shows the parameters it was started with. On **Windows**, ntoskrnl initialises in phase 0 and phase 1, the System process (PID 4) holds the kernel threads, and smss.exe is the first user-mode process."
        ]
      },
      {
        "kind": "callout",
        "tone": "example",
        "title": "In the lab",
        "paragraphs": [
          "The link opens the **Kernel initialisation** step. Watch the CPU registers (paging and long mode on), the RAM gain the kernel’s page tables, and the processes PID 0 and PID 2 appear."
        ]
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Linux boot process.** Firmware → shim and GRUB (or systemd-boot) → kernel with initramfs → systemd → targets → display manager → user session. Every step in the lab shows which files are read, which hardware is used and which software is running."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux",
        "label": "Run the whole Linux boot"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Windows boot process.** Firmware → Windows Boot Manager (BCD) → winload → ntoskrnl and the HAL with the boot-start drivers → smss.exe → csrss.exe and wininit.exe (which starts services.exe, the Service Control Manager, and lsass.exe) → winlogon.exe and LogonUI → userinit and explorer.exe after you sign in."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-windows",
        "label": "Run the whole Windows boot"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=bios-windows",
        "label": "Windows in BIOS mode"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**Kernel loading and initialisation.** The boot loader puts the compressed kernel in RAM (on Linux usually at 16 MiB, moved by KASLR); the kernel decompresses itself, builds its page tables and switches to its virtual addresses, where the kernel text sits at 0xFFFFFFFF81000000. Open the Memory map tab and switch between physical and virtual addresses."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=10&view=memory",
        "label": "See the kernel in memory"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**initramfs and the root file system.** The initramfs is a small file system in RAM with just the drivers and tools needed to reach the real disk: storage drivers, file systems, maybe decryption or network. It finds the root partition named by root= on the command line, mounts it and switches to it. If the driver or the partition is missing, the boot stops in the initramfs shell."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=11",
        "label": "See the root being mounted"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&fail=driverFail",
        "label": "Remove the disk driver"
      },
      {
        "kind": "text",
        "paragraphs": [
          "**systemd and user-space initialisation.** systemd is PID 1. It reads unit files and starts services in parallel according to their dependencies, grouped into targets: sysinit.target, basic.target, multi-user.target and graphical.target (the default on a desktop). It mounts the file systems in /etc/fstab and finally starts the display manager. A failed non-critical service does not stop the boot."
        ]
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&step=13&view=config",
        "label": "See the targets and services"
      },
      {
        "kind": "lab",
        "labId": "boot",
        "query": "scenario=uefi-linux&fail=serviceFail",
        "label": "Let a service fail"
      }
    ],
    "summary": [
      "The kernel sets up memory, interrupts, timer, scheduler and drivers, then starts the first user process."
    ]
  },
]);
