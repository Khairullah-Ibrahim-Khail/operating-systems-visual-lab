import { Link, useParams } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { getModule } from '@/curriculum/registry';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { Card, familyClasses } from '@/shared/components/ui';
import { getLab } from '../labs';
import { NotFoundPage } from './NotFoundPage';

export function ModulePage() {
  const { moduleId = '' } = useParams();
  const { t, module: localize } = useI18n();
  const raw = getModule(moduleId);
  if (!raw) return <NotFoundPage message={t('module.notFound')} />;

  const m = localize(raw);
  const fam = familyClasses[m.color];
  const labs = [...new Set(raw.topics.map((tp) => tp.labId).filter((x): x is string => !!x))].map(getLab).filter((l) => !!l);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <p className={`text-xs font-semibold uppercase tracking-widest ${fam.text}`}>{t('nav.module', { n: m.number })}</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">{m.title}</h1>
      <p className="mt-3 leading-relaxed text-muted">{m.summary}</p>

      {labs.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {labs.map((lab) => (
            <Link key={lab.id} to={`/lab/${lab.id}`} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast hover:opacity-90">
              <FlaskConical size={16} aria-hidden /> {t(`${lab.messages}.title` as MessageKey)}
            </Link>
          ))}
        </div>
      )}

      <Card className="mt-8 divide-y divide-border">
        {m.topics.map((tp, i) => (
          <Link key={tp.id} to={`/topic/${tp.id}`} className="flex items-start gap-3 p-4 hover:bg-surface-2">
            <span className="tabular mt-0.5 w-6 shrink-0 font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{tp.title}</span>
              <span className="mt-0.5 block text-sm text-muted">{tp.description}</span>
            </span>
            {tp.labId && getLab(tp.labId) && <FlaskConical size={15} className="mt-1 shrink-0 text-accent" aria-label={t('topic.openLab')} />}
          </Link>
        ))}
      </Card>
    </div>
  );
}
