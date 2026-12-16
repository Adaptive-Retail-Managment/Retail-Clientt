import type { InventoryService } from '../../inventory/api/inventory.service';
import { availableOf, stockStatusOf } from '../../inventory/api/inventory.types';
import type { StockBalance } from '../../inventory/api/inventory.types';
import type { SalesService } from '../../pos/api/sales.service';
import type { Sale } from '../../pos/api/sales.types';
import type { ReportsActor } from '../../reports/api/demo-reports.service';
import { DemoNotificationsError } from '../../notifications/api/demo-notifications.service';
import { buildDailySeries, forecastDemand, type DailyPoint } from './forecast-engine';
import type {
  AiInsightsService,
  InsightsOverview,
  ProductInsight,
  Recommendation,
  RecommendationKind,
} from './ai-insights.types';

export { DemoNotificationsError as DemoAiInsightsError };

const DECISIONS_KEY = 'arp.demo.ai.decisions.v1';
const HISTORY_DAYS = 84;
const SLOW_MOVER_DAYS = 30;
const EXPIRY_WINDOW_DAYS = 45;
const MAX_PAGES = 20;
const MAX_RECOMMENDATIONS = 100;

interface Deps {
  inventory: InventoryService;
  sales: SalesService;
}

type Decisions = Record<string, { decision: 'approved' | 'dismissed'; decidedAt: string }>;

function readDecisions(businessId: string): Decisions {
  try {
    const raw = window.localStorage.getItem(DECISIONS_KEY);
    if (!raw) return {};
    const all = JSON.parse(raw) as Record<string, Decisions>;
    return all[businessId] ?? {};
  } catch {
    return {};
  }
}

