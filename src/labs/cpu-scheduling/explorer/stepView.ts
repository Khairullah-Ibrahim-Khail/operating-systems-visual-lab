import type { MessageKey } from "@/i18n/translate";
import type { Msg } from "@/simulations/core/types";
import { osText } from "./osText";
import {
  PREEMPTIVE,
  osOf,
  type CpuResult,
  type ProcessSpec,
  type SceneState,
  type SchedulerConfig,
  type TraceStep,
} from "@/simulations/cpu-scheduling/types";

/** Parts of the scene that a step draws attention to. */
export type Region =
  | "new"
  | "timer"
  | "ready"
  | "scheduler"
  | "dispatcher"
  | "handler"
  | "cpu"
  | "terminated"
  | "admitted"
  | "dispatch"
  | "interrupt"
  | "exit"
  | "io"
  | "wait"
  | "wakeup";

export type ExplorerStep =
  | { kind: "intro"; state: SceneState }
  | { kind: "summary"; state: SceneState }
  | TraceStep;

export interface StepView {
  title: string;
  subtitle: string;
  body: string[];
  facts: Array<[string, string]>;
  candidates?: {
    label: string;
    rows: Array<{ pid: string; value: string; chosen: boolean }>;
  };
  /** How real Linux differs at this step (shown as a separate note). */
  linux?: string;
  /** Heading of the note: "In Linux" or "In Windows". */
  noteTitle?: string;
  /** Per-process results (summary step). */
  results?: CpuResult["processes"];
  highlight: Region[];
}

interface Ctx {
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  m: (msg: Msg) => string;
  fmt: (n: number, digits?: number) => string;
  config: SchedulerConfig;
  processes: ProcessSpec[];
  result: CpuResult;
}

/** Linux task state letters (prev_state in sched_switch) for sleeping tasks. */
const SLEEP_STATE: Record<string, string> = {
  S: "TASK_INTERRUPTIBLE",
  D: "TASK_UNINTERRUPTIBLE",
  I: "TASK_IDLE",
  T: "__TASK_STOPPED",
  t: "__TASK_TRACED",
  P: "TASK_PARKED",
};

const STARVES: Record<SchedulerConfig["algorithm"], "yes" | "no" | "aging"> = {
  fcfs: "no",
  rr: "no",
  hrrn: "no",
  sjf: "yes",
  srtf: "yes",
  "priority-np": "aging",
  "priority-p": "aging",
  mlq: "yes",
  mlfq: "yes",
  eevdf: "no",
  cfs: "no",
  "linux-fifo": "yes",
  "linux-rr": "yes",
  "linux-trace": "no",
  "linux-deadline": "no",
  lottery: "no",
  "win-priority": "yes",
};

export function buildStepView(step: ExplorerStep, c: Ctx): StepView {
  const v = buildStepViewCore(step, c);
  // Windows mode explains what Windows does; the textbook and Linux modes explain what Linux does.
  const ns = osOf(c.config.algorithm) === "windows" ? "windows" : "linux";
  // Recorded traces: the general notes would assume details the trace does not contain.
  if (c.config.algorithm === "linux-trace" && step.kind !== "intro") return v;
  let noteKey =
    step.kind === "intro"
      ? `${ns}.algo.${c.config.algorithm}`
      : `${ns}.step.${step.kind}`;
  // Linux mode has its own wording where the simulation already shows the Linux mechanism.
  if (
    osOf(c.config.algorithm) === "linux" &&
    step.kind !== "intro" &&
    c.t(`linux.mode.${step.kind}` as MessageKey) !== `linux.mode.${step.kind}`
  )
    noteKey = `linux.mode.${step.kind}`;
  const note = c.t(noteKey as MessageKey);
  // Theory mode: the note says what a real kernel (Linux) does, and its title says so.
  const title =
    osOf(c.config.algorithm) === "textbook"
      ? c.t("explorer.realLinux" as MessageKey)
      : c.t(`${ns}.title` as MessageKey);
  return note === noteKey ? v : { ...v, linux: note, noteTitle: title };
}

