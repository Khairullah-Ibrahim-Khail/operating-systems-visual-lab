import type { LessonCollection } from '../lesson.types';
import { m01 } from './m01';
import { m02 } from './m02';
import { m03 } from './m03';
import { m04 } from './m04';
import { m05 } from './m05';
import { m06 } from './m06';
import { m07 } from './m07';
import { m08 } from './m08';
import { m09 } from './m09';

/** All English lessons, keyed by topic id. Modules are added as they are written. */
export const lessons: LessonCollection = { ...m01, ...m02, ...m03, ...m04, ...m05, ...m06, ...m07, ...m08, ...m09 };
