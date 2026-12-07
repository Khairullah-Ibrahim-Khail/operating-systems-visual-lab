import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/translate";
import type {
  CpuAlgorithm,
  ProcessSpec,
  SceneState,
  SchedulerConfig,
} from "@/simulations/cpu-scheduling/types";
import { processHue } from "@/visualizations/processes/processColors";

const color = (ids: string[], id: string) =>
  `hsl(${processHue(Math.max(0, ids.indexOf(id)))} 58% 74%)`;

/**
 * The ready structure of the selected algorithm, as the kernel (or the textbook model) keeps it:
 * every algorithm draws its own data structure, so each subtopic shows its own idea.
 */
export function ReadyStructure({
  algo,
  state,
  specs,
  config,
  picked,
}: {
  algo: CpuAlgorithm;
  state: SceneState;
  specs: ProcessSpec[];
  config: SchedulerConfig;
  picked: string | null;
}) {
  const { t } = useI18n();
  const ids = specs.map((p) => p.id);
  const ready = state.readyQueues.flat();
  const spec = (id: string) => specs.find((p) => p.id === id)!;
  const running = state.cpu.pid;
  const k = (key: string, p?: Record<string, string | number>) =>
    t(`explorer.ready.${key}` as MessageKey, p);
  const Chip = ({ id, hot }: { id: string; hot?: boolean }) => (
    <span
      className={`inline-flex items-center border px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink ${hot ? "border-active ring-1 ring-active" : "border-hair"}`}
      style={{ background: color(ids, id) }}
    >
      {id}
    </span>
  );
  const Title = ({ name, note }: { name: string; note: string }) => (
    <div className="mb-1.5">
      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink">
        {name}
      </div>
      <div className="text-[11px] leading-snug text-ink-soft">{note}</div>
    </div>
  );
  /** Ready processes sorted by a key; the first one is what the algorithm picks. */
  const Sorted = ({
    name,
    note,
    sortKey,
    label,
    max,
  }: {
    name: string;
    note: string;
    sortKey: (id: string) => number;
    label: (id: string) => string;
    max: number;
  }) => {
    const rows = [...ready].sort((a, b) => sortKey(a) - sortKey(b));
    return (
      <div>
        <Title name={name} note={note} />
        {rows.length === 0 && (
          <div className="text-[11px] text-ink-soft">{k("empty")}</div>
        )}
        <div className="space-y-1">
          {rows.map((id, i) => (
            <div key={id} className="flex items-center gap-2">
              <span className="w-4 text-end font-mono text-[10px] text-ink-soft">
                {i + 1}
              </span>
              <Chip id={id} hot={id === picked} />
              <div className="h-2.5 flex-1 border border-hair">
                <div
                  className="h-full bg-play/60"
                  style={{
                    width: `${Math.min(100, (Math.max(0, sortKey(id)) / Math.max(1, max)) * 100)}%`,
                  }}
                />
              </div>
              <span className="w-24 text-end font-mono text-[11px] text-ink">
                {label(id)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  switch (algo) {
    case "fcfs":
      return (
        <div>
          <Title name={k("fifo")} note={k("fifoNote")} />
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] uppercase text-ink-soft">
              {k("head")}
            </span>
            {ready.map((id, i) => (
              <span key={id} className="flex items-center gap-1">
                {i > 0 && <span className="text-ink-soft">→</span>}
                <Chip id={id} hot={id === picked} />
              </span>
            ))}
            <span className="text-[10px] uppercase text-ink-soft">
              {k("tail")}
            </span>
          </div>
        </div>
      );
    case "sjf":
      return (
        <Sorted
          name={k("sjf")}
          note={k("sjfNote")}
          sortKey={(id) => state.remaining[id] ?? spec(id).burst}
          label={(id) =>
            k("burst", { n: state.remaining[id] ?? spec(id).burst })
          }
          max={Math.max(1, ...ready.map((id) => state.remaining[id] ?? 0))}
        />
      );
    case "srtf":
      return (
        <div className="space-y-2">
          <Sorted
            name={k("srtf")}
            note={k("srtfNote")}
            sortKey={(id) => state.remaining[id] ?? 0}
            label={(id) => k("left", { n: state.remaining[id] ?? 0 })}
            max={Math.max(1, ...ready.map((id) => state.remaining[id] ?? 0))}
          />
          {running && (
            <div className="text-[11px] text-ink-soft">
              {k("srtfRunning", {
                pid: running,
                n: state.remaining[running] ?? 0,
              })}
            </div>
          )}
        </div>
      );
    case "priority-np":
    case "priority-p":
      return (
        <Sorted
          name={k("prio")}
          note={
            config.agingInterval > 0
              ? k("prioAging", { n: config.agingInterval })
              : k(
                  config.priorityOrder === "low-is-high"
                    ? "prioNote"
                    : "prioNoteHigh",
                )
          }
          sortKey={(id) =>
            (config.priorityOrder === "low-is-high" ? 1 : -1) *
            (state.effectivePriority[id] ?? spec(id).priority)
          }
          label={(id) =>
            state.effectivePriority[id] !== undefined &&
            state.effectivePriority[id] !== spec(id).priority
              ? k("prioAged", {
                  base: spec(id).priority,
                  now: state.effectivePriority[id],
                })
              : k("prioVal", { n: spec(id).priority })
          }
          max={Math.max(1, ...ready.map((id) => spec(id).priority))}
        />
      );
    case "hrrn": {
      const ratio = (id: string) =>
        ((state.waited[id] ?? 0) + (state.remaining[id] ?? spec(id).burst)) /
        Math.max(1, state.remaining[id] ?? spec(id).burst);
      return (
        <Sorted
          name={k("hrrn")}
          note={k("hrrnNote")}
          sortKey={(id) => -ratio(id)}
          label={(id) =>
            `(${state.waited[id] ?? 0}+${state.remaining[id] ?? 0})/${state.remaining[id] ?? 0} = ${ratio(id).toFixed(2)}`
          }
          max={1}
        />
      );
    }
    case "rr": {
      // Ready queue as a ring; the running process holds the CPU for at most one quantum.
      const ring = running ? [running, ...ready] : ready;
      const R = 62;
      const C = 80;
      return (
        <div>
          <Title
            name={k("rr")}
            note={`${k("rrNote", { q: config.quantum })} ${k("cpuHere")}.`}
          />
          <svg
            viewBox="0 0 300 170"
            className="w-full"
            role="img"
            aria-label={k("rr")}
          >
            <circle
              cx={C + 40}
              cy={C}
              r={R}
              fill="none"
              stroke="var(--hair)"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
            {ring.map((id, i) => {
              const a =
                -Math.PI / 2 + (i / Math.max(1, ring.length)) * Math.PI * 2;
              const x = C + 40 + R * Math.cos(a);
              const y = C + R * Math.sin(a);
              return (
                <g key={id}>
                  <rect
                    x={x - 22}
                    y={y - 10}
                    width={44}
                    height={20}
                    fill={color(ids, id)}
                    stroke={id === running ? "var(--play)" : "var(--hair)"}
                    strokeWidth={id === running ? 2.5 : 1}
                  />
                  <text
                    x={x}
                    y={y + 4}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={700}
                    fill="#1f2937"
                  >
                    {id}
                  </text>
                </g>
              );
            })}
            {running && state.cpu.quantum ? (
              <g>
                <text
                  x={C + 40}
                  y={C - 4}
                  textAnchor="middle"
                  fontSize={10.5}
                  fill="var(--ink)"
                >
                  {k("quantumUsed")}
                </text>
                <text
                  x={C + 40}
                  y={C + 12}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={700}
                  fill="var(--play)"
                >
                  {state.cpu.slice} / {state.cpu.quantum}
                </text>
              </g>
            ) : null}
          </svg>
        </div>
      );
    }
    case "mlq":
    case "mlfq":
      return (
        <div>
          <Title name={k(algo)} note={k(`${algo}Note`)} />
          <div className="space-y-1">
            {state.readyQueues.map((q, lv) => (
              <div key={lv} className="flex items-center gap-2">
                <span className="w-28 shrink-0 font-mono text-[10.5px] text-ink-soft">
                  {algo === "mlq"
                    ? k("mlqLevel", {
                        n: lv,
                        policy:
                          config.mlqQueues[lv]?.policy === "rr"
                            ? `RR q=${config.mlqQueues[lv]?.quantum ?? config.quantum}`
                            : "FCFS",
                      })
                    : k("mlfqLevel", {
                        n: lv,
                        q: config.mlfqQuanta[lv] ?? "∞",
                      })}
                </span>
                <div className="flex min-h-[1.6rem] flex-1 flex-wrap items-center gap-1 border border-dashed border-hair px-1">
                  {q.map((id) => (
                    <Chip key={id} id={id} hot={id === picked} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    case "lottery": {
      const total = ready.reduce((n, id) => n + spec(id).priority, 0);
      let acc = 0;
      const C = 70;
      return (
        <div>
          <Title name={k("lottery")} note={k("lotteryNote", { n: total })} />
          <svg
            viewBox="0 0 300 150"
            className="w-full"
            role="img"
            aria-label={k("lottery")}
          >
            {ready.map((id) => {
              const a0 = (acc / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2;
              acc += spec(id).priority;
              const a1 = (acc / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2;
              const large = a1 - a0 > Math.PI ? 1 : 0;
              const x0 = C + 60 * Math.cos(a0);
              const y0 = 75 + 60 * Math.sin(a0);
              const x1 = C + 60 * Math.cos(a1);
              const y1 = 75 + 60 * Math.sin(a1);
              const am = (a0 + a1) / 2;
              return (
                <g key={id}>
                  <path
                    d={
                      ready.length === 1
                        ? `M${C},15 A60,60 0 1,1 ${C - 0.01},15 Z`
                        : `M${C},75 L${x0},${y0} A60,60 0 ${large},1 ${x1},${y1} Z`
                    }
                    fill={color(ids, id)}
                    stroke={id === picked ? "var(--play)" : "var(--panel)"}
                    strokeWidth={id === picked ? 3 : 1.5}
                  />
                  <text
                    x={C + 38 * Math.cos(am)}
                    y={75 + 38 * Math.sin(am) + 4}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={700}
                    fill="#1f2937"
                  >
                    {id}
                  </text>
                </g>
              );
            })}
            {ready.map((id, i) => (
              <text
                key={id}
                x={150}
                y={24 + i * 16}
                fontSize={11}
                fill="var(--ink)"
              >
                {id}: {spec(id).priority} {k("tickets")} (
                {Math.round((spec(id).priority / Math.max(1, total)) * 100)}%)
              </text>
            ))}
          </svg>
        </div>
      );
    }
    case "linux-fifo":
    case "linux-rr":
    case "win-priority": {
      const win = algo === "win-priority";
      const levels = win ? 32 : 100;
      const prio = (id: string) =>
        state.effectivePriority[id] ?? spec(id).priority;
      const used = new Map<number, string[]>();
      for (const id of ready)
        used.set(prio(id), [...(used.get(prio(id)) ?? []), id]);
      const order = [...used.keys()].sort((a, b) => b - a);
      return (
        <div>
          <Title
            name={k(win ? "winLists" : "rtArrays")}
            note={k(win ? "winNote" : "rtNote")}
          />
          <div className="text-[10px] uppercase tracking-[0.08em] text-ink-soft">
            {k(win ? "summary" : "bitmap", { n: levels })}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-px">
            {Array.from({ length: levels }, (_, i) => levels - 1 - i).map(
              (lv) => (
                <span
                  key={lv}
                  title={String(lv)}
                  className={`h-3 ${win ? "w-[7px]" : "w-[2.5px]"} ${used.has(lv) ? "bg-play" : "bg-hair"}`}
                />
              ),
            )}
          </div>
          <div className="mt-0.5 flex justify-between font-mono text-[9px] text-ink-soft">
            <span>{levels - 1}</span>
            <span>0</span>
          </div>
          <div className="mt-2 space-y-1">
            {order.map((lv) => (
              <div key={lv} className="flex items-center gap-2">
                <span className="w-20 font-mono text-[10.5px] text-ink-soft">
                  {k("level", { n: lv })}
                </span>
                {used.get(lv)!.map((id) => (
                  <Chip key={id} id={id} hot={id === picked} />
                ))}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "linux-deadline":
      return (
        <Sorted
          name={k("dl")}
          note={k("dlNote")}
          sortKey={(id) => spec(id).priority}
          label={(id) => k("dlVal", { n: spec(id).priority })}
          max={Math.max(1, ...ready.map((id) => spec(id).priority))}
        />
      );
    default:
      return null;
  }
}
