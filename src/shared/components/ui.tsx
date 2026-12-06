import type { ReactNode } from 'react';
import type { ColorFamily, WorkStatus } from '@/curriculum/curriculum.types';
import { useI18n } from '@/i18n/I18nProvider';

/** Literal class names per color family (kept literal so Tailwind can see them). */
export const familyClasses: Record<ColorFamily, { text: string; bg: string; soft: string; border: string }> = {
  cpu: { text: 'text-cpu', bg: 'bg-cpu', soft: 'bg-cpu/10', border: 'border-cpu/40' },
  process: { text: 'text-process', bg: 'bg-process', soft: 'bg-process/10', border: 'border-process/40' },
  memory: { text: 'text-memory', bg: 'bg-memory', soft: 'bg-memory/10', border: 'border-memory/40' },
  resource: { text: 'text-resource', bg: 'bg-resource', soft: 'bg-resource/10', border: 'border-resource/40' },
  disk: { text: 'text-disk', bg: 'bg-disk', soft: 'bg-disk/10', border: 'border-disk/40' },
  network: { text: 'text-network', bg: 'bg-network', soft: 'bg-network/10', border: 'border-network/40' },
  security: { text: 'text-security', bg: 'bg-security', soft: 'bg-security/10', border: 'border-security/40' },
  neutral: { text: 'text-neutral', bg: 'bg-neutral', soft: 'bg-neutral/10', border: 'border-neutral/40' },
};

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-border bg-surface ${className}`}>{children}</div>;
}

export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-3 text-lg font-semibold tracking-tight">
      {children}
    </h2>
  );
}

/**
 * Status marker that uses shape as well as color: filled = completed,
 * half = in progress, ring = not started, dash = not applicable.
 */
export function StatusDot({ status, size = 10 }: { status: WorkStatus | 'verified'; size?: number }) {
  const { t } = useI18n();
  const label = t(`status.${status}`);
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 10 10" role="img" aria-label={label} className="shrink-0">
      <title>{label}</title>
      {status === 'completed' || status === 'verified' ? (
        <circle cx="5" cy="5" r="4.5" fill="var(--success)" />
      ) : status === 'in-progress' ? (
        <>
          <circle cx="5" cy="5" r="4" fill="none" stroke="var(--active)" strokeWidth="1.2" />
          <path d="M5 1 A4 4 0 0 1 5 9 Z" fill="var(--active)" />
        </>
      ) : status === 'not-applicable' ? (
        <rect x="1.5" y="4.2" width="7" height="1.6" rx="0.8" fill="var(--muted)" />
      ) : (
        <circle cx="5" cy="5" r="4" fill="none" stroke="var(--idle)" strokeWidth="1.2" />
      )}
    </svg>
  );
}

export function ProgressBar({ value, label, colorClass = 'bg-accent' }: { value: number; label: string; colorClass?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
      <div className={`h-full rounded-full ${colorClass} transition-[width] duration-500`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Badge({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  disabled,
  className = '',
  ariaLabel,
  title,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  title?: string;
  type?: 'button' | 'submit';
}) {
  const styles = {
    primary: 'bg-accent text-accent-contrast hover:opacity-90 border-transparent',
    secondary: 'bg-surface border-border hover:bg-surface-2',
    ghost: 'border-transparent hover:bg-surface-2',
    danger: 'border-danger/40 text-danger hover:bg-danger/10',
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}
