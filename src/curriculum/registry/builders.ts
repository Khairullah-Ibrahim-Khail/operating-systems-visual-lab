import type { Subtopic, Topic, TopicStatus, VisualizationKind, WorkDimension, WorkStatus } from '../curriculum.types';

export const NOT_STARTED: TopicStatus = {
  content: 'not-started',
  diagram: 'not-started',
  animation: 'not-started',
  simulation: 'not-started',
  testing: 'not-started',
  verified: false,
};

export interface TopicOptions {
  prerequisites?: string[];
  subtopics?: Array<string | Subtopic>;
  visualizations?: VisualizationKind[];
  labId?: string;
  /** The lab's explanations are this topic's content (see Topic.contentInLab). */
  contentInLab?: boolean;
  status?: Partial<TopicStatus>;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Creates a topic for a module. `objectives` may be a single string or a list.
 * Subtopics given as plain strings get ids derived from the topic id.
 */
export function makeTopicFactory(moduleId: string) {
  return function t(
    slug: string,
    title: string,
    description: string,
    objectives: string | string[],
    opts: TopicOptions = {},
  ): Topic {
    const id = `${moduleId}-${slug}`;
    return {
      id,
      moduleId,
      title,
      description,
      learningObjectives: Array.isArray(objectives) ? objectives : [objectives],
      prerequisites: opts.prerequisites ?? [],
      subtopics: (opts.subtopics ?? []).map((s) =>
        typeof s === 'string' ? { id: `${id}--${slugify(s)}`, title: s } : s,
      ),
      visualizations: opts.visualizations ?? [],
      labId: opts.labId,
      ...(opts.contentInLab ? { contentInLab: true } : {}),
      status: { ...NOT_STARTED, ...opts.status },
    };
  };
}

/** Status for a dimension set, with not-applicable reasons recorded alongside. */
export function status(
  dims: Partial<Record<WorkDimension, WorkStatus>>,
  extra: { verified?: boolean; notApplicableReasons?: Partial<Record<WorkDimension, string>> } = {},
): Partial<TopicStatus> {
  return { ...dims, ...extra };
}

/** Everything implemented, simulated and tested against published references. */
export const FULLY_IMPLEMENTED: Partial<TopicStatus> = {
  content: 'completed',
  diagram: 'completed',
  animation: 'completed',
  simulation: 'completed',
  testing: 'completed',
  verified: true,
};
