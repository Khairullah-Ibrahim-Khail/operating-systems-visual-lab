import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m09');

export const module09: CurriculumModule = {
  id: 'm09',
  number: 9,
  title: 'Virtual Memory',
  summary: 'Running processes larger than physical memory: demand paging, page faults, replacement algorithms, frame allocation and thrashing.',
  color: 'memory',
  topics: [
    t('fundamentals', 'Virtual Memory Fundamentals', 'Separating logical memory from physical memory so only part of a program needs to be resident.', 'Explain the benefits of virtual memory and the role of backing store.', { prerequisites: ['m08-paging'], visualizations: ['memory', 'architecture'] }),
    t('demand-paging', 'Demand Paging', 'Loading pages only when they are referenced.', 'Explain lazy loading and the valid–invalid bit.', { prerequisites: ['m09-fundamentals'], visualizations: ['memory', 'step-algorithm'] }),
    t('page-faults', 'Page Faults', 'The trap raised when a referenced page is not resident.', 'Count page faults for a reference string and compute effective access time.', { prerequisites: ['m09-demand-paging'], visualizations: ['page-replacement', 'math'] }),
    t('page-fault-handling', 'Page Fault Handling', 'The steps the OS takes from trap to restarting the instruction.', 'Order the steps of page-fault handling.', { prerequisites: ['m09-page-faults'], visualizations: ['flowchart', 'step-algorithm'] }),
    t('copy-on-write', 'Copy-on-Write', 'Sharing pages after fork() until one side writes.', 'Simulate copy-on-write after fork and count copied pages.', { prerequisites: ['m09-demand-paging', 'm03-fork-exec'], visualizations: ['memory', 'step-algorithm'] }),
    t('memory-mapped-files', 'Memory-Mapped Files', 'Mapping file blocks into the virtual address space.', 'Explain how mmap turns file I/O into memory accesses.', { prerequisites: ['m09-demand-paging'], visualizations: ['memory'] }),
    t('page-replacement', 'Page Replacement', 'Choosing a victim frame when memory is full; dirty bits.', 'Explain the replacement procedure and the role of the modify bit.', { prerequisites: ['m09-page-faults'], visualizations: ['page-replacement'] }),
    t('fifo', 'FIFO Replacement', 'Replace the page that has been resident longest.', 'Simulate FIFO and demonstrate Belady’s anomaly.', { prerequisites: ['m09-page-replacement'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('optimal', 'Optimal Replacement', 'Replace the page not used for the longest future time.', 'Simulate OPT and explain why it is a benchmark, not an implementable policy.', { prerequisites: ['m09-page-replacement'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('lru', 'LRU Replacement', 'Replace the least recently used page.', 'Simulate LRU and compare its implementation options (counters, stack).', { prerequisites: ['m09-page-replacement'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('second-chance', 'Second Chance', 'FIFO with a reference bit giving pages a second chance.', 'Simulate second-chance replacement.', { prerequisites: ['m09-fifo'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('clock', 'Clock Algorithm', 'Circular-buffer implementation of second chance; enhanced clock with dirty bit.', 'Simulate the clock hand and the enhanced (R, M) classes.', { prerequisites: ['m09-second-chance'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('lfu', 'LFU Replacement', 'Replace the page with the smallest reference count.', 'Simulate LFU and state its tie-breaking rule.', { prerequisites: ['m09-page-replacement'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('mfu', 'MFU Replacement', 'Replace the page with the largest reference count.', 'Simulate MFU and explain its rationale.', { prerequisites: ['m09-lfu'], visualizations: ['page-replacement', 'step-algorithm'] }),
    t('working-sets', 'Working Sets', 'The set of pages referenced in the last Δ references.', 'Compute working sets for a reference string and window Δ.', { prerequisites: ['m09-locality'], visualizations: ['timeline', 'step-algorithm'] }),
    t('locality', 'Locality of Reference', 'Temporal and spatial locality in program behaviour.', 'Recognise locality in a reference trace and explain why paging works.', { prerequisites: ['m09-fundamentals'], visualizations: ['timeline'] }),
    t('thrashing', 'Thrashing', 'Spending more time paging than executing.', 'Demonstrate the utilization collapse as the degree of multiprogramming grows.', { prerequisites: ['m09-working-sets'], visualizations: ['math', 'comparison'] }),
    t('pff', 'Page Fault Frequency', 'Controlling frame allocation using upper and lower fault-rate bounds.', 'Apply the PFF strategy to decide when to add or remove frames.', { prerequisites: ['m09-thrashing'], visualizations: ['math'] }),
    t('frame-allocation', 'Frame Allocation', 'Equal and proportional allocation; minimum frames per process.', 'Compute equal and proportional frame allocations.', { prerequisites: ['m09-page-replacement'], visualizations: ['math', 'memory'] }),
    t('global-replacement', 'Global Replacement', 'A process may take frames from others.', 'Compare global with local replacement.', { prerequisites: ['m09-frame-allocation'], visualizations: ['comparison'] }),
    t('local-replacement', 'Local Replacement', 'A process replaces only its own frames.', 'Explain the predictability advantage of local replacement.', { prerequisites: ['m09-frame-allocation'] }),
    t('prepaging', 'Prepaging', 'Loading pages before they are referenced.', 'Decide whether prepaging pays off given the fraction of prepaged pages used.', { prerequisites: ['m09-demand-paging'], visualizations: ['math'] }),
    t('beladys-anomaly', 'Belady’s Anomaly', 'More frames causing more page faults under FIFO.', 'Reproduce Belady’s anomaly and explain why stack algorithms are immune.', { prerequisites: ['m09-fifo'], visualizations: ['comparison', 'page-replacement'] }),
  ],
};
