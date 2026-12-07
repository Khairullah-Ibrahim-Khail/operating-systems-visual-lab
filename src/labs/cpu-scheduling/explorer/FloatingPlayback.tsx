import { useRef, useState, type ReactNode } from "react";
import { GripVertical } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { readStorage, writeStorage } from "@/shared/utilities/storage";

const KEY = "osvl.playPos";
const DEFAULT = { fx: 0.5, fy: 0.97 };

/**
 * Playback controls floating over the scene. Drag the grip to move them anywhere inside the
 * panel; the position is kept as a fraction of the free space, so it survives resizing and
 * is remembered. Double-click the grip to put the controls back.
 */
export function FloatingPlayback({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ fx: number; fy: number }>(() => {
    try {
      const v = JSON.parse(readStorage(KEY) ?? "null");
      return v && Number.isFinite(v.fx) && Number.isFinite(v.fy)
        ? { fx: clamp01(v.fx), fy: clamp01(v.fy) }
        : DEFAULT;
    } catch {
      return DEFAULT;
    }
  });
  // Position = fraction of the free space (parent size − panel size), measured when a drag starts.
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
    w: number;
    h: number;
  } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const w = Math.max(0, parent.clientWidth - el.offsetWidth);
    const h = Math.max(0, parent.clientHeight - el.offsetHeight);
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      left: pos.fx * w,
      top: pos.fy * h,
      w,
      h,
    };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setPos({
      fx: d.w ? clamp01((d.left + e.clientX - d.x) / d.w) : 0.5,
      fy: d.h ? clamp01((d.top + e.clientY - d.y) / d.h) : 1,
    });
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setPos((p) => {
      writeStorage(KEY, JSON.stringify(p));
      return p;
    });
  };
  const reset = () => {
    setPos(DEFAULT);
    writeStorage(KEY, JSON.stringify(DEFAULT));
  };

  return (
    <div
      ref={ref}
      className="absolute z-20 flex items-stretch border border-hair bg-panel shadow-lg"
      style={{
        left: `${pos.fx * 100}%`,
        top: `${pos.fy * 100}%`,
        transform: `translate(${-pos.fx * 100}%, ${-pos.fy * 100}%)`,
      }}
    >
      <button
        type="button"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={reset}
        className="grid w-6 cursor-grab touch-none place-items-center border-e border-hair text-ink-soft hover:bg-xbg hover:text-ink active:cursor-grabbing"
        aria-label={t("playback.move")}
        title={t("playback.move")}
      >
        <GripVertical size={15} aria-hidden />
      </button>
      <div className="p-1.5">{children}</div>
    </div>
  );
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
