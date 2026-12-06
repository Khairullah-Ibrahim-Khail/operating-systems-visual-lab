import type { MessageKey } from '@/i18n/translate';
import type { OsModel } from '@/simulations/cpu-scheduling/types';

type T = (key: MessageKey, params?: Record<string, string | number>) => string;

/**
 * Text lookup per operating-system model. Linux and Windows first look for their own wording
 * (`linux.override.<key>` / `windows.override.<key>`) and use the shared text only where the
 * real OS behaves the same way — so neither mode borrows the other's terms.
 */
export function osText(t: T, os: OsModel) {
  return (key: string, params?: Record<string, string | number>): string => {
    if (os !== 'textbook') {
      const own = `${os}.override.${key}`;
      const v = t(own as MessageKey, params);
      if (v !== own) return v;
    }
    return t(key as MessageKey, params);
  };
}
