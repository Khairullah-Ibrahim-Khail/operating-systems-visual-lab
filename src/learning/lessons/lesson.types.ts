import type { MessageKey } from '@/i18n/translate';

/**
 * A lesson is pure, translatable data. Visual components are referenced by id
 * so the same diagram/simulation is reused by every language; only the text
 * is translated. Inline `code` in backticks and **bold** are rendered.
 */
export type SectionHeading = Extract<MessageKey, `topic.sections.${string}`>;

export type VisualId =
  | 'scheduling-overview'
  | 'metrics-timeline'
  | 'dispatcher'
  | 'preemption-comparison'
  | 'aging-comparison'
  | 'algorithm-comparison'
  | 'scheduler-preview'
  | 'realtime-preview';

export type LessonBlock =
  | { kind: 'text'; heading?: SectionHeading; paragraphs: string[] }
  | { kind: 'list'; heading?: SectionHeading; ordered?: boolean; items: string[] }
  | { kind: 'formula'; heading?: SectionHeading; formulas: Array<{ expr: string; meaning: string }> }
  | { kind: 'pros-cons'; advantages: string[]; disadvantages: string[] }
  | { kind: 'callout'; tone: 'note' | 'warning' | 'example'; title?: string; paragraphs: string[] }
  | { kind: 'visual'; heading?: SectionHeading; visual: VisualId; props?: Record<string, unknown>; caption?: string }
  | { kind: 'lab'; labId: string; query?: string; label?: string };

export interface Lesson {
  topicId: string;
  intro: string;
  blocks: LessonBlock[];
  summary: string[];
}

export type LessonCollection = Record<string, Lesson>;
