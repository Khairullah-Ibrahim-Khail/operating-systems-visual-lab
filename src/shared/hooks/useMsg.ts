import { useCallback } from 'react';
import { useI18n } from '@/i18n/I18nProvider';
import type { MessageKey } from '@/i18n/translate';
import type { Msg } from '@/simulations/core/types';

/**
 * Renders engine messages in the active language. A parameter value written
 * as `@some.key` is itself translated (e.g. an algorithm name inside a sentence).
 */
export function useMsg() {
  const { t } = useI18n();
  return useCallback(
    (m: Msg) => {
      const params: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(m.params ?? {})) params[k] = typeof v === 'string' && v.startsWith('@') ? t(v.slice(1) as MessageKey) : v;
      return t(m.key as MessageKey, params);
    },
    [t],
  );
}
