import { AnimatePresence, motion } from 'framer-motion';
import type { RagStep } from '@/simulations/deadlock/rag';

const EASE = [0.65, 0, 0.35, 1] as const;
const FADE = { transition: 'stroke 0.4s, stroke-width 0.4s, opacity 0.4s' };

/** Resource-allocation graph: processes (circles), resources (boxes, one dot per instance). */
export function RagView({ step, setup }: { step: RagStep | null; setup: { processes: string[]; resources: Array<{ id: string; instances: number }> } }) {
  const procs = setup.processes;
  const res = setup.resources;
  const W = 640;
  const H = 340;
  const px = (i: number) => (W / (procs.length + 1)) * (i + 1);
  const rx = (i: number) => (W / (res.length + 1)) * (i + 1);
  const PY = 70;
  const RY = 250;
  const state = step?.state;
  const cycle = new Set(step?.cycle ?? []);
  const dead = new Set(step?.deadlocked ?? []);
  const dot = (ri: number, k: number, n: number) => ({ x: rx(ri) - ((n - 1) * 18) / 2 + k * 18, y: RY });

  const edges: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; kind: 'req' | 'asg'; hot: boolean }> = [];
  if (state) {
    res.forEach((r, ri) => {
      let k = 0;
      for (const [p, n] of Object.entries(state.held[r.id] ?? {}))
        for (let c = 0; c < n; c++) {
          const d = dot(ri, k++, r.instances);
          const pi = procs.indexOf(p);
          edges.push({ id: `asg-${r.id}-${p}-${c}`, x1: d.x, y1: d.y - 8, x2: px(pi), y2: PY + 24, kind: 'asg', hot: cycle.has(p) && state.waiting.some((w) => w.r === r.id && cycle.has(w.p)) });
        }
    });
    state.waiting.forEach((w) => {
      const pi = procs.indexOf(w.p);
      const ri = res.findIndex((r) => r.id === w.r);
      edges.push({ id: `req-${w.p}-${w.r}`, x1: px(pi), y1: PY + 24, x2: rx(ri), y2: RY - 22, kind: 'req', hot: cycle.has(w.p) });
    });
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label="Resource-allocation graph">
      <defs>
        {(['n', 'h'] as const).map((k) => (
          <marker key={k} id={`rag-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 Z" fill={k === 'h' ? 'var(--danger)' : 'var(--ink-soft)'} />
          </marker>
        ))}
      </defs>
      {/* Each edge keeps its identity between steps: new ones draw in, removed ones fade out. */}
      <AnimatePresence initial={false}>
        {edges.map((e) => (
          <motion.line
            key={e.id}
            x1={e.x1}
            y1={e.y1}
            initial={{ x2: e.x1, y2: e.y1, opacity: 0 }}
            animate={{ x2: e.x2, y2: e.y2, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: EASE }}
            style={{ stroke: e.hot ? 'var(--danger)' : 'var(--ink-soft)', strokeWidth: e.hot ? 2.4 : 1.5, ...FADE }}
            strokeDasharray={e.kind === 'req' ? '6 4' : undefined}
            markerEnd={`url(#rag-${e.hot ? 'h' : 'n'})`}
          />
        ))}
      </AnimatePresence>
      {procs.map((p, i) => {
        const done = state?.finished.includes(p);
        return (
          <g key={p} style={{ opacity: done ? 0.4 : 1, ...FADE }}>
            <circle cx={px(i)} cy={PY} r={24} fill="var(--panel)" style={{ stroke: dead.has(p) ? 'var(--danger)' : 'var(--play)', strokeWidth: dead.has(p) ? 3 : 2, ...FADE }} />
            <text x={px(i)} y={PY + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill="var(--ink)">
              {p}
            </text>
          </g>
        );
      })}
      {res.map((r, ri) => (
        <g key={r.id}>
          <rect x={rx(ri) - Math.max(34, r.instances * 11)} y={RY - 22} width={Math.max(68, r.instances * 22)} height={44} rx={4} fill="var(--panel)" stroke="var(--ink)" strokeWidth={1.6} />
          {Array.from({ length: r.instances }, (_, k) => {
            const d = dot(ri, k, r.instances);
            return <circle key={k} cx={d.x} cy={d.y} r={5} fill="var(--ink)" />;
          })}
          <text x={rx(ri)} y={RY + 40} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--ink)">
            {r.id}
          </text>
        </g>
      ))}
    </svg>
  );
}
