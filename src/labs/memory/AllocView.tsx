import type { AllocStep, Block } from "@/simulations/memory/allocation";
import type { ProcessColorMap } from "@/visualizations/processes/processColors";

/** Memory as one bar, to scale: owned blocks in their colour, holes hatched; the search is outlined. */
export function AllocView({
  step,
  initial,
  colors,
  k,
}: {
  step: AllocStep | null;
  initial: Block[];
  colors: ProcessColorMap;
  k: (key: string, p?: Record<string, string | number>) => string;
}) {
  const blocks = step?.blocks ?? initial;
  const total = blocks.reduce((a, b) => Math.max(a, b.start + b.size), 0);
  const W = 1000;
  const x = (v: number) => (v / total) * W;
  const holes = blocks.filter((b) => b.owner === null);
  const freeTotal = step?.freeTotal ?? holes.reduce((a, b) => a + b.size, 0);
  const largest = step?.largestHole ?? Math.max(0, ...holes.map((b) => b.size));
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} 150`}
        className="w-full"
        role="img"
        aria-label="Memory map"
      >
        <defs>
          <pattern
            id="hole"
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
              stroke="var(--idle)"
              strokeWidth="2"
              opacity="0.5"
            />
          </pattern>
        </defs>
        {blocks.map((b) => {
          const isHole = b.owner === null;
          const examined = step?.examined.includes(b.start) && isHole;
          const candidate = step?.candidates.includes(b.start);
          const chosen = step?.chosen === b.start && !isHole;
          const sys = b.owner === "OS" || b.owner === "used";
          const fill = isHole
            ? "url(#hole)"
            : sys
              ? "var(--xbg)"
              : colors[b.owner!]?.fill;
          return (
            <g key={`${b.start}-${b.owner}`}>
              <rect
                x={x(b.start)}
                y={30}
                width={Math.max(x(b.size), 1)}
                height={60}
                fill={fill}
                stroke={
                  chosen
                    ? "var(--active)"
                    : candidate
                      ? "var(--success)"
                      : examined
                        ? "var(--ink)"
                        : "var(--hair)"
                }
                strokeWidth={chosen ? 3 : candidate || examined ? 2 : 1}
                strokeDasharray={candidate && !chosen ? "6 3" : undefined}
              />
              {b.used !== undefined && (
                <rect
                  x={x(b.start) + x(b.used)}
                  y={30}
                  width={x(b.size - b.used)}
                  height={60}
                  fill="var(--danger)"
                  opacity={0.18}
                />
              )}
              {x(b.size) > 34 && (
                <text
                  x={x(b.start) + x(b.size) / 2}
                  y={58}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={700}
                  fill={
                    isHole || sys
                      ? "var(--ink-soft)"
                      : (colors[b.owner!]?.text ?? "var(--ink)")
                  }
                >
                  {isHole
                    ? k("alloc.hole")
                    : sys
                      ? b.owner === "OS"
                        ? "OS"
                        : "·"
                      : b.owner}
                </text>
              )}
              {x(b.size) > 34 && (
                <text
                  x={x(b.start) + x(b.size) / 2}
                  y={76}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--ink-soft)"
                >
                  {b.used !== undefined ? `${b.used}/${b.size}` : b.size} KB
                </text>
              )}
              <text
                x={x(b.start) + 2}
                y={108}
                fontSize={9}
                fill="var(--ink-soft)"
              >
                {b.start}
              </text>
            </g>
          );
        })}
        <text
          x={W - 2}
          y={108}
          textAnchor="end"
          fontSize={9}
          fill="var(--ink-soft)"
        >
          {total}
        </text>
      </svg>
      <div className="mt-2 flex flex-wrap gap-5 text-[13px] text-ink">
        <span>
          {k("alloc.freeTotal")}: <b>{freeTotal} KB</b>
        </span>
        <span>
          {k("alloc.largest")}: <b>{largest} KB</b>
        </span>
        {(step?.internal ?? 0) > 0 && (
          <span>
            {k("alloc.internal")}:{" "}
            <b className="text-danger">{step!.internal} KB</b>
          </span>
        )}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-soft">{k("alloc.legend")}</p>
    </div>
  );
}
