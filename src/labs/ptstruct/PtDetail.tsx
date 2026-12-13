import { anchorOf, type PtStep, type Structure } from "@/simulations/memory/ptstruct";
import { PT_COLOURS } from "@/visualizations/three/PtMachine3D";

export interface PtDetailText {
  title: string;
  address: string;
  page: string;
  offset: string;
  outer: string;
  inner: string;
  hash: string;
  reads: string;
  none: string;
  match: string;
  noMatch: string;
  next: string;
  absent: string;
  frame: string;
  fault: string;
}

const hx = (v: number, w: number) => `0x${v.toString(16).toUpperCase().padStart(w, "0")}`;

/**
 * Detail A of the page-table structures lab: how the address is split, the hash (if the structure
 * uses one), and every table entry read so far in this lookup, with what it holds. All from the
 * engine steps of the current lookup.
 */
export function PtDetail({ steps, idx, structure, L }: { steps: PtStep[]; idx: number; structure: Structure; L: PtDetailText }) {
  const step = steps[idx];
  const look = steps.filter((s, i) => s.lookup === step.lookup && i <= idx);
  const reads = look.filter((s) => s.kind === "read").map((s) => s.read!);
  const end = look.find((s) => s.kind === "access" || s.kind === "fault");
  const pc = step.pid === 2 ? PT_COLOURS.p2 : PT_COLOURS.p1;
  const hashed = look.some((s) => s.kind === "hash");
  const tone = (r: string) => (r === "match" ? "#16a34a" : r === "next" ? "var(--ph1)" : "#d97706");

  const field = (label: string, value: string, color: string) => (
    <div className="rounded-[4px] px-1.5 py-0.5 text-center" style={{ border: `1.5px solid ${color}` }}>
      <div className="text-[10px] text-ink-soft">{label}</div>
      <div className="font-mono text-[12px] font-bold tabular-nums text-ink">{value}</div>
    </div>
  );

  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{L.title.toUpperCase()}</div>
      {step.kind === "done" ? (
        <div className="min-h-[128px] text-[12px] text-ink-soft">—</div>
      ) : (
        <div className="min-h-[128px]">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={L.address}>
            <span className="font-mono text-[12px] font-semibold" style={{ color: pc }}>
              P{step.pid} · {hx(step.va, 8)}
            </span>
            <span className="text-ink-soft">=</span>
            {structure === "twoLevel" ? (
              <>
                {field(L.outer, hx(step.page >> 10, 3), "var(--ph1)")}
                {field(L.inner, hx(step.page & 0x3ff, 3), "var(--ph1)")}
              </>
            ) : (
              field(L.page, hx(step.page, 5), "var(--ph1)")
            )}
            {field(L.offset, hx(step.offset, 3), "var(--hair)")}
            {hashed && (
              <span className="ml-1 font-mono text-[11.5px] text-ink">
                {L.hash}:{" "}
                {structure === "hashed"
                  ? `${hx(step.page, 5)} & 0x3FF = ${hx(step.page & 0x3ff, 3)}`
                  : `(${hx(step.page, 5)} XOR ${hx(step.pid * 0x100, 3)}) & 0xFFF = ${hx(anchorOf(step.pid, step.page), 3)}`}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-y-1" role="group" aria-label={L.reads}>
            <span className="mr-1.5 text-[11px] text-ink-soft">{L.reads}:</span>
            {reads.length === 0 && <span className="text-[11.5px] text-ink-soft">{L.none}</span>}
            {reads.map((r, i) => (
              <div key={i} className="flex items-center">
                {i > 0 && <span className="px-1 text-ink-soft">→</span>}
                <div className="rounded-md px-2 py-0.5" style={{ border: `2px solid ${tone(r.result)}`, background: "var(--panel)" }}>
                  <div className="font-mono text-[11.5px] font-bold text-ink">
                    {r.entry} <span className="font-normal text-ink-soft">@{hx(r.addr, 6)}</span>
                  </div>
                  <div className="font-mono text-[10.5px] text-ink-soft">{r.holds}</div>
                  <div className="text-[10.5px] font-semibold" style={{ color: tone(r.result) }}>
                    {L[r.result]}
                  </div>
                </div>
              </div>
            ))}
            {end && (
              <div className="flex items-center">
                <span className="px-1 text-ink-soft">→</span>
                {end.kind === "access" ? (
                  <span className="rounded-md px-2 py-1 font-mono text-[12px] font-bold" style={{ border: `2px solid ${pc}`, color: "var(--ink)" }}>
                    {L.frame} {hx(end.frame!, 3)} → {hx(end.physical!, 6)}
                  </span>
                ) : (
                  <span className="rounded-md px-2 py-1 text-[12px] font-bold" style={{ border: "2px solid #dc2626", color: "#dc2626" }}>
                    {L.fault}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
