import { useLayoutEffect, useRef, useState } from "react";
import type { VmStep } from "@/simulations/memory/vm";
import { phaseOf } from "@/simulations/memory/translationStory";

/**
 * Detail A: the hidden mechanism, enlarged. The 48-bit virtual address split into four 9-bit
 * table indexes and a 12-bit offset, the walk CR3 → PML4 → PDPT → PD → PT → frame, and the TLB.
 * Everything drawn here is read from the engine step; nothing is computed for show.
 */
export interface DetailLabels {
  title: string;
  fields: [string, string, string, string, string];
  tables: [string, string, string, string];
  frame: string;
  tlb: string;
  /** Heading of the two L1 TLB rows, and the names of those rows. */
  l1: string;
  l1i: string;
  l1d: string;
  empty: string;
  cachedPwc: string;
  missing: string;
  phys: string;
  hit: string;
  /** Shown across the walk when the TLB already had the translation. */
  noWalk: string;
}

const hex = (n: number, w = 0) => "0x" + n.toString(16).padStart(w, "0");
const LEVEL_COLOR = "var(--ph3)";

export function DetailWalk({
  step,
  dataFrame,
  pwcLevels,
  visited,
  noWalk,
  L,
}: {
  step: VmStep;
  dataFrame?: number;
  pwcLevels: number[];
  /** Table levels (4 = PML4 … 1 = PT) this access has read so far, including ones the page-walk cache supplied. */
  visited: number[];
  /** The TLB had the translation, so this access does no walk at all. */
  noWalk: boolean;
  L: DetailLabels;
}) {
  // The drawing gets wider with its box instead of scaling up, so its text stays the same size.
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(720);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth || 720));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ph = phaseOf(step.kind);
  const vpn = Math.floor(step.va / 4096);
  // Which of the five address fields is being used right now.
  const activeField =
    ph === "walk" && step.level ? 4 - step.level : ph === "access" ? 4 : -1;
  const fieldVals = [...step.idx, step.offset];
  const fieldBits = [9, 9, 9, 9, 12];
  const fieldColors = [
    "var(--ph1)",
    "var(--ph1)",
    "var(--ph1)",
    "var(--ph1)",
    "var(--ph4)",
  ];
  // Narrow screens (phones) stack the parts: address, then the walk, then the TLB underneath.
  const tall = boxW < 600;
  const W = tall ? 420 : Math.round(Math.min(1100, Math.max(720, boxW / 1.18)));
  // Field boxes: widths proportional to their bit count.
  const bx0 = 18;
  const bw = ((tall ? W - bx0 : W * 0.6) - bx0) / 48;
  let x = bx0;
  const fields = fieldBits.map((b, i) => {
    const f = { x, w: b * bw, i };
    x += b * bw;
    return f;
  });
  // The walk chain.
  const chainY = 118;
  // Wide: 18 + 56 + 4 × (70 + 12) + 70 = 472, left of the TLB table. Tall: 18 + 44 + 4 × 64 + 56 = 374.
  const nodeW = tall ? 56 : 70;
  const gap = tall ? 8 : 12;
  const cr3W = tall ? 36 : 44;
  const cx0 = 18;
  const chainX = cx0 + cr3W + gap;
  const nodes = [0, 1, 2, 3].map((l) => {
    const level = 4 - l;
    const frame = step.path[l];
    const reading =
      ph === "walk" && step.kind === "walk" && step.level === level;
    const viaPwc = pwcLevels.includes(level);
    const faulted = step.kind === "fault" && step.level === level;
    const used = reading || faulted || visited.includes(level);
    return {
      l,
      level,
      frame,
      reading,
      viaPwc,
      faulted,
      used,
      x: chainX + l * (nodeW + gap),
    };
  });
  const tlbX = tall ? cx0 : W - 230;
  const tlbY0 = tall ? 196 : 40;
  // Two L1 TLB rows (instruction, data), then the second-level TLB.
  const tlbRows = Math.max(4, step.tlb.length);
  const rowH = tall ? 20 : 17;
  const stlbY0 = tlbY0 + 2 * rowH + 16;
  const H = Math.max(tall ? 0 : 170, stlbY0 + tlbRows * rowH + 6);
  const tlbHitRow =
    step.kind === "stlbHit" ? step.tlb.findIndex((e) => e.vpn === vpn) : -1;
  const mineL1 = step.op === "fetch" ? "i" : "d";
  const lookup = ph === "lookup";
  return (
    <div ref={box}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full"
        role="img"
        aria-label={L.title}
      >
        <rect
          x={0.5}
          y={0.5}
          width={W - 1}
          height={H - 1}
          rx={4}
          fill="var(--panel)"
          stroke="var(--ink)"
          strokeWidth={1}
          opacity={0.97}
        />
        <text
          x={12}
          y={16}
          fontSize={10}
          fontWeight={700}
          letterSpacing={1.2}
          fill="var(--ink)"
        >
          {L.title}
        </text>
        <text
          x={W - 14}
          y={16}
          fontSize={10.5}
          fill="var(--ink)"
          textAnchor="end"
        >
          {step.regs.cr2 !== null && (
            <tspan fill={step.kind === "fault" ? LEVEL_COLOR : "var(--ink-soft)"} fontWeight={step.kind === "fault" ? 700 : 400}>
              CR2 {hex(step.regs.cr2, 12)}
              {W < 900 ? "" : "   "}
            </tspan>
          )}
          {/* Narrow drawings have room for one value next to the title; the VA is also in card A. */}
          {(W >= 900 || step.regs.cr2 === null) && <>VA {hex(step.va, 12)}</>}
        </text>
        {/* The 48 address bits */}
        {fields.map((f) => {
          const on = f.i === activeField;
          return (
            <g key={f.i}>
              <rect
                x={f.x + 1}
                y={26}
                width={f.w - 2}
                height={30}
                rx={2}
                fill={on ? fieldColors[f.i] : "var(--xbg)"}
                stroke={fieldColors[f.i]}
                strokeWidth={on ? 1.5 : 1}
              />
              <text
                x={f.x + f.w / 2}
                y={40}
                fontSize={12}
                fontWeight={700}
                textAnchor="middle"
                fill={on ? "#fff" : "var(--ink)"}
              >
                {fieldVals[f.i]}
              </text>
              <text
                x={f.x + f.w / 2}
                y={51}
                fontSize={7.5}
                textAnchor="middle"
                fill={on ? "#fff" : "var(--ink-soft)"}
              >
                {f.i < 4 ? `${fieldBits[f.i]} bits` : "12 bits"}
              </text>
              <text
                x={f.x + f.w / 2}
                y={68}
                fontSize={8.5}
                textAnchor="middle"
                fill="var(--ink-soft)"
              >
                {L.fields[f.i]}
              </text>
            </g>
          );
        })}
        {/* CR3 and the four tables */}
        <g>
          <rect
            x={cx0}
            y={chainY - 16}
            width={cr3W}
            height={32}
            rx={2}
            fill="var(--xbg)"
            stroke="var(--ink)"
          />
          <text
            x={cx0 + cr3W / 2}
            y={chainY - 3}
            fontSize={9}
            fontWeight={700}
            textAnchor="middle"
            fill="var(--ink)"
          >
            CR3
          </text>
          <text
            x={cx0 + cr3W / 2}
            y={chainY + 9}
            fontSize={8.5}
            textAnchor="middle"
            fill="var(--ink-soft)"
          >
            #{step.regs.cr3 / 4096}
          </text>
        </g>
        {nodes.map((n) => {
          const exists = n.frame !== null && n.frame !== undefined;
          const stroke = n.faulted
            ? LEVEL_COLOR
            : n.reading
              ? LEVEL_COLOR
              : "var(--ink)";
          return (
            <g key={n.l} opacity={n.used ? 1 : 0.32}>
              <line
                x1={n.x - gap - (n.l === 0 ? 0 : 0)}
                x2={n.x}
                y1={chainY}
                y2={chainY}
                stroke="var(--ink)"
                strokeWidth={1}
                markerEnd="url(#arrow)"
              />
              <rect
                x={n.x}
                y={chainY - 18}
                width={nodeW}
                height={36}
                rx={2}
                fill={
                  n.reading
                    ? LEVEL_COLOR
                    : exists
                      ? "var(--xbg)"
                      : "var(--panel)"
                }
                stroke={stroke}
                strokeWidth={n.reading || n.faulted ? 2 : 1}
                strokeDasharray={exists ? undefined : "3 3"}
              />
              <text
                x={n.x + nodeW / 2}
                y={chainY - 5}
                fontSize={9.5}
                fontWeight={700}
                textAnchor="middle"
                fill={n.reading ? "#fff" : "var(--ink)"}
              >
                {L.tables[n.l]}[{step.idx[n.l]}]
              </text>
              <text
                x={n.x + nodeW / 2}
                y={chainY + 9}
                fontSize={8.5}
                textAnchor="middle"
                fill={
                  n.reading
                    ? "#fff"
                    : n.faulted
                      ? LEVEL_COLOR
                      : "var(--ink-soft)"
                }
              >
                {n.faulted ? L.missing : exists ? `#${n.frame}` : "—"}
              </text>
            </g>
          );
        })}
        {/* The leaf entry's bits, when this step reads or writes it. */}
        {(() => {
          const leafRead = step.kind === "walk" && step.level === 1 && Number(step.data.present) === 1;
          const show = leafRead || step.kind === "pteSet" || step.kind === "adSet";
          if (!show) return null;
          const pt = nodes[3];
          const on = (b: string) =>
            b === "P" ? true : step.kind === "adSet" ? b === "D" || b === "A" ? true : null : Number(step.data[b.toLowerCase()]) === 1;
          const BITS = ["P", "W", "U", "NX", "A", "D"];
          return (
            <text x={pt.x + nodeW / 2} y={chainY + 32} fontSize={9} textAnchor="middle" fontWeight={700}>
              {BITS.map((b, i) => {
                const v = on(b);
                const changed = step.kind === "adSet" && b === "D";
                return (
                  <tspan key={b} dx={i ? 4 : 0} fill={changed ? LEVEL_COLOR : v === null ? "var(--ink-soft)" : v ? "var(--ink)" : "var(--hair)"} textDecoration={v === false ? "line-through" : undefined}>
                    {b}
                  </tspan>
                );
              })}
            </text>
          );
        })()}
        {/* One bracket under all the tables the page-walk cache let the MMU skip. */}
        {(() => {
          const pw = nodes.filter((n) => n.viaPwc);
          if (!pw.length) return null;
          const x0 = pw[0].x + 4;
          const x1 = pw[pw.length - 1].x + nodeW - 4;
          const y = chainY + 24;
          return (
            <g>
              <polyline
                points={`${x0},${y - 3} ${x0},${y} ${x1},${y} ${x1},${y - 3}`}
                fill="none"
                stroke="var(--ph2)"
                strokeWidth={1}
              />
              <text x={(x0 + x1) / 2} y={y + 11} fontSize={9} textAnchor="middle" fill="var(--ph2)">
                {L.cachedPwc}
              </text>
            </g>
          );
        })()}
        {noWalk && (
          <text
            x={chainX + 2 * (nodeW + gap) - gap / 2}
            y={chainY - 26}
            fontSize={10}
            fontWeight={700}
            textAnchor="middle"
            fill="var(--ph2)"
          >
            {L.noWalk}
          </text>
        )}
        {/* Data frame + offset = physical address */}
        {(() => {
          const fx = chainX + 4 * (nodeW + gap);
          const done = dataFrame !== undefined;
          const on = ph === "access";
          return (
            <g>
              <line
                x1={fx - gap}
                x2={fx}
                y1={chainY}
                y2={chainY}
                stroke="var(--ink)"
                strokeWidth={1}
                markerEnd="url(#arrow)"
              />
              <rect
                x={fx}
                y={chainY - 18}
                width={nodeW}
                height={36}
                rx={2}
                fill={on ? "var(--ph4)" : "var(--xbg)"}
                stroke="var(--ph4)"
                strokeWidth={on ? 2 : 1}
                strokeDasharray={done ? undefined : "3 3"}
              />
              <text
                x={fx + nodeW / 2}
                y={chainY - 5}
                fontSize={9.5}
                fontWeight={700}
                textAnchor="middle"
                fill={on ? "#fff" : "var(--ink)"}
              >
                {L.frame}
              </text>
              <text
                x={fx + nodeW / 2}
                y={chainY + 9}
                fontSize={8.5}
                textAnchor="middle"
                fill={on ? "#fff" : "var(--ink-soft)"}
              >
                {done ? `#${dataFrame}` : "?"}
              </text>
              {step.pa !== undefined && (
                <text
                  x={fx + nodeW / 2}
                  y={chainY + 32}
                  fontSize={9}
                  fontWeight={700}
                  textAnchor="middle"
                  fill="var(--ph4)"
                >
                  {L.phys} {hex(step.pa)}
                </text>
              )}
            </g>
          );
        })()}
        {/* TLB */}
        <g>
          <text
            x={tlbX}
            y={tlbY0 - 8}
            fontSize={9.5}
            fontWeight={700}
            fill={lookup ? "var(--ph2)" : "var(--ink)"}
          >
            {L.l1}
          </text>
          {(["i", "d"] as const).map((t, i) => {
            const e = (t === "i" ? step.itlb : step.dtlb)[0];
            const mine = t === mineL1;
            const hit = mine && step.kind === "tlbHit" && e?.vpn === vpn;
            const miss = mine && step.kind === "tlbMiss";
            const y = tlbY0 + i * rowH;
            const fill = hit ? "var(--ph2)" : miss ? "var(--ph3)" : "var(--xbg)";
            return (
              <g key={t}>
                <rect x={tlbX} y={y} width={W - tlbX - 14} height={rowH - 4} rx={2} fill={fill} stroke={lookup && mine ? "var(--ph2)" : "var(--hair)"} strokeWidth={lookup && mine ? 1.4 : 1} />
                <text x={tlbX + 8} y={y + (rowH - 4) / 2} dominantBaseline="middle" fontSize={9} fill={hit || miss ? "#fff" : "var(--ink)"}>
                  <tspan fontWeight={700}>{t === "i" ? L.l1i : L.l1d}</tspan>
                  {"  "}
                  {e ? `page ${hex(e.vpn)} → #${e.frame}` : L.empty}
                </text>
                {hit && (
                  <text x={W - 22} y={y + (rowH - 4) / 2} dominantBaseline="middle" fontSize={9} fontWeight={700} textAnchor="end" fill="#fff">
                    {L.hit}
                  </text>
                )}
              </g>
            );
          })}
          <text x={tlbX} y={stlbY0 - 6} fontSize={9.5} fontWeight={700} fill={lookup ? "var(--ph2)" : "var(--ink)"}>
            {L.tlb}
          </text>
          {Array.from({ length: tlbRows }, (_, i) => {
            const e = step.tlb[i];
            const hit = i === tlbHitRow;
            const y = stlbY0 + i * rowH;
            return (
              <g key={i}>
                <rect
                  x={tlbX}
                  y={y}
                  width={W - tlbX - 14}
                  height={rowH - 4}
                  rx={2}
                  fill={hit ? "var(--ph2)" : "var(--xbg)"}
                  stroke={lookup ? "var(--ph2)" : "var(--hair)"}
                  strokeWidth={lookup ? 1.4 : 1}
                />
                <text
                  x={tlbX + 8}
                  y={y + (rowH - 4) / 2}
                  dominantBaseline="middle"
                  fontSize={Math.min(9.5, rowH - 6)}
                  fill={hit ? "#fff" : "var(--ink)"}
                >
                  {e ? `page ${hex(e.vpn)} → #${e.frame}` : L.empty}
                </text>
                {hit && (
                  <text
                    x={W - 22}
                    y={y + (rowH - 4) / 2}
                    dominantBaseline="middle"
                    fontSize={9}
                    fontWeight={700}
                    textAnchor="end"
                    fill="#fff"
                  >
                    {L.hit}
                  </text>
                )}
              </g>
            );
          })}
        </g>
        <defs>
          <marker
            id="arrow"
            viewBox="0 0 8 8"
            refX={7}
            refY={4}
            markerWidth={7}
            markerHeight={7}
            orient="auto-start-reverse"
          >
            <path d="M0,0 L8,4 L0,8 z" fill="var(--ink)" />
          </marker>
        </defs>
      </svg>
    </div>
  );
}
