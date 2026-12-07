import type { ReactNode } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  PREEMPTIVE,
  osOf,
  type CpuAlgorithm,
  type SceneState,
} from "@/simulations/cpu-scheduling/types";
import { RbTreeView } from "./RbTreeView";
import { ReadyStructure } from "./ReadyStructure";
import type {
  ProcessSpec,
  SchedulerConfig,
} from "@/simulations/cpu-scheduling/types";
import { osText } from "./osText";
import type { StepView } from "./stepView";

/**
 * Right panel: the algorithm overview (name, type badge, description, facts),
 * followed by the explanation of the current step — or the PCB inspector.
 */
export function OverviewPanel({
  algo,
  fair,
  picked,
  intro,
  view,
  index,
  total,
  inspector,
  state,
  specs,
  config,
}: {
  algo: CpuAlgorithm;
  state?: SceneState;
  specs?: ProcessSpec[];
  config?: SchedulerConfig;
  fair?: SceneState["fair"];
  picked: string | null;
  intro: StepView;
  view: StepView;
  index: number;
  total: number;
  inspector: ReactNode | null;
}) {
  const { t } = useI18n();
  const atIntro = index === 0;

  return (
    <section className="flex min-h-0 flex-col border border-hair bg-panel">
      <h2 className="px-4 pb-2 pt-4 text-[17px] font-bold uppercase tracking-[0.14em] text-ink">
        {t("explorer.panelOverview")}
      </h2>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-4"
        aria-live="polite"
      >
        {atIntro ? (
          <div className="flex items-start justify-between gap-3 border-b border-hair pb-3">
            <div className="min-w-0">
              <div className="text-4xl font-extrabold uppercase leading-none tracking-[0.04em] text-ink">
                {t(`sim.cpu.short.${algo}` as MessageKey)}
              </div>
              <div className="mt-2 text-lg leading-snug text-play">
                {t(`sim.cpu.algo.${algo}` as MessageKey)}
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Badge algo={algo} />
              <ModelBadge algo={algo} />
            </div>
          </div>
        ) : (
          // While stepping, the overview shrinks to one line so the step explanation has the room.
          <div className="flex items-center gap-2 border-b border-hair pb-2">
            <span className="text-lg font-extrabold uppercase tracking-[0.04em] text-ink">
              {t(`sim.cpu.short.${algo}` as MessageKey)}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-play">
              {t(`sim.cpu.algo.${algo}` as MessageKey)}
            </span>
            <Badge algo={algo} />
          </div>
        )}

        {inspector ?? (
          <>
            {atIntro && (
              <>
                {intro.body.map((p) => (
                  <p
                    key={p}
                    className="mt-3 text-[13px] leading-relaxed text-ink"
                  >
                    {p}
                  </p>
                ))}
                <LinuxNote text={intro.linux} title={intro.noteTitle} />
                <FactTable facts={intro.facts} />
              </>
            )}

            {!atIntro && (
              <div className="pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  {t("explorer.panelStep")} · {index + 1} / {total}
                </div>
                <h3 className="mt-1 text-xl font-bold uppercase tracking-[0.06em] text-ink">
                  {view.title}
                </h3>
                <p className="text-sm text-play">{view.subtitle}</p>
                {view.body.map((p) => (
                  <p
                    key={p}
                    className="mt-2 text-[13px] leading-relaxed text-ink"
                  >
                    {p}
                  </p>
                ))}

                {/* The algorithm's own ready structure, right under the explanation. */}
                {fair && <RbTreeView fair={fair} picked={picked} />}
                {!fair && state && specs && config && (
                  <div className="mt-3 border-t border-hair pt-3">
                    <ReadyStructure
                      algo={algo}
                      state={state}
                      specs={specs}
                      config={config}
                      picked={picked}
                    />
                  </div>
                )}

                <LinuxNote text={view.linux} title={view.noteTitle} />

                {view.candidates && view.candidates.rows.length > 0 && (
                  <table className="mt-3 w-full text-xs text-ink">
                    <thead>
                      <tr className="border-b border-hair text-[11px] uppercase tracking-[0.1em] text-ink-soft">
                        <th className="py-1 text-start font-semibold">
                          {osText(t, osOf(algo))("explorer.candidate")}
                        </th>
                        <th className="py-1 text-end font-semibold">
                          {view.candidates.label}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.candidates.rows.map((r) => (
                        <tr
                          key={r.pid}
                          className={`border-b border-hair/60 ${r.chosen ? "bg-play/10 font-bold text-play" : ""}`}
                        >
                          <td className="py-1">
                            {r.chosen ? "▶ " : ""}
                            {r.pid}
                          </td>
                          <td className="py-1 text-end">{r.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {view.results && (
                  <table className="mt-3 w-full text-xs text-ink">
                    <thead>
                      <tr className="border-b border-hair text-[11px] uppercase tracking-[0.1em] text-ink-soft">
                        {["PID", "CT", "TAT", "WT", "RT"].map((h, i) => (
                          <th
                            key={h}
                            className={`py-1 font-semibold ${i ? "text-end" : "text-start"}`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {view.results.map((r) => (
                        <tr key={r.id} className="border-b border-hair/60">
                          <td className="py-1 font-bold">{r.id}</td>
                          <td className="py-1 text-end">{r.completion}</td>
                          <td className="py-1 text-end">{r.turnaround}</td>
                          <td className="py-1 text-end">{r.waiting}</td>
                          <td className="py-1 text-end">{r.response}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <FactTable facts={view.facts} />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function FactTable({ facts }: { facts: Array<[string, string]> }) {
  if (!facts.length) return null;
  return (
    <dl className="mt-3">
      {facts.map(([k, v]) => (
        <div
          key={k}
          className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3 border-b border-hair py-2.5 text-[13px]"
        >
          <dt className="font-bold uppercase tracking-[0.08em] text-ink">
            {k}
          </dt>
          <dd className="text-end text-ink-soft">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Badge({ algo }: { algo: CpuAlgorithm }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 bg-success/10 px-2 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-success">
      <span className="h-2 w-2 rounded-full bg-success" aria-hidden />
      {PREEMPTIVE.has(algo)
        ? t("lab.cpu.preemptive")
        : t("lab.cpu.nonPreemptive")}
    </span>
  );
}

/** "In Linux" note: how the real kernel differs from the textbook model at this point. */
function LinuxNote({ text, title }: { text?: string; title?: string }) {
  const { t } = useI18n();
  if (!text) return null;
  return (
    <div className="mt-3 border-s-2 border-ink-soft/50 bg-xbg px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
      <span className="me-1.5 font-bold uppercase tracking-[0.1em] text-ink">
        {title ?? t("linux.title")}
      </span>
      {text}
    </div>
  );
}

function ModelBadge({ algo }: { algo: CpuAlgorithm }) {
  const { t } = useI18n();
  const os = osOf(algo);
  const label =
    algo === "linux-trace"
      ? t("linux.badgeTrace")
      : os === "linux"
        ? t("linux.badgeLinux")
        : os === "windows"
          ? t("windows.badge")
          : t("linux.badgeTextbook");
  return (
    <span className="shrink-0 border border-hair px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
      {label}
    </span>
  );
}
