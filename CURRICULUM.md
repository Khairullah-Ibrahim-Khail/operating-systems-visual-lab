# Curriculum

_Generated from `src/curriculum` by `npm run docs` — do not edit by hand._

18 modules, 393 topics.

## Module 1: Introduction to Operating Systems

What an operating system is, what it does, how it is structured, and how a computer goes from power-on to a running kernel.

### What is an Operating System? (`m01-what-is-os`)

The OS as resource manager and as an extended machine between programs and hardware.

**Learning objectives**

- Define an operating system from both the resource-manager and extended-machine viewpoints.

### Why Do We Need an OS? (`m01-why-os`)

Problems a computer without an OS would have: sharing, protection, abstraction.

**Learning objectives**

- Explain the problems of sharing, protection and hardware abstraction that an OS solves.

**Prerequisites:** `m01-what-is-os`

### History and Evolution of Operating Systems (`m01-history`)

From serial processing and batch monitors to time-sharing, personal and mobile systems.

**Learning objectives**

- Trace the major milestones in OS history and the problem each one solved.

### Generations of Operating Systems (`m01-generations`)

OS development aligned with hardware generations: vacuum tubes, transistors, ICs, microprocessors.

**Learning objectives**

- Relate each OS generation to the hardware technology of its time.

**Prerequisites:** `m01-history`

### Types of Operating Systems (`m01-types`)

Classification of operating systems by how they process work and where they run.

**Learning objectives**

- Compare OS types by goal, workload, response requirement and typical examples.

**Prerequisites:** `m01-what-is-os`

**Subtopics:** Batch OS · Multiprogramming OS · Multitasking OS · Time-sharing OS · Multiprocessing OS · Distributed OS · Network OS · Real-time OS · Embedded OS · Mobile OS · Desktop OS · Server OS

### Operating System Objectives (`m01-objectives`)

Convenience, efficiency and ability to evolve.

**Learning objectives**

- State the three classic design objectives of an operating system and the tensions between them.

**Prerequisites:** `m01-what-is-os`

### Operating System Functions (`m01-functions`)

Process, memory, file, I/O, security and network management.

**Learning objectives**

- List the core management functions of an OS and the resource each one manages.

**Prerequisites:** `m01-what-is-os`

### Operating System Services (`m01-services`)

Services offered to users and programs: UI, execution, I/O, file systems, communication, error detection, accounting, protection.

**Learning objectives**

- Classify OS services as user-helping or system-efficiency services.

**Prerequisites:** `m01-functions`

### OS Components (`m01-components`)

The kernel subsystems and supporting programs that together form an OS.

**Learning objectives**

- Identify the main OS components and how they interact.

**Prerequisites:** `m01-functions`

### User Interface and Command Interpreter (`m01-user-interface`)

CLI, GUI and touch interfaces; how a shell parses and executes a command.

**Learning objectives**

- Explain how a command interpreter turns a typed command into process creation.

**Prerequisites:** `m01-services`

### Kernel and Shell (`m01-kernel-shell`)

The privileged core of the OS versus the user-level program that talks to the user.

**Learning objectives**

- Distinguish the kernel from the shell and explain why the shell runs in user mode.

**Prerequisites:** `m01-user-interface`

### System Calls (`m01-system-calls`)

The programmatic interface through which programs request kernel services.

**Learning objectives**

- Trace a system call from a library wrapper through the trap into the kernel and back.

**Prerequisites:** `m01-user-kernel-mode`

### System Programs (`m01-system-programs`)

Utilities shipped with the OS: file management, status, editors, compilers, loaders, communication.

**Learning objectives**

- Classify system programs and distinguish them from the kernel.

**Prerequisites:** `m01-components`

### Operating System Structures (`m01-structures`)

How the kernel’s code is organised and what that means for performance, reliability and extensibility.

**Learning objectives**

- Compare OS structures by performance, reliability, security and ease of extension.

**Prerequisites:** `m01-components`

**Subtopics:** Monolithic · Layered · Microkernel · Modular · Hybrid · Exokernel

### User Mode and Kernel Mode (`m01-user-kernel-mode`)

The hardware mode bit and why privileged instructions are restricted to kernel mode.

**Learning objectives**

- Explain dual-mode operation and list events that switch between modes.

### Interrupts, Traps and Exceptions (`m01-interrupts`)

Asynchronous hardware interrupts versus synchronous traps and faults.

**Learning objectives**

- Distinguish interrupts, traps and exceptions and trace interrupt handling via the vector table.

**Prerequisites:** `m01-user-kernel-mode`

### Booting Process (`m01-booting`)

The sequence from power-on to a running kernel and first user process.

**Learning objectives**

- Order the stages of booting and state what each stage hands to the next.

### BIOS and UEFI (`m01-bios-uefi`)

Legacy BIOS/MBR boot versus UEFI/GPT boot.

**Learning objectives**

- Compare BIOS and UEFI firmware boot paths.

**Prerequisites:** `m01-booting`

### Bootloaders (`m01-bootloaders`)

Programs such as GRUB and Windows Boot Manager that load the kernel.

**Learning objectives**

- Explain what a bootloader loads and how it passes control to the kernel.

**Prerequisites:** `m01-bios-uefi`

### Kernel Initialization (`m01-kernel-init`)

What the kernel sets up before starting the first user process.

**Learning objectives**

- List the kernel initialization steps up to launching init/systemd or smss.exe.

**Prerequisites:** `m01-bootloaders`

### Virtual Machines (`m01-virtual-machines`)

Running whole operating systems on virtual hardware.

**Learning objectives**

- Explain the virtual machine abstraction and why it requires OS support.

### System Call Interface (`m01-syscall-interface`)

The system-call table, numbering and parameter-passing conventions.

**Learning objectives**

- Describe how parameters are passed to the kernel (registers, block, stack) and how the call number selects a handler.

**Prerequisites:** `m01-system-calls`

## Module 2: Computer System Architecture

The hardware an operating system manages: the CPU and its registers, the instruction cycle, the memory hierarchy, buses, interrupts and DMA.

### Computer Hardware Organization (`m02-hardware-organization`)

CPU, memory and I/O devices connected by buses.

**Learning objectives**

- Draw and label the main hardware components of a computer and their connections.

### CPU Architecture (`m02-cpu-architecture`)

Datapath and control: how a processor is organised internally.

**Learning objectives**

- Identify the CPU’s main functional units and their roles.

**Prerequisites:** `m02-hardware-organization`

### CPU Cores (`m02-cpu-cores`)

Independent execution units on one chip, and hardware threads (SMT).

**Learning objectives**

- Distinguish cores, hardware threads and processors.

**Prerequisites:** `m02-cpu-architecture`

### Registers (`m02-registers`)

The fastest storage in the system, inside the CPU.

**Learning objectives**

- Classify registers as user-visible or control/status registers.

**Prerequisites:** `m02-cpu-architecture`

### Program Counter (`m02-program-counter`)

Holds the address of the next instruction to fetch.

**Learning objectives**

- Explain how the PC changes on sequential execution, jumps, calls and interrupts.

**Prerequisites:** `m02-registers`

### Instruction Register (`m02-instruction-register`)

Holds the instruction currently being decoded and executed.

**Learning objectives**

- Explain the role of the IR in the instruction cycle.

**Prerequisites:** `m02-registers`

### Stack Pointer (`m02-stack-pointer`)

Points to the top of the current stack.

**Learning objectives**

- Trace how SP changes on push, pop, call and return.

**Prerequisites:** `m02-registers`

### General-Purpose Registers (`m02-gp-registers`)

Registers available to programs for data and addresses.

**Learning objectives**

- Explain why context switches must save general-purpose registers.

**Prerequisites:** `m02-registers`

### Arithmetic Logic Unit (`m02-alu`)

Performs arithmetic and logical operations and sets status flags.

**Learning objectives**

- Describe ALU inputs, outputs and condition flags.

**Prerequisites:** `m02-cpu-architecture`

### Control Unit (`m02-control-unit`)

Generates the control signals that sequence the datapath.

**Learning objectives**

- Explain how the control unit drives each phase of the instruction cycle.

**Prerequisites:** `m02-cpu-architecture`

### Fetch–Decode–Execute Cycle (`m02-fetch-decode-execute`)

The repeating cycle by which a CPU runs instructions, including the interrupt check.

**Learning objectives**

- Step through the instruction cycle and show register changes at each phase.

**Prerequisites:** `m02-program-counter`, `m02-instruction-register`

### Machine Instructions (`m02-machine-instructions`)

Opcodes, operands and addressing modes.

**Learning objectives**

- Decode a simple instruction format into opcode and operands.

**Prerequisites:** `m02-fetch-decode-execute`

### Interrupt Controller (`m02-interrupt-controller`)

Hardware (PIC/APIC) that prioritises and delivers device interrupts to the CPU.

**Learning objectives**

- Explain interrupt request lines, priorities and masking.

**Prerequisites:** `m02-fetch-decode-execute`

### Timer Hardware (`m02-timer`)

A programmable timer that interrupts the CPU periodically.

**Learning objectives**

- Explain how the timer lets the OS regain control for preemptive scheduling.

**Prerequisites:** `m02-interrupt-controller`

### Memory Hierarchy (`m02-memory-hierarchy`)

Registers, caches, main memory and storage traded off by speed, size and cost.

**Learning objectives**

- Order hierarchy levels by speed, capacity and cost, and compute effective access time.

### Cache Memory (`m02-cache`)

Small fast memory holding recently used data; hits, misses, lines and mapping.

**Learning objectives**

- Simulate cache hits and misses for an address trace under direct-mapped and set-associative caches.

**Prerequisites:** `m02-memory-hierarchy`

### L1, L2 and L3 Cache (`m02-cache-levels`)

Multi-level caches: private per-core and shared last-level caches.

**Learning objectives**

- Compute average memory access time for a multi-level cache.

**Prerequisites:** `m02-cache`

### RAM and ROM (`m02-ram-rom`)

Volatile read/write memory versus non-volatile firmware memory.

**Learning objectives**

- Compare RAM and ROM types and their roles at boot time.

**Prerequisites:** `m02-memory-hierarchy`

### Secondary Storage (`m02-secondary-storage`)

Non-volatile disks and SSDs.

**Learning objectives**

- Compare secondary storage with main memory in latency and access granularity.

**Prerequisites:** `m02-memory-hierarchy`

### Memory Bus (`m02-memory-bus`)

The path between CPU and main memory.

**Learning objectives**

- Explain how the memory bus can become a bottleneck.

**Prerequisites:** `m02-hardware-organization`

### Data Bus (`m02-data-bus`)

Carries data between components; width determines words per transfer.

**Learning objectives**

- Relate data-bus width to transfer rate.

**Prerequisites:** `m02-memory-bus`

### Address Bus (`m02-address-bus`)

Carries addresses; width determines addressable memory.

**Learning objectives**

- Compute addressable memory from address-bus width.

**Prerequisites:** `m02-memory-bus`

### Control Bus (`m02-control-bus`)

Carries read/write, interrupt and clock signals.

**Learning objectives**

- List typical control-bus signals and their purpose.

**Prerequisites:** `m02-memory-bus`

### I/O Controllers (`m02-io-controllers`)

Device controllers with local buffers and registers.

**Learning objectives**

- Explain how the CPU communicates with a controller through its registers.

**Prerequisites:** `m02-hardware-organization`

### DMA (`m02-dma`)

Direct memory access: a controller moves blocks without CPU involvement per byte.

**Learning objectives**

- Trace a DMA transfer and compare its CPU cost with programmed I/O.

**Prerequisites:** `m02-io-controllers`

### Privileged Instructions (`m02-privileged-instructions`)

Instructions that can only execute in kernel mode.

**Learning objectives**

- Give examples of privileged instructions and explain what happens if user code executes one.

**Prerequisites:** `m01-user-kernel-mode`

### Hardware Protection (`m02-hardware-protection`)

Dual mode, memory protection registers and the timer.

**Learning objectives**

- Explain the three hardware mechanisms that let an OS protect itself.

**Prerequisites:** `m02-privileged-instructions`

### Multiprocessor Architecture (`m02-multiprocessor-architecture`)

Systems with several processors sharing memory: SMP and asymmetric multiprocessing.

**Learning objectives**

- Compare symmetric and asymmetric multiprocessing.

**Prerequisites:** `m02-cpu-cores`

### Multicore Architecture (`m02-multicore-architecture`)

