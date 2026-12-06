import type { LocaleBundle, LocaleDefinition, LocaleMeta } from './types';

/**
 * Languages are discovered automatically from folders in src/i18n/locales/.
 * A contributor adds a language by copying `locales/_template` to
 * `locales/<code>` — nothing else in the code base needs to change.
 * Folders starting with `_` are ignored.
 */
const metas = import.meta.glob<LocaleMeta>('./locales/*/meta.ts', { eager: true, import: 'default' });
const bundles = import.meta.glob<LocaleBundle>('./locales/*/index.ts', { import: 'default' });

export const DEFAULT_LOCALE = 'en';

export const folderCode = (path: string) => path.split('/')[2];

export const LOCALES: readonly LocaleDefinition[] = Object.entries(metas)
  .filter(([path]) => !folderCode(path).startsWith('_'))
  .map(([path, meta]) => {
    const code = folderCode(path);
    const loader = bundles[path.replace(/meta\.ts$/, 'index.ts')];
    return { ...meta, code, load: loader ?? (() => Promise.resolve({ ui: {} })) };
  })
  .sort((a, b) => (a.code === DEFAULT_LOCALE ? -1 : b.code === DEFAULT_LOCALE ? 1 : a.name.localeCompare(b.name)));
