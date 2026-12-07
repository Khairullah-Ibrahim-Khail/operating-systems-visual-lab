import { Fragment, type ReactNode } from "react";
import { LayoutGroup, motion, MotionConfig } from "framer-motion";
import { ArrowDown, ArrowRight, ArrowUp, Cpu, Timer } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  priorityKind,
  type ProcessSpec,
  type SchedulerConfig,
} from "@/simulations/cpu-scheduling/types";
import type { ProcessColorMap } from "@/visualizations/processes/processColors";
import type { ExplorerStep, Region } from "./stepView";

interface Props {
  step: ExplorerStep;
  processes: ProcessSpec[];
  config: SchedulerConfig;
  colors: ProcessColorMap;
  highlight: Region[];
  selectedPcb: string | null;
  onPcb: (pid: string) => void;
}

const glide = { type: "tween", duration: 0.45, ease: "easeInOut" } as const;

function Box({
  title,
  icon,
  active,
  children,
  className = "",
}: {
  title: string;
  icon?: ReactNode;
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border bg-surface transition-[border-color,box-shadow] duration-300 ${active ? "border-accent shadow-[0_0_0_3px] shadow-accent/15" : "border-border"} ${className}`}
    >
      <header
        className={`flex items-center gap-1.5 border-b px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${active ? "border-accent/40 text-accent" : "border-border text-muted"}`}
      >
        {icon}
        {title}
      </header>
      <div className="p-2.5">{children}</div>
    </section>
  );
}

function Connector({
  label,
  active,
  dir = "down",
}: {
  label: string;
  active: boolean;
  dir?: "down" | "up";
}) {
  const Icon = dir === "down" ? ArrowDown : ArrowUp;
  return (
    <div
      className={`flex items-center justify-center gap-1.5 py-1 font-mono text-[11px] transition-colors duration-300 ${active ? "font-semibold text-accent" : "text-muted/70"}`}
    >
      <Icon size={14} strokeWidth={active ? 2.75 : 1.75} aria-hidden />
      <span>{label}</span>
    </div>
  );
}

function Pcb({
  pid,
  line,
  colors,
  onClick,
  selected,
  faded = false,
}: {
  pid: string;
  line: string;
  colors: ProcessColorMap;
  onClick: () => void;
  selected: boolean;
  faded?: boolean;
}) {
  return (
    <motion.button
      layoutId={`pcb-${pid}`}
      layout
      transition={glide}
      onClick={onClick}
      className={`shrink-0 overflow-hidden rounded-md border bg-surface-2 text-start font-mono text-[11px] leading-tight hover:border-accent ${selected ? "border-accent ring-2 ring-accent/30" : "border-border"} ${faded ? "opacity-55" : ""}`}
      style={{
        borderInlineStartWidth: 4,
        borderInlineStartColor: colors[pid]?.fill,
      }}
      aria-label={`PCB ${pid}`}
    >
      <div className="px-1.5 pt-1 font-semibold text-text">PCB {pid}</div>
      <div className="px-1.5 pb-1 text-[10px] text-muted">{line}</div>
    </motion.button>
  );
}

/**
 * The system at one instant of the trace, drawn as the structures the kernel
 * actually uses. PCBs move only along the real paths between them.
 */
export function SystemScene({
  step,
  processes,
  config,
  colors,
  highlight,
  selectedPcb,
  onPcb,
}: Props) {
  const { t } = useI18n();
  const s = step.state;
  const on = (r: Region) => highlight.includes(r);
  const burst = new Map(processes.map((p) => [p.id, p.burst]));
  const arrival = new Map(processes.map((p) => [p.id, p.arrival]));
  const isPriority = ["textbook", "win", "rt"].includes(
    priorityKind(config.algorithm) ?? "",
  );
  const multi = config.algorithm === "mlq" || config.algorithm === "mlfq";
  const atDispatcher = step.kind === "select" ? String(step.data.pid) : null;
  const loading = step.kind === "switch";

  const line = (pid: string) => {
    const parts = [
      t("explorer.scene.rem", { n: `${s.remaining[pid]}/${burst.get(pid)}` }),
    ];
    if (isPriority)
      parts.push(t("explorer.scene.pri", { n: s.effectivePriority[pid] }));
    return parts.join(" · ");
  };
  const pcb = (pid: string, l = line(pid), faded = false) => (
    <Pcb
      key={pid}
      pid={pid}
      line={l}
      colors={colors}
      onClick={() => onPcb(pid)}
      selected={selectedPcb === pid}
      faded={faded}
    />
  );

  const laneName = (i: number) =>
    config.algorithm === "mlq"
      ? `Q${i} · ${config.mlqQueues[i].policy === "rr" ? `RR q=${config.mlqQueues[i].quantum}` : "FCFS"}`
      : `L${i} · ${i < config.mlfqQuanta.length ? `RR q=${config.mlfqQuanta[i]}` : "FCFS"}`;

  const mode = s.cpu.mode;
  const modeLabel =
    mode === "user"
      ? t("explorer.scene.user")
      : mode === "kernel"
        ? t("explorer.scene.kernel")
        : t("explorer.scene.idle");
  const modeCls =
    mode === "user"
      ? "bg-cpu/15 text-cpu"
      : mode === "kernel"
        ? "bg-switch/20 text-text"
        : "bg-surface-3 text-muted";
  // On a timer interrupt the expired quantum is shown full, even though the process has left the CPU.
  const q = step.kind === "timer" ? Number(step.data.q) : s.cpu.quantum;
  const slice = step.kind === "timer" ? q : s.cpu.slice;

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <div className="mx-auto flex max-w-3xl flex-col">
          {/* Arrivals + timer */}
          <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] gap-3">
            <Box title={t("explorer.scene.newProcs")} active={on("new")}>
              <div className="flex min-h-11 flex-wrap gap-1.5">
                {s.pending.length === 0 ? (
                  <span className="text-xs text-muted/70">
                    {t("explorer.scene.empty")}
                  </span>
                ) : (
                  s.pending.map((pid) =>
                    pcb(pid, `t = ${arrival.get(pid)}`, true),
                  )
                )}
              </div>
            </Box>
            <Box
              title={t("explorer.scene.timer")}
              icon={<Timer size={12} aria-hidden />}
              active={on("timer")}
            >
              <div className="text-[11px] text-muted">
                {t("explorer.scene.quantum")}
              </div>
              {q ? (
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {Array.from({ length: q }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2.5 w-2.5 rounded-[2px] ${i < (slice ?? 0) ? "bg-cpu" : "bg-surface-3"}`}
                      aria-hidden
                    />
                  ))}
                  <span className="tabular ms-1 font-mono text-[11px]">
                    {slice}/{q}
                  </span>
                </div>
              ) : (
                <div className="mt-1 font-mono text-[11px] text-muted/70">
                  {t("explorer.scene.noQuantum")}
                </div>
              )}
            </Box>
          </div>

          <Connector
            label={t("explorer.scene.admitted")}
            active={on("admitted")}
          />

          {/* Ready queue */}
          <Box title={t("explorer.scene.readyQueue")} active={on("ready")}>
            <div className="space-y-1.5">
              {s.readyQueues.map((queue, i) => (
                <div
                  key={i}
                  className="flex min-h-11 items-center gap-1.5 overflow-x-auto font-mono text-[11px] text-muted"
                >
                  {multi && (
                    <span className="w-24 shrink-0 text-[10px]">
                      {laneName(i)}
                    </span>
                  )}
                  <span className="shrink-0 rounded border border-border px-1 py-0.5">
                    {t("explorer.scene.head")}
                  </span>
                  {queue.map((pid) => (
                    <Fragment key={pid}>
                      <ArrowRight
                        size={12}
                        className="shrink-0 rtl:rotate-180"
                        aria-hidden
                      />
                      {pcb(pid)}
                    </Fragment>
                  ))}
                  <ArrowRight
                    size={12}
                    className="shrink-0 rtl:rotate-180"
                    aria-hidden
                  />
                  <span className="shrink-0">{t("explorer.scene.null")}</span>
                </div>
              ))}
            </div>
          </Box>

          <div className="grid grid-cols-2">
            <Connector
              label={t("explorer.scene.dispatch")}
              active={on("dispatch") || on("dispatcher")}
            />
            <Connector
              label={t("explorer.scene.interrupt")}
              active={on("interrupt")}
              dir="up"
            />
          </div>

          {/* Dispatcher → CPU */}
          <div className="grid grid-cols-[minmax(0,0.8fr)_auto_minmax(0,1.2fr)] items-stretch gap-2">
            <Box
              title={t("explorer.scene.dispatcher")}
              active={on("dispatcher")}
            >
              <div className="flex min-h-[3.25rem] items-center">
                {atDispatcher ? (
                  pcb(atDispatcher)
                ) : (
                  <span className="text-xs text-muted/70">—</span>
                )}
              </div>
            </Box>
            <div
              className={`flex items-center ${on("dispatch") || on("dispatcher") ? "text-accent" : "text-muted/50"}`}
              aria-hidden
            >
              <ArrowRight size={18} className="rtl:rotate-180" />
            </div>
            <Box
              title={t("explorer.scene.cpu")}
              icon={<Cpu size={12} aria-hidden />}
              active={on("cpu")}
              className={mode === "user" ? "border-cpu/60" : ""}
            >
              <div className="flex min-h-[3.25rem] items-center gap-3">
                <div className="shrink-0">
                  {s.cpu.pid ? (
                    pcb(
                      s.cpu.pid,
                      loading ? t("explorer.scene.loading") : line(s.cpu.pid),
                      loading,
                    )
                  ) : (
                    <span className="text-xs text-muted/70">—</span>
                  )}
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
                  <dt className="text-muted">{t("explorer.scene.mode")}</dt>
                  <dd>
                    <span
                      className={`rounded px-1.5 py-px font-semibold ${modeCls}`}
                    >
                      {modeLabel}
                    </span>
                  </dd>
                  <dt className="text-muted">{t("explorer.scene.context")}</dt>
                  <dd className="font-mono">
                    {s.cpu.pid
                      ? t("explorer.scene.contextOf", { pid: s.cpu.pid })
                      : t("explorer.scene.noContext")}
                  </dd>
                  <dt className="text-muted">t</dt>
                  <dd className="tabular font-mono font-semibold">{s.time}</dd>
                </dl>
              </div>
            </Box>
          </div>

          <div className="grid grid-cols-[minmax(0,0.8fr)_auto_minmax(0,1.2fr)] gap-2">
            <div />
            <div className="w-[18px]" />
            <Connector label={t("explorer.scene.exit")} active={on("exit")} />
          </div>

          {/* Terminated */}
          <Box title={t("explorer.scene.terminated")} active={on("terminated")}>
            <div className="flex min-h-11 flex-wrap gap-1.5">
              {s.completed.length === 0 ? (
                <span className="text-xs text-muted/70">
                  {t("explorer.scene.empty")}
                </span>
              ) : (
                s.completed.map((pid) =>
                  pcb(
                    pid,
                    t("explorer.scene.ct", {
                      n: s.finished[pid]?.completion ?? "",
                    }),
                  ),
                )
              )}
            </div>
          </Box>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
