import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m05');

export const module05: CurriculumModule = {
  id: 'm05',
  number: 5,
  title: 'Threads and Multithreading',
  summary: 'Threads as units of execution inside a process, how they are implemented and mapped onto the kernel, and how they enable concurrency and parallelism.',
  color: 'process',
  topics: [
    t('process-vs-thread', 'Process versus Thread', 'What threads share (code, data, files) and what each owns (registers, stack, PC).', 'List what threads in a process share and what each thread owns.', { labId: 'threads', prerequisites: ['m03-pcb'], visualizations: ['memory', 'comparison'] }),
    t('thread-lifecycle', 'Thread Lifecycle', 'States a thread passes through from creation to termination.', 'Trace thread state transitions.', { labId: 'threads', prerequisites: ['m05-process-vs-thread'], visualizations: ['state-diagram'] }),
    t('user-level-threads', 'User-Level Threads', 'Threads managed by a library without kernel knowledge.', 'Explain the speed advantage and the blocking-system-call problem of user-level threads.', { labId: 'threads', prerequisites: ['m05-process-vs-thread'], visualizations: ['architecture'] }),
    t('kernel-level-threads', 'Kernel-Level Threads', 'Threads that the kernel schedules directly.', 'Compare kernel-level with user-level threads.', { labId: 'threads', prerequisites: ['m05-user-level-threads'], visualizations: ['architecture', 'comparison'] }),
    t('many-to-one', 'Many-to-One Model', 'Many user threads mapped to one kernel thread.', 'Explain why the many-to-one model cannot use multiple cores.', { labId: 'threads', prerequisites: ['m05-kernel-level-threads'], visualizations: ['architecture'] }),
    t('one-to-one', 'One-to-One Model', 'Each user thread mapped to its own kernel thread (Linux, Windows).', 'Explain the benefits and cost of the one-to-one model.', { labId: 'threads', prerequisites: ['m05-kernel-level-threads'], visualizations: ['architecture'] }),
    t('many-to-many', 'Many-to-Many Model', 'Many user threads multiplexed over a smaller or equal number of kernel threads; two-level variant.', 'Explain the many-to-many and two-level models.', { labId: 'threads', prerequisites: ['m05-kernel-level-threads'], visualizations: ['architecture'] }),
    t('multithreading', 'Multithreading', 'Benefits of multithreading: responsiveness, resource sharing, economy, scalability.', 'Identify workloads that benefit from multithreading.', { labId: 'threads', prerequisites: ['m05-process-vs-thread'] }),
    t('thread-pools', 'Thread Pools', 'Pre-created worker threads serving a task queue.', 'Simulate a thread pool serving a burst of tasks.', { labId: 'threads', prerequisites: ['m05-multithreading'], visualizations: ['queue', 'step-algorithm'] }),
    t('thread-creation', 'Thread Creation', 'Creating threads with Pthreads, Windows and Java APIs.', 'Describe the arguments and effects of a thread-creation call.', { labId: 'threads', prerequisites: ['m05-thread-lifecycle'] }),
    t('thread-termination', 'Thread Termination', 'Exit, join, and asynchronous vs deferred cancellation.', 'Compare asynchronous and deferred cancellation.', { labId: 'threads', prerequisites: ['m05-thread-creation'] }),
    t('thread-scheduling', 'Thread Scheduling', 'Process-contention versus system-contention scope.', 'Explain PCS and SCS scheduling.', { labId: 'threads', prerequisites: ['m05-many-to-many', 'm04-fundamentals'], visualizations: ['gantt'] }),
    t('thread-synchronization', 'Thread Synchronization', 'Why shared data in threads must be protected (bridge to Module 6).', 'Demonstrate a lost update between two threads.', { labId: 'synchronization', prerequisites: ['m05-process-vs-thread'], visualizations: ['step-algorithm'] }),
    t('parallelism-vs-concurrency', 'Parallelism versus Concurrency', 'Making progress on several tasks versus executing several at the same instant.', 'Distinguish concurrency from parallelism using timelines on one and several cores.', { labId: 'threads', prerequisites: ['m05-multithreading'], visualizations: ['timeline', 'comparison'] }),
    t('multicore-programming', 'Multicore Programming', 'Data and task parallelism and Amdahl’s law.', 'Apply Amdahl’s law to compute speedup.', { labId: 'threads', prerequisites: ['m05-parallelism-vs-concurrency'], visualizations: ['math'] }),
    t('thread-local-storage', 'Thread-Local Storage', 'Per-thread copies of data.', 'Explain when thread-local storage is needed and how it differs from local variables.', { labId: 'threads', prerequisites: ['m05-process-vs-thread'], visualizations: ['memory'] }),
    t('thread-libraries', 'Thread Libraries', 'POSIX Pthreads, Windows threads and Java threads; implicit threading (OpenMP, fork-join).', 'Compare explicit thread libraries with implicit threading approaches.', { labId: 'threads', prerequisites: ['m05-thread-creation'] }),
  ],
};
