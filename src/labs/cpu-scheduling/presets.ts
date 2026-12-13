import type { CpuAlgorithm, OsModel, ProcessSpec, SchedulerConfig } from '@/simulations/cpu-scheduling/types';

const P = (id: string, arrival: number, burst: number, priority = 1, queue = 0): ProcessSpec => ({ id, arrival, burst, priority, queue });

export interface CpuPreset {
  id: string;
  /** English label; presets are teaching datasets referenced by id from lessons. */
  label: string;
  processes: ProcessSpec[];
  config?: Partial<SchedulerConfig> & { algorithm?: CpuAlgorithm };
}

/** Datasets from standard textbooks plus scenarios that demonstrate one idea each. */
export const CPU_PRESETS: CpuPreset[] = [
  {
    id: 'stallings',
    label: 'Stallings workload (A–E, staggered arrivals)',
    processes: [P('A', 0, 3, 3), P('B', 2, 6, 2), P('C', 4, 4, 4), P('D', 6, 5, 1), P('E', 8, 2, 5)],
  },
  {
    id: 'convoy',
    label: 'Convoy effect (one long job first)',
    processes: [P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)],
    config: { algorithm: 'fcfs' },
  },
  {
    id: 'sjf-textbook',
    label: 'Silberschatz SJF example (all arrive at 0)',
    processes: [P('P1', 0, 6), P('P2', 0, 8), P('P3', 0, 7), P('P4', 0, 3)],
    config: { algorithm: 'sjf' },
  },
  {
    id: 'srtf-textbook',
    label: 'Silberschatz SRTF example',
    processes: [P('P1', 0, 8), P('P2', 1, 4), P('P3', 2, 9), P('P4', 3, 5)],
    config: { algorithm: 'srtf' },
  },
  {
    id: 'priority-textbook',
    label: 'Silberschatz priority example',
    processes: [P('P1', 0, 10, 3), P('P2', 0, 1, 1), P('P3', 0, 2, 4), P('P4', 0, 1, 5), P('P5', 0, 5, 2)],
    config: { algorithm: 'priority-np' },
  },
  {
    id: 'rr-textbook',
    label: 'Silberschatz Round Robin example (q = 4)',
    processes: [P('P1', 0, 24), P('P2', 0, 3), P('P3', 0, 3)],
    config: { algorithm: 'rr', quantum: 4 },
  },
  {
    id: 'starvation',
    label: 'Starvation: a stream of high-priority jobs',
    processes: [P('L', 0, 3, 5), P('H1', 0, 2, 1), P('H2', 2, 2, 1), P('H3', 4, 2, 1), P('H4', 6, 2, 1), P('H5', 8, 2, 1), P('H6', 10, 2, 1)],
    config: { algorithm: 'priority-p', agingInterval: 0 },
  },
  {
    id: 'mlq',
    label: 'Multilevel queue: interactive (queue 0) vs batch (queue 1)',
    processes: [P('B1', 0, 6, 1, 1), P('I1', 1, 2, 1, 0), P('I2', 2, 3, 1, 0), P('B2', 3, 4, 1, 1), P('I3', 8, 2, 1, 0)],
    config: { algorithm: 'mlq' },
  },
  {
    id: 'mlfq',
    label: 'MLFQ: one CPU-bound job, several short jobs',
    processes: [P('Long', 0, 12), P('S1', 1, 2), P('S2', 3, 1), P('S3', 6, 3)],
    config: { algorithm: 'mlfq', mlfqQuanta: [2, 4] },
  },
  {
    id: 'switch-cost',
    label: 'Context-switch cost with a tiny quantum',
    processes: [P('P1', 0, 6), P('P2', 0, 6), P('P3', 0, 6)],
    config: { algorithm: 'rr', quantum: 1, contextSwitch: 1 },
  },
  {
    id: 'io-mix',
    label: 'I/O-bound vs CPU-bound processes',
    processes: [
      { id: 'BATCH', arrival: 0, burst: 9, priority: 1, queue: 0 },
      { id: 'EDITOR', arrival: 0, burst: 1, priority: 1, queue: 0, bursts: [1, 3, 1, 3, 1] },
      { id: 'WEB', arrival: 1, burst: 3, priority: 1, queue: 0, bursts: [3, 2, 3] },
    ],
    config: { algorithm: 'rr', quantum: 3 },
  },
  {
    id: 'lottery',
    label: 'Lottery: 75 vs 25 tickets',
    // Priority column = tickets.
    processes: [P('A', 0, 40, 75), P('B', 0, 40, 25)],
    config: { algorithm: 'lottery', quantum: 1 },
  },
  {
    id: 'linux-desktop',
    label: 'Linux desktop: nice values and an interactive task',
    // Priority column = nice value (−20…19).
    processes: [
      { id: 'BUILD', arrival: 0, burst: 10, priority: 0, queue: 0 },
      { id: 'BACKUP', arrival: 0, burst: 6, priority: 10, queue: 0 },
      { id: 'EDITOR', arrival: 1, burst: 1, priority: 0, queue: 0, bursts: [1, 3, 1, 3, 1] },
      { id: 'AUDIO', arrival: 2, burst: 2, priority: -5, queue: 0, bursts: [2, 2, 2] },
    ],
    config: { algorithm: 'eevdf' },
  },
  {
    id: 'linux-rt',
    label: 'Linux real-time: SCHED_FIFO / SCHED_RR priorities',
    // Priority column = real-time priority sched_priority (1–99); a higher number runs first.
    // MOTOR and SENSOR share priority 50, so FIFO and RR treat them differently.
    processes: [
      { id: 'LOGGER', arrival: 0, burst: 5, priority: 10, queue: 0 },
      { id: 'MOTOR', arrival: 0, burst: 4, priority: 50, queue: 0 },
      { id: 'SENSOR', arrival: 1, burst: 3, priority: 50, queue: 0 },
      { id: 'AUDIO', arrival: 2, burst: 2, priority: 80, queue: 0, bursts: [2, 2, 2] },
    ],
    config: { algorithm: 'linux-fifo', quantum: 2 },
  },
  {
    id: 'linux-deadline',
    label: 'Linux SCHED_DEADLINE: relative deadlines',
    // Priority column = relative deadline of each job (time units after it becomes ready).
    processes: [
      { id: 'BATCH', arrival: 0, burst: 6, priority: 20, queue: 0 },
      { id: 'VIDEO', arrival: 0, burst: 3, priority: 6, queue: 0 },
      { id: 'AUDIO', arrival: 1, burst: 1, priority: 3, queue: 0, bursts: [1, 3, 1, 3, 1] },
      { id: 'CONTROL', arrival: 2, burst: 2, priority: 4, queue: 0 },
    ],
    config: { algorithm: 'linux-deadline' },
  },
  {
    id: 'windows-desktop',
    label: 'Windows desktop: I/O priority boost',
    // Priority column = Windows thread priority (1–31); 8 is "normal".
    processes: [
      { id: 'CALC', arrival: 0, burst: 10, priority: 8, queue: 0 },
      { id: 'UI', arrival: 0, burst: 1, priority: 8, queue: 0, bursts: [1, 2, 1, 2, 1] },
      { id: 'BACKUP', arrival: 1, burst: 5, priority: 6, queue: 0 },
    ],
    config: { algorithm: 'win-priority', quantum: 3 },
  },
];

/** The workload each operating-system model opens with. */
export const OS_PRESET: Record<OsModel, string> = { textbook: 'stallings', linux: 'linux-desktop', windows: 'windows-desktop' };

export const getPreset = (id: string | null) => CPU_PRESETS.find((p) => p.id === id);