Several cores on one chip sharing caches and memory controllers.

**Learning objectives**

- Explain the performance and scheduling implications of shared caches in multicore chips.

**Prerequisites:** `m02-multiprocessor-architecture`

## Module 3: Process Management

What a process is, how the OS represents, creates, schedules, suspends and terminates it, and how processes communicate.

### Program versus Process (`m03-program-vs-process`)

A passive executable file versus an active execution instance.

**Learning objectives**

- Distinguish a program from a process and explain how one program can yield many processes.

### Process Definition (`m03-process-definition`)

A process and its memory layout: text, data, heap and stack.

**Learning objectives**

- Draw the memory layout of a process and explain each region.

**Prerequisites:** `m03-program-vs-process`

### Process States (`m03-process-states`)

The states a process passes through and the events that move it.

**Learning objectives**

- Name process states and the events that cause each transition.

**Prerequisites:** `m03-process-definition`

**Lab:** `process-lifecycle`

### Five-State Process Model (`m03-five-state-model`)

New, Ready, Running, Blocked and Exit.

**Learning objectives**

- Simulate transitions in the five-state model and reject invalid transitions.

**Prerequisites:** `m03-process-states`

**Lab:** `process-lifecycle`

### Seven-State Process Model (`m03-seven-state-model`)

The five-state model extended with Ready/Suspend and Blocked/Suspend.

**Learning objectives**

- Explain why suspension states are needed and trace swapping-related transitions.

**Prerequisites:** `m03-five-state-model`

**Lab:** `process-lifecycle`

### Process Creation (`m03-creation`)

Events that create processes and what the OS allocates.

**Learning objectives**

- List the steps the OS performs to create a process.

**Prerequisites:** `m03-pcb`

**Lab:** `process-lifecycle`

### Process Termination (`m03-termination`)

Normal and abnormal termination and resource reclamation.

**Learning objectives**

- Explain how exit status reaches the parent and what resources are freed.

**Prerequisites:** `m03-creation`

**Lab:** `process-lifecycle`

### Process Suspension (`m03-suspension`)

Moving a process out of main memory or pausing it on request.

**Learning objectives**

- Explain the reasons for suspension and its effect on process state.

**Prerequisites:** `m03-seven-state-model`

**Lab:** `process-lifecycle`

### Process Resumption (`m03-resumption`)

Bringing a suspended process back to a schedulable state.

**Learning objectives**

- Trace the transitions involved in resuming a suspended process.

**Prerequisites:** `m03-suspension`

**Lab:** `process-lifecycle`

### Process Control Block (`m03-pcb`)

The kernel data structure that represents a process.

**Learning objectives**

- List the fields of a PCB and explain which are saved on a context switch.

**Prerequisites:** `m03-process-definition`

**Lab:** `process-lifecycle`

### Process Queues (`m03-process-queues`)

Linked lists of PCBs that represent processes waiting for something.

**Learning objectives**

- Explain how PCBs move between queues as state changes.

**Prerequisites:** `m03-pcb`

### Ready Queue (`m03-ready-queue`)

Processes in memory that are ready and waiting for the CPU.

**Learning objectives**

- Simulate the ready queue as processes arrive, run and block.

**Prerequisites:** `m03-process-queues`

**Lab:** `cpu-scheduling`

### Waiting Queue (`m03-waiting-queue`)

Processes blocked on an event.

**Learning objectives**

- Explain how a process enters and leaves a wait queue.

**Prerequisites:** `m03-process-queues`

### Device Queues (`m03-device-queues`)

Per-device queues of processes waiting for I/O.

**Learning objectives**

- Trace a process through a device queue during an I/O request.

**Prerequisites:** `m03-waiting-queue`

**Lab:** `cpu-scheduling`

### Process Scheduling (`m03-process-scheduling`)

Queueing-diagram view of how processes move between CPU and I/O.

**Learning objectives**

- Read and draw a queueing diagram of process scheduling.

**Prerequisites:** `m03-ready-queue`

### Long-Term Scheduler (`m03-long-term-scheduler`)

Admits jobs into memory and controls the degree of multiprogramming.

**Learning objectives**

- Explain how the job scheduler balances CPU-bound and I/O-bound processes.

**Prerequisites:** `m03-process-scheduling`

**Lab:** `process-lifecycle`

### Short-Term Scheduler (`m03-short-term-scheduler`)

Selects the next ready process to run; invoked very frequently.

**Learning objectives**

- Explain why the CPU scheduler must be fast.

**Prerequisites:** `m03-process-scheduling`

**Lab:** `cpu-scheduling`

### Medium-Term Scheduler (`m03-medium-term-scheduler`)

Swaps processes out and in to adjust memory pressure.

**Learning objectives**

- Relate the medium-term scheduler to suspension states.

**Prerequisites:** `m03-process-scheduling`, `m03-seven-state-model`

**Lab:** `process-lifecycle`

### Context Switching (`m03-context-switching`)

Saving one process’s state into its PCB and loading another’s.

**Learning objectives**

- Step through a context switch and identify the saved and restored state.

**Prerequisites:** `m03-pcb`

**Lab:** `cpu-scheduling`

### Process Hierarchy (`m03-process-hierarchy`)

Process trees formed by parent–child creation.

**Learning objectives**

- Build and read a process tree.

**Prerequisites:** `m03-creation`

**Lab:** `process-lifecycle`

### Parent and Child Processes (`m03-parent-child`)

Resource sharing and execution options between parent and child.

**Learning objectives**

- Compare execution and address-space options for parent and child.

**Prerequisites:** `m03-process-hierarchy`

**Lab:** `process-lifecycle`

### Fork and Exec (`m03-fork-exec`)

UNIX process creation: duplicate with fork(), replace image with exec(), collect with wait().

**Learning objectives**

- Predict output and process count for programs that call fork() repeatedly.

**Prerequisites:** `m03-parent-child`

**Lab:** `process-lifecycle`

### Zombie Processes (`m03-zombie`)

Terminated processes whose parent has not yet called wait().

**Learning objectives**

- Explain how zombies arise and how they are reaped.

**Prerequisites:** `m03-fork-exec`

**Lab:** `process-lifecycle`

### Orphan Processes (`m03-orphan`)

Children whose parent terminated first; reparented to init.

**Learning objectives**

- Explain orphan reparenting and how it differs from a zombie.

**Prerequisites:** `m03-zombie`

**Lab:** `process-lifecycle`

### Inter-Process Communication (`m03-ipc`)

Why cooperating processes need to exchange data and the two basic IPC models.

**Learning objectives**

- Compare shared-memory and message-passing IPC.

**Prerequisites:** `m03-process-definition`

**Lab:** `ipc`

### Shared Memory (`m03-shared-memory`)

A memory region mapped into several address spaces.

**Learning objectives**

- Simulate a shared-memory exchange and explain why synchronization is needed.

**Prerequisites:** `m03-ipc`

**Lab:** `ipc`

### Message Passing (`m03-message-passing`)

send/receive primitives: direct or indirect, blocking or non-blocking, buffering.

**Learning objectives**

- Simulate blocking and non-blocking send/receive with bounded buffers.

**Prerequisites:** `m03-ipc`

**Lab:** `ipc`

### Pipes (`m03-pipes`)

Unidirectional byte streams between related processes.

**Learning objectives**

- Trace data through an anonymous pipe between parent and child.

**Prerequisites:** `m03-message-passing`

**Lab:** `ipc`

### Named Pipes (`m03-named-pipes`)

FIFOs with file-system names that unrelated processes can open.

**Learning objectives**

- Compare named and anonymous pipes.

**Prerequisites:** `m03-pipes`

**Lab:** `ipc`

### Signals (`m03-signals`)

Asynchronous notifications delivered to processes.

**Learning objectives**

- Trace signal generation, delivery and handling.

**Prerequisites:** `m03-ipc`

**Lab:** `ipc`

### Sockets (`m03-sockets`)

Communication endpoints for local or network IPC.

**Learning objectives**

- Explain the socket call sequence for a client and a server.

**Prerequisites:** `m03-ipc`

**Lab:** `ipc`

## Module 4: CPU Scheduling

How the operating system decides which ready process gets the CPU next, how to measure that decision, and how classic and real-time algorithms trade fairness, throughput and responsiveness.

### CPU Scheduling Fundamentals (`m04-fundamentals`)

Why a multiprogrammed OS needs a scheduler, the CPU–I/O burst cycle, and where the short-term scheduler sits.

**Learning objectives**

- Describe the CPU–I/O burst cycle and why it makes multiprogramming worthwhile.
- Identify the four moments at which a scheduling decision can be made.
- Distinguish the scheduler (which process?) from the dispatcher (how to switch to it).

**Prerequisites:** `m03-process-states`, `m03-ready-queue`

**Lab:** `cpu-scheduling`

### Scheduling Criteria (`m04-criteria`)

The measurable goals a scheduler optimises and why no single algorithm wins on all of them.

**Learning objectives**

- List the five classic criteria: CPU utilization, throughput, turnaround time, waiting time and response time.
- State which criteria should be maximised and which minimised.
- Compare algorithms on identical input and explain the trade-offs that appear.

**Prerequisites:** `m04-fundamentals`

**Lab:** `cpu-scheduling`

### CPU Utilization (`m04-cpu-utilization`)

The fraction of time the CPU spends doing useful work.

**Learning objectives**

- Compute CPU utilization from a Gantt chart, excluding idle and context-switch time.
- Explain why idle gaps and switch overhead lower utilization.

**Prerequisites:** `m04-criteria`

**Lab:** `cpu-scheduling`

### Throughput (`m04-throughput`)

The number of processes completed per unit of time.

**Learning objectives**

- Compute throughput for a finished schedule.
- Explain why throughput alone says nothing about how long individual processes wait.

**Prerequisites:** `m04-criteria`

**Lab:** `cpu-scheduling`

### Turnaround Time (`m04-turnaround-time`)

The total time from a process’s arrival to its completion.

**Learning objectives**

- Apply TAT = CT − AT for each process.
- Explain why turnaround includes both waiting and execution.

**Prerequisites:** `m04-arrival-time`, `m04-completion-time`

**Lab:** `cpu-scheduling`

### Waiting Time (`m04-waiting-time`)

The total time a process spends in the ready queue.

**Learning objectives**

- Apply WT = TAT − BT for each process.
- Recognise that a preempted process accumulates waiting time in several separate intervals.

**Prerequisites:** `m04-turnaround-time`, `m04-burst-time`

**Lab:** `cpu-scheduling`

### Response Time (`m04-response-time`)

The time from arrival until the process first gets the CPU.

**Learning objectives**

- Apply RT = first run − AT.
- Explain why interactive systems care more about response time than turnaround time.

**Prerequisites:** `m04-arrival-time`

**Lab:** `cpu-scheduling`

### Arrival Time (`m04-arrival-time`)

The instant a process enters the ready queue for the first time.

**Learning objectives**

- Read arrival times from a process table and place them on a timeline.
- Explain how staggered arrivals create idle CPU time.

**Prerequisites:** `m04-fundamentals`

**Lab:** `cpu-scheduling`

### Burst Time (`m04-burst-time`)

The amount of CPU time a process needs for its current CPU burst.

**Learning objectives**

- Define burst time and distinguish it from turnaround time.
- Explain why real schedulers can only estimate the next burst.

**Prerequisites:** `m04-fundamentals`

**Lab:** `cpu-scheduling`

### Completion Time (`m04-completion-time`)

The instant a process finishes its last unit of CPU work.

**Learning objectives**

- Read completion times from a Gantt chart.
- Use completion time to derive turnaround and waiting times.

**Prerequisites:** `m04-burst-time`

**Lab:** `cpu-scheduling`

### Preemptive Scheduling (`m04-preemptive`)

Scheduling in which the OS may take the CPU away from a running process.

**Learning objectives**

- Define preemption and identify the events that trigger it (arrival of a better process, timer expiry).
- Compare the same workload under a preemptive and a non-preemptive policy.
- Explain the cost of preemption: context switches and shared-data races.

**Prerequisites:** `m04-fundamentals`

**Lab:** `cpu-scheduling`

### Non-Preemptive Scheduling (`m04-non-preemptive`)

Scheduling in which a process keeps the CPU until it blocks or terminates.

**Learning objectives**

- Define non-preemptive (cooperative) scheduling.
- Explain the convoy effect and why it is a risk for non-preemptive policies.

