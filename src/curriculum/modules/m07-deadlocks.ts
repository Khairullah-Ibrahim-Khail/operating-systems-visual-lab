import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m07');

export const module07: CurriculumModule = {
  id: 'm07',
  number: 7,
  title: 'Deadlocks',
  summary: 'How sets of processes block each other forever, how to model the situation with graphs and matrices, and how to prevent, avoid, detect and recover from it.',
  color: 'resource',
  topics: [
    t('definition', 'Deadlock Definition', 'A set of processes each waiting for an event only another member can cause.', 'Define deadlock and distinguish it from starvation and livelock.', { prerequisites: ['m06-semaphores'], visualizations: ['resource-graph'] }),
    t('necessary-conditions', 'Necessary Conditions', 'The four Coffman conditions that must all hold for deadlock.', 'State the four necessary conditions and explain why all must hold simultaneously.', { prerequisites: ['m07-definition'], visualizations: ['resource-graph'] }),
    t('mutual-exclusion', 'Mutual Exclusion', 'At least one resource is non-sharable.', 'Explain which resources are inherently non-sharable.', { prerequisites: ['m07-necessary-conditions'] }),
    t('hold-and-wait', 'Hold and Wait', 'A process holds resources while waiting for more.', 'Recognise hold-and-wait in a resource allocation graph.', { prerequisites: ['m07-necessary-conditions'], visualizations: ['resource-graph'] }),
    t('no-preemption', 'No Preemption', 'Resources cannot be forcibly taken from a process.', 'Explain which resource types can and cannot be preempted safely.', { prerequisites: ['m07-necessary-conditions'] }),
    t('circular-wait', 'Circular Wait', 'A cycle of processes each waiting for the next.', 'Find a circular wait in a graph.', { prerequisites: ['m07-necessary-conditions'], visualizations: ['resource-graph'] }),
    t('rag', 'Resource Allocation Graphs', 'Process and resource vertices with request and assignment edges.', 'Build a RAG and decide whether a cycle implies deadlock for single- and multi-instance resources.', { prerequisites: ['m07-necessary-conditions'], visualizations: ['resource-graph', 'step-algorithm'] }),
    t('wait-for-graph', 'Wait-For Graphs', 'A process-only graph derived from a single-instance RAG.', 'Derive a wait-for graph and detect deadlock by cycle search.', { prerequisites: ['m07-rag'], visualizations: ['resource-graph'] }),
    t('prevention', 'Deadlock Prevention', 'Design rules that make one necessary condition impossible.', 'Explain how each prevention strategy breaks a condition and its cost.', { prerequisites: ['m07-necessary-conditions'], visualizations: ['comparison'] }),
    t('avoidance', 'Deadlock Avoidance', 'Granting requests only if the system stays in a safe state.', 'Explain the difference between avoidance and prevention.', { prerequisites: ['m07-safe-state'], visualizations: ['step-algorithm'] }),
    t('detection', 'Deadlock Detection', 'Periodically checking for deadlock with a detection algorithm.', 'Run the multi-instance detection algorithm on a given allocation.', { prerequisites: ['m07-rag'], visualizations: ['table', 'step-algorithm'] }),
    t('recovery', 'Deadlock Recovery', 'Breaking a deadlock once it is detected.', 'Compare recovery by termination and by preemption.', { prerequisites: ['m07-detection'] }),
    t('resource-preemption', 'Resource Preemption', 'Victim selection, rollback and starvation when preempting resources.', 'Explain victim selection and rollback.', { prerequisites: ['m07-recovery'] }),
    t('process-termination', 'Process Termination', 'Aborting all deadlocked processes or one at a time.', 'Compare abort-all with abort-one-at-a-time.', { prerequisites: ['m07-recovery'] }),
    t('bankers', 'Banker’s Algorithm', 'Dijkstra’s avoidance algorithm for multiple resource instances.', 'Run the safety and resource-request algorithms step by step on Allocation, Max, Need and Available.', { prerequisites: ['m07-safe-state'], visualizations: ['table', 'step-algorithm'] }),
    t('safe-state', 'Safe State', 'A state from which all processes can finish in some order.', 'Decide whether a state is safe.', { prerequisites: ['m07-definition'], visualizations: ['table'] }),
    t('unsafe-state', 'Unsafe State', 'A state with no safe sequence; not necessarily deadlocked.', 'Explain why unsafe does not mean deadlocked.', { prerequisites: ['m07-safe-state'] }),
    t('safe-sequence', 'Safe Sequence', 'An ordering in which each process’s needs can be met.', 'Find a safe sequence by hand and confirm it with the simulator.', { prerequisites: ['m07-safe-state'], visualizations: ['step-algorithm'] }),
  ],
};
