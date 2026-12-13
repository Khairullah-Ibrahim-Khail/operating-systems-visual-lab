import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Cpu, Moon, Pause, Play, Presentation, Sun, X } from "lucide-react";
import { useTheme } from "@/shared/hooks/useTheme";
import { LayerToggle } from "@/visualizations/sheet/Card";
import { DedicationCard, DedicationToggle } from "@/shared/components/Dedication";

/** True on phone-sized screens, where every lab switches to one column. */
export function useNarrow() {
  const q = "(max-width: 900px)";
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.(q).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

export interface ShellToggle {
  id: string;
  label: string;
  on: boolean;
}

export interface ShellPlayer {
  playing: boolean;
  atEnd: boolean;
  play: () => void;
  pause: () => void;
}

/** What presenter mode shows in its large caption under the stage. */
export interface ShellCaption {
  badge: string;
  badgeColor: string;
  heading: string;
  counter: string;
  body: ReactNode;
}

export interface LabShellProps {
  crumbs: [string, string, string];
  lessonTo: string;
  lessonLabel: string;
  fig: string;
  figText: string;
  /** 3D machine / 2D plan switch. */
  views?: {
    label: string;
    value: string;
    options: Array<{ id: string; label: string }>;
    onChange: (id: string) => void;
  };
  showLabel: string;
  toggles: ShellToggle[];
  onToggle: (id: string, on: boolean) => void;
  narrow: boolean;
  title: ReactNode;
  /** Left column: the phase card. */
  cardA: ReactNode;
  /** Right column: instruments. */
  cardB: ReactNode;
  /** Bottom strip: the timeline. */
  cardC: ReactNode;
  /** Floats over the top of the stage (desktop) or sits above it (phone). */
  detail?: ReactNode;
  /** Name of the Show switch that hides Detail A (default "Detail A"). */
  detailLabel?: string;
  /** Phone only: playback controls under the stage. */
  controls?: ReactNode;
  /** Phone only: the numbered parts list, because callouts are hidden there. */
  legend?: ReactNode;
  /** The 3D or 2D machine. The insets keep it clear of Detail A and the presenter caption. */
  stage: (insets: { top: number; bottom: number }) => ReactNode;
  /** Presenter mode: full screen, plays by itself, large captions. */
  present?: {
    start: string;
    stop: string;
    play: string;
    pause: string;
    player: ShellPlayer;
    caption: ShellCaption;
  };
}

/** Wait before presenter mode starts the story again from the beginning. */
export const PRESENT_RESTART_MS = 4000;
/** How long the dedication card shows when a presentation starts. */
export const PRESENT_OPENING_MS = 4000;

/**
 * The page every lab shares: header, figure bar, and the grid with card A on the left,
 * the stage in the middle, instruments on the right and the timeline along the bottom.
 * A lab only supplies its own content.
 */
export function LabShell(p: LabShellProps) {
  const { dark, toggle } = useTheme();
  const { narrow } = p;

  // Detail A floats over the top of the stage, and the learner can hide it.
  const [showDetail, setShowDetail] = useState(true);
  const hasDetail = !!p.detail && showDetail;
  // The stage keeps clear of the TALLEST Detail A seen so far. Detail A grows and shrinks from step
  // to step (a row appears, a row goes); if the stage followed it, the machine would re-fit and jump.
  const detailBox = useRef<HTMLDivElement>(null);
  const [detailH, setDetailH] = useState(0);
  const [presenting, setPresenting] = useState(false);
  useEffect(() => {
    setDetailH(0);
    const el = detailBox.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setDetailH((h) => Math.max(h, el.offsetHeight)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [narrow, hasDetail, presenting]);

  const stageRef = useRef<HTMLDivElement>(null);
  const captionBox = useRef<HTMLDivElement>(null);
  const [captionH, setCaptionH] = useState(0);
  useEffect(() => {
    const el = captionBox.current;
    if (!presenting || !el || typeof ResizeObserver === "undefined") {
      setCaptionH(0);
      return;
    }
    const ro = new ResizeObserver(() => setCaptionH(el.offsetHeight + 12));
    ro.observe(el);
    return () => ro.disconnect();
  }, [presenting]);
  useEffect(() => {
    // Leaving full screen (Esc, or the browser's own control) ends presenter mode.
    const on = () => {
      if (!document.fullscreenElement) setPresenting(false);
    };
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const player = p.present?.player;
  const playing = player?.playing ?? false;
  const atEnd = player?.atEnd ?? false;
  const play = player?.play;
  // While presenting, start again from the beginning a few seconds after the last step.
  useEffect(() => {
    if (!presenting || !play || playing || !atEnd) return;
    const id = setTimeout(play, PRESENT_RESTART_MS);
    return () => clearTimeout(id);
  }, [presenting, playing, atEnd, play]);
  // The dedication opens the presentation and closes each run of the story.
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const id = setTimeout(() => setOpening(false), PRESENT_OPENING_MS);
    return () => clearTimeout(id);
  }, [opening]);
  const startPresenting = () => {
    setPresenting(true);
    setOpening(true);
    player?.play();
    // Full screen where the browser allows it; otherwise the stage still shows the captions.
    stageRef.current?.requestFullscreen?.().catch(() => undefined);
  };
  const stopPresenting = () => {
    setPresenting(false);
    setOpening(false);
    player?.pause();
    if (document.fullscreenElement) void document.exitFullscreen();
  };

  const header = (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hair bg-panel px-4 py-2.5">
      <Link to="/" className="flex items-center gap-2 text-ink">
        <span className="grid h-7 w-7 place-items-center rounded-sm bg-ink text-panel">
          <Cpu size={16} />
        </span>
        <span className="text-[14px] font-bold tracking-[0.08em]">OS VISUAL LAB</span>
      </Link>
      <nav aria-label="breadcrumb" className="text-[13px] text-ink-soft">
        {p.crumbs[0]} / {p.crumbs[1]} /{" "}
        <span className="font-semibold text-ink">{p.crumbs[2]}</span>
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <DedicationToggle label="Prayer message" className="mr-1 text-ink-soft" />
        <button
          onClick={toggle}
          className="rounded-md border border-hair p-2 text-ink hover:bg-hair/40"
          aria-label={dark ? "Light theme" : "Dark theme"}
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <Link
          to={p.lessonTo}
          className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-2 text-[13px] font-semibold text-panel"
        >
          <ArrowLeft size={14} /> {p.lessonLabel}
        </Link>
      </div>
    </header>
  );

  const figBar = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-hair bg-panel px-3 py-2">
      <span className="rounded-sm bg-ink px-2 py-0.5 text-[11px] font-bold text-panel">{p.fig}</span>
      <span className="text-[13px] text-ink">{p.figText}</span>
      <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
        {p.views && (
          <div role="radiogroup" aria-label={p.views.label} className="flex overflow-hidden rounded-md border border-ink">
            {p.views.options.map((v) => (
              <button
                key={v.id}
                role="radio"
                aria-checked={p.views!.value === v.id}
                onClick={() => p.views!.onChange(v.id)}
                className={`px-2.5 py-0.5 text-[12px] font-semibold ${p.views!.value === v.id ? "bg-ink text-panel" : "text-ink hover:bg-hair/40"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
        {!narrow && p.present && (
          <button
            onClick={startPresenting}
            className="inline-flex items-center gap-1.5 rounded-md border border-ink px-2.5 py-0.5 text-[12px] font-semibold text-ink hover:bg-hair/40"
          >
            <Presentation size={14} /> {p.present.start}
          </button>
        )}
        {(p.detail || p.toggles.length > 0) && <span className="text-[11px] font-bold tracking-[0.12em] text-ink-soft">{p.showLabel.toUpperCase()}</span>}
        {p.detail && <LayerToggle label={p.detailLabel ?? "Detail A"} on={showDetail} onChange={setShowDetail} />}
        {p.toggles.map((l) => (
          <LayerToggle key={l.id} label={l.label} on={l.on} onChange={(v) => p.onToggle(l.id, v)} />
        ))}
      </div>
    </div>
  );

  const cap = p.present?.caption;
  const caption = presenting && p.present && cap && (
    <div
      ref={captionBox}
      className="absolute inset-x-3 bottom-3 z-10 rounded-md border border-hair bg-panel/95 px-5 py-4 shadow-md"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <span className="rounded-sm px-2 py-0.5 text-[13px] font-bold text-panel" style={{ background: cap.badgeColor }}>
          {cap.badge.toUpperCase()}
        </span>
        <span className="text-[14px] font-semibold tracking-[0.06em] text-ink-soft">{cap.heading.toUpperCase()}</span>
        <span className="ml-auto text-[13px] text-ink-soft">{cap.counter}</span>
        <button
          onClick={p.present.player.playing ? p.present.player.pause : p.present.player.play}
          className="rounded-md border border-hair p-1.5 text-ink hover:bg-hair/40"
          aria-label={p.present.player.playing ? p.present.pause : p.present.play}
        >
          {p.present.player.playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          onClick={stopPresenting}
          className="inline-flex items-center gap-1 rounded-md border border-hair px-2 py-1 text-[13px] text-ink hover:bg-hair/40"
        >
          <X size={14} /> {p.present.stop}
        </button>
      </div>
      <div className="mt-2 text-[21px] leading-[1.45] text-ink">{cap.body}</div>
    </div>
  );

  return (
    <div
      className="min-h-dvh bg-xbg"
      style={{
        fontFamily: "var(--font-tech)",
        backgroundImage:
          "linear-gradient(var(--hair) 1px, transparent 1px), linear-gradient(90deg, var(--hair) 1px, transparent 1px)",
        backgroundSize: "96px 96px",
        backgroundPosition: "-1px -1px",
      }}
    >
      {header}
      {narrow ? (
        <main className="flex flex-col gap-3 p-3">
          {figBar}
          {p.title}
          {p.cardA}
          {hasDetail && <div className="overflow-x-auto rounded-md">{p.detail}</div>}
          <div className="relative h-[360px] rounded-md border border-hair bg-panel/60">
            {p.stage({ top: 0, bottom: 0 })}
          </div>
          {p.controls}
          {p.legend}
          {p.cardB}
          {p.cardC}
        </main>
      ) : (
        <main
          className="grid gap-3 p-3"
          style={{
            gridTemplateColumns: "300px minmax(0,1fr) 280px",
            gridTemplateRows: "auto minmax(0,1fr) auto",
            gridTemplateAreas: '"bar bar bar" "left center right" "strip strip right"',
            height: "calc(100dvh - 53px)",
            minHeight: 760,
          }}
        >
          <div style={{ gridArea: "bar" }}>{figBar}</div>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1" style={{ gridArea: "left" }}>
            {p.title}
            {p.cardA}
          </div>
          {/* The stage: Detail A floats over the top, the machine fills the rest. */}
          <div
            ref={stageRef}
            className={`relative min-h-0 min-w-0 ${presenting ? "bg-xbg p-3" : ""}`}
            style={{ gridArea: "center" }}
          >
            {p.stage({ top: hasDetail ? detailH + 8 : 0, bottom: presenting ? captionH : 0 })}
            {hasDetail && (
              <div ref={detailBox} className={`absolute top-0 z-10 ${presenting ? "inset-x-3 top-3" : "inset-x-0"}`}>
                {p.detail}
              </div>
            )}
            {caption}
            {presenting && (opening || (atEnd && !playing)) && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 z-20 flex -translate-y-1/2 justify-center">
                <DedicationCard />
              </div>
            )}
          </div>
          <div className="min-h-0 overflow-y-auto" style={{ gridArea: "right" }}>
            {p.cardB}
          </div>
          <div style={{ gridArea: "strip" }}>{p.cardC}</div>
        </main>
      )}
    </div>
  );
}
