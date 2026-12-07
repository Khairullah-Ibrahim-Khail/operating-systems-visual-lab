import type { LessonCollection } from '../lesson.types';
import { m04 } from './m04';

/** All English lessons, keyed by topic id. Modules are added as they are written. */
export const lessons: LessonCollection = { ...m04 };