**Prerequisites:** `m04-fundamentals`

**Lab:** `cpu-scheduling`

### First-Come, First-Served (FCFS) (`m04-fcfs`)

Run processes in arrival order, each to completion.

**Learning objectives**

- Simulate FCFS and compute every per-process metric.
- Demonstrate the convoy effect with one long process ahead of short ones.

**Prerequisites:** `m04-non-preemptive`, `m04-waiting-time`

**Lab:** `cpu-scheduling`

### Shortest Job First (SJF) (`m04-sjf`)

Non-preemptively pick the ready process with the smallest burst.

**Learning objectives**

- Simulate SJF, including tie-breaking.
- Explain why SJF minimises average waiting time when all jobs are available together, and why that optimality depends on knowing burst lengths.

**Prerequisites:** `m04-fcfs`

**Lab:** `cpu-scheduling`

### Shortest Remaining Time First (SRTF) (`m04-srtf`)

The preemptive version of SJF: always run the process with the least remaining time.

**Learning objectives**

- Simulate SRTF and identify every preemption.
- Compare SRTF with SJF on the same workload.

**Prerequisites:** `m04-sjf`, `m04-preemptive`

**Lab:** `cpu-scheduling`

### Priority Scheduling (`m04-priority`)

Run the ready process with the highest priority, preemptively or not.

**Learning objectives**

- Simulate priority scheduling in both preemptive and non-preemptive forms.
- State the priority convention in use (here: lower number = higher priority, configurable).
- Explain how priority scheduling can starve low-priority processes.

**Prerequisites:** `m04-fcfs`

**Lab:** `cpu-scheduling`

### Round Robin (RR) (`m04-round-robin`)

Give each ready process a fixed time quantum in circular order.

**Learning objectives**

- Simulate RR for different time quanta.
- State the queue-ordering convention when an arrival and a quantum expiry happen at the same instant.
- Explain how the quantum size trades response time against context-switch overhead.

**Prerequisites:** `m04-fcfs`, `m04-preemptive`

**Lab:** `cpu-scheduling`

### Multilevel Queue (MLQ) (`m04-mlq`)

Partition processes into fixed queues, each with its own algorithm, scheduled by fixed priority between queues.

**Learning objectives**

- Simulate a two- or three-level MLQ with per-queue algorithms.
- Explain why fixed-priority MLQ can starve the lower queues.

**Prerequisites:** `m04-round-robin`, `m04-priority`

**Lab:** `cpu-scheduling`

### Multilevel Feedback Queue (MLFQ) (`m04-mlfq`)

Let processes move between queues according to how they use the CPU.

**Learning objectives**

- Simulate MLFQ demotion when a process uses its full quantum.
- Explain how MLFQ approximates SJF without knowing burst lengths.
- Identify the parameters that define an MLFQ scheduler.

**Prerequisites:** `m04-mlq`

**Lab:** `cpu-scheduling`

### Highest Response Ratio Next (HRRN) (`m04-hrrn`)

Non-preemptively pick the process with the highest (waiting + burst) / burst ratio.

**Learning objectives**

- Compute response ratios at each scheduling decision.
- Explain how HRRN favours short jobs while preventing starvation of long ones.

**Prerequisites:** `m04-sjf`

**Lab:** `cpu-scheduling`

### Dispatcher (`m04-dispatcher`)

The module that hands the CPU to the process the scheduler selected.

**Learning objectives**

- List the dispatcher’s steps: save context, switch address space, switch to user mode, jump to the saved program counter.
- Relate the dispatcher to the context switch studied in process management.

**Prerequisites:** `m04-fundamentals`, `m03-context-switching`

**Lab:** `cpu-scheduling`

### Dispatch Latency (`m04-dispatch-latency`)

The time the dispatcher takes to stop one process and start another.

**Learning objectives**

- Model context-switch overhead in a schedule and observe its effect on utilization and waiting time.
- Explain why a very small RR quantum performs badly once switch cost is included.

**Prerequisites:** `m04-dispatcher`

**Lab:** `cpu-scheduling`

### Starvation (`m04-starvation`)

Indefinite postponement of a ready process.

**Learning objectives**

- Construct a workload in which a low-priority process starves.
- Identify which algorithms can starve processes and which cannot.

**Prerequisites:** `m04-priority`

**Lab:** `cpu-scheduling`

### Aging (`m04-aging`)

Gradually raising the priority of processes that wait a long time.

**Learning objectives**

- Apply an aging rule and observe the starving process eventually run.
- Explain the trade-off between aggressive and gentle aging.

**Prerequisites:** `m04-starvation`

**Lab:** `cpu-scheduling`

### Real-Time Scheduling Fundamentals (`m04-realtime-fundamentals`)

Scheduling periodic tasks so that every job meets its deadline.

**Learning objectives**

- Define period, execution time, deadline and utilization for a periodic task.
- Distinguish hard, firm and soft deadlines.

**Prerequisites:** `m04-priority`, `m04-preemptive`

**Lab:** `realtime-scheduling`

### Rate Monotonic Scheduling (RMS) (`m04-rms`)

Static-priority real-time scheduling: shorter period means higher priority.

**Learning objectives**

- Simulate RMS over a hyperperiod and detect missed deadlines.
- Apply the Liu & Layland utilization bound n(2^{1/n} − 1) and explain that it is sufficient, not necessary.

**Prerequisites:** `m04-realtime-fundamentals`

**Lab:** `realtime-scheduling`

### Earliest Deadline First (EDF) (`m04-edf`)

Dynamic-priority real-time scheduling: the job with the nearest deadline runs.

**Learning objectives**

- Simulate EDF and compare it with RMS on the same task set.
- State the EDF schedulability condition U ≤ 1 for implicit-deadline periodic tasks.

**Prerequisites:** `m04-rms`

**Lab:** `realtime-scheduling`

### Multiprocessor Scheduling (`m04-multiprocessor-scheduling`)

Scheduling across several CPUs: per-CPU vs shared queues, load balancing, processor affinity.

**Learning objectives**

- Compare a shared ready queue with per-processor queues.
- Explain push and pull migration and their conflict with processor affinity.

**Prerequisites:** `m04-round-robin`, `m02-multicore-architecture`

**Lab:** `cpu-scheduling`

### Lottery and Fair-Share Scheduling (`m04-fair-share`)

Proportional-share schedulers that allocate CPU time by tickets or by group.

**Learning objectives**

- Simulate lottery scheduling and compare expected with observed shares.
- Explain how fair-share scheduling groups processes by user.

**Prerequisites:** `m04-priority`

**Lab:** `cpu-scheduling`

## Module 5: Threads and Multithreading

Threads as units of execution inside a process, how they are implemented and mapped onto the kernel, and how they enable concurrency and parallelism.

### Process versus Thread (`m05-process-vs-thread`)

What threads share (code, data, files) and what each owns (registers, stack, PC).

**Learning objectives**

- List what threads in a process share and what each thread owns.

**Prerequisites:** `m03-pcb`

### Thread Lifecycle (`m05-thread-lifecycle`)

States a thread passes through from creation to termination.

**Learning objectives**

- Trace thread state transitions.

**Prerequisites:** `m05-process-vs-thread`

### User-Level Threads (`m05-user-level-threads`)

Threads managed by a library without kernel knowledge.

**Learning objectives**

- Explain the speed advantage and the blocking-system-call problem of user-level threads.

**Prerequisites:** `m05-process-vs-thread`

### Kernel-Level Threads (`m05-kernel-level-threads`)

Threads that the kernel schedules directly.

**Learning objectives**

- Compare kernel-level with user-level threads.

**Prerequisites:** `m05-user-level-threads`

### Many-to-One Model (`m05-many-to-one`)

Many user threads mapped to one kernel thread.

**Learning objectives**

- Explain why the many-to-one model cannot use multiple cores.

**Prerequisites:** `m05-kernel-level-threads`

### One-to-One Model (`m05-one-to-one`)

Each user thread mapped to its own kernel thread (Linux, Windows).

**Learning objectives**

- Explain the benefits and cost of the one-to-one model.

**Prerequisites:** `m05-kernel-level-threads`

### Many-to-Many Model (`m05-many-to-many`)

Many user threads multiplexed over a smaller or equal number of kernel threads; two-level variant.

**Learning objectives**

- Explain the many-to-many and two-level models.

**Prerequisites:** `m05-kernel-level-threads`

### Multithreading (`m05-multithreading`)

Benefits of multithreading: responsiveness, resource sharing, economy, scalability.

**Learning objectives**

- Identify workloads that benefit from multithreading.

**Prerequisites:** `m05-process-vs-thread`

### Thread Pools (`m05-thread-pools`)

Pre-created worker threads serving a task queue.

**Learning objectives**

- Simulate a thread pool serving a burst of tasks.

**Prerequisites:** `m05-multithreading`

### Thread Creation (`m05-thread-creation`)

Creating threads with Pthreads, Windows and Java APIs.

**Learning objectives**

- Describe the arguments and effects of a thread-creation call.

**Prerequisites:** `m05-thread-lifecycle`

### Thread Termination (`m05-thread-termination`)

Exit, join, and asynchronous vs deferred cancellation.

**Learning objectives**

- Compare asynchronous and deferred cancellation.

**Prerequisites:** `m05-thread-creation`

### Thread Scheduling (`m05-thread-scheduling`)

Process-contention versus system-contention scope.

**Learning objectives**

- Explain PCS and SCS scheduling.

**Prerequisites:** `m05-many-to-many`, `m04-fundamentals`

### Thread Synchronization (`m05-thread-synchronization`)

Why shared data in threads must be protected (bridge to Module 6).

**Learning objectives**

- Demonstrate a lost update between two threads.

**Prerequisites:** `m05-process-vs-thread`

### Parallelism versus Concurrency (`m05-parallelism-vs-concurrency`)

Making progress on several tasks versus executing several at the same instant.

**Learning objectives**

- Distinguish concurrency from parallelism using timelines on one and several cores.

**Prerequisites:** `m05-multithreading`

### Multicore Programming (`m05-multicore-programming`)

Data and task parallelism and Amdahl’s law.

**Learning objectives**

- Apply Amdahl’s law to compute speedup.

**Prerequisites:** `m05-parallelism-vs-concurrency`

### Thread-Local Storage (`m05-thread-local-storage`)

Per-thread copies of data.

**Learning objectives**

- Explain when thread-local storage is needed and how it differs from local variables.

**Prerequisites:** `m05-process-vs-thread`

### Thread Libraries (`m05-thread-libraries`)

POSIX Pthreads, Windows threads and Java threads; implicit threading (OpenMP, fork-join).

**Learning objectives**

- Compare explicit thread libraries with implicit threading approaches.

**Prerequisites:** `m05-thread-creation`

## Module 6: Process Synchronization

Race conditions, the critical-section problem, and the software and hardware tools that coordinate concurrent processes, applied to the classical problems.

### Race Conditions (`m06-race-conditions`)

Outcomes that depend on the interleaving of concurrent operations.

**Learning objectives**

- Trigger and explain a race condition on a shared counter at instruction level.

**Prerequisites:** `m05-thread-synchronization`

**Lab:** `synchronization`

### Critical Section Problem (`m06-critical-section`)

Entry, critical, exit and remainder sections.

**Learning objectives**

- State the critical-section problem and the structure of a solution.

**Prerequisites:** `m06-race-conditions`

**Lab:** `synchronization`

### Mutual Exclusion (`m06-mutual-exclusion`)

At most one process in its critical section at a time.

**Learning objectives**

- Check whether a proposed protocol satisfies mutual exclusion.

**Prerequisites:** `m06-critical-section`

**Lab:** `synchronization`

### Progress (`m06-progress`)

If no one is in the critical section, the choice of who enters next cannot be postponed indefinitely.

**Learning objectives**

- Identify protocols that violate progress (e.g. strict alternation).

**Prerequisites:** `m06-critical-section`

**Lab:** `synchronization`

### Bounded Waiting (`m06-bounded-waiting`)

A bound on how many times others can enter before a waiting process does.

**Learning objectives**

- Identify protocols that violate bounded waiting.

**Prerequisites:** `m06-critical-section`

**Lab:** `synchronization`

### Peterson’s Solution (`m06-peterson`)

A two-process software solution using flag[] and turn.

**Learning objectives**

- Step through Peterson’s algorithm and argue all three requirements; explain why it can fail on modern hardware without memory barriers.

