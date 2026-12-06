/**
 * Stable per-process colors (by row index). Hues are spaced for distinctness
 * and every use is paired with the process ID label, so color is never the
 * only way to tell processes apart.
 */
const HUES = [221, 268, 160, 32, 340, 190, 95, 0, 290, 48, 130, 205, 315, 15, 245];

/** Hue (0–360) for the process in row `index`; used by the 3D scene. */
export const processHue = (index: number) => HUES[index % HUES.length];

export function processColor(index: number) {
  const h = HUES[index % HUES.length];
  return {
    fill: `hsl(${h} 58% 70%)`,
    soft: `hsl(${h} 58% 70% / 0.18)`,
    stroke: `hsl(${h} 45% 45%)`,
    text: '#0f1b3d',
  };
}

export type ProcessColorMap = Record<string, ReturnType<typeof processColor>>;

export function colorMap(ids: string[]): ProcessColorMap {
  return Object.fromEntries(ids.map((id, i) => [id, processColor(i)]));
}
