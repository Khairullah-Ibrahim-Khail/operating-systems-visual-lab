import type { RtAlgorithm, RtTask } from '@/simulations/realtime/engine';

export interface RtPreset {
  id: string;
  tasks: RtTask[];
  algo: RtAlgorithm;
}

/** Task sets that each show one idea (names come from `rt.preset.<id>`). */
export const RT_PRESETS: RtPreset[] = [
  // Silberschatz §5.6.3/5.6.4: RMS misses P2's deadline at t = 80; EDF meets every deadline.
  { id: 'rms-fails', algo: 'rms', tasks: [{ id: 'P1', c: 25, t: 50 }, { id: 'P2', c: 35, t: 80 }] },
  // Silberschatz §5.6.3: U = 0.75, schedulable under RMS.
  { id: 'rms-ok', algo: 'rms', tasks: [{ id: 'P1', c: 20, t: 50 }, { id: 'P2', c: 35, t: 100 }] },
  // U ≈ 0.833 > 0.780 (bound for n = 3), yet response-time analysis shows RMS meets every deadline.
  { id: 'above-bound', algo: 'rms', tasks: [{ id: 'T1', c: 1, t: 4 }, { id: 'T2', c: 2, t: 6 }, { id: 'T3', c: 3, t: 12 }] },
  // Harmonic periods: RMS can use the processor 100%.
  { id: 'harmonic', algo: 'rms', tasks: [{ id: 'A', c: 2, t: 4 }, { id: 'B', c: 2, t: 8 }, { id: 'C', c: 4, t: 16 }] },
];

export const getRtPreset = (id: string | null) => RT_PRESETS.find((p) => p.id === id);
