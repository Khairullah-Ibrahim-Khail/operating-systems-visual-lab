import { useMemo, useState } from "react";
import { AlertTriangle, FileUp } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  parseTrace,
  TRACE_LIMITS,
} from "@/simulations/cpu-scheduling/traceReplay";
import { EXAMPLE_TRACE } from "@/simulations/cpu-scheduling/exampleTrace";
import { Button } from "@/shared/components/ui";

/** Paste or open a recorded Linux scheduler trace; shows what was found before applying. */
export function TraceLoader({
  initial,
  onApply,
}: {
  initial: string;
  onApply: (text: string) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState(initial);
  const parsed = useMemo(() => parseTrace(text), [text]);
  const tasks = useMemo(
    () =>
      new Set(
        parsed.events
          .flatMap((e) =>
            e.kind === "switch" ? [e.prev.pid, e.next.pid] : [e.task.pid],
          )
          .filter((p) => p !== 0),
      ).size,
    [parsed],
  );

  const openFile = (file: File | undefined) => {
    if (!file) return;
    file
      .text()
      .then(setText)
      .catch(() => {});
  };

  return (
    <div className="space-y-3 p-4">
      <p className="text-sm text-muted">{t("explorer.trace.howTo")}</p>
      <pre className="overflow-x-auto rounded-md border border-border bg-surface-2 p-2 text-[11px] leading-relaxed">
        {
          "sudo perf sched record -C 0-1 -- sleep 1\nperf sched script > trace.txt"
        }
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-2">
          <FileUp size={15} aria-hidden /> {t("explorer.trace.open")}
          <input
            type="file"
            accept=".txt,.log,.trace,text/plain"
            className="sr-only"
            onChange={(e) => openFile(e.target.files?.[0])}
          />
        </label>
        <Button onClick={() => setText(EXAMPLE_TRACE)}>
          {t("explorer.trace.example")}
        </Button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        aria-label={t("explorer.trace.paste")}
        placeholder={t("explorer.trace.paste")}
        className="h-48 w-full rounded-md border border-border bg-surface p-2 font-mono text-[11px] leading-snug"
      />
      {parsed.error ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-danger">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden />
          {t(`explorer.trace.err.${parsed.error}`, {
            n: parsed.cpus,
            max: TRACE_LIMITS.maxCpus,
          })}
        </p>
      ) : (
        <p className="text-sm text-success">
          {t("explorer.trace.found", {
            events: parsed.events.length,
            cpus: parsed.cpus,
            tasks,
          })}
          {parsed.events.length < parsed.totalEvents &&
            ` ${t("explorer.trace.cut", { total: parsed.totalEvents, tasks: TRACE_LIMITS.maxTasks, events: TRACE_LIMITS.maxEvents })}`}
        </p>
      )}
      <div className="flex justify-end">
        <Button
          variant="primary"
          onClick={() => onApply(text)}
          disabled={!!parsed.error}
        >
          {t("explorer.done")}
        </Button>
      </div>
    </div>
  );
}
