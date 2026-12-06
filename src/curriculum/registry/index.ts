import type { CompletionStage, CurriculumModule, Topic, WorkStatus } from '../curriculum.types';
import { module01 } from '../modules/m01-introduction';
import { module02 } from '../modules/m02-architecture';
import { module03 } from '../modules/m03-process-management';
import { module04 } from '../modules/m04-cpu-scheduling';
import { module05 } from '../modules/m05-threads';
import { module06 } from '../modules/m06-synchronization';
import { module07 } from '../modules/m07-deadlocks';
import { module08 } from '../modules/m08-memory-management';
import { module09 } from '../modules/m09-virtual-memory';
import { module10 } from '../modules/m10-file-systems';
import { module11 } from '../modules/m11-io-management';
import { module12 } from '../modules/m12-disk-storage';
import { module13 } from '../modules/m13-security';
import { module14 } from '../modules/m14-virtualization';
import { module15 } from '../modules/m15-distributed';
import { module16 } from '../modules/m16-realtime';
import { module17 } from '../modules/m17-linux-windows';
import { module18 } from '../modules/m18-advanced';

/** The complete curriculum, in teaching order. */
export const curriculum: readonly CurriculumModule[] = [
  module01, module02, module03, module04, module05, module06,
  module07, module08, module09, module10, module11, module12,
  module13, module14, module15, module16, module17, module18,
];

export const allTopics: readonly Topic[] = curriculum.flatMap((m) => m.topics);

const topicIndex = new Map(allTopics.map((t) => [t.id, t]));
const moduleIndex = new Map(curriculum.map((m) => [m.id, m]));

export const getTopic = (id: string): Topic | undefined => topicIndex.get(id);
export const getModule = (id: string): CurriculumModule | undefined => moduleIndex.get(id);
export const topicsForLab = (labId: string): Topic[] => allTopics.filter((t) => t.labId === labId);

/** Neighbouring topics within the whole curriculum, for previous/next navigation. */
export function adjacentTopics(id: string): { prev?: Topic; next?: Topic } {
  const i = allTopics.findIndex((t) => t.id === id);
  if (i < 0) return {};
  return { prev: allTopics[i - 1], next: allTopics[i + 1] };
}

/** Topics that list `id` as a prerequisite. */
export const dependentsOf = (id: string): Topic[] => allTopics.filter((t) => t.prerequisites.includes(id));

export const isDone = (s: WorkStatus) => s === 'completed' || s === 'not-applicable';

/**
 * Derives the overall stage of a topic from its dimension statuses.
 * Stages are cumulative: a topic is only "Animation Completed" if its content
 * and diagram are also done (or genuinely not applicable).
 */
export function deriveStage(topic: Topic): CompletionStage {
  const s = topic.status;
  const all = [s.content, s.diagram, s.animation, s.simulation, s.testing];
  if (all.every((x) => x === 'not-started' || x === 'not-applicable')) return 'Not Started';
  if (!isDone(s.content)) return 'Content In Progress';
  if (!isDone(s.diagram)) return 'Content Completed';
  if (!isDone(s.animation)) return 'Diagram Completed';
  if (!isDone(s.simulation)) return 'Animation Completed';
  if (!isDone(s.testing)) return 'Simulation Completed';
  if (!s.verified) return 'Testing Completed';
  return 'Verified';
}

/** A topic is complete only when every applicable dimension is done. */
export const isTopicComplete = (topic: Topic) => {
  const s = topic.status;
  return [s.content, s.diagram, s.animation, s.simulation, s.testing].every(isDone);
};

export interface CurriculumStats {
  modules: number;
  topics: number;
  subtopics: number;
  completeTopics: number;
  verifiedTopics: number;
  /** Mean fraction of applicable dimensions done, across all topics (0–1). */
  completion: number;
}

export function computeStats(topics: readonly Topic[]): CurriculumStats {
  let dimDone = 0;
  let dimTotal = 0;
  for (const t of topics) {
    for (const v of [t.status.content, t.status.diagram, t.status.animation, t.status.simulation, t.status.testing]) {
      if (v === 'not-applicable') continue;
      dimTotal += 1;
      if (v === 'completed') dimDone += 1;
    }
  }
  return {
    modules: new Set(topics.map((t) => t.moduleId)).size,
    topics: topics.length,
    subtopics: topics.reduce((n, t) => n + t.subtopics.length, 0),
    completeTopics: topics.filter(isTopicComplete).length,
    verifiedTopics: topics.filter((t) => isTopicComplete(t) && t.status.verified).length,
    completion: dimTotal === 0 ? 0 : dimDone / dimTotal,
  };
}
