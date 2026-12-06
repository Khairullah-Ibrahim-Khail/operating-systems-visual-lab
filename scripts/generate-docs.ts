/**
 * Generates CURRICULUM.md and VISUALIZATION_COVERAGE.md from the curriculum registry,
 * so the documentation always matches the application. Run: npm run docs
 */
import { writeFileSync } from 'node:fs';
import { curriculum } from '@/curriculum/registry';
import { LABS } from '@/app/labs';
import type { Topic, WorkStatus } from '@/curriculum/curriculum.types';

const mark: Record<WorkStatus, string> = { completed: '✅', 'in-progress': '🟡', 'not-started': '⬜', 'not-applicable': '—' };
const labName = (id?: string) => (id ? (LABS.some((l) => l.id === id) ? `\`${id}\`` : `\`${id}\` (planned)`) : '');
const topicsAll: Topic[] = curriculum.flatMap((m) => m.topics);

// ---- CURRICULUM.md ----
let cur = `# Curriculum\n\n_Generated from \`src/curriculum\` by \`npm run docs\` — do not edit by hand._\n\n`;
cur += `${curriculum.length} modules, ${topicsAll.length} topics.\n\n`;
for (const m of curriculum) {
  cur += `## Module ${m.number}: ${m.title}\n\n${m.summary}\n\n`;
  for (const t of m.topics) {
    cur += `### ${t.title} (\`${t.id}\`)\n\n${t.description}\n\n`;
    if (t.learningObjectives.length) cur += `**Learning objectives**\n\n${t.learningObjectives.map((o) => `- ${o}`).join('\n')}\n\n`;
    if (t.prerequisites.length) cur += `**Prerequisites:** ${t.prerequisites.map((p) => `\`${p}\``).join(', ')}\n\n`;
    if (t.subtopics.length) cur += `**Subtopics:** ${t.subtopics.map((s) => s.title).join(' · ')}\n\n`;
    if (t.labId) cur += `**Lab:** ${labName(t.labId)}\n\n`;
  }
}
writeFileSync('CURRICULUM.md', cur);

// ---- VISUALIZATION_COVERAGE.md ----
let cov = `# Visualization coverage\n\n_Generated from \`src/curriculum\` by \`npm run docs\` — do not edit by hand._\n\n`;
cov += `Legend: ✅ completed · 🟡 in progress · ⬜ not started · — not applicable.\n\n`;
cov += `| Dimension | ✅ | 🟡 | ⬜ |\n|---|---|---|---|\n`;
for (const d of ['content', 'diagram', 'animation', 'simulation', 'testing'] as const) {
  const c = (s: WorkStatus) => topicsAll.filter((t) => t.status[d] === s).length;
  cov += `| ${d} | ${c('completed')} | ${c('in-progress')} | ${c('not-started')} |\n`;
}
cov += `\nImplemented labs: ${LABS.map((l) => `\`${l.id}\``).join(', ')}.\n\n`;
for (const m of curriculum) {
  cov += `## Module ${m.number}: ${m.title}\n\n| Topic | Content | Diagram | Animation | Simulation | Tests | Lab |\n|---|---|---|---|---|---|---|\n`;
  for (const t of m.topics) {
    const s = t.status;
    cov += `| ${t.title} | ${mark[s.content]}${t.contentInLab ? ' (in lab)' : ''} | ${mark[s.diagram]} | ${mark[s.animation]} | ${mark[s.simulation]} | ${mark[s.testing]} | ${labName(t.labId)} |\n`;
  }
  cov += '\n';
}
writeFileSync('VISUALIZATION_COVERAGE.md', cov);
console.log(`Wrote CURRICULUM.md and VISUALIZATION_COVERAGE.md (${topicsAll.length} topics).`);
