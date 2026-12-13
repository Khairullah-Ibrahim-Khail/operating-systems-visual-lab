import type { BootScenario, BootStep } from "@/simulations/boot/engine";
import { DURATION, configsOf } from "@/simulations/boot/configs";

type K = (key: string, p?: Record<string, string | number>) => string;
export const keyOf = (s: BootStep) => s.baseKey ?? s.key;

/** The configuration files and command outputs of this boot path; the ones this step uses come first, outlined. */
export function ConfigView({
  sc,
  step,
  k,
}: {
  sc: BootScenario;
  step: BootStep | null;
  k: K;
}) {
  const files = configsOf(sc);
  const used = (id: string) =>
    !!step && files.find((f) => f.id === id)!.usedAt.includes(keyOf(step));
  const ordered = [...files].sort(
    (a, b) => Number(used(b.id)) - Number(used(a.id)),
  );
  if (!files.length)
    return (
      <p className="p-4 text-[13px] text-ink-soft">{k("configView.none")}</p>
    );
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-1">
      <p className="text-[12px] text-ink-soft">{k("configView.about")}</p>
      {ordered.map((f) => (
        <section
          key={f.id}
          className="border bg-xbg"
          style={{
            borderColor: used(f.id) ? "#2563eb" : "var(--hair)",
            borderWidth: used(f.id) ? 2 : 1,
          }}
        >
          <div
            className={`flex items-center justify-between px-2 py-1 text-[11.5px] font-bold ${used(f.id) ? "text-[#2563eb]" : "text-ink"}`}
          >
            <span className="font-mono">{f.title}</span>
            {used(f.id) && (
              <span className="text-[10.5px] uppercase tracking-[0.1em]">
                {k("configView.used")}
              </span>
            )}
          </div>
          <pre className="overflow-x-auto border-t border-hair/60 px-2 py-1.5 font-mono text-[11.5px] leading-[1.55] text-ink">
            {f.lines.join("\n")}
          </pre>
        </section>
      ))}
    </div>
  );
}

const STAGE_COLOR: Record<string, string> = {
  power: "#64748b",
  firmware: "#b45309",
  loader: "#2563eb",
  kernel: "#dc2626",
  user: "#16a34a",
};

/** How long each stage takes on a typical PC (like systemd-analyze), with the current step marked. */
export function TimelineView({
  steps,
  index,
  title,
  k,
}: {
  steps: BootStep[];
  index: number;
  title: (s: BootStep) => string;
  k: K;
}) {
  const ms = steps.map((s) => DURATION[keyOf(s)] ?? 300);
  const total = ms.reduce((a, b) => a + b, 0);
  const start = ms.map((_, i) => ms.slice(0, i).reduce((a, b) => a + b, 0));
  const byStage = ["power", "firmware", "loader", "kernel", "user"]
    .map(
      (st) =>
        [
          st,
          steps.reduce((a, s, i) => a + (s.stage === st ? ms[i] : 0), 0),
        ] as const,
    )
    .filter(([, v]) => v > 0);
  const sec = (v: number) => `${(v / 1000).toFixed(v < 1000 ? 2 : 1)} s`;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-1 text-ink">
      <p className="text-[12px] text-ink-soft">{k("timeline.about")}</p>
      <div className="font-mono text-[12px]">
        {k("timeline.finished")}{" "}
        {byStage
          .map(([st, v]) => `${sec(v)} (${k(`stage.${st}`).toLowerCase()})`)
          .join(" + ")}{" "}
        = <b>{sec(total)}</b>
      </div>
      <div className="flex h-5 w-full overflow-hidden border border-hair">
        {byStage.map(([st, v]) => (
          <div
            key={st}
            style={{
              width: `${(v / total) * 100}%`,
              background: STAGE_COLOR[st],
            }}
            title={`${k(`stage.${st}`)}: ${sec(v)}`}
          />
        ))}
      </div>
      <div className="mt-1 space-y-0.5">
        {steps.map((s, i) => (
          <div
            key={i}
            className={`grid grid-cols-[13rem_1fr_4rem] items-center gap-2 text-[11.5px] ${i === index ? "font-bold text-ink" : "text-ink-soft"}`}
          >
            <span className="truncate">
              {i + 1}. {title(s)}
            </span>
            <div className="relative h-3.5 bg-xbg">
              <div
                className="absolute inset-y-0"
                style={{
                  left: `${(start[i] / total) * 100}%`,
                  width: `max(2px, ${(ms[i] / total) * 100}%)`,
                  background: s.fail ? "#dc2626" : STAGE_COLOR[s.stage],
                  outline: i === index ? "2px solid #f59e0b" : undefined,
                }}
              />
            </div>
            <span className="text-end font-mono">{sec(ms[i])}</span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">{k("timeline.note")}</p>
    </div>
  );
}
