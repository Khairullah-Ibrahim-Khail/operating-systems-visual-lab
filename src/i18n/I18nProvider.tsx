import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CurriculumModule, Topic } from '@/curriculum/curriculum.types';
import { en } from './locales/en/ui';
import { DEFAULT_LOCALE, LOCALES } from './locales';
import { localizeModule, localizeTopic, translate, type MessageKey, type MessageParams } from './translate';
import type { LocaleBundle, LocaleDefinition } from './types';
import { readStorage, writeStorage } from '@/shared/utilities/storage';

interface I18nContextValue {
  locale: LocaleDefinition;
  locales: readonly LocaleDefinition[];
  setLocale: (code: string) => void;
  t: (key: MessageKey, params?: MessageParams) => string;
  topic: (t: Topic) => Topic;
  module: (m: CurriculumModule) => CurriculumModule;
  /** Locale-aware number formatting (digits, decimal separator). */
  formatNumber: (n: number, maxFractionDigits?: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const STORAGE_KEY = 'osvl.locale';

const findLocale = (code: string | null) => LOCALES.find((l) => l.code === code) ?? LOCALES.find((l) => l.code === DEFAULT_LOCALE)!;

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleDef] = useState<LocaleDefinition>(() => findLocale(readStorage(STORAGE_KEY)));
  const [bundle, setBundle] = useState<LocaleBundle>({ ui: en });

  useEffect(() => {
    let alive = true;
    locale.load().then((b) => alive && setBundle(b)).catch(() => alive && setBundle({ ui: en }));
    document.documentElement.lang = locale.code;
    document.documentElement.dir = locale.dir;
    return () => {
      alive = false;
    };
  }, [locale]);

  const setLocale = useCallback((code: string) => {
    const def = findLocale(code);
    writeStorage(STORAGE_KEY, def.code);
    setLocaleDef(def);
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const nf = new Map<number, Intl.NumberFormat>();
    return {
      locale,
      locales: LOCALES,
      setLocale,
      t: (key, params) => translate(bundle.ui, en, key, params),
      topic: (tp) => localizeTopic(tp, bundle.curriculum),
      module: (m) => localizeModule(m, bundle.curriculum),
      formatNumber: (n, digits = 2) => {
        if (!nf.has(digits)) nf.set(digits, new Intl.NumberFormat(locale.code, { maximumFractionDigits: digits }));
        return nf.get(digits)!.format(n);
      },
    };
  }, [bundle, locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
