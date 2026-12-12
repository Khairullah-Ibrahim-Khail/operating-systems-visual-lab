import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import "@fontsource/noto-naskh-arabic/arabic-400.css";
import { readStorage, writeStorage } from "@/shared/utilities/storage";

/** The owner's prayer, the same in every language: Pashto first, then English, then the name. */
export const DEDICATION = {
  ps: "یا الله (ج)، زموږ ګران افغانستان بریالی، آباد او خوشحاله وساته.",
  en: "O Allah (ج), keep our beloved Afghanistan successful, prosperous and happy.",
  namePs: "خیرالله ابراهیم خیل",
  nameEn: "Khairullah Ibrahim Khail",
} as const;

const PASHTO_FONT = "'Noto Naskh Arabic', 'Segoe UI', Tahoma, sans-serif";

// ---- On / off, shared by every page and remembered between visits ----

const KEY = "osvl.prayer";
const listeners = new Set<() => void>();
let on = readStorage(KEY) !== "off";

export function setDedicationOn(next: boolean) {
  on = next;
  writeStorage(KEY, next ? "on" : "off");
  listeners.forEach((l) => l());
}

export function useDedicationOn(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on,
    () => on,
  );
}

/** The checkbox that turns the prayer message on or off everywhere. */
export function DedicationToggle({ label, className = "" }: { label: string; className?: string }) {
  const checked = useDedicationOn();
  return (
    <label className={`flex cursor-pointer select-none items-center gap-1.5 text-[13px] ${className}`}>
      <input type="checkbox" checked={checked} onChange={(e) => setDedicationOn(e.target.checked)} />
      {label}
    </label>
  );
}

// ---- The words, in the Emerald seal style ----

const SERIF = "Georgia, Cambria, 'Times New Roman', serif";
const GOLD = "#d9b25f";
const one = "sm:whitespace-nowrap";

/** An eight-point star (two squares), a common motif in Afghan and Islamic geometric art. */
function Star({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="-12 -12 24 24" aria-hidden className="shrink-0">
      <rect x="-7.5" y="-7.5" width="15" height="15" fill="none" stroke={GOLD} strokeWidth="1.6" />
      <rect x="-7.5" y="-7.5" width="15" height="15" fill="none" stroke={GOLD} strokeWidth="1.6" transform="rotate(45)" />
      <circle r="2.2" fill={GOLD} />
    </svg>
  );
}

/** Deep green with gold: the star, the Pashto prayer, the English prayer, and the name in both languages. */
function Seal({ scale = 1 }: { scale?: number }) {
  const s = (n: number) => n * scale;
  return (
    <div
      className="flex items-center gap-3 text-left"
      style={{
        background: "linear-gradient(135deg, #0c3a2c, #155c3c)",
        border: "1px solid rgba(217,178,95,0.55)",
        borderRadius: 10,
        padding: `${s(7)}px ${s(14)}px`,
        boxShadow: "0 10px 28px rgba(6,40,28,0.3)",
      }}
    >
      <Star size={s(26)} />
      <div>
        <p lang="ps" dir="rtl" className={one} style={{ fontFamily: PASHTO_FONT, fontSize: s(15), color: "#ffffff", lineHeight: 1.75 }}>
          {DEDICATION.ps}
        </p>
        <p className={one} style={{ fontFamily: SERIF, fontSize: s(11.5), color: "#c4e6d3" }}>
          {DEDICATION.en}
        </p>
        <div className={`flex items-center justify-between gap-4 ${one}`} style={{ marginTop: s(4) }}>
          <span style={{ fontSize: s(9.5), letterSpacing: "0.14em", textTransform: "uppercase", color: GOLD, fontWeight: 600 }}>
            {DEDICATION.nameEn}
          </span>
          <span lang="ps" dir="rtl" style={{ fontFamily: PASHTO_FONT, fontSize: s(12), color: GOLD }}>
            {DEDICATION.namePs}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Corners only, away from the middle of the page where the labs draw, and never over a lab's title (top left). */
const SPOTS = [
  { left: 12, bottom: 12 },
  { right: 12, bottom: 12 },
  { right: 12, top: 64 },
] as const;

export interface DedicationTiming {
  /** Hidden this long before it appears, the first time and every time after (ms). */
  every: number;
  /** How long it stays (ms). */
  show: number;
}

export const DEDICATION_TIMING: DedicationTiming = { every: 30_000, show: 6_000 };

/** The element that is full screen right now (the lab in Present mode), or null. */
function useFullscreenHost(): Element | null {
  const [host, setHost] = useState<Element | null>(() => (typeof document === "undefined" ? null : document.fullscreenElement));
  useEffect(() => {
    const update = () => setHost(document.fullscreenElement);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  return host;
}

/**
 * A small note that appears every few seconds in a random corner, fades in, stays a moment and fades
 * out. It is on every page, also in full screen. Mouse clicks pass through it, and the checkbox in the
 * header turns it off.
 */
export function DedicationNote({ timing = DEDICATION_TIMING, random = Math.random }: { timing?: DedicationTiming; random?: () => number }) {
  const enabled = useDedicationOn();
  const host = useFullscreenHost();
  const [spot, setSpot] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setShown(false);
      setSpot(null);
      return;
    }
    let id: ReturnType<typeof setTimeout>;
    const appear = () => {
      setSpot(Math.floor(random() * SPOTS.length) % SPOTS.length);
      setShown(true);
      id = setTimeout(() => {
        setShown(false);
        id = setTimeout(appear, timing.every);
      }, timing.show);
    };
    id = setTimeout(appear, timing.every);
    return () => clearTimeout(id);
  }, [enabled, timing, random]);
  if (spot === null || typeof document === "undefined") return null;
  return createPortal(
    <div
      role="note"
      aria-hidden={!shown}
      className="pointer-events-none fixed z-[60] w-max max-w-[calc(100vw-24px)] transition-opacity duration-1000 motion-reduce:transition-none"
      style={{ ...SPOTS[spot], opacity: shown ? 1 : 0 }}
    >
      <Seal />
    </div>,
    host ?? document.body,
  );
}

/** The same words as a small card, for the start and the end of a presentation. */
export function DedicationCard() {
  return (
    <div role="note" className="pointer-events-none w-max max-w-[calc(100vw-24px)]">
      <Seal scale={1.15} />
    </div>
  );
}
