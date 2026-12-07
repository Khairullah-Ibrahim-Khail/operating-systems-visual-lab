import { motion } from "framer-motion";
import type { Proc } from "@/simulations/process/engine";

const W = 132;
const H = 50;
const GX = 22;
const GY = 34;

/** Lays the tree out: depth → row, leaves left to right → column. */
function layout(procs: Proc[]) {
  const ids = new Set(procs.map((p) => p.pid));
  const kids = new Map<number, Proc[]>();
  const roots: Proc[] = [];
  for (const p of procs) {
    if (ids.has(p.ppid) && p.ppid !== p.pid)
      kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p]);
    else roots.push(p);
  }
  const pos = new Map<number, { x: number; y: number }>();
  let col = 0;
  const place = (p: Proc, depth: number): number => {
    const ch = (kids.get(p.pid) ?? []).sort((a, b) => a.born - b.born);
    let x: number;
    if (!ch.length) x = col++;
    else {
      const xs = ch.map((c) => place(c, depth + 1));
      x = (xs[0] + xs[xs.length - 1]) / 2;
    }
    pos.set(p.pid, { x, y: depth });
    return x;
  };
  roots.sort((a, b) => a.born - b.born).forEach((r) => place(r, 0));
  return {
    pos,
    cols: Math.max(1, col),
    depth: Math.max(0, ...[...pos.values()].map((v) => v.y)) + 1,
  };
}

const STATE_STYLE: Record<
  string,
  { stroke: string; fill: string; dash?: string }
> = {
  running: {
    stroke: "var(--play)",
    fill: "color-mix(in srgb, var(--play) 14%, var(--panel))",
  },
  ready: { stroke: "var(--success)", fill: "var(--panel)" },
  new: { stroke: "var(--ink-soft)", fill: "var(--panel)", dash: "4 3" },
  waiting: { stroke: "#d97706", fill: "var(--panel)" },
  "ready-suspended": { stroke: "#7c3aed", fill: "var(--panel)", dash: "5 3" },
  "waiting-suspended": { stroke: "#7c3aed", fill: "var(--panel)", dash: "5 3" },
  zombie: { stroke: "var(--ink-soft)", fill: "var(--xbg)", dash: "3 3" },
  terminated: { stroke: "var(--ink-soft)", fill: "var(--xbg)", dash: "3 3" },
};

/** Process hierarchy: who created whom. Moves (re-parenting) and new children animate. */
export function ProcessTree({
  procs,
  actor,
  stateLabel,
  onPick,
  picked,
  staleParent,
  dur = 0.6,
}: {
  /** Seconds one movement takes (follows the playback speed). */
  dur?: number;
  procs: Proc[];
  actor: number | null;
  stateLabel: (p: Proc) => string;
  onPick: (pid: number) => void;
  picked: number | null;
  staleParent: (pid: number) => string;
}) {
  const { pos, cols, depth } = layout(procs);
  const width = cols * (W + GX) + GX;
  const height = depth * (H + GY) + GY;
  const X = (c: number) => GX + c * (W + GX);
  const Y = (r: number) => GY / 2 + r * (H + GY);
  const byPid = new Map(procs.map((p) => [p.pid, p]));

  return (
    <svg
      viewBox={`0 0 ${Math.max(width, 420)} ${height}`}
      className="h-full w-full"
      role="img"
      aria-label="Process tree"
    >
      {procs.map((p) => {
        const a = pos.get(p.pid)!;
        const parent = byPid.get(p.ppid);
        if (!parent) return null;
        const b = pos.get(parent.pid)!;
        return (
          <motion.path
            key={`e${p.pid}`}
            initial={false}
            animate={{
              d: `M${X(b.x) + W / 2} ${Y(b.y) + H} V${Y(a.y) - GY / 2} H${X(a.x) + W / 2} V${Y(a.y)}`,
            }}
            transition={{ duration: dur }}
            fill="none"
            stroke="var(--ink-soft)"
            strokeWidth={1.4}
          />
        );
      })}
      {procs.map((p) => {
        const a = pos.get(p.pid)!;
        const st = STATE_STYLE[p.state];
        const isActor = p.pid === actor;
        const orphanOfExited = !byPid.has(p.ppid) && p.ppid > 4;
        return (
          <motion.g
            key={p.pid}
            initial={false}
            animate={{ x: X(a.x), y: Y(a.y) }}
            transition={{ duration: dur }}
            onClick={() => onPick(p.pid)}
            style={{ cursor: "pointer" }}
          >
            <rect
              width={W}
              height={H}
              rx={6}
              fill={st.fill}
              stroke={isActor || picked === p.pid ? "var(--active)" : st.stroke}
              strokeWidth={isActor ? 2.6 : 1.6}
              strokeDasharray={st.dash}
            />
            <text
              x={10}
              y={19}
              fontSize={13}
              fontWeight={700}
              fill="var(--ink)"
            >
              {p.pid}
              <tspan dx={6} fontWeight={500} fill="var(--ink-soft)">
                {p.image}
                {p.state === "zombie" ? " <defunct>" : ""}
              </tspan>
            </text>
            <text x={10} y={38} fontSize={10.5} fill={st.stroke}>
              {stateLabel(p)}
            </text>
            {orphanOfExited && (
              <text
                x={W / 2}
                y={-6}
                textAnchor="middle"
                fontSize={10}
                fill="var(--ink-soft)"
              >
                {staleParent(p.ppid)}
              </text>
            )}
          </motion.g>
        );
      })}
    </svg>
  );
}
