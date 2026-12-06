import { describe, expect, it } from 'vitest';
import { curriculum } from '@/curriculum/registry';
import { auditCurriculum } from '@/curriculum/audit';
import { loadLessons } from '@/learning/lessons';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { IMPLEMENTED_LAB_IDS } from '@/app/labs';

describe('curriculum registry', () => {
  it('claims nothing the code base does not have', async () => {
    const lessons = await loadLessons(DEFAULT_LOCALE);
    const ids = new Set(Object.keys(lessons));
    const errors = auditCurriculum(curriculum, { lessonTopicIds: ids, implementedLabIds: IMPLEMENTED_LAB_IDS }).filter((f) => f.severity === 'error');
    expect(errors.map((e) => `${e.kind}: ${e.message}`)).toEqual([]);
  });
});
