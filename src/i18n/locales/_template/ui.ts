import type { UIMessages } from '../en/ui';
import type { DeepPartial } from '../../types';

/**
 * Interface strings. Copy keys from ../en/ui.ts and translate the values.
 * Any key you leave out is shown in English, so you can translate gradually.
 * Keep {placeholders} such as {n} exactly as they are.
 */
export const ui: DeepPartial<UIMessages> = {
  // nav: { home: '...', dashboard: '...' },
};