function writeDecision(businessId: string, id: string, decision: Decisions[string]): void {
  try {
    const raw = window.localStorage.getItem(DECISIONS_KEY);
    const all = (raw ? JSON.parse(raw) : {}) as Record<string, Decisions>;
    all[businessId] = { ...(all[businessId] ?? {}), [id]: decision };
    window.localStorage.setItem(DECISIONS_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked — decision stays in-memory for this session only.
  }
}

async function fetchAllSales(sales: SalesService, businessId: string): Promise<Sale[]> {
  const out: Sale[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await sales.listSales(businessId, {
      page,
      pageSize: 50,
      sort: '-date',
      status: 'completed',
    });
    out.push(...res.items);
    if (out.length >= res.total || res.items.length === 0) break;
  }
  return out;
}

async function fetchAllBalances(
  inventory: InventoryService,
  businessId: string,
): Promise<StockBalance[]> {
  const out: StockBalance[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await inventory.listBalances(businessId, { page, pageSize: 50 });
    out.push(...res.items);
    if (out.length >= res.total || res.items.length === 0) break;
  }
  return out;
}

function keyOf(b: StockBalance): string {
  return `${b.productId}|${b.variantId ?? '-'}`;
}

function recId(kind: RecommendationKind, b: StockBalance): string {
  return `${kind}|${keyOf(b)}|${b.branchId}`;
}

function daysAgo(n: number, todayIso: string): string {
  const d = new Date(`${todayIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * AI Insights service — aggregates REAL sales history and stock positions
 * into forecasts and advisory recommendations. Requires `ai.insights`
 * (owner only per ROLE_PERMISSIONS). Never mutates inventory or purchasing.
 */
export class DemoAiInsightsService implements AiInsightsService {
  constructor(
    private readonly deps: Deps,
    private readonly actor: ReportsActor | null,
  ) {}

  private requireInsights(): void {
    if (!this.actor || !this.actor.permissions.includes('ai.insights')) {
      throw new DemoNotificationsError('ai.insights permission required', 'FORBIDDEN');
    }
  }

  private allowedBranches(): Set<string> | null {
    const assigned = this.actor?.branchIds ?? [];
    return assigned.length > 0 ? new Set(assigned) : null;
  }

  private async collect(
    businessId: string,
    branchId?: string | null,
  ): Promise<{ balances: StockBalance[]; sales: Sale[]; todayIso: string }> {
    const [balances, sales] = await Promise.all([
      fetchAllBalances(this.deps.inventory, businessId),
      fetchAllSales(this.deps.sales, businessId),
    ]);
    const allowed = this.allowedBranches();
    const scoped = balances.filter(
      (b) => (!branchId || b.branchId === branchId) && (!allowed || allowed.has(b.branchId)),
    );
    const scopedSales = sales.filter(
      (s) =>
        (!branchId || s.branchId === branchId) &&
        (!allowed || allowed.has(s.branchId)) &&
        s.status === 'completed',
    );
    return {
      balances: scoped,
      sales: scopedSales,
      todayIso: new Date().toISOString().slice(0, 10),
    };
  }

  private buildInsights(
    balances: StockBalance[],
    sales: Sale[],
    todayIso: string,
  ): ProductInsight[] {
    // Index sale events per product|variant key.
    const eventsByKey = new Map<string, { at: string; qty: number }[]>();
    const productNames = new Map<string, string>();
    for (const s of sales) {
      for (const item of s.items) {
        const k = `${item.productId}|${item.variantId ?? '-'}`;
        const arr = eventsByKey.get(k) ?? [];
        arr.push({ at: s.createdAt, qty: item.qty });
        eventsByKey.set(k, arr);
        if (!productNames.has(k)) productNames.set(k, item.productName);
      }
    }

    const cutoff30 = daysAgo(SLOW_MOVER_DAYS, todayIso);
    return balances.map((b) => {
      const k = keyOf(b);
      const events = eventsByKey.get(k) ?? [];
      const series: DailyPoint[] = buildDailySeries(events, HISTORY_DAYS, todayIso);
      const forecast = forecastDemand(series, 14, todayIso);
      const soldLast30d = events
        .filter((e) => e.at.slice(0, 10) >= cutoff30)
        .reduce((a, e) => a + e.qty, 0);
      return {
        productId: b.productId,
        variantId: b.variantId,
        productName: productNames.get(k) ?? b.productName,
        productSku: b.variantSku ?? b.productSku,
        branchId: b.branchId,
        available: availableOf(b),
        onHand: b.onHand,
        reorderLevel: b.reorderLevel,
        soldLast30d,
        forecast,
      };
    });
  }

  async overview(businessId: string, branchId?: string | null): Promise<InsightsOverview> {
    this.requireInsights();
    const { balances, sales, todayIso } = await this.collect(businessId, branchId);
    const insights = this.buildInsights(balances, sales, todayIso);
    const decisions = readDecisions(businessId);
    const recs = this.buildRecommendations(balances, insights, decisions, todayIso);
    return {
      generatedAt: new Date().toISOString(),
      productsAnalyzed: insights.length,
      productsForecastable: insights.filter((i) => i.forecast.status === 'ok').length,
      pendingRecommendations: recs.filter((r) => r.status === 'pending').length,
      limitedHistory: insights.every((i) => i.forecast.status === 'insufficient_data'),
    };
  }

  async insights(businessId: string, branchId?: string | null): Promise<ProductInsight[]> {
    this.requireInsights();
    const { balances, sales, todayIso } = await this.collect(businessId, branchId);
    return this.buildInsights(balances, sales, todayIso);
  }

  private buildRecommendations(
    balances: StockBalance[],
    insights: ProductInsight[],
    decisions: Decisions,
    todayIso: string,
  ): Recommendation[] {
    const byKey = new Map(insights.map((i) => [`${i.productId}|${i.variantId ?? '-'}`, i]));
    const out: Recommendation[] = [];

    const push = (r: Omit<Recommendation, 'status' | 'createdAt' | 'decidedAt'>) => {
      const d = decisions[r.id];
      out.push({
        ...r,
        status: d?.decision ?? 'pending',
        createdAt: todayIso,
        decidedAt: d?.decidedAt,
      });
    };

    for (const b of balances) {
      const insight = byKey.get(keyOf(b));
      if (!insight) continue;
      const status = stockStatusOf(b);
      const f = insight.forecast;

      // Replenishment: real low/out-of-stock signal. Sized only when a real
      // forecast exists — insufficient history yields an unsized advisory.
      if (status === 'low_stock' || status === 'out_of_stock' || status === 'quarantined') {
        const sized = f.status === 'ok' && f.totalForecast > insight.available;
        push({
          id: recId('replenish', b),
          kind: 'replenish',
          productId: b.productId,
          variantId: b.variantId,
          productName: insight.productName,
          productSku: insight.productSku,
          branchId: b.branchId,
          suggestedQty: sized ? Math.ceil(f.totalForecast - insight.available) : undefined,
          confidence: f.confidence,
          explanationKey: sized ? 'ai.recs.replenish.sized' : 'ai.recs.replenish.unsized',
          explanationParams: {
            available: insight.available,
            forecast: Math.round(f.totalForecast),
            days: f.horizonDays,
            suggested: sized ? Math.ceil(f.totalForecast - insight.available) : 0,
          },
        });
      }

      // Overstock: well-supplied relative to forecast demand.
      if (
        f.status === 'ok' &&
        f.totalForecast > 0 &&
        insight.available > f.totalForecast * 3 &&
        insight.soldLast30d > 0
      ) {
        const coverDays = Math.round((insight.available / f.totalForecast) * f.horizonDays);
        push({
          id: recId('overstock', b),
          kind: 'overstock',
          productId: b.productId,
          variantId: b.variantId,
          productName: insight.productName,
          productSku: insight.productSku,
          branchId: b.branchId,
          suggestedQty: coverDays,
          confidence: f.confidence,
          explanationKey: 'ai.recs.overstock',
          explanationParams: {
            available: insight.available,
            forecast: Math.round(f.totalForecast),
            coverDays,
          },
        });
      }

      // Slow-moving: real zero sales over the window while stock sits.
      if (insight.soldLast30d === 0 && insight.available > 0) {
        push({
          id: recId('slow_moving', b),
          kind: 'slow_moving',
          productId: b.productId,
          variantId: b.variantId,
          productName: insight.productName,
          productSku: insight.productSku,
          branchId: b.branchId,
          suggestedQty: insight.available,
          confidence: null,
          explanationKey: 'ai.recs.slow_moving',
          explanationParams: { days: SLOW_MOVER_DAYS, available: insight.available },
        });
      }
    }

    // Expiry risk: open expiry reports inside the risk window — merged by
    // the caller in recommendations().
    return out;
  }

  async recommendations(businessId: string, branchId?: string | null): Promise<Recommendation[]> {
    this.requireInsights();
    const { balances, sales, todayIso } = await this.collect(businessId, branchId);
    const insights = this.buildInsights(balances, sales, todayIso);
    const decisions = readDecisions(businessId);

    // Merge expiry-risk recommendations from real expiry reports.
    const expiryReports = await this.deps.inventory.listExpiryReports(businessId);
    const allowed = this.allowedBranches();
    const cutoff = addDaysIso(todayIso, EXPIRY_WINDOW_DAYS);
    const expiryByProduct = new Map<string, { qty: number; earliest?: string }>();
    for (const r of expiryReports) {
      if (!['reported', 'verified'].includes(r.status)) continue;
      if (!r.expiryDate || r.expiryDate > cutoff) continue;
      if (branchId && r.branchId !== branchId) continue;
      if (allowed && !allowed.has(r.branchId)) continue;
      const k = `${r.productId}|${r.variantId ?? '-'}`;
      const cur = expiryByProduct.get(k) ?? { qty: 0 };
      cur.qty += Math.max(0, r.reportedQty - r.quarantinedQty);
      if (!cur.earliest || r.expiryDate < cur.earliest) cur.earliest = r.expiryDate;
      expiryByProduct.set(k, cur);
    }

    const base = this.buildRecommendations(balances, insights, decisions, todayIso);
    const seen = new Set(base.map((r) => r.id));
    for (const [k, info] of expiryByProduct) {
      if (info.qty <= 0) continue;
      const insight = insights.find((i) => `${i.productId}|${i.variantId ?? '-'}` === k);
      const b = balances.find((x) => keyOf(x) === k);
      if (!b || !insight) continue;
      const id = recId('expiry_risk', b);
      if (seen.has(id)) continue;
      const d = decisions[id];
      base.push({
        id,
        kind: 'expiry_risk',
        productId: b.productId,
        variantId: b.variantId,
        productName: insight.productName,
        productSku: insight.productSku,
        branchId: b.branchId,
        suggestedQty: info.qty,
        confidence: null,
        explanationKey: 'ai.recs.expiry_risk',
        explanationParams: { qty: info.qty, date: info.earliest ?? '' },
        status: d?.decision ?? 'pending',
        createdAt: todayIso,
        decidedAt: d?.decidedAt,
      });
    }
    return base.sort((a, b) => a.id.localeCompare(b.id)).slice(0, MAX_RECOMMENDATIONS);
  }

  async decide(
    businessId: string,
    recommendationId: string,
    decision: 'approved' | 'dismissed',
  ): Promise<Recommendation> {
    this.requireInsights();
    // Verify the recommendation actually exists before recording a decision —
    // decisions on fabricated ids must fail, not silently persist.
    const recs = await this.recommendations(businessId);
    const target = recs.find((r) => r.id === recommendationId);
    if (!target) {
      throw new DemoNotificationsError('Recommendation not found', 'FORBIDDEN');
    }
    writeDecision(businessId, recommendationId, {
      decision,
      decidedAt: new Date().toISOString(),
    });
    return { ...target, status: decision, decidedAt: new Date().toISOString() };
  }
}
