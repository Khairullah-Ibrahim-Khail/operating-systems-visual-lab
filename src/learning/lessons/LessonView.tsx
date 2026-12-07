import { Fragment, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FlaskConical, Info, Lightbulb, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { LoadingBlock } from '@/shared/components/LoadingBlock';
import { VISUALS } from '@/visualizations/registry';
import type { Lesson, LessonBlock } from './lesson.types';

/** Renders `code` and **bold** inline markup; everything else is plain text. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('`') && p.endsWith('`') ? (
          <code key={i}>{p.slice(1, -1)}</code>
        ) : p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function H({ children }: { children: ReactNode }) {
    return <h2 className="mb-2 mt-8 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">{children}</h2>;
}

function Block({ block }: { block: LessonBlock }) {
  const { t } = useI18n();
  const heading = 'heading' in block && block.heading ? <H>{t(block.heading)}</H> : null;

  switch (block.kind) {
    case 'text':
      return (
        <section>
          {heading}
          {block.paragraphs.map((p) => (
            <p key={p}>
              <RichText text={p} />
            </p>
          ))}
        </section>
      );
    case 'list': {
      const L = block.ordered ? 'ol' : 'ul';
      return (
        <section>
          {heading}
          <L>
            {block.items.map((it) => (
              <li key={it}>
                <RichText text={it} />
              </li>
            ))}
          </L>
        </section>
      );
    }
    case 'formula':
      return (
        <section>
          {heading ?? <H>{t('topic.sections.formula')}</H>}
          <div className="space-y-2">
            {block.formulas.map((f) => (
                            <div key={f.expr} className="border border-hair bg-panel p-3">
                <div className="font-mono text-base font-bold text-ink" dir="ltr">
                  {f.expr}
                </div>
                                <div className="mt-1 text-[13px] text-ink-soft">
                  <RichText text={f.meaning} />
                </div>
              </div>
            ))}
          </div>
        </section>
      );
    case 'pros-cons':
      return (
        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-success/30 bg-success/5 p-4">
            <h3 className="mb-2 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.1em] text-success">
              <ThumbsUp size={16} aria-hidden /> {t('topic.sections.advantages')}
            </h3>
            <ul>
              {block.advantages.map((a) => (
                <li key={a}>
                  <RichText text={a} />
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-danger/30 bg-danger/5 p-4">
            <h3 className="mb-2 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.1em] text-danger">
              <ThumbsDown size={16} aria-hidden /> {t('topic.sections.disadvantages')}
            </h3>
            <ul>
              {block.disadvantages.map((a) => (
                <li key={a}>
                  <RichText text={a} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      );
    case 'callout': {
            // Same look as the labs' "In real systems" box.
      const tone = {
        note: { cls: 'border-ink-soft/50', icon: <Info size={15} className="text-ink-soft" aria-hidden /> },
        warning: { cls: 'border-danger/60', icon: <AlertTriangle size={15} className="text-danger" aria-hidden /> },
        example: { cls: 'border-play/70', icon: <Lightbulb size={15} className="text-play" aria-hidden /> },
      }[block.tone];
      return (
        <aside className={`my-6 border-s-2 bg-xbg px-4 py-3 text-[13.5px] text-ink ${tone.cls}`}>
          {block.title && (
            <h3 className="mb-1 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.1em] text-ink">
              {tone.icon} {block.title}
            </h3>
          )}
          {block.paragraphs.map((p) => (
            <p key={p} className="!my-1">
              <RichText text={p} />
            </p>
          ))}
        </aside>
      );
    }
    case 'visual': {
      const Visual = VISUALS[block.visual];
      if (!Visual) return null;
      return (
        <section>
          {heading}
          <figure className="my-4">
            <Suspense fallback={<LoadingBlock />}>
              <Visual {...block.props} />
            </Suspense>
            {block.caption && <figcaption className="mt-2 text-center text-sm text-muted">{block.caption}</figcaption>}
          </figure>
        </section>
      );
    }
    case 'lab':
      return (
        <div className="my-6">
          <Link
            to={`/lab/${block.labId}${block.query ? `?${block.query}` : ''}`}
                        className="inline-flex items-center gap-2 border border-active px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] text-play hover:bg-play/10"
          >
            <FlaskConical size={16} aria-hidden /> {block.label ?? t('topic.sections.tryIt')}
          </Link>
        </div>
      );
  }
}

export function LessonView({ lesson }: { lesson: Lesson }) {
  const { t } = useI18n();
  return (
        <article className="prose-lesson text-[14px] text-ink">
      <p className="text-[15px]">
        <RichText text={lesson.intro} />
      </p>
      {lesson.blocks.map((b, i) => (
        <Block key={i} block={b} />
      ))}
      {lesson.summary.length > 0 && (
                <section className="mt-8 border border-hair bg-panel p-5">
          <h2 className="mb-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">{t('topic.sections.summary')}</h2>
          <ul>
            {lesson.summary.map((s) => (
              <li key={s}>
                <RichText text={s} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
