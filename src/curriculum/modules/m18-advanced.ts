import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m18');

export const module18: CurriculumModule = {
  id: 'm18',
  number: 18,
  title: 'Advanced Operating Systems',
  summary: 'Kernel design and synchronization, multiprocessor and NUMA systems, cache coherence and memory consistency, power management, observability and fault handling.',
  color: 'neutral',
  topics: [
    t('kernel-design', 'Kernel Design', 'Design trade-offs: performance, isolation, verification (e.g. seL4).', 'Evaluate kernel designs against performance and reliability goals.', { prerequisites: ['m01-structures'], visualizations: ['comparison'] }),
    t('kernel-modules', 'Kernel Modules', 'Modular kernel construction.', 'Explain how modular kernels separate core and optional functionality.', { prerequisites: ['m18-kernel-design'], visualizations: ['architecture'] }),
    t('lkm', 'Loadable Kernel Modules', 'Loading, symbol resolution and unloading at run time.', 'Trace module loading and dependency resolution.', { prerequisites: ['m18-kernel-modules'], visualizations: ['step-algorithm'] }),
    t('kernel-sync', 'Kernel Synchronization', 'Spinlocks, RCU, per-CPU data and preemption control inside the kernel.', 'Explain read-copy-update and when it beats locking.', { prerequisites: ['m06-spinlocks'], visualizations: ['timeline', 'step-algorithm'] }),
    t('multiprocessor', 'Multiprocessor Systems', 'Scaling an OS across many CPUs.', 'Identify scalability problems in multiprocessor kernels.', { prerequisites: ['m02-multiprocessor-architecture'], visualizations: ['architecture'] }),
    t('smp', 'Symmetric Multiprocessing', 'All CPUs run the kernel and share memory.', 'Simulate SMP execution of several processes.', { prerequisites: ['m18-multiprocessor'], visualizations: ['gantt', 'architecture'] }),
    t('numa', 'NUMA Architecture', 'Memory access time depends on which node owns the memory.', 'Compute average access time under NUMA with local and remote ratios.', { prerequisites: ['m18-smp'], visualizations: ['architecture', 'math'] }),
    t('cpu-affinity', 'CPU Affinity', 'Keeping a process on the same CPU to reuse warm caches.', 'Compare soft and hard affinity and their interaction with load balancing.', { prerequisites: ['m18-smp', 'm04-multiprocessor-scheduling'], visualizations: ['gantt'] }),
    t('cache-coherence', 'Cache Coherence', 'Keeping private caches consistent: snooping and the MESI protocol.', 'Simulate MESI state transitions for a sequence of reads and writes.', { prerequisites: ['m02-cache-levels'], visualizations: ['state-diagram', 'step-algorithm'] }),
    t('memory-consistency', 'Memory Consistency', 'Sequential consistency, TSO and relaxed models.', 'Decide which outcomes a memory model permits for a litmus test.', { prerequisites: ['m18-cache-coherence', 'm06-memory-barriers'], visualizations: ['timeline'] }),
    t('power-management', 'Power Management', 'ACPI states, DVFS, CPU idle states.', 'Explain P-states and C-states and their trade-offs.', { prerequisites: ['m02-cpu-architecture'], visualizations: ['state-diagram'] }),
    t('energy-aware-scheduling', 'Energy-Aware Scheduling', 'Placing work on cores to minimise energy (big.LITTLE).', 'Compare the energy of race-to-idle with slower execution.', { prerequisites: ['m18-power-management', 'm04-fundamentals'], visualizations: ['math', 'comparison'] }),
    t('performance-monitoring', 'OS Performance Monitoring', 'Counters, load averages, utilization and saturation metrics.', 'Interpret load average and CPU, memory and I/O metrics.', { prerequisites: ['m17-system-utilities'], visualizations: ['timeline'] }),
    t('tracing', 'System Tracing', 'Static and dynamic tracing: ftrace, eBPF, ETW.', 'Explain how dynamic tracing instruments a running kernel safely.', { prerequisites: ['m18-performance-monitoring'], visualizations: ['flowchart'] }),
    t('fault-handling', 'Fault Handling', 'Kernel oops, panics, machine-check exceptions and watchdogs.', 'Trace how a kernel handles an unrecoverable fault.', { prerequisites: ['m01-interrupts'], visualizations: ['flowchart'] }),
    t('recovery', 'Recovery Mechanisms', 'Checkpointing, crash dumps and microreboots.', 'Compare checkpoint/restart with microrebooting.', { prerequisites: ['m18-fault-handling'], visualizations: ['timeline'] }),
  ],
};
