import type { ForecastResult } from './forecast-engine';

/**
 * AI Insights domain — decision support over REAL operational data.
 *
 * Everything here is advisory: recommendations carry an explanation and a
 * confidence level, and `decide()` only records a human decision — it never
 * creates purchases, moves stock or changes prices.
 */

export type RecommendationKind = 'replenish' | 'overstock' | 'slow_moving' | 'expiry_risk';

export type RecommendationStatus = 'pending' | 'approved' | 'dismissed';

export interface ProductInsight {
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  branchId: string;
  /** Available units right now (on-hand minus reservations). */
  available: number;
  onHand: number;
  reorderLevel?: number;
  /** Units sold in the last 30 days — real history, zero when none. */
  soldLast30d: number;
  forecast: ForecastResult;
}

export interface Recommendation {
  /** Stable id `${kind}|${productId}|${variantId ?? '-'}|${branchId}`. */
  id: string;
  kind: RecommendationKind;
  productId: string;
  variantId?: string;
  productName: string;
  productSku: string;
  branchId: string;
  /** Suggested order quantity for replenish; days-of-cover for overstock. */
  suggestedQty?: number;
  /** Forecast confidence; null for kinds that don't need a forecast. */
  confidence: 'low' | 'medium' | 'high' | null;
  status: RecommendationStatus;
  /** i18n key + params explaining WHY the recommendation was generated. */
  explanationKey: string;
  explanationParams?: Record<string, string | number>;
  createdAt: string;
  decidedAt?: string;
}

export interface InsightsOverview {
  generatedAt: string;
  /** Distinct products with stock positions analyzed. */
  productsAnalyzed: number;
  /** Products with enough sales history for a real forecast. */
  productsForecastable: number;
  pendingRecommendations: number;
  /** True when the business has too little history for reliable forecasts. */
  limitedHistory: boolean;
}

export interface AiInsightsService {
  overview(businessId: string, branchId?: string | null): Promise<InsightsOverview>;
  insights(businessId: string, branchId?: string | null): Promise<ProductInsight[]>;
  recommendations(businessId: string, branchId?: string | null): Promise<Recommendation[]>;
  /** Record a human decision. Advisory only — never executes stock actions. */
  decide(
    businessId: string,
    recommendationId: string,
    decision: Exclude<RecommendationStatus, 'pending'>,
  ): Promise<Recommendation>;
}
