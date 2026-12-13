import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m12');

export const module12: CurriculumModule = {
  id: 'm12',
  number: 12,
  title: 'Disk and Storage Management',
  summary: 'Magnetic disks and SSDs, access-time arithmetic, disk scheduling algorithms, RAID, reliability, formatting and swap space.',
  color: 'disk',
  topics: [
    t('magnetic-disks', 'Magnetic Disks', 'Platters, tracks, sectors, cylinders and heads.', 'Label disk geometry and compute capacity.', { visualizations: ['disk', 'math'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('ssds', 'SSDs', 'Flash pages and blocks, erase-before-write, wear levelling, FTL and TRIM.', 'Explain why SSD writes differ from HDD writes.', { visualizations: ['comparison'] }),
    t('disk-architecture', 'Disk Architecture', 'Logical block addressing and mapping to physical geometry.', 'Map logical block numbers to cylinder, head and sector.', { prerequisites: ['m12-magnetic-disks'], visualizations: ['disk', 'math'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('access-time', 'Disk Access Time', 'Access time = seek + rotational latency + transfer.', 'Compute disk access time for a request.', { prerequisites: ['m12-disk-architecture'], visualizations: ['math'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('seek-time', 'Seek Time', 'Time to move the arm to the target track.', 'Estimate seek time and explain why scheduling reduces it.', { prerequisites: ['m12-access-time'], visualizations: ['disk'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('rotational-latency', 'Rotational Latency', 'Waiting for the sector to rotate under the head.', 'Compute average rotational latency from RPM.', { prerequisites: ['m12-access-time'], visualizations: ['disk', 'math'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('transfer-time', 'Transfer Time', 'Time to read or write the data once positioned.', 'Compute transfer time from transfer rate.', { prerequisites: ['m12-access-time'], visualizations: ['math'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('disk-scheduling', 'Disk Scheduling', 'Ordering a request queue to reduce head movement.', 'Compute total head movement for a request queue under each algorithm.', { prerequisites: ['m12-seek-time'], visualizations: ['disk', 'comparison'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('fcfs', 'FCFS Disk Scheduling', 'Serve requests in arrival order.', 'Simulate FCFS disk scheduling.', { prerequisites: ['m12-disk-scheduling'], visualizations: ['disk', 'step-algorithm'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('sstf', 'SSTF', 'Serve the request closest to the head.', 'Simulate SSTF and explain its starvation risk.', { prerequisites: ['m12-fcfs'], visualizations: ['disk', 'step-algorithm'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('scan', 'SCAN', 'The elevator algorithm: sweep to the end, then reverse.', 'Simulate SCAN in both directions.', { prerequisites: ['m12-fcfs'], visualizations: ['disk', 'step-algorithm'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('c-scan', 'C-SCAN', 'Sweep in one direction, return to the start without serving.', 'Simulate C-SCAN and state whether the return sweep is counted.', { prerequisites: ['m12-scan'], visualizations: ['disk', 'step-algorithm'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('look', 'LOOK', 'SCAN that reverses at the last request instead of the disk end.', 'Simulate LOOK and compare with SCAN.', { prerequisites: ['m12-scan'], visualizations: ['disk', 'step-algorithm'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('c-look', 'C-LOOK', 'C-SCAN that jumps back only as far as the lowest pending request.', 'Simulate C-LOOK and compare with C-SCAN.', { prerequisites: ['m12-c-scan', 'm12-look'], visualizations: ['disk', 'step-algorithm'], labId: 'disk', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('raid', 'RAID', 'Combining disks for performance and redundancy.', 'Compare RAID levels by capacity, performance and fault tolerance.', { prerequisites: ['m12-magnetic-disks'], visualizations: ['disk', 'comparison'] }),
    t('raid0', 'RAID 0', 'Block striping without redundancy.', 'Distribute blocks over a RAID 0 array.', { prerequisites: ['m12-raid'], visualizations: ['disk'] }),
    t('raid1', 'RAID 1', 'Mirroring.', 'Show how RAID 1 survives a disk failure.', { prerequisites: ['m12-raid'], visualizations: ['disk'] }),
    t('raid5', 'RAID 5', 'Striping with distributed parity.', 'Compute XOR parity and rebuild a failed disk.', { prerequisites: ['m12-raid'], visualizations: ['disk', 'step-algorithm', 'math'] }),
    t('raid6', 'RAID 6', 'Striping with two independent parity blocks.', 'Explain why RAID 6 survives two simultaneous failures.', { prerequisites: ['m12-raid5'], visualizations: ['disk'] }),
    t('raid10', 'RAID 10', 'A stripe of mirrors.', 'Compare RAID 10 with RAID 5 for write performance and rebuild.', { prerequisites: ['m12-raid0', 'm12-raid1'], visualizations: ['disk', 'comparison'] }),
    t('reliability', 'Storage Reliability', 'MTTF, mean time to data loss and error-correcting codes.', 'Compute mean time to data loss for a mirrored pair.', { prerequisites: ['m12-raid'], visualizations: ['math'] }),
    t('bad-blocks', 'Bad Block Management', 'Sector sparing and slipping.', 'Explain sector sparing and its effect on scheduling.', { prerequisites: ['m12-disk-architecture'] }),
    t('formatting', 'Disk Formatting', 'Low-level formatting, partitioning and logical formatting.', 'Order the steps that prepare a disk for use.', { prerequisites: ['m12-disk-architecture'], visualizations: ['flowchart'] }),
    t('boot-blocks', 'Boot Blocks', 'The MBR/GPT boot code and partition table.', 'Explain how the boot block starts the bootstrap loader.', { prerequisites: ['m12-formatting', 'm01-bootloaders'], visualizations: ['disk'] }),
    t('swap-space', 'Swap Space', 'Disk space used as an extension of main memory.', 'Compare swap files with swap partitions and trace a page swapped out and in.', { prerequisites: ['m09-page-replacement'], visualizations: ['memory', 'disk'] }),
  ],
};
