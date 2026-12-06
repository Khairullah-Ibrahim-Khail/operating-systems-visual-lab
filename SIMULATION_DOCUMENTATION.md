# Simulation documentation

All engines are pure TypeScript modules in `src/simulations/` with no UI code. Each produces a list
of steps (one per operating-system event) with a full snapshot of the system state, plus summary
results. Tests are in `tests/simulations/`.

## 1. CPU scheduling (`src/simulations/cpu-scheduling/engine.ts`)

### Input
`ProcessSpec { id, arrival, burst, bursts?, priority, queue }` and `SchedulerConfig`
(`algorithm`, `quantum`, `contextSwitch`, `agingInterval`, `mlqQueues`, `mlfqQuanta`,
`cfsLatency`, `eevdfSlice`, `cpus`). `bursts` alternates CPU and I/O (`[4, 3, 2]` = CPU 4, I/O 3,
CPU 2). The meaning of `priority` depends on the algorithm: textbook priority (lower first), Linux
nice (−20…19), Linux real-time priority (1–99, higher first), Windows priority (1–31), SCHED_DEADLINE
relative deadline, lottery tickets. Input is validated by `validate.ts`.

### Execution logic (per time unit)
1. Arrivals join a ready queue (multi-core: placed by the OS's rule).
2. I/O completions wake processes (Windows: +2 boost, capped at 15).
3. Fair-class tick (CFS ideal slice / EEVDF slice), then quantum expiry.
4. Preemption by a strictly better process (per algorithm).
5. Dispatch: the scheduler selects; a context switch costs `contextSwitch` units except on the
   first dispatch.
6. Execute one unit; the I/O device serves the head of its queue in parallel.

Ties are broken by arrival time, then input order. Linux mode records `need_resched` before every
switch away from a running task.

### Algorithms
| Algorithm | Selection rule |
|---|---|
| FCFS | head of the queue |
| SJF / SRTF | shortest current burst / remaining time |
| Priority (NP / P) | best priority; aging raises waiting processes |
| Round Robin | head; quantum expiry requeues at the tail |
| HRRN | highest (waiting + burst) / burst |
| MLQ | highest non-empty queue, each with its own policy |
| MLFQ | highest level; using a full quantum demotes |
| Lottery | random ticket among ready processes (seeded, reproducible) each quantum |
| CFS | smallest `vruntime` (red-black tree leftmost); `vruntime += 1024 / weight` |
| EEVDF | earliest virtual deadline among eligible tasks (`vruntime ≤ V`); lag kept across sleep |
| SCHED_DEADLINE | earliest absolute deadline (`ready time + relative deadline`) |
| SCHED_FIFO / SCHED_RR | highest real-time priority; RR rotates equal priorities |
| Windows | highest current priority; quantum per level; boost decays one level per quantum |

### Multi-core placement and balancing
| Mode | Placement | Periodic balance |
|---|---|---|
| Theory, Linux CFS/EEVDF | least-loaded core; a waking task prefers its previous core | every 4 units if loads differ by ≥ 2 |
| Linux FIFO/RR/DEADLINE | idle core, else the core running the least urgent task | no |
| Windows | ideal processor if idle → last processor if idle → any idle → ideal | no |

An idle core always pulls waiting work from the busiest core. CFS re-bases `vruntime` on
migration; EEVDF keeps the lag.

### Formulas
- Turnaround = completion − arrival
- Waiting = turnaround − CPU time − I/O time
- Response = first run − arrival
- Utilization = busy time / (span × cores)

### Expected results (tests)
- Silberschatz and Stallings worked examples (FCFS, SJF, SRTF, Priority, RR) reproduce the
  published Gantt charts and averages.
- CFS: nice 0 vs nice 5 gets ≈ 3.06× the CPU; EEVDF runs only eligible tasks.
- SCHED_RR rotation, SCHED_FIFO preemption, Windows boost and decay, EDF preemption and missed
  deadlines, lottery shares within ±7% of ticket shares.
- Invariants on random workloads for every algorithm, single and multi-core: each process gets
  exactly its CPU time, never runs on two cores at once, waiting ≥ 0.

## 2. Recorded Linux traces (`traceReplay.ts`)

**Input:** text from `perf sched script`, `trace-cmd report` or ftrace. Events used:
`sched_switch`, `sched_wakeup`/`sched_waking`, `sched_wakeup_new`, `sched_migrate_task`,
`sched_process_exit`. Limits: 4 CPUs, 15 tasks, 400 events (longer traces show their first part).

**Logic:** the initial state is inferred from each task's first event; every event updates the
per-CPU current task, runqueues and sleepers. `prev_state` R = preempted, S/D/I = sleeping, X/Z =
exited. Times are milliseconds from the first event. Run, ready and sleep time are measured and add
up to each task's lifetime (tested). Nothing is simulated.

## 3. Real-time scheduling (`src/simulations/realtime/engine.ts`)

**Input:** periodic tasks `{ id, c, t, d?, phase? }`; algorithm `rms` or `edf`.

**Logic:** over one hyperperiod (lcm of periods + largest phase, capped at 240), each task releases
a job every T; the highest-priority ready job runs each unit (RMS: shorter period; EDF: earlier
absolute deadline). A job unfinished at its deadline is a miss and keeps running late.

**Analysis:**
- U = Σ Cᵢ / Tᵢ
- Liu & Layland bound n(2^{1/n} − 1) (sufficient for RMS with D = T)
- Response-time analysis: Rᵢ = Cᵢ + Σ_{j ∈ hp(i)} ⌈Rᵢ / Tⱼ⌉ Cⱼ, schedulable iff Rᵢ ≤ Dᵢ
- EDF (D = T): schedulable iff U ≤ 1

**Expected results (tests):** Silberschatz §5.6: RMS schedules (20/50, 35/100) and misses P2's
deadline at t = 80 for (25/50, 35/80); EDF meets every deadline on the latter; harmonic periods
reach U = 1 under RMS.
