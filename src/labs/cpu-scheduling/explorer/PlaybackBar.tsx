import { ChevronLeft, Pause, Play, RotateCcw } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { SPEEDS, type StepPlayer } from "@/animations/hooks/useStepPlayer";

/** Playback controls; lives in the machine panel so it is never hidden with a side panel. */
export function PlaybackBar({ player }: { player: StepPlayer }) {
  const { t } = useI18n();
  const ctl =
    "grid h-9 place-items-center border border-hair bg-panel text-ink hover:bg-xbg disabled:opacity-30";
  return (
    <div
      className="flex items-center gap-1.5"
      role="group"
      aria-label={t("playback.progress")}
    >
      <select
        value={player.speed}
        onChange={(e) => player.setSpeed(Number(e.target.value))}
        aria-label={t("playback.speed")}
        title={t("playback.speed")}
        className="h-9 border border-hair bg-panel px-2 text-sm text-ink"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
      <button
        className={`${ctl} w-9`}
        onClick={player.prev}
        disabled={player.index === 0}
        aria-label={t("playback.stepBack")}
        title={t("playback.stepBack")}
      >
        <ChevronLeft size={18} className="rtl:rotate-180" />
      </button>
      <button
        onClick={player.playing ? player.pause : player.play}
        className="inline-flex h-9 items-center gap-2 bg-play px-5 text-sm font-bold uppercase tracking-[0.1em] text-white hover:opacity-90"
        aria-label={player.playing ? t("playback.pause") : t("playback.play")}
      >
        {player.playing ? (
          <Pause size={16} />
        ) : (
          <Play size={16} className="rtl:rotate-180" />
        )}
        {player.playing ? t("playback.pause") : t("playback.play")}
      </button>
      <button
        className={`${ctl} px-4 text-sm font-bold uppercase tracking-[0.1em]`}
        onClick={player.next}
        disabled={player.index >= player.last}
        aria-label={t("playback.stepForward")}
        title={t("playback.stepForward")}
      >
        {t("explorer.stepButton")}
      </button>
      <button
        className={`${ctl} w-9`}
        onClick={player.reset}
        aria-label={t("playback.reset")}
        title={t("playback.reset")}
      >
        <RotateCcw size={16} />
      </button>
    </div>
  );
}
