import { describe, expect, it } from 'vitest';
import { filterExpiryReports } from './expiry-view';

const rows = [
  {
    id: '1',
    branchId: 'a',
    status: 'reported' as const,
    productName: 'Item A',
    productSku: 'A1',
    batchLabel: 'LOT-1',
    expiryDate: '2027-03-01',
  },
  {
    id: '2',
    branchId: 'a',
    status: 'released' as const,
    productName: 'Item B',
    productSku: 'B1',
    expiryDate: '2027-02-01',
  },
  {
    id: '3',
    branchId: 'b',
    status: 'quarantined' as const,
    productName: 'Item C',
    productSku: 'C1',
    expiryDate: '2027-01-01',
  },
];

describe('expiry report view', () => {
  it('shows open reports in the selected branch', () => {
    expect(filterExpiryReports(rows, 'a', 'open', '').map((r) => r.id)).toEqual(['1']);
  });
  it('supports batch search and all branches', () => {
    expect(filterExpiryReports(rows, null, 'all', 'lot-1').map((r) => r.id)).toEqual(['1']);
    expect(filterExpiryReports(rows, null, 'open', '').map((r) => r.id)).toEqual(['3', '1']);
  });
  it('can show completed reports', () => {
    expect(filterExpiryReports(rows, 'a', 'released', '').map((r) => r.id)).toEqual(['2']);
  });
});
