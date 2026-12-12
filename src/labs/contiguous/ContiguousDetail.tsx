import type { FitAlgo } from "@/simulations/memory/allocation";
import type { CtStep } from "@/simulations/memory/contiguous";
import { programColour } from "@/visualizations/three/ContiguousMachine3D";

export interface ContigDetailText {
  freeList: string;
  head: string;
  checking: string;
  fits: string;
  small: string;
  best: string;
  worst: string;
  chosen: string;
  empty: string;
  mmu: string;
  cpu: string;
  logical: string;
  limit: string;
  base: string;
  physical: string;
  memory: string;
  yes: string;
  no: string;
  trap: string;
  compaction: string;
  before: string;
  now: string;
}

/**
 * Detail A of the contiguous-allocation lab: what the hardware and the kernel do that the board cannot
 * show. Searching shows the OS's free list of holes and the search pointer; dispatch and the first
 * access show the relocation and limit registers (Silberschatz Fig. 9.6); compaction shows memory
 * before it started and now. Everything comes from the engine steps.
 */
export function ContiguousDetail({
  steps,
  idx,
  algo,
  programs,
  L,
}: {
  steps: CtStep[];
  idx: number;
  algo: FitAlgo;
  programs: Array<{ name: string }>;
  L: ContigDetailText;
}) {
  const step = steps[idx];
  const k = step.kind;
  const W = 1000;

  if (k === "dispatch" || k === "check")
    return (
      <Frame title={L.mmu}>
        {mmu(step, W, L, programColour(programs, step.p))}
      </Frame>
    );
  if (k === "move" || k === "compactDone") {
    const first = steps.findIndex((s) => s.op === step.op);
    const before = first > 0 ? steps[first - 1].blocks : steps[first].blocks;
    return (
      <Frame title={L.compaction}>
        {compaction(before, step, W, L, programs)}
      </Frame>
    );
  }
  return <Frame title={L.freeList}>{freeList(steps, idx, algo, W, L)}</Frame>;
}

function Frame({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">
        {title.toUpperCase()}
      </div>
      {children}
    </div>
  );
}

