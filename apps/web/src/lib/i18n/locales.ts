/**
 * Supported UI locales for Modern Manage.
 *
 * `en` is the source-of-truth dictionary (TranslationKey derives from it).
 * `am` is fully translated. om/so/ti/aa are planned but NOT enabled —
 * machine-generated drafts proved unreliable and were removed rather than
 * shipped as broken UI. Re-add a locale here plus its dictionary file and
 * catalogue-label file once professionally translated.
 */
export const LOCALES = ['en', 'am'] as const;

export type Locale = (typeof LOCALES)[number];

export interface LocaleMeta {
  code: Locale;
  /** English name (for docs/fallback UI). */
  name: string;
  /** Native display name — always shown in the selector. */
  nativeName: string;
  /** BCP-47-ish tag used for Intl formatting. */
  intl: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: { code: 'en', name: 'English', nativeName: 'English', intl: 'en' },
  am: { code: 'am', name: 'Amharic', nativeName: 'አማርኛ', intl: 'am' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Map a browser/OS language tag (e.g. 'en-US', 'am_ET') to a supported locale. */
export function localeFromTag(tag: string | null | undefined): Locale | null {
  if (!tag) return null;
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : null;
}
