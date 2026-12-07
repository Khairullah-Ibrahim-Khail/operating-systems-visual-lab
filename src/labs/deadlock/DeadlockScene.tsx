import { AnimatePresence, motion, type Transition } from 'framer-motion';
import type { RagSetup, RagStep } from '@/simulations/deadlock/rag';

/**
 * Deadlock machine: process control blocks on the left, the kernel's resource table in the
 * middle (every instance, and a wait queue per resource), the resource-allocation graph and the
 * wait-for graph on the right, and the four necessary conditions checked live underneath.
 * Each resource instance is one object: it travels from its resource to the process that gets
 * it and back when it is released, preempted or freed by an abort.
 */
export interface DeadlockSceneLabels {
  processes: string;
  table: string;
  rag: string;
  wfg: string;
  holds: string;
  waitsFor: string;
  queue: string;
  free: string;
  state: { running: string; waiting: string; finished: string; aborted: string };
  cond: { title: string; me: string; hw: string; np: string; cw: string };
  yes: string;
  no: string;
  broken: string;
  verdict: { deadlock: string; cycle: string; none: string };
  allocKey: string;
  reqKey: string;
}

type Owners = Record<string, Array<string | null>>;

/** Gives every resource instance a stable identity across steps, so it can move smoothly. */
export function instanceTimeline(setup: RagSetup, steps: RagStep[]): Owners[] {
  let cur: Owners = Object.fromEntries(setup.resources.map((r) => [r.id, Array<string | null>(r.instances).fill(null)]));
  const first = cur;
  const out: Owners[] = [first];
  for (const st of steps) {
    const next: Owners = {};
    for (const r of setup.resources) {
      const want: Record<string, number> = { ...(st.state.held[r.id] ?? {}) };
      const slots = cur[r.id].map((o) => (o && (want[o] ?? 0) > 0 ? (want[o]--, o) : null));
      for (const [p, n] of Object.entries(want))
        for (let c = 0; c < n; c++) {
          const i = slots.indexOf(null);
          if (i >= 0) slots[i] = p;
        }
      next[r.id] = slots;
    }
    out.push(next);
    cur = next;
  }
  return out;
}

const W = 1000;
const H = 610;
const RES_COLOR = ['#2563eb', '#059669', '#d97706', '#7c3aed'];
const RED = '#dc2626';
const EASE = [0.65, 0, 0.35, 1] as const;

