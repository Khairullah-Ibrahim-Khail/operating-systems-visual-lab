import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  OS_ALGORITHMS,
  PREEMPTIVE,
  type CpuAlgorithm,
  type OsModel,
} from "@/simulations/cpu-scheduling/types";
import type { Phase } from "./phases";

type Filter = "all" | "non" | "pre";

/** Left panel: algorithm list; the selected algorithm expands into its numbered phases. */
export function AlgorithmPanel({
  os,
  algo,
  onSelect,
  phases,
  currentPhase,
  onPhase,
}: {
  os: OsModel;
  algo: CpuAlgorithm;
  onSelect: (a: CpuAlgorithm) => void;
  phases: Phase[];
  currentPhase: number;
  onPhase: (p: Phase) => void;
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<Filter>("all");
  const activeRef = useRef<HTMLLIElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const list = OS_ALGORITHMS[os];
  // The filter only matters when the list mixes preemptive and non-preemptive algorithms.
  const mixed =
    list.some((a) => PREEMPTIVE.has(a)) && list.some((a) => !PREEMPTIVE.has(a));
  const shown = list.filter(
    (a) =>
      !mixed || filter === "all" || (filter === "pre") === PREEMPTIVE.has(a),
  );
  const count = (f: Filter) =>
    list.filter((a) => f === "all" || (f === "pre") === PREEMPTIVE.has(a))
      .length;

  useEffect(() => {
    const el = activeRef.current;
    const box = listRef.current;
    if (el && box) {
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 60)
        box.scrollTop = top - box.clientHeight / 3;
    }
  }, [currentPhase]);

  const outcome = (p: Phase) =>
    p.outcome === "idle"
      ? ""
      : t(`explorer.phase.${p.outcome}` as MessageKey, { by: p.by ?? "" });

  return (
    <section className="flex min-h-0 flex-col border border-hair bg-panel">
      <h2 className="whitespace-nowrap px-4 pb-3 pt-4 text-[15px] font-bold uppercase tracking-[0.08em] text-ink">
        {t("explorer.panelAlgorithms")}
      </h2>
      {mixed && (
        <div
          className="mx-3 mb-2 grid grid-cols-[0.6fr_1.2fr_1fr] border border-hair text-[9.5px] font-semibold uppercase tracking-[0.04em]"
          role="tablist"
        >
          {(["all", "non", "pre"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`flex items-center justify-center gap-1 border-s border-hair px-1 py-1.5 first:border-s-0 ${filter === f ? "border-b-2 border-b-play text-ink" : "text-ink-soft hover:text-ink"}`}
            >
              <span className="text-center leading-tight">
                {t(
                  f === "all"
                    ? "explorer.filterAll"
                    : f === "non"
                      ? "explorer.filterNonPre"
                      : "explorer.filterPre",
                )}
              </span>
              <span
                className={`grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] ${filter === f ? "bg-play text-white" : "bg-xbg text-ink-soft"}`}
              >
                {count(f)}
              </span>
            </button>
          ))}
        </div>
      )}

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <ul>
          {shown.map((a) => {
            const selected = a === algo;
            return (
              <li key={a} className="border-b border-hair last:border-b-0">
                <button
                  onClick={() => onSelect(a)}
                  aria-current={selected ? "true" : undefined}
                  className={`my-1 flex w-full items-center gap-3 px-2 py-2 text-start ${selected ? "border border-select bg-select/5" : "border border-transparent hover:bg-xbg"}`}
                >
                  <span
                    className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${selected ? "border-success bg-success" : "border-ink-soft/50"}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold uppercase tracking-[0.06em] text-ink">
                      {t(`sim.cpu.short.${a}` as MessageKey)}
                    </span>
                    <span className="block truncate text-xs text-ink-soft">
                      {t(`sim.cpu.algo.${a}` as MessageKey)}
                    </span>
                  </span>
                  {selected ? (
                    <ChevronDown
                      size={17}
                      className="text-select"
                      aria-hidden
                    />
                  ) : (
                    <ChevronRight
                      size={17}
                      className="text-ink rtl:rotate-180"
                      aria-hidden
                    />
                  )}
                </button>

                {selected && phases.length > 0 && (
                  <ol className="mb-2 ms-2 mt-1 space-y-0.5">
                    {phases.map((p, i) => {
                      const active = i === currentPhase;
                      const done = i < currentPhase;
                      return (
                        <li key={p.first} ref={active ? activeRef : undefined}>
                          <button
                            onClick={() => onPhase(p)}
                            aria-current={active ? "step" : undefined}
                            className={`flex w-full items-start gap-2.5 px-1.5 py-1.5 text-start ${active ? "bg-play/10" : "hover:bg-xbg"}`}
                          >
                            <span
                              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                                active
                                  ? "bg-play text-white"
                                  : done
                                    ? "bg-success text-white"
                                    : "border border-hair text-ink-soft"
                              }`}
                            >
                              {i + 1}
                            </span>
                            <span className="min-w-0">
                              <span
                                className={`block text-[13px] font-bold uppercase tracking-[0.05em] ${active ? "text-play" : "text-ink"}`}
                              >
                                {p.pid
                                  ? t("explorer.phase.runs", { pid: p.pid })
                                  : t("explorer.phase.idle")}
                              </span>
                              <span className="block text-[11px] text-ink-soft">
                                {p.cpu !== undefined && `CPU${p.cpu} · `}
                                {t("explorer.phase.span", {
                                  a: p.start,
                                  b: p.end,
                                })}
                                {outcome(p) && ` · ${outcome(p)}`}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
