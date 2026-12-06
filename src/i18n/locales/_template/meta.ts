import type { LocaleMeta } from '../../types';

/**
 * 1. Copy this folder to src/i18n/locales/<code> (a BCP 47 code: ps, fa, ar, ur, de ...).
 * 2. Fill in the names below and the text direction ('rtl' for Pashto, Dari, Arabic, Urdu ...).
 * That is all the registration needed: the language appears in the switcher automatically.
 */
const meta: LocaleMeta = { name: 'Language name in English', nativeName: 'Language name in itself', dir: 'ltr' };
export default meta;
