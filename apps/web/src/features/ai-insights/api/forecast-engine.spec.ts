import { describe, expect, it } from 'vitest';
import { buildDailySeries, forecastDemand, MIN_HISTORY_DAYS } from './forecast-engine';

function series(values: number[], startDate = '2026-01-01'): { date: string; qty: number }[] {
  return values.map((qty, i) => {
    const d = new Date(`${startDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return { date: d.toISOString().slice(0, 10), qty };
  });
}

describe('forecastDemand', () => {
  it('refuses to forecast with insufficient history', () => {
    const res = forecastDemand(series([1, 2, 3, 4, 5]), 14, '2026-03-01');
    expect(res.status).toBe('insufficient_data');
    expect(res.points).toHaveLength(0);
    expect(res.confidence).toBeNull();
    expect(res.observations).toBe(5);
  });

  it('requires at least MIN_HISTORY_DAYS observations', () => {
    const justEnough = series(new Array(MIN_HISTORY_DAYS).fill(3), '2026-01-01');
    const res = forecastDemand(justEnough, 7, '2026-02-01');
    expect(res.status).toBe('ok');
    expect(res.points).toHaveLength(7);
    expect(res.totalForecast).toBeGreaterThan(0);
  });

  it('forecasts a stable upward trend above the recent level', () => {
    // 40 days ramping 1→40 units/day.
    const vals = Array.from({ length: 40 }, (_, i) => i + 1);
    const res = forecastDemand(series(vals, '2026-01-01'), 7, '2026-02-10');
    expect(res.status).toBe('ok');
    expect(res.confidence).not.toBeNull();
    expect(res.points[0]!.qty).toBeGreaterThan(40);
    // Points are ordered and intervals bracket the point estimate.
    expect(res.points[0]!.lower).toBeLessThanOrEqual(res.points[0]!.qty);
    expect(res.points[0]!.upper).toBeGreaterThanOrEqual(res.points[0]!.qty);
  });

  it('clamps negative forecasts at zero for declining series', () => {
    const vals = Array.from({ length: 30 }, (_, i) => Math.max(0, 30 - i));
    const res = forecastDemand(series(vals, '2026-01-01'), 14, '2026-02-01');
    expect(res.status).toBe('ok');
    for (const p of res.points) {
      expect(p.qty).toBeGreaterThanOrEqual(0);
      expect(p.lower).toBeGreaterThanOrEqual(0);
    }
  });

  it('widens intervals further into the horizon', () => {
    const vals = Array.from({ length: 40 }, (_, i) => 10 + (i % 5));
    const res = forecastDemand(series(vals, '2026-01-01'), 14, '2026-02-10');
    const first = res.points[0]!.upper - res.points[0]!.lower;
    const last = res.points[13]!.upper - res.points[13]!.lower;
    expect(last).toBeGreaterThanOrEqual(first);
  });
});

describe('buildDailySeries', () => {
  it('fills missing days with zeros and sums same-day events', () => {
    const points = buildDailySeries(
      [
        { at: '2026-03-10T10:00:00Z', qty: 2 },
        { at: '2026-03-10T15:00:00Z', qty: 3 },
        { at: '2026-03-12T09:00:00Z', qty: 1 },
        { at: '2020-01-01T00:00:00Z', qty: 99 }, // outside window — dropped
      ],
      5,
      '2026-03-12',
    );
    expect(points).toHaveLength(5);
    expect(points.map((p) => p.date)).toEqual([
      '2026-03-08',
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
    ]);
    expect(points[2]!.qty).toBe(5);
    expect(points[4]!.qty).toBe(1);
    expect(points[0]!.qty).toBe(0);
  });
});