**Prerequisites:** `m06-mutual-exclusion`, `m06-progress`, `m06-bounded-waiting`

**Lab:** `synchronization`

### Mutex Locks (`m06-mutex`)

acquire()/release() around a critical section.

**Learning objectives**

- Apply a mutex to remove a race and observe blocked threads.

**Prerequisites:** `m06-critical-section`

**Lab:** `synchronization`

### Spinlocks (`m06-spinlocks`)

Locks that busy-wait instead of sleeping.

**Learning objectives**

- Explain when spinning beats sleeping (short critical sections on multiprocessors).

**Prerequisites:** `m06-mutex`

**Lab:** `synchronization`

### Semaphores (`m06-semaphores`)

Integer synchronization variables with wait() and signal().

**Learning objectives**

- Trace semaphore values and wait queues through a sequence of operations.

**Prerequisites:** `m06-mutex`

**Lab:** `synchronization`

### Binary Semaphores (`m06-binary-semaphores`)

Semaphores restricted to 0 and 1.

**Learning objectives**

- Compare binary semaphores with mutex locks (ownership).

**Prerequisites:** `m06-semaphores`

**Lab:** `synchronization`

### Counting Semaphores (`m06-counting-semaphores`)

Semaphores that count available instances of a resource.

**Learning objectives**

- Use a counting semaphore to control access to N identical resources.

**Prerequisites:** `m06-semaphores`

**Lab:** `synchronization`

### Monitors (`m06-monitors`)

A language construct that bundles shared data with procedures that execute mutually exclusively.

**Learning objectives**

- Explain monitor structure and the entry queue.

**Prerequisites:** `m06-semaphores`

**Lab:** `synchronization`

### Condition Variables (`m06-condition-variables`)

wait() and signal() inside a monitor; signal-and-wait vs signal-and-continue.

**Learning objectives**

- Compare Hoare and Mesa monitor semantics and explain why waits belong in loops.

**Prerequisites:** `m06-monitors`

**Lab:** `synchronization`

### Atomic Operations (`m06-atomic-operations`)

Indivisible hardware operations and atomic variables.

**Learning objectives**

- Explain why count++ is not atomic and how atomic increment fixes it.

**Prerequisites:** `m06-race-conditions`

**Lab:** `synchronization`

### Test-and-Set (`m06-test-and-set`)

An atomic instruction that reads and sets a word.

**Learning objectives**

- Build a spinlock from test_and_set and check which requirements it satisfies.

**Prerequisites:** `m06-atomic-operations`

**Lab:** `synchronization`

### Compare-and-Swap (`m06-compare-and-swap`)

An atomic conditional update; basis of lock-free algorithms.

**Learning objectives**

- Use CAS to implement a lock and an atomic counter.

**Prerequisites:** `m06-atomic-operations`

**Lab:** `synchronization`

### Producer–Consumer Problem (`m06-producer-consumer`)

Bounded buffer shared by producers and consumers.

**Learning objectives**

- Solve the bounded-buffer problem with semaphores and observe blocking when full/empty.

**Prerequisites:** `m06-counting-semaphores`

**Lab:** `synchronization`

### Readers–Writers Problem (`m06-readers-writers`)

Many readers or one writer; reader- and writer-preference variants.

**Learning objectives**

- Simulate both preference variants and show which side can starve.

**Prerequisites:** `m06-semaphores`

### Dining Philosophers Problem (`m06-dining-philosophers`)

Five philosophers, five forks: deadlock and starvation in resource acquisition.

**Learning objectives**

- Show the naive solution deadlocking and compare deadlock-free solutions.

**Prerequisites:** `m06-semaphores`

**Lab:** `synchronization`

### Sleeping Barber Problem (`m06-sleeping-barber`)

A barber, a waiting room with N chairs, and arriving customers.

**Learning objectives**

- Solve the sleeping barber problem with semaphores and simulate customer turn-away.

**Prerequisites:** `m06-counting-semaphores`

### Memory Barriers (`m06-memory-barriers`)

Instructions that prevent reordering of memory operations.

**Learning objectives**

- Explain why reordering breaks naive synchronization and how barriers restore ordering.

**Prerequisites:** `m06-peterson`

## Module 7: Deadlocks

How sets of processes block each other forever, how to model the situation with graphs and matrices, and how to prevent, avoid, detect and recover from it.

### Deadlock Definition (`m07-definition`)

A set of processes each waiting for an event only another member can cause.

**Learning objectives**

- Define deadlock and distinguish it from starvation and livelock.

**Prerequisites:** `m06-semaphores`

**Lab:** `deadlocks`

### Necessary Conditions (`m07-necessary-conditions`)

The four Coffman conditions that must all hold for deadlock.

**Learning objectives**

- State the four necessary conditions and explain why all must hold simultaneously.

**Prerequisites:** `m07-definition`

**Lab:** `deadlocks`

### Mutual Exclusion (`m07-mutual-exclusion`)

At least one resource is non-sharable.

**Learning objectives**

- Explain which resources are inherently non-sharable.

**Prerequisites:** `m07-necessary-conditions`

**Lab:** `deadlocks`

### Hold and Wait (`m07-hold-and-wait`)

A process holds resources while waiting for more.

**Learning objectives**

- Recognise hold-and-wait in a resource allocation graph.

**Prerequisites:** `m07-necessary-conditions`

**Lab:** `deadlocks`

### No Preemption (`m07-no-preemption`)

Resources cannot be forcibly taken from a process.

**Learning objectives**

- Explain which resource types can and cannot be preempted safely.

**Prerequisites:** `m07-necessary-conditions`

**Lab:** `deadlocks`

### Circular Wait (`m07-circular-wait`)

A cycle of processes each waiting for the next.

**Learning objectives**

- Find a circular wait in a graph.

**Prerequisites:** `m07-necessary-conditions`

**Lab:** `deadlocks`

### Resource Allocation Graphs (`m07-rag`)

Process and resource vertices with request and assignment edges.

**Learning objectives**

- Build a RAG and decide whether a cycle implies deadlock for single- and multi-instance resources.

**Prerequisites:** `m07-necessary-conditions`

**Lab:** `deadlocks`

### Wait-For Graphs (`m07-wait-for-graph`)

A process-only graph derived from a single-instance RAG.

**Learning objectives**

- Derive a wait-for graph and detect deadlock by cycle search.

**Prerequisites:** `m07-rag`

### Deadlock Prevention (`m07-prevention`)

Design rules that make one necessary condition impossible.

**Learning objectives**

- Explain how each prevention strategy breaks a condition and its cost.

**Prerequisites:** `m07-necessary-conditions`

**Lab:** `deadlocks`

### Deadlock Avoidance (`m07-avoidance`)

Granting requests only if the system stays in a safe state.

**Learning objectives**

- Explain the difference between avoidance and prevention.

**Prerequisites:** `m07-safe-state`

**Lab:** `deadlocks`

### Deadlock Detection (`m07-detection`)

Periodically checking for deadlock with a detection algorithm.

**Learning objectives**

- Run the multi-instance detection algorithm on a given allocation.

**Prerequisites:** `m07-rag`

**Lab:** `deadlocks`

### Deadlock Recovery (`m07-recovery`)

Breaking a deadlock once it is detected.

**Learning objectives**

- Compare recovery by termination and by preemption.

**Prerequisites:** `m07-detection`

**Lab:** `deadlocks`

### Resource Preemption (`m07-resource-preemption`)

Victim selection, rollback and starvation when preempting resources.

**Learning objectives**

- Explain victim selection and rollback.

**Prerequisites:** `m07-recovery`

### Process Termination (`m07-process-termination`)

Aborting all deadlocked processes or one at a time.

**Learning objectives**

- Compare abort-all with abort-one-at-a-time.

**Prerequisites:** `m07-recovery`

**Lab:** `deadlocks`

### Banker’s Algorithm (`m07-bankers`)

Dijkstra’s avoidance algorithm for multiple resource instances.

**Learning objectives**

- Run the safety and resource-request algorithms step by step on Allocation, Max, Need and Available.

**Prerequisites:** `m07-safe-state`

**Lab:** `deadlocks`

### Safe State (`m07-safe-state`)

A state from which all processes can finish in some order.

**Learning objectives**

- Decide whether a state is safe.

**Prerequisites:** `m07-definition`

**Lab:** `deadlocks`

### Unsafe State (`m07-unsafe-state`)

A state with no safe sequence; not necessarily deadlocked.

**Learning objectives**

- Explain why unsafe does not mean deadlocked.

**Prerequisites:** `m07-safe-state`

**Lab:** `deadlocks`

### Safe Sequence (`m07-safe-sequence`)

An ordering in which each process’s needs can be met.

**Learning objectives**

- Find a safe sequence by hand and confirm it with the simulator.

**Prerequisites:** `m07-safe-state`

**Lab:** `deadlocks`

## Module 8: Memory Management

How the OS places processes in physical memory, translates their addresses, protects them from each other and fights fragmentation.

### Memory Management Fundamentals (`m08-fundamentals`)

Goals: relocation, protection, sharing, logical and physical organisation.

**Learning objectives**

- State the requirements a memory manager must satisfy.

**Prerequisites:** `m02-memory-hierarchy`

**Lab:** `memory`

### Logical Addresses (`m08-logical-addresses`)

Addresses generated by the CPU from the program’s point of view.

**Learning objectives**

- Explain what a logical address space is.

**Prerequisites:** `m08-fundamentals`

**Lab:** `memory`

### Physical Addresses (`m08-physical-addresses`)

Addresses seen by the memory unit.

**Learning objectives**

- Distinguish logical from physical addresses and explain the role of the MMU.

**Prerequisites:** `m08-logical-addresses`

**Lab:** `memory`

### Address Binding (`m08-address-binding`)

When symbolic and relocatable addresses become physical ones.

**Learning objectives**

- Explain the three binding times and their consequences.

**Prerequisites:** `m08-physical-addresses`

**Lab:** `memory`

### Compile-Time Binding (`m08-compile-time-binding`)

Absolute code generated when the load location is known.

**Learning objectives**

- Explain when compile-time binding is possible and its drawback.

**Prerequisites:** `m08-address-binding`

**Lab:** `memory`

### Load-Time Binding (`m08-load-time-binding`)

Relocatable code bound by the loader.

**Learning objectives**

- Explain what happens if the process must move after loading.

**Prerequisites:** `m08-address-binding`

**Lab:** `memory`

### Execution-Time Binding (`m08-execution-time-binding`)

Binding delayed to run time with hardware support.

**Learning objectives**

- Explain why execution-time binding requires an MMU.

**Prerequisites:** `m08-address-binding`

**Lab:** `memory`

### Relocation (`m08-relocation`)

Base (relocation) registers adding an offset to every address.

**Learning objectives**

- Translate addresses with a relocation register.

**Prerequisites:** `m08-execution-time-binding`

**Lab:** `memory`

### Memory Protection (`m08-protection`)

Base and limit registers checking every access.

**Learning objectives**

- Decide whether an access traps given base and limit values.

**Prerequisites:** `m08-relocation`

**Lab:** `memory`

### Contiguous Allocation (`m08-contiguous`)

Each process occupies one contiguous block.

**Learning objectives**

- Explain contiguous allocation and its fragmentation problems.

**Prerequisites:** `m08-protection`

**Lab:** `memory`

### Fixed Partitioning (`m08-fixed-partitioning`)

Memory divided into partitions at boot.

**Learning objectives**

- Simulate fixed partitions and measure internal fragmentation.

**Prerequisites:** `m08-contiguous`

**Lab:** `memory`

### Variable Partitioning (`m08-variable-partitioning`)

Partitions created to fit each process.

**Learning objectives**

- Simulate variable partitions and observe holes forming.

**Prerequisites:** `m08-contiguous`

**Lab:** `memory`

### First Fit (`m08-first-fit`)

Allocate the first hole large enough.

**Learning objectives**

- Simulate first-fit allocation and deallocation.

**Prerequisites:** `m08-variable-partitioning`

**Lab:** `memory`

### Best Fit (`m08-best-fit`)

Allocate the smallest hole large enough.

**Learning objectives**

- Simulate best fit and compare its leftover holes with first fit.

**Prerequisites:** `m08-first-fit`

**Lab:** `memory`

### Worst Fit (`m08-worst-fit`)

Allocate the largest hole.

**Learning objectives**

- Simulate worst fit and explain its rationale and results.

