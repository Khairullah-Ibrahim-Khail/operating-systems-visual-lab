import type { Lesson, LessonBlock } from '../lesson.types';

/** Compact way to write a lesson: intro, how it works, optional formulas / pros-cons, real systems, the lab, summary. */
export function lesson(
  topicId: string,
  intro: string,
  o: {
    how?: string[];
    formula?: Array<[string, string]>;
    pros?: string[];
    cons?: string[];
    real?: string;
    lab?: string;
    note?: string;
    summary: string[];
  },
): Lesson {
  const blocks: LessonBlock[] = [];
  if (o.how?.length) blocks.push({ kind: 'list', heading: 'topic.sections.how', items: o.how });
  if (o.formula?.length) blocks.push({ kind: 'formula', formulas: o.formula.map(([expr, meaning]) => ({ expr, meaning })) });
  if (o.pros?.length || o.cons?.length) blocks.push({ kind: 'pros-cons', advantages: o.pros ?? [], disadvantages: o.cons ?? [] });
  if (o.note) blocks.push({ kind: 'callout', tone: 'warning', title: 'Watch out', paragraphs: [o.note] });
  if (o.real) blocks.push({ kind: 'callout', tone: 'note', title: 'In Linux and Windows', paragraphs: [o.real] });
  if (o.lab) blocks.push({ kind: 'callout', tone: 'example', title: 'In the lab', paragraphs: [o.lab] });
  return { topicId, intro, blocks, summary: o.summary };
}

export const collect = (list: Lesson[]) => Object.fromEntries(list.map((l) => [l.topicId, l]));
