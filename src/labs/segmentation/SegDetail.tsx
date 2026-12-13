import { SEG_DEFS, type SegScenario, type SgStep } from "@/simulations/memory/segmentation";
import { SG_COLOURS } from "@/visualizations/three/SgMachine3D";

export interface SegDetailText {
  title: string;
  logical: string;
  seg: string;
  offset: string;
  index: string;
  ti: string;
  rpl: string;
  base: string;
  limit: string;
  fromTable: string;
  fromReg: string;
  loaded: string;
  check: string;
  trap: string;
  linear: string;
  walk: string;
  physical: string;
}

const hx = (v: number, w: number) => `0x${v.toString(16).toUpperCase().padStart(w, "0")}`;

/**
 * Detail A of the segmentation lab: the logical address (s, d) or selector:offset, the descriptor and
 * where it came from (a table read in RAM, or the hidden copy inside the segment register), the limit
 * check, base + offset, and on IA-32 the page walk to the physical address. All from engine steps.
 */
export function SegDetail({ steps, idx, scenario, L }: { steps: SgStep[]; idx: number; scenario: SegScenario; L: SegDetailText }) {
  const step = steps[idx];
  const ia32 = scenario !== "textbook";
  const look = steps.filter((s, i) => s.lookup === step.lookup && i <= idx);
  const has = (k: SgStep["kind"]) => look.find((s) => s.kind === k);
  const read = has("readDesc");
  const cached = has("cached");
  const limit = has("limit");
  const add = has("add");
  const walks = look.filter((s) => s.kind === "walk");
  const access = has("access");
  const trap = has("trap");
  const desc = step.desc;
  // Reserve the tallest this scenario ever gets, so the stage under Detail A never jumps.
  const minH = scenario === "windows" ? "min-h-[152px]" : scenario === "linux" ? "min-h-[108px]" : "min-h-[72px]";
  const isLoad = ia32 && SEG_DEFS[scenario].lookups[step.lookup]?.op === "load";
  const segColour = scenario === "textbook" && desc ? SG_COLOURS.seg[desc.index] : "var(--ph1)";
  const w = ia32 ? 8 : 0;
  const num = (v: number) => (ia32 ? hx(v >>> 0, w) : String(v));

  const field = (label: string, value: string, color: string) => (
    <div className="rounded-[4px] px-1.5 py-0.5 text-center" style={{ border: `1.5px solid ${color}` }}>
      <div className="text-[10px] text-ink-soft">{label}</div>
      <div className="font-mono text-[12px] font-bold tabular-nums text-ink">{value}</div>
    </div>
  );
  const arrow = <span className="px-1 text-ink-soft">→</span>;
  const box = (color: string, top: string, sub?: string) => (
    <div className="rounded-md px-2 py-0.5" style={{ border: `2px solid ${color}`, background: "var(--panel)" }}>
      <div className="font-mono text-[11.5px] font-bold text-ink">{top}</div>
      {sub && <div className="font-mono text-[10.5px] text-ink-soft">{sub}</div>}
    </div>
  );

  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{L.title.toUpperCase()}</div>
      {step.kind === "done" ? (
        <div className={`${minH} text-[12px] text-ink-soft`}>—</div>
      ) : (
        <div className={minH}>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={L.logical}>
            <span className="text-[11px] text-ink-soft">{L.logical}:</span>
            {ia32 ? (
              <>
                <span className="font-mono text-[12px] font-semibold text-ink">
                  {step.seg} = {hx(step.selector, 2)}
                </span>
                <span className="text-ink-soft">=</span>
                {field(L.index, String(step.sel!.index), "var(--ph1)")}
                {field(L.ti, String(step.sel!.ti), "var(--hair)")}
                {field(L.rpl, String(step.sel!.rpl), "var(--hair)")}
                {!isLoad && (
                  <span className="ml-1 font-mono text-[12px] text-ink">
                    {L.offset} {hx(step.offset, 8)}
                  </span>
                )}
              </>
            ) : (
              <>
                {field(L.seg, `s = ${step.selector}`, segColour)}
                {field(L.offset, `d = ${step.offset}`, "var(--hair)")}
              </>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-y-1" role="group" aria-label={L.check}>
            {(read || cached) && desc && (
              <>
                {box(
                  segColour,
                  `${ia32 ? `GDT[${desc.index}]` : `s=${desc.index}`} · ${L.base} ${num(desc.base)} · ${L.limit} ${ia32 ? hx(desc.limit >>> 0, 8) : desc.limit + 1}`,
                  read && !cached ? `${L.fromTable} @${num(read.readAddr!)}` : L.fromReg,
                )}
                {read && isLoad && <span className="ml-2 text-[11.5px] font-semibold text-ink">{L.loaded}</span>}
              </>
            )}
            {limit && desc && (
              <>
                {arrow}
                {box(
                  limit.ok ? "#16a34a" : "#dc2626",
                  ia32 ? `${hx(step.offset, 8)} ≤ ${hx(desc.limit >>> 0, 8)} ${limit.ok ? "✓" : "✗"}` : `${step.offset} < ${desc.limit + 1} ${limit.ok ? "✓" : "✗"}`,
                )}
              </>
            )}
            {add && desc && (
              <>
                {arrow}
                {box(
                  segColour,
                  `${num(desc.base)} + ${num(step.offset)} = ${num(ia32 ? add.linear! : add.physical!)}`,
                  ia32 ? L.linear : L.physical,
                )}
              </>
            )}
            {walks.map((s, i) => (
              <div key={i} className="flex items-center">
                {arrow}
                {box(SG_COLOURS.tables, `${s.walk!.level}[${hx(s.walk!.index, 3)}] @${hx(s.readAddr!, 6)}`, s.walk!.holds)}
              </div>
            ))}
            {access && ia32 && (
              <>
                {arrow}
                {box(SG_COLOURS.pages, hx(access.physical!, 6), L.physical)}
              </>
            )}
            {trap && (
              <>
                {arrow}
                <span className="rounded-md px-2 py-1 text-[12px] font-bold" style={{ border: "2px solid #dc2626", color: "#dc2626" }}>
                  {L.trap}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
