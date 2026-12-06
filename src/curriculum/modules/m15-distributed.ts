import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m15');

export const module15: CurriculumModule = {
  id: 'm15',
  number: 15,
  title: 'Distributed Operating Systems',
  summary: 'Making many networked computers cooperate: communication, RPC, distributed files, clocks, mutual exclusion, replication and fault tolerance.',
  color: 'network',
  topics: [
    t('fundamentals', 'Distributed Systems Fundamentals', 'Goals: resource sharing, transparency, openness, scalability.', 'List the goals and challenges of distributed systems.', {}),
    t('dos-concepts', 'Distributed OS Concepts', 'Distributed OS versus network OS; types of transparency.', 'Compare a distributed OS with a network OS.', { prerequisites: ['m15-fundamentals'], visualizations: ['comparison'] }),
    t('client-server', 'Client–Server Architecture', 'Servers providing services to clients over a network.', 'Trace a client–server request–response exchange.', { prerequisites: ['m15-fundamentals'], visualizations: ['network', 'step-algorithm'] }),
    t('p2p', 'Peer-to-Peer Architecture', 'Nodes acting as both clients and servers.', 'Compare peer-to-peer with client–server architecture.', { prerequisites: ['m15-client-server'], visualizations: ['network', 'comparison'] }),
    t('communication', 'Distributed Communication', 'Message passing over networks; failures and delivery semantics.', 'Simulate message passing with loss and explain at-most-once and at-least-once semantics.', { prerequisites: ['m03-message-passing'], visualizations: ['network', 'step-algorithm'] }),
    t('rpc', 'Remote Procedure Calls', 'Stubs, marshalling and binding.', 'Trace an RPC through client stub, network and server stub.', { prerequisites: ['m15-communication'], visualizations: ['network', 'step-algorithm'] }),
    t('dfs', 'Distributed File Systems', 'NFS-style remote file access, caching and naming.', 'Explain caching and consistency in a distributed file system.', { prerequisites: ['m10-file-operations'], visualizations: ['architecture'] }),
    t('distributed-scheduling', 'Distributed Scheduling', 'Placing work on nodes; process migration.', 'Compare sender- and receiver-initiated load sharing.', { prerequisites: ['m04-fundamentals'], visualizations: ['network'] }),
    t('clock-sync', 'Clock Synchronization', 'Physical clock sync (Cristian, Berkeley, NTP) and logical clocks (Lamport, vector).', 'Compute Lamport and vector timestamps for a message trace.', { prerequisites: ['m15-communication'], visualizations: ['timeline', 'step-algorithm'] }),
    t('mutual-exclusion', 'Distributed Mutual Exclusion', 'Centralized, Ricart–Agrawala and token-ring algorithms.', 'Simulate distributed mutual exclusion and count messages per entry.', { prerequisites: ['m15-clock-sync', 'm06-mutual-exclusion'], visualizations: ['network', 'step-algorithm'] }),
    t('fault-tolerance', 'Fault Tolerance', 'Failure models, detection and recovery.', 'Classify failures and explain heartbeat-based detection.', { prerequisites: ['m15-fundamentals'], visualizations: ['network'] }),
    t('replication', 'Replication', 'Primary-backup and quorum replication.', 'Apply quorum rules R + W > N.', { prerequisites: ['m15-fault-tolerance'], visualizations: ['network', 'math'] }),
    t('consistency', 'Consistency', 'Strong, sequential, causal and eventual consistency.', 'Compare consistency models with example histories.', { prerequisites: ['m15-replication'], visualizations: ['timeline'] }),
    t('distributed-deadlocks', 'Distributed Deadlocks', 'Global wait-for graphs and edge-chasing detection.', 'Detect a distributed deadlock with a global wait-for graph.', { prerequisites: ['m07-wait-for-graph'], visualizations: ['resource-graph'] }),
    t('load-balancing', 'Load Balancing', 'Static and dynamic policies for spreading work.', 'Simulate round-robin and least-loaded balancing.', { prerequisites: ['m15-distributed-scheduling'], visualizations: ['network', 'comparison'] }),
    t('scalability', 'Scalability', 'Size, geographic and administrative scalability.', 'Identify scalability bottlenecks and techniques to remove them.', { prerequisites: ['m15-fundamentals'] }),
    t('leader-election', 'Leader Election and Consensus', 'Bully and ring election; introduction to consensus.', 'Simulate the bully election algorithm after a coordinator failure.', { prerequisites: ['m15-fault-tolerance'], visualizations: ['network', 'step-algorithm'] }),
  ],
};
