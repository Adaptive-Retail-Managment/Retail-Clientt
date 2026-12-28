import type { ExpiryReport } from '../api/inventory.types';

type ExpiryRow = Pick<
  ExpiryReport,
  'branchId' | 'status' | 'productName' | 'productSku' | 'variantName' | 'batchLabel' | 'expiryDate'
>;

export function filterExpiryReports<T extends ExpiryRow>(
  reports: readonly T[],
  branchId: string | null | undefined,
  status: string,
  search: string,
): T[] {
  const query = search.trim().toLowerCase();
  return reports
    .filter(
      (r) =>
        (!branchId || r.branchId === branchId) &&
        (status === 'all' ||
          (status === 'open'
            ? ['reported', 'verified', 'quarantined'].includes(r.status)
            : r.status === status)) &&
        (!query ||
          [r.productName, r.productSku, r.variantName, r.batchLabel].some((v) =>
            v?.toLowerCase().includes(query),
          )),
    )
    .sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999'));
}
