import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m01');

export const module01: CurriculumModule = {
  id: 'm01',
  number: 1,
  title: 'Introduction to Operating Systems',
  summary: 'What an operating system is, what it does, how it is structured, and how a computer goes from power-on to a running kernel.',
  color: 'neutral',
  topics: [
    t('what-is-os', 'What is an Operating System?', 'The OS as resource manager and as an extended machine between programs and hardware.', 'Define an operating system from both the resource-manager and extended-machine viewpoints.', { visualizations: ['architecture'] }),
    t('why-os', 'Why Do We Need an OS?', 'Problems a computer without an OS would have: sharing, protection, abstraction.', 'Explain the problems of sharing, protection and hardware abstraction that an OS solves.', { prerequisites: ['m01-what-is-os'], visualizations: ['comparison'] }),
    t('history', 'History and Evolution of Operating Systems', 'From serial processing and batch monitors to time-sharing, personal and mobile systems.', 'Trace the major milestones in OS history and the problem each one solved.', { visualizations: ['timeline'] }),
    t('generations', 'Generations of Operating Systems', 'OS development aligned with hardware generations: vacuum tubes, transistors, ICs, microprocessors.', 'Relate each OS generation to the hardware technology of its time.', { prerequisites: ['m01-history'], visualizations: ['timeline'] }),
    t('types', 'Types of Operating Systems', 'Classification of operating systems by how they process work and where they run.', 'Compare OS types by goal, workload, response requirement and typical examples.', {
      prerequisites: ['m01-what-is-os'],
      visualizations: ['comparison', 'table'],
      subtopics: ['Batch OS', 'Multiprogramming OS', 'Multitasking OS', 'Time-sharing OS', 'Multiprocessing OS', 'Distributed OS', 'Network OS', 'Real-time OS', 'Embedded OS', 'Mobile OS', 'Desktop OS', 'Server OS'],
    }),
    t('objectives', 'Operating System Objectives', 'Convenience, efficiency and ability to evolve.', 'State the three classic design objectives of an operating system and the tensions between them.', { prerequisites: ['m01-what-is-os'] }),
    t('functions', 'Operating System Functions', 'Process, memory, file, I/O, security and network management.', 'List the core management functions of an OS and the resource each one manages.', { prerequisites: ['m01-what-is-os'], visualizations: ['architecture'] }),
    t('services', 'Operating System Services', 'Services offered to users and programs: UI, execution, I/O, file systems, communication, error detection, accounting, protection.', 'Classify OS services as user-helping or system-efficiency services.', { prerequisites: ['m01-functions'], visualizations: ['architecture'] }),
    t('components', 'OS Components', 'The kernel subsystems and supporting programs that together form an OS.', 'Identify the main OS components and how they interact.', { prerequisites: ['m01-functions'], visualizations: ['architecture'] }),
    t('user-interface', 'User Interface and Command Interpreter', 'CLI, GUI and touch interfaces; how a shell parses and executes a command.', 'Explain how a command interpreter turns a typed command into process creation.', { prerequisites: ['m01-services'], visualizations: ['flowchart'] }),
    t('kernel-shell', 'Kernel and Shell', 'The privileged core of the OS versus the user-level program that talks to the user.', 'Distinguish the kernel from the shell and explain why the shell runs in user mode.', { prerequisites: ['m01-user-interface'], visualizations: ['architecture'] }),
    t('system-calls', 'System Calls', 'The programmatic interface through which programs request kernel services.', 'Trace a system call from a library wrapper through the trap into the kernel and back.', { labId: 'cpu-architecture', prerequisites: ['m01-user-kernel-mode'], visualizations: ['flowchart', 'step-algorithm'] }),
    t('system-programs', 'System Programs', 'Utilities shipped with the OS: file management, status, editors, compilers, loaders, communication.', 'Classify system programs and distinguish them from the kernel.', { prerequisites: ['m01-components'] }),
    t('structures', 'Operating System Structures', 'How the kernel’s code is organised and what that means for performance, reliability and extensibility.', 'Compare OS structures by performance, reliability, security and ease of extension.', {
      prerequisites: ['m01-components'],
      visualizations: ['architecture', 'comparison'],
      subtopics: ['Monolithic', 'Layered', 'Microkernel', 'Modular', 'Hybrid', 'Exokernel'],
    }),
    t('user-kernel-mode', 'User Mode and Kernel Mode', 'The hardware mode bit and why privileged instructions are restricted to kernel mode.', 'Explain dual-mode operation and list events that switch between modes.', { labId: 'cpu-architecture', visualizations: ['architecture', 'state-diagram'] }),
    t('interrupts', 'Interrupts, Traps and Exceptions', 'Asynchronous hardware interrupts versus synchronous traps and faults.', 'Distinguish interrupts, traps and exceptions and trace interrupt handling via the vector table.', { labId: 'cpu-architecture', prerequisites: ['m01-user-kernel-mode'], visualizations: ['flowchart', 'step-algorithm'] }),
    t('booting', 'Booting Process', 'The sequence from power-on to a running kernel and first user process.', 'Order the stages of booting and state what each stage hands to the next.', { subtopics: ['Introduction to computer booting', 'Power-on and CPU reset', 'Motherboard and firmware architecture', 'Memory during boot', 'Hardware and driver initialisation', 'Network and USB boot', 'Dual boot and multi-boot', 'Boot failures and recovery', 'Virtual machine booting', 'Advanced boot concepts', 'End-to-end boot case studies'], labId: 'boot', visualizations: ['flowchart', 'timeline'] }),
    t('bios-uefi', 'BIOS and UEFI', 'Legacy BIOS/MBR boot versus UEFI/GPT boot.', 'Compare BIOS and UEFI firmware boot paths.', { subtopics: ['BIOS and POST', 'UEFI architecture (SEC, PEI, DXE, BDS)', 'MBR and GPT', 'Boot devices and storage layout', 'Secure Boot and trusted boot'], labId: 'boot', prerequisites: ['m01-booting'], visualizations: ['comparison'] }),
    t('bootloaders', 'Bootloaders', 'Programs such as GRUB and Windows Boot Manager that load the kernel.', 'Explain what a bootloader loads and how it passes control to the kernel.', { subtopics: ['Bootloader fundamentals', 'GRUB architecture', 'Windows Boot Manager'], labId: 'boot', prerequisites: ['m01-bios-uefi'], visualizations: ['flowchart'] }),
    t('kernel-init', 'Kernel Initialization', 'What the kernel sets up before starting the first user process.', 'List the kernel initialization steps up to launching init/systemd or smss.exe.', { subtopics: ['Linux boot process', 'Windows boot process', 'Kernel loading and initialisation', 'initramfs and the root file system', 'systemd and user-space initialisation'], labId: 'boot', prerequisites: ['m01-bootloaders'], visualizations: ['step-algorithm'] }),
    t('virtual-machines', 'Virtual Machines', 'Running whole operating systems on virtual hardware.', 'Explain the virtual machine abstraction and why it requires OS support.', { visualizations: ['architecture'] }),
    t('syscall-interface', 'System Call Interface', 'The system-call table, numbering and parameter-passing conventions.', 'Describe how parameters are passed to the kernel (registers, block, stack) and how the call number selects a handler.', { labId: 'cpu-architecture', prerequisites: ['m01-system-calls'], visualizations: ['table', 'step-algorithm'] }),
  ],
};
