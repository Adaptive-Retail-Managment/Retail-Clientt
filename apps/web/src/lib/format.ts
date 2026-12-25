import { isLocale, LOCALE_META, type Locale } from './i18n/locales';

/**
 * Shared locale-aware formatting helpers (P10).
 *
 * The active UI locale is tracked by I18nProvider via `setActiveLocale`;
 * helpers fall back to English before the provider mounts (tests, scripts).
 * Currency is always ETB — the interface language never changes the
 * business currency, and numeric values stay separate from the code.
 */

let activeLocale: Locale = 'en';

/** Called by I18nProvider whenever the UI locale changes. */
export function setActiveLocale(locale: Locale): void {
  activeLocale = locale;
}

export function getActiveLocale(): Locale {
  return activeLocale;
}

/** Intl tag for the active locale, e.g. 'am-ET' (Ethiopian business context). */
export function activeIntlTag(): string {
  return `${LOCALE_META[activeLocale].intl}-ET`;
}

export function intlTagFor(locale: string): string {
  const base = isLocale(locale) ? LOCALE_META[locale].intl : 'en';
  return `${base}-ET`;
}

const numberCache = new Map<string, Intl.NumberFormat>();
function numberFormatter(tag: string, opts?: Intl.NumberFormatOptions) {
  const key = `${tag}|${JSON.stringify(opts ?? {})}`;
  let fmt = numberCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(tag, opts);
    numberCache.set(key, fmt);
  }
  return fmt;
}

/** Format a plain number/quantity using the active locale's digits/grouping. */
export function formatNumber(value: number, opts?: Intl.NumberFormatOptions): string {
  return numberFormatter(activeIntlTag(), opts).format(value);
}

/**
 * Format an ETB amount. `ETB` stays a separate, untranslated code prefix so
 * currency identity is preserved in every language.
 */
export function formatETB(amount: number): string {
  return `ETB ${numberFormatter(activeIntlTag(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

const dateCache = new Map<string, Intl.DateTimeFormat>();
function dateFormatter(tag: string, opts?: Intl.DateTimeFormatOptions) {
  const key = `${tag}|${JSON.stringify(opts ?? {})}`;
  let fmt = dateCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(tag, opts);
    dateCache.set(key, fmt);
  }
  return fmt;
}

/** Format an ISO date/timestamp as a localized date (medium style). */
export function formatDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return dateFormatter(activeIntlTag(), { dateStyle: 'medium' }).format(d);
}

/** Format an ISO date/timestamp as a localized date + time. */
export function formatDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return dateFormatter(activeIntlTag(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