**Prerequisites:** `m08-first-fit`

**Lab:** `memory`

### Next Fit (`m08-next-fit`)

First fit starting from where the last search ended.

**Learning objectives**

- Simulate next fit and compare with first fit.

**Prerequisites:** `m08-first-fit`

**Lab:** `memory`

### Internal Fragmentation (`m08-internal-fragmentation`)

Unused space inside an allocated block.

**Learning objectives**

- Compute internal fragmentation for fixed partitions and paging.

**Prerequisites:** `m08-fixed-partitioning`

**Lab:** `memory`

### External Fragmentation (`m08-external-fragmentation`)

Free memory split into holes too small to use.

**Learning objectives**

- Compute external fragmentation and apply the 50-percent rule.

**Prerequisites:** `m08-variable-partitioning`

**Lab:** `memory`

### Compaction (`m08-compaction`)

Moving allocated blocks together to merge holes.

**Learning objectives**

- Simulate compaction and compute the amount of memory moved.

**Prerequisites:** `m08-external-fragmentation`

**Lab:** `memory`

### Paging (`m08-paging`)

Fixed-size pages mapped to frames; no external fragmentation.

**Learning objectives**

- Translate a logical address into page number and offset, then into a physical address.

**Prerequisites:** `m08-contiguous`

**Lab:** `memory`

### Page Tables (`m08-page-tables`)

Per-process tables mapping pages to frames, with valid and protection bits.

**Learning objectives**

- Read a page table and detect invalid accesses.

**Prerequisites:** `m08-paging`

**Lab:** `memory`

### Multilevel Page Tables (`m08-multilevel-page-tables`)

Hierarchical page tables for large address spaces.

**Learning objectives**

- Split an address into outer index, inner index and offset and compute table sizes.

**Prerequisites:** `m08-page-tables`

**Lab:** `memory`

### Hashed Page Tables (`m08-hashed-page-tables`)

Hash tables keyed by virtual page number with chaining.

**Learning objectives**

- Trace a hashed page-table lookup.

**Prerequisites:** `m08-page-tables`

**Lab:** `memory`

### Inverted Page Tables (`m08-inverted-page-tables`)

One entry per physical frame, searched by (pid, page).

**Learning objectives**

- Compare inverted page tables with per-process tables in size and lookup cost.

**Prerequisites:** `m08-page-tables`

**Lab:** `memory`

### Segmentation (`m08-segmentation`)

Variable-size logical segments with a segment table.

**Learning objectives**

- Translate (segment, offset) addresses and detect limit violations.

**Prerequisites:** `m08-protection`

**Lab:** `memory`

### Segmentation with Paging (`m08-segmentation-paging`)

Segments divided into pages (e.g. IA-32).

**Learning objectives**

- Trace a two-stage segment-then-page translation.

**Prerequisites:** `m08-segmentation`, `m08-paging`

**Lab:** `memory`

### Translation Lookaside Buffer (`m08-tlb`)

A cache of recent page-to-frame translations.

**Learning objectives**

- Simulate TLB hits and misses and compute effective access time.

**Prerequisites:** `m08-page-tables`

**Lab:** `memory`

### Address Translation (`m08-address-translation`)

The complete path from logical address to physical memory access.

**Learning objectives**

- Perform full address translation including TLB, page table and protection checks.

**Prerequisites:** `m08-tlb`

**Lab:** `memory`

### Swapping (`m08-swapping`)

Moving whole processes or pages between memory and backing store.

**Learning objectives**

- Explain swapping and compute its cost from transfer rates.

**Prerequisites:** `m08-contiguous`

**Lab:** `memory`

### Buddy System and Slab Allocation (`m08-buddy-slab`)

Kernel memory allocators: power-of-two buddies and object caches.

**Learning objectives**

- Simulate buddy allocation with splitting and coalescing.

**Prerequisites:** `m08-variable-partitioning`

**Lab:** `memory`

## Module 9: Virtual Memory

Running processes larger than physical memory: demand paging, page faults, replacement algorithms, frame allocation and thrashing.

### Virtual Memory Fundamentals (`m09-fundamentals`)

Separating logical memory from physical memory so only part of a program needs to be resident.

**Learning objectives**

- Explain the benefits of virtual memory and the role of backing store.

**Prerequisites:** `m08-paging`

**Lab:** `memory`

### Demand Paging (`m09-demand-paging`)

Loading pages only when they are referenced.

**Learning objectives**

- Explain lazy loading and the valid–invalid bit.

**Prerequisites:** `m09-fundamentals`

**Lab:** `memory`

### Page Faults (`m09-page-faults`)

The trap raised when a referenced page is not resident.

**Learning objectives**

- Count page faults for a reference string and compute effective access time.

**Prerequisites:** `m09-demand-paging`

**Lab:** `memory`

### Page Fault Handling (`m09-page-fault-handling`)

The steps the OS takes from trap to restarting the instruction.

**Learning objectives**

- Order the steps of page-fault handling.

**Prerequisites:** `m09-page-faults`

**Lab:** `memory`

### Copy-on-Write (`m09-copy-on-write`)

Sharing pages after fork() until one side writes.

**Learning objectives**

- Simulate copy-on-write after fork and count copied pages.

**Prerequisites:** `m09-demand-paging`, `m03-fork-exec`

**Lab:** `memory`

### Memory-Mapped Files (`m09-memory-mapped-files`)

Mapping file blocks into the virtual address space.

**Learning objectives**

- Explain how mmap turns file I/O into memory accesses.

**Prerequisites:** `m09-demand-paging`

**Lab:** `memory`

### Page Replacement (`m09-page-replacement`)

Choosing a victim frame when memory is full; dirty bits.

**Learning objectives**

- Explain the replacement procedure and the role of the modify bit.

**Prerequisites:** `m09-page-faults`

**Lab:** `memory`

### FIFO Replacement (`m09-fifo`)

Replace the page that has been resident longest.

**Learning objectives**

- Simulate FIFO and demonstrate Belady’s anomaly.

**Prerequisites:** `m09-page-replacement`

**Lab:** `memory`

### Optimal Replacement (`m09-optimal`)

Replace the page not used for the longest future time.

**Learning objectives**

- Simulate OPT and explain why it is a benchmark, not an implementable policy.

**Prerequisites:** `m09-page-replacement`

**Lab:** `memory`

### LRU Replacement (`m09-lru`)

Replace the least recently used page.

**Learning objectives**

- Simulate LRU and compare its implementation options (counters, stack).

**Prerequisites:** `m09-page-replacement`

**Lab:** `memory`

### Second Chance (`m09-second-chance`)

FIFO with a reference bit giving pages a second chance.

**Learning objectives**

- Simulate second-chance replacement.

**Prerequisites:** `m09-fifo`

**Lab:** `memory`

### Clock Algorithm (`m09-clock`)

Circular-buffer implementation of second chance; enhanced clock with dirty bit.

**Learning objectives**

- Simulate the clock hand and the enhanced (R, M) classes.

**Prerequisites:** `m09-second-chance`

**Lab:** `memory`

### LFU Replacement (`m09-lfu`)

Replace the page with the smallest reference count.

**Learning objectives**

- Simulate LFU and state its tie-breaking rule.

**Prerequisites:** `m09-page-replacement`

**Lab:** `memory`

### MFU Replacement (`m09-mfu`)

Replace the page with the largest reference count.

**Learning objectives**

- Simulate MFU and explain its rationale.

**Prerequisites:** `m09-lfu`

**Lab:** `memory`

### Working Sets (`m09-working-sets`)

The set of pages referenced in the last Δ references.

**Learning objectives**

- Compute working sets for a reference string and window Δ.

**Prerequisites:** `m09-locality`

**Lab:** `memory`

### Locality of Reference (`m09-locality`)

Temporal and spatial locality in program behaviour.

**Learning objectives**

- Recognise locality in a reference trace and explain why paging works.

**Prerequisites:** `m09-fundamentals`

**Lab:** `memory`

### Thrashing (`m09-thrashing`)

Spending more time paging than executing.

**Learning objectives**

- Demonstrate the utilization collapse as the degree of multiprogramming grows.

**Prerequisites:** `m09-working-sets`

**Lab:** `memory`

### Page Fault Frequency (`m09-pff`)

Controlling frame allocation using upper and lower fault-rate bounds.

**Learning objectives**

- Apply the PFF strategy to decide when to add or remove frames.

**Prerequisites:** `m09-thrashing`

**Lab:** `memory`

### Frame Allocation (`m09-frame-allocation`)

Equal and proportional allocation; minimum frames per process.

**Learning objectives**

- Compute equal and proportional frame allocations.

**Prerequisites:** `m09-page-replacement`

**Lab:** `memory`

### Global Replacement (`m09-global-replacement`)

A process may take frames from others.

**Learning objectives**

- Compare global with local replacement.

**Prerequisites:** `m09-frame-allocation`

**Lab:** `memory`

### Local Replacement (`m09-local-replacement`)

A process replaces only its own frames.

**Learning objectives**

- Explain the predictability advantage of local replacement.

**Prerequisites:** `m09-frame-allocation`

**Lab:** `memory`

### Prepaging (`m09-prepaging`)

Loading pages before they are referenced.

**Learning objectives**

- Decide whether prepaging pays off given the fraction of prepaged pages used.

**Prerequisites:** `m09-demand-paging`

**Lab:** `memory`

### Belady’s Anomaly (`m09-beladys-anomaly`)

More frames causing more page faults under FIFO.

**Learning objectives**

- Reproduce Belady’s anomaly and explain why stack algorithms are immune.

**Prerequisites:** `m09-fifo`

**Lab:** `memory`

## Module 10: File System Management

Files, directories, allocation methods, free-space management, metadata structures, protection, mounting and crash consistency.

### File Concepts (`m10-file-concepts`)

A file as a named collection of related information on secondary storage.

**Learning objectives**

- Define a file and its logical structure.

### File Attributes (`m10-file-attributes`)

Name, identifier, type, location, size, protection, timestamps.

**Learning objectives**

- List file attributes and where they are stored.

**Prerequisites:** `m10-file-concepts`

### File Operations (`m10-file-operations`)

Create, open, read, write, seek, close, delete, truncate; the open-file table.

**Learning objectives**

- Trace open-file tables (per-process and system-wide) through open, read and close.

**Prerequisites:** `m10-file-concepts`

### File Access Methods (`m10-access-methods`)

How data inside a file is read and written.

**Learning objectives**

- Compare sequential, direct and indexed access.

**Prerequisites:** `m10-file-operations`

### Sequential Access (`m10-sequential-access`)

Records processed in order with a current-position pointer.

**Learning objectives**

- Simulate sequential reads and rewinds.

**Prerequisites:** `m10-access-methods`

### Direct Access (`m10-direct-access`)

Fixed-length records read in any order by block number.

**Learning objectives**

- Compute block numbers for direct access.

**Prerequisites:** `m10-access-methods`

### Indexed Access (`m10-indexed-access`)

An index of keys pointing to blocks.

**Learning objectives**

- Trace an indexed lookup.

**Prerequisites:** `m10-access-methods`

### Directory Structures (`m10-directory-structures`)

Organising files by name.

**Learning objectives**

- Compare directory structures by naming, grouping and sharing.

**Prerequisites:** `m10-file-concepts`

### Single-Level Directories (`m10-single-level`)

One directory for all files.

**Learning objectives**

- Explain the naming problem of single-level directories.

**Prerequisites:** `m10-directory-structures`

### Two-Level Directories (`m10-two-level`)

A master directory with one directory per user.

**Learning objectives**

- Explain path names in a two-level directory.

**Prerequisites:** `m10-single-level`

### Tree-Structured Directories (`m10-tree`)

Arbitrary-depth hierarchy with absolute and relative paths.

**Learning objectives**

- Resolve absolute and relative paths in a directory tree.

**Prerequisites:** `m10-two-level`

### Acyclic-Graph Directories (`m10-acyclic-graph`)

Shared files and subdirectories without cycles.

**Learning objectives**

- Explain sharing via links and the dangling-pointer problem.

**Prerequisites:** `m10-tree`

### General-Graph Directories (`m10-general-graph`)

Directories with cycles; traversal and garbage collection.

**Learning objectives**

- Explain why cycles complicate traversal and deletion.

**Prerequisites:** `m10-acyclic-graph`

### Contiguous Allocation (`m10-contiguous-allocation`)

Each file occupies consecutive blocks.

