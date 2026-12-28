import { describe, expect, it } from 'vitest';
import { STOCK_METRIC_ORDER } from './stock-metric-order';

describe('stock metric priorities', () => {
  it.each(Object.entries(STOCK_METRIC_ORDER))('shows each metric once for %s', (_, metrics) => {
    expect(new Set(metrics).size).toBe(8);
    expect(metrics).toHaveLength(8);
  });

  it('prioritizes expiry and quarantine for pharmacy', () => {
    expect(STOCK_METRIC_ORDER.pharmacy.slice(0, 2)).toEqual(['expiringSoon', 'quarantined']);
  });

  it('keeps expiry out of the main metrics for fashion', () => {
    expect(STOCK_METRIC_ORDER.fashion.slice(0, 4)).not.toContain('expiringSoon');
  });
});
