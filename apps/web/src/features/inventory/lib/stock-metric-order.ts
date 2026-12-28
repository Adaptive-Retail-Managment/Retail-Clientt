import type { IndustryId } from '../../onboarding/api/onboarding.service';

export type StockMetric =
  | 'items'
  | 'units'
  | 'available'
  | 'lowStock'
  | 'outOfStock'
  | 'quarantined'
  | 'pendingWork'
  | 'expiringSoon';

// Keep each metric in one place and show the most useful ones first.
export const STOCK_METRIC_ORDER: Record<IndustryId, readonly StockMetric[]> = {
  grocery: [
    'lowStock',
    'outOfStock',
    'expiringSoon',
    'available',
    'items',
    'units',
    'pendingWork',
    'quarantined',
  ],
  fashion: [
    'available',
    'lowStock',
    'outOfStock',
    'items',
    'units',
    'pendingWork',
    'quarantined',
    'expiringSoon',
  ],
  pharmacy: [
    'expiringSoon',
    'quarantined',
    'lowStock',
    'outOfStock',
    'available',
    'items',
    'units',
    'pendingWork',
  ],
  cosmetics: [
    'available',
    'lowStock',
    'quarantined',
    'outOfStock',
    'items',
    'units',
    'pendingWork',
    'expiringSoon',
  ],
};
