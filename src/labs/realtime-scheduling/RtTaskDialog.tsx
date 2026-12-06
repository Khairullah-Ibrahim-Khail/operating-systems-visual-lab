import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { RT_LIMITS, type RtIssue, type RtTask } from '@/simulations/realtime/engine';
import { Button } from '@/shared/components/ui';

const cell = 'tabular w-16 rounded-md border bg-surface px-2 py-1 text-sm';

/** Edits the periodic task set (C, T, optional D and phase); applied only when valid. */
export function RtTaskDialog({ tasks, onApply, onClose, validate }: { tasks: RtTask[]; onApply: (t: RtTask[]) => void; onClose: () => void; validate: (t: RtTask[]) => RtIssue[] }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(() => tasks.map((x) => ({ ...x })));
  const issues = useMemo(() => validate(draft), [draft, validate]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const bad = (row: number, field: RtIssue['field']) => issues.some((i) => i.row === row && i.field === field);
  const num = (v: string) => (v === '' ? Number.NaN : Number(v));
  const set = (row: number, patch: Partial<RtTask>) => setDraft((d) => d.map((x, i) => (i === row ? { ...x, ...patch } : x)));
  const add = () => {
    let n = draft.length + 1;
    while (draft.some((x) => x.id === `T${n}`)) n++;
    setDraft((d) => [...d, { id: `T${n}`, c: 1, t: 10 }]);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t('rt.editTasks')} className="w-full max-w-xl rounded-xl border border-border bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="font-semibold">{t('rt.editTasks')}</h2>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-surface-2" aria-label={t('common.close')}>
            <X size={18} />
          </button>
        </div>
        <div className="space-y-3 p-4">
          <p className="text-sm text-muted">{t('rt.editHint')}</p>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-1 py-1 text-start">{t('rt.col.task')}</th>
                <th className="px-1 py-1 text-start" title={t('rt.hint.c')}>C</th>
                <th className="px-1 py-1 text-start" title={t('rt.hint.t')}>T</th>
                <th className="px-1 py-1 text-start" title={t('rt.hint.d')}>D</th>
                <th className="px-1 py-1 text-start" title={t('rt.hint.phase')}>{t('rt.col.phase')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.map((x, row) => (
                <tr key={row}>
                  <td className="px-1 py-1">
                    <input value={x.id} maxLength={6} onChange={(e) => set(row, { id: e.target.value })} className={`${cell} ${bad(row, 'id') ? 'border-danger' : 'border-border'}`} aria-label={`${t('rt.col.task')} ${row + 1}`} />
                  </td>
                  <td className="px-1 py-1">
                    <input type="number" min={1} value={Number.isFinite(x.c) ? x.c : ''} onChange={(e) => set(row, { c: num(e.target.value) })} className={`${cell} ${bad(row, 'c') ? 'border-danger' : 'border-border'}`} aria-label={`C ${x.id}`} />
                  </td>
                  <td className="px-1 py-1">
                    <input type="number" min={1} max={RT_LIMITS.maxPeriod} value={Number.isFinite(x.t) ? x.t : ''} onChange={(e) => set(row, { t: num(e.target.value) })} className={`${cell} ${bad(row, 't') ? 'border-danger' : 'border-border'}`} aria-label={`T ${x.id}`} />
                  </td>
                  <td className="px-1 py-1">
                    <input type="number" min={1} placeholder={String(x.t)} value={x.d ?? ''} onChange={(e) => set(row, { d: e.target.value === '' ? undefined : num(e.target.value) })} className={`${cell} ${bad(row, 'd') ? 'border-danger' : 'border-border'}`} aria-label={`D ${x.id}`} />
                  </td>
                  <td className="px-1 py-1">
                    <input type="number" min={0} placeholder="0" value={x.phase ?? ''} onChange={(e) => set(row, { phase: e.target.value === '' ? undefined : num(e.target.value) })} className={`${cell} ${bad(row, 'phase') ? 'border-danger' : 'border-border'}`} aria-label={`${t('rt.col.phase')} ${x.id}`} />
                  </td>
                  <td className="px-1 py-1">
                    <button onClick={() => setDraft((d) => d.filter((_, i) => i !== row))} className="rounded p-1 text-muted hover:text-danger" aria-label={t('lab.cpu.removeProcess', { id: x.id })}>
                      <X size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button onClick={add} disabled={draft.length >= RT_LIMITS.maxTasks}>
            <Plus size={15} aria-hidden /> {t('rt.addTask')}
          </Button>
          {issues.length > 0 && (
            <div role="alert" className="rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm">
              <p className="mb-1 flex items-center gap-2 font-semibold text-danger">
                <AlertTriangle size={15} aria-hidden /> {t('validation.title')}
              </p>
              <ul className="list-disc ps-5">
                {issues.map((i, n) => (
                  <li key={n}>{t(`rt.validation.${i.key}` as MessageKey, i.params)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="flex justify-end border-t border-border px-4 py-3">
          <Button variant="primary" onClick={() => onApply(draft)} disabled={issues.length > 0}>
            {t('explorer.done')}
          </Button>
        </div>
      </div>
    </div>
  );
}
