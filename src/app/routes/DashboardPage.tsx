import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { allTopics, computeStats, curriculum, isTopicComplete } from '@/curriculum/registry';
import { auditCurriculum, summarizeAudit, type AuditSeverity } from '@/curriculum/audit';
import { useI18n } from '@/i18n/I18nProvider';
import { loadLessons } from '@/learning/lessons';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { Card, ProgressBar, familyClasses } from '@/shared/components/ui';
import { LoadingBlock } from '@/shared/components/LoadingBlock';
import { IMPLEMENTED_LAB_IDS } from '../labs';

function Stat({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) {
  return (
    <Card className="p-4">
      <div className={`tabular text-2xl font-bold ${tone}`}>{value}</div>
      <div className="mt-1 text-xs text-muted">{label}</div>
    </Card>
  );
}

export default function DashboardPage() {
  const { t, module: localize, formatNumber } = useI18n();
  const [lessonIds, setLessonIds] = useState<Set<string> | null>(null);
  const [filter, setFilter] = useState<AuditSeverity | 'all'>('error');

  useEffect(() => {
    loadLessons(DEFAULT_LOCALE).then((l) => setLessonIds(new Set(Object.keys(l))));
  }, []);

  const findings = useMemo(
    () => (lessonIds ? auditCurriculum(curriculum, { lessonTopicIds: lessonIds, implementedLabIds: IMPLEMENTED_LAB_IDS }) : []),
    [lessonIds],
  );
  if (!lessonIds) return <LoadingBlock />;

  const stats = computeStats(allTopics);
  const summary = summarizeAudit(findings);
  const applicableMissing = (dim: 'diagram' | 'animation' | 'simulation' | 'testing') =>
    allTopics.filter((tp) => tp.status[dim] !== 'completed' && tp.status[dim] !== 'not-applicable').length;
  const shown = filter === 'all' ? findings : findings.filter((f) => f.severity === filter);
  const pct = stats.completion * 100;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('dashboard.title')}</h1>
      <p className="mt-2 max-w-3xl leading-relaxed text-muted">{t('dashboard.intro')}</p>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label={t('dashboard.modules')} value={stats.modules} />
        <Stat label={t('dashboard.topics')} value={stats.topics} />
        <Stat label={t('dashboard.subtopics')} value={stats.subtopics} />
        <Stat label={t('dashboard.complete')} value={stats.completeTopics} tone="text-success" />
        <Stat label={t('dashboard.incomplete')} value={stats.topics - stats.completeTopics} />
        {/* Never round up to 100% while anything remains. */}
        <Stat label={t('dashboard.overall')} value={`${formatNumber(pct < 100 ? Math.floor(pct * 10) / 10 : 100, 1)}%`} tone="text-cpu" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('dashboard.withoutDiagram')} value={applicableMissing('diagram')} />
        <Stat label={t('dashboard.withoutAnimation')} value={applicableMissing('animation')} />
        <Stat label={t('dashboard.withoutSimulation')} value={applicableMissing('simulation')} />
        <Stat label={t('dashboard.untested')} value={applicableMissing('testing')} />
      </div>

      <h2 className="mb-3 mt-10 text-lg font-semibold">{t('dashboard.byModule')}</h2>
      <Card className="divide-y divide-border">
        {curriculum.map((raw) => {
          const m = localize(raw);
          const s = computeStats(raw.topics);
          const fam = familyClasses[m.color];
          return (
            <Link key={m.id} to={`/module/${m.id}`} className="grid grid-cols-[2rem_1fr] items-center gap-x-3 gap-y-1 p-3 hover:bg-surface-2 sm:grid-cols-[2rem_1fr_12rem_6rem]">
              <span className={`grid h-7 w-7 place-items-center rounded-md text-xs font-bold ${fam.soft} ${fam.text}`}>{m.number}</span>
              <span className="text-sm font-medium">{m.title}</span>
              <span className="col-start-2 sm:col-start-auto">
                <ProgressBar value={s.completion} label={m.title} colorClass={fam.bg} />
              </span>
              <span className="tabular col-start-2 text-xs text-muted sm:col-start-auto sm:text-end">
                {raw.topics.filter(isTopicComplete).length}/{raw.topics.length} · {formatNumber(s.completion * 100, 0)}%
              </span>
            </Link>
          );
        })}
      </Card>

      <h2 className="mb-3 mt-10 text-lg font-semibold">{t('dashboard.audit')}</h2>
      <div className="mb-3 grid grid-cols-3 gap-3">
        <Stat label={t('dashboard.auditErrors')} value={summary.errors} tone={summary.errors ? 'text-danger' : 'text-success'} />
        <Stat label={t('dashboard.auditMissing')} value={summary.missing} />
        <Stat label={t('dashboard.auditNA')} value={summary.notApplicable} />
      </div>
      {summary.errors === 0 && <p className="mb-3 text-sm font-medium text-success">{t('dashboard.noErrors')}</p>}

      <div className="mb-2 flex flex-wrap items-center gap-2" role="group" aria-label={t('dashboard.audit')}>
        {(
          [
            ['error', t('dashboard.filterErrors')],
            ['missing', t('dashboard.filterMissing')],
            ['info', t('dashboard.filterNA')],
            ['all', t('dashboard.filterAll')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`rounded-lg border px-3 py-1 text-sm ${filter === key ? 'border-accent bg-accent/10 text-accent' : 'border-border hover:bg-surface-2'}`}
          >
            {label}
          </button>
        ))}
        <span className="ms-auto text-xs text-muted">{t('dashboard.showing', { n: Math.min(shown.length, 300), total: shown.length })}</span>
      </div>
      <Card className="max-h-[32rem] divide-y divide-border overflow-y-auto">
        {shown.slice(0, 300).map((f, i) => (
          <div key={i} className="flex items-start gap-3 px-4 py-2 text-sm">
            <span
              className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                f.severity === 'error' ? 'bg-danger/15 text-danger' : f.severity === 'missing' ? 'bg-resource/15 text-resource' : 'bg-surface-3 text-muted'
              }`}
            >
              {f.severity === 'info' ? 'n/a' : f.severity}
            </span>
            <span className="min-w-0 flex-1">
              {f.topicId ? (
                <Link to={`/topic/${f.topicId}`} className="hover:underline">
                  {f.message}
                </Link>
              ) : (
                f.message
              )}
            </span>
          </div>
        ))}
      </Card>
    </div>
  );
}
