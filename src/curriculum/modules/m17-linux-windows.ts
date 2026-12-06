import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m17');

export const module17: CurriculumModule = {
  id: 'm17',
  number: 17,
  title: 'Linux and Windows Internals',
  summary: 'How two real operating systems implement the concepts of this course, with conceptual models clearly separated from implementation detail.',
  color: 'neutral',
  topics: [
    t('linux-architecture', 'Linux Architecture', 'Monolithic modular kernel, system-call interface, user space.', 'Draw the Linux architecture and name its major subsystems.', { prerequisites: ['m01-structures'], visualizations: ['architecture'] }),
    t('windows-architecture', 'Windows Architecture', 'Hybrid design: HAL, kernel, executive, subsystems.', 'Draw the Windows architecture and name its layers.', { prerequisites: ['m01-structures'], visualizations: ['architecture'] }),
    t('kernel-architecture', 'Kernel Architecture', 'Comparing the Linux and Windows kernels’ structure.', 'Compare kernel structure, extensibility and driver models.', { prerequisites: ['m17-linux-architecture', 'm17-windows-architecture'], visualizations: ['comparison'] }),
    t('process-management', 'Process Management', 'task_struct and clone() versus EPROCESS and CreateProcess().', 'Compare process creation and representation in Linux and Windows.', { prerequisites: ['m03-fork-exec'], visualizations: ['comparison'] }),
    t('thread-management', 'Thread Management', 'Linux tasks/threads versus Windows ETHREAD.', 'Compare thread models in Linux and Windows.', { prerequisites: ['m05-one-to-one'], visualizations: ['comparison'] }),
    t('memory-management', 'Memory Management', 'Zones, buddy and slab allocators versus Windows memory manager and working sets.', 'Compare physical-memory management in Linux and Windows.', { prerequisites: ['m08-buddy-slab'], visualizations: ['comparison'] }),
    t('virtual-memory', 'Virtual Memory', 'Linux page cache and page reclaim versus Windows working-set trimming.', 'Compare page replacement approaches in Linux and Windows.', { prerequisites: ['m09-clock'], visualizations: ['comparison'] }),
    t('file-systems', 'File Systems', 'VFS, ext4 and Btrfs versus NTFS and ReFS.', 'Compare ext4 and NTFS metadata and journaling.', { prerequisites: ['m10-journaling'], visualizations: ['comparison'] }),
    t('system-calls', 'System Calls', 'syscall instruction, tables and the Native API.', 'Trace a file read through Linux and Windows system-call paths.', { prerequisites: ['m01-syscall-interface'], visualizations: ['flowchart', 'comparison'] }),
    t('device-drivers', 'Device Drivers', 'Linux driver model versus Windows Driver Model / WDF.', 'Compare driver models and how drivers are loaded.', { prerequisites: ['m11-device-drivers'], visualizations: ['comparison'] }),
    t('permissions', 'Permissions', 'UNIX permissions, ACLs and capabilities versus Windows security descriptors and tokens.', 'Compare an access check in Linux and Windows.', { prerequisites: ['m13-acls'], visualizations: ['comparison'] }),
    t('scheduling', 'Scheduling', 'Linux CFS/EEVDF versus Windows priority-based preemptive scheduling.', 'Explain how CFS uses virtual runtime and how Windows boosts priorities.', { prerequisites: ['m04-mlfq'], visualizations: ['comparison', 'gantt'], labId: 'cpu-scheduling', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('boot-processes', 'Boot Processes', 'GRUB → kernel → systemd versus Boot Manager → winload → ntoskrnl → smss.', 'Compare the Linux and Windows boot sequences.', { prerequisites: ['m01-booting'], visualizations: ['flowchart', 'comparison'] }),
    t('shell', 'Shell and Command Interpreter', 'bash/zsh versus cmd.exe/PowerShell.', 'Compare object pipelines in PowerShell with text pipelines in bash.', { prerequisites: ['m01-user-interface'], visualizations: ['comparison'] }),
    t('system-utilities', 'System Utilities', 'ps, top, strace versus Task Manager, Process Explorer, ETW.', 'Map OS concepts to the utilities that expose them.', { prerequisites: ['m17-process-management'], visualizations: ['table'] }),
    t('kernel-modules', 'Kernel Modules', 'Loadable kernel modules in Linux versus Windows drivers.', 'Describe the lifecycle of a Linux kernel module.', { prerequisites: ['m17-linux-architecture'], visualizations: ['flowchart'] }),
  ],
};
