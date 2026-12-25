import type { ReportDatePreset, ReportQuery } from '../api/reports.types';
import { isLocale, LOCALE_META } from '../../../lib/i18n/locales';

/**
 * Date handling: presets resolve to explicit ISO bounds so reports never
 * depend on "now" inside the aggregation layer. `from` is inclusive,
 * `to` is exclusive-ish (we store full ISO timestamps; UI passes end-of-day).
 * All comparisons are lexicographic on ISO strings — timezone-safe as long
 * as bounds are constructed in the same ISO format the services store.
 */

function startOfDay(d: Date): string {
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function endOfDay(d: Date): string {
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

export function presetRange(
  preset: ReportDatePreset,
  custom?: { from?: string; to?: string },
): {
  from?: string;
  to?: string;
} {
  const now = new Date();
  switch (preset) {
    case 'today':
      return { from: startOfDay(new Date(now)), to: endOfDay(new Date(now)) };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { from: startOfDay(y), to: endOfDay(y) };
    }
    case 'last7': {
      const f = new Date(now);
      f.setDate(f.getDate() - 6);
      return { from: startOfDay(f), to: endOfDay(new Date(now)) };
    }
    case 'last30': {
      const f = new Date(now);
      f.setDate(f.getDate() - 29);
      return { from: startOfDay(f), to: endOfDay(new Date(now)) };
    }
    case 'thisMonth': {
      const f = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: startOfDay(f), to: endOfDay(new Date(now)) };
    }
    case 'lastMonth': {
      const f = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const t = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: startOfDay(f), to: endOfDay(t) };
    }
    case 'custom':
      return {
        from: custom?.from ? `${custom.from}T00:00:00.000Z` : undefined,
        to: custom?.to ? `${custom.to}T23:59:59.999Z` : undefined,
      };
    default:
      return {};
  }
}

/** Human label for the active filter set (filter summary chip). */
export function describeQuery(q: ReportQuery & { preset?: ReportDatePreset }): string[] {
  const parts: string[] = [];
  if (q.preset && q.preset !== 'custom') parts.push(`preset:${q.preset}`);
  if (q.branchId) parts.push(`branch:${q.branchId}`);
  if (q.categoryId) parts.push(`category:${q.categoryId}`);
  if (q.productId) parts.push(`product:${q.productId}`);
  if (q.supplierId) parts.push(`supplier:${q.supplierId}`);
  if (q.status) parts.push(`status:${q.status}`);
  if (q.movementType) parts.push(`movement:${q.movementType}`);
  return parts;
}

// -- ETB formatting -----------------------------------------------------------

/**
 * Locale-aware ETB formatting. `locale` is a UI locale code (en/am/om/so/ti/aa);
 * the `-ET` region keeps the Ethiopian business context while digit/grouping
 * rules follow the selected language. Currency stays ETB — language never
 * changes the business currency.
 */
function reportIntlTag(locale: string): string {
  const base = isLocale(locale) ? LOCALE_META[locale].intl : 'en';
  return `${base}-ET`;
}

const etbFmtCache = new Map<string, Intl.NumberFormat>();
function etbFormatter(tag: string): Intl.NumberFormat {
  let fmt = etbFmtCache.get(tag);
  if (!fmt) {
    fmt = new Intl.NumberFormat(tag, {
      style: 'currency',
      currency: 'ETB',
      maximumFractionDigits: 2,
    });
    etbFmtCache.set(tag, fmt);
  }
  return fmt;
}

export function formatEtb(amount: number, locale: string): string {
  return etbFormatter(reportIntlTag(locale)).format(amount);
}

export function formatNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(reportIntlTag(locale)).format(n);
}

export function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(reportIntlTag(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// -- CSV export ---------------------------------------------------------------

/**
 * Spreadsheet formula-injection guard: cells beginning with =, +, -, @ or a
 * leading tab/CR are prefixed with a single quote so Excel/Sheets treat them
 * as text.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  // UTF-8 BOM so Excel opens Amharic correctly.
  return '﻿' + lines.join('\r\n');
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
