import { useEffect } from 'react';
import { Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { SPEEDS, type StepPlayer } from '../hooks/useStepPlayer';

/**
 * Shared playback bar. Keyboard: Space = play/pause, ←/→ = step, Home = reset,
 * End = last step (ignored while typing in a form field).
 */
export function PlaybackControls({ player }: { player: StepPlayer }) {
  const { t } = useI18n();
  const { index, last, playing } = player;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      // Space on a focused button already activates it; typing in fields must not control playback.
      if (el?.closest('button') && e.key === ' ') return;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (playing) player.pause();
        else player.play();
      } else if (e.key === 'ArrowRight') player.next();
      else if (e.key === 'ArrowLeft') player.prev();
      else if (e.key === 'Home') player.reset();
      else if (e.key === 'End') player.toEnd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player, playing]);

  const iconBtn = 'grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text disabled:pointer-events-none disabled:opacity-30';

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={t('playback.progress')}>
      <button className={iconBtn} onClick={player.reset} disabled={index === 0} aria-label={t('playback.reset')} title={t('playback.reset')}>
        <RotateCcw size={17} />
      </button>
      <button className={iconBtn} onClick={player.prev} disabled={index === 0} aria-label={t('playback.stepBack')} title={t('playback.stepBack')}>
        <StepBack size={18} className="rtl:rotate-180" />
      </button>
      <button
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-accent-contrast shadow-sm hover:opacity-90"
        onClick={playing ? player.pause : player.play}
        aria-label={playing ? t('playback.pause') : t('playback.play')}
        title={playing ? t('playback.pause') : t('playback.play')}
      >
        {playing ? <Pause size={18} /> : <Play size={18} className="ms-0.5 rtl:rotate-180" />}
      </button>
      <button className={iconBtn} onClick={player.next} disabled={index >= last} aria-label={t('playback.stepForward')} title={t('playback.stepForward')}>
        <StepForward size={18} className="rtl:rotate-180" />
      </button>

      <input
        type="range"
        min={0}
        max={last}
        value={index}
        onChange={(e) => player.seek(Number(e.target.value))}
        aria-label={t('playback.progress')}
        aria-valuetext={t('playback.step', { current: index, total: last })}
        className="mx-2 min-w-0 flex-1 accent-[var(--accent)]"
      />

      <select
        value={player.speed}
        onChange={(e) => player.setSpeed(Number(e.target.value))}
        aria-label={t('playback.speed')}
        title={t('playback.speed')}
        className="tabular rounded-md border border-border bg-surface px-1.5 py-1 text-xs"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
    </div>
  );
}
