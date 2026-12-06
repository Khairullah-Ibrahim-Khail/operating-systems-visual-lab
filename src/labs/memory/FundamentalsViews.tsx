import {
  HIERARCHY,
  type HierStep,
  type VaMapping,
} from "@/simulations/memory/fundamentals";

type K = (key: string, p?: Record<string, string | number>) => string;
const fmtNs = (ns: number) =>
  ns >= 1000 ? `${(ns / 1000).toFixed(ns >= 10000 ? 0 : 1)} µs` : `${ns} ns`;

/** The hierarchy as a pyramid; the current load's lookups are marked level by level. */
export function HierarchyView({
  step,
  all,
  k,
}: {
  step: HierStep | null;
  all: HierStep[];
  k: K;
}) {
  const totals = [0, 1, 2, 3].map((l) =>
    all.filter((s) => s.load === l).at(-1)!,
  );
  const logW = (ns: number) =>
    Math.max(2, (Math.log10(ns * 10) / Math.log10(600000 * 10)) * 100);
  return (
    <div className="flex h-full flex-wrap gap-8 overflow-auto border border-hair p-5">
      <div className="flex flex-col items-center gap-1.5">
        {HIERARCHY.map((lv, i) => {
          const visited = step?.visited.includes(lv.key);
          const hit = step?.hit && step.level === lv.key;
          const miss = visited && !hit;
          return (
            <div
              key={lv.key}
              className={`flex h-10 items-center justify-between border px-3 text-[12px] ${hit ? "border-success bg-success/15" : miss ? "border-danger bg-danger/10" : "border-hair bg-panel"}`}
              style={{ width: `${16 + i * 3}rem` }}
            >
              <span className="font-bold text-ink">
                {k(`fd.level.${lv.key}`)}
              </span>
              <span className="font-mono text-[11px] text-ink-soft">
                {lv.size} · {fmtNs(lv.ns)}
              </span>
              <span className="w-4 text-center font-bold">
                {hit ? (
                  <span className="text-success">✓</span>
                ) : miss ? (
                  <span className="text-danger">✗</span>
                ) : (
                  ""
                )}
              </span>
            </div>
          );
        })}
        <div className="mt-1 text-[11px] text-ink-soft">
          {k("fd.hier.pyramid")}
        </div>
      </div>
      <div className="min-w-[22rem] flex-1">
        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          {k("fd.hier.loads")}
        </div>
        <div className="mt-2 space-y-3">
          {totals.map((t, i) => {
            const cur = step?.load === i;
            const shown = step && (step.load > i || cur);
            const ns = cur ? step!.ns : t.ns;
            return (
              <div key={i} className={shown ? "" : "opacity-40"}>
                <div className="flex justify-between text-[12px]">
                  <span className={cur ? "font-bold text-ink" : "text-ink"}>
                    {k(`fd.hier.load${i}`)}
                  </span>
                  <span className="font-mono text-ink">
                    {shown ? fmtNs(Math.round(ns * 100) / 100) : ""}
                  </span>
                </div>
                <div className="mt-1 h-3 w-full border border-hair">
                  <div
                    className={`h-full ${i === 3 ? "bg-danger/70" : "bg-play"}`}
                    style={{ width: shown ? `${logW(ns)}%` : "0%" }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-ink-soft">{k("fd.hier.log")}</p>
      </div>
    </div>
  );
}

/** Two processes, the same virtual addresses, different physical places. */
export function VmBasicsView({
  rows,
  idx,
  k,
}: {
  rows: VaMapping[];
  idx: number;
  k: K;
}) {
  const hex = (n: number) => `0x${n.toString(16)}`;
  return (
    <div className="h-full overflow-auto border border-hair p-5">
      <div className="grid grid-cols-[1fr_auto_1fr] gap-x-6">
        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          {k("fd.vm.virtual")}
        </div>
        <div />
        <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-soft">
          {k("fd.vm.physical")}
        </div>
        {rows.map((r, i) => {
          const on = i === idx;
          const seen = i <= idx;
          return (
            <div key={i} className="contents">
              <div
                className={`mt-1.5 flex items-center justify-between border px-3 py-2 font-mono text-[12px] ${on ? "border-active bg-play/10" : "border-hair"} ${seen ? "" : "opacity-40"}`}
              >
                <span>
                  <b>{k("fd.vm.proc", { p: r.proc })}</b> {hex(r.va)}
                </span>
                <span className="text-[11px] text-ink-soft">{r.region}</span>
              </div>
              <div
                className={`mt-1.5 self-center text-ink-soft ${seen ? "" : "opacity-40"}`}
              >
                {r.where === "none" ? "✗" : "→"}
              </div>
              <div
                className={`mt-1.5 border px-3 py-2 font-mono text-[12px] ${seen ? "" : "opacity-40"} ${r.where === "ram" ? (r.proc === "A" ? "border-[#7b9cf0] bg-[#7b9cf0]/10" : "border-[#f5a76b] bg-[#f5a76b]/10") : r.where === "disk" ? "border-dashed border-ink-soft" : "border-danger bg-danger/5"}`}
              >
                {r.where === "ram"
                  ? k("fd.vm.frame", { f: hex(r.frame! * 4096) })
                  : r.where === "disk"
                    ? k("fd.vm.disk")
                    : k("fd.vm.none")}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-6 grid max-w-3xl grid-cols-2 gap-4 text-[12px]">
        <div className="border border-hair p-3">
          <div className="font-bold text-ink">{k("fd.vm.vsize")}</div>
          <div className="mt-1 text-ink-soft">{k("fd.vm.vsizeText")}</div>
        </div>
        <div className="border border-hair p-3">
          <div className="font-bold text-ink">{k("fd.vm.psize")}</div>
          <div className="mt-1 text-ink-soft">{k("fd.vm.psizeText")}</div>
        </div>
      </div>
    </div>
  );
}
