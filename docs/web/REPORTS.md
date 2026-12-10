# Reports & Business Intelligence — Frontend Documentation

## Architecture

`features/reports/` is a **read-only aggregation layer**. It owns no data;
every figure is computed at query time from the existing operational
services:

| Report              | Primary sources                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| Sales               | `SalesService.listSales` / `listReturns`                                                                 |
| Inventory           | `InventoryService.listBalances` / `listMovements` / `listStocktakes` / `listTransfers` / `listReceiving` |
| Product performance | `SalesService` sale lines + `CatalogService` products/categories                                         |
| Purchasing          | `PurchasingService.listOrders` / `listEvents`                                                            |
| Branch comparison   | All of the above, grouped by `branchId`                                                                  |
| Activity            | All of the above, merged and sorted by timestamp                                                         |

Key files:

- `api/reports.types.ts` — `ReportsService` port + all report result types.
- `api/demo-reports.service.ts` — `DemoReportsService`, the only implementation.
  Constructor-injected domain services; permission and branch-scope checks are
  enforced **in the service layer**, not just in the UI.
- `hooks/use-reports.ts` — session actor resolution + per-report loaders.
- `hooks/use-report-options.ts` — filter dropdown data (branches, categories,
  products, suppliers) via existing services.
- `utils/report-utils.ts` — date presets, ETB/number formatting, CSV export.
- `components/` — KPI cards, filter bar, status pills, bar rows, CSV button.
- `pages/` — `ReportsLayout` (tab shell) + 7 pages under `/app/reports`.

`lib/service-factories.ts` exposes `createReportsService(actor)` and
`createDashboardService(actor)`. In API mode both return
`unavailableService(...)` proxies that reject with `ServiceModeError` — there
is **no silent fallback to demo data**.

## KPI formulas (ETB major units)

Revenue-eligible sale = `status === 'completed'` **and**
`syncStatus === 'synced'`.

- `grossSales` = Σ `Sale.subtotal`
- `discounts` = Σ `Sale.discount` (order-level discounts)
- `tax` = Σ `Sale.tax` (15% VAT demo rate — **informational only**, the UI
  labels it as not accounting-compliant)
- `saleTotals` = Σ `Sale.total`
- `refunds` = Σ approved `SalesReturn.refundAmount` whose `createdAt` is in
  range (rejected returns excluded)
- `netSales` = `saleTotals − refunds`
- `avgTransaction` = `saleTotals / revenue-eligible sale count`
- `byDay[].net` = `Sale.total` per day minus refunds attributed to the
  return's own date

**Excluded from revenue, but counted and displayed:**
`pending_sync` (offline queued), `rejected` (failed revalidation) and
`voided` sales. A sale that syncs later appears exactly once with
`syncStatus === 'synced'` — there is no double counting because the pending
record and the synced record are the same `Sale` row updated in place.

Inventory:

- `availableUnits` = Σ (`onHand − reserved`); quarantined units live in a
  separate counter and can never be sold — `availableOf()` in
  `inventory.types.ts` is the single source of truth.
- `lowStockItems` / `outOfStockItems` / `quarantinedItems` use
  `stockStatusOf()` — the same predicate the inventory UI uses.
- `valuation` = Σ `onHand × catalog costPrice` (variant cost when present).
  **Only populated for actors holding `reports.view`** (owner, business
  admin); everyone else gets `valuation: null` + `valuationBasis:
'unavailable'` and the UI hides the card entirely.

Purchasing:

- `orderedValue` = Σ `PurchaseOrder.total` over non-cancelled orders —
  **order value, not received value** (labelled accordingly in the UI).
- `acceptedValue` = Σ `acceptedQty × unitCost` — actual accepted inventory
  cost from PO lines linked to receiving inspections.
- `outstandingUnits` / `receivedUnits` = Σ line quantities over
  non-cancelled orders.
- Status counts come from the derived PO status
  (`partially_received`/`received` are computed by `DemoPurchasingService`
  from linked `ReceivingRecord`s — reports reuse that derivation, they do
  not recompute it).

Product performance:

