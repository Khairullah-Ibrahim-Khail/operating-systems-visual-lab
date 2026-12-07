import { createContext, useContext } from "react";

/**
 * How long one step's movement may take (ms). A lab sets it from its step interval and playback
 * speed, so packets and cards always finish moving before the next step starts.
 */
export const MotionBudget = createContext(1100);

export const useMotionBudget = () => useContext(MotionBudget);

/**
 * Budget for a lab whose steps advance every `intervalMs` at playback `speed`. At normal and fast
 * speeds a move takes at most 1.3 s; at 0.5× and 0.25× the cap grows with the slowdown (2.6 s, 5.2 s),
 * so slow playback really shows the movement slowly instead of a quick move followed by a long wait.
 */
export const budgetFor = (intervalMs: number, speed: number) =>
  Math.max(
    220,
    Math.min(1300 / Math.min(1, speed), (intervalMs / speed) * 0.85),
  );
