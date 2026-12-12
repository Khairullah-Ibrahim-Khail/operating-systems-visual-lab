import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { useMotionBudget } from './motionBudget';
import { LabStage, type StageCallout, type StageCamera, type StageLayers, type StagePartInfo } from './LabStage';

/** What a lab's scene builder returns: how to apply its current props, and what to free. */
export interface StageScene {
  update: () => void;
  dispose?: () => void;
}

export interface LabStageViewProps<P> {
  /** The lab's own scene props (the engine step, sizes…), read by its builder through `get`. */
  scene: P;
  /** Builds the lab's parts on the stage; called again when the theme, the view or the GL context changes. */
  build: (stage: LabStage, get: () => P) => StageScene;
  /** Re-run the scene's update when any of these change (besides layers, insets and size). */
  updateDeps: unknown[];
  /** Camera for the 3D view and for the 2D plan. */
  camera3d: StageCamera;
  camera2d: StageCamera;
  callouts: StageCallout[];
  layers: StageLayers;
  /** 2D plan: the same machine seen from straight above. */
  flat?: boolean;
  /** Fixed fraction of the movement to draw (screenshots); undefined = animate. */
  freeze?: number;
  /** Narrow screens: numbered badges in side columns, names in a legend below. */
  compact: boolean;
  /** Px of panels drawn over the top / bottom of the view (Detail A, presenter caption). */
  topInset?: number;
  bottomInset?: number;
  partInfo?: StagePartInfo;
  zoomLabels: { zoomIn: string; zoomOut: string; reset: string };
}

/**
 * The 3D stage of a lab as a React component: the canvas plus the DOM overlays drawn over it
 * (leader lines, numbered labels, the tag riding with the data, the hover card, zoom buttons).
 * The lab gives a `build` function that adds its parts to the stage.
 */
export function LabStageView<P>(props: LabStageViewProps<P>) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<SVGSVGElement>(null);
  const labelBox = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLDivElement>(null);
  const budget = useMotionBudget();
  const latest = useRef({ ...props, budget });
  latest.current = { ...props, budget };
  const api = useRef<{ stage: LabStage; scene: StageScene } | null>(null);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const introPlayed = useRef(false);
  // Bumped when the browser restores a lost WebGL context: the scene is then built again.
  const [glEpoch, setGlEpoch] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const flat = !!latest.current.flat;
    const stage = new LabStage(
      { host: host.current!, overlay: overlay.current, labels: labelBox.current, tag: tagRef.current, hover: hoverRef.current },
      {
        dark,
        flat,
        camera: flat ? latest.current.camera2d : latest.current.camera3d,
        intro: !introPlayed.current,
        onContextRestored: () => setGlEpoch((n) => n + 1),
      },
      () => latest.current,
    );
    introPlayed.current = true;
    const scene = latest.current.build(stage, () => latest.current.scene);
    // Size and fit first (the first update may aim the camera at the fitted whole view), then
    // apply the current step before the first frame is drawn.
    stage.start();
    stage.sync();
    scene.update();
    api.current = { stage, scene };
    return () => {
      scene.dispose?.();
      stage.dispose();
      api.current = null;
    };
  }, [dark, props.flat, glEpoch]);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.stage.sync();
    a.scene.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...props.updateDeps, props.layers, props.compact, props.topInset, props.bottomInset, props.callouts.length]);

  return (
    <div ref={host} className="relative h-full w-full overflow-hidden">
      <svg ref={overlay} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
      <div ref={labelBox} className="pointer-events-none absolute inset-0">
        {props.callouts.map((c) => (
          <div
            key={c.id}
            data-id={c.id}
            className="group absolute flex items-center gap-1.5 whitespace-nowrap text-[12px] leading-tight text-ink data-[compact=1]:w-auto"
            style={{ display: 'none' }}
          >
            <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border border-ink bg-panel text-[10.5px] font-semibold">{c.n}</span>
            <span className="group-data-[compact=1]:hidden">{c.label}</span>
          </div>
        ))}
      </div>
      <div
        ref={tagRef}
        className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded border-[1.5px] bg-panel/95 px-1.5 py-[1px] font-mono text-[11px] leading-[16px] text-ink shadow-sm"
        style={{ display: 'none' }}
        aria-hidden
      />
      {/* Hover card: what the part under the pointer is, and whether it works in this step. */}
      <div
        ref={hoverRef}
        className="xl-hover pointer-events-none absolute left-0 top-0 z-20 max-w-[260px] rounded-md border border-hair bg-panel/95 px-2.5 py-2 text-[12px] leading-[17px] text-ink shadow-md"
        style={{ display: 'none' }}
        aria-hidden
      />
      <div className="absolute right-2 flex overflow-hidden rounded-md border border-hair bg-panel" style={{ bottom: 8 + (props.bottomInset ?? 0) }}>
        <button className="p-1.5 text-ink hover:bg-hair/40" aria-label={props.zoomLabels.zoomIn} onClick={() => api.current?.stage.zoom(0.85)}>
          <Plus size={15} />
        </button>
        <button className="border-l border-hair p-1.5 text-ink hover:bg-hair/40" aria-label={props.zoomLabels.zoomOut} onClick={() => api.current?.stage.zoom(1.18)}>
          <Minus size={15} />
        </button>
        <button className="border-l border-hair p-1.5 text-ink hover:bg-hair/40" aria-label={props.zoomLabels.reset} onClick={() => api.current?.stage.reset()}>
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
