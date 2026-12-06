import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m16');

export const module16: CurriculumModule = {
  id: 'm16',
  number: 16,
  title: 'Real-Time Operating Systems',
  summary: 'Systems in which correctness depends on timing: deadlines, periodic tasks, real-time scheduling, priority inversion and latency.',
  color: 'cpu',
  topics: [
    t('realtime-systems', 'Real-Time Systems', 'Systems whose results must be produced within time constraints.', 'Define a real-time system and give examples.', { prerequisites: ['m04-realtime-fundamentals'] }),
    t('hard', 'Hard Real-Time Systems', 'Missing a deadline is a system failure.', 'Identify hard real-time applications.', { prerequisites: ['m16-realtime-systems'], visualizations: ['comparison'] }),
    t('soft', 'Soft Real-Time Systems', 'Late results lose value gradually.', 'Compare soft with hard real-time systems.', { prerequisites: ['m16-hard'], visualizations: ['comparison'] }),
    t('firm', 'Firm Real-Time Systems', 'Late results are worthless but occasional misses are tolerable.', 'Distinguish firm deadlines from hard and soft deadlines.', { prerequisites: ['m16-soft'], visualizations: ['comparison'] }),
    t('tasks-deadlines', 'Tasks and Deadlines', 'Release time, execution time, relative and absolute deadline.', 'Annotate a job with release, start, finish and deadline.', { prerequisites: ['m16-realtime-systems'], visualizations: ['timeline'], labId: 'realtime-scheduling', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('periodic', 'Periodic Tasks', 'Tasks released at fixed intervals.', 'Compute utilization and hyperperiod for a periodic task set.', { prerequisites: ['m16-tasks-deadlines'], visualizations: ['timeline', 'math'], labId: 'realtime-scheduling', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('aperiodic', 'Aperiodic Tasks', 'Tasks released at unpredictable times; sporadic tasks and servers.', 'Explain how a polling or deferrable server handles aperiodic work.', { prerequisites: ['m16-periodic'], visualizations: ['timeline'] }),
    t('rt-scheduling', 'Real-Time Scheduling', 'Static versus dynamic priority real-time scheduling.', 'Compare static- and dynamic-priority real-time schedulers.', { prerequisites: ['m16-periodic'], visualizations: ['gantt', 'comparison'], labId: 'realtime-scheduling', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('rms', 'Rate Monotonic Scheduling', 'In-depth RMS: optimality among fixed-priority schedulers, utilization bound.', 'Prove why RMS is optimal among fixed-priority schedulers for implicit deadlines.', { prerequisites: ['m04-rms'], visualizations: ['gantt', 'math'], labId: 'realtime-scheduling', status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('edf', 'Earliest Deadline First', 'In-depth EDF: optimality, overload behaviour.', 'Explain EDF’s domino effect under overload.', { prerequisites: ['m04-edf'], visualizations: ['gantt', 'math'], labId: 'realtime-scheduling', status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('priority-inversion', 'Priority Inversion', 'A high-priority task waiting on a lock held by a low-priority task while a medium task runs.', 'Simulate unbounded priority inversion (the Mars Pathfinder scenario).', { prerequisites: ['m06-mutex', 'm04-priority'], visualizations: ['gantt', 'step-algorithm'] }),
    t('priority-inheritance', 'Priority Inheritance', 'The lock holder temporarily inherits the waiter’s priority; priority ceiling protocol.', 'Compare the same scenario with no protocol, inheritance and priority ceiling.', { prerequisites: ['m16-priority-inversion'], visualizations: ['gantt', 'comparison'] }),
    t('interrupt-latency', 'Interrupt Latency', 'Time from interrupt to start of the handler; dispatch latency.', 'Break down event latency into interrupt and dispatch latency.', { prerequisites: ['m01-interrupts', 'm04-dispatch-latency'], visualizations: ['timeline'] }),
    t('response-time-analysis', 'Response-Time Analysis', 'Exact schedulability test for fixed-priority tasks: Rᵢ = Cᵢ + Σ⌈Rᵢ/Tⱼ⌉Cⱼ.', 'Iterate the response-time equation to decide schedulability.', { prerequisites: ['m16-rms'], visualizations: ['math', 'step-algorithm'], labId: 'realtime-scheduling', status: { content: 'in-progress', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('embedded-os', 'Embedded OS Fundamentals', 'Small-footprint kernels such as FreeRTOS and Zephyr.', 'Describe typical RTOS features and constraints.', { prerequisites: ['m16-realtime-systems'], visualizations: ['architecture'] }),
  ],
};
