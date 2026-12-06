import { useEffect } from 'react';
import type { StepPlayer } from './useStepPlayer';

/**
 * Keyboard control for a step player: Space = play/pause, ←/→ = step,
 * Home = reset, End = last step. Ignored while typing in a form field.
 */
export function usePlaybackKeys(player: StepPlayer) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('button') && e.key === ' ') return;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (player.playing) player.pause();
        else player.play();
      } else if (e.key === 'ArrowRight') player.next();
      else if (e.key === 'ArrowLeft') player.prev();
      else if (e.key === 'Home') player.reset();
      else if (e.key === 'End') player.toEnd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player]);
}
