import { useCallback, useState } from 'react';
import { writeStorage } from '@/shared/utilities/storage';

/** Theme follows the class set by the inline script in index.html. */
export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = useCallback(() => {
    setDark((d) => {
      const next = !d;
      document.documentElement.classList.toggle('dark', next);
      writeStorage('osvl.theme', next ? 'dark' : 'light');
      return next;
    });
  }, []);
  return { dark, toggle };
}
