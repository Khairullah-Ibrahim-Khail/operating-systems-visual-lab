import { rwValue } from "@/visualizations/three/SyncMachine3D";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import type { Instr, SyncState, SyncStep } from "@/simulations/sync/engine";
import type { ProcModel } from "@/simulations/process/engine";

/**
 * The machine behind a synchronization step: threads move between the ready queue, the CPU core,
 * the critical section, the kernel wait queues and the finished tray. Shared variables, lock words,
 * semaphore counters and the buffer live in RAM; every load, store and atomic instruction travels
 * over the memory bus; a thread that must sleep enters the kernel through a system call.
 */
export interface SyncSceneLabels {
  cpu: string;
  ram: string;
  ready: string;
  finished: string;
  cs: string;
  csBusy: string;
  violation: string;
  kernel: string;
  bus: string;
  spinning: string;
  free: string;
  sleep: string;
  wake: string;
  obj: { mutex: string; semaphore: string; cond: string; rwlock: string };
  buffer: string;
}

const W = 960;
const H = 470;
const R = 23;
const Z = {
  ready: { x: 16, y: 34, w: 170, h: 250 },
  cpu: { x: 210, y: 34, w: 200, h: 250 },
  cs: { x: 434, y: 34, w: 190, h: 250 },
  ram: { x: 650, y: 34, w: 294, h: 250 },
  done: { x: 16, y: 330, w: 170, h: 124 },
  kernel: { x: 210, y: 330, w: 734, h: 124 },
};
const BUS_Y = 306;
const cpuPort = { x: Z.cpu.x + Z.cpu.w / 2, y: Z.cpu.y + Z.cpu.h };
const ramPort = { x: Z.ram.x + 60, y: Z.ram.y + Z.ram.h };

type Pt = { x: number; y: number };

