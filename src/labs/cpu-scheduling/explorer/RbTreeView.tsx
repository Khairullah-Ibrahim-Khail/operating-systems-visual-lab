import { useI18n } from "@/i18n/I18nProvider";
import type { SceneState } from "@/simulations/cpu-scheduling/types";
import type { RbSnapshotNode } from "@/simulations/cpu-scheduling/rbtree";

const NODE_W = 58;
const NODE_H = 30;
const GAP_X = 6;
const LEVEL_H = 46;

interface Placed {
  node: RbSnapshotNode;
  x: number;
  y: number;
  parent: { x: number; y: number } | null;
}

/** Positions nodes: x from in-order rank (so left-to-right = key order), y from depth. */
function layout(root: RbSnapshotNode | null): {
  placed: Placed[];
  cols: number;
  depth: number;
} {
  const placed: Placed[] = [];
  let rank = 0;
  let depth = 0;
  const walk = (
    n: RbSnapshotNode | null,
    d: number,
    parent: Placed | null,
  ): void => {
    if (!n) return;
    const me: Placed = {
      node: n,
      x: 0,
      y: d,
      parent: parent ? { x: parent.x, y: parent.y } : null,
    };
    walk(n.left, d + 1, me);
    me.x = rank++;
    depth = Math.max(depth, d);
    placed.push(me);
    walk(n.right, d + 1, me);
  };
  // Children are placed before the parent's x is known; fix parent links afterwards.
  walk(root, 0, null);
  const byId = new Map(placed.map((p) => [p.node.id, p]));
  const link = (n: RbSnapshotNode | null, parent: Placed | null) => {
    if (!n) return;
    const me = byId.get(n.id)!;
    me.parent = parent ? { x: parent.x, y: parent.y } : null;
    link(n.left, me);
    link(n.right, me);
  };
  link(root, null);
  return { placed, cols: rank, depth };
}

/**
 * The Linux fair-class runqueue as the kernel stores it: a red-black tree.
 * CFS orders it by virtual runtime and picks the leftmost task; EEVDF (6.8+)
 * orders it by virtual deadline and picks the leftmost eligible task.
 * The running task is not in the tree (the kernel takes it out while it runs).
 */
export function RbTreeView({
  fair,
  picked,
}: {
  fair: NonNullable<SceneState["fair"]>;
  picked: string | null;
}) {
  const { t, formatNumber } = useI18n();
  const { placed, cols, depth } = layout(fair.tree);
  const eevdf = fair.keyedBy === "deadline";
  const w = Math.max(1, cols) * (NODE_W + GAP_X);
  const h = (depth + 1) * LEVEL_H;
  const cx = (x: number) => x * (NODE_W + GAP_X) + NODE_W / 2 + GAP_X / 2;
  const cy = (y: number) => y * LEVEL_H + NODE_H / 2 + 2;
  const leftmost = placed[0]?.node.id;

  return (
    <figure className="mt-4 border-t border-hair pt-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink">
          {t("linux.rb.title")}
        </span>
        <span className="text-[11px] text-ink-soft">
          {t(eevdf ? "linux.rb.byDeadline" : "linux.rb.byVruntime")}
        </span>
      </figcaption>
      {placed.length === 0 ? (
        <p className="mt-2 text-xs text-ink-soft">{t("linux.rb.empty")}</p>
      ) : (
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="mt-2 block w-full"
          style={{ maxHeight: `${h * 1.1}px` }}
          role="img"
          aria-label={t("linux.rb.title")}
        >
          {placed.map((p) =>
            p.parent ? (
              <line
                key={`l-${p.node.id}`}
                x1={cx(p.parent.x)}
                y1={cy(p.parent.y)}
                x2={cx(p.x)}
                y2={cy(p.y)}
                stroke="var(--ink-soft)"
                strokeWidth={1.2}
              />
            ) : null,
          )}
          {placed.map((p) => {
            const n = p.node;
            const isPicked = n.id === picked;
            const notEligible = eevdf && fair.eligible[n.id] === false;
            return (
              <g
                key={n.id}
                transform={`translate(${cx(p.x) - NODE_W / 2} ${cy(p.y) - NODE_H / 2})`}
                opacity={notEligible ? 0.5 : 1}
              >
                {isPicked && (
                  <rect
                    x={-3}
                    y={-3}
                    width={NODE_W + 6}
                    height={NODE_H + 6}
                    rx={7}
                    fill="none"
                    stroke="var(--play)"
                    strokeWidth={2.5}
                  />
                )}
                <rect
                  width={NODE_W}
                  height={NODE_H}
                  rx={5}
                  fill={n.red ? "#d43c3c" : "#1d232c"}
                  stroke="var(--hair)"
                  strokeDasharray={notEligible ? "3 2" : undefined}
                />
                <text
                  x={NODE_W / 2}
                  y={12}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="#fff"
                >
                  {n.id.length > 7 ? `${n.id.slice(0, 6)}…` : n.id}
                </text>
                <text
                  x={NODE_W / 2}
                  y={24}
                  textAnchor="middle"
                  fontSize={9}
                  fill="#fff"
                  opacity={0.85}
                >
                  {eevdf ? "vd" : "vr"} {formatNumber(n.key, 1)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      <p className="mt-1.5 text-[11px] leading-snug text-ink-soft">
        {leftmost && `${t("linux.rb.leftmost")}: ${leftmost}`}
        {eevdf && ` · ${t("linux.rb.avg", { v: formatNumber(fair.avg, 1) })}`}
        {eevdf &&
          placed.some((p) => fair.eligible[p.node.id] === false) &&
          ` · ${t("linux.rb.notEligible")}`}
      </p>
    </figure>
  );
}
