import type { PState, Proc } from '@/simulations/process/engine';

type Box = { id: PState; x: number; y: number };

// Laid out for a narrow inset (about 470 × 130 px) with text at real size.
const BW = 96;
const BH = 42;
const FIVE: Box[] = [
  { id: 'new', x: 4, y: 4 },
  { id: 'ready', x: 124, y: 4 },
  { id: 'running', x: 244, y: 4 },
  { id: 'terminated', x: 364, y: 4 },
  { id: 'waiting', x: 184, y: 76 },
];
const SEVEN: Box[] = [...FIVE, { id: 'ready-suspended', x: 64, y: 148 }, { id: 'waiting-suspended', x: 304, y: 148 }];
const EDGES: Array<[PState, PState]> = [
  ['new', 'ready'],
  ['ready', 'running'],
  ['running', 'ready'],
  ['running', 'waiting'],
  ['waiting', 'ready'],
  ['running', 'terminated'],
  ['waiting', 'waiting-suspended'],
  ['waiting-suspended', 'ready-suspended'],
  ['ready-suspended', 'ready'],
  ['ready', 'ready-suspended'],
  ['waiting-suspended', 'waiting'],
];

/**
 * The five- (or seven-) state model with every process drawn in the state it is in now; the arrow of
 * this step's transition is lit. A Linux zombie sits in the Exit box (EXIT_ZOMBIE).
 */
export function ProcStates({ procs, transition, seven, label, colorOf }: { procs: Proc[]; transition?: [PState, PState]; seven: boolean; label: (s: PState) => string; colorOf: (pid: number) => string }) {
  const boxes = seven ? SEVEN : FIVE;
  const norm = (s: PState): PState => (s === 'zombie' ? 'terminated' : s);
  const boxOf = (s: PState) => boxes.find((b) => b.id === norm(s));
  const lit = transition ? [norm(transition[0]), norm(transition[1])] : null;
  const height = (seven ? 148 : 76) + BH + 4;
  const c = (b: Box) => ({ x: b.x + BW / 2, y: b.y + BH / 2 });
  const edgePoint = (b: Box, to: { x: number; y: number }) => {
    const o = c(b);
    const dx = to.x - o.x;
    const dy = to.y - o.y;
    const s = Math.min(Math.abs(BW / 2 / (dx || 1e-9)), Math.abs(BH / 2 / (dy || 1e-9)));
    return { x: o.x + dx * s, y: o.y + dy * s };
  };
  return (
    <svg viewBox={`0 0 464 ${height}`} className="w-full" style={{ maxHeight: height }} role="img" aria-label="Process state diagram">
      <defs>
        {(['off', 'on'] as const).map((k) => (
          <marker key={k} id={`ps-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0 L10 5 L0 10 Z" fill={k === 'on' ? 'var(--active)' : 'var(--ink-soft)'} />
          </marker>
        ))}
      </defs>
      {EDGES.filter(([a, b]) => boxOf(a) && boxOf(b)).map(([a, b]) => {
        const A = boxOf(a)!;
        const B = boxOf(b)!;
        const on = !!lit && lit[0] === a && lit[1] === b;
        const back = EDGES.some(([x, y]) => x === b && y === a);
        const off = back ? (a < b ? -5 : 5) : 0;
        const p1 = edgePoint(A, c(B));
        const p2 = edgePoint(B, c(A));
        const vertical = Math.abs(p2.x - p1.x) < Math.abs(p2.y - p1.y);
        return (
          <line
            key={`${a}-${b}`}
            x1={p1.x + (vertical ? off : 0)}
            y1={p1.y + (vertical ? 0 : off)}
            x2={p2.x + (vertical ? off : 0)}
            y2={p2.y + (vertical ? 0 : off)}
            stroke={on ? 'var(--active)' : 'var(--ink-soft)'}
            strokeWidth={on ? 2.6 : 1}
            opacity={on ? 1 : 0.55}
            markerEnd={`url(#ps-${on ? 'on' : 'off'})`}
          />
        );
      })}
      {boxes.map((b) => {
        const inside = procs.filter((p) => norm(p.state) === b.id);
        const on = !!lit && (lit[0] === b.id || lit[1] === b.id);
        return (
          <g key={b.id} transform={`translate(${b.x} ${b.y})`}>
            <rect width={BW} height={BH} rx={6} fill="var(--panel)" stroke={on ? 'var(--active)' : 'var(--hair)'} strokeWidth={on ? 2 : 1} />
            <text x={BW / 2} y={14} textAnchor="middle" fontSize={11.5} fontWeight={700} fill="var(--ink)">
              {label(b.id)}
            </text>
            {inside.slice(0, 3).map((p, i) => (
              <g key={p.pid} transform={`translate(${4 + i * 30} 21)`}>
                <rect width={28} height={16} rx={3} fill={colorOf(p.pid)} />
                <text x={14} y={12} textAnchor="middle" fontSize={10} fontWeight={700} fill="#ffffff">
                  {p.pid}
                </text>
              </g>
            ))}
            {inside.length > 3 && (
              <text x={BW - 4} y={33} textAnchor="end" fontSize={10} fill="var(--ink-soft)">
                +{inside.length - 3}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