/** The free list in address order, with what the search has looked at so far. */
function freeList(
  steps: CtStep[],
  idx: number,
  algo: FitAlgo,
  _W: number,
  L: ContigDetailText,
) {
  const step = steps[idx];
  // The search this step belongs to: from the last request (same op, same program) up to now.
  let r = idx;
  while (
    r > 0 &&
    !(
      steps[r].kind === "request" &&
      steps[r].op === step.op &&
      steps[r].p === step.p
    )
  )
    r--;
  const searching =
    steps[r].kind === "request" &&
    steps[r].op === step.op &&
    ["request", "examine", "place", "fail", "load"].includes(step.kind);
  // Show the holes as they were while searching (before the split), or as they are now.
  const view =
    searching && step.kind !== "request" ? steps[r].blocks : step.blocks;
  const holes = view.filter((b) => b.owner === null);
  const looked = searching
    ? steps.slice(r + 1, idx + 1).filter((s) => s.kind === "examine")
    : [];
  const mark = new Map(looked.map((s) => [s.hole!.start, s.fits!]));
  const cur = step.kind === "examine" ? step.hole!.start : null;
  const chosen =
    searching && (step.kind === "place" || step.kind === "load")
      ? step.hole!.start
      : null;
  // Best / worst fit: the best candidate so far.
  let bestSoFar: number | null = null;
  if ((algo === "best" || algo === "worst") && step.kind === "examine") {
    const ok = looked.filter((s) => s.fits).map((s) => s.hole!);
    if (ok.length)
      bestSoFar = ok.reduce((a, h) =>
        algo === "best" ? (h.size < a.size ? h : a) : h.size > a.size ? h : a,
      ).start;
  }
  const OK = "#16a34a";
  const NO = "#dc2626";
  return (
    <div>
      <div
        className="flex flex-wrap items-end gap-x-1.5 gap-y-2"
        role="list"
        aria-label={L.freeList}
      >
        <span className="self-center pr-1 text-[12px] font-bold text-ink">
          {L.head}
        </span>
        {holes.length === 0 && (
          <span className="self-center text-[12px] text-ink-soft">
            {L.empty}
          </span>
        )}
        {holes.map((h, i) => {
          const m = mark.get(h.start);
          const isCur = cur === h.start;
          const isChosen = chosen === h.start;
          const border = isChosen
            ? "var(--ph1)"
            : isCur
              ? m
                ? OK
                : NO
              : "var(--hair)";
          const bg =
            m === undefined
              ? "var(--panel)"
              : m
                ? "rgba(22,163,74,0.12)"
                : "rgba(220,38,38,0.10)";
          const tag = isCur
            ? `▼ ${L.checking}`
            : isChosen
              ? `★ ${L.chosen}`
              : m === undefined
                ? ""
                : m
                  ? `✓ ${L.fits}`
                  : `✗ ${L.small}`;
          const tagColour = isChosen ? "var(--ph1)" : m ? OK : NO;
          return (
            <div
              key={h.start}
              className="flex items-end gap-1.5"
              role="listitem"
            >
              {i > 0 && <span className="pb-2 text-ink-soft">→</span>}
              <div className="flex flex-col items-center">
                <span
                  className="h-4 text-[11px] font-semibold leading-4"
                  style={{ color: tagColour }}
                >
                  {tag}
                </span>
                <div
                  className="min-w-[78px] rounded px-2 py-0.5 text-center"
                  style={{
                    border: `${isCur || isChosen ? 2.5 : 1}px solid ${border}`,
                    background: bg,
                  }}
                >
                  <div className="text-[12.5px] font-bold tabular-nums text-ink">
                    {h.size} KB
                  </div>
                  <div className="text-[10.5px] tabular-nums text-ink-soft">
                    @{h.start}
                  </div>
                </div>
                <span
                  className="h-4 text-[10.5px] font-semibold leading-4"
                  style={{ color: "var(--ph2)" }}
                >
                  {bestSoFar === h.start
                    ? algo === "best"
                      ? L.best
                      : L.worst
                    : ""}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {step.size !== null && searching && (
        <div className="text-right text-[11px] text-ink-soft">
          {step.p} · {step.size} KB
        </div>
      )}
    </div>
  );
}

/** Relocation and limit registers: logical < limit?  then  physical = logical + base. */
function mmu(step: CtStep, _W: number, L: ContigDetailText, colour: string) {
  const regs = step.regs!;
  const c = step.check;
  const box = (top: string, sub: string, on: boolean) => (
    <div
      className="min-w-[92px] rounded-md px-2 py-1 text-center"
      style={{
        border: `${on ? 2.5 : 1}px solid ${on ? colour : "var(--hair)"}`,
        background: "var(--panel)",
      }}
    >
      <div className="text-[12.5px] font-bold tabular-nums text-ink">{top}</div>
      <div className="text-[11px] tabular-nums text-ink-soft">{sub}</div>
    </div>
  );
  const arrow = (label: string) => (
    <div className="flex flex-col items-center px-1 text-[10.5px] tabular-nums text-ink">
      <span className="h-4 leading-4">{label}</span>
      <span
        style={{ color: c ? colour : "var(--ink-soft)" }}
        className="text-[16px] leading-4"
      >
        →
      </span>
    </div>
  );
  return (
    <div>
      <div
        className="flex flex-wrap items-center gap-y-2"
        role="group"
        aria-label={L.mmu}
      >
        {box(L.cpu, step.p ?? "", !!c)}
        {arrow(c ? `${L.logical} ${c.logical}` : L.logical)}
        {box(
          `${L.limit} = ${regs.limit}`,
          c ? `${c.logical} < ${regs.limit} ?` : `0 … ${regs.limit - 1}`,
          true,
        )}
        {arrow(c ? L.yes : "")}
        {box(
          `${L.base} = ${regs.base}`,
          c ? `${c.logical} + ${regs.base}` : "+",
          true,
        )}
        {arrow(c ? `${L.physical} ${c.physical}` : L.physical)}
        {box(
          L.memory,
          c ? `@${c.physical}` : `${regs.base} … ${regs.base + regs.limit - 1}`,
          !!c,
        )}
      </div>
      <div className="mt-1 text-[11px]" style={{ color: "#dc2626" }}>
        {L.limit}: {L.no} → {L.trap}
      </div>
    </div>
  );
}

/** Memory before compaction started, and now, as two address bars. */
function compaction(
  before: CtStep["blocks"],
  step: CtStep,
  W: number,
  L: ContigDetailText,
  programs: Array<{ name: string }>,
) {
  const total = before.reduce((a, b) => Math.max(a, b.start + b.size), 0);
  const X = 70;
  const BW = W - X;
  const xOf = (a: number) => X + (a / total) * BW;
  const H = 96;
  const bar = (blocks: CtStep["blocks"], y: number) =>
    blocks.map((b) => {
      const x = xOf(b.start);
      const w = Math.max(1, xOf(b.start + b.size) - x);
      const on = b.owner !== null && b.owner === step.p;
      return (
        <g key={`${y}-${b.start}`}>
          <rect
            x={x}
            y={y}
            width={w}
            height={24}
            fill={programColour(programs, b.owner)}
            stroke={on ? "var(--ph1)" : "var(--hair)"}
            strokeWidth={on ? 2.4 : 0.8}
          />
          {w > 34 && (
            <text
              x={x + w / 2}
              y={y + 16}
              fontSize={10.5}
              fontWeight={600}
              textAnchor="middle"
              fill={
                b.owner === null || b.owner.startsWith("J")
                  ? "#1e2a4a"
                  : "#ffffff"
              }
            >
              {b.owner ?? `${b.size}`}
            </text>
          )}
        </g>
      );
    });
  const mv = step.move;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label={L.compaction}
    >
      <text x={0} y={26} fontSize={11} fill="var(--ink-soft)">
        {L.before}
      </text>
      {bar(before, 10)}
      <text x={0} y={80} fontSize={11} fill="var(--ink-soft)">
        {L.now}
      </text>
      {bar(step.blocks, 64)}
      {mv && (
        <path
          d={`M${xOf(mv.from + mv.size / 2)},${36} C${xOf(mv.from + mv.size / 2)},${52} ${xOf(mv.to + mv.size / 2)},${48} ${xOf(mv.to + mv.size / 2)},${62}`}
          fill="none"
          stroke="var(--ph1)"
          strokeWidth={2}
          markerEnd="url(#ct-arrow3)"
        />
      )}
      <defs>
        <marker
          id="ct-arrow3"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M0,0 L10,5 L0,10 z" fill="var(--ph1)" />
        </marker>
      </defs>
    </svg>
  );
}