export function SyncScene({
  state,
  step,
  ins,
  model,
  colors,
  labels,
  tr,
  hasCS,
}: {
  state: SyncState;
  step: SyncStep | null;
  ins: Instr | undefined;
  model: ProcModel;
  colors: Record<string, { fill: string; text: string }>;
  labels: SyncSceneLabels;
  tr: Transition;
  hasCS: boolean;
}) {
  // The thread on the CPU is the one the engine marks running (on a wake-up it is the waker, not the woken).
  const running =
    state.threads.find((t) => t.state === "running")?.name ?? null;
  const spinning = step?.kind === "spin" ? step.thread : null;
  const inCS = state.threads.filter((t) => t.inCS).map((t) => t.name);

  // Kernel wait queues: one row per mutex, semaphore and condition variable.
  const rows: Array<{ id: string; label: string; queue: string[] }> = [
    ...Object.entries(state.mutexes).map(([m, x]) => ({
      id: m,
      label: `${labels.obj.mutex} ${m}`,
      queue: x.queue,
    })),
    ...Object.entries(state.sems).map(([s, x]) => ({
      id: s,
      label: `${labels.obj.semaphore} ${s}`,
      queue: x.queue,
    })),
    ...Object.entries(state.conds).map(([c, q]) => ({
      id: c,
      label: `${labels.obj.cond} ${c}`,
      queue: q,
    })),
    ...Object.entries(state.rwlocks ?? {}).map(([r, x]) => ({
      id: r,
      label: `${labels.obj.rwlock} ${r}`,
      queue: x.queue.map((q) => q.t),
    })),
  ];
  const rowH = rows.length ? Math.min(40, (Z.kernel.h - 26) / rows.length) : 0;
  const rowY = (i: number) => Z.kernel.y + 26 + rowH * i + rowH / 2;

  // Where each thread is now.
  const pos = new Map<string, Pt>();
  const readyList: string[] = [];
  const doneList: string[] = [];
  const csList: string[] = [];
  state.threads.forEach((t) => {
    if (t.state === "blocked") {
      const ri = rows.findIndex((r) => r.queue.includes(t.name));
      if (ri >= 0) {
        const k = rows[ri].queue.indexOf(t.name);
        pos.set(t.name, { x: Z.kernel.x + 250 + k * 50, y: rowY(ri) });
        return;
      }
    }
    if (t.state === "done") doneList.push(t.name);
    else if (t.inCS) csList.push(t.name);
    else if (t.name === running)
      pos.set(t.name, { x: cpuPort.x, y: Z.cpu.y + 128 });
    else readyList.push(t.name);
  });
  readyList.forEach((n, i) =>
    pos.set(n, { x: Z.ready.x + Z.ready.w / 2, y: Z.ready.y + 62 + i * 52 }),
  );
  csList.forEach((n, i) =>
    pos.set(n, {
      x: Z.cs.x + Z.cs.w / 2 + (i - (csList.length - 1) / 2) * 48,
      y: Z.cs.y + 140,
    }),
  );
  doneList.forEach((n, i) =>
    pos.set(n, { x: Z.done.x + 34 + i * 48, y: Z.done.y + 74 }),
  );

  // RAM cells: shared variables, lock words, semaphore counters.
  const cells: Array<{ id: string; label: string; value: string }> = [
    ...Object.entries(state.shared).map(([k, v]) => ({
      id: k,
      label: k,
      value: String(v),
    })),
    ...Object.entries(state.mutexes).map(([m, x]) => ({
      id: m,
      label: `${labels.obj.mutex} ${m}`,
      value: x.owner ?? labels.free,
    })),
    ...Object.entries(state.sems).map(([s, x]) => ({
      id: s,
      label: `${labels.obj.semaphore} ${s}`,
      value: String(x.value),
    })),
    ...Object.entries(state.rwlocks ?? {}).map(([r, x]) => ({
      id: r,
      label: `${labels.obj.rwlock} ${r}`,
      value: rwValue(x, labels.free),
    })),
  ];
  const touched =
    ins && "rw" in ins
      ? ins.rw
      : ins && "v" in ins
        ? ins.v
        : ins && "m" in ins
          ? ins.m
          : ins && "s" in ins
            ? ins.s
            : ins && "c" in ins
              ? ins.c
              : ins && (ins.k === "put" || ins.k === "get")
                ? "__buffer"
                : null;
  const cellY = (i: number) => Z.ram.y + 42 + i * 34;

  // What travels in this step.
  const memOp =
    step &&
    ins &&
    ["exec", "acquire", "spin", "retry", "block"].includes(step.kind) &&
    ins.k !== "work" &&
    ins.k !== "enter" &&
    ins.k !== "exit" &&
    ins.k !== "add" &&
    ins.k !== "goto";
  const toRam =
    ins &&
    ["store", "set", "release", "unlock", "V", "put", "condSignal"].includes(
      ins.k,
    );
  const busPath: Pt[] = [
    cpuPort,
    { x: cpuPort.x, y: BUS_Y },
    { x: ramPort.x, y: BUS_Y },
    ramPort,
  ];
  const packetPath = memOp
    ? toRam ||
      !ins ||
      ins.k === "lock" ||
      ins.k === "P" ||
      ins.k === "condWait" ||
      ins.k === "rdlock" ||
      ins.k === "wrlock" ||
      ins.k === "rwunlock"
      ? busPath
      : [...busPath].reverse()
    : null;
  const atomic = ins && (ins.k === "tas" || ins.k === "cas");
  const packetText = !ins
    ? ""
    : ins.k === "load" || ins.k === "store" || ins.k === "set"
      ? `${ins.v} = ${step?.data.value ?? ""}`
      : ins.k === "tas"
        ? "TAS"
        : ins.k === "cas"
          ? "CAS"
          : ins.k === "spinWhile"
            ? "load"
            : ins.k;
  const sysPath: Pt[] | null =
    step?.kind === "block"
      ? [
          { x: cpuPort.x, y: Z.cpu.y + 150 },
          { x: cpuPort.x - 40, y: Z.kernel.y + 10 },
        ]
      : step?.kind === "wake"
        ? [
            { x: Z.kernel.x + 120, y: Z.kernel.y + 10 },
            { x: Z.ready.x + Z.ready.w / 2, y: Z.ready.y + Z.ready.h },
          ]
        : null;
  const stepKey = `${step?.thread ?? ""}-${step?.pc ?? ""}-${step?.kind ?? ""}-${JSON.stringify(step?.data ?? {})}`;
  const dur = typeof tr.duration === "number" ? tr.duration : 0.6;
  const violation = inCS.length > 1;
  const regs = running
    ? (state.threads.find((t) => t.name === running)?.regs ?? {})
    : {};

  const zone = (
    z: { x: number; y: number; w: number; h: number },
    title: string,
    accent = false,
    danger = false,
  ) => (
    <g>
      <motion.rect
        x={z.x}
        y={z.y}
        width={z.w}
        height={z.h}
        fill="var(--panel)"
        strokeWidth={danger ? 2.5 : 1.4}
        animate={{
          stroke: danger ? "#dc2626" : accent ? "#2563eb" : "#94a3b8",
        }}
        transition={tr}
      />
      <text
        x={z.x + 10}
        y={z.y + 22}
        fontSize={14.9}
        fontWeight={700}
        letterSpacing="0.08em"
        fill="var(--ink-soft)"
      >
        {title.toUpperCase()}
      </text>
    </g>
  );

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-full w-full"
      role="img"
      aria-label={labels.cpu}
    >
      {/* Memory bus: CPU ↔ RAM */}
      <polyline
        points={busPath.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="none"
        stroke="#94a3b8"
        strokeWidth={6}
        strokeLinejoin="round"
        opacity={0.35}
      />
      <text
        x={(cpuPort.x + ramPort.x) / 2}
        y={BUS_Y - 8}
        textAnchor="middle"
        fontSize={13.5}
        fill="var(--ink-soft)"
      >
        {labels.bus}
      </text>

      {zone(Z.ready, labels.ready)}
      {zone(Z.cpu, labels.cpu, !!running)}
      {hasCS &&
        zone(
          Z.cs,
          violation ? labels.violation : labels.cs,
          inCS.length === 1,
          violation,
        )}
      {zone(Z.ram, labels.ram)}
      {zone(Z.done, labels.finished)}
      {zone(
        Z.kernel,
        labels.kernel,
        rows.some((r) => r.queue.length > 0),
      )}

      {/* CPU: the instruction being executed and the running thread's registers */}
      <text
        x={Z.cpu.x + 10}
        y={Z.cpu.y + 40}
        fontSize={14.9}
        fill="var(--ink)"
        fontFamily="var(--font-tech)"
      >
        {running && ins && step?.thread === running
          ? `${running}: ${ins.k}`
          : (running ?? "—")}
      </text>
      <text
        x={Z.cpu.x + 10}
        y={Z.cpu.y + 222}
        fontSize={14.9}
        fill="var(--ink-soft)"
      >
        {Object.entries(regs)
          .map(([r, v]) => `${r} = ${v}`)
          .join("   ")}
      </text>
      {running && inCS.includes(running) && (
        <text
          x={Z.cpu.x + Z.cpu.w / 2}
          y={Z.cpu.y + 132}
          textAnchor="middle"
          fontSize={14.9}
          fill="#2563eb"
        >
          → {labels.csBusy}
        </text>
      )}

      {/* Critical section: a door that admits one thread at a time */}
      {hasCS && (
        <text
          x={Z.cs.x + Z.cs.w / 2}
          y={Z.cs.y + 230}
          textAnchor="middle"
          fontSize={14.9}
          fill={violation ? "#dc2626" : "var(--ink-soft)"}
        >
          {inCS.length ? inCS.join(" + ") : "—"}
        </text>
      )}

      {/* RAM cells */}
      {cells.map((c, i) => (
        <g key={c.id}>
          <motion.rect
            x={Z.ram.x + 10}
            y={cellY(i) - 17}
            width={Z.ram.w - 20}
            height={28}
            fill="var(--xbg)"
            animate={{ stroke: touched === c.id ? "#2563eb" : "#cbd5e1" }}
            strokeWidth={1.4}
            transition={tr}
          />
          <text
            x={Z.ram.x + 18}
            y={cellY(i) + 3}
            fontSize={15.5}
            fill="var(--ink)"
          >
            {c.label}
          </text>
          <motion.text
            key={c.value}
            x={Z.ram.x + Z.ram.w - 18}
            y={cellY(i) + 3}
            textAnchor="end"
            fontSize={16.9}
            fontWeight={700}
            fill="var(--ink)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={tr}
          >
            {c.value}
          </motion.text>
        </g>
      ))}
      {state.bufferCap > 0 && (
        <g>
          <text
            x={Z.ram.x + 18}
            y={cellY(cells.length) + 3}
            fontSize={15.5}
            fill="var(--ink)"
          >
            {labels.buffer}
          </text>
          {Array.from({ length: state.bufferCap }, (_, i) => (
            <g key={i}>
              <rect
                x={Z.ram.x + 140 + i * 50}
                y={cellY(cells.length) - 14}
                width={44}
                height={24}
                fill="var(--xbg)"
                stroke={touched === "__buffer" ? "#2563eb" : "#cbd5e1"}
              />
              <AnimatePresence initial={false}>
                {state.buffer[i] && (
                  <motion.text
                    key={state.buffer[i]}
                    x={Z.ram.x + 162 + i * 50}
                    y={cellY(cells.length) + 3}
                    textAnchor="middle"
                    fontSize={16.2}
                    fontWeight={700}
                    fill="var(--ink)"
                    initial={{ opacity: 0, scale: 0.4 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={tr}
                  >
                    {state.buffer[i]}
                  </motion.text>
                )}
              </AnimatePresence>
            </g>
          ))}
        </g>
      )}

      {/* Kernel wait queues */}
      {rows.map((r, i) => (
        <g key={r.id}>
          <text
            x={Z.kernel.x + 12}
            y={rowY(i) + 4}
            fontSize={15.5}
            fill="var(--ink)"
          >
            {r.label}
          </text>
          <line
            x1={Z.kernel.x + 222}
            y1={rowY(i)}
            x2={Z.kernel.x + Z.kernel.w - 14}
            y2={rowY(i)}
            stroke="#cbd5e1"
            strokeDasharray="4 4"
          />
        </g>
      ))}
      {rows.length === 0 && (
        <text
          x={Z.kernel.x + 12}
          y={Z.kernel.y + 60}
          fontSize={14.9}
          fill="var(--ink-soft)"
        >
          —
        </text>
      )}

      {/* Data on the bus, and system calls into the kernel */}
      <AnimatePresence>
        {packetPath && (
          <motion.g
            key={`p-${stepKey}`}
            initial={{ x: packetPath[0].x, y: packetPath[0].y, opacity: 0 }}
            animate={{
              x: packetPath.map((p) => p.x),
              y: packetPath.map((p) => p.y),
              opacity: [1, 1, 1, 0.9],
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: dur, ease: "easeInOut" }}
          >
            <rect
              x={-38}
              y={-13}
              width={76}
              height={26}
              rx={3}
              fill={atomic ? "#7c3aed" : "#2563eb"}
            />
            <text
              y={4}
              textAnchor="middle"
              fontSize={13.5}
              fontWeight={700}
              fill="#fff"
            >
              {packetText}
            </text>
          </motion.g>
        )}
        {sysPath && (
          <motion.g
            key={`s-${stepKey}`}
            initial={{ x: sysPath[0].x, y: sysPath[0].y, opacity: 0 }}
            animate={{ x: sysPath[1].x, y: sysPath[1].y, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: dur, ease: "easeInOut" }}
          >
            <rect
              x={-58}
              y={-13}
              width={116}
              height={26}
              rx={3}
              fill="#d97706"
            />
            <text
              y={4}
              textAnchor="middle"
              fontSize={13.5}
              fontWeight={700}
              fill="#fff"
            >
              {step?.kind === "block" ? labels.sleep : labels.wake}
            </text>
          </motion.g>
        )}
      </AnimatePresence>

      {/* Threads */}
      {state.threads.map((t) => {
        const p = pos.get(t.name) ?? { x: -50, y: -50 };
        const c = colors[t.name] ?? { fill: "#94a3b8", text: "#111827" };
        return (
          <motion.g
            key={t.name}
            initial={false}
            animate={{ x: p.x, y: p.y, opacity: t.state === "done" ? 0.55 : 1 }}
            transition={tr}
          >
            {t.name === spinning && (
              <motion.circle
                r={R + 6}
                fill="none"
                stroke="#d97706"
                strokeWidth={2}
                strokeDasharray="6 5"
                animate={{ rotate: 360 }}
                transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}
              />
            )}
            <circle
              r={R}
              fill={c.fill}
              stroke={t.name === running ? "#2563eb" : "#334155"}
              strokeWidth={t.name === running ? 3 : 1.2}
            />
            <text
              y={4.5}
              textAnchor="middle"
              fontSize={t.name.length > 3 ? 12 : 16}
              fontWeight={700}
              fill={c.text}
            >
              {t.name.length > 4 ? t.name.slice(0, 4) : t.name}
            </text>
            {t.name === spinning && (
              <text
                y={R + 18}
                textAnchor="middle"
                fontSize={13.5}
                fill="#d97706"
              >
                {labels.spinning}
              </text>
            )}
          </motion.g>
        );
      })}
      <text
        x={W - 8}
        y={H - 4}
        textAnchor="end"
        fontSize={12.2}
        fill="var(--ink-soft)"
      >
        {model === "linux" ? "Linux" : model === "windows" ? "Windows" : ""}
      </text>
    </svg>
  );
}
