import { apiRequestOrThrow } from '../../../lib/api-client';

/**
 * Product-import API client — thin typed wrapper over
 * /api/v1/businesses/{id}/import/*. API mode only; the demo catalog has no
 * backend importer, so callers must gate on getServiceMode() === 'api'.
 */

const API_V1 = '/api/v1';

export type ImportField =
  | 'name'
  | 'description'
  | 'sku'
  | 'productSku'
  | 'productType'
  | 'brand'
  | 'category'
  | 'unit'
  | 'costPrice'
  | 'sellingPrice'
  | 'compareAtPrice'
  | 'isPerishable'
  | 'shelfLifeDays'
  | 'openingQuantity'
  | 'ignore'
  | `attr:${string}`;

export interface ImportColumnSuggestion {
  index: number;
  header: string;
  samples: string[];
  suggestion: {
    field: ImportField;
    confidence: 'high' | 'medium' | 'low';
    reason: string;
  };
}

export interface ImportParseResult {
  format: 'csv' | 'xlsx';
  fileName: string;
  sheetName: string;
  sheets: { name: string; index: number; rowCount: number }[];
  columns: string[];
  rows: string[][];
  industry: string;
  suggestions: ImportColumnSuggestion[];
  mappingOptions: { field: ImportField; label: string }[];
}

export interface ImportRowIssue {
  code: string;
  field?: string;
  message: string;
}

export type ImportRowStatus = 'valid' | 'warning' | 'error' | 'duplicate' | 'excluded';

export interface ImportRowResult {
  rowNumber: number;
  status: ImportRowStatus;
  name?: string;
  sku?: string;
  productTypeKey?: string;
  brand?: string;
  sellingPrice?: number;
  variantCount?: number;
  groupKey?: string;
  issues: ImportRowIssue[];
  product?: Record<string, unknown>;
}

export interface ImportValidateResult {
  industry: string;
  summary: {
    totalRows: number;
    valid: number;
    warnings: number;
    errors: number;
    duplicates: number;
    excluded: number;
    variantRows: number;
  };
  rows: ImportRowResult[];
  groups: { key: string; name: string; rowNumbers: number[]; variantCount: number }[];
}

export interface ImportExecuteResult {
  summary: { totalRows: number; created: number; skipped: number; failed: number };
  results: {
    rowNumber: number;
    status: 'created' | 'skipped' | 'failed';
    productId?: string;
    sku?: string;
    message?: string;
  }[];
}

export interface OpeningStockResult {
  results: { sku: string; status: 'posted' | 'duplicate' | 'failed'; message?: string }[];
}

function base(businessId: string) {
  return `${API_V1}/businesses/${encodeURIComponent(businessId)}/import`;
}

export async function parseImportFile(
  businessId: string,
  file: File,
  sheetName?: string,
): Promise<ImportParseResult> {
  const form = new FormData();
  form.append('file', file, file.name);
  const qs = sheetName ? `?sheet=${encodeURIComponent(sheetName)}` : '';
  const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/parse${qs}`, {
    method: 'POST',
    body: form,
    timeoutMs: 30000,
  });
  return body as ImportParseResult;
}

export interface ImportValidatePayload {
  sheetName?: string;
  columns: { index: number; header: string; samples: string[] }[];
  rows: string[][];
  mapping: (string | null)[];
  excludedRows?: number[];
}

export async function validateImport(
  businessId: string,
  payload: ImportValidatePayload,
): Promise<ImportValidateResult> {
  const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/validate`, {
    method: 'POST',
    body: payload,
    timeoutMs: 30000,
  });
  return body as ImportValidateResult;
}

export async function executeImport(
  businessId: string,
  payload: ImportValidatePayload & { idempotencyKey?: string },
): Promise<ImportExecuteResult> {
  const body = await apiRequestOrThrow<unknown>(`${base(businessId)}/execute`, {
    method: 'POST',
    body: payload,
    // Execute re-validates and creates products row-by-row server-side —
    // large files need far more than the default timeout.
    timeoutMs: 300000,
  });
  return body as ImportExecuteResult;
}

export async function postOpeningStock(
  businessId: string,
  branchId: string,
  lines: { sku: string; quantity: number }[],
  key: string,
): Promise<OpeningStockResult> {
  const body = await apiRequestOrThrow<unknown>(
    `${base(businessId)}/branches/${encodeURIComponent(branchId)}/opening-stock`,
    { method: 'POST', body: { key, lines }, timeoutMs: 30000 },
  );
  return body as OpeningStockResult;
}

/** Downloads the industry template as a real file (CSV or XLSX). */
export async function downloadImportTemplate(
  businessId: string,
  format: 'csv' | 'xlsx',
): Promise<{ blob: Blob; fileName: string }> {
  const { resolveApiBaseUrl } = await import('../../../lib/api-config');
  const { ensureFreshAccessToken } = await import('../../../lib/api-session');
  const baseUrl = await resolveApiBaseUrl();
  const token = await ensureFreshAccessToken().catch(() => null);
  const res = await fetch(`${baseUrl}${base(businessId)}/template?format=${format}`, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Template download failed (${res.status})`);
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const blob = await res.blob();
  return { blob, fileName: match?.[1] ?? `import-template.${format}` };
}
