import type { CurriculumModule, Topic, WorkDimension } from './curriculum.types';
import { WORK_DIMENSIONS } from './curriculum.types';

export type AuditSeverity = 'error' | 'missing' | 'info';

export type AuditKind =
  | 'duplicate-id'
  | 'broken-prerequisite'
  | 'broken-lab'
  | 'missing-objectives'
  | 'missing-description'
  | `missing-${WorkDimension}`
  | 'not-applicable-without-reason'
  | 'content-claimed-without-lesson'
  | 'simulation-claimed-without-lab'
  | 'verified-but-incomplete';

export interface AuditFinding {
  severity: AuditSeverity;
  kind: AuditKind;
  topicId?: string;
  moduleId?: string;
  message: string;
}

/** What actually exists in the code base, so the audit can catch registry drift. */
export interface AuditContext {
  /** Topic ids that have a lesson in the base (English) locale. */
  lessonTopicIds: ReadonlySet<string>;
  /** Lab ids that are actually implemented and routable. */
  implementedLabIds: ReadonlySet<string>;
}

/**
 * Completeness audit (CLAUDE.md §12.3).
 *
 * - `error`: the registry is inconsistent with itself or with the code
 *   (broken links, claims of completion that the code does not back up).
 * - `missing`: applicable work that is not finished yet.
 * - `info`: work recorded as genuinely not applicable, with its reason.
 */
export function auditCurriculum(modules: readonly CurriculumModule[], ctx: AuditContext): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const topics: Topic[] = modules.flatMap((m) => m.topics);
  const ids = new Set<string>();

  for (const m of modules) {
    if (ids.has(m.id)) findings.push({ severity: 'error', kind: 'duplicate-id', moduleId: m.id, message: `Duplicate module id ${m.id}` });
    ids.add(m.id);
  }

  const topicIds = new Set<string>();
  for (const t of topics) {
    if (topicIds.has(t.id)) {
      findings.push({ severity: 'error', kind: 'duplicate-id', topicId: t.id, moduleId: t.moduleId, message: `Duplicate topic id ${t.id}` });
    }
    topicIds.add(t.id);
  }

  for (const t of topics) {
    const base = { topicId: t.id, moduleId: t.moduleId };

    for (const p of t.prerequisites) {
      if (!topicIds.has(p)) findings.push({ ...base, severity: 'error', kind: 'broken-prerequisite', message: `${t.id} lists unknown prerequisite ${p}` });
      if (p === t.id) findings.push({ ...base, severity: 'error', kind: 'broken-prerequisite', message: `${t.id} lists itself as a prerequisite` });
    }

    if (!t.description.trim()) findings.push({ ...base, severity: 'missing', kind: 'missing-description', message: `${t.title}: no description` });
    if (t.learningObjectives.filter((o) => o.trim()).length === 0) {
      findings.push({ ...base, severity: 'missing', kind: 'missing-objectives', message: `${t.title}: no learning objectives` });
    }

    for (const dim of WORK_DIMENSIONS) {
      const v = t.status[dim];
      if (v === 'not-applicable') {
        const reason = t.status.notApplicableReasons?.[dim];
        if (!reason?.trim()) {
          findings.push({ ...base, severity: 'error', kind: 'not-applicable-without-reason', message: `${t.title}: ${dim} marked not applicable without a recorded reason` });
        } else {
          findings.push({ ...base, severity: 'info', kind: `missing-${dim}`, message: `${t.title}: ${dim} not applicable — ${reason}` });
        }
      } else if (v !== 'completed') {
        findings.push({ ...base, severity: 'missing', kind: `missing-${dim}`, message: `${t.title}: ${dim} ${v === 'in-progress' ? 'in progress' : 'not started'}` });
      }
    }

    // Content is a lesson page, or the explanations inside an implemented lab (contentInLab).
    const contentInLab = !!t.contentInLab && !!t.labId && ctx.implementedLabIds.has(t.labId);
    if (t.status.content === 'completed' && !ctx.lessonTopicIds.has(t.id) && !contentInLab) {
      findings.push({ ...base, severity: 'error', kind: 'content-claimed-without-lesson', message: `${t.title}: content marked completed but no lesson exists` });
    }

    if (t.labId && !ctx.implementedLabIds.has(t.labId) && t.status.simulation === 'completed') {
      findings.push({ ...base, severity: 'error', kind: 'broken-lab', message: `${t.title}: simulation marked completed but lab "${t.labId}" is not implemented` });
    }
    if (t.status.simulation === 'completed' && !t.labId) {
      findings.push({ ...base, severity: 'error', kind: 'simulation-claimed-without-lab', message: `${t.title}: simulation marked completed but no lab is linked` });
    }

    const incomplete = WORK_DIMENSIONS.some((d) => t.status[d] !== 'completed' && t.status[d] !== 'not-applicable');
    if (t.status.verified && incomplete) {
      findings.push({ ...base, severity: 'error', kind: 'verified-but-incomplete', message: `${t.title}: marked verified while work remains` });
    }
  }

  return findings;
}

export function summarizeAudit(findings: AuditFinding[]) {
  return {
    errors: findings.filter((f) => f.severity === 'error').length,
    missing: findings.filter((f) => f.severity === 'missing').length,
    notApplicable: findings.filter((f) => f.severity === 'info').length,
  };
}
