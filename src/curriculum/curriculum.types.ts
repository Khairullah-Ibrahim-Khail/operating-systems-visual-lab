/**
 * Curriculum registry types.
 *
 * The registry is the single source of truth for what the laboratory teaches
 * and how complete each topic is. Overall completion is always *derived* from
 * the per-dimension statuses — it is never stored separately — so it cannot
 * drift out of sync with the actual work.
 */

/** Status of one dimension of work (content, diagram, animation, ...). */
export type WorkStatus = 'not-started' | 'in-progress' | 'completed' | 'not-applicable';

/** The independently tracked dimensions of a topic. */
export type WorkDimension = 'content' | 'diagram' | 'animation' | 'simulation' | 'testing';

export const WORK_DIMENSIONS: readonly WorkDimension[] = [
  'content',
  'diagram',
  'animation',
  'simulation',
  'testing',
] as const;

export interface TopicStatus {
  content: WorkStatus;
  diagram: WorkStatus;
  animation: WorkStatus;
  simulation: WorkStatus;
  testing: WorkStatus;
  /** Educational accuracy has been checked against references and tests. */
  verified: boolean;
  /**
   * Required whenever a dimension is `not-applicable`: the audit treats a
   * not-applicable dimension without a recorded reason as an error.
   */
  notApplicableReasons?: Partial<Record<WorkDimension, string>>;
}

/** Visual formats supported by the visualization engine (CLAUDE.md §5.1). */
export type VisualizationKind =
  | 'architecture'
  | 'flowchart'
  | 'state-diagram'
  | 'timeline'
  | 'gantt'
  | 'memory'
  | 'cpu'
  | 'queue'
  | 'resource-graph'
  | 'table'
  | 'disk'
  | 'network'
  | 'page-replacement'
  | 'file-explorer'
  | 'step-algorithm'
  | 'comparison'
  | 'math';

export interface Subtopic {
  id: string;
  title: string;
  description?: string;
}

export interface Topic {
  /** Globally unique, e.g. `m04-fcfs`. */
  id: string;
  moduleId: string;
  title: string;
  description: string;
  learningObjectives: string[];
  /** Topic ids that should be studied first. */
  prerequisites: string[];
  subtopics: Subtopic[];
  /** Visual formats this topic should use (planned or implemented). */
  visualizations: VisualizationKind[];
  /** Id of the interactive lab that simulates this topic, if any. */
  labId?: string;
  /**
   * The lab's own explanations (overview, step-by-step text, formulas) are this topic's
   * content, instead of a separate lesson page. Only valid with an implemented lab.
   */
  contentInLab?: boolean;
  status: TopicStatus;
}

/** Semantic color family used consistently across the UI (CLAUDE.md §9.3). */
export type ColorFamily = 'cpu' | 'process' | 'memory' | 'resource' | 'disk' | 'network' | 'security' | 'neutral';

export interface CurriculumModule {
  id: string;
  number: number;
  title: string;
  summary: string;
  color: ColorFamily;
  topics: Topic[];
}

/** Derived overall stage, matching the status vocabulary of CLAUDE.md §12.1. */
export type CompletionStage =
  | 'Not Started'
  | 'Content In Progress'
  | 'Content Completed'
  | 'Diagram Completed'
  | 'Animation Completed'
  | 'Simulation Completed'
  | 'Testing Completed'
  | 'Verified';
