import {
  COUNTER,
  PROGRAM,
  RELOCS,
  type BindTime,
  type RbStep,
} from "@/simulations/memory/relocation";
import { BIND_COLOURS, hex } from "@/visualizations/three/BindingMachine3D";

export interface BindDetailText {
  title: string;
  where: string;
  inRam: string;
  inFile: string;
  inSwap: string;
  gone: string;
  offset: string;
  address: string;
  bytes: string;
  instr: string;
  counter: string;
  relocTable: string;
  noTable: string;
  path: string;
  cpu: string;
  logical: string;
  limit: string;
  base: string;
  noMmu: string;
  memory: string;
  yes: string;
  no: string;
  trap: string;
  overwrite: string;
}

/** Little-endian bytes of a 32-bit address field. */
const le = (v: number) =>
  [0, 1, 2, 3].map((i) => ((v >> (8 * i)) & 0xff).toString(16).toUpperCase().padStart(2, "0"));

/**
 * Detail A of the binding lab: the program's bytes as they are stored right now (in RAM, in the
 * file or in the swap area), with the two address fields that binding is about, and the path of the
 * address the CPU is using (base/limit in execution-time binding, straight to RAM otherwise).
 * Everything is read from the engine step.
 */
export function BindingDetail({
  step,
  mode,
  L,
}: {
  step: RbStep;
  mode: BindTime;
  L: BindDetailText;
}) {
  const s = step.state;
  const at = s.appAt;
  const where =
    at !== null
      ? `${L.inRam} @${hex(at)}`
      : s.appState === "swapped"
        ? L.inSwap
        : s.appState === "killed"
          ? L.gone
          : L.inFile;
  const patchK = step.patch ? RELOCS.indexOf(step.patch.offset as 0x001 | 0x009) : -1;
  const accent = BIND_COLOURS.app;
  const bad = "#dc2626";

  const rows = PROGRAM.map((ins) => {
    const k = ins.field !== null ? RELOCS.indexOf(ins.field as 0x001 | 0x009) : -1;
    const on = step.instr?.at === ins.at && step.kind === "exec";
    const patched = k >= 0 && k === patchK;
    const rest = ins.bytes.split(" ");
    const field = k >= 0 ? le(s.fields[k]) : [];
    return (
      <tr
        key={ins.at}
        style={{ background: on ? "color-mix(in srgb, var(--ph1) 14%, transparent)" : undefined }}
      >
        <td className="pr-2 text-ink-soft">{hex(ins.at, 3)}</td>
        {at !== null && <td className="pr-2 text-ink-soft">{hex(at + ins.at)}</td>}
        <td className="pr-2 whitespace-nowrap">
          {rest.join(" ")}{" "}
          {field.length > 0 && (
            <span
              className="rounded-[3px] px-1 font-bold"
              style={{
                outline: `1.5px solid ${patched ? "#d97706" : accent}`,
                background: patched ? "color-mix(in srgb, #d97706 18%, transparent)" : undefined,
              }}
            >
              {field.join(" ")}
            </span>
          )}
        </td>
        <td className="whitespace-nowrap text-ink">
          {ins.text}
          {k >= 0 && (
            <span className="ml-1.5 text-ink-soft">
              ; {hex(s.fields[k])}
              {patched && step.patch && (
                <span style={{ color: "#d97706" }}>
                  {" "}
                  ({hex(step.patch.from)} + {hex(at ?? 0)})
                </span>
              )}
            </span>
          )}
        </td>
      </tr>
    );
  });

  // The address path, when the CPU uses an address this step.
  const chain = (() => {
    if (step.logical === null) return null;
    const trap = step.kind === "trap";
    const corrupt = step.kind === "corrupt";
    const boxEl = (top: string, sub: string, color: string, strong: boolean) => (
      <div
        className="min-w-[84px] rounded-md px-2 py-0.5 text-center"
        style={{ border: `${strong ? 2 : 1}px solid ${color}`, background: "var(--panel)" }}
      >
        <div className="text-[12px] font-bold tabular-nums text-ink">{top}</div>
        <div className="text-[10.5px] tabular-nums text-ink-soft">{sub}</div>
      </div>
    );
    const arrow = (label: string, color = "var(--ink-soft)") => (
      <div className="flex flex-col items-center px-1 text-[10.5px] tabular-nums text-ink">
        <span className="h-3.5 leading-[14px]">{label}</span>
        <span style={{ color }} className="text-[15px] leading-4">
          →
        </span>
      </div>
    );
    const ramBox = (addr: number, owner: string | null) =>
      boxEl(
        `${L.memory} @${hex(addr)}`,
        owner ?? "",
        corrupt ? bad : accent,
        true,
      );
    if (mode === "exec" && s.regs === null && !trap) return null;
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-y-1" role="group" aria-label={L.path}>
        {boxEl(L.cpu, `${L.logical} ${hex(step.logical)}`, accent, true)}
        {mode === "exec" ? (
          <>
            {arrow("")}
            {boxEl(
              `${L.limit} ${hex(step.logical)} < ${hex(trapLimit(step))} ?`,
              trap ? L.no : L.yes,
              trap ? bad : "#16a34a",
              true,
            )}
            {trap ? (
              <>
                {arrow(L.no, bad)}
                <div className="rounded-md px-2 py-1 text-[12px] font-bold" style={{ color: bad, border: `2px solid ${bad}` }}>
                  {L.trap}
                </div>
              </>
            ) : (
              <>
                {arrow(L.yes, "#16a34a")}
                {boxEl(`+ ${L.base} ${hex(baseOf(step))}`, `${hex(step.logical)} + ${hex(baseOf(step))}`, accent, true)}
                {arrow("")}
                {ramBox(step.physical!, ownerName(step))}
              </>
            )}
          </>
        ) : (
          <>
            {arrow(L.noMmu)}
            {ramBox(step.physical!, ownerName(step))}
            {corrupt && (
              <span className="ml-2 text-[11.5px] font-semibold" style={{ color: bad }}>
                {L.overwrite.replace("{p}", s.corrupted ?? "?")}
              </span>
            )}
          </>
        )}
      </div>
    );
  })();

  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[11px] font-bold tracking-[0.12em] text-ink-soft">
        <span>{L.title.toUpperCase()}</span>
        <span className="font-semibold normal-case tracking-normal text-ink">
          {L.where}: {where}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="font-mono text-[11.5px] leading-[18px] tabular-nums text-ink" aria-label={L.title}>
          <thead>
            <tr className="text-left text-[10.5px] text-ink-soft">
              <th className="pr-2 font-normal">{L.offset}</th>
              {at !== null && <th className="pr-2 font-normal">{L.address}</th>}
              <th className="pr-2 font-normal">{L.bytes}</th>
              <th className="font-normal">{L.instr}</th>
            </tr>
          </thead>
          <tbody>
            {rows}
            <tr>
              <td className="pr-2 text-ink-soft">{hex(COUNTER, 3)}</td>
              {at !== null && <td className="pr-2 text-ink-soft">{hex(at + COUNTER)}</td>}
              <td className="pr-2">{le(s.counter).join(" ")}</td>
              <td className="text-ink">
                {L.counter} = <b>{s.counter}</b>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-0.5 text-[11px] text-ink-soft">
        {s.relocTable ? L.relocTable : L.noTable}
      </div>
      {/* The path row keeps its space even when empty, so Detail A never changes height. */}
      <div className="min-h-[46px]">{chain}</div>
    </div>
  );
}

function baseOf(step: RbStep) {
  return step.state.regs?.base ?? 0;
}
function trapLimit(step: RbStep) {
  return step.state.regs?.limit ?? 0;
}
function ownerName(step: RbStep): string | null {
  const a = step.physical;
  if (a === null) return null;
  return step.state.blocks.find((b) => a >= b.start && a < b.start + b.size)?.owner ?? null;
}
