# Frontend domain contract mapping

What each domain type means today and what an Api*Service must map to/from.
All types live under `features/<domain>/api/*.types.ts` and are the contract
surface — pages never see raw API payloads.

## Catalog (`catalog.types.ts`)

- `Product`: id, businessId, categoryId, industry, name, sku, barcode?,
  description?, status (`draft|active|archived`), sellingPrice (ETB),
  variants[], stockByBranch (seed/fallback only), timestamps.
- `ProductVariant`: id, name, sku, sellingPrice, attributes.
- `ProductCategory`: id, businessId, name, status.
- `CatalogQuery` → server-side search/filter/sort/pagination
  (`CatalogPage { items, total, page, pageSize }`).
- **Mapping notes**: variants are embedded in the product payload; stock
  display comes from the inventory overlay, not the catalog record. API must
  return branch-aware availability separately or accept a branch param.
- Catalog writes never touch inventory — `stockByBranch` is read-only display.

## Inventory (`inventory.types.ts`)

- `StockBalance`: id `business|branch|product|variant`, onHand, reserved,
  quarantined, reorderLevel + denormalized product display fields.
  `availableOf = onHand - reserved`.
- `StockMovement`: immutable audit (type, signed qtyDelta, onHandBefore/After,
  optional quarantinedBefore/After, referenceId/Type, performedBy).
- `Stocktake` (draft→in_progress→pending_review→completed|cancelled) with
  lines preserving expected vs counted.
- `StockTransfer` (draft→requested→approved→in_transit→received|cancelled).
- `ReceivingRecord`, `ExpiryReport` (reported→verified→quarantined→released|
  disposed).
- **Atomicity dependency**: posting stocktakes, dispatch/receive transfers,
  receiving acceptance, and expiry quarantine/release/disposal each require a
  server-side multi-entity transaction equivalent to `DemoDatabase.transact`.
- Do NOT create a second inventory store client-side; the API is authoritative.

## Sales / POS (`sales.types.ts`)

- `Sale`: receiptNo, businessId, branchId, registerSessionId?, cashierId/Name,
  items[] (frozen productName/productSku/variantName/qty/unitPrice/lineTotal),
  itemCount, subtotal, discount, tax, total, payment{method, amountTendered?,
  changeGiven?, cardReference?, status}, status, clientTransactionId?,
  syncStatus, createdAt. **Server owns authoritative totals** — the frontend
  computes display estimates only.
- `CheckoutInput`: branchId, lines[{productId, variantId?, qty}],
  payment{method:'cash'|'card', amountTendered?, discount?},
  registerSessionId?, clientTransactionId? (idempotency key — REQUIRED for
  offline-originated sales).
- `RegisterSession`: openingFloat, expectedCash, actualCash, difference,
  openedBy/closedBy, status.
- `SalesReturn`: saleId, lines[{productId, variantId?, qty, reason,
  resellable}], refundMethod, refundAmount, registerSessionId?, status,
  inspectionNotes, quarantineInstead per line.
- `ReconciliationException`: clientTransactionId, summary, productName,
  requestedQty, availableQty, reason, attempts, status, resolution
  (`written_off|stock_replenished|sold_offline_ok`), resolver audit.
- `SaleQuery`/`SalePage`: branch/method/status/syncStatus/date/cashier
  filters, q search (receiptNo/id/clientTransactionId/cashierName), sort, paging.

## Offline transaction payload (`OfflineSalePayload` in demo-sales.service)

```
{ clientTransactionId, branchId, registerSessionId?, cashierId, cashierName,
  lines[{productId, variantId?, qty}],
  payment{method, amountTendered?, discount?}, createdAt }
```

Queue record adds `kind:'sale'`, `businessId`, `branchId`, state machine,
attempts, revalidationsUsed, lastError. Server sync contract:
`POST /api/offline/sales/sync` per `BACKEND_DEPENDENCIES.md` §2.

## Money conversion boundary (`pos/api/pricing.ts`)

- Storage/display: ETB major units, `round2` at every calc boundary.
- Future minor-unit API: `etbToMinorUnits` / `minorUnitsToEtb` are the ONLY
  conversion points — Api*Service mappers use them at the transport edge.
- Historical sale values are never recomputed; refunds derive from the stored
  snapshot via `refundForLine` (discount prorated, historical tax rate).

## Mapping requirements for Api*Service

1. Serialize domain types 1:1 where possible; keep frontend type names stable.
2. Translate HTTP errors via `httpErrorKind` → domain error codes.
3. Send `clientTransactionId` on every sale create (idempotency).
4. Preserve `businessId`/`branchId` scoping on every request.
5. Never let the client assert stock/totals — server recomputes.
