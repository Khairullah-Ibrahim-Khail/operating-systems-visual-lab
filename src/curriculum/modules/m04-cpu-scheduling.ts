import type { CurriculumModule } from '../curriculum.types';
import { FULLY_IMPLEMENTED, makeTopicFactory, status } from '../registry/builders';

const t = makeTopicFactory('m04');
const LAB = 'cpu-scheduling';
/** The 3D scheduler lab: algorithms, queues, dispatcher, Linux and Windows. */
const SCHED_LAB = 'scheduling';
/** The 3D real-time lab (periodic tasks, RMS and EDF on the PC). */
const RT_LAB = 'realtime';

/** Content, diagram, lab and engine tests done; not yet checked against a published reference. */
const TESTED = status({
  content: 'completed',
  diagram: 'completed',
  animation: 'completed',
  simulation: 'completed',
  testing: 'completed',
});

/** Metric definitions: an interactive timeline diagram explains them better than an animation would. */
const METRIC = status(
  { content: 'completed', diagram: 'completed', animation: 'not-applicable', simulation: 'completed', testing: 'completed' },
  {
    verified: true,
    notApplicableReasons: {
      animation:
        'A metric is a fixed relationship between instants on a timeline. The interactive timeline diagram (drag the instants, watch the intervals) teaches it better than a scripted animation; the scheduler lab animates the metrics as they accumulate.',
    },
  },
);

