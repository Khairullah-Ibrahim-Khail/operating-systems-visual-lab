import { useCallback, useEffect, useRef, useState } from 'react';

export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8] as const;

/**
 * Drives step-based playback for any simulation (CLAUDE.md §5.2).
 *
 * The timer only advances the *step index*; every frame shown is a state
 * recorded by the simulation engine, so animation and simulation can never
 * disagree. Changing `totalSteps` or `resetKey` (new input) resets to the start.
 */
export function useStepPlayer(totalSteps: number, baseIntervalMs = 700, resetKey = '') {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = Math.max(0, totalSteps - 1);

  useEffect(() => {
    setIndex(0);
    setPlaying(false);
  }, [totalSteps, resetKey]);

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    timer.current = setTimeout(() => setIndex((i) => Math.min(i + 1, last)), baseIntervalMs / speed);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, index, last, speed, baseIntervalMs]);

  const play = useCallback(() => {
    setIndex((i) => (i >= last ? 0 : i));
    setPlaying(true);
  }, [last]);
  const pause = useCallback(() => setPlaying(false), []);
  const reset = useCallback(() => {
    setPlaying(false);
    setIndex(0);
  }, []);
  const next = useCallback(() => {
    setPlaying(false);
    setIndex((i) => Math.min(i + 1, last));
  }, [last]);
  const prev = useCallback(() => {
    setPlaying(false);
    setIndex((i) => Math.max(i - 1, 0));
  }, []);
  const toEnd = useCallback(() => {
    setPlaying(false);
    setIndex(last);
  }, [last]);
  const seek = useCallback(
    (i: number) => {
      setPlaying(false);
      setIndex(Math.max(0, Math.min(last, i)));
    },
    [last],
  );

  return { index, last, playing, speed, setSpeed, play, pause, reset, next, prev, toEnd, seek, atEnd: index >= last };
}

export type StepPlayer = ReturnType<typeof useStepPlayer>;
