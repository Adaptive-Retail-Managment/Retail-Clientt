import type { ReportDatePreset, ReportQuery } from '../api/reports.types';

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

const etbFmt = new Intl.NumberFormat('en-ET', {
  style: 'currency',
  currency: 'ETB',
  maximumFractionDigits: 2,
});

const etbFmtAm = new Intl.NumberFormat('am-ET', {
  style: 'currency',
  currency: 'ETB',
  maximumFractionDigits: 2,
});

export function formatEtb(amount: number, locale: string): string {
  return (locale === 'am' ? etbFmtAm : etbFmt).format(amount);
}

export function formatNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'am' ? 'am-ET' : 'en-ET').format(n);
}

export function formatDateTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleString(locale === 'am' ? 'am-ET' : 'en-ET', {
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
