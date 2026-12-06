# Operating Systems Visual Laboratory

An interactive laboratory for learning operating systems by **watching them work**. Every topic is a
simulation you can step through, with animation and a visual model of what happens inside the
machine: kernel structures, CPU modes, interrupts, queues, and the real terms each operating system
uses.

> Laptop or desktop browser recommended. The interface is in English.

## Features

### CPU Scheduling Lab
- **Theory | Linux | Windows switch.** The same workload can be run with classic course algorithms or
  with the scheduling rules of real operating systems. Each mode uses its own terms (process/PCB,
  task/`task_struct`, thread/`KTHREAD`) and never borrows the other's mechanisms.
  - **Theory:** FCFS, SJF, SRTF, Priority (preemptive / non-preemptive, aging), Round Robin, HRRN,
    Multilevel Queue, Multilevel Feedback Queue, Lottery.
  - **Linux:** EEVDF and CFS (with the live red-black runqueue), SCHED_DEADLINE (EDF),
    SCHED_FIFO, SCHED_RR, `need_resched` (the switch happens on return from the interrupt), and
    **replay of recorded traces** (`perf sched script`, `trace-cmd report`, ftrace).
  - **Windows:** priority scheduler with 32 levels and the I/O priority boost.
- **CPU and I/O bursts** with Waiting state and device queue.
- **1, 2 or 4 CPU cores** with per-CPU runqueues and the placement / balancing rules of each OS.
- **Two views of the machine:** an isometric 2D diagram and a rotatable 3D motherboard.
- Step-by-step explanation, numbered phases, event log, Gantt chart per CPU, process inspector,
  draggable playback controls.

### Process Lab
- Process creation and termination the way each OS does it: **Linux** `fork()` / `exec()` /
  `wait()` / `exit()`, zombies (`<defunct>`) and orphans adopted by PID 1; **Windows**
  `CreateProcess()`, waiting on process handles, process objects that live until the last handle
  closes, no re-parenting; **Theory** five-state and seven-state (suspension) models.
- Live process tree, state diagram with every process in its state, the program's source with
  the executing line highlighted, and a `task_struct` / `EPROCESS` / PCB inspector.

### IPC Lab
- Two processes and the kernel between them: pipes and named pipes (blocking when empty or
  full, end of file), POSIX message queues (message boundaries), shared memory (one physical page
  at two virtual addresses), signals (catch / ignore / default, SIGKILL cannot be caught), UNIX
  sockets — and the Windows equivalents (`CreatePipe`, `\.\pipe\…`, file mapping,
  `TerminateProcess`; Windows has no signals). Source of both processes with the executing line.

### Synchronization Lab
- Threads interleave one instruction at a time on shared data: race condition (lost update),
  mutex, test-and-set spinlock, Peterson's solution, compare-and-swap, counting semaphore,
  producer–consumer, condition variable, dining philosophers (deadlock detected).
- Code shown in each API (Theory / POSIX threads / Win32), with notes on futexes and critical
  sections; critical-section occupancy, lock owners and wait queues, interleaving strip.

### Deadlocks Lab
- Resource-allocation graphs: requests, assignments, cycles, the detection algorithm (a cycle
  without deadlock when resources have several instances), recovery by aborting a process,
  prevention by lock ordering.
- Banker's algorithm on Silberschatz's example: Allocation, Max, Need, Work, Finish, safe
  sequence; requests that are granted, must wait, or are denied as unsafe.

### Memory Lab
- Page replacement on a reference string — FIFO, Optimal, LRU, Clock (second chance), LFU, MFU —
  as the textbook grid, with the data each algorithm decides on (load time, last use, next use,
  reference bits and clock hand, counts); Belady's anomaly.
- Virtual memory on a 3D machine (CPU with MMU and TLB, DDR5 RAM showing every 4 KiB frame,
  NVMe SSD with program files and swap): the real x86-64 4-level page walk (PML4 → PDPT → PD → PT),
  page tables that occupy RAM frames, minor faults (zero-filled pages, page-cache hits), major faults
  (program file, swap), reclaim (clean pages dropped, anonymous pages swapped out), the process's
  memory map at real Linux / Windows addresses.
- Contiguous allocation: first, best, worst and next fit on a to-scale memory map; variable and
  fixed partitions; internal and external fragmentation; freeing with hole merging; compaction.

### Real-Time Scheduling Lab
- Periodic tasks (C, T, D, phase) under **Rate Monotonic** and **Earliest Deadline First**.
- Animated timeline with releases, deadlines and deadline misses; ready jobs in priority order.
- Schedulability: utilization, Liu & Layland bound, exact response-time analysis, EDF U ≤ 1.

### Curriculum
18 modules and 393 topics, from introduction to advanced topics. Each topic tracks content,
diagram, animation, simulation and tests; a completeness audit (a unit test) fails if the registry
claims something the code does not have. See [CURRICULUM.md](CURRICULUM.md) and
[VISUALIZATION_COVERAGE.md](VISUALIZATION_COVERAGE.md).

## Technologies

React 19, TypeScript, Vite, Tailwind CSS 4, three.js, framer-motion, Vitest + Testing Library.
Fonts: Iosevka (SIL Open Font License, bundled).

## Installation

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

## Development commands

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type-check and production build (`dist/`) |
| `npm test` | All tests (simulation engines, UI, curriculum audit) |
| `npm run typecheck` | TypeScript only |
| `npm run audit:curriculum` | Registry claims vs. code |
| `npm run docs` | Regenerate CURRICULUM.md and VISUALIZATION_COVERAGE.md |

## Project structure

```
src/
  app/              routes, layout, lab registry (labs.ts)
  curriculum/       modules, topics, statuses, completeness audit
  i18n/             message catalogue (locales/en)
  labs/             interactive labs (cpu-scheduling, realtime-scheduling, process, ipc, sync, deadlock, memory)
  simulations/      pure simulation engines, no UI (cpu-scheduling, realtime, process, ipc, sync, deadlock, memory)
  visualizations/   2D/3D scenes, charts, colours
  learning/         lesson content
tests/              engine, unit and integration tests
scripts/            documentation generator
```

## Usage

Open the home page and pick a lab. In the CPU Scheduling Lab choose Theory, Linux or Windows in
the header, pick an algorithm on the left, then press **Play** or step through the events. **Edit
processes** changes the workload (bursts like `4 3 2` mean CPU 4, I/O 3, CPU 2); the CPU switch in
the machine panel selects 1, 2 or 4 cores. To replay a real Linux trace choose **Linux → TRACE**
and **Load trace**:

```bash
sudo perf sched record -C 0-1 -- sleep 1
perf sched script > trace.txt
```

## Accuracy

Simulations follow the published algorithms (Silberschatz, *Operating System Concepts*; Stallings,
*Operating Systems*) and the Linux and Windows schedulers' documented behaviour. Every model states
its simplifications in the app. See [SIMULATION_DOCUMENTATION.md](SIMULATION_DOCUMENTATION.md).
