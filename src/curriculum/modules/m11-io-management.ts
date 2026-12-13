import type { CurriculumModule } from '../curriculum.types';
import { makeTopicFactory } from '../registry/builders';

const t = makeTopicFactory('m11');

export const module11: CurriculumModule = {
  id: 'm11',
  number: 11,
  title: 'Input and Output Management',
  summary: 'How the OS talks to devices: controllers, drivers, polling, interrupts and DMA, blocking and asynchronous I/O, buffering, caching, spooling and device allocation.',
  color: 'disk',
  topics: [
    t('io-hardware', 'I/O Hardware', 'Ports, buses, controllers and device registers.', 'Describe the status, control, data-in and data-out registers of a device.', { prerequisites: ['m02-io-controllers'], visualizations: ['architecture'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('io-software', 'I/O Software', 'Layered I/O software: handlers, drivers, device-independent layer, user libraries.', 'Trace an I/O request through each software layer.', { prerequisites: ['m11-io-hardware'], visualizations: ['architecture', 'flowchart'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('device-controllers', 'Device Controllers', 'Electronics that operate a device and present a register interface.', 'Explain the division of labour between controller and driver.', { prerequisites: ['m11-io-hardware'], visualizations: ['architecture'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('device-drivers', 'Device Drivers', 'Kernel modules that translate generic requests into controller commands.', 'Explain the driver interface and why drivers are a major source of kernel bugs.', { prerequisites: ['m11-device-controllers'], visualizations: ['architecture'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('polling', 'Polling', 'The CPU repeatedly reads a status register (busy-waiting).', 'Simulate polling and measure the CPU cycles it wastes.', { prerequisites: ['m11-device-controllers'], visualizations: ['timeline', 'comparison'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('interrupt-driven-io', 'Interrupt-Driven I/O', 'The device interrupts the CPU when it is ready.', 'Simulate interrupt-driven I/O and compare its CPU use with polling.', { prerequisites: ['m11-polling', 'm01-interrupts'], visualizations: ['timeline', 'comparison'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('dma', 'DMA', 'A DMA controller moves whole blocks, interrupting once at the end.', 'Compare programmed I/O, interrupt-driven I/O and DMA side by side.', { prerequisites: ['m11-interrupt-driven-io', 'm02-dma'], visualizations: ['timeline', 'comparison'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('blocking-io', 'Blocking I/O', 'The calling process sleeps until the operation completes.', 'Trace process state during a blocking read.', { prerequisites: ['m11-io-software'], visualizations: ['timeline'] }),
    t('non-blocking-io', 'Non-Blocking I/O', 'Calls return immediately with whatever is available.', 'Compare non-blocking calls with blocking calls.', { prerequisites: ['m11-blocking-io'], visualizations: ['comparison'] }),
    t('synchronous-io', 'Synchronous I/O', 'The caller waits for completion before continuing.', 'Distinguish synchronous from blocking I/O.', { prerequisites: ['m11-blocking-io'] }),
    t('asynchronous-io', 'Asynchronous I/O', 'The call returns and completion is signalled later.', 'Compare asynchronous with non-blocking I/O.', { prerequisites: ['m11-synchronous-io'], visualizations: ['timeline'] }),
    t('buffering', 'Buffering', 'Single, double and circular buffers to absorb speed mismatches.', 'Simulate single and double buffering and compute the time saved.', { prerequisites: ['m11-io-software'], visualizations: ['queue', 'math'] }),
    t('caching', 'Caching', 'Keeping copies of data in faster storage (buffer cache).', 'Distinguish a buffer from a cache.', { prerequisites: ['m11-buffering'] }),
    t('spooling', 'Spooling', 'Queueing output for devices that cannot interleave, such as printers.', 'Simulate a print spooler serving several processes.', { prerequisites: ['m11-buffering'], visualizations: ['queue', 'step-algorithm'] }),
    t('interrupt-handling', 'Interrupt Handling', 'Top halves and bottom halves; deferred work.', 'Explain why interrupt handlers are split into fast and deferred parts.', { prerequisites: ['m11-interrupt-driven-io'], visualizations: ['flowchart'], labId: 'io-methods', contentInLab: true, status: { content: 'completed', diagram: 'completed', animation: 'completed', simulation: 'completed', testing: 'completed' } }),
    t('io-scheduling', 'I/O Scheduling', 'Ordering pending I/O requests to improve efficiency and fairness.', 'Explain the goals of I/O scheduling and link to disk scheduling.', { prerequisites: ['m11-io-software'], visualizations: ['queue'] }),
    t('device-allocation', 'Device Allocation', 'Dedicated, shared and virtual devices.', 'Classify devices by allocation policy.', { prerequisites: ['m11-io-software'] }),
    t('device-reservation', 'Device Reservation', 'Exclusive access to devices and its deadlock risk.', 'Explain device reservation and its relation to deadlock.', { prerequisites: ['m11-device-allocation', 'm07-definition'] }),
  ],
};
