import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m02');

export const module02: CurriculumModule = {
  id: 'm02',
  number: 2,
  title: 'Computer System Architecture',
  summary: 'The hardware an operating system manages: the CPU and its registers, the instruction cycle, the memory hierarchy, buses, interrupts and DMA.',
  color: 'cpu',
  topics: [
    t('hardware-organization', 'Computer Hardware Organization', 'CPU, memory and I/O devices connected by buses.', 'Draw and label the main hardware components of a computer and their connections.', { visualizations: ['architecture'] }),
    t('cpu-architecture', 'CPU Architecture', 'Datapath and control: how a processor is organised internally.', 'Identify the CPU’s main functional units and their roles.', { labId: 'cpu-architecture', prerequisites: ['m02-hardware-organization'], visualizations: ['architecture', 'cpu'] }),
    t('cpu-cores', 'CPU Cores', 'Independent execution units on one chip, and hardware threads (SMT).', 'Distinguish cores, hardware threads and processors.', { prerequisites: ['m02-cpu-architecture'], visualizations: ['architecture'] }),
    t('registers', 'Registers', 'The fastest storage in the system, inside the CPU.', 'Classify registers as user-visible or control/status registers.', { labId: 'cpu-architecture', prerequisites: ['m02-cpu-architecture'], visualizations: ['cpu'] }),
    t('program-counter', 'Program Counter', 'Holds the address of the next instruction to fetch.', 'Explain how the PC changes on sequential execution, jumps, calls and interrupts.', { labId: 'cpu-architecture', prerequisites: ['m02-registers'], visualizations: ['cpu', 'step-algorithm'] }),
    t('instruction-register', 'Instruction Register', 'Holds the instruction currently being decoded and executed.', 'Explain the role of the IR in the instruction cycle.', { labId: 'cpu-architecture', prerequisites: ['m02-registers'], visualizations: ['cpu'] }),
    t('stack-pointer', 'Stack Pointer', 'Points to the top of the current stack.', 'Trace how SP changes on push, pop, call and return.', { labId: 'cpu-architecture', prerequisites: ['m02-registers'], visualizations: ['cpu', 'memory'] }),
    t('gp-registers', 'General-Purpose Registers', 'Registers available to programs for data and addresses.', 'Explain why context switches must save general-purpose registers.', { labId: 'cpu-architecture', prerequisites: ['m02-registers'], visualizations: ['cpu'] }),
    t('alu', 'Arithmetic Logic Unit', 'Performs arithmetic and logical operations and sets status flags.', 'Describe ALU inputs, outputs and condition flags.', { labId: 'cpu-architecture', prerequisites: ['m02-cpu-architecture'], visualizations: ['cpu'] }),
    t('control-unit', 'Control Unit', 'Generates the control signals that sequence the datapath.', 'Explain how the control unit drives each phase of the instruction cycle.', { labId: 'cpu-architecture', prerequisites: ['m02-cpu-architecture'], visualizations: ['cpu'] }),
    t('fetch-decode-execute', 'Fetch–Decode–Execute Cycle', 'The repeating cycle by which a CPU runs instructions, including the interrupt check.', 'Step through the instruction cycle and show register changes at each phase.', { labId: 'cpu-architecture', prerequisites: ['m02-program-counter', 'm02-instruction-register'], visualizations: ['cpu', 'step-algorithm'] }),
    t('machine-instructions', 'Machine Instructions', 'Opcodes, operands and addressing modes.', 'Decode a simple instruction format into opcode and operands.', { labId: 'cpu-architecture', prerequisites: ['m02-fetch-decode-execute'], visualizations: ['table'] }),
    t('interrupt-controller', 'Interrupt Controller', 'Hardware (PIC/APIC) that prioritises and delivers device interrupts to the CPU.', 'Explain interrupt request lines, priorities and masking.', { labId: 'cpu-architecture', prerequisites: ['m02-fetch-decode-execute'], visualizations: ['architecture', 'step-algorithm'] }),
    t('timer', 'Timer Hardware', 'A programmable timer that interrupts the CPU periodically.', 'Explain how the timer lets the OS regain control for preemptive scheduling.', { labId: 'cpu-architecture', prerequisites: ['m02-interrupt-controller'], visualizations: ['timeline'] }),
    t('memory-hierarchy', 'Memory Hierarchy', 'Registers, caches, main memory and storage traded off by speed, size and cost.', 'Order hierarchy levels by speed, capacity and cost, and compute effective access time.', { visualizations: ['architecture', 'math'] }),
    t('cache', 'Cache Memory', 'Small fast memory holding recently used data; hits, misses, lines and mapping.', 'Simulate cache hits and misses for an address trace under direct-mapped and set-associative caches.', { labId: 'cpu-architecture', prerequisites: ['m02-memory-hierarchy'], visualizations: ['memory', 'step-algorithm'] }),
    t('cache-levels', 'L1, L2 and L3 Cache', 'Multi-level caches: private per-core and shared last-level caches.', 'Compute average memory access time for a multi-level cache.', { prerequisites: ['m02-cache'], visualizations: ['architecture', 'math'] }),
    t('ram-rom', 'RAM and ROM', 'Volatile read/write memory versus non-volatile firmware memory.', 'Compare RAM and ROM types and their roles at boot time.', { prerequisites: ['m02-memory-hierarchy'], visualizations: ['comparison'] }),
    t('secondary-storage', 'Secondary Storage', 'Non-volatile disks and SSDs.', 'Compare secondary storage with main memory in latency and access granularity.', { prerequisites: ['m02-memory-hierarchy'], visualizations: ['comparison'] }),
    t('memory-bus', 'Memory Bus', 'The path between CPU and main memory.', 'Explain how the memory bus can become a bottleneck.', { labId: 'cpu-architecture', prerequisites: ['m02-hardware-organization'], visualizations: ['architecture'] }),
    t('data-bus', 'Data Bus', 'Carries data between components; width determines words per transfer.', 'Relate data-bus width to transfer rate.', { labId: 'cpu-architecture', prerequisites: ['m02-memory-bus'], visualizations: ['architecture'] }),
    t('address-bus', 'Address Bus', 'Carries addresses; width determines addressable memory.', 'Compute addressable memory from address-bus width.', { labId: 'cpu-architecture', prerequisites: ['m02-memory-bus'], visualizations: ['architecture', 'math'] }),
    t('control-bus', 'Control Bus', 'Carries read/write, interrupt and clock signals.', 'List typical control-bus signals and their purpose.', { labId: 'cpu-architecture', prerequisites: ['m02-memory-bus'], visualizations: ['architecture'] }),
    t('io-controllers', 'I/O Controllers', 'Device controllers with local buffers and registers.', 'Explain how the CPU communicates with a controller through its registers.', { prerequisites: ['m02-hardware-organization'], visualizations: ['architecture'] }),
    t('dma', 'DMA', 'Direct memory access: a controller moves blocks without CPU involvement per byte.', 'Trace a DMA transfer and compare its CPU cost with programmed I/O.', { prerequisites: ['m02-io-controllers'], visualizations: ['architecture', 'step-algorithm'] }),
    t('privileged-instructions', 'Privileged Instructions', 'Instructions that can only execute in kernel mode.', 'Give examples of privileged instructions and explain what happens if user code executes one.', { labId: 'cpu-architecture', prerequisites: ['m01-user-kernel-mode'], visualizations: ['flowchart'] }),
    t('hardware-protection', 'Hardware Protection', 'Dual mode, memory protection registers and the timer.', 'Explain the three hardware mechanisms that let an OS protect itself.', { labId: 'cpu-architecture', prerequisites: ['m02-privileged-instructions'], visualizations: ['architecture'] }),
    t('multiprocessor-architecture', 'Multiprocessor Architecture', 'Systems with several processors sharing memory: SMP and asymmetric multiprocessing.', 'Compare symmetric and asymmetric multiprocessing.', { prerequisites: ['m02-cpu-cores'], visualizations: ['architecture'] }),
    t('multicore-architecture', 'Multicore Architecture', 'Several cores on one chip sharing caches and memory controllers.', 'Explain the performance and scheduling implications of shared caches in multicore chips.', { prerequisites: ['m02-multiprocessor-architecture'], visualizations: ['architecture'] }),
  ],
};
