import type { RbSnapshotNode } from './rbtree';

export type CpuAlgorithm =
  | 'fcfs'
  | 'sjf'
  | 'srtf'
  | 'priority-np'
  | 'priority-p'
  | 'rr'
  | 'hrrn'
  | 'mlq'
  | 'mlfq'
  /** Lottery scheduling: every quantum, a random ticket picks the next process. */
  | 'lottery'
  // Linux
  | 'eevdf'
  | 'cfs'
  | 'linux-fifo'
  | 'linux-rr'
  /** SCHED_DEADLINE: earliest (absolute) deadline first. */
  | 'linux-deadline'
  /** Not simulated: a recorded Linux scheduler trace replayed step by step. */
  | 'linux-trace'
  // Windows
  | 'win-priority';

/** Textbook algorithms. */
export const CPU_ALGORITHMS: readonly CpuAlgorithm[] = ['fcfs', 'sjf', 'srtf', 'priority-np', 'priority-p', 'rr', 'hrrn', 'mlq', 'mlfq', 'lottery'];

export type OsModel = 'textbook' | 'linux' | 'windows';

/** Algorithms offered for each operating-system model. */
export const OS_ALGORITHMS: Record<OsModel, readonly CpuAlgorithm[]> = {
  textbook: CPU_ALGORITHMS,
  linux: ['eevdf', 'cfs', 'linux-deadline', 'linux-fifo', 'linux-rr', 'linux-trace'],
  windows: ['win-priority'],
};

export const ALL_ALGORITHMS: readonly CpuAlgorithm[] = [...OS_ALGORITHMS.textbook, ...OS_ALGORITHMS.linux, ...OS_ALGORITHMS.windows];

export const osOf = (a: CpuAlgorithm): OsModel => (OS_ALGORITHMS.linux.includes(a) ? 'linux' : OS_ALGORITHMS.windows.includes(a) ? 'windows' : 'textbook');

/**
 * What the Priority column means for each algorithm:
 * textbook — 0–99, lower number runs first; nice — Linux nice −20…19 (lower = more CPU);
 * rt — Linux real-time 1–99, higher runs first; win — Windows 1–31, higher runs first.
 */
export type PriorityKind = 'textbook' | 'nice' | 'rt' | 'win' | 'deadline' | 'tickets';
export function priorityKind(a: CpuAlgorithm): PriorityKind | null {
  if (a === 'priority-np' || a === 'priority-p') return 'textbook';
  if (a === 'cfs' || a === 'eevdf') return 'nice';
  if (a === 'linux-fifo' || a === 'linux-rr') return 'rt';
  if (a === 'win-priority') return 'win';
  if (a === 'linux-deadline') return 'deadline';
  if (a === 'lottery') return 'tickets';
  return null;
}
export const PRIORITY_RANGE: Record<PriorityKind, [number, number]> = { textbook: [0, 99], nice: [-20, 19], rt: [1, 99], win: [1, 31], deadline: [1, 200], tickets: [1, 100] };

export const PREEMPTIVE: ReadonlySet<CpuAlgorithm> = new Set(['srtf', 'priority-p', 'rr', 'mlq', 'mlfq', 'eevdf', 'cfs', 'linux-fifo', 'linux-rr', 'linux-deadline', 'linux-trace', 'win-priority', 'lottery']);

/** Linux sched_prio_to_weight: weight for nice −20 … +19 (nice 0 = 1024). */
export const NICE_TO_WEIGHT = [
  88761, 71755, 56483, 46273, 36291, 29154, 23254, 18705, 14949, 11916, 9548, 7620, 6100, 4904, 3906, 3121, 2501, 1991, 1586, 1277, 1024, 820, 655, 526, 423, 335, 272, 215, 172, 137,
  110, 87, 70, 56, 45, 36, 29, 23, 18, 15,
];
export const weightOfNice = (nice: number) => NICE_TO_WEIGHT[Math.max(-20, Math.min(19, Math.round(nice))) + 20];

