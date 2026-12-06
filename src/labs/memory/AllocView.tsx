import { useEffect, useState } from "react";
import type { AllocStep, Block } from "@/simulations/memory/allocation";
import type { ProcessColorMap } from "@/visualizations/processes/processColors";

type K = (key: string, p?: Record<string, string | number>) => string;

/**
 * Contiguous allocation, drawn as the allocator sees it: memory to scale with every block,
 * the free list linking the holes in address order, and a search pointer that walks the free
 * list hole by hole (first fit stops early, best/worst fit look at every hole, next fit starts
 * where it stopped last time). The chosen hole then receives the process; compaction slides
 * the blocks together.
 */
export function AllocView({
  step,
  prev,
  initial,
  colors,
  k,
}: {
  step: AllocStep | null;
  prev?: Block[];
  initial: Block[];
  colors: ProcessColorMap;
  k: K;
}) {
  const after = step?.blocks ?? initial;
  const total = after.reduce((a, b) => Math.max(a, b.start + b.size), 0);
  const W = 1000;
  const PADX = 10;
  const x = (v: number) => PADX + (v / total) * (W - 2 * PADX);
  const BAR_Y = 118;
  const BAR_H = 64;
  // Holes as they were before this step: that is the free list the search walked.
  const examined = step?.examined ?? [];
  const [probe, setProbe] = useState(examined.length);
  useEffect(() => {
    // Walk the search pointer through the examined holes, one every 450 ms.
    setProbe(0);
    if (!examined.length) return;
    let i = 0;
    const id = window.setInterval(() => {
      i++;
      setProbe(i);
      if (i >= examined.length) window.clearInterval(id);
    }, 450);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const searching = step?.kind === "alloc" || step?.kind === "fail";
  const done = probe >= examined.length;
  // While the pointer walks, memory is shown as it was before the request.
  const blocks = searching && !done && prev ? prev : after;
  const prevHoles = blocks.filter((b) => b.owner === null);
  const holeStarts = [
    ...new Set([...examined, ...prevHoles.map((b) => b.start)]),
  ].sort((a, b) => a - b);
  const holeAt = (start: number) =>
    blocks.find((b) => b.start === start) ?? null;
  const freeTotal =
    step?.freeTotal ?? prevHoles.reduce((a, b) => a + b.size, 0);
  const largest =
    step?.largestHole ?? Math.max(0, ...prevHoles.map((b) => b.size));
  const cur = searching
    ? examined[Math.min(probe, examined.length) - 1]
    : undefined;
  const fits = (start: number) => step?.candidates.includes(start);

  return (
    <div className="flex h-full flex-col">
      {step && (step.kind === "alloc" || step.kind === "fail") && (
        <div className="flex items-center gap-3 font-mono text-[13px]">
          <span
            className="border border-active bg-play/10 px-2 py-1 font-bold"
            style={{ color: colors[step.p!]?.text }}
          >
            {step.p}: {step.size} KB
          </span>
          <span className="text-ink-soft">
            {done
              ? step.kind === "fail"
                ? k("alloc.viz.failed")
                : k("alloc.viz.placed", { at: step.chosen ?? 0 })
              : k("alloc.viz.searching", {
                  n: Math.min(probe + 1, examined.length),
                  total: examined.length,
                })}
          </span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${W} 230`}
        className="mt-2 w-full"
        role="img"
        aria-label={k("alloc.viz.map")}
      >
        <defs>
          <pattern
            id="hole2"
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="8"
              stroke="var(--hair)"
              strokeWidth="2"
            />
          </pattern>
          <pattern
            id="intfrag"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="6"
              stroke="#dc2626"
              strokeWidth="1.5"
              opacity="0.5"
            />
          </pattern>
          <marker
            id="arr"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill="var(--ink-soft)" />
          </marker>
        </defs>
        {/* Free list: head → hole → hole … (address order) */}
        <text x={PADX} y={30} fontSize={11} fill="var(--ink-soft)">
          {k("alloc.viz.freeList")}
        </text>
        {holeStarts.map((s, i) => {
          const b = holeAt(s);
          if (!b) return null;
          const cx = x(b.start) + (x(b.start + b.size) - x(b.start)) / 2;
          const prevX =
            i === 0
              ? PADX + 70
              : (() => {
                  const pb = holeAt(holeStarts[i - 1]);
                  return pb
                    ? x(pb.start) + (x(pb.start + pb.size) - x(pb.start)) / 2
                    : PADX;
                })();
          return (
            <path
              key={s}
              d={`M${prevX},${i === 0 ? 26 : 70} C${prevX},${50} ${cx},${50} ${cx},${BAR_Y - 30}`}
              fill="none"
              stroke="var(--ink-soft)"
              strokeWidth={1.2}
              strokeDasharray="4 3"
              markerEnd="url(#arr)"
            />
          );
        })}
        {/* Blocks to scale */}
        {blocks.map((b) => {
          const bx = x(b.start);
          const bw = Math.max(1, x(b.start + b.size) - bx);
          const isHole = b.owner === null;
          const isOs = b.owner === "OS";
          const examinedNow =
            searching && examined.slice(0, probe).includes(b.start) && isHole;
          const chosenNow = done && step?.chosen === b.start;
          const fill = isHole
            ? "url(#hole2)"
            : isOs
              ? "var(--xbg)"
              : (colors[b.owner!]?.fill ?? "#c7ccd8");
          return (
            <g
              key={`${b.start}-${b.owner}`}
              style={{ transition: "transform 0.6s ease" }}
            >
              <rect
                x={bx}
                y={BAR_Y}
                width={bw}
                height={BAR_H}
                fill={fill}
                stroke={
                  chosenNow
                    ? "var(--play)"
                    : examinedNow
                      ? fits(b.start)
                        ? "#059669"
                        : "#dc2626"
                      : "var(--hair)"
                }
                strokeWidth={chosenNow || examinedNow ? 2.5 : 1}
              />
              {b.used !== undefined && b.used < b.size && (
                <rect
                  x={x(b.start + b.used)}
                  y={BAR_Y}
                  width={x(b.start + b.size) - x(b.start + b.used)}
                  height={BAR_H}
                  fill="url(#intfrag)"
                />
              )}
              {bw > 34 && (
                <text
                  x={bx + bw / 2}
                  y={BAR_Y + BAR_H / 2 - 2}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill={
                    isHole
                      ? "var(--ink-soft)"
                      : (colors[b.owner!]?.text ?? "var(--ink)")
                  }
                >
                  {isHole ? k("alloc.hole") : b.owner}
                </text>
              )}
              {bw > 34 && (
                <text
                  x={bx + bw / 2}
                  y={BAR_Y + BAR_H / 2 + 14}
                  textAnchor="middle"
                  fontSize={10.5}
                  fill="var(--ink-soft)"
                >
                  {b.size} KB
                </text>
              )}
              {examinedNow && (
                <text
                  x={bx + bw / 2}
                  y={BAR_Y - 8}
                  textAnchor="middle"
                  fontSize={14}
                  fontWeight={700}
                  fill={fits(b.start) ? "#059669" : "#dc2626"}
                >
                  {fits(b.start) ? "✓" : "✗"}
                </text>
              )}
            </g>
          );
        })}
        {/* The search pointer */}
        {cur !== undefined &&
          !done &&
          (() => {
            const b = holeAt(cur);
            if (!b) return null;
            const cx = x(b.start) + (x(b.start + b.size) - x(b.start)) / 2;
            return (
              <g
                style={{
                  transition: "transform 0.4s ease",
                  transform: `translateX(${cx}px)`,
                }}
              >
                <path
                  d={`M0,${BAR_Y + BAR_H + 6} l-7,12 h14 z`}
                  fill="var(--play)"
                />
                <text
                  x={0}
                  y={BAR_Y + BAR_H + 32}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="var(--play)"
                >
                  {k("alloc.viz.pointer")}
                </text>
              </g>
            );
          })()}
        {/* Address axis */}
        {blocks.map((b) => (
          <text
            key={`a${b.start}`}
            x={x(b.start)}
            y={BAR_Y + BAR_H + 50}
            fontSize={9.5}
            fill="var(--ink-soft)"
            textAnchor="middle"
          >
            {b.start}
          </text>
        ))}
        <text
          x={x(total)}
          y={BAR_Y + BAR_H + 50}
          fontSize={9.5}
          fill="var(--ink-soft)"
          textAnchor="end"
        >
          {total} KB
        </text>
      </svg>
      <div className="mt-2 flex flex-wrap gap-6 text-[12px] text-ink">
        <span>
          {k("alloc.freeTotal")}: <b className="font-mono">{freeTotal} KB</b>
        </span>
        <span>
          {k("alloc.largest")}: <b className="font-mono">{largest} KB</b>
        </span>
        {step?.internal ? (
          <span>
            {k("alloc.internal")}:{" "}
            <b className="font-mono">{step.internal} KB</b>
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-ink-soft">
        {k("alloc.viz.legend")}
      </p>
    </div>
  );
}
