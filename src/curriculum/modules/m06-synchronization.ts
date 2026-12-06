import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m06');

export const module06: CurriculumModule = {
  id: 'm06',
  number: 6,
  title: 'Process Synchronization',
  summary: 'Race conditions, the critical-section problem, and the software and hardware tools that coordinate concurrent processes, applied to the classical problems.',
  color: 'resource',
  topics: [
    t('race-conditions', 'Race Conditions', 'Outcomes that depend on the interleaving of concurrent operations.', 'Trigger and explain a race condition on a shared counter at instruction level.', { prerequisites: ['m05-thread-synchronization'], visualizations: ['step-algorithm', 'comparison'] }),
    t('critical-section', 'Critical Section Problem', 'Entry, critical, exit and remainder sections.', 'State the critical-section problem and the structure of a solution.', { prerequisites: ['m06-race-conditions'], visualizations: ['flowchart'] }),
    t('mutual-exclusion', 'Mutual Exclusion', 'At most one process in its critical section at a time.', 'Check whether a proposed protocol satisfies mutual exclusion.', { prerequisites: ['m06-critical-section'] }),
    t('progress', 'Progress', 'If no one is in the critical section, the choice of who enters next cannot be postponed indefinitely.', 'Identify protocols that violate progress (e.g. strict alternation).', { prerequisites: ['m06-critical-section'] }),
    t('bounded-waiting', 'Bounded Waiting', 'A bound on how many times others can enter before a waiting process does.', 'Identify protocols that violate bounded waiting.', { prerequisites: ['m06-critical-section'] }),
    t('peterson', 'Peterson’s Solution', 'A two-process software solution using flag[] and turn.', 'Step through Peterson’s algorithm and argue all three requirements; explain why it can fail on modern hardware without memory barriers.', { prerequisites: ['m06-mutual-exclusion', 'm06-progress', 'm06-bounded-waiting'], visualizations: ['step-algorithm'] }),
    t('mutex', 'Mutex Locks', 'acquire()/release() around a critical section.', 'Apply a mutex to remove a race and observe blocked threads.', { prerequisites: ['m06-critical-section'], visualizations: ['queue', 'step-algorithm'] }),
    t('spinlocks', 'Spinlocks', 'Locks that busy-wait instead of sleeping.', 'Explain when spinning beats sleeping (short critical sections on multiprocessors).', { prerequisites: ['m06-mutex'], visualizations: ['timeline'] }),
    t('semaphores', 'Semaphores', 'Integer synchronization variables with wait() and signal().', 'Trace semaphore values and wait queues through a sequence of operations.', { prerequisites: ['m06-mutex'], visualizations: ['queue', 'step-algorithm'] }),
    t('binary-semaphores', 'Binary Semaphores', 'Semaphores restricted to 0 and 1.', 'Compare binary semaphores with mutex locks (ownership).', { prerequisites: ['m06-semaphores'] }),
    t('counting-semaphores', 'Counting Semaphores', 'Semaphores that count available instances of a resource.', 'Use a counting semaphore to control access to N identical resources.', { prerequisites: ['m06-semaphores'], visualizations: ['queue'] }),
    t('monitors', 'Monitors', 'A language construct that bundles shared data with procedures that execute mutually exclusively.', 'Explain monitor structure and the entry queue.', { prerequisites: ['m06-semaphores'], visualizations: ['architecture'] }),
    t('condition-variables', 'Condition Variables', 'wait() and signal() inside a monitor; signal-and-wait vs signal-and-continue.', 'Compare Hoare and Mesa monitor semantics and explain why waits belong in loops.', { prerequisites: ['m06-monitors'], visualizations: ['queue', 'step-algorithm'] }),
    t('atomic-operations', 'Atomic Operations', 'Indivisible hardware operations and atomic variables.', 'Explain why count++ is not atomic and how atomic increment fixes it.', { prerequisites: ['m06-race-conditions'] }),
    t('test-and-set', 'Test-and-Set', 'An atomic instruction that reads and sets a word.', 'Build a spinlock from test_and_set and check which requirements it satisfies.', { prerequisites: ['m06-atomic-operations'], visualizations: ['step-algorithm'] }),
    t('compare-and-swap', 'Compare-and-Swap', 'An atomic conditional update; basis of lock-free algorithms.', 'Use CAS to implement a lock and an atomic counter.', { prerequisites: ['m06-atomic-operations'], visualizations: ['step-algorithm'] }),
    t('producer-consumer', 'Producer–Consumer Problem', 'Bounded buffer shared by producers and consumers.', 'Solve the bounded-buffer problem with semaphores and observe blocking when full/empty.', { prerequisites: ['m06-counting-semaphores'], visualizations: ['queue', 'step-algorithm'] }),
    t('readers-writers', 'Readers–Writers Problem', 'Many readers or one writer; reader- and writer-preference variants.', 'Simulate both preference variants and show which side can starve.', { prerequisites: ['m06-semaphores'], visualizations: ['queue', 'step-algorithm'] }),
    t('dining-philosophers', 'Dining Philosophers Problem', 'Five philosophers, five forks: deadlock and starvation in resource acquisition.', 'Show the naive solution deadlocking and compare deadlock-free solutions.', { prerequisites: ['m06-semaphores'], visualizations: ['resource-graph', 'step-algorithm'] }),
    t('sleeping-barber', 'Sleeping Barber Problem', 'A barber, a waiting room with N chairs, and arriving customers.', 'Solve the sleeping barber problem with semaphores and simulate customer turn-away.', { prerequisites: ['m06-counting-semaphores'], visualizations: ['queue', 'step-algorithm'] }),
    t('memory-barriers', 'Memory Barriers', 'Instructions that prevent reordering of memory operations.', 'Explain why reordering breaks naive synchronization and how barriers restore ordering.', { prerequisites: ['m06-peterson'], visualizations: ['timeline'] }),
  ],
};
