import { describe, expect, it } from 'vitest';
import {
  computeSaleTotals,
  refundForLine,
  RETURN_WINDOW_DAYS,
  round2,
  SALES_TAX_RATE,
} from './pricing';

describe('computeSaleTotals', () => {
  it('computes tax on (subtotal - discount) with 2-decimal rounding', () => {
    expect(computeSaleTotals(320)).toEqual({ discount: 0, tax: 48, total: 368 });
    expect(computeSaleTotals(100, 10)).toEqual({ discount: 10, tax: 13.5, total: 103.5 });
  });

  it('clamps discount to the subtotal — totals never go negative', () => {
    const t = computeSaleTotals(100, 500);
    expect(t.discount).toBe(100);
    expect(t.total).toBe(0);
    expect(computeSaleTotals(100, -5).discount).toBe(0);
  });

  it('handles fractional cents deterministically', () => {
    // 19.99 × 15% = 2.9985 → rounds to 3.00
    expect(computeSaleTotals(19.99).tax).toBe(3);
    expect(round2(2.9985)).toBe(3);
  });
});

describe('refundForLine', () => {
  const sale = { subtotal: 200, discount: 20 };

  it('prorates the order discount so a full return reproduces the sale total', () => {
    // Two lines of 100 each; discount 20 → each line bears 10.
    const line = { qty: 2, unitPrice: 50, lineTotal: 100 };
    const other = { qty: 2, unitPrice: 50, lineTotal: 100 };
    const refund = refundForLine(line, 2, sale) + refundForLine(other, 2, sale);
    // Net payable was 180 + 15% tax = 207.
    expect(refund).toBeCloseTo(207, 2);
  });

  it('refunds partial quantities proportionally', () => {
    const line = { qty: 4, unitPrice: 25, lineTotal: 100 };
    // Per-unit net = (100 - 10)/4 = 22.5; ×1.15 = 25.875 → 25.87 in float.
    expect(refundForLine(line, 1, sale)).toBe(25.87);
    expect(refundForLine(line, 4, sale)).toBeCloseTo(103.5, 2);
  });

  it('never exceeds the line value and ignores over-returns', () => {
    const line = { qty: 1, unitPrice: 10, lineTotal: 10 };
    expect(refundForLine(line, 5, { subtotal: 10, discount: 0 })).toBeCloseTo(11.5, 2);
    expect(refundForLine(line, 0, sale)).toBe(0);
  });

  it('uses the historical tax rate constant', () => {
    expect(SALES_TAX_RATE).toBe(0.15);
    expect(RETURN_WINDOW_DAYS).toBe(14);
  });
});

describe('money conversion boundary', () => {
  it('converts ETB major units to integer minor units and back', async () => {
    const { etbToMinorUnits, minorUnitsToEtb } = await import('./pricing');
    expect(etbToMinorUnits(320.5)).toBe(32050);
    expect(etbToMinorUnits(0.1 + 0.2)).toBe(30);
    expect(minorUnitsToEtb(32050)).toBe(320.5);
    expect(minorUnitsToEtb(etbToMinorUnits(123.45))).toBe(123.45);
  });
});
