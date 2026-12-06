import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { PRIORITY_RANGE, priorityKind, type ProcessSpec, type SchedulerConfig } from '@/simulations/cpu-scheduling/types';
import type { ValidationIssue } from '@/simulations/core/types';
import { LIMITS } from '@/simulations/cpu-scheduling/validate';
import { Button } from '@/shared/components/ui';
import type { ProcessColorMap } from '@/visualizations/processes/processColors';

interface Props {
  processes: ProcessSpec[];
  onChange: (p: ProcessSpec[]) => void;
  config: SchedulerConfig;
  issues: ValidationIssue[];
  colors: ProcessColorMap;
}

export function ProcessTableEditor({ processes, onChange, config, issues, colors }: Props) {
  const { t } = useI18n();
  const pKind = priorityKind(config.algorithm);
  const showPriority = pKind !== null;
  const [pMin, pMax] = pKind ? PRIORITY_RANGE[pKind] : [0, 0];
  const pLabel = pKind ? t(`lab.cpu.priorityKind.${pKind}`) : '';
  const showQueue = config.algorithm === 'mlq';
  const hasIssue = (row: number, field: string) => issues.some((i) => i.row === row && i.field === field);

  // Bursts are typed as text ("4 3 2" = CPU 4, I/O 3, CPU 2); keep what the user typed while editing.
  const [rawBursts, setRawBursts] = useState<Record<number, string>>({});
  const burstText = (p: ProcessSpec, row: number) => rawBursts[row] ?? (p.bursts?.length ? p.bursts.join(' ') : Number.isFinite(p.burst) ? String(p.burst) : '');
  const updateBursts = (row: number, text: string) => {
    setRawBursts((r) => ({ ...r, [row]: text }));
    const nums = text.trim() === '' ? [] : text.trim().split(/[\s,]+/).map(Number);
    onChange(
      processes.map((p, i) =>
        i !== row ? p : nums.length <= 1 ? { ...p, burst: nums.length ? nums[0] : Number.NaN, bursts: undefined } : { ...p, burst: nums[0], bursts: nums },
      ),
    );
  };

  const update = (row: number, field: keyof ProcessSpec, raw: string) => {
    const next = processes.map((p, i) => {
      if (i !== row) return p;
      if (field === 'id') return { ...p, id: raw };
      return { ...p, [field]: raw === '' ? Number.NaN : Number(raw) };
    });
    onChange(next);
  };

  const add = () => {
    let n = processes.length + 1;
    while (processes.some((p) => p.id === `P${n}`)) n++;
    const lastArrival = processes.length ? Math.max(...processes.map((p) => (Number.isFinite(p.arrival) ? p.arrival : 0))) : 0;
    onChange([...processes, { id: `P${n}`, arrival: lastArrival + 1, burst: 3, priority: 1, queue: 0 }]);
  };

  const cell = (row: number, field: string) =>
    `tabular w-full min-w-[3.5rem] rounded-md border bg-surface px-2 py-1 text-sm ${hasIssue(row, field) ? 'border-danger ring-1 ring-danger' : 'border-border'}`;

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-start text-xs uppercase tracking-wide text-muted">
              <th className="px-1 py-1 text-start font-medium">{t('lab.cpu.colId')}</th>
              <th className="px-1 py-1 text-start font-medium">{t('lab.cpu.colArrival')}</th>
              <th className="px-1 py-1 text-start font-medium">{t('lab.cpu.colBurst')}</th>
              {showPriority && (
                <th className="px-1 py-1 text-start font-medium" title={t(`lab.cpu.priorityHint.${pKind!}`)}>
                  {pLabel} <span className="normal-case tracking-normal">({pMin}…{pMax})</span>
                </th>
              )}
              {showQueue && <th className="px-1 py-1 text-start font-medium">{t('lab.cpu.colQueue')}</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {processes.map((p, row) => (
              <tr key={row}>
                <td className="px-1 py-1">
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: colors[p.id]?.fill ?? 'var(--idle)' }} aria-hidden />
                    <input value={p.id} onChange={(e) => update(row, 'id', e.target.value)} className={cell(row, 'id')} aria-label={`${t('lab.cpu.colId')} ${row + 1}`} maxLength={8} />
                  </div>
                </td>
                <td className="px-1 py-1">
                  <input type="number" min={0} max={LIMITS.maxArrival} value={Number.isFinite(p.arrival) ? p.arrival : ''} onChange={(e) => update(row, 'arrival', e.target.value)} className={cell(row, 'arrival')} aria-label={`${t('lab.cpu.colArrival')} ${p.id}`} />
                </td>
                <td className="px-1 py-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={burstText(p, row)}
                    onChange={(e) => updateBursts(row, e.target.value)}
                    placeholder="4 3 2"
                    title={t('lab.cpu.burstsHint')}
                    className={`${cell(row, 'burst')} min-w-[6.5rem]`}
                    aria-label={`${t('lab.cpu.colBurst')} ${p.id}`}
                  />
                </td>
                {showPriority && (
                  <td className="px-1 py-1">
                    <input type="number" min={pMin} max={pMax} value={Number.isFinite(p.priority) ? p.priority : ''} onChange={(e) => update(row, 'priority', e.target.value)} className={cell(row, 'priority')} aria-label={`${pLabel} ${p.id}`} title={t(`lab.cpu.priorityHint.${pKind!}`)} />
                  </td>
                )}
                {showQueue && (
                  <td className="px-1 py-1">
                    <input type="number" min={0} max={config.mlqQueues.length - 1} value={Number.isFinite(p.queue) ? p.queue : ''} onChange={(e) => update(row, 'queue', e.target.value)} className={cell(row, 'queue')} aria-label={`${t('lab.cpu.colQueue')} ${p.id}`} />
                  </td>
                )}
                <td className="px-1 py-1">
                  <button
                    onClick={() => {
                      setRawBursts({});
                      onChange(processes.filter((_, i) => i !== row));
                    }}
                    className="rounded p-1 text-muted/70 hover:bg-danger/10 hover:text-danger"
                    aria-label={t('lab.cpu.removeProcess', { id: p.id || row + 1 })}
                    title={t('lab.cpu.removeProcess', { id: p.id || row + 1 })}
                  >
                    <X size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button onClick={add} disabled={processes.length >= LIMITS.maxProcesses}>
          <Plus size={15} aria-hidden /> {t('lab.cpu.addProcess')}
        </Button>
      </div>
    </div>
  );
}
