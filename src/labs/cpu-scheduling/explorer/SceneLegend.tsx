import { useEffect, useRef, useState } from "react";
import { HelpCircle, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import { EVENT_COLORS, type EventKind } from "@/visualizations/eventColors";

/** "?" button in the scene that explains its symbols and colours. */
export function SceneLegend({
  defaultOpen = false,
}: {
  defaultOpen?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const row = (icon: React.ReactNode, text: string) => (
    <li className="flex items-center gap-3">
      <span className="grid w-10 shrink-0 place-items-center">{icon}</span>
      <span>{text}</span>
    </li>
  );

  return (
    <div ref={box} className="absolute end-3 top-3 z-20">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t("explorer.legendOpen")}
        title={t("explorer.legendOpen")}
        className={`grid h-9 w-9 place-items-center border border-hair ${open ? "bg-play text-white" : "bg-panel text-ink hover:bg-xbg"}`}
      >
        {open ? <X size={16} /> : <HelpCircle size={17} />}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t("explorer.legendTitle")}
          className="absolute end-0 top-11 w-72 border border-hair bg-panel p-4 text-[12px] text-ink shadow-lg"
        >
          <h3 className="mb-3 text-[13px] font-bold uppercase tracking-[0.1em]">
            {t("explorer.legendTitle")}
          </h3>
          <ul className="space-y-2.5">
            {row(
              <span className="block w-10 border-t-2 border-dashed border-ink-soft" />,
              t("explorer.legendPath"),
            )}
            {row(
              <span
                className="block w-10 border-t-2 border-dashed"
                style={{ borderColor: EVENT_COLORS.decision.light }}
              />,
              t("explorer.legendActive"),
            )}
            {row(
              <span
                className="block h-4 w-7 border border-ink"
                style={{ background: "hsl(221 58% 70%)" }}
              />,
              t("explorer.legendPcb"),
            )}
            {row(
              <span className="block h-4 w-7 rotate-45 border border-ink bg-panel" />,
              t("explorer.legendModule"),
            )}
            {row(
              <span className="flex w-10 flex-col gap-0.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="block h-[2px] w-full bg-ink-soft" />
                ))}
              </span>,
              t("explorer.legendBus"),
            )}
          </ul>
          <div className="mt-4 border-t border-hair pt-3">
            <div className="mb-2 font-semibold">
              {t("explorer.legendColors")}
            </div>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {(
                [
                  "arrival",
                  "decision",
                  "run",
                  "interrupt",
                  "exit",
                ] as EventKind[]
              ).map((k) => (
                <li key={k} className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: EVENT_COLORS[k].light }}
                    aria-hidden
                  />
                  {t(`explorer.legend.${k}` as MessageKey)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