- `revenue` per product = Σ `SaleItem.lineTotal` over revenue-eligible sales.
- `returnedUnits` = approved return quantities (refund amounts are
  order-level and cannot be attributed per line — revenue is **not** reduced
  per product; `returnedUnits` is shown alongside so the reader can adjust).
- `noSales` = active catalog products with zero sale lines in range.
- `insufficientData` flag when < 3 revenue sales — the UI warns that
  rankings may be unrepresentative instead of fabricating confidence.

## Filters

`ReportQuery { branchId, from, to, categoryId, productId, supplierId, status,
movementType }`. The filter bar offers presets (today, yesterday, last 7/30
days, this month, last month, custom range) which `presetRange()` expands to
explicit ISO `from`/`to` bounds — aggregation never reads "now", so results
are deterministic and timezone-safe (all comparisons are lexicographic on
ISO-8601 strings stored by the services).

Each page enables only the filters relevant to its data; irrelevant filters
are simply not rendered. "Clear filters" resets to the default 30-day window.

## Permissions & branch scope

Enforced twice: nav/tab visibility **and** inside `DemoReportsService`.

| Role                            | Reports access                                                                                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner (`reports.view`)          | All reports, all branches, cost valuation, PO values                                                                                                           |
| Business Admin (`reports.view`) | Same read scope as owner (no physical ops anywhere)                                                                                                            |
| Manager (`reports.branch`)      | Sales/inventory/product/branch-compare/activity, **assigned branches only**; no purchasing analytics, no cost valuation, PO values hidden in branch comparison |
| Cashier (`pos.access`)          | Denied — service throws `DemoReportsError('FORBIDDEN')`                                                                                                        |

Branch scoping: `scopedBranchIds()` returns `null` for `reports.view`
actors; otherwise the actor's `branchIds`. Every loader filters results by
branch **after** fetching, so even if a domain service returns
business-wide rows the report can never leak an unassigned branch.
Requesting an explicit `branchId` outside the scope throws `FORBIDDEN`.

## Dashboard integration

`LiveDashboardService` (`features/dashboard/api/live-dashboard.service.ts`)
implements the existing `DashboardService` port using the same aggregation
rules: today's net sales, transaction count, catalog/inventory health,
low-stock rows, 14-day sales series and a merged recent-activity feed.
Module navigation descriptors still come from the static mock (they are
navigation metadata, not data). `useDashboardService()` falls back to the
mock for actors without `sales.view` (cashiers) so the POS shortcut keeps
working.

## Export

`utils/report-utils.ts` → `toCsv()` / `downloadCsv()`:

- Exports the **currently filtered** dataset (each page builds rows from the
  loaded report).
- UTF-8 BOM prefix so Excel opens Amharic text correctly.
- `csvCell()` guards spreadsheet formula injection: any cell starting with
  `=`, `+`, `-`, `@`, tab or CR is prefixed with `'`.
- Dates are ISO `YYYY-MM-DD`; ETB values are plain numbers (major units).
- Exports go through the same service calls, so role/branch restrictions
  apply identically.

## Known limitations

- **No backend**: all data is demo/IndexedDB. API mode fails closed.
- **Timezone**: day/month bucketing uses UTC ISO prefixes; there is no
  business-timezone concept yet.
- **Returns attribution**: refund amounts are order-level; per-product
  revenue is gross of returns (returned units shown separately).
- **Variant performance**: aggregated by `productId|variantId` but the UI
  shows the product name; variant names appear in the SKU column.
- **Supplier "performance"** is limited to order/received/outstanding
  counts and values — there is no lead-time or quality-score data in the
  purchasing model yet.
- **No AI forecasting** — explicitly out of scope for this milestone.
- Onboarded demo businesses have empty data → reports show honest empty
  states.

## API integration readiness

`ReportsService` is a narrow read port; `ApiReportsService` can implement it
against future endpoints (or compose client-side from existing API services).
The service layer already enforces authZ, so an API adapter must preserve:
branch scoping, cost-visibility gating, and the revenue-eligibility rule
(`completed` + `synced` only). Financial formulas are documented above and
mirrored in `reports.types.ts`.
