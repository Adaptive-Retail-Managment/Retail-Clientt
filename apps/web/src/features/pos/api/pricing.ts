/**
 * Centralized pricing, tax and demo return-policy helpers for the POS module.
 *
 * DEMO ASSUMPTIONS — not confirmed business rules:
 * - `SALES_TAX_RATE` (15%) mirrors the Ethiopian VAT standard rate used by the
 *   original POS placeholder. It is a single demo constant, NOT legal tax
 *   configuration. A future settings/API integration should supply the rate
 *   per business; pages and services must read it from here, never hardcode it.
 * - `RETURN_WINDOW_DAYS` (30) and the industry exchange-window list are demo
 *   policies introduced because no approved rule set exists yet. They are
 *   centralized here so product can confirm/adjust them in one place.
 *
 * Money model: all authoritative amounts are ETB major units stored as
 * numbers, rounded to 2 decimals via `round2` at every calculation boundary.
 * This matches the established demo schema — do NOT introduce minor-unit
 * (cents) storage without a coordinated migration.
 */

/** Demo VAT rate — see header. Replace with per-business config when available. */
export const SALES_TAX_RATE = 0.15;

/** Demo exchange/return window for inspected-goods industries (days). */
export const RETURN_WINDOW_DAYS = 14;

/** Industries whose returns require inspection and are window-limited. */
export const EXCHANGE_WINDOW_INDUSTRIES = ['fashion', 'cosmetics'] as const;

/** Round to 2 decimals — the single rounding policy for money math. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Money conversion boundary for a future integer minor-unit API contract.
 *
 * The demo model stores ETB major units (e.g. 320.50). A REST API will very
 * likely exchange minor units (cents: 32050). These helpers are the ONLY
 * sanctioned conversion points — Api*Service mappers must use them and never
 * scatter `* 100` / `/ 100` through components. Historical sale records keep
 * their stored ETB values; conversions apply at the transport boundary only.
 */
export function etbToMinorUnits(etb: number): number {
  return Math.round(round2(etb) * 100);
}

export function minorUnitsToEtb(minor: number): number {
  return round2(minor / 100);
}

export interface SaleTotals {
  /** Authorized order-level discount actually applied (<= subtotal). */
  discount: number;
  /** Tax on (subtotal - discount). */
  tax: number;
  /** Amount the customer pays. */
  total: number;
}

/** Compute discount/tax/total for a cart subtotal. */
export function computeSaleTotals(subtotal: number, requestedDiscount = 0): SaleTotals {
  const discount = round2(Math.min(Math.max(0, requestedDiscount), subtotal));
  const taxable = round2(subtotal - discount);
  const tax = round2(taxable * SALES_TAX_RATE);
  const total = round2(taxable + tax);
  return { discount, tax, total };
}

/**
 * Refund for returning `qty` units of a sale line.
 *
 * The order-level discount is prorated across lines by line value so a
 * discounted sale never over-refunds: each returned unit refunds its share of
 * (line value - allocated discount) plus tax at the sale's historical rate.
 * Refunding every line in full reproduces the original sale total exactly.
 */
export function refundForLine(
  line: { qty: number; unitPrice: number; lineTotal: number },
  returnQty: number,
  sale: { subtotal: number; discount: number },
): number {
  if (returnQty <= 0 || line.qty <= 0) return 0;
  const qty = Math.min(returnQty, line.qty);
  // This line's share of the order discount, proportional to its value.
  const discountShare =
    sale.subtotal > 0 && sale.discount > 0 ? sale.discount * (line.lineTotal / sale.subtotal) : 0;
  const netLineValue = Math.max(0, line.lineTotal - discountShare);
  const perUnitNet = netLineValue / line.qty;
  return round2(qty * perUnitNet * (1 + SALES_TAX_RATE));
}
