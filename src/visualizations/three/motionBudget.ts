import { createContext, useContext } from 'react';

/**
 * How long one step's movement may take (ms). A lab sets it from its step interval and playback
 * speed, so packets and cards always finish moving before the next step starts.
 */
export const MotionBudget = createContext(1100);

export const useMotionBudget = () => useContext(MotionBudget);

/** Budget for a lab whose steps advance every `intervalMs` at playback `speed`. */
export const budgetFor = (intervalMs: number, speed: number) => Math.max(220, Math.min(1300, (intervalMs / speed) * 0.85));