**Learning objectives**

- Simulate contiguous allocation and observe external fragmentation.

**Prerequisites:** `m10-file-concepts`

### Linked Allocation (`m10-linked-allocation`)

Each block points to the next; FAT variant.

**Learning objectives**

- Trace a file through linked blocks and a FAT.

**Prerequisites:** `m10-contiguous-allocation`

### Indexed Allocation (`m10-indexed-allocation`)

An index block lists the file’s blocks; linked, multilevel and combined schemes.

**Learning objectives**

- Compute maximum file size for multilevel and combined index schemes.

**Prerequisites:** `m10-linked-allocation`

### Free-Space Management (`m10-free-space`)

Tracking which blocks are free.

**Learning objectives**

- Compare free-space methods by space and speed.

**Prerequisites:** `m10-contiguous-allocation`

### Bitmaps (`m10-bitmaps`)

One bit per block.

**Learning objectives**

- Find free blocks in a bitmap and compute bitmap size.

**Prerequisites:** `m10-free-space`

### Linked Free Lists (`m10-free-lists`)

Free blocks chained together; grouping and counting variants.

**Learning objectives**

- Simulate allocation from a free list.

**Prerequisites:** `m10-free-space`

### File Control Blocks (`m10-fcb`)

Per-file metadata structure.

**Learning objectives**

- List FCB contents and how open() uses them.

**Prerequisites:** `m10-file-attributes`

### Inodes (`m10-inodes`)

UNIX index nodes with direct, single-, double- and triple-indirect pointers.

**Learning objectives**

- Compute maximum file size and block lookups for an inode.

**Prerequisites:** `m10-fcb`, `m10-indexed-allocation`

### File Permissions (`m10-permissions`)

rwx for owner, group and others.

**Learning objectives**

- Decode and compute UNIX permission bits.

**Prerequisites:** `m10-inodes`

### File Protection (`m10-protection`)

Access lists, groups and passwords.

**Learning objectives**

- Compare protection schemes for files.

**Prerequisites:** `m10-permissions`

### Hard Links (`m10-hard-links`)

Multiple directory entries for one inode; link counts.

**Learning objectives**

- Trace link counts through link and unlink operations.

**Prerequisites:** `m10-inodes`

### Symbolic Links (`m10-symbolic-links`)

Files that store a path to another file.

**Learning objectives**

- Compare symbolic with hard links, including dangling links.

**Prerequisites:** `m10-hard-links`

### File-System Mounting (`m10-mounting`)

Attaching a file system at a mount point.

**Learning objectives**

- Resolve paths across mount points.

**Prerequisites:** `m10-tree`

### Journaling (`m10-journaling`)

Writing intended changes to a log before applying them.

**Learning objectives**

- Simulate a crash during a journaled update and replay the log.

**Prerequisites:** `m10-consistency`

### File-System Consistency (`m10-consistency`)

Metadata invariants and how crashes break them.

**Learning objectives**

- Identify inconsistencies a crash can cause and how fsck detects them.

**Prerequisites:** `m10-inodes`, `m10-free-space`

### File-System Recovery (`m10-recovery`)

Consistency checking, backups and restore.

**Learning objectives**

- Compare full, incremental and differential backup schemes.

**Prerequisites:** `m10-consistency`

## Module 11: Input and Output Management

How the OS talks to devices: controllers, drivers, polling, interrupts and DMA, blocking and asynchronous I/O, buffering, caching, spooling and device allocation.

### I/O Hardware (`m11-io-hardware`)

Ports, buses, controllers and device registers.

**Learning objectives**

- Describe the status, control, data-in and data-out registers of a device.

**Prerequisites:** `m02-io-controllers`

### I/O Software (`m11-io-software`)

Layered I/O software: handlers, drivers, device-independent layer, user libraries.

**Learning objectives**

- Trace an I/O request through each software layer.

**Prerequisites:** `m11-io-hardware`

### Device Controllers (`m11-device-controllers`)

Electronics that operate a device and present a register interface.

**Learning objectives**

- Explain the division of labour between controller and driver.

**Prerequisites:** `m11-io-hardware`

### Device Drivers (`m11-device-drivers`)

Kernel modules that translate generic requests into controller commands.

**Learning objectives**

- Explain the driver interface and why drivers are a major source of kernel bugs.

**Prerequisites:** `m11-device-controllers`

### Polling (`m11-polling`)

The CPU repeatedly reads a status register (busy-waiting).

**Learning objectives**

- Simulate polling and measure the CPU cycles it wastes.

**Prerequisites:** `m11-device-controllers`

### Interrupt-Driven I/O (`m11-interrupt-driven-io`)

The device interrupts the CPU when it is ready.

**Learning objectives**

- Simulate interrupt-driven I/O and compare its CPU use with polling.

**Prerequisites:** `m11-polling`, `m01-interrupts`

### DMA (`m11-dma`)

A DMA controller moves whole blocks, interrupting once at the end.

**Learning objectives**

- Compare programmed I/O, interrupt-driven I/O and DMA side by side.

**Prerequisites:** `m11-interrupt-driven-io`, `m02-dma`

### Blocking I/O (`m11-blocking-io`)

The calling process sleeps until the operation completes.

**Learning objectives**

- Trace process state during a blocking read.

**Prerequisites:** `m11-io-software`

### Non-Blocking I/O (`m11-non-blocking-io`)

Calls return immediately with whatever is available.

**Learning objectives**

- Compare non-blocking calls with blocking calls.

**Prerequisites:** `m11-blocking-io`

### Synchronous I/O (`m11-synchronous-io`)

The caller waits for completion before continuing.

**Learning objectives**

- Distinguish synchronous from blocking I/O.

**Prerequisites:** `m11-blocking-io`

### Asynchronous I/O (`m11-asynchronous-io`)

The call returns and completion is signalled later.

**Learning objectives**

- Compare asynchronous with non-blocking I/O.

**Prerequisites:** `m11-synchronous-io`

### Buffering (`m11-buffering`)

Single, double and circular buffers to absorb speed mismatches.

**Learning objectives**

- Simulate single and double buffering and compute the time saved.

**Prerequisites:** `m11-io-software`

### Caching (`m11-caching`)

Keeping copies of data in faster storage (buffer cache).

**Learning objectives**

- Distinguish a buffer from a cache.

**Prerequisites:** `m11-buffering`

### Spooling (`m11-spooling`)

Queueing output for devices that cannot interleave, such as printers.

**Learning objectives**

- Simulate a print spooler serving several processes.

**Prerequisites:** `m11-buffering`

### Interrupt Handling (`m11-interrupt-handling`)

Top halves and bottom halves; deferred work.

**Learning objectives**

- Explain why interrupt handlers are split into fast and deferred parts.

**Prerequisites:** `m11-interrupt-driven-io`

### I/O Scheduling (`m11-io-scheduling`)

Ordering pending I/O requests to improve efficiency and fairness.

**Learning objectives**

- Explain the goals of I/O scheduling and link to disk scheduling.

**Prerequisites:** `m11-io-software`

### Device Allocation (`m11-device-allocation`)

Dedicated, shared and virtual devices.

**Learning objectives**

- Classify devices by allocation policy.

**Prerequisites:** `m11-io-software`

### Device Reservation (`m11-device-reservation`)

Exclusive access to devices and its deadlock risk.

**Learning objectives**

- Explain device reservation and its relation to deadlock.

**Prerequisites:** `m11-device-allocation`, `m07-definition`

## Module 12: Disk and Storage Management

Magnetic disks and SSDs, access-time arithmetic, disk scheduling algorithms, RAID, reliability, formatting and swap space.

### Magnetic Disks (`m12-magnetic-disks`)

Platters, tracks, sectors, cylinders and heads.

**Learning objectives**

- Label disk geometry and compute capacity.

### SSDs (`m12-ssds`)

Flash pages and blocks, erase-before-write, wear levelling, FTL and TRIM.

**Learning objectives**

- Explain why SSD writes differ from HDD writes.

### Disk Architecture (`m12-disk-architecture`)

Logical block addressing and mapping to physical geometry.

**Learning objectives**

- Map logical block numbers to cylinder, head and sector.

**Prerequisites:** `m12-magnetic-disks`

### Disk Access Time (`m12-access-time`)

Access time = seek + rotational latency + transfer.

**Learning objectives**

- Compute disk access time for a request.

**Prerequisites:** `m12-disk-architecture`

### Seek Time (`m12-seek-time`)

Time to move the arm to the target track.

**Learning objectives**

- Estimate seek time and explain why scheduling reduces it.

**Prerequisites:** `m12-access-time`

### Rotational Latency (`m12-rotational-latency`)

Waiting for the sector to rotate under the head.

**Learning objectives**

- Compute average rotational latency from RPM.

**Prerequisites:** `m12-access-time`

### Transfer Time (`m12-transfer-time`)

Time to read or write the data once positioned.

**Learning objectives**

- Compute transfer time from transfer rate.

**Prerequisites:** `m12-access-time`

### Disk Scheduling (`m12-disk-scheduling`)

Ordering a request queue to reduce head movement.

**Learning objectives**

- Compute total head movement for a request queue under each algorithm.

**Prerequisites:** `m12-seek-time`

### FCFS Disk Scheduling (`m12-fcfs`)

Serve requests in arrival order.

**Learning objectives**

- Simulate FCFS disk scheduling.

**Prerequisites:** `m12-disk-scheduling`

### SSTF (`m12-sstf`)

Serve the request closest to the head.

**Learning objectives**

- Simulate SSTF and explain its starvation risk.

**Prerequisites:** `m12-fcfs`

### SCAN (`m12-scan`)

The elevator algorithm: sweep to the end, then reverse.

**Learning objectives**

- Simulate SCAN in both directions.

**Prerequisites:** `m12-fcfs`

### C-SCAN (`m12-c-scan`)

Sweep in one direction, return to the start without serving.

**Learning objectives**

- Simulate C-SCAN and state whether the return sweep is counted.

**Prerequisites:** `m12-scan`

### LOOK (`m12-look`)

SCAN that reverses at the last request instead of the disk end.

**Learning objectives**

- Simulate LOOK and compare with SCAN.

**Prerequisites:** `m12-scan`

### C-LOOK (`m12-c-look`)

C-SCAN that jumps back only as far as the lowest pending request.

**Learning objectives**

- Simulate C-LOOK and compare with C-SCAN.

**Prerequisites:** `m12-c-scan`, `m12-look`

### RAID (`m12-raid`)

Combining disks for performance and redundancy.

**Learning objectives**

- Compare RAID levels by capacity, performance and fault tolerance.

**Prerequisites:** `m12-magnetic-disks`

### RAID 0 (`m12-raid0`)

Block striping without redundancy.

**Learning objectives**

- Distribute blocks over a RAID 0 array.

**Prerequisites:** `m12-raid`

### RAID 1 (`m12-raid1`)

Mirroring.

**Learning objectives**

- Show how RAID 1 survives a disk failure.

**Prerequisites:** `m12-raid`

### RAID 5 (`m12-raid5`)

Striping with distributed parity.

**Learning objectives**

- Compute XOR parity and rebuild a failed disk.

**Prerequisites:** `m12-raid`

### RAID 6 (`m12-raid6`)

Striping with two independent parity blocks.

**Learning objectives**

- Explain why RAID 6 survives two simultaneous failures.

**Prerequisites:** `m12-raid5`

### RAID 10 (`m12-raid10`)

A stripe of mirrors.

**Learning objectives**

- Compare RAID 10 with RAID 5 for write performance and rebuild.

**Prerequisites:** `m12-raid0`, `m12-raid1`

### Storage Reliability (`m12-reliability`)

MTTF, mean time to data loss and error-correcting codes.

**Learning objectives**

- Compute mean time to data loss for a mirrored pair.

**Prerequisites:** `m12-raid`

### Bad Block Management (`m12-bad-blocks`)

Sector sparing and slipping.

**Learning objectives**

- Explain sector sparing and its effect on scheduling.

**Prerequisites:** `m12-disk-architecture`

### Disk Formatting (`m12-formatting`)

Low-level formatting, partitioning and logical formatting.

**Learning objectives**

- Order the steps that prepare a disk for use.

**Prerequisites:** `m12-disk-architecture`

### Boot Blocks (`m12-boot-blocks`)

The MBR/GPT boot code and partition table.

**Learning objectives**

- Explain how the boot block starts the bootstrap loader.