export const module04: CurriculumModule = {
  id: 'm04',
  number: 4,
  title: 'CPU Scheduling',
  summary:
    'How the operating system decides which ready process gets the CPU next, how to measure that decision, and how classic and real-time algorithms trade fairness, throughput and responsiveness.',
  color: 'cpu',
  topics: [
    t(
      'fundamentals',
      'CPU Scheduling Fundamentals',
      'Why a multiprogrammed OS needs a scheduler, the CPU–I/O burst cycle, and where the short-term scheduler sits.',
      [
        'Describe the CPU–I/O burst cycle and why it makes multiprogramming worthwhile.',
        'Identify the four moments at which a scheduling decision can be made.',
        'Distinguish the scheduler (which process?) from the dispatcher (how to switch to it).',
      ],
      { prerequisites: ['m03-process-states', 'm03-ready-queue'], visualizations: ['flowchart', 'queue', 'cpu'], labId: SCHED_LAB, contentInLab: true, status: TESTED },
    ),
    t(
      'criteria',
      'Scheduling Criteria',
      'The measurable goals a scheduler optimises and why no single algorithm wins on all of them.',
      [
        'List the five classic criteria: CPU utilization, throughput, turnaround time, waiting time and response time.',
        'State which criteria should be maximised and which minimised.',
        'Compare algorithms on identical input and explain the trade-offs that appear.',
      ],
      { prerequisites: ['m04-fundamentals'], visualizations: ['comparison', 'table'], labId: SCHED_LAB, contentInLab: true, status: TESTED },
    ),
    t('cpu-utilization', 'CPU Utilization', 'The fraction of time the CPU spends doing useful work.', [
      'Compute CPU utilization from a Gantt chart, excluding idle and context-switch time.',
      'Explain why idle gaps and switch overhead lower utilization.',
    ], { prerequisites: ['m04-criteria'], visualizations: ['gantt', 'math'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('throughput', 'Throughput', 'The number of processes completed per unit of time.', [
      'Compute throughput for a finished schedule.',
      'Explain why throughput alone says nothing about how long individual processes wait.',
    ], { prerequisites: ['m04-criteria'], visualizations: ['gantt', 'math'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('turnaround-time', 'Turnaround Time', 'The total time from a process’s arrival to its completion.', [
      'Apply TAT = CT − AT for each process.',
      'Explain why turnaround includes both waiting and execution.',
    ], { prerequisites: ['m04-arrival-time', 'm04-completion-time'], visualizations: ['timeline', 'math'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('waiting-time', 'Waiting Time', 'The total time a process spends in the ready queue.', [
      'Apply WT = TAT − BT for each process.',
      'Recognise that a preempted process accumulates waiting time in several separate intervals.',
    ], { prerequisites: ['m04-turnaround-time', 'm04-burst-time'], visualizations: ['timeline', 'math'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('response-time', 'Response Time', 'The time from arrival until the process first gets the CPU.', [
      'Apply RT = first run − AT.',
      'Explain why interactive systems care more about response time than turnaround time.',
    ], { prerequisites: ['m04-arrival-time'], visualizations: ['timeline', 'math'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('arrival-time', 'Arrival Time', 'The instant a process enters the ready queue for the first time.', [
      'Read arrival times from a process table and place them on a timeline.',
      'Explain how staggered arrivals create idle CPU time.',
    ], { prerequisites: ['m04-fundamentals'], visualizations: ['timeline'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('burst-time', 'Burst Time', 'The amount of CPU time a process needs for its current CPU burst.', [
      'Define burst time and distinguish it from turnaround time.',
      'Explain why real schedulers can only estimate the next burst.',
    ], { prerequisites: ['m04-fundamentals'], visualizations: ['timeline'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t('completion-time', 'Completion Time', 'The instant a process finishes its last unit of CPU work.', [
      'Read completion times from a Gantt chart.',
      'Use completion time to derive turnaround and waiting times.',
    ], { prerequisites: ['m04-burst-time'], visualizations: ['timeline', 'gantt'], labId: SCHED_LAB, contentInLab: true, status: METRIC }),
    t(
      'preemptive',
      'Preemptive Scheduling',
      'Scheduling in which the OS may take the CPU away from a running process.',
      [
        'Define preemption and identify the events that trigger it (arrival of a better process, timer expiry).',
        'Compare the same workload under a preemptive and a non-preemptive policy.',
        'Explain the cost of preemption: context switches and shared-data races.',
      ],
      { prerequisites: ['m04-fundamentals'], visualizations: ['comparison', 'gantt'], labId: SCHED_LAB, contentInLab: true, status: TESTED },
    ),
    t(
      'non-preemptive',
      'Non-Preemptive Scheduling',
      'Scheduling in which a process keeps the CPU until it blocks or terminates.',
      [
        'Define non-preemptive (cooperative) scheduling.',
        'Explain the convoy effect and why it is a risk for non-preemptive policies.',
      ],
      { prerequisites: ['m04-fundamentals'], visualizations: ['comparison', 'gantt'], labId: SCHED_LAB, contentInLab: true, status: TESTED },
    ),
    t('fcfs', 'First-Come, First-Served (FCFS)', 'Run processes in arrival order, each to completion.', [
      'Simulate FCFS and compute every per-process metric.',
      'Demonstrate the convoy effect with one long process ahead of short ones.',
    ], { prerequisites: ['m04-non-preemptive', 'm04-waiting-time'], visualizations: ['gantt', 'queue', 'cpu', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('sjf', 'Shortest Job First (SJF)', 'Non-preemptively pick the ready process with the smallest burst.', [
      'Simulate SJF, including tie-breaking.',
      'Explain why SJF minimises average waiting time when all jobs are available together, and why that optimality depends on knowing burst lengths.',
    ], { prerequisites: ['m04-fcfs'], visualizations: ['gantt', 'queue', 'cpu', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('srtf', 'Shortest Remaining Time First (SRTF)', 'The preemptive version of SJF: always run the process with the least remaining time.', [
      'Simulate SRTF and identify every preemption.',
      'Compare SRTF with SJF on the same workload.',
    ], { prerequisites: ['m04-sjf', 'm04-preemptive'], visualizations: ['gantt', 'queue', 'cpu', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('priority', 'Priority Scheduling', 'Run the ready process with the highest priority, preemptively or not.', [
      'Simulate priority scheduling in both preemptive and non-preemptive forms.',
      'State the priority convention in use (here: lower number = higher priority, configurable).',
      'Explain how priority scheduling can starve low-priority processes.',
    ], { prerequisites: ['m04-fcfs'], visualizations: ['gantt', 'queue', 'cpu', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('round-robin', 'Round Robin (RR)', 'Give each ready process a fixed time quantum in circular order.', [
      'Simulate RR for different time quanta.',
      'State the queue-ordering convention when an arrival and a quantum expiry happen at the same instant.',
      'Explain how the quantum size trades response time against context-switch overhead.',
    ], { prerequisites: ['m04-fcfs', 'm04-preemptive'], visualizations: ['gantt', 'queue', 'cpu', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('mlq', 'Multilevel Queue (MLQ)', 'Partition processes into fixed queues, each with its own algorithm, scheduled by fixed priority between queues.', [
      'Simulate a two- or three-level MLQ with per-queue algorithms.',
      'Explain why fixed-priority MLQ can starve the lower queues.',
    ], { prerequisites: ['m04-round-robin', 'm04-priority'], visualizations: ['gantt', 'queue', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: TESTED }),
    t('mlfq', 'Multilevel Feedback Queue (MLFQ)', 'Let processes move between queues according to how they use the CPU.', [
      'Simulate MLFQ demotion when a process uses its full quantum.',
      'Explain how MLFQ approximates SJF without knowing burst lengths.',
      'Identify the parameters that define an MLFQ scheduler.',
    ], { prerequisites: ['m04-mlq'], visualizations: ['gantt', 'queue', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: TESTED }),
    t('hrrn', 'Highest Response Ratio Next (HRRN)', 'Non-preemptively pick the process with the highest (waiting + burst) / burst ratio.', [
      'Compute response ratios at each scheduling decision.',
      'Explain how HRRN favours short jobs while preventing starvation of long ones.',
    ], { prerequisites: ['m04-sjf'], visualizations: ['gantt', 'table', 'step-algorithm'], labId: SCHED_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('dispatcher', 'Dispatcher', 'The module that hands the CPU to the process the scheduler selected.', [
      'List the dispatcher’s steps: save context, switch address space, switch to user mode, jump to the saved program counter.',
      'Relate the dispatcher to the context switch studied in process management.',
    ], { prerequisites: ['m04-fundamentals', 'm03-context-switching'], visualizations: ['flowchart', 'cpu'], labId: SCHED_LAB, contentInLab: true, status: TESTED }),
    t('dispatch-latency', 'Dispatch Latency', 'The time the dispatcher takes to stop one process and start another.', [
      'Model context-switch overhead in a schedule and observe its effect on utilization and waiting time.',
      'Explain why a very small RR quantum performs badly once switch cost is included.',
    ], { prerequisites: ['m04-dispatcher'], visualizations: ['gantt', 'math'], labId: SCHED_LAB, contentInLab: true, status: TESTED }),
    t('starvation', 'Starvation', 'Indefinite postponement of a ready process.', [
      'Construct a workload in which a low-priority process starves.',
      'Identify which algorithms can starve processes and which cannot.',
    ], { prerequisites: ['m04-priority'], visualizations: ['comparison', 'gantt'], labId: SCHED_LAB, contentInLab: true, status: TESTED }),
    t('aging', 'Aging', 'Gradually raising the priority of processes that wait a long time.', [
      'Apply an aging rule and observe the starving process eventually run.',
      'Explain the trade-off between aggressive and gentle aging.',
    ], { prerequisites: ['m04-starvation'], visualizations: ['comparison', 'gantt'], labId: SCHED_LAB, contentInLab: true, status: TESTED }),
    t('realtime-fundamentals', 'Real-Time Scheduling Fundamentals', 'Scheduling periodic tasks so that every job meets its deadline.', [
      'Define period, execution time, deadline and utilization for a periodic task.',
      'Distinguish hard, firm and soft deadlines.',
    ], { prerequisites: ['m04-priority', 'm04-preemptive'], visualizations: ['timeline', 'math'], labId: RT_LAB, contentInLab: true, status: TESTED }),
    t('rms', 'Rate Monotonic Scheduling (RMS)', 'Static-priority real-time scheduling: shorter period means higher priority.', [
      'Simulate RMS over a hyperperiod and detect missed deadlines.',
      'Apply the Liu & Layland utilization bound n(2^{1/n} − 1) and explain that it is sufficient, not necessary.',
    ], { prerequisites: ['m04-realtime-fundamentals'], visualizations: ['timeline', 'gantt', 'math'], labId: RT_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    t('edf', 'Earliest Deadline First (EDF)', 'Dynamic-priority real-time scheduling: the job with the nearest deadline runs.', [
      'Simulate EDF and compare it with RMS on the same task set.',
      'State the EDF schedulability condition U ≤ 1 for implicit-deadline periodic tasks.',
    ], { prerequisites: ['m04-rms'], visualizations: ['timeline', 'gantt', 'math'], labId: RT_LAB, contentInLab: true, status: FULLY_IMPLEMENTED }),
    // ---- Added through curriculum cross-checking (Silberschatz ch. 5, Stallings ch. 9–10) ----
    t('multiprocessor-scheduling', 'Multiprocessor Scheduling', 'Scheduling across several CPUs: per-CPU vs shared queues, load balancing, processor affinity.', [
      'Compare a shared ready queue with per-processor queues.',
      'Explain push and pull migration and their conflict with processor affinity.',
    ], { prerequisites: ['m04-round-robin', 'm02-multicore-architecture'], visualizations: ['architecture', 'queue', 'gantt'], labId: LAB, contentInLab: true, status: TESTED }),
    t('fair-share', 'Lottery and Fair-Share Scheduling', 'Proportional-share schedulers that allocate CPU time by tickets or by group.', [
      'Simulate lottery scheduling and compare expected with observed shares.',
      'Explain how fair-share scheduling groups processes by user.',
    ], {
      prerequisites: ['m04-priority'],
      visualizations: ['comparison', 'math'],
      labId: SCHED_LAB,
      // Lottery scheduling is simulated (tickets, draws, expected vs observed shares); group fair-share is not yet.
      status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'in-progress', testing: 'completed' },
    }),
  ],
};
