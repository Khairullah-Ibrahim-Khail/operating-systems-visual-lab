import type { UIMessages } from './locales/en/ui';
import type { LessonCollection } from '@/learning/lessons/lesson.types';

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export type TextDirection = 'ltr' | 'rtl';

/** Translation overlay for curriculum text. Anything omitted falls back to English. */
export interface CurriculumTranslation {
  modules?: Record<string, { title?: string; summary?: string }>;
  topics?: Record<
    string,
    {
      title?: string;
      description?: string;
      learningObjectives?: string[];
      /** Subtopic id → translated title. */
      subtopics?: Record<string, string>;
    }
  >;
}

/** Contents of `src/i18n/locales/<code>/meta.ts`. Loaded eagerly (it is tiny). */
export interface LocaleMeta {
  /** English name of the language, e.g. "Pashto". */
  name: string;
  /** Name of the language written in itself, e.g. "پښتو". */
  nativeName: string;
  dir: TextDirection;
}

/**
 * Contents of `src/i18n/locales/<code>/index.ts` (default export), loaded
 * lazily only when the language is selected. Only `ui` is required; every
 * other part is optional and falls back to English item by item.
 */
export interface LocaleBundle {
  ui: DeepPartial<UIMessages>;
  curriculum?: CurriculumTranslation;
  /** Translated lessons keyed by topic id. */
  lessons?: LessonCollection;
}

export interface LocaleDefinition extends LocaleMeta {
  /** BCP 47 code — the folder name, e.g. `en`, `ps`, `fa-AF`. */
  code: string;
  load: () => Promise<LocaleBundle>;
}