**Prerequisites:** `m12-formatting`, `m01-bootloaders`

### Swap Space (`m12-swap-space`)

Disk space used as an extension of main memory.

**Learning objectives**

- Compare swap files with swap partitions and trace a page swapped out and in.

**Prerequisites:** `m09-page-replacement`

## Module 13: Protection and Security

Protection mechanisms inside the OS and defences against external threats, demonstrated with safe, conceptual simulations.

### Security Fundamentals (`m13-fundamentals`)

Confidentiality, integrity and availability; threats, vulnerabilities and attacks.

**Learning objectives**

- Distinguish protection from security and define the CIA triad.

### Protection Domains (`m13-protection-domains`)

Sets of (object, rights) pairs and domain switching.

**Learning objectives**

- Model domains and domain switching with an access matrix.

**Prerequisites:** `m13-fundamentals`

### Authentication (`m13-authentication`)

Proving identity: passwords, salted hashes, multi-factor authentication.

**Learning objectives**

- Trace a salted-hash password check.

**Prerequisites:** `m13-fundamentals`

### Authorization (`m13-authorization`)

Deciding what an authenticated subject may do.

**Learning objectives**

- Evaluate authorization decisions against a policy.

**Prerequisites:** `m13-authentication`

### Access Control (`m13-access-control`)

Discretionary, mandatory and role-based access control.

**Learning objectives**

- Compare DAC, MAC and RBAC.

**Prerequisites:** `m13-authorization`

### Access Control Lists (`m13-acls`)

Columns of the access matrix stored with objects.

**Learning objectives**

- Evaluate an ACL for a request.

**Prerequisites:** `m13-protection-domains`

### Capability-Based Security (`m13-capabilities`)

Rows of the access matrix held by subjects as unforgeable tokens.

**Learning objectives**

- Compare capabilities with ACLs, including revocation.

**Prerequisites:** `m13-acls`

### User and Kernel Mode (`m13-user-kernel-mode`)

Mode switching as the foundation of OS protection.

**Learning objectives**

- Explain how dual mode protects the kernel from user code.

**Prerequisites:** `m01-user-kernel-mode`

### Privilege Levels (`m13-privilege-levels`)

Protection rings (x86 rings 0–3) and exception levels (ARM EL0–EL3).

**Learning objectives**

- Map OS components to privilege rings.

**Prerequisites:** `m13-user-kernel-mode`

### Memory Protection (`m13-memory-protection`)

Page permissions, NX bit and address-space separation.

**Learning objectives**

- Explain how page-level permissions stop code execution from data pages.

**Prerequisites:** `m08-page-tables`

### Process Isolation (`m13-process-isolation`)

Separate address spaces and controlled IPC.

**Learning objectives**

- Explain how virtual memory isolates processes.

**Prerequisites:** `m13-memory-protection`

### File Permissions (`m13-file-permissions`)

Permission bits, setuid and least privilege.

**Learning objectives**

- Evaluate file-access decisions including setuid programs.

**Prerequisites:** `m10-permissions`

### Encryption Fundamentals (`m13-encryption`)

Symmetric and asymmetric encryption, hashing and digital signatures.

**Learning objectives**

- Distinguish symmetric, asymmetric and hash functions and their uses in an OS.

**Prerequisites:** `m13-fundamentals`

### Secure Boot (`m13-secure-boot`)

Verifying each boot stage’s signature in a chain of trust.

**Learning objectives**

- Trace the chain of trust and what happens when a signature check fails.

**Prerequisites:** `m01-booting`, `m13-encryption`

### Trusted Execution (`m13-trusted-execution`)

TPMs, measured boot and secure enclaves.

**Learning objectives**

- Explain measured boot and attestation.

**Prerequisites:** `m13-secure-boot`

### Security Threats (`m13-threats`)

Program threats and system/network threats.

**Learning objectives**

- Classify common OS-level threats.

**Prerequisites:** `m13-fundamentals`

### Malware Fundamentals (`m13-malware`)

Viruses, worms, trojans, ransomware and rootkits.

**Learning objectives**

- Distinguish malware types by how they spread and persist.

**Prerequisites:** `m13-threats`

### Privilege Escalation (`m13-privilege-escalation`)

Gaining higher privileges than granted.

**Learning objectives**

- Explain conceptually how privilege escalation breaks the protection model and which mechanisms limit it.

**Prerequisites:** `m13-privilege-levels`

### Buffer Overflow Fundamentals (`m13-buffer-overflow`)

How unchecked writes corrupt the stack, and the OS defences: stack canaries, NX, ASLR.

**Learning objectives**

- Show conceptually how an overflow overwrites a return address and how each defence stops it.

**Prerequisites:** `m02-stack-pointer`

### Sandboxing (`m13-sandboxing`)

Restricting a process to a minimal set of resources.

**Learning objectives**

- Explain how sandboxes restrict system calls and file access.

**Prerequisites:** `m13-process-isolation`

### OS Security Mechanisms (`m13-os-security-mechanisms`)

Auditing, logging, SELinux/AppArmor, Windows integrity levels.

**Learning objectives**

- Compare mandatory access control frameworks in Linux and Windows.

**Prerequisites:** `m13-access-control`

## Module 14: Virtualization and Cloud Computing

Hypervisors, virtual machines and containers: how one physical machine is shared safely between many isolated environments.

### Virtualization Fundamentals (`m14-fundamentals`)

Abstracting hardware so several OS instances share one machine; Popek–Goldberg requirements.

**Learning objectives**

- State the Popek–Goldberg requirements for virtualization.

**Prerequisites:** `m01-virtual-machines`

### Hypervisors (`m14-hypervisors`)

The virtual machine monitor that multiplexes hardware among guests.

**Learning objectives**

- Explain the role of the hypervisor and trap-and-emulate.

**Prerequisites:** `m14-fundamentals`

### Type 1 Hypervisors (`m14-type1`)

Bare-metal hypervisors (Xen, ESXi, Hyper-V).

**Learning objectives**

- Explain the Type 1 architecture.

**Prerequisites:** `m14-hypervisors`

### Type 2 Hypervisors (`m14-type2`)

Hosted hypervisors (VirtualBox, VMware Workstation).

**Learning objectives**

- Compare Type 1 with Type 2 hypervisors.

**Prerequisites:** `m14-hypervisors`

### Full Virtualization (`m14-full-virtualization`)

Unmodified guests via trap-and-emulate or binary translation.

**Learning objectives**

- Explain binary translation for non-virtualizable instructions.

**Prerequisites:** `m14-hypervisors`

### Para-Virtualization (`m14-paravirtualization`)

Guests modified to call the hypervisor through hypercalls.

**Learning objectives**

- Compare paravirtualization with full virtualization.

**Prerequisites:** `m14-full-virtualization`

### Hardware-Assisted Virtualization (`m14-hardware-assisted`)

Intel VT-x / AMD-V, nested page tables.

**Learning objectives**

- Explain VM entry/exit and nested paging.

**Prerequisites:** `m14-full-virtualization`

### Virtual Machines (`m14-virtual-machines`)

vCPUs, virtual memory, virtual devices and VM lifecycle including live migration.

**Learning objectives**

- Trace a VM’s lifecycle and the steps of live migration.

**Prerequisites:** `m14-hypervisors`

### Containers (`m14-containers`)

OS-level virtualization sharing one kernel.

**Learning objectives**

- Explain how containers differ from VMs.

**Prerequisites:** `m14-virtual-machines`

### Container Isolation (`m14-container-isolation`)

Combining namespaces, cgroups, capabilities and seccomp.

**Learning objectives**

- Explain the layers of container isolation and their limits.

**Prerequisites:** `m14-namespaces`, `m14-cgroups`

### Namespaces (`m14-namespaces`)

Per-container views of PIDs, mounts, network, users and more.

**Learning objectives**

- Show how PID namespaces give a container its own PID 1.

**Prerequisites:** `m14-containers`

### Control Groups (`m14-cgroups`)

Kernel limits and accounting for CPU, memory and I/O.

**Learning objectives**

- Simulate cgroup CPU and memory limits.

**Prerequisites:** `m14-containers`

### Virtual Networking (`m14-virtual-networking`)

Virtual NICs, bridges, NAT and overlay networks.

**Learning objectives**

- Trace a packet between two VMs on a virtual bridge.

**Prerequisites:** `m14-virtual-machines`

### Virtual Storage (`m14-virtual-storage`)

Disk images, thin provisioning and snapshots.

**Learning objectives**

- Explain thin provisioning and copy-on-write snapshots.

**Prerequisites:** `m14-virtual-machines`

### Cloud Computing Fundamentals (`m14-cloud-fundamentals`)

IaaS, PaaS, SaaS, elasticity and multi-tenancy.

**Learning objectives**

- Map cloud service models to the layers they manage.

**Prerequisites:** `m14-virtual-machines`

### VM versus Container (`m14-vm-vs-container`)

Isolation strength, start-up time, density and overhead.

**Learning objectives**

- Compare VMs and containers on isolation, overhead and start-up time.

**Prerequisites:** `m14-containers`

## Module 15: Distributed Operating Systems

Making many networked computers cooperate: communication, RPC, distributed files, clocks, mutual exclusion, replication and fault tolerance.

### Distributed Systems Fundamentals (`m15-fundamentals`)

Goals: resource sharing, transparency, openness, scalability.

**Learning objectives**

- List the goals and challenges of distributed systems.

### Distributed OS Concepts (`m15-dos-concepts`)

Distributed OS versus network OS; types of transparency.

**Learning objectives**

- Compare a distributed OS with a network OS.

**Prerequisites:** `m15-fundamentals`

### Client–Server Architecture (`m15-client-server`)

Servers providing services to clients over a network.

**Learning objectives**

- Trace a client–server request–response exchange.

**Prerequisites:** `m15-fundamentals`

### Peer-to-Peer Architecture (`m15-p2p`)

Nodes acting as both clients and servers.

**Learning objectives**

- Compare peer-to-peer with client–server architecture.

**Prerequisites:** `m15-client-server`

### Distributed Communication (`m15-communication`)

Message passing over networks; failures and delivery semantics.

**Learning objectives**

- Simulate message passing with loss and explain at-most-once and at-least-once semantics.

**Prerequisites:** `m03-message-passing`

### Remote Procedure Calls (`m15-rpc`)

Stubs, marshalling and binding.

**Learning objectives**

- Trace an RPC through client stub, network and server stub.

**Prerequisites:** `m15-communication`

### Distributed File Systems (`m15-dfs`)

NFS-style remote file access, caching and naming.

**Learning objectives**

- Explain caching and consistency in a distributed file system.

**Prerequisites:** `m10-file-operations`

### Distributed Scheduling (`m15-distributed-scheduling`)

Placing work on nodes; process migration.

**Learning objectives**

- Compare sender- and receiver-initiated load sharing.

**Prerequisites:** `m04-fundamentals`

### Clock Synchronization (`m15-clock-sync`)

Physical clock sync (Cristian, Berkeley, NTP) and logical clocks (Lamport, vector).

**Learning objectives**

- Compute Lamport and vector timestamps for a message trace.

**Prerequisites:** `m15-communication`

### Distributed Mutual Exclusion (`m15-mutual-exclusion`)

Centralized, Ricart–Agrawala and token-ring algorithms.

**Learning objectives**

- Simulate distributed mutual exclusion and count messages per entry.

**Prerequisites:** `m15-clock-sync`, `m06-mutual-exclusion`

### Fault Tolerance (`m15-fault-tolerance`)

Failure models, detection and recovery.

**Learning objectives**

- Classify failures and explain heartbeat-based detection.

**Prerequisites:** `m15-fundamentals`

### Replication (`m15-replication`)

Primary-backup and quorum replication.

**Learning objectives**

- Apply quorum rules R + W > N.

**Prerequisites:** `m15-fault-tolerance`

### Consistency (`m15-consistency`)

Strong, sequential, causal and eventual consistency.

**Learning objectives**

- Compare consistency models with example histories.

**Prerequisites:** `m15-replication`

### Distributed Deadlocks (`m15-distributed-deadlocks`)

Global wait-for graphs and edge-chasing detection.

**Learning objectives**

- Detect a distributed deadlock with a global wait-for graph.

**Prerequisites:** `m07-wait-for-graph`

### Load Balancing (`m15-load-balancing`)

Static and dynamic policies for spreading work.

**Learning objectives**

- Simulate round-robin and least-loaded balancing.

