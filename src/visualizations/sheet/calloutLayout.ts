/**
 * Places numbered callouts in two columns beside a 3D model, like an engineering drawing.
 * Each callout keeps the height of its anchor where possible; callouts on the same side are
 * pushed apart so that they never overlap, and they always stay inside the view.
 */
export interface Anchor {
  id: string;
  /** Screen position of the part, in px from the top-left of the view. */
  x: number;
  y: number;
  /** Prefer a side; otherwise the side nearest the anchor is used. */
  side?: 'left' | 'right';
}

export interface Placed {
  id: string;
  side: 'left' | 'right';
  /** Vertical centre of the label, px. */
  y: number;
}

/** `top` is the first usable y (e.g. below a panel drawn over the view); it defaults to `pad`. */
export function layoutCallouts(anchors: Anchor[], height: number, width: number, rowHeight = 22, pad = 8, top0 = pad): Placed[] {
  const out: Placed[] = [];
  for (const side of ['left', 'right'] as const) {
    const group = anchors
      .filter((a) => (a.side ?? (a.x < width / 2 ? 'left' : 'right')) === side)
      .sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
    if (!group.length) continue;
    const top = top0 + rowHeight / 2;
    const bottom = height - pad - rowHeight / 2;
    // If the column cannot hold every label at full spacing, shrink the spacing to fit.
    const gap = group.length > 1 ? Math.min(rowHeight, Math.max(0, bottom - top) / (group.length - 1)) : rowHeight;
    const ys = group.map((a) => Math.min(bottom, Math.max(top, a.y)));
    // Downward pass: keep each label at least one gap below the previous one.
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
    // Upward pass: if the last one fell off the bottom, push the column back up.
    if (ys[ys.length - 1] > bottom) {
      ys[ys.length - 1] = bottom;
      for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - gap);
    }
    group.forEach((a, i) => out.push({ id: a.id, side, y: ys[i] }));
  }
  return out;
}

/**
 * When one column has more labels than fit at full spacing, moves the extra labels to the
 * other column if it has room, starting with the parts nearest that side. Spacing only has
 * to shrink when both columns are truly full. `capacity` is how many labels one column holds.
 */
export function balanceSides(anchors: Array<Anchor & { side: 'left' | 'right' }>, capacity: number): Array<Anchor & { side: 'left' | 'right' }> {
  const out = anchors.map((a) => ({ ...a }));
  const cap = Math.max(1, capacity);
  for (const [from, to] of [['right', 'left'], ['left', 'right']] as const) {
    const src = out.filter((a) => a.side === from);
    let room = cap - out.filter((a) => a.side === to).length;
    if (src.length <= cap || room <= 0) continue;
    // Nearest the other side first: smallest x moves left, largest x moves right.
    src.sort((a, b) => (from === 'right' ? a.x - b.x : b.x - a.x));
    for (let i = 0; i < src.length - cap && room > 0; i++, room--) src[i].side = to;
  }
  return out;
}

/** How many labels one column of `layoutCallouts` holds at full spacing (same arguments). */
export function columnCapacity(height: number, rowHeight = 22, pad = 8, top0 = pad): number {
  const span = height - pad - rowHeight / 2 - (top0 + rowHeight / 2);
  return Math.max(1, Math.floor(span / rowHeight + 1e-9) + 1);
}
