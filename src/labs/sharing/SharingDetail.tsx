import type { PageName, ShStep } from "@/simulations/memory/cow";
import { FRAME_COLOURS, PROC_COLOURS } from "@/visualizations/three/SharingMachine3D";

export interface ShareDetailText {
  title: string;
  frames: string;
  file: string;
  /** "{n}" → map count. */
  maps: string;
  rw: string;
  ro: string;
  cow: string;
  shared: string;
  notPresent: string;
  notMapped: string;
  exited: string;
  page: Record<PageName, string>;
}

/**
 * Detail A of the sharing lab: the textbook figure. Each process's page table on its side, the frames
 * in the middle with how many entries point at them, and a line from every present entry to its frame:
 * solid when the page is writable, dashed when it is read-only copy-on-write. All from the engine step.
 */
export function SharingDetail({ steps, idx, pages, L }: { steps: ShStep[]; idx: number; pages: PageName[]; L: ShareDetailText }) {
  const step = steps[idx];
  const st = step.state;
  const used = st.frames.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
  const W = 1000;
  const ROW = 22;
  const H = Math.max(pages.length, used.length) * ROW + 40;
  const TBL = 230;
  const FX = 395;
  const FW = 210;
  const RX = W - TBL;
  const rowY = (i: number) => 26 + i * ROW;
  const frameRow = new Map(used.map((f, i) => [f, i]));
  const active = (p: number, page: PageName) => step.proc === p && step.page === page;

  const table = (p: number, x: number) => {
    const pr = st.procs[p];
    return (
      <g>
        <text x={x} y={12} fontSize={11} fontWeight={700} fill={PROC_COLOURS[p]}>
          {pr.name}
          {!pr.alive && p === 1 ? ` · ${L.exited}` : ""}
        </text>
        {pages.map((page, i) => {
          const e = pr.ptes[page];
          const txt = !e ? L.notMapped : !e.present ? L.notPresent : e.writable ? (e.shared ? `${L.rw} · ${L.shared}` : L.rw) : e.cow ? `${L.ro} · ${L.cow}` : L.ro;
          const on = active(p, page);
          return (
            <g key={page}>
              <rect x={x} y={rowY(i) - 13} width={TBL} height={ROW - 4} rx={3} fill={on ? PROC_COLOURS[p] : "var(--panel)"} opacity={on ? 0.18 : 1} stroke="var(--hair)" />
              <text x={x + 6} y={rowY(i) + 1} fontSize={11} fontWeight={600} fill="var(--ink)">
                {L.page[page]}
              </text>
              <text x={x + TBL - 6} y={rowY(i) + 1} fontSize={10} textAnchor="end" fill={e?.cow && !e.writable ? "var(--ph2)" : "var(--ink-soft)"}>
                {txt}
              </text>
            </g>
          );
        })}
      </g>
    );
  };

  const lines = [0, 1].flatMap((p) =>
    pages.map((page, i) => {
      const e = st.procs[p].ptes[page];
      if (!e?.present || e.frame === null || !frameRow.has(e.frame)) return null;
      const y1 = rowY(i) - 4;
      const y2 = rowY(frameRow.get(e.frame)!) - 4;
      const x1 = p === 0 ? TBL : RX;
      const x2 = p === 0 ? FX : FX + FW;
      return (
        <path
          key={`${p}-${page}`}
          d={`M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`}
          fill="none"
          stroke={PROC_COLOURS[p]}
          strokeWidth={active(p, page) ? 2.4 : 1.2}
          strokeDasharray={e.writable ? undefined : "4 3"}
          opacity={active(p, page) ? 1 : 0.7}
        />
      );
    }),
  );

  return (
    <div className="rounded-md border border-hair bg-panel/95 px-3 py-2 shadow-sm backdrop-blur-sm">
      <div className="mb-1 text-[11px] font-bold tracking-[0.12em] text-ink-soft">{L.title.toUpperCase()}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={L.title}>
        {table(0, 0)}
        {table(1, RX)}
        <text x={FX + FW / 2} y={12} fontSize={11} fontWeight={700} fill="var(--ink)" textAnchor="middle">
          {L.frames}
        </text>
        {lines}
        {used.map((f, i) => {
          const fr = st.frames[f]!;
          const on = step.frame === f || step.from === f;
          return (
            <g key={f}>
              <rect x={FX} y={rowY(i) - 13} width={FW} height={ROW - 4} rx={3} fill={FRAME_COLOURS[fr.kind]} stroke={on ? "var(--ph3)" : "var(--hair)"} strokeWidth={on ? 2 : 1} />
              <text x={FX + 6} y={rowY(i) + 1} fontSize={10.5} fill="#1e2a4a" fontWeight={600}>
                #{f} {fr.label} = {fr.value}
                {fr.dirty ? " *" : ""}
              </text>
              <text x={FX + FW - 6} y={rowY(i) + 1} fontSize={10} fill="#1e2a4a" textAnchor="end">
                {L.maps.replace("{n}", String(fr.maps))}
              </text>
            </g>
          );
        })}
        <text x={FX + FW / 2} y={H - 4} fontSize={10.5} fill="var(--ink-soft)" textAnchor="middle">
          {L.file.replace("{v}", st.file.value)}
        </text>
      </svg>
    </div>
  );
}