export function DeadlockScene({ setup, steps, idx, labels, tr }: { setup: RagSetup; steps: RagStep[]; idx: number; owners: Owners; labels: DeadlockSceneLabels; tr: Transition }) {
  const step = idx >= 0 ? steps[idx] : null;
  const st = step?.state;
  const procs = setup.processes;
  const res = setup.resources;
  const cycle = new Set(step?.cycle ?? []);
  const dead = new Set(step?.deadlocked ?? []);
  const waiting = st?.waiting ?? [];
  const finished = new Set(st?.finished ?? []);
  const color = (r: string) => RES_COLOR[res.findIndex((x) => x.id === r) % RES_COLOR.length];

  // ---- Layout ----
  const G = { x: 16, y: 34, w: 600, h: 450 };
  const Wz = { x: 636, y: 34, w: 348, h: 450 };
  const C = { x: 16, y: 504, w: 968, h: 94 };

  // ---- Graph geometry ----
  const ragTop = { y0: G.y + 60, y1: G.y + 400 };
  const gpx = (i: number) => G.x + (G.w / (procs.length + 1)) * (i + 1);
  const grx = (j: number) => G.x + (G.w / (res.length + 1)) * (j + 1);
  const ragEdges: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; req: boolean; hot: boolean }> = [];
  if (st) {
    res.forEach((r, j) =>
      Object.entries(st.held[r.id] ?? {}).forEach(([p, n]) => {
        for (let c = 0; c < n; c++) ragEdges.push({ id: `a-${r.id}-${p}-${c}`, x1: grx(j) + (c - (n - 1) / 2) * 10, y1: ragTop.y1 - 60, x2: gpx(procs.indexOf(p)), y2: ragTop.y0 + 34, req: false, hot: cycle.has(p) && waiting.some((w) => w.r === r.id && cycle.has(w.p)) });
      }),
    );
    waiting.forEach((w) => ragEdges.push({ id: `q-${w.p}-${w.r}`, x1: gpx(procs.indexOf(w.p)), y1: ragTop.y0 + 34, x2: grx(res.findIndex((x) => x.id === w.r)), y2: ragTop.y1 - 78, req: true, hot: cycle.has(w.p) }));
  }
  // Wait-for graph: Pi → Pj when Pi waits for a resource Pj holds.
  const wfgC = { x: Wz.x + Wz.w / 2, y: Wz.y + 210, r: 105 };
  const wpos = (i: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / procs.length;
    return { x: wfgC.x + wfgC.r * Math.cos(a), y: wfgC.y + wfgC.r * Math.sin(a) };
  };
  const wfg: Array<{ id: string; a: number; b: number; hot: boolean }> = [];
  waiting.forEach((w) =>
    Object.entries(st?.held[w.r] ?? {}).forEach(([q, n]) => {
      if (n > 0 && q !== w.p) wfg.push({ id: `${w.p}-${q}`, a: procs.indexOf(w.p), b: procs.indexOf(q), hot: cycle.has(w.p) && cycle.has(q) });
    }),
  );
  const shorten = (a: { x: number; y: number }, b: { x: number; y: number }, d: number) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: b.x - ((b.x - a.x) / len) * d, y: b.y - ((b.y - a.y) / len) * d };
  };

  // ---- Necessary conditions ----
  const anyHeld = res.some((r) => Object.keys(st?.held[r.id] ?? {}).length > 0);
  const holdWait = procs.some((p) => res.some((r) => (st?.held[r.id]?.[p] ?? 0) > 0) && waiting.some((w) => w.p === p));
  const preemptNow = step?.kind === 'preempt';
  const conds = [
    { label: labels.cond.me, on: anyHeld, text: anyHeld ? labels.yes : labels.no },
    { label: labels.cond.hw, on: holdWait, text: holdWait ? labels.yes : labels.no },
    { label: labels.cond.np, on: !preemptNow, text: preemptNow ? labels.broken : labels.yes },
    { label: labels.cond.cw, on: cycle.size > 0, text: cycle.size > 0 ? labels.yes : labels.no },
  ];
  // The circular wait written out: P → R (requested) → holder → … back to the start.
  const cyclePath = (() => {
    const start = [...dead][0];
    if (!start) return '';
    const out = [start];
    let p = start;
    for (let n = 0; n < 8; n++) {
      const w = waiting.find((x) => x.p === p);
      if (!w) return '';
      const q = Object.keys(st?.held[w.r] ?? {}).find((x) => x !== p);
      if (!q) return '';
      out.push(w.r, q);
      if (q === start) return out.join(' → ');
      p = q;
    }
    return '';
  })();
  const verdict = dead.size ? `${labels.verdict.deadlock}${cyclePath ? `: ${cyclePath}` : ''}` : cycle.size ? labels.verdict.cycle : labels.verdict.none;

  const frame = (z: { x: number; y: number; w: number; h: number }, title: string, danger = false) => (
    <g>
      <motion.rect x={z.x} y={z.y} width={z.w} height={z.h} fill="var(--panel)" strokeWidth={danger ? 2.4 : 1.4} animate={{ stroke: danger ? RED : '#94a3b8' }} transition={tr} />
      <text x={z.x + 12} y={z.y + 21} fontSize={13} fontWeight={700} letterSpacing="0.08em" fill="var(--ink-soft)">
        {title.toUpperCase()}
      </text>
    </g>
  );

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={labels.table}>
      <defs>
        {(['n', 'h'] as const).map((k) => (
          <marker key={k} id={`dl-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 Z" fill={k === 'h' ? RED : '#64748b'} />
          </marker>
        ))}
      </defs>
      {frame(G, labels.rag, cycle.size > 0)}
      {frame(Wz, labels.wfg, cycle.size > 0)}
      {frame(C, labels.cond.title, dead.size > 0)}

      {/* Resource-allocation graph */}
      <AnimatePresence initial={false}>
        {ragEdges.map((e) => (
          <motion.line key={e.id} x1={e.x1} y1={e.y1} initial={{ x2: e.x1, y2: e.y1, opacity: 0 }} animate={{ x2: e.x2, y2: e.y2, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} stroke={e.hot ? RED : '#64748b'} strokeWidth={e.hot ? 2.4 : 1.5} strokeDasharray={e.req ? '6 4' : undefined} markerEnd={`url(#dl-${e.hot ? 'h' : 'n'})`} />
        ))}
      </AnimatePresence>
      {procs.map((p, i) => (
        <g key={p}>
          <motion.circle cx={gpx(i)} cy={ragTop.y0 + 14} r={20} fill="var(--panel)" strokeWidth={dead.has(p) ? 3 : 1.8} animate={{ stroke: dead.has(p) ? RED : '#2563eb', opacity: finished.has(p) ? 0.35 : 1 }} transition={tr} />
          <text x={gpx(i)} y={ragTop.y0 + 19} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--ink)">
            {p}
          </text>
        </g>
      ))}
      {res.map((r, j) => (
        <g key={r.id}>
          <rect x={grx(j) - Math.max(26, r.instances * 9)} y={ragTop.y1 - 78} width={Math.max(52, r.instances * 18)} height={34} rx={3} fill="var(--panel)" stroke={color(r.id)} strokeWidth={1.8} />
          {Array.from({ length: r.instances }, (_, k) => (
            <circle key={k} cx={grx(j) + (k - (r.instances - 1) / 2) * 12} cy={ragTop.y1 - 61} r={4} fill={color(r.id)} />
          ))}
          <text x={grx(j)} y={ragTop.y1 - 26} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="var(--ink)">
            {r.id}
          </text>
        </g>
      ))}

      {/* Wait-for graph */}
      <text x={G.x + 14} y={G.y + G.h - 30} fontSize={12} fill="var(--ink)">
        ━━▶ {labels.allocKey}
      </text>
      <text x={G.x + 14} y={G.y + G.h - 12} fontSize={12} fill="#d97706">
        ╍╍▶ {labels.reqKey}
      </text>
      <AnimatePresence initial={false}>
        {wfg.map((e) => {
          // Two opposite edges are drawn side by side, so both arrows are visible.
          const pa = wpos(e.a);
          const pb = wpos(e.b);
          const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
          const off = { x: (-(pb.y - pa.y) / len) * 6, y: ((pb.x - pa.x) / len) * 6 };
          const a = { x: pa.x + off.x, y: pa.y + off.y };
          const b = shorten(a, { x: pb.x + off.x, y: pb.y + off.y }, 22);
          return <motion.line key={e.id} x1={a.x} y1={a.y} initial={{ x2: a.x, y2: a.y, opacity: 0 }} animate={{ x2: b.x, y2: b.y, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} stroke={e.hot ? RED : '#64748b'} strokeWidth={e.hot ? 2.4 : 1.5} markerEnd={`url(#dl-${e.hot ? 'h' : 'n'})`} />;
        })}
      </AnimatePresence>
      {procs.map((p, i) => {
        const c = wpos(i);
        return (
          <g key={p}>
            <motion.circle cx={c.x} cy={c.y} r={18} fill="var(--panel)" strokeWidth={dead.has(p) ? 3 : 1.6} animate={{ stroke: dead.has(p) ? RED : '#2563eb', opacity: finished.has(p) ? 0.35 : 1 }} transition={tr} />
            <text x={c.x} y={c.y + 4.5} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="var(--ink)">
              {p}
            </text>
          </g>
        );
      })}

      {/* Necessary conditions, checked at every step */}
      {conds.map((c, i) => {
        const x = C.x + 14 + i * 238;
        return (
          <g key={c.label}>
            <motion.rect x={x} y={C.y + 32} width={226} height={48} fill="var(--xbg)" strokeWidth={1.6} animate={{ stroke: c.on ? '#d97706' : '#16a34a' }} transition={tr} />
            <text x={x + 10} y={C.y + 52} fontSize={13} fontWeight={700} fill="var(--ink)">
              {c.label}
            </text>
            <motion.text key={c.text} x={x + 10} y={C.y + 71} fontSize={12.5} initial={{ opacity: 0 }} animate={{ opacity: 1, fill: c.on ? '#b45309' : '#15803d' }} transition={tr}>
              {c.text}
            </motion.text>
          </g>
        );
      })}
      <motion.text key={verdict} x={C.x + C.w - 14} y={C.y + 21} textAnchor="end" fontSize={14} fontWeight={700} initial={{ opacity: 0 }} animate={{ opacity: 1, fill: dead.size ? RED : cycle.size ? '#b45309' : '#15803d' }} transition={tr}>
        {verdict}
      </motion.text>
    </svg>
  );
}
