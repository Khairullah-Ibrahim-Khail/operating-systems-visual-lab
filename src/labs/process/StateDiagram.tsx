import type { PState, Proc } from '@/simulations/process/engine';
import type { ProcessColorMap } from '@/visualizations/processes/processColors';

type Box = { id: PState; c: number; r: number };

const FIVE: Box[] = [
  { id: 'new', c: 0, r: 0 },
  { id: 'ready', c: 1, r: 0 },
  { id: 'running', c: 2, r: 0 },
  { id: 'terminated', c: 3, r: 0 },
  { id: 'waiting', c: 1.5, r: 1 },
];
const SEVEN: Box[] = [...FIVE, { id: 'ready-suspended', c: 0.5, r: 2 }, { id: 'waiting-suspended', c: 2.5, r: 2 }];

const EDGES: Array<[PState, PState]> = [
  ['new', 'ready'],
  ['ready', 'running'],
  ['running', 'ready'],
  ['running', 'waiting'],
  ['waiting', 'ready'],
  ['running', 'terminated'],
  ['running', 'zombie'],
  ['waiting', 'waiting-suspended'],
  ['waiting-suspended', 'ready-suspended'],
  ['ready-suspended', 'ready'],
  ['ready', 'ready-suspended'],
  ['waiting-suspended', 'waiting'],
];

const BW = 150;
const BH = 64;
const GX = 40;
const GY = 46;

/** State diagram with every process placed in its current state; the current transition is lit. */
export function StateDiagram({ procs, transition, seven, label, colors, zombieAsExit }: {
  procs: Proc[];
  transition?: [PState, PState];
  seven: boolean;
  label: (s: PState) => string;
  colors: ProcessColorMap;
  /** POSIX: the Exit box is the zombie state (EXIT_ZOMBIE). */
  zombieAsExit: boolean;
}) {
  const boxes = seven ? SEVEN : FIVE;
  const X = (c: number) => 20 + c * (BW + GX);
  const Y = (r: number) => 14 + r * (BH + GY);
  const rows = seven ? 3 : 2;
  const width = 20 + 4 * (BW + GX) - GX + 20;
  const height = 14 + rows * (BH + GY) - GY + 14;
  const norm = (s: PState): PState => (zombieAsExit && s === 'zombie' ? 'terminated' : s);
  const boxOf = (s: PState) => boxes.find((b) => b.id === norm(s));
  const lit = transition ? [norm(transition[0]), norm(transition[1])] : null;
  const centre = (b: Box) => ({ x: X(b.c) + BW / 2, y: Y(b.r) + BH / 2 });

  /** Point where the segment from a box centre towards p leaves the box. */
  const exitPoint = (b: Box, toward: { x: number; y: number }) => {
    const c = centre(b);
    const dx = toward.x - c.x;
    const dy = toward.y - c.y;
    const s = Math.min(Math.abs(BW / 2 / (dx || 1e-9)), Math.abs(BH / 2 / (dy || 1e-9)));
    return { x: c.x + dx * s, y: c.y + dy * s };
  };

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" role="img" aria-label="Process state diagram">
      <defs>
        {(['off', 'on'] as const).map((k) => (
          <marker key={k} id={`sd-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 Z" fill={k === 'on' ? 'var(--active)' : 'var(--ink-soft)'} />
          </marker>
        ))}
      </defs>
      {EDGES.filter(([a, b]) => boxOf(a) && boxOf(b) && norm(a) !== norm(b)).map(([a, b]) => {
        const A = boxOf(a)!;
        const B = boxOf(b)!;
        const on = lit && lit[0] === norm(a) && lit[1] === norm(b);
        // Offset the two directions of a pair (running⇄ready) so both arrows are visible.
        const back = EDGES.some(([x, y]) => norm(x) === norm(b) && norm(y) === norm(a));
        const off = back ? (norm(a) < norm(b) ? -7 : 7) : 0;
        const p1 = exitPoint(A, centre(B));
        const p2 = exitPoint(B, centre(A));
        const vertical = Math.abs(p2.x - p1.x) < Math.abs(p2.y - p1.y);
        const o = vertical ? { x: off, y: 0 } : { x: 0, y: off };
        return (
          <line
            key={`${a}-${b}`}
            x1={p1.x + o.x}
            y1={p1.y + o.y}
            x2={p2.x + o.x}
            y2={p2.y + o.y}
            stroke={on ? 'var(--active)' : 'var(--ink-soft)'}
            strokeWidth={on ? 2.6 : 1.2}
            markerEnd={`url(#sd-${on ? 'on' : 'off'})`}
            opacity={on ? 1 : 0.6}
          />
        );
      })}
      {boxes.map((b) => {
        const inside = procs.filter((p) => norm(p.state) === b.id);
        const on = lit && (lit[0] === b.id || lit[1] === b.id);
        return (
          <g key={b.id} transform={`translate(${X(b.c)} ${Y(b.r)})`}>
            <rect width={BW} height={BH} rx={8} fill="var(--panel)" stroke={on ? 'var(--active)' : 'var(--hair)'} strokeWidth={on ? 2 : 1.2} />
            <text x={BW / 2} y={17} textAnchor="middle" fontSize={11.5} fontWeight={700} fill="var(--ink)">
              {label(b.id)}
            </text>
            {inside.map((p, i) => (
              <g key={p.pid} transform={`translate(${10 + (i % 3) * 45} ${26 + Math.floor(i / 3) * 18})`}>
                <rect width={40} height={15} rx={3} fill={colors[String(p.pid)]?.fill ?? 'var(--xbg)'} />
                <text x={20} y={11} textAnchor="middle" fontSize={10} fontWeight={700} fill={colors[String(p.pid)]?.text ?? 'var(--ink)'}>
                  {p.pid}
                </text>
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
