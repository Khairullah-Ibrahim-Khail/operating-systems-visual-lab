import type { CurriculumModule, Topic } from '@/curriculum/curriculum.types';
import type { UIMessages } from './locales/en/ui';
import type { CurriculumTranslation, DeepPartial } from './types';

/** Dotted path to every string leaf of the UI messages, e.g. `nav.home`. */
export type MessageKey<T = UIMessages> = {
  [K in keyof T & string]: T[K] extends string ? K : T[K] extends object ? `${K}.${MessageKey<T[K]>}` : never;
}[keyof T & string];

export type MessageParams = Record<string, string | number>;

/**
 * Finds a message by its dotted path. A key may itself contain dots, such as 'start.three' in
 * step: { 'start.three': '…' }, so at each level the path is also tried as one longer key.
 */
function lookup(obj: unknown, path: string): string | undefined {
  if (obj == null || typeof obj !== 'object') return undefined;
  const rec = obj as Record<string, unknown>;
  if (typeof rec[path] === 'string') return rec[path] as string;
  const parts = path.split('.');
  for (let j = 1; j < parts.length; j++) {
    const head = parts.slice(0, j).join('.');
    if (!(head in rec)) continue;
    const found = lookup(rec[head], parts.slice(j).join('.'));
    if (found !== undefined) return found;
  }
  return undefined;
}

export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/**
 * Resolves a key in the active locale, falling back to English, then to the
 * key itself (so a missing string is visible instead of blank).
 */
export function translate(
  messages: DeepPartial<UIMessages> | undefined,
  fallback: UIMessages,
  key: string,
  params?: MessageParams,
): string {
  const raw = lookup(messages, key) ?? lookup(fallback, key) ?? key;
  return interpolate(raw, params);
}

export function localizeTopic(topic: Topic, tr?: CurriculumTranslation): Topic {
  const o = tr?.topics?.[topic.id];
  if (!o) return topic;
  return {
    ...topic,
    title: o.title ?? topic.title,
    description: o.description ?? topic.description,
    learningObjectives: o.learningObjectives?.length ? o.learningObjectives : topic.learningObjectives,
    subtopics: topic.subtopics.map((s) => ({ ...s, title: o.subtopics?.[s.id] ?? s.title })),
  };
}

export function localizeModule(mod: CurriculumModule, tr?: CurriculumTranslation): CurriculumModule {
  const o = tr?.modules?.[mod.id];
  return {
    ...mod,
    title: o?.title ?? mod.title,
    summary: o?.summary ?? mod.summary,
    topics: mod.topics.map((t) => localizeTopic(t, tr)),
  };
}
