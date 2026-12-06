import type { LocaleBundle } from '../../types';
import { en } from './ui';

/**
 * English is the base locale: curriculum text lives in the registry itself
 * (src/curriculum/modules), so no curriculum overlay is needed here.
 */
const bundle: LocaleBundle = { ui: en };
export default bundle;