export interface ProcessSpec {
  id: string;
  arrival: number;
  burst: number;
  /** Used by priority scheduling; see `priorityOrder`. */
  priority: number;
  /** Fixed queue index for MLQ (0 = highest-priority queue). */
  queue: number;
  /**
   * Optional CPU/I-O burst sequence: CPU, I/O, CPU, … (odd length, ends with a
   * CPU burst). When absent the process is a single CPU burst of `burst`.
   */
  bursts?: number[];
}

/** CPU bursts (even positions) and I/O bursts (odd positions) of a process. */
export function burstsOf(p: Pick<ProcessSpec, 'burst' | 'bursts'>): { cpu: number[]; io: number[] } {
  const all = p.bursts && p.bursts.length > 0 ? p.bursts : [p.burst];
  return { cpu: all.filter((_, i) => i % 2 === 0), io: all.filter((_, i) => i % 2 === 1) };
}

export interface MlqQueueConfig {
  policy: 'rr' | 'fcfs';
  quantum: number;
}

export interface SchedulerConfig {
  algorithm: CpuAlgorithm;
  /** Time quantum for Round Robin. */
  quantum: number;
  /** Context-switch (dispatch latency) cost in time units; 0 = ignore. */
  contextSwitch: number;
  /** `low-is-high`: priority 1 beats priority 5 (Silberschatz convention). */
  priorityOrder: 'low-is-high' | 'high-is-high';
  /** Aging for priority scheduling: every N units waited improves priority by 1. 0 = off. */
  agingInterval: number;
  /** MLQ queues, index 0 = highest priority. */
  mlqQueues: MlqQueueConfig[];
  /** MLFQ quanta for every level except the last, which is FCFS. */
  mlfqQuanta: number[];
  /** CFS sched_latency (time units = ms): the period in which every runnable task should run once. */
  cfsLatency: number;
  /** EEVDF base slice (sysctl_sched_base_slice), in time units. */
  eevdfSlice: number;
  /** Number of CPU cores (1–4). Each core has its own runqueue; a load balancer migrates tasks. */
  cpus?: number;
}

export const DEFAULT_CONFIG: SchedulerConfig = {
  algorithm: 'fcfs',
  quantum: 2,
  contextSwitch: 0,
  priorityOrder: 'low-is-high',
  agingInterval: 0,
  mlqQueues: [
    { policy: 'rr', quantum: 2 },
    { policy: 'fcfs', quantum: 1 },
  ],
  mlfqQuanta: [2, 4],
  cfsLatency: 6,
  eevdfSlice: 3,
};

export type SegmentKind = 'run' | 'idle' | 'switch';

export interface GanttSegment {
  start: number;
  end: number;
  kind: SegmentKind;
  /** Process running (or being switched in, for `switch`). */
  pid?: string;
  /** Core the segment belongs to (multi-core runs only). */
  cpu?: number;
}

export interface ProcessMetrics {
  id: string;
  arrival: number;
  /** Total CPU time over all CPU bursts. */
  burst: number;
  /** Total I/O service time over all I/O bursts. */
  io: number;
  priority: number;
  /** First time the process ran on the CPU. */
  firstRun: number;
  completion: number;
  /** CT − AT */
  turnaround: number;
  /** TAT − CPU − I/O: time spent neither running nor being served by the device. */
  waiting: number;
  /** first run − AT */
  response: number;
}

export interface CpuResult {
  processes: ProcessMetrics[];
  averages: { waiting: number; turnaround: number; response: number };
  gantt: GanttSegment[];
  /** Multi-core runs: one Gantt row per core. */
  cpuGantt?: GanttSegment[][];
  /** Number of cores simulated. */
  cpus: number;
  /** Multi-core runs: tasks moved between runqueues by the load balancer. */
  migrations: number;
  /** Work of the I/O device over time. */
  ioGantt: GanttSegment[];
  /** Time the last process completes. */
  makespan: number;
  firstArrival: number;
  busyTime: number;
  idleTime: number;
  switchTime: number;
  switchCount: number;
  preemptions: number;
  /** busy / (makespan − firstArrival) */
  utilization: number;
  /** processes / (makespan − firstArrival) */
  throughput: number;
}

