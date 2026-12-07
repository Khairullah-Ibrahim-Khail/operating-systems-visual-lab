import { motion } from "framer-motion";
import type {
  IpcProc,
  IpcState,
  IpcStep,
  Mechanism,
  Side,
} from "@/simulations/ipc/engine";

const STATE_COLOR: Record<IpcProc["state"], string> = {
  running: "var(--play)",
  ready: "var(--success)",
  blocked: "#d97706",
  terminated: "var(--ink-soft)",
};

/** Where a step's data travels: A / kernel / B, as x positions (% of the scene width). */
const POS = { A: 17, K: 50, B: 83 } as const;
function flight(
  step: IpcStep | null,
  mech: Mechanism,
): [number, number] | null {
  if (!step) return null;
  const s = step.by;
  const from = (x: Side) => POS[x];
  switch (step.kind) {
    case "write":
    case "writePartial":
    case "wakeWriter":
    case "send":
    case "store":
      return [from(s), POS.K];
    case "read":
    case "wakeReader":
    case "receive":
    case "load":
      return [POS.K, from(s)];
    case "kill":
      return [from(s), from(s === "A" ? "B" : "A")];
    default:
      return mech === "signal" && step.kind === "deliver"
        ? [POS.K, from(s)]
        : null;
  }
}

function ProcBox({
  p,
  side,
  labels,
  active,
}: {
  p: IpcProc;
  side: Side;
  labels: Record<string, string>;
  active: boolean;
}) {
  return (
    <div
      className={`flex w-[30%] flex-col border bg-panel p-3 ${active ? "border-active" : "border-hair"}`}
      style={{ opacity: p.state === "terminated" ? 0.55 : 1 }}
    >
      <div className="flex items-baseline justify-between">
        <span className="text-[14px] font-bold text-ink">
          {side} · {p.name}
        </span>
        <span className="text-[11px] text-ink-soft">PID {p.pid}</span>
      </div>
      <span
        className="mt-1 inline-flex w-fit items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em]"
        style={{ color: STATE_COLOR[p.state] }}
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{ background: STATE_COLOR[p.state] }}
        />
        {labels[`state.${p.state}`]}
        {p.blockedOn ? ` · ${labels[`blocked.${p.blockedOn}`]}` : ""}
      </span>
      <div className="mt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
        {labels.userSpace}
      </div>
      <div className="mt-1 border border-dashed border-hair bg-xbg px-2 py-1.5 font-mono text-[12px] text-ink">
        buf = “{p.local || ""}”
      </div>
    </div>
  );
}

/** Two processes in user space with the kernel object between them. */
export function IpcScene({
  mech,
  state,
  step,
  labels,
  objName,
  dur = 0.9,
}: {
  mech: Mechanism;
  state: IpcState;
  step: IpcStep | null;
  labels: Record<string, string>;
  objName: string;
  /** Seconds one movement takes (follows the playback speed). */ dur?: number;
}) {
  const f = flight(step, mech);
  const cells = (text: string) =>
    Array.from({ length: state.capacity }, (_, i) => (
      <span
        key={i}
        className={`grid h-8 w-6 shrink-0 place-items-center border font-mono text-[13px] font-bold ${text[i] ? "border-play bg-play/10 text-ink" : "border-hair text-ink-soft/40"}`}
      >
        {text[i] ?? "·"}
      </span>
    ));

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex flex-1 items-center justify-between gap-3 px-2">
        <ProcBox
          p={state.A}
          side="A"
          labels={labels}
          active={step?.by === "A"}
        />

        <div className="flex w-[34%] flex-col items-center">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
            {mech === "shm" ? labels.ram : labels.kernel}
          </div>
          <div className="w-full border-2 border-dashed border-hair p-3">
            <div className="mb-2 text-center text-[12px] font-bold text-ink">
              {objName}
            </div>
            {(mech === "pipe" || mech === "fifo") && (
              <>
                <div className="flex justify-center gap-[3px]">
                  {cells(state.stream)}
                </div>
                <div className="mt-2 text-center text-[11px] text-ink-soft">
                  {labels.bytes
                    .replace("{n}", String(state.stream.length))
                    .replace("{cap}", String(state.capacity))}
                </div>
              </>
            )}
            {mech === "socket" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-12 text-[11px] text-ink-soft">A → B</span>
                  <div className="flex gap-[3px]">{cells(state.stream)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-12 text-[11px] text-ink-soft">B → A</span>
                  <div className="flex gap-[3px]">{cells(state.back)}</div>
                </div>
              </div>
            )}
            {mech === "mq" && (
              <div className="flex min-h-10 flex-wrap justify-center gap-1.5">
                {Array.from({ length: state.capacity }, (_, i) => (
                  <span
                    key={i}
                    className={`min-w-[3.2rem] border px-2 py-1.5 text-center font-mono text-[12px] font-bold ${state.messages[i] ? "border-play bg-play/10 text-ink" : "border-dashed border-hair text-ink-soft/40"}`}
                  >
                    {state.messages[i] ?? "—"}
                  </span>
                ))}
              </div>
            )}
            {mech === "shm" && (
              <>
                <div className="flex justify-center gap-1">
                  {state.shm.map((v, i) => (
                    <span
                      key={i}
                      className={`grid h-9 min-w-[3rem] place-items-center border px-1 font-mono text-[12px] font-bold ${v !== "·" ? "border-play bg-play/10 text-ink" : "border-hair text-ink-soft/40"}`}
                    >
                      {v}
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[10.5px] text-ink-soft">
                  <span>A: 0x7f3a…000</span>
                  <span>B: 0x7e91…000</span>
                </div>
                <div className="text-center text-[10.5px] text-ink-soft">
                  {labels.samePage}
                </div>
              </>
            )}
            {mech === "signal" && (
              <table className="w-full text-[11.5px] text-ink">
                <tbody>
                  {Object.keys(state.B.handlers).length === 0 && (
                    <tr>
                      <td className="text-center text-ink-soft">
                        {labels.noHandlers}
                      </td>
                    </tr>
                  )}
                  {Object.entries(state.B.handlers).map(([sig, act]) => (
                    <tr key={sig} className="border-b border-hair/70">
                      <td className="py-1 font-bold">{sig}</td>
                      <td className="py-1 text-end text-ink-soft">
                        {labels[`action.${act}`]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <ProcBox
          p={state.B}
          side="B"
          labels={labels}
          active={step?.by === "B"}
        />
      </div>
      {f && (
        <motion.span
          key={`${step!.op}-${step!.kind}`}
          className="pointer-events-none absolute top-[18%] h-3 w-3 -translate-x-1/2 rounded-full bg-active shadow"
          initial={{ left: `${f[0]}%`, opacity: 0.9 }}
          animate={{ left: `${f[1]}%`, opacity: [0.9, 1, 0.2] }}
          transition={{ duration: dur, ease: "easeInOut" }}
        />
      )}
    </div>
  );
}