**Prerequisites:** `m15-distributed-scheduling`

### Scalability (`m15-scalability`)

Size, geographic and administrative scalability.

**Learning objectives**

- Identify scalability bottlenecks and techniques to remove them.

**Prerequisites:** `m15-fundamentals`

### Leader Election and Consensus (`m15-leader-election`)

Bully and ring election; introduction to consensus.

**Learning objectives**

- Simulate the bully election algorithm after a coordinator failure.

**Prerequisites:** `m15-fault-tolerance`

## Module 16: Real-Time Operating Systems

Systems in which correctness depends on timing: deadlines, periodic tasks, real-time scheduling, priority inversion and latency.

### Real-Time Systems (`m16-realtime-systems`)

Systems whose results must be produced within time constraints.

**Learning objectives**

- Define a real-time system and give examples.

**Prerequisites:** `m04-realtime-fundamentals`

### Hard Real-Time Systems (`m16-hard`)

Missing a deadline is a system failure.

**Learning objectives**

- Identify hard real-time applications.

**Prerequisites:** `m16-realtime-systems`

### Soft Real-Time Systems (`m16-soft`)

Late results lose value gradually.

**Learning objectives**

- Compare soft with hard real-time systems.

**Prerequisites:** `m16-hard`

### Firm Real-Time Systems (`m16-firm`)

Late results are worthless but occasional misses are tolerable.

**Learning objectives**

- Distinguish firm deadlines from hard and soft deadlines.

**Prerequisites:** `m16-soft`

### Tasks and Deadlines (`m16-tasks-deadlines`)

Release time, execution time, relative and absolute deadline.

**Learning objectives**

- Annotate a job with release, start, finish and deadline.

**Prerequisites:** `m16-realtime-systems`

**Lab:** `realtime-scheduling`

### Periodic Tasks (`m16-periodic`)

Tasks released at fixed intervals.

**Learning objectives**

- Compute utilization and hyperperiod for a periodic task set.

**Prerequisites:** `m16-tasks-deadlines`

**Lab:** `realtime-scheduling`

### Aperiodic Tasks (`m16-aperiodic`)

Tasks released at unpredictable times; sporadic tasks and servers.

**Learning objectives**

- Explain how a polling or deferrable server handles aperiodic work.

**Prerequisites:** `m16-periodic`

### Real-Time Scheduling (`m16-rt-scheduling`)

Static versus dynamic priority real-time scheduling.

**Learning objectives**

- Compare static- and dynamic-priority real-time schedulers.

**Prerequisites:** `m16-periodic`

**Lab:** `realtime-scheduling`

### Rate Monotonic Scheduling (`m16-rms`)

In-depth RMS: optimality among fixed-priority schedulers, utilization bound.

**Learning objectives**

- Prove why RMS is optimal among fixed-priority schedulers for implicit deadlines.

**Prerequisites:** `m04-rms`

**Lab:** `realtime-scheduling`

### Earliest Deadline First (`m16-edf`)

In-depth EDF: optimality, overload behaviour.

**Learning objectives**

- Explain EDF’s domino effect under overload.

**Prerequisites:** `m04-edf`

**Lab:** `realtime-scheduling`

### Priority Inversion (`m16-priority-inversion`)

A high-priority task waiting on a lock held by a low-priority task while a medium task runs.

**Learning objectives**

- Simulate unbounded priority inversion (the Mars Pathfinder scenario).

**Prerequisites:** `m06-mutex`, `m04-priority`

### Priority Inheritance (`m16-priority-inheritance`)

The lock holder temporarily inherits the waiter’s priority; priority ceiling protocol.

**Learning objectives**

- Compare the same scenario with no protocol, inheritance and priority ceiling.

**Prerequisites:** `m16-priority-inversion`

### Interrupt Latency (`m16-interrupt-latency`)

Time from interrupt to start of the handler; dispatch latency.

**Learning objectives**

- Break down event latency into interrupt and dispatch latency.

**Prerequisites:** `m01-interrupts`, `m04-dispatch-latency`

### Response-Time Analysis (`m16-response-time-analysis`)

Exact schedulability test for fixed-priority tasks: Rᵢ = Cᵢ + Σ⌈Rᵢ/Tⱼ⌉Cⱼ.

**Learning objectives**

- Iterate the response-time equation to decide schedulability.

**Prerequisites:** `m16-rms`

**Lab:** `realtime-scheduling`

### Embedded OS Fundamentals (`m16-embedded-os`)

Small-footprint kernels such as FreeRTOS and Zephyr.

**Learning objectives**

- Describe typical RTOS features and constraints.

**Prerequisites:** `m16-realtime-systems`

## Module 17: Linux and Windows Internals

How two real operating systems implement the concepts of this course, with conceptual models clearly separated from implementation detail.

### Linux Architecture (`m17-linux-architecture`)

Monolithic modular kernel, system-call interface, user space.

**Learning objectives**

- Draw the Linux architecture and name its major subsystems.

**Prerequisites:** `m01-structures`

### Windows Architecture (`m17-windows-architecture`)

Hybrid design: HAL, kernel, executive, subsystems.

**Learning objectives**

- Draw the Windows architecture and name its layers.

**Prerequisites:** `m01-structures`

### Kernel Architecture (`m17-kernel-architecture`)

Comparing the Linux and Windows kernels’ structure.

**Learning objectives**

- Compare kernel structure, extensibility and driver models.

**Prerequisites:** `m17-linux-architecture`, `m17-windows-architecture`

### Process Management (`m17-process-management`)

task_struct and clone() versus EPROCESS and CreateProcess().

**Learning objectives**

- Compare process creation and representation in Linux and Windows.

**Prerequisites:** `m03-fork-exec`

### Thread Management (`m17-thread-management`)

Linux tasks/threads versus Windows ETHREAD.

**Learning objectives**

- Compare thread models in Linux and Windows.

**Prerequisites:** `m05-one-to-one`

### Memory Management (`m17-memory-management`)

Zones, buddy and slab allocators versus Windows memory manager and working sets.

**Learning objectives**

- Compare physical-memory management in Linux and Windows.

**Prerequisites:** `m08-buddy-slab`

### Virtual Memory (`m17-virtual-memory`)

Linux page cache and page reclaim versus Windows working-set trimming.

**Learning objectives**

- Compare page replacement approaches in Linux and Windows.

**Prerequisites:** `m09-clock`

### File Systems (`m17-file-systems`)

VFS, ext4 and Btrfs versus NTFS and ReFS.

**Learning objectives**

- Compare ext4 and NTFS metadata and journaling.

**Prerequisites:** `m10-journaling`

### System Calls (`m17-system-calls`)

syscall instruction, tables and the Native API.

**Learning objectives**

- Trace a file read through Linux and Windows system-call paths.

**Prerequisites:** `m01-syscall-interface`

### Device Drivers (`m17-device-drivers`)

Linux driver model versus Windows Driver Model / WDF.

**Learning objectives**

- Compare driver models and how drivers are loaded.

**Prerequisites:** `m11-device-drivers`

### Permissions (`m17-permissions`)

UNIX permissions, ACLs and capabilities versus Windows security descriptors and tokens.

**Learning objectives**

- Compare an access check in Linux and Windows.

**Prerequisites:** `m13-acls`

### Scheduling (`m17-scheduling`)

Linux CFS/EEVDF versus Windows priority-based preemptive scheduling.

**Learning objectives**

- Explain how CFS uses virtual runtime and how Windows boosts priorities.

**Prerequisites:** `m04-mlfq`

**Lab:** `cpu-scheduling`

### Boot Processes (`m17-boot-processes`)

GRUB → kernel → systemd versus Boot Manager → winload → ntoskrnl → smss.

**Learning objectives**

- Compare the Linux and Windows boot sequences.

**Prerequisites:** `m01-booting`

### Shell and Command Interpreter (`m17-shell`)

bash/zsh versus cmd.exe/PowerShell.

**Learning objectives**

- Compare object pipelines in PowerShell with text pipelines in bash.

**Prerequisites:** `m01-user-interface`

### System Utilities (`m17-system-utilities`)

ps, top, strace versus Task Manager, Process Explorer, ETW.

**Learning objectives**

- Map OS concepts to the utilities that expose them.

**Prerequisites:** `m17-process-management`

### Kernel Modules (`m17-kernel-modules`)

Loadable kernel modules in Linux versus Windows drivers.

**Learning objectives**

- Describe the lifecycle of a Linux kernel module.

**Prerequisites:** `m17-linux-architecture`

## Module 18: Advanced Operating Systems

Kernel design and synchronization, multiprocessor and NUMA systems, cache coherence and memory consistency, power management, observability and fault handling.

### Kernel Design (`m18-kernel-design`)

Design trade-offs: performance, isolation, verification (e.g. seL4).

**Learning objectives**

- Evaluate kernel designs against performance and reliability goals.

**Prerequisites:** `m01-structures`

### Kernel Modules (`m18-kernel-modules`)

Modular kernel construction.

**Learning objectives**

- Explain how modular kernels separate core and optional functionality.

**Prerequisites:** `m18-kernel-design`

### Loadable Kernel Modules (`m18-lkm`)

Loading, symbol resolution and unloading at run time.

**Learning objectives**

- Trace module loading and dependency resolution.

**Prerequisites:** `m18-kernel-modules`

### Kernel Synchronization (`m18-kernel-sync`)

Spinlocks, RCU, per-CPU data and preemption control inside the kernel.

**Learning objectives**

- Explain read-copy-update and when it beats locking.

**Prerequisites:** `m06-spinlocks`

### Multiprocessor Systems (`m18-multiprocessor`)

Scaling an OS across many CPUs.

**Learning objectives**

- Identify scalability problems in multiprocessor kernels.

**Prerequisites:** `m02-multiprocessor-architecture`

### Symmetric Multiprocessing (`m18-smp`)

All CPUs run the kernel and share memory.

**Learning objectives**

- Simulate SMP execution of several processes.

**Prerequisites:** `m18-multiprocessor`

### NUMA Architecture (`m18-numa`)

Memory access time depends on which node owns the memory.

**Learning objectives**

- Compute average access time under NUMA with local and remote ratios.

**Prerequisites:** `m18-smp`

### CPU Affinity (`m18-cpu-affinity`)

Keeping a process on the same CPU to reuse warm caches.

**Learning objectives**

- Compare soft and hard affinity and their interaction with load balancing.

**Prerequisites:** `m18-smp`, `m04-multiprocessor-scheduling`

### Cache Coherence (`m18-cache-coherence`)

Keeping private caches consistent: snooping and the MESI protocol.

**Learning objectives**

- Simulate MESI state transitions for a sequence of reads and writes.

**Prerequisites:** `m02-cache-levels`

### Memory Consistency (`m18-memory-consistency`)

Sequential consistency, TSO and relaxed models.

**Learning objectives**

- Decide which outcomes a memory model permits for a litmus test.

**Prerequisites:** `m18-cache-coherence`, `m06-memory-barriers`

### Power Management (`m18-power-management`)

ACPI states, DVFS, CPU idle states.

**Learning objectives**

- Explain P-states and C-states and their trade-offs.

**Prerequisites:** `m02-cpu-architecture`

### Energy-Aware Scheduling (`m18-energy-aware-scheduling`)

Placing work on cores to minimise energy (big.LITTLE).

**Learning objectives**

- Compare the energy of race-to-idle with slower execution.

**Prerequisites:** `m18-power-management`, `m04-fundamentals`

### OS Performance Monitoring (`m18-performance-monitoring`)

Counters, load averages, utilization and saturation metrics.

**Learning objectives**

- Interpret load average and CPU, memory and I/O metrics.

**Prerequisites:** `m17-system-utilities`

### System Tracing (`m18-tracing`)

Static and dynamic tracing: ftrace, eBPF, ETW.

**Learning objectives**

- Explain how dynamic tracing instruments a running kernel safely.

**Prerequisites:** `m18-performance-monitoring`

### Fault Handling (`m18-fault-handling`)

Kernel oops, panics, machine-check exceptions and watchdogs.

**Learning objectives**

- Trace how a kernel handles an unrecoverable fault.

**Prerequisites:** `m01-interrupts`

### Recovery Mechanisms (`m18-recovery`)

Checkpointing, crash dumps and microreboots.

**Learning objectives**

- Compare checkpoint/restart with microrebooting.

**Prerequisites:** `m18-fault-handling`

