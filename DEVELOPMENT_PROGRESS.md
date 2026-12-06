# Development progress

_Last updated: 2026-12-06._ Topic-level status for all 393 topics is generated in
[VISUALIZATION_COVERAGE.md](VISUALIZATION_COVERAGE.md).

## Completed

### Platform
- React + TypeScript + Vite app with routing, light/dark theme, Iosevka font, curriculum registry
  (18 modules, 393 topics), completeness audit as a unit test, generated docs (`npm run docs`).
- Message catalogue with one folder per language (English only for now).

### Module 4 — CPU Scheduling (lab `cpu-scheduling`)
- Theory algorithms: FCFS, SJF, SRTF, Priority (NP/P, aging), RR, HRRN, MLQ, MLFQ, Lottery.
- Linux: EEVDF, CFS (red-black tree view), SCHED_DEADLINE (EDF), SCHED_FIFO, SCHED_RR,
  `need_resched`, Linux terminology, recorded-trace replay (perf / trace-cmd / ftrace).
- Windows: priority scheduler with I/O boost, Windows terminology.
- CPU and I/O bursts, Waiting state, device queue, context-switch cost.
- Multi-core (1/2/4) with per-OS placement and balancing; in-app note on simplifications.
- 2D isometric diagram and 3D motherboard; phases, event log, Gantt per CPU, inspector,
  draggable playback controls.

### Real-time scheduling (lab `realtime-scheduling`, Modules 4 and 16)
- RMS and EDF on periodic tasks over a hyperperiod; misses; utilization bound, response-time
  analysis, EDF test; animated timeline and ready-job queue.

### Module 3 — Process Management (lab `process-lifecycle`)
- fork/exec/wait/exit, zombie and orphan processes, re-parenting to PID 1 (Linux);
  CreateProcess, process handles, no re-parenting (Windows); five- and seven-state models.

### Module 3 — Inter-process communication (lab `ipc`)
- Pipes, named pipes, message queues, shared memory, signals, sockets (Linux); CreatePipe,
  named pipes, file mapping, TerminateProcess (Windows); message passing and shared memory (Theory).

### Module 6 — Synchronization (lab `synchronization`)
- Race condition, mutex, spinlock (test-and-set), Peterson, compare-and-swap, counting semaphore,
  producer–consumer, condition variable, dining philosophers; per-OS API names and notes.

### Module 7 — Deadlocks (lab `deadlocks`)
- Resource-allocation graphs (detection, recovery, prevention) and the Banker's algorithm
  (safety check, requests granted / waiting / denied), verified against Silberschatz.

### Modules 8–9 — Memory (lab `memory`)
- Page replacement (FIFO 15 / OPT 9 / LRU 12 faults on Silberschatz's string, Clock, LFU, MFU,
  Belady's anomaly) and address translation with TLB, page table, page faults and eviction.
- Virtual memory machine (3D/2D): x86-64 4-level walk, page tables in frames, minor/major faults,
  reclaim to swap, per-OS fault handling (Linux / Windows) and real address-space layouts.
- Contiguous allocation: first/best/worst/next fit (Silberschatz exercise), fixed and variable
  partitions, internal/external fragmentation, hole merging, compaction.

### Tests
183 tests: textbook worked examples, Linux/Windows behaviour, multi-core rules, trace replay,
real-time scheduling, UI integration, curriculum audit.

## Current work
- Module 5 — Threads lab (user and kernel threads, threading models).

## Remaining work
- Labs for the other modules (threads, synchronization, deadlocks, memory, virtual memory, file
  systems, I/O, disk scheduling, security, virtualization, distributed, advanced topics).
- Module 4: group fair-share scheduling; RMS optimality proof and EDF overload text.
- Publishing to GitHub (needs the owner's GitHub sign-in).

## Known issues and simplifications
- Linux multi-core: load = number of runnable tasks (not PELT); no scheduling domains; no cache
  cost after migration; one timer drawn for all cores.
- Windows multi-core: no processor groups, NUMA or core parking.
- SCHED_DEADLINE: no CBS throttling or admission control.
- Trace replay: up to 4 CPUs, 15 tasks, 400 events.
- 3D view with 4 CPUs is dense at small laptop sizes (zoom helps).
- Laptop/desktop layout only; English only.

## Next implementation tasks
1. Threads lab: user vs kernel threads, many-to-one / one-to-one / many-to-many, thread pools.
4. Memory: multilevel page tables; working sets and thrashing.
2. Synchronization: readers–writers, sleeping barber, memory barriers; deadlocks: wait-for graph drawing, resource preemption.
3. Threads lab (user vs kernel threads, threading models).
