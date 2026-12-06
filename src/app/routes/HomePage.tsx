import { Link } from 'react-router-dom';
import { ArrowRight, FlaskConical } from 'lucide-react';
import { curriculum } from '@/curriculum/registry';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import { LABS } from '../labs';
import { Card, familyClasses } from '@/shared/components/ui';

export function HomePage() {
  const { t, module: localize } = useI18n();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <section className="mb-12 max-w-3xl">
        <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{t('home.heroTitle')}</h1>
        <p className="mt-4 text-base leading-relaxed text-muted">{t('home.heroBody')}</p>
      </section>

      {LABS.length > 0 && (
        <section className="mb-12" aria-labelledby="labs-title">
          <h2 id="labs-title" className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
            {t('home.availableLabs')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {LABS.map((lab) => (
              <Link key={lab.id} to={`/lab/${lab.id}`} className="group">
                <Card className="flex h-full items-start gap-4 p-5 transition-colors group-hover:border-accent/50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
                    <FlaskConical size={20} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t(`${lab.messages}.title` as MessageKey)}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted">{t(`${lab.messages}.description` as MessageKey)}</span>
                  </span>
                  <ArrowRight size={18} className="mt-1 text-muted transition-transform group-hover:translate-x-1 rtl:rotate-180" aria-hidden />
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="modules-title">
        <h2 id="modules-title" className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
          {t('home.modulesTitle')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {curriculum.map((raw) => {
            const m = localize(raw);
            const fam = familyClasses[m.color];
            return (
              <Link key={m.id} to={`/module/${m.id}`} className="group">
                <Card className="flex h-full gap-3 p-4 transition-colors group-hover:border-accent/50">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md font-mono text-xs font-bold ${fam.soft} ${fam.text}`}>{String(m.number).padStart(2, '0')}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{m.title}</span>
                    <span className="mt-1 line-clamp-2 block text-sm leading-relaxed text-muted">{m.summary}</span>
                  </span>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
