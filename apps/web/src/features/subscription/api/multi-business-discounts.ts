/**
 * Multi-business owner discount — CLIENT MIRROR of the backend
 * `billing.multi_business_discounts` PlatformSetting.
 *
 * The backend (MultiBusinessDiscountService) is authoritative: it resolves
 * eligibility and prices at payment-initialize time. This module only
 * mirrors the seeded DEFAULT tiers so Demo Mode and pre-quote UI can show
 * the same math; API mode always prefers server-provided quotes.
 */

export interface DiscountTier {
  minBusinesses: number;
  discountPercent: number;
}

/** Mirrors the seeded PlatformSetting default — keep in sync with catalog.ts. */
export const DEFAULT_DISCOUNT_TIERS: readonly DiscountTier[] = [
  { minBusinesses: 2, discountPercent: 10 },
  { minBusinesses: 3, discountPercent: 15 },
  { minBusinesses: 4, discountPercent: 20 },
];

/** Highest matching tier wins; 0 below the first threshold. */
export function discountPercentFor(
  eligibleBusinesses: number,
  tiers: readonly DiscountTier[] = DEFAULT_DISCOUNT_TIERS,
): number {
  let pct = 0;
  for (const tier of tiers) {
    if (eligibleBusinesses >= tier.minBusinesses) pct = tier.discountPercent;
  }
  return pct;
}

/** ETB-rounded discount amount, matching the backend's 2-decimal rounding. */
export function discountAmountFor(listAmount: number, discountPercent: number): number {
  return Math.round(listAmount * (discountPercent / 100) * 100) / 100;
}

export function finalAmountFor(listAmount: number, discountPercent: number): number {
  return Math.round((listAmount - discountAmountFor(listAmount, discountPercent)) * 100) / 100;
}
