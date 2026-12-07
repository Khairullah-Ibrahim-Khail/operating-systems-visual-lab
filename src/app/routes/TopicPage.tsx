import { labLink } from "@/curriculum/labLinks";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, FlaskConical } from "lucide-react";
import { adjacentTopics, getModule, getTopic } from "@/curriculum/registry";
import { useI18n } from "@/i18n/I18nProvider";
import { useLesson } from "@/learning/lessons";
import { LessonView } from "@/learning/lessons/LessonView";
import { familyClasses } from "@/shared/components/ui";
import { LoadingBlock } from "@/shared/components/LoadingBlock";
import { getLab } from "../labs";
import { NotFoundPage } from "./NotFoundPage";

export function TopicPage() {
  const { topicId = "" } = useParams();
  const { t, topic: localize, module: localizeModule, locale } = useI18n();
  const raw = getTopic(topicId);
  const { lesson, loading } = useLesson(topicId, locale.code);
  if (!raw) return <NotFoundPage />;

  const tp = localize(raw);
  const mod = getModule(raw.moduleId)!;
  const fam = familyClasses[mod.color];
  const { prev, next } = adjacentTopics(raw.id);
  const lab = raw.labId ? getLab(raw.labId) : undefined;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        to={`/module/${mod.id}`}
        className={`text-xs font-semibold uppercase tracking-widest ${fam.text} hover:underline`}
      >
        {t("nav.module", { n: mod.number })} · {localizeModule(mod).title}
      </Link>
      <h1 className="mt-1 text-3xl font-bold uppercase tracking-[0.04em] text-ink">{tp.title}</h1>
      {/* A topic with its own easy introduction starts with that, not the curriculum's short definition. */}
      {!lesson && (
        <p className="mt-2 text-lg leading-relaxed text-muted">
          {tp.description}
        </p>
      )}

      {lab && (
        <Link
          to={labLink(lab.id, raw.id)}
                    className="mt-5 inline-flex items-center gap-2 bg-play px-4 py-2.5 text-xs font-bold uppercase tracking-[0.1em] text-white hover:opacity-90"
        >
          <FlaskConical size={16} aria-hidden /> {t("topic.openLab")}
        </Link>
      )}

      <div className="mt-8">
        {loading ? (
          <LoadingBlock />
        ) : lesson ? (
          <LessonView lesson={lesson} />
        ) : (
          !lab && (
            <p className="text-sm text-muted">{t("topic.notYetWritten")}</p>
          )
        )}
      </div>

      <nav
        className="mt-12 flex justify-between gap-4 border-t border-border pt-6 text-sm"
        aria-label={t("nav.curriculum")}
      >
        {prev ? (
          <Link
            to={`/topic/${prev.id}`}
            className="flex max-w-[45%] items-center gap-2 text-muted hover:text-text"
          >
            <ArrowLeft
              size={16}
              className="shrink-0 rtl:rotate-180"
              aria-hidden
            />
            <span>
              <span className="block text-xs">{t("nav.previous")}</span>
              {localize(prev).title}
            </span>
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link
            to={`/topic/${next.id}`}
            className="flex max-w-[45%] items-center gap-2 text-end text-muted hover:text-text"
          >
            <span>
              <span className="block text-xs">{t("nav.next")}</span>
              {localize(next).title}
            </span>
            <ArrowRight
              size={16}
              className="shrink-0 rtl:rotate-180"
              aria-hidden
            />
          </Link>
        )}
      </nav>
    </div>
  );
}