function buildStepViewCore(step: ExplorerStep, c: Ctx): StepView {
  const { t, m, fmt, config, processes, result } = c;
  const algo = config.algorithm;
  const os = osOf(algo);
  const tx = osText(t, os);
  // Under CFS/EEVDF a task is not appended at a tail: it is inserted into the red-black tree by its key.
  // A recorded trace has its own wording: it states only what the trace records.
  const k = (key: string, p?: Record<string, string | number>) => {
    if (algo === "linux-trace") {
      const own = `linux.trace.${key}`;
      const v = t(own as MessageKey, p);
      if (v !== own) return v;
    }
    return key === "explorer.val.tail" && (algo === "cfs" || algo === "eevdf")
      ? t("linux.override.fairTail" as MessageKey)
      : tx(key, p);
  };
  const d = "data" in step ? step.data : {};
  // Lottery: expected share (tickets / total) vs observed CPU share while every process competed.
  const lotteryShares = (): Array<[string, string]> => {
    const start = result.firstArrival;
    const present = processes.filter((p) => p.arrival === start);
    const end = Math.min(...result.processes.map((m) => m.completion));
    if (present.length < 2 || end <= start) return [];
    const total = present.reduce((n, p) => n + p.priority, 0);
    const span = (end - start) * (config.cpus ?? 1);
    const parts = present.map((p) => {
      const ran = result.gantt
        .filter((g) => g.kind === "run" && g.pid === p.id && g.start < end)
        .reduce((n, g) => n + Math.min(g.end, end) - g.start, 0);
      return `${p.id} ${Math.round((p.priority / total) * 100)}% → ${Math.round((ran / span) * 100)}%`;
    });
    return [
      [t("explorer.fact.shares" as MessageKey, { t: end }), parts.join(" · ")],
    ];
  };
  // SCHED_DEADLINE: whether the job that just ended met its deadline.
  const deadlineFact: Array<[string, string]> =
    d.dl !== undefined
      ? [
          [
            t("explorer.fact.deadline" as MessageKey),
            t(
              (Number(d.late) > 0
                ? "explorer.val.deadlineMissed"
                : "explorer.val.deadlineMet") as MessageKey,
              { dl: Number(d.dl), late: Number(d.late) },
            ),
          ],
        ]
      : [];
  // Multi-core: why the task went to this CPU, in the selected OS's own terms.
  const placeBody = !d.placeWhy
    ? []
    : Number(d.count ?? 1) > 1
      ? [k("explorer.placeMany", { placed: String(d.placed) })]
      : [
          k(`explorer.place.${String(d.placeWhy)}`, {
            cpu: Number(d.cpu ?? 0),
            pid: String(d.pid ?? ""),
          }),
        ];
  const pid = String(d.pid ?? "");
  const proc = processes.find((p) => p.id === pid);
  const queueVal = (lv: number) =>
    algo === "mlq"
      ? k("explorer.val.tailOf", { n: lv })
      : algo === "mlfq"
        ? k("explorer.val.tailOf", { n: lv })
        : k("explorer.val.tail");

  switch (step.kind) {
    case "intro": {
      const starve = STARVES[algo];
      return {
        title: k(`sim.cpu.algo.${algo}`),
        subtitle: k("explorer.step.intro.subtitle"),
        body: [
          k(`lab.cpu.about.${algo}`),
          k("lab.cpu.model"),
          ...((config.cpus ?? 1) > 1 && algo !== "linux-trace"
            ? [k("explorer.multicoreModel")]
            : []),
        ],
        facts: [
          [k("explorer.fact.rule"), k(`explorer.rule.${algo}`)],
          [
            k("explorer.fact.type"),
            PREEMPTIVE.has(algo)
              ? k("lab.cpu.preemptive")
              : k("lab.cpu.nonPreemptive"),
          ],
          [
            k("explorer.fact.starvation"),
            starve === "no"
              ? k("explorer.val.no")
              : starve === "aging" && config.agingInterval > 0
                ? k("explorer.val.yesAging")
                : k("explorer.val.yes"),
          ],
          [k("explorer.fact.processes"), String(processes.length)],
        ],
        highlight: [],
      };
    }
    case "arrival": {
      const pids = String(d.pids);
      const lv = step.state.level[pid] ?? 0;
      return {
        title: k("explorer.step.arrival.title"),
        subtitle: k("explorer.step.arrival.subtitle"),
        body: [
          k(
            Number(d.count) > 1
              ? "explorer.step.arrival.bodyMany"
              : "explorer.step.arrival.bodyOne",
            { pids },
          ),
          ...placeBody,
        ],
        facts: [
          [k("explorer.fact.processes"), pids],
          [k("explorer.fact.state"), k("explorer.val.newToReady")],
          ...(d.placed
            ? ([[k("explorer.fact.placed"), String(d.placed)]] as Array<
                [string, string]
              >)
            : ([[k("explorer.fact.queue"), queueVal(lv)]] as Array<
                [string, string]
              >)),
        ],
        highlight: ["new", "admitted", "ready"],
      };
    }
    case "timer": {
      const action = String(d.action);
      const bodyKey =
        action === "demote"
          ? "bodyDemote"
          : action === "renew"
            ? "bodyRenew"
            : "bodyRequeue";
      return {
        title: k("explorer.step.timer.title"),
        subtitle: k(`explorer.step.timer.${action}`),
        body: [k(`explorer.step.timer.${bodyKey}`, d)],
        facts: [
          [k("explorer.fact.interrupt"), k("explorer.val.timer")],
          [k("explorer.fact.process"), pid],
          [k("explorer.fact.quantumUsed"), `${d.q} / ${d.q}`],
          [k("explorer.fact.mode"), k("explorer.val.userToKernel")],
          ...(action === "renew"
            ? []
            : ([
                [k("explorer.fact.state"), k("explorer.val.runningToReady")],
              ] as Array<[string, string]>)),
        ],
        highlight:
          action === "renew"
            ? ["timer", "interrupt", "handler", "cpu"]
            : ["timer", "interrupt", "handler", "dispatch", "ready"],
      };
    }
    case "migrate":
      return {
        title: k("explorer.step.migrate.title"),
        subtitle: k("explorer.step.migrate.subtitle", {
          from: Number(d.from),
          to: Number(d.to),
        }),
        body: [
          k(
            d.reason === "idle"
              ? "explorer.step.migrate.bodyIdle"
              : d.reason === "trace"
                ? "explorer.step.migrate.bodyTrace"
                : "explorer.step.migrate.bodyPeriodic",
            { pid, from: Number(d.from), to: Number(d.to) },
          ),
        ],
        facts: [
          [k("explorer.fact.process"), pid],
          [k("explorer.fact.from"), `CPU${d.from}`],
          [k("explorer.fact.to"), `CPU${d.to}`],
          [
            k("explorer.fact.cause"),
            k(
              d.reason === "idle"
                ? "explorer.val.causeIdle"
                : d.reason === "trace"
                  ? "explorer.val.causeTrace"
                  : "explorer.val.causePeriodic",
            ),
          ],
        ],
        highlight: ["ready", "scheduler"],
      };
    case "resched": {
      const tick = d.cause === "tick";
      return {
        title: k("explorer.step.resched.title"),
        subtitle: k("explorer.step.resched.subtitle"),
        body: [
          k(
            tick
              ? "explorer.step.resched.bodyTick"
              : "explorer.step.resched.bodyWakeup",
            { pid, by: String(d.by ?? "") },
          ),
        ],
        facts: [
          [k("explorer.fact.flag"), "TIF_NEED_RESCHED = 1"],
          [k("explorer.fact.process"), pid],
          [
            k("explorer.fact.cause"),
            k(tick ? "explorer.val.causeTick" : "explorer.val.causeWakeup"),
          ],
          [k("explorer.fact.mode"), k("explorer.val.kernel")],
        ],
        highlight: tick
          ? ["timer", "interrupt", "handler", "cpu"]
          : ["ready", "scheduler", "cpu"],
      };
    }
    case "preempt":
      return {
        title: k("explorer.step.preempt.title"),
        subtitle: k("explorer.step.preempt.subtitle"),
        body: [
          m({ key: String(d.reason), params: { ...d, pid: String(d.by) } }),
          k("explorer.step.preempt.body", { pid }),
        ],
        facts: [
          [k("explorer.fact.preempted"), pid],
          [k("explorer.fact.by"), String(d.by)],
          [k("explorer.fact.state"), k("explorer.val.runningToReady")],
          [k("explorer.fact.mode"), k("explorer.val.userToKernel")],
        ],
        highlight: ["scheduler", "dispatch", "ready"],
      };
    case "select": {
      const cands = step.candidates ?? [];
      const lv = Number(d.level);
      return {
        title: k("explorer.step.select.title"),
        subtitle: k("explorer.step.select.subtitle"),
        body: [m({ key: String(d.reason), params: d })],
        facts: [
          [k("explorer.fact.rule"), k(`explorer.rule.${algo}`)],
          [k("explorer.fact.selected"), pid],
          ...((algo === "mlq" || algo === "mlfq") && lv >= 0
            ? ([
                [
                  k("explorer.fact.from"),
                  k(
                    algo === "mlq"
                      ? "explorer.val.queueN"
                      : "explorer.val.levelN",
                    { n: lv },
                  ),
                ],
              ] as Array<[string, string]>)
            : []),
        ],
        candidates: {
          label: k(`explorer.compared.${algo}`),
          rows: cands.map((r) => ({
            pid: r.pid,
            value: fmt(r.value, 2),
            chosen: r.pid === pid,
          })),
        },
        highlight: ["ready", "scheduler", "dispatcher"],
      };
    }
    case "switch":
      return {
        title: k("explorer.step.switch.title"),
        subtitle: k("explorer.step.switch.subtitle"),
        body: [k("explorer.step.switch.body", d)],
        facts: [
          [k("explorer.fact.save"), `PCB ${d.from}`],
          [k("explorer.fact.load"), `PCB ${pid}`],
          [k("explorer.fact.mode"), k("explorer.val.kernel")],
          [
            k("explorer.fact.cost"),
            k("explorer.val.units", { n: Number(d.cost) }),
          ],
        ],
        highlight: ["dispatcher", "dispatch", "cpu"],
      };
    case "dispatch":
      return {
        title: k("explorer.step.dispatch.title"),
        subtitle: k("explorer.step.dispatch.subtitle", { pid }),
        body: [
          k(
            Number(d.first)
              ? "explorer.step.dispatch.bodyFirst"
              : "explorer.step.dispatch.bodyResume",
            { pid },
          ),
          ...(Number(d.cost) === 0
            ? [k("explorer.step.dispatch.zeroCost")]
            : []),
        ],
        facts: [
          [k("explorer.fact.process"), pid],
          [k("explorer.fact.state"), k("explorer.val.readyToRunning")],
          [k("explorer.fact.mode"), k("explorer.val.kernelToUser")],
          // A trace has no separate switch cost: it is inside the recorded timestamps.
          ...(algo === "linux-trace"
            ? []
            : ([
                [
                  k("explorer.fact.latency"),
                  k("explorer.val.units", { n: Number(d.cost) }),
                ],
              ] as Array<[string, string]>)),
        ],
        highlight: ["dispatcher", "dispatch", "cpu"],
      };
    case "run": {
      if (typeof d.on === "string" && String(d.on).includes("|")) {
        const on = String(d.on).split("|");
        const usedOf = (id: string) => {
          const pr = processes.find((p) => p.id === id);
          if (!pr) return "";
          const tot = pr.bursts?.length ? pr.bursts.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) : pr.burst;
          return `${tot - (step.state.cpuLeft?.[id] ?? 0)} / ${tot}`;
        };
        const busy = on.map((p, i) => (p === "-" ? "" : `CPU${i} ${p}`)).filter(Boolean);
        const idleCores = on.map((p, i) => (p === "-" ? `CPU${i}` : "")).filter(Boolean);
        return {
          title: k("explorer.step.run.title"),
          subtitle: k("explorer.step.run.subtitleMulti", { n: busy.length }),
          body: [
            k("explorer.step.run.bodyMulti", { time: step.time, end: step.end!, list: busy.join(", ") }),
            ...(idleCores.length ? [k("explorer.step.run.idleCores", { list: idleCores.join(", ") })] : []),
          ],
          facts: [
            [k("explorer.fact.interval"), `t = ${step.time} → ${step.end}`],
            ...on.map((p, i): [string, string] => [`CPU${i}`, p === "-" ? k("explorer.val.idleLoop") : `${p} · ${usedOf(p)}`]),
          ],
          highlight: ["cpu"],
        };
      }
      const others = step.state.readyQueues.flat().length;
      const total = proc
        ? proc.bursts?.length
          ? proc.bursts.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0)
          : proc.burst
        : 0;
      const used = total - (step.state.cpuLeft?.[pid] ?? 0);
      return {
        title: k("explorer.step.run.title"),
        subtitle: k("explorer.step.run.subtitle", { pid }),
        body: [
          k(others ? "explorer.step.run.body" : "explorer.step.run.bodyAlone", {
            pid,
            time: step.time,
            end: step.end!,
          }),
        ],
        facts: [
          [k("explorer.fact.process"), pid],
          [k("explorer.fact.interval"), `t = ${step.time} → ${step.end}`],
          [k("explorer.fact.cpuUsed"), proc ? `${used} / ${total}` : "—"],
          [k("explorer.fact.remaining"), String(step.state.remaining[pid])],
        ],
        highlight: ["cpu"],
      };
    }
    case "idle": {
      const next = processes
        .filter((p) => p.arrival >= step.end!)
        .sort((a, b) => a.arrival - b.arrival)[0];
      return {
        title: k("explorer.step.idle.title"),
        subtitle: k("explorer.step.idle.subtitle"),
        body: [
          k((config.cpus ?? 1) > 1 ? "explorer.step.idle.bodyMulti" : "explorer.step.idle.body", { time: step.time, end: step.end! }),
        ],
        facts: [
          [k("explorer.fact.interval"), `t = ${step.time} → ${step.end}`],
          ...(next
            ? ([
                [
                  k("explorer.fact.nextArrival"),
                  `${next.id} @ t = ${next.arrival}`,
                ],
              ] as Array<[string, string]>)
            : []),
        ],
        highlight: ["cpu"],
      };
    }
    case "block":
      return {
        title: k("explorer.step.block.title"),
        subtitle: k("explorer.step.block.subtitle", { pid }),
        body: [
          k("explorer.step.block.body", { pid, state: String(d.state ?? "") }),
        ],
        facts: [
          [k("explorer.fact.process"), pid],
          algo === "linux-trace"
            ? ["prev_state", String(d.state)]
            : [
                k("explorer.fact.ioTime"),
                k("explorer.val.units", { n: Number(d.io) }),
              ],
          // A trace names the exact sleep state the task entered.
          ...deadlineFact,
          [
            k("explorer.fact.state"),
            algo === "linux-trace"
              ? `TASK_RUNNING → ${SLEEP_STATE[String(d.state)[0]] ?? String(d.state)}`
              : k("explorer.val.runningToWaiting"),
          ],
          [
            k("explorer.fact.queue"),
            k("explorer.val.deviceQueue", {
              n: step.state.deviceQueue.indexOf(pid) + 1,
            }),
          ],
        ],
        highlight: ["cpu", "io", "wait"],
      };
    case "wake":
      return {
        title: k("explorer.step.wake.title"),
        subtitle: k("explorer.step.wake.subtitle"),
        body: [k("explorer.step.wake.body", { pid }), ...placeBody],
        facts: [
          [k("explorer.fact.interrupt"), k("explorer.val.ioCompletion")],
          [k("explorer.fact.process"), pid],
          [k("explorer.fact.state"), k("explorer.val.waitingToReady")],
          ...(d.cpu !== undefined
            ? ([[k("explorer.fact.placed"), `CPU${d.cpu}`]] as Array<
                [string, string]
              >)
            : ([
                [
                  k("explorer.fact.queue"),
                  queueVal(step.state.level[pid] ?? 0),
                ],
              ] as Array<[string, string]>)),
        ],
        highlight: ["new", "wakeup", "handler", "ready", "wait"],
      };
    case "exit": {
      const r = step.state.finished[pid];
      return {
        title: k("explorer.step.exit.title"),
        subtitle: k("explorer.step.exit.subtitle", { pid }),
        body: [k("explorer.step.exit.body", { pid })],
        facts: r
          ? [
              [k("explorer.fact.completion"), `t = ${r.completion}`],
              [
                k("explorer.fact.turnaround"),
                `CT − AT = ${r.completion} − ${r.arrival} = ${r.turnaround}`,
              ],
              [
                k("explorer.fact.waiting"),
                r.io > 0
                  ? `TAT − CPU − I/O = ${r.turnaround} − ${r.burst} − ${r.io} = ${r.waiting}`
                  : `TAT − BT = ${r.turnaround} − ${r.burst} = ${r.waiting}`,
              ],
              [
                k("explorer.fact.response"),
                `start − AT = ${r.firstRun} − ${r.arrival} = ${r.response}`,
              ],
              ...deadlineFact,
            ]
          : [],
        highlight: ["exit", "terminated"],
      };
    }
    case "summary":
      return {
        title: k("explorer.step.summary.title"),
        subtitle: k("explorer.step.summary.subtitle"),
        body: [
          k("explorer.step.summary.body", {
            n: processes.length,
            end: result.makespan,
          }),
        ],
        facts: [
          [k("explorer.fact.avgWaiting"), fmt(result.averages.waiting)],
          [k("explorer.fact.avgTurnaround"), fmt(result.averages.turnaround)],
          [k("explorer.fact.avgResponse"), fmt(result.averages.response)],
          [
            k("explorer.fact.utilization"),
            `${fmt(result.utilization * 100, 1)}%`,
          ],
          [k("explorer.fact.switches"), String(result.switchCount)],
          ...(algo === "lottery" ? lotteryShares() : []),
        ],
        results: result.processes,
        highlight: ["terminated"],
      };
  }
}
