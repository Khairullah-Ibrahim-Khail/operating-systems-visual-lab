import { useMemo, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { ChevronDown, FlaskConical } from 'lucide-react';
import { curriculum } from '@/curriculum/registry';
import { useI18n } from '@/i18n/I18nProvider';
import { familyClasses } from '@/shared/components/ui';

export function CurriculumSidebar({ id }: { id: string }) {
  const { t, module: localizeModule } = useI18n();
  const { topicId, moduleId } = useParams();
  const [query, setQuery] = useState('');
  const activeModule = topicId?.split('-')[0] ?? moduleId;
  const [open, setOpen] = useState<Set<string>>(() => new Set(activeModule ? [activeModule] : ['m04']));

  const modules = useMemo(() => curriculum.map(localizeModule), [localizeModule]);
  const q = query.trim().toLowerCase();

  const toggle = (mid: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(mid)) n.delete(mid);
      else n.add(mid);
      return n;
    });

  return (
    <nav id={id} aria-label={t('nav.curriculum')} className="p-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('nav.searchTopics')}
        aria-label={t('nav.searchTopics')}
        className="mb-3 w-full rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-sm placeholder:text-muted"
      />
      <ul className="space-y-1">
        {modules.map((m) => {
          const topics = q ? m.topics.filter((tp) => tp.title.toLowerCase().includes(q)) : m.topics;
          if (q && topics.length === 0) return null;
          const expanded = q.length > 0 || open.has(m.id);
          const fam = familyClasses[m.color];
          return (
            <li key={m.id}>
              <div className="flex items-center">
                <NavLink
                  to={`/module/${m.id}`}
                  className={({ isActive }) =>
                    `flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${isActive ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2'}`
                  }
                >
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-bold ${fam.soft} ${fam.text}`}>{m.number}</span>
                  <span className="truncate">{m.title}</span>
                </NavLink>
                <button
                  onClick={() => toggle(m.id)}
                  aria-expanded={expanded}
                  aria-label={`${m.title} — ${t('nav.topicsCount', { n: m.topics.length })}`}
                  className="rounded p-1 text-muted hover:bg-surface-2"
                >
                  <ChevronDown size={16} className={`transition-transform ${expanded ? '' : '-rotate-90 rtl:rotate-90'}`} />
                </button>
              </div>
              {expanded && (
                <ul className="mb-2 ms-5 mt-1 space-y-0.5 border-s border-border ps-2">
                  {topics.map((tp) => {
                    return (
                      <li key={tp.id}>
                        <NavLink
                          to={`/topic/${tp.id}`}
                          className={({ isActive }) =>
                            `flex items-center gap-2 rounded-md px-2 py-1 text-[13px] leading-snug ${isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-text'}`
                          }
                        >
                          <span className="min-w-0 flex-1">{tp.title}</span>
                          {tp.labId && <FlaskConical size={12} className="shrink-0 opacity-60" aria-hidden />}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