/** Snapshot of the system at the end of one time unit. */
export interface CpuState {
  /** End of the tick just executed (0 for the initial state). */
  time: number;
  /** What the CPU did during [time − 1, time). */
  tick: { kind: SegmentKind; pid?: string } | null;
  readyQueues: string[][];
  pending: string[];
  completed: string[];
  remaining: Record<string, number>;
  /** Current queue level (MLQ/MLFQ). */
  level: Record<string, number>;
  /** Effective priority after aging (priority algorithms). */
  effectivePriority: Record<string, number>;
  /** Accumulated time spent in the ready queue so far. */
  waited: Record<string, number>;
  /** Metrics for processes that have completed by this time. */
  finished: Record<string, ProcessMetrics>;
  /** Processes waiting for (or being served by) the I/O device, head first. */
  deviceQueue: string[];
  /**
   * CPU status during the tick just executed: `user` while a process runs,
   * `kernel` while the dispatcher performs a context switch, `idle` when
   * nothing is ready (the idle loop). `slice`/`quantum` describe the timer.
   */
  cpu: { mode: 'user' | 'kernel' | 'idle' | null; slice: number; quantum: number | null };
}

/** What the system looks like at one instant of the event trace. */
export interface SceneState {
  time: number;
  pending: string[];
  readyQueues: string[][];
  cpu: {
    /** Process whose context is on the CPU (or being loaded). */
    pid: string | null;
    mode: 'user' | 'kernel' | 'idle';
    slice: number;
    quantum: number | null;
  };
  completed: string[];
  remaining: Record<string, number>;
  waited: Record<string, number>;
  effectivePriority: Record<string, number>;
  level: Record<string, number>;
  finished: Record<string, ProcessMetrics>;
  /** Processes waiting for (or being served by) the I/O device, head first. */
  deviceQueue: string[];
  /** Remaining time of each process's current I/O burst. */
  ioRemaining: Record<string, number>;
  /** Total CPU time each process still needs (all remaining CPU bursts). */
  cpuLeft: Record<string, number>;
  /** Multi-core runs: the core this step is about. */
  cpuIndex?: number;
  /** Multi-core runs: every core's state (index = core number). */
  cores?: Array<SceneState['cpu']>;
  /** Linux fair-class state (CFS / EEVDF): the runqueue's red-black tree and per-task values. */
  fair?: {
    vruntime: Record<string, number>;
    deadline: Record<string, number>;
    eligible: Record<string, boolean>;
    weight: Record<string, number>;
    /** EEVDF weighted average virtual runtime (V). */
    avg: number;
    tree: RbSnapshotNode | null;
    /** Tree key: virtual runtime (CFS) or virtual deadline (EEVDF, Linux ≥ 6.8). */
    keyedBy: 'vruntime' | 'deadline';
  };
}

export type TraceKind = 'arrival' | 'timer' | 'resched' | 'migrate' | 'preempt' | 'select' | 'switch' | 'dispatch' | 'run' | 'idle' | 'exit' | 'block' | 'wake';

/**
 * One OS event in the order it really happens: arrival → timer interrupt →
 * preemption → scheduler decision → context switch → dispatch → run → exit.
 * Consecutive run (or idle) time units with no event between them form one step.
 */
export interface TraceStep {
  kind: TraceKind;
  /** Start time of the event. */
  time: number;
  /** End time for spans (run, idle, switch). */
  end?: number;
  /** Event details, e.g. { pid, q, by, action }. */
  data: Record<string, string | number>;
  /** Scheduler decisions: every candidate with the value the policy compared. */
  candidates?: Array<{ pid: string; value: number }>;
  state: SceneState;
}
