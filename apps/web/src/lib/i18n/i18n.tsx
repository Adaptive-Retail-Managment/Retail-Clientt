import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { en, type TranslationKey } from './en';
import { am } from './am';
import { isLocale, localeFromTag, type Locale } from './locales';
import { setActiveLocale } from '../format';

export type { Locale } from './locales';
export { LOCALES, LOCALE_META, isLocale, localeFromTag } from './locales';

/**
 * `en` is complete by definition; other locales may be partial during
 * authoring — `t()`/`tp()` always fall back to English for missing keys.
 * `scripts/check-i18n.mjs` reports per-locale coverage so partial locales
 * are never silently presented as complete.
 */
const dictionaries: Record<Locale, Partial<Record<TranslationKey, string>>> = {
  en,
  am,
};

/** Direction is data-driven so a future RTL locale needs no layout rewrite. */
export function directionFor(locale: string): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

const STORAGE_KEY = 'arp.locale';
/** Per-user override key — keeps one user's choice from leaking to another. */
const userStorageKey = (userId: string) => `${STORAGE_KEY}.user.${userId}`;

function storedLocale(storage: Storage, key: string): Locale | null {
  try {
    const v = storage.getItem(key);
    return isLocale(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * First-paint resolution (unauthenticated): device pref → browser
 * language → English. The session layer applies the authenticated user's
 * server-side preference via `applyUserLocale` once it resolves.
 */
function initialLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  return (
    storedLocale(window.localStorage, STORAGE_KEY) ??
    localeFromTag(window.navigator?.language) ??
    'en'
  );
}

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Translate a key; `{name}` placeholders are replaced from `vars`. */
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /**
   * Plural-aware translate. Resolution order for the template:
   * `${key}.${pluralCategory}` → `${key}.other` → `key` → English `key`.
   * `{count}` is always available to the template.
   */
  tp: (key: TranslationKey, count: number, vars?: Record<string, string | number>) => string;
  /**
   * Session integration (internal): bind the preference to a signed-in
   * user. Server preference wins; otherwise a stored per-user pref applies.
   */
  applyUserLocale: (userId: string | null, serverLocale?: string | null) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * Explicit user-driven locale changes notify subscribers (e.g. the API
 * session layer PATCHes /auth/me). Restoration paths (applyUserLocale)
 * deliberately do NOT notify — re-persisting a restored value is wasteful.
 */
type LocaleListener = (locale: Locale) => void;
const localeListeners = new Set<LocaleListener>();

export function onLocaleChange(listener: LocaleListener): () => void {
  localeListeners.add(listener);
  return () => localeListeners.delete(listener);
}

function notifyLocaleChange(locale: Locale): void {
  for (const listener of localeListeners) {
    try {
      listener(locale);
    } catch {
      // Listeners are best-effort (network persistence); never break UI.
    }
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [userId, setUserId] = useState<string | null>(null);

  const persist = useCallback(
    (next: Locale) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
        if (userId) window.localStorage.setItem(userStorageKey(userId), next);
      } catch {
        // Storage unavailable (private mode) — session still works in-memory.
      }
    },
    [userId],
  );

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      persist(next);
      notifyLocaleChange(next);
    },
    [persist],
  );

  const applyUserLocale = useCallback(
    (id: string | null, serverLocale?: string | null) => {
      setUserId(id);
      if (!id) return;
      if (isLocale(serverLocale)) {
        setLocaleState(serverLocale);
        persist(serverLocale);
        // persist() closes over the PREVIOUS userId — write the per-user key
        // directly so the preference follows this account, not the device.
        try {
          window.localStorage.setItem(userStorageKey(id), serverLocale);
        } catch {
          // Storage unavailable — session still works in-memory.
        }
        return;
      }
      const perUser = storedLocale(window.localStorage, userStorageKey(id));
      if (perUser) setLocaleState(perUser);
    },
    [persist],
  );

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = directionFor(locale);
    setActiveLocale(locale);
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const interpolate = (template: string, vars?: Record<string, string | number>) =>
      vars
        ? template.replace(/\{(\w+)\}/g, (match, name: string) =>
            name in vars ? String(vars[name]) : match,
          )
        : template;
    return {
      locale,
      setLocale,
      t: (key, vars) => interpolate(dictionaries[locale][key] ?? en[key], vars),
      tp: (key, count, vars) => {
        const merged = { count, ...vars };
        const category = new Intl.PluralRules(locale).select(count);
        const specific = dictionaries[locale][`${key}.${category}` as TranslationKey];
        const other = dictionaries[locale][`${key}.other` as TranslationKey];
        const template = specific ?? other ?? dictionaries[locale][key] ?? en[key];
        return interpolate(template, merged);
      },
      applyUserLocale,
    };
  }, [locale, setLocale, applyUserLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useTranslation must be used inside <I18nProvider>');
  return ctx;
}
