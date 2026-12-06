import {
  BASE,
  LIMIT,
  type BindStage,
  type ProtStep,
  type SegStep,
  type SwapStep,
} from "@/simulations/memory/binding";

type K = (key: string, p?: Record<string, string | number>) => string;
const hex = (n: number) => `0x${n.toString(16)}`;

/** One variable's address through compiler, linker, loader and MMU; the current stage is lit. */
export function BindingView({
  stages,
  idx,
  k,
}: {
  stages: BindStage[];
  idx: number;
  k: K;
}) {
  return (
    <div className="h-full overflow-auto border border-hair p-4">
      <div className="font-mono text-[13px] text-ink">
        <span className="text-ink-soft">app.c:</span> int counter; … counter++;
      </div>
      <div className="mt-5 grid grid-cols-4 gap-3">
        {stages.map((s, i) => {
          const on = i === idx;
          const done = i < idx;
          return (
            <div
              key={s.stage}
              className={`relative border p-3 ${on ? "border-active bg-play/10" : done ? "border-hair" : "border-hair opacity-60"}`}
            >
              <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-soft">
                {k(`bd.stage.${s.stage}`)}
              </div>
              <div className="mt-1 font-mono text-[11.5px] text-ink">
                {s.tool}
              </div>
              <div className="mt-3 text-[10px] uppercase tracking-[0.08em] text-ink-soft">
                {k("bd.addr")}
              </div>
              <div
                className={`font-mono text-[13px] font-bold ${on ? "text-play" : "text-ink"}`}
              >
                {s.address}
              </div>
              <div className="mt-2 text-[11.5px] leading-snug text-ink-soft">
                {s.detail}
              </div>
              {i < stages.length - 1 && (
                <span className="absolute -end-3 top-1/2 z-10 -translate-y-1/2 text-lg text-ink-soft">
                  →
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-6 grid max-w-3xl grid-cols-3 gap-3 text-[12px]">
        {(["compile", "load", "run"] as const).map((b) => (
          <div
            key={b}
            className={`border p-2 ${(b === "compile" && idx === 0) || (b === "load" && idx === 2) || (b === "run" && idx === 3) ? "border-active" : "border-hair"}`}
          >
            <div className="font-bold text-ink">{k(`bd.kind.${b}.name`)}</div>
            <div className="mt-1 leading-snug text-ink-soft">
              {k(`bd.kind.${b}.text`)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Base/limit check on a memory column, then the page-permission check. */
export function ProtectionView({ step, k }: { step: ProtStep | null; k: K }) {
  if (!step)
    return (
      <div className="h-full border border-hair p-4 text-[12px] text-ink-soft">
        {k("bd.prot.about")}
      </div>
    );
  if (step.scheme === "baselimit") {
    const H = 300;
    const y = (a: number) => 20 + (a / 0x40000) * (H - 40);
    return (
      <div className="flex h-full gap-6 overflow-auto border border-hair p-4">
        <div className="space-y-2 font-mono text-[13px]">
          <div className="border border-hair px-3 py-2">
            {k("bd.prot.logical")} <b>{hex(step.logical)}</b> ({step.op})
          </div>
          <div
            className={`border px-3 py-2 ${step.ok ? "border-success" : "border-danger"}`}
          >
            {hex(step.logical)} &lt; limit {hex(LIMIT)} ?{" "}
            <b>{step.ok ? k("bd.prot.yes") : k("bd.prot.no")}</b>
          </div>
          {step.ok ? (
            <div className="border border-success px-3 py-2">
              base {hex(BASE)} + {hex(step.logical)} ={" "}
              <b>{hex(step.physical!)}</b>
            </div>
          ) : (
            <div className="border border-danger bg-danger/10 px-3 py-2 font-bold text-danger">
              {k("bd.prot.trap")}
            </div>
          )}
        </div>
        <svg
          viewBox={`0 0 260 ${H}`}
          className="h-full max-h-[340px] w-64"
          role="img"
          aria-label={k("bd.prot.memory")}
        >
          <rect
            x={60}
            y={20}
            width={120}
            height={H - 40}
            fill="var(--panel)"
            stroke="var(--hair)"
          />
          <rect
            x={60}
            y={y(BASE)}
            width={120}
            height={y(BASE + LIMIT) - y(BASE)}
            fill="rgba(159,179,240,0.5)"
            stroke="#7b9cf0"
          />
          <text
            x={120}
            y={y(BASE) + 16}
            textAnchor="middle"
            fontSize={11}
            fill="var(--ink)"
          >
            {k("bd.prot.process")}
          </text>
          <text
            x={55}
            y={y(BASE) + 4}
            textAnchor="end"
            fontSize={10}
            fill="var(--ink-soft)"
          >
            base {hex(BASE)}
          </text>
          <text
            x={55}
            y={y(BASE + LIMIT) + 4}
            textAnchor="end"
            fontSize={10}
            fill="var(--ink-soft)"
          >
            {hex(BASE + LIMIT)}
          </text>
          {step.physical !== null ? (
            <g>
              <line
                x1={190}
                x2={182}
                y1={y(step.physical)}
                y2={y(step.physical)}
                stroke="var(--play)"
                strokeWidth={2}
              />
              <circle cx={170} cy={y(step.physical)} r={5} fill="var(--play)" />
              <text
                x={196}
                y={y(step.physical) + 4}
                fontSize={10.5}
                fill="var(--ink)"
              >
                {hex(step.physical)}
              </text>
            </g>
          ) : (
            <text
              x={196}
              y={y(BASE + step.logical) + 4}
              fontSize={10.5}
              fill="var(--danger, #dc2626)"
            >
              ✗ {hex(BASE + step.logical)}
            </text>
          )}
        </svg>
      </div>
    );
  }
  const bits = step.perm!;
  return (
    <div className="h-full overflow-auto border border-hair p-4">
      <div className="font-mono text-[13px]">
        {step.op} {k("bd.prot.at")} <b>{hex(step.logical)}</b>
      </div>
      <table className="mt-3 border-collapse font-mono text-[12px]">
        <thead>
          <tr className="text-[10px] uppercase text-ink-soft">
            <th className="border border-hair px-3 py-1">U/S</th>
            <th className="border border-hair px-3 py-1">R/W</th>
            <th className="border border-hair px-3 py-1">NX</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td
              className={`border border-hair px-3 py-1 ${step.reason === "kernel" ? "bg-danger/10 font-bold" : ""}`}
            >
              {bits.user ? "user" : "supervisor"}
            </td>
            <td
              className={`border border-hair px-3 py-1 ${step.reason === "readonly" ? "bg-danger/10 font-bold" : ""}`}
            >
              {bits.write ? "writable" : "read-only"}
            </td>
            <td
              className={`border border-hair px-3 py-1 ${step.reason === "nx" ? "bg-danger/10 font-bold" : ""}`}
            >
              {bits.nx ? "no-execute" : "executable"}
            </td>
          </tr>
        </tbody>
      </table>
      <div
        className={`mt-4 inline-block border px-3 py-2 font-mono text-[13px] ${step.ok ? "border-success text-success" : "border-danger bg-danger/10 font-bold text-danger"}`}
      >
        {step.ok
          ? k("bd.prot.allowed", { pa: hex(step.physical!) })
          : k(`bd.prot.fault.${step.reason}`)}
      </div>
      <p className="mt-4 max-w-3xl text-[12px] leading-relaxed text-ink-soft">
        {k("bd.prot.osFault")}
      </p>
    </div>
  );
}

/** selector:offset → descriptor → linear → (paging) → physical. */
export function SegmentationView({ step, k }: { step: SegStep | null; k: K }) {
  if (!step)
    return (
      <div className="h-full border border-hair p-4 text-[12px] text-ink-soft">
        {k("bd.seg.about")}
      </div>
    );
  const box = (title: string, body: string, hot = false) => (
    <div
      className={`min-w-[10rem] border p-2 ${hot ? "border-active bg-play/10" : "border-hair"}`}
    >
      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-soft">
        {title}
      </div>
      <div className="mt-0.5 font-mono text-[12px] text-ink">{body}</div>
    </div>
  );
  return (
    <div className="h-full overflow-auto border border-hair p-4">
      <div className="font-mono text-[14px] font-bold text-ink">
        {step.instr}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {box(k("bd.seg.selector"), step.selector)}
        <span className="text-ink-soft">→</span>
        {box(
          step.kind === "ia32" ? k("bd.seg.descriptor") : k("bd.seg.msr"),
          `base ${hex(step.descriptor.base)}${step.kind === "ia32" ? ` · limit ${hex(step.descriptor.limit)} · DPL ${step.descriptor.dpl}` : ""}`,
          true,
        )}
        <span className="text-ink-soft">+ {hex(step.offset)} →</span>
        {box(k("bd.seg.linear"), hex(step.linear), true)}
        <span className="text-ink-soft">→ {k("bd.seg.paging")} →</span>
        {box(k("bd.seg.physical"), hex(step.physical))}
      </div>
      <div className="mt-3 text-[12px] text-ink-soft">
        {step.descriptor.type}
      </div>
      <p className="mt-4 max-w-3xl text-[12.5px] leading-relaxed text-ink">
        {k(`bd.seg.note.${step.note}`)}
      </p>
    </div>
  );
}

/** Memory with whole process images and the backing store. */
export function SwappingView({ step, k }: { step: SwapStep | null; k: K }) {
  if (!step) return null;
  return (
    <div className="flex h-full flex-wrap items-start gap-10 overflow-auto border border-hair p-6">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          {k("bd.swap.memory")}
        </div>
        <div className="mt-2 w-56 border border-hair">
          <div className="border-b border-hair bg-xbg px-2 py-2 text-center font-mono text-[11px] text-ink-soft">
            {k("bd.swap.os")}
          </div>
          {step.memory.map((m, i) => (
            <div
              key={i}
              className={`flex h-20 flex-col items-center justify-center border-b border-hair font-mono text-[12px] ${m && m.name === step.subject ? "bg-play/15 font-bold" : ""}`}
            >
              {m ? (
                <>
                  <b>{m.name}</b>
                  <span className="text-[10.5px] text-ink-soft">
                    {m.size} KiB · {k(`bd.swap.state.${m.state}`)}
                  </span>
                </>
              ) : (
                <span className="text-ink-soft">{k("bd.swap.free")}</span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="self-center text-2xl text-ink-soft">
        {step.event === "swapOut" ? "→" : step.event === "swapIn" ? "←" : "⇄"}
      </div>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          {k("bd.swap.backing")}
        </div>
        <div className="mt-2 min-h-[6rem] w-56 border border-dashed border-hair p-2">
          {step.backing.map((b) => (
            <div
              key={b}
              className={`mb-1 border px-2 py-2 text-center font-mono text-[12px] ${b === step.subject ? "border-active bg-play/15 font-bold" : "border-hair"}`}
            >
              {b} · 20 KiB
            </div>
          ))}
          {!step.backing.length && (
            <div className="text-center text-[11px] text-ink-soft">
              {k("bd.swap.empty")}
            </div>
          )}
        </div>
        {step.subject === "P4" && step.event === "arrive" && (
          <div className="mt-3 border border-active px-2 py-2 text-center font-mono text-[12px]">
            P4 · 20 KiB {k("bd.swap.waiting")}
          </div>
        )}
      </div>
    </div>
  );
}
