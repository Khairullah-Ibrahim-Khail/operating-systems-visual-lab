import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Minus, Plus, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { useMsg } from "@/shared/hooks/useMsg";
import {
  LIMITS,
  validateCpuInput,
} from "@/simulations/cpu-scheduling/validate";
import type {
  ProcessSpec,
  SchedulerConfig,
} from "@/simulations/cpu-scheduling/types";
import { colorMap } from "@/visualizations/processes/processColors";
import { Button } from "@/shared/components/ui";
import { ProcessTableEditor } from "../ProcessTableEditor";
import { TraceLoader } from "./TraceLoader";

const numberInput =
  "tabular w-16 rounded-md border border-border bg-surface px-2 py-1 text-sm";
const fieldLabel = "mb-1 block text-xs font-medium text-muted";

/** Edits a draft of the process table and settings; applied only when valid. */
export function SetupDialog({
  processes,
  config,
  onApply,
  onClose,
  traceText,
  onApplyTrace,
}: {
  processes: ProcessSpec[];
  config: SchedulerConfig;
  onApply: (p: ProcessSpec[], c: SchedulerConfig) => void;
  onClose: () => void;
  traceText: string;
  onApplyTrace: (text: string) => void;
}) {
  const { t } = useI18n();
  const m = useMsg();
  const [draftP, setDraftP] = useState(() => processes.map((p) => ({ ...p })));
  const [draftC, setDraftC] = useState(config);
  const panel = useRef<HTMLDivElement>(null);
  const validation = useMemo(
    () => validateCpuInput(draftP, draftC),
    [draftP, draftC],
  );
  const colors = useMemo(() => colorMap(draftP.map((p) => p.id)), [draftP]);
  const set = (c: Partial<SchedulerConfig>) =>
    setDraftC((s) => ({ ...s, ...c }));
  const algo = draftC.algorithm;
  const isPriority = algo === "priority-np" || algo === "priority-p";

  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const apply = () => {
    if (validation.ok)
      onApply(validation.value.processes, validation.value.config);
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t("explorer.edit")}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-surface shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-semibold">{t("explorer.edit")}</h2>
          <button
            onClick={onClose}
            className="rounded p-1 text-muted hover:bg-surface-2 hover:text-text"
            aria-label={t("common.close")}
          >
            <X size={18} />
          </button>
        </div>

        {algo === "linux-trace" ? (
          <TraceLoader initial={traceText} onApply={onApplyTrace} />
        ) : (
          <>
            <div className="space-y-5 p-4">
              <ProcessTableEditor
                processes={draftP}
                onChange={setDraftP}
                config={draftC}
                issues={validation.ok ? [] : validation.issues}
                colors={colors}
              />

              <div className="flex flex-wrap gap-4 border-t border-border pt-4">
                {(algo === "rr" ||
                  algo === "linux-rr" ||
                  algo === "win-priority") && (
                  <label>
                    <span className={fieldLabel}>{t("lab.cpu.quantum")}</span>
                    <input
                      type="number"
                      min={1}
                      max={LIMITS.maxQuantum}
                      value={draftC.quantum}
                      onChange={(e) => set({ quantum: Number(e.target.value) })}
                      className={numberInput}
                    />
                  </label>
                )}
                <label>
                  <span className={fieldLabel}>
                    {t("lab.cpu.contextSwitch")}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={LIMITS.maxContextSwitch}
                    value={draftC.contextSwitch}
                    onChange={(e) =>
                      set({ contextSwitch: Number(e.target.value) })
                    }
                    className={numberInput}
                  />
                </label>
                {isPriority && (
                  <label>
                    <span className={fieldLabel}>{t("lab.cpu.aging")}</span>
                    <select
                      value={draftC.agingInterval}
                      onChange={(e) =>
                        set({ agingInterval: Number(e.target.value) })
                      }
                      className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
                    >
                      {[0, 1, 2, 3, 5, 10].map((n) => (
                        <option key={n} value={n}>
                          {n === 0
                            ? t("lab.cpu.agingOff")
                            : t("lab.cpu.agingEvery", { n })}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {algo === "mlq" && (
                <div className="space-y-1.5">
                  {draftC.mlqQueues.map((q, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <span className="w-16 font-mono text-xs text-muted">
                        {t("lab.cpu.queueLabel", { n: i })}
                      </span>
                      <select
                        value={q.policy}
                        onChange={(e) =>
                          set({
                            mlqQueues: draftC.mlqQueues.map((x, j) =>
                              j === i
                                ? {
                                    ...x,
                                    policy: e.target.value as "rr" | "fcfs",
                                  }
                                : x,
                            ),
                          })
                        }
                        className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
                        aria-label={`${t("lab.cpu.queueLabel", { n: i })} ${t("lab.cpu.policy")}`}
                      >
                        <option value="rr">RR</option>
                        <option value="fcfs">FCFS</option>
                      </select>
                      {q.policy === "rr" && (
                        <input
                          type="number"
                          min={1}
                          value={q.quantum}
                          onChange={(e) =>
                            set({
                              mlqQueues: draftC.mlqQueues.map((x, j) =>
                                j === i
                                  ? { ...x, quantum: Number(e.target.value) }
                                  : x,
                              ),
                            })
                          }
                          className={numberInput}
                          aria-label={`${t("lab.cpu.queueLabel", { n: i })} ${t("lab.cpu.quantum")}`}
                        />
                      )}
                    </div>
                  ))}
                  <LevelButtons
                    canAdd={draftC.mlqQueues.length < LIMITS.maxLevels}
                    canRemove={draftC.mlqQueues.length > 1}
                    onAdd={() =>
                      set({
                        mlqQueues: [
                          ...draftC.mlqQueues,
                          { policy: "fcfs", quantum: 2 },
                        ],
                      })
                    }
                    onRemove={() =>
                      set({ mlqQueues: draftC.mlqQueues.slice(0, -1) })
                    }
                  />
                </div>
              )}

              {algo === "mlfq" && (
                <div className="space-y-1.5">
                  {draftC.mlfqQuanta.map((q, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <span className="w-16 font-mono text-xs text-muted">
                        {t("lab.cpu.levelLabel", { n: i })}
                      </span>
                      <span className="text-xs text-muted">RR q</span>
                      <input
                        type="number"
                        min={1}
                        value={q}
                        onChange={(e) =>
                          set({
                            mlfqQuanta: draftC.mlfqQuanta.map((x, j) =>
                              j === i ? Number(e.target.value) : x,
                            ),
                          })
                        }
                        className={numberInput}
                        aria-label={`${t("lab.cpu.levelLabel", { n: i })} ${t("lab.cpu.quantum")}`}
                      />
                    </div>
                  ))}
                  <div className="flex items-center gap-2 text-sm">
                    <span className="w-16 font-mono text-xs text-muted">
                      {t("lab.cpu.levelLabel", { n: draftC.mlfqQuanta.length })}
                    </span>
                    <span className="text-xs text-muted">FCFS</span>
                  </div>
                  <LevelButtons
                    canAdd={draftC.mlfqQuanta.length < LIMITS.maxLevels - 1}
                    canRemove={draftC.mlfqQuanta.length > 1}
                    onAdd={() =>
                      set({
                        mlfqQuanta: [
                          ...draftC.mlfqQuanta,
                          draftC.mlfqQuanta[draftC.mlfqQuanta.length - 1] * 2,
                        ],
                      })
                    }
                    onRemove={() =>
                      set({ mlfqQuanta: draftC.mlfqQuanta.slice(0, -1) })
                    }
                  />
                </div>
              )}

              {!validation.ok && (
                <div
                  role="alert"
                  className="rounded-lg border border-danger/40 bg-danger/5 p-3"
                >
                  <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-danger">
                    <AlertTriangle size={15} aria-hidden />{" "}
                    {t("validation.title")}
                  </p>
                  <ul className="list-disc ps-5 text-sm">
                    {validation.issues.map((i, k) => (
                      <li key={k}>{m(i.message)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-border px-4 py-3">
              <Button
                variant="primary"
                onClick={apply}
                disabled={!validation.ok}
              >
                {t("explorer.done")}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LevelButtons({
  canAdd,
  canRemove,
  onAdd,
  onRemove,
}: {
  canAdd: boolean;
  canRemove: boolean;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const cls =
    "grid h-7 w-7 place-items-center rounded-md border border-border text-muted hover:bg-surface-2 hover:text-text disabled:opacity-30";
  return (
    <div className="flex gap-1.5 pt-1">
      <button
        onClick={onAdd}
        disabled={!canAdd}
        className={cls}
        aria-label={t("lab.cpu.addLevel")}
        title={t("lab.cpu.addLevel")}
      >
        <Plus size={14} />
      </button>
      <button
        onClick={onRemove}
        disabled={!canRemove}
        className={cls}
        aria-label={t("lab.cpu.removeLevel")}
        title={t("lab.cpu.removeLevel")}
      >
        <Minus size={14} />
      </button>
    </div>
  );
}
