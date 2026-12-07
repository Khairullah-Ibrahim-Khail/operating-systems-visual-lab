import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import {
  osOf,
  priorityKind,
  type ProcessSpec,
  type SceneState,
  type SchedulerConfig,
} from "@/simulations/cpu-scheduling/types";
import type { ProcessColorMap } from "@/visualizations/processes/processColors";
import type { StepView } from "./stepView";
import { osText } from "./osText";

export function StepPanel({
  view,
  index,
  total,
}: {
  view: StepView;
  index: number;
  total: number;
}) {
  const { t } = useI18n();
  return (
    <div aria-live="polite">
      <div className="mb-1 font-mono text-[11px] text-muted">
        {t("explorer.stepOf", { n: index + 1, total })}
      </div>
      <h2 className="text-xl font-bold tracking-tight">{view.title}</h2>
      <p className="mt-0.5 text-sm font-medium text-accent">{view.subtitle}</p>
      <div className="mt-3 space-y-2 text-sm leading-relaxed">
        {view.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      {view.candidates && view.candidates.rows.length > 0 && (
        <table className="tabular mt-4 w-full font-mono text-xs">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="py-1 text-start font-medium">PCB</th>
              <th className="py-1 text-end font-medium">
                {view.candidates.label}
              </th>
            </tr>
          </thead>
          <tbody>
            {view.candidates.rows.map((r) => (
              <tr
                key={r.pid}
                className={`border-b border-border/50 ${r.chosen ? "bg-accent/10 font-semibold text-accent" : ""}`}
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
        <table className="tabular mt-4 w-full font-mono text-[11px]">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="py-1 text-start font-medium">PID</th>
              <th className="py-1 text-end font-medium">CT</th>
              <th className="py-1 text-end font-medium">TAT</th>
              <th className="py-1 text-end font-medium">WT</th>
              <th className="py-1 text-end font-medium">RT</th>
            </tr>
          </thead>
          <tbody>
            {view.results.map((r) => (
              <tr key={r.id} className="border-b border-border/50">
                <td className="py-1 font-semibold">{r.id}</td>
                <td className="py-1 text-end">{r.completion}</td>
                <td className="py-1 text-end">{r.turnaround}</td>
                <td className="py-1 text-end">{r.waiting}</td>
                <td className="py-1 text-end">{r.response}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {view.facts.length > 0 && (
        <dl className="mt-4 divide-y divide-border rounded-lg border border-border text-xs">
          {view.facts.map(([k, v]) => (
            <div
              key={k}
              className="grid grid-cols-[7.5rem_1fr] gap-2 px-2.5 py-1.5"
            >
              <dt className="text-muted">{k}</dt>
              <dd className="font-mono font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Field-by-field view of one PCB at the current instant, like a packet inspector. */
export function PcbInspector({
  pid,
  state,
  stateLabel,
  processes,
  config,
  colors,
  onClose,
}: {
  pid: string;
  state: SceneState;
  stateLabel: string;
  processes: ProcessSpec[];
  config: SchedulerConfig;
  colors: ProcessColorMap;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const p = processes.find((x) => x.id === pid);
  if (!p) return null;
  const all = p.bursts?.length ? p.bursts : [p.burst];
  const totalCpu = all.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  const used = totalCpu - (state.cpuLeft?.[pid] ?? state.remaining[pid]);
  const waiting = state.deviceQueue?.includes(pid);
  const terminated = state.completed.includes(pid);
  const onCpu = state.cpu.pid === pid && state.cpu.mode === "user";
  const ctx = terminated
    ? t("explorer.pcb.ctxGone")
    : onCpu
      ? t("explorer.pcb.ctxOnCpu")
      : used > 0
        ? t("explorer.pcb.ctxSaved")
        : t("explorer.pcb.ctxNone");
  const kind = priorityKind(config.algorithm);
  const fair = state.fair;
  const r1 = (n: number | undefined) =>
    n === undefined ? "–" : String(Math.round(n * 10) / 10);
  const multi = config.algorithm === "mlq" || config.algorithm === "mlfq";

  const rows: Array<[string, string]> = [
    ["pid", pid],
    ["state", stateLabel],
    ...((kind === "textbook"
      ? [["priority", String(state.effectivePriority[pid])]]
      : []) as Array<[string, string]>),
    ...((kind === "rt" ? [["rtPriority", String(p.priority)]] : []) as Array<
      [string, string]
    >),
    ...((kind === "win"
      ? [
          ["basePriority", String(p.priority)],
          ["currentPriority", String(state.effectivePriority[pid])],
        ]
      : []) as Array<[string, string]>),
    ...((kind === "nice" && fair
      ? [
          ["nice", String(p.priority)],
          ["weight", String(fair.weight[pid])],
          ["vruntime", r1(fair.vruntime[pid])],
          ...(fair.keyedBy === "deadline"
            ? [
                ["deadline", r1(fair.deadline[pid])],
                ["eligible", fair.eligible[pid] ? "✓" : "✗"],
              ]
            : []),
        ]
      : []) as Array<[string, string]>),
    ...(multi
      ? ([["level", String(state.level[pid])]] as Array<[string, string]>)
      : []),
    ["arrival", `t = ${p.arrival}`],
    ["burst", all.length > 1 ? all.join(" · ") : String(p.burst)],
    ["used", String(used)],
    ["remaining", String(state.cpuLeft?.[pid] ?? state.remaining[pid])],
    ...(waiting
      ? ([["io", `${state.ioRemaining[pid]}`]] as Array<[string, string]>)
      : []),
    ["waited", String(state.waited[pid])],
    ["context", ctx],
  ];

  return (
    <div>
      <button
        onClick={onClose}
        className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-text"
      >
        <ArrowLeft size={13} className="rtl:rotate-180" aria-hidden />{" "}
        {t("explorer.closeInspector")}
      </button>
      <div className="mb-3 flex items-center gap-2">
        <span
          className="h-3 w-3 rounded-sm"
          style={{ background: colors[pid]?.fill }}
          aria-hidden
        />
        <h2 className="font-mono text-lg font-bold">
          {osText(t, osOf(config.algorithm))("explorer.pcbTitle")} {pid}
        </h2>
        <span className="text-xs text-muted">
          {t("explorer.inspector")} · t = {state.time}
        </span>
      </div>
      <dl className="divide-y divide-border rounded-lg border border-border">
        {rows.map(([key, value]) => (
          <div key={key} className="px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-xs font-medium">
                {t(`explorer.pcb.${key}.label` as MessageKey)}
              </dt>
              <dd className="font-mono text-xs font-semibold">{value}</dd>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-muted">
              {t(`explorer.pcb.${key}.help` as MessageKey)}
            </p>
          </div>
        ))}
      </dl>
    </div>
  );
}
