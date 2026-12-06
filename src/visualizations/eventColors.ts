/**
 * One colour per kind of event, used everywhere: the event-flow legend and
 * table, the active links and components in the 2D diagram and the 3D machine.
 * Process (PCB) colours are pastel so they never look like an event colour.
 */
export type EventKind = 'arrival' | 'decision' | 'run' | 'interrupt' | 'exit' | 'io' | 'idle';

export const EVENT_COLORS: Record<EventKind, { light: string; dark: string }> = {
  arrival: { light: '#2563eb', dark: '#6d97ff' },
  decision: { light: '#d97706', dark: '#fbbf24' },
  run: { light: '#059669', dark: '#34d399' },
  interrupt: { light: '#dc2626', dark: '#f87171' },
  exit: { light: '#7c3aed', dark: '#a78bfa' },
  io: { light: '#0891b2', dark: '#22d3ee' },
  idle: { light: '#64748b', dark: '#94a3b8' },
};

/** Which event kind each step of the explorer belongs to. */
export const KIND_OF_STEP: Record<string, EventKind | null> = {
  intro: null,
  summary: null,
  arrival: 'arrival',
  select: 'decision',
  switch: 'decision',
  dispatch: 'decision',
  run: 'run',
  idle: 'idle',
  timer: 'interrupt',
  resched: 'interrupt',
  migrate: 'decision',
  preempt: 'interrupt',
  exit: 'exit',
  block: 'io',
  wake: 'interrupt',
};

export const eventColor = (kind: EventKind, dark: boolean) => EVENT_COLORS[kind][dark ? 'dark' : 'light'];
