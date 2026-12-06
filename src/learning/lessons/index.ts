import { useEffect, useState } from 'react';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/locales';
import type { Lesson, LessonCollection } from './lesson.types';

/**
 * English lessons live in src/learning/lessons/en (the base content).
 * Translated lessons live inside each language folder
 * (src/i18n/locales/<code>/lessons.ts) and are picked up automatically.
 * A missing translation falls back to the English lesson.
 */
const cache = new Map<string, LessonCollection>();

async function loadFor(code: string): Promise<LessonCollection> {
  if (code === DEFAULT_LOCALE) return (await import('./en')).lessons;
  const locale = LOCALES.find((l) => l.code === code);
  return (await locale?.load())?.lessons ?? {};
}

export async function loadLessons(locale: string): Promise<LessonCollection> {
  if (!cache.has(locale)) cache.set(locale, await loadFor(locale));
  return cache.get(locale)!;
}

/** Resolves a lesson in the requested locale with English fallback. `undefined` = not written. */
export function useLesson(topicId: string, locale: string): { lesson: Lesson | undefined; loading: boolean } {
  const [state, setState] = useState<{ key: string; lesson: Lesson | undefined } | null>(null);
  const key = `${locale}:${topicId}`;

  useEffect(() => {
    let alive = true;
    (async () => {
      const local = await loadLessons(locale);
      const lesson = local[topicId] ?? (locale === DEFAULT_LOCALE ? undefined : (await loadLessons(DEFAULT_LOCALE))[topicId]);
      if (alive) setState({ key, lesson });
    })();
    return () => {
      alive = false;
    };
  }, [key, locale, topicId]);

  return { lesson: state?.key === key ? state.lesson : undefined, loading: state?.key !== key };
}
