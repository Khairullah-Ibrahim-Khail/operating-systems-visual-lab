import { Link } from "react-router-dom";
import {
  Cpu,
  Maximize,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { useTheme } from "@/shared/hooks/useTheme";
import type { OsModel } from "@/simulations/cpu-scheduling/types";

/** Explorer header: brand, what is being learned, step progress and global actions. */
export type PanelKey = "left" | "right" | "bottom";

export function ExplorerHeader({
  subject,
  steps,
  index,
  onEdit,
  panels,
  onTogglePanel,
  os,
  onOs,
  editLabel,
  extra,
  topic,
}: {
  subject: string;
  steps: number;
  index: number;
  /** Opens the input editor; the button is hidden when omitted. */
  onEdit?: () => void;
  panels: Record<PanelKey, boolean>;
  onTogglePanel: (k: PanelKey) => void;
  /** OS model switch; omitted by labs that have no OS models. */
  os?: OsModel;
  onOs?: (os: OsModel) => void;
  editLabel?: string;
  /** Lab-specific control shown where the OS switch would be. */
  extra?: React.ReactNode;
  /** Topic name in the header (default: CPU scheduling). */
  topic?: string;
}) {
  const { t } = useI18n();
  const { dark, toggle } = useTheme();
  const pct = steps > 1 ? Math.round((index / (steps - 1)) * 100) : 0;
  const segments = 16;
  const filled = Math.round((pct / 100) * segments);
  const iconBtn =
    "grid h-10 w-10 place-items-center border border-hair text-ink hover:bg-xbg";

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border border-hair bg-panel px-4 py-2.5 lg:flex-nowrap">
      <Link
        to="/"
        className="flex shrink-0 items-center gap-2.5"
        aria-label={t("explorer.home")}
        title={t("explorer.home")}
      >
        <span className="grid h-9 w-9 place-items-center bg-play text-white">
          <Cpu size={20} aria-hidden />
        </span>
        <span className="leading-tight">
          <span className="block text-[17px] font-bold uppercase tracking-[0.14em] text-ink">
            {t("explorer.brand")}
          </span>
          <span className="block text-[10px] uppercase tracking-[0.12em] text-ink-soft">
            {t("explorer.tagline")}
          </span>
        </span>
      </Link>

      <div className="hidden h-10 w-px shrink-0 bg-hair sm:block" />

      <div className="min-w-0 flex-1 leading-tight" title={subject}>
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
          {t("explorer.nowLearning")}
        </div>
        <div className="truncate text-[17px] font-bold uppercase tracking-[0.08em] text-ink">
          {topic ?? t("explorer.topic")} · {subject}
        </div>
        <div className="text-[10px] uppercase tracking-[0.12em] text-ink-soft">
          {t("explorer.overviewSteps", { n: steps })}
        </div>
      </div>

      {extra}
      {/* Operating-system model: which scheduler family is simulated. */}
      {os && onOs && (
        <div
          className="flex shrink-0 border border-hair"
          role="radiogroup"
          aria-label={t("linux.osSwitch")}
          title={t("linux.osSwitch")}
        >
          {(["textbook", "linux", "windows"] as const).map((k, i) => (
            <button
              key={k}
              role="radio"
              aria-checked={os === k}
              onClick={() => onOs(k)}
              title={t(`linux.osHint.${k}`)}
              className={`h-10 px-3.5 text-xs font-bold uppercase tracking-[0.1em] ${i ? "border-s border-hair" : ""} ${os === k ? "bg-play text-white" : "text-ink hover:bg-xbg"}`}
            >
              {t(`linux.os.${k}`)}
            </button>
          ))}
        </div>
      )}

      <div className="ms-auto flex shrink-0 items-center gap-4">
        <div className="hidden leading-tight 2xl:block">
          <div className="flex items-baseline justify-between gap-6 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink">
            <span>
              {t("explorer.stepProgress", { n: index + 1, total: steps })}
            </span>
            <span className="text-base font-bold">{pct}%</span>
          </div>
          <div className="mt-1 flex gap-[3px]" aria-hidden>
            {Array.from({ length: segments }, (_, i) => (
              <span
                key={i}
                className={`h-2 w-2.5 ${i < filled ? "bg-play" : "bg-hair"}`}
              />
            ))}
          </div>
        </div>
        <div className="hidden lg:flex" role="group">
          {(
            [
              ["left", PanelLeft, "explorer.panelLeft"],
              ["bottom", PanelBottom, "explorer.panelBottom"],
              ["right", PanelRight, "explorer.panelRight"],
            ] as const
          ).map(([k, Icon, key], i) => (
            <button
              key={k}
              onClick={() => onTogglePanel(k)}
              aria-pressed={panels[k]}
              aria-label={t(key)}
              title={t(key)}
              className={`grid h-10 w-10 place-items-center border border-hair ${i ? "border-s-0" : ""} ${panels[k] ? "bg-play/10 text-play" : "text-ink-soft hover:text-ink"}`}
            >
              <Icon size={17} />
            </button>
          ))}
        </div>
        {onEdit && (
          <button
            onClick={onEdit}
            className="inline-flex h-10 items-center gap-2 border border-hair px-3 text-sm font-semibold uppercase tracking-[0.08em] text-ink hover:bg-xbg"
          >
            <SlidersHorizontal size={16} aria-hidden />{" "}
            {editLabel ?? t("explorer.edit")}
          </button>
        )}
        <button
          className={iconBtn}
          onClick={() =>
            document.documentElement.requestFullscreen?.().catch(() => {})
          }
          aria-label={t("explorer.fullscreen")}
          title={t("explorer.fullscreen")}
        >
          <Maximize size={17} />
        </button>
        <div className="flex" role="group" aria-label={t("nav.theme")}>
          <button
            onClick={() => dark && toggle()}
            aria-pressed={!dark}
            className={`grid h-10 w-10 place-items-center border border-hair ${!dark ? "bg-play text-white" : "text-ink"}`}
            aria-label="Light"
          >
            <Sun size={17} />
          </button>
          <button
            onClick={() => !dark && toggle()}
            aria-pressed={dark}
            className={`grid h-10 w-10 place-items-center border border-s-0 border-hair ${dark ? "bg-play text-white" : "text-ink"}`}
            aria-label="Dark"
          >
            <Moon size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
