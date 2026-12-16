/**
 * Deterministic demand-forecasting engine.
 *
 * This is REAL statistical forecasting, not AI theater: ordinary least
 * squares over daily unit sales with a residual-based prediction interval.
 * It deliberately refuses to forecast when history is too thin — callers
 * must surface the `insufficient_data` state instead of fabricating numbers.
 *
 * The engine is intentionally pure and dependency-free so it can be unit
 * tested exhaustively and later swapped for a server-side model (the Prisma
 * schema already reserves ForecastModel/ForecastRun/ForecastPoint) without
 * touching UI code.
 */

export interface DailyPoint {
  /** ISO date (YYYY-MM-DD). */
  date: string;
  qty: number;
}

export interface ForecastPoint {
  date: string;
  /** Point forecast (units/day), clamped at 0. */
  qty: number;
  /** Approximate 80% interval — honest uncertainty, not false precision. */
  lower: number;
  upper: number;
}

export type ForecastConfidence = 'low' | 'medium' | 'high';

export interface ForecastResult {
  status: 'ok' | 'insufficient_data';
  method: 'least_squares_daily' | null;
  observations: number;
  horizonDays: number;
  /** Null when status is insufficient_data. */
  confidence: ForecastConfidence | null;
  points: ForecastPoint[];
  /** Sum of forecasted units across the horizon. */
  totalForecast: number;
}

export const MIN_HISTORY_DAYS = 14;
export const MAX_HISTORY_DAYS = 84;

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function lastIsoDate(points: DailyPoint[]): string {
  return points.reduce((a, b) => (a.date > b.date ? a : b)).date;
}

/**
 * Forecast daily demand for `horizonDays` starting the day after the last
 * observation. Requires at least MIN_HISTORY_DAYS observations; uses at most
 * MAX_HISTORY_DAYS most recent points so old regime changes decay out.
 */
export function forecastDemand(
  input: DailyPoint[],
  horizonDays = 14,
  todayIso?: string,
): ForecastResult {
  const sorted = [...input].sort((a, b) => a.date.localeCompare(b.date));
  const window = sorted.slice(-MAX_HISTORY_DAYS);
  // Days with actual sales — a long run of zero-demand days is real history
  // for the regression but does NOT count toward the minimum evidence needed
  // to trust a forecast.
  const activeDays = window.filter((p) => p.qty > 0).length;
  const base: ForecastResult = {
    status: 'insufficient_data',
    method: null,
    observations: window.length,
    horizonDays,
    confidence: null,
    points: [],
    totalForecast: 0,
  };
  if (window.length < MIN_HISTORY_DAYS || activeDays < MIN_HISTORY_DAYS) return base;

  const n = window.length;
  const xs = window.map((_, i) => i);
  const ys = window.map((p) => p.qty);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - meanX) * (ys[i]! - meanY);
    sxx += (xs[i]! - meanX) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = meanY - slope * meanX;

  const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]!));
  const variance = residuals.reduce((a, r) => a + r * r, 0) / Math.max(n - 2, 1);
  const stddev = Math.sqrt(variance);
  const cv = meanY > 0 ? stddev / meanY : stddev > 0 ? 1 : 0;

  let confidence: ForecastConfidence;
  if (n >= 42 && cv < 0.5) confidence = 'high';
  else if (n >= 28 && cv < 1.0) confidence = 'medium';
  else confidence = 'low';

  const anchor = todayIso ?? lastIsoDate(window);
  const points: ForecastPoint[] = [];
  let total = 0;
  for (let h = 1; h <= horizonDays; h++) {
    const raw = intercept + slope * (n - 1 + h);
    const qty = Math.max(0, raw);
    // Interval widens with distance from the data — honest uncertainty.
    const spread = Math.max(stddev * 1.28, meanY * 0.15) * Math.sqrt(h / 7 + 0.5);
    points.push({
      date: addDays(anchor, h),
      qty: Math.round(qty * 100) / 100,
      lower: Math.max(0, Math.round((qty - spread) * 100) / 100),
      upper: Math.round((qty + spread) * 100) / 100,
    });
    total += qty;
  }

  return {
    status: 'ok',
    method: 'least_squares_daily',
    observations: n,
    horizonDays,
    confidence,
    points,
    totalForecast: Math.round(total * 100) / 100,
  };
}

/** Build a contiguous zero-filled daily series ending at `todayIso`. */
export function buildDailySeries(
  events: { at: string; qty: number }[],
  days: number,
  todayIso?: string,
): DailyPoint[] {
  const end = todayIso ?? new Date().toISOString().slice(0, 10);
  const endMs = new Date(`${end}T00:00:00Z`).getTime();
  const startMs = endMs - (days - 1) * 86_400_000;
  const byDate = new Map<string, number>();
  for (const e of events) {
    const d = e.at.slice(0, 10);
    if (d < new Date(startMs).toISOString().slice(0, 10) || d > end) continue;
    byDate.set(d, (byDate.get(d) ?? 0) + e.qty);
  }
  const out: DailyPoint[] = [];
  for (let i = 0; i < days; i++) {
    const iso = new Date(startMs + i * 86_400_000).toISOString().slice(0, 10);
    out.push({ date: iso, qty: byDate.get(iso) ?? 0 });
  }
  return out;
}
