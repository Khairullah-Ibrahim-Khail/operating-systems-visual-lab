import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import type { StepPlayer } from "@/animations/hooks/useStepPlayer";
import { Maximize2, Minimize2 } from "lucide-react";
import type { ExplorerStep, StepView } from "./stepView";
import type { OsModel } from "@/simulations/cpu-scheduling/types";
import { osText } from "./osText";

import {
  EVENT_COLORS,
  KIND_OF_STEP,
  type EventKind,
} from "@/visualizations/eventColors";

type Kind = EventKind;
const KIND_OF = KIND_OF_STEP as Record<ExplorerStep["kind"], Kind | null>;
const KIND_COLOR = Object.fromEntries(
  Object.entries(EVENT_COLORS).map(([k, v]) => [k, v.light]),
) as Record<Kind, string>;

/**
 * Bottom panel: every kernel event of the run as a table (like a packet
 * capture), with the playback controls. Click a row to jump to it.
 */
/** Event log of the run; column names follow the selected OS (task / thread, runqueue / ready queues). */
export function EventFlow({
  steps,
  views,
  player,
  ruleLabel,
  expanded,
  onToggleExpand,
  os = "textbook",
}: {
  steps: ExplorerStep[];
  views: StepView[];
  player: StepPlayer;
  ruleLabel: string;
  expanded: boolean;
  os?: OsModel;
  onToggleExpand: () => void;
}) {
  const { t } = useI18n();
  const tx = osText(t, os);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[data-current="true"]');
    const c = box.current;
    if (el && c) {
      const top = el.offsetTop - c.clientHeight / 2 + el.clientHeight;
      c.scrollTop = Math.max(0, top);
    }
  }, [player.index]);

  const info = (s: ExplorerStep): string => {
    if (!("data" in s)) return "";
    const d = s.data;
    switch (s.kind) {
      case "arrival":
        return t("explorer.info.arrival");
      case "select":
        return t("explorer.info.select", {
          rule: ruleLabel,
          n: s.candidates?.length ?? 0,
        });
      case "dispatch":
        return t("explorer.info.dispatch");
      case "run":
        return t("explorer.info.run", { n: s.end! - s.time });
      case "timer":
        return t(
          d.action === "renew"
            ? "explorer.info.timerRenew"
            : "explorer.info.timer",
          { q: d.q },
        );
      case "preempt":
        return t("explorer.info.preempt", { by: d.by });
      case "switch":
        return t("explorer.info.switch", {
          from: d.from,
          pid: d.pid,
          n: d.cost,
        });
      case "idle":
        return t("explorer.info.idle");
      case "exit":
        return t("explorer.info.exit", { tat: d.tat, wt: d.wt });
      case "block":
        return t("explorer.info.block", { n: d.io });
      case "wake":
        return t("explorer.info.wake");
      default:
        return "";
    }
  };

  const modeLabel = (s: ExplorerStep) =>
    s.state.cpu.mode === "user"
      ? "USER"
      : s.state.cpu.mode === "kernel"
        ? "KERNEL"
        : "IDLE";
  const rows = steps
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => KIND_OF[s.kind]);

  return (
    <section className="flex min-h-0 flex-col border border-hair bg-panel">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3">
        <h2 className="text-[17px] font-bold uppercase tracking-[0.14em] text-ink">
          {t("explorer.eventFlow")}
        </h2>
        <ul className="flex flex-wrap items-center gap-3 text-[11px] text-ink">
          {(
            ["arrival", "decision", "run", "io", "interrupt", "exit"] as const
          ).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: KIND_COLOR[k] }}
                aria-hidden
              />
              {t(`explorer.legend.${k}` as MessageKey)}
            </li>
          ))}
        </ul>
        <button
          onClick={onToggleExpand}
          aria-pressed={expanded}
          aria-label={t(
            expanded ? "explorer.flowCollapse" : "explorer.flowExpand",
          )}
          title={t(expanded ? "explorer.flowCollapse" : "explorer.flowExpand")}
          className="ms-auto grid h-8 w-8 place-items-center border border-hair text-ink hover:bg-xbg"
        >
          {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </div>

      <div ref={box} className="mt-2 min-h-0 flex-1 overflow-auto">
        <table
          className={`w-full text-[13px] text-ink ${expanded ? "min-w-[46rem]" : "min-w-[34rem]"}`}
          aria-label={t("explorer.eventFlow")}
        >
          <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-[0.1em]">
            <tr className="border-b border-hair">
              {(
                [
                  "no",
                  "time",
                  "event",
                  "process",
                  "mode",
                  "queue",
                  ...(expanded ? (["info"] as const) : []),
                ] as const
              ).map((c) => (
                <th key={c} className="px-3 py-1.5 text-start font-bold">
                  {tx(`explorer.col.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, i }, n) => {
              const kind = KIND_OF[s.kind]!;
              const current = i === player.index;
              const future = i > player.index;
              const pid =
                "data" in s
                  ? s.data.placed !== undefined
                    ? String(s.data.placed)
                    : String(s.data.pids ?? s.data.pid ?? "—") +
                      (s.data.cpu !== undefined &&
                      s.kind !== "run" &&
                      s.kind !== "idle"
                        ? ` · CPU${s.data.cpu}`
                        : "")
                  : "—";
              const time =
                "data" in s
                  ? s.end !== undefined
                    ? `${s.time} → ${s.end}`
                    : `${s.time}`
                  : "";
              return (
                <tr
                  key={i}
                  data-current={current ? "true" : undefined}
                  onClick={() => player.seek(i)}
                  className={`cursor-pointer border-b border-hair/50 ${current ? "bg-play/10" : n % 2 ? "bg-xbg/60" : ""} ${future ? "opacity-55" : ""} hover:bg-play/5`}
                >
                  <td className="px-3 py-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        player.seek(i);
                      }}
                      aria-label={`${views[i].title} ${pid}`}
                      className="grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold text-white"
                      style={{ background: KIND_COLOR[kind] }}
                    >
                      {n + 1}
                    </button>
                  </td>
                  <td className="px-3 py-1 whitespace-nowrap">t = {time}</td>
                  <td className="px-3 py-1 font-semibold whitespace-nowrap">
                    {views[i].title}
                  </td>
                  <td className="px-3 py-1">{pid}</td>
                  <td className="px-3 py-1">{modeLabel(s)}</td>
                  <td className="px-3 py-1 whitespace-nowrap">
                    {s.state.cores
                      ? s.state.readyQueues
                          .map((q, c) => `CPU${c}: ${q.join(" → ") || "—"}`)
                          .join("  |  ")
                      : s.state.readyQueues.flat().join(" → ") || "—"}
                  </td>
                  {expanded && (
                    <td className="px-3 py-1 text-ink-soft">{info(s)}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
