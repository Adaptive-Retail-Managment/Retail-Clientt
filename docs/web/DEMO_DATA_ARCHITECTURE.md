# Demo data architecture — Catalog, Inventory, POS & Sales

How the three implemented milestones persist demo data in IndexedDB, keep it
consistent, and stay replaceable by real backend services. Everything on this
page describes **implemented demo behavior** unless marked otherwise.

## Storage

- `lib/demo/idb.ts` — `DemoDatabase` (`arp-demo-data`, schema v3). One object
  store per entity, `businessId` index on every domain store, `transact()` for
  atomic multi-store readwrite transactions. `clearStores()` scopes resets so
  one domain never wipes another's data.
- `lib/offline/` — separate `arp-offline-pos` DB for the POS transaction queue
  (operational queue, not domain data).

## Demo mode & actor fallback

`lib/demo/mode.ts` exports `DEMO_ENVIRONMENT` (`enabled`, `seedVersion`,
`dataTag`) and `isDemoEnvironment()`. Today `enabled` is a compile-time `true`.

- `useInventoryService()` / `useSalesService()` resolve the acting user from
  the session membership. With **no membership**, they fall back to demo actors
  (owner / cashier) **only when `isDemoEnvironment()` is true**; otherwise the
  actor carries zero permissions and every service call fails closed.
- All permission and branch checks live in the services (`requireActor`,
  `assertBranchScope`), not just page visibility. Direct service calls with
  unauthorized actors are rejected.

## Seed versioning & reset

Each domain service stores `<domain>.seedVersion` in the `meta` store and
reseeds when it differs from `DEMO_ENVIRONMENT.seedVersion`. Catalog reset,
inventory reset, and sales reset each clear **only their own stores** —
catalog reseed cannot erase inventory balances or sales.

> **Caution:** bumping `seedVersion` reseeds that domain wholesale, including
> user-created demo records. Bump only when seed fixtures change shape, and
> treat it as a deliberate demo-data reset. The sales service tolerates the
> legacy string `'1'` written before versioning was aligned.

## Authoritative stock model

- `StockBalance` per (business, branch, product, variant): `onHand`,
  `reserved`, `quarantined`, `reorderLevel`.
- `availableOf(b) = onHand - reserved`. Quarantined units are **removed from
  `onHand`** into `quarantined` at quarantine time, so they are never sellable
  or transferable. Release restores them; disposal drops them.
- Every stock change writes an immutable `StockMovement` (signed `qtyDelta`,
  before/after, type, reference) inside the same transaction as the balance
  write — no orphan movements, no partial updates.
- `DemoCatalogService.overlayStock()` reads balances through the inventory
  service; embedded catalog `stockByBranch` is seed/fallback data only.

## Atomicity

Checkout, stocktake posting, transfer dispatch/receipt, receiving acceptance,
expiry quarantine/release/disposal, and returns all run inside one
`DemoDatabase.transact` spanning every affected store. A thrown error aborts
the whole transaction — verified by tests that inject failures mid-flow.

## POS checkout

- `commitSale` (shared by online checkout and offline sync) validates the open
  register session, reprices every line from the catalog, checks
  `availableOf >= qty`, then writes sale + `'sale'` movements + balance
  deductions atomically.
- Idempotent on `clientTransactionId`: a replay returns the existing sale —
  no duplicate sale, payment, movement, or receipt number.
- Cash: tendered ≥ total enforced before any write; change = tendered − total.
- Card: **simulated only** — `SIM-` reference, `status: 'simulated'`, no card
  data collected, no processor contacted.
- Tax: `SALES_TAX_RATE = 0.15` in `features/pos/api/pricing.ts` — a **demo
  assumption** (Ethiopian VAT), centralized for future per-business config.
  All money math rounds to 2 decimals via `round2`.

## Register sessions

One open session per branch. `expectedCash = openingFloat + cash sale totals −
cash refunds`. Refunds attribute to their session via
`SalesReturn.registerSessionId` (falls back to branch+time heuristic for
legacy rows). Closed sessions are immutable; differences are preserved.

## Offline lifecycle

`OfflineQueue` (pending → syncing → synced / rejected / conflict / retryable)
persists each sale with a `clientTransactionId` idempotency key and a full
`OfflineSalePayload`. `syncPending()` revalidates against **current**
authoritative stock through the same `commitSale` path:

- Success → `synced`, stock deducted once.
- Permanent failure (`VALIDATION` / `NOT_FOUND` / `FORBIDDEN` — e.g. insufficient
  stock, archived product, insufficient tendered) → `rejected` +
  `ReconciliationException` opened. The pending record is preserved, never
  partially fulfilled.
- Transient failure (`CONFLICT` — e.g. register session closed) → `retryable`,
  retried on the next drain.

This is a **local simulation** of server sync — not real multi-device
synchronization. The real contract is documented in `BACKEND_DEPENDENCIES.md`.

## Reconciliation

Exceptions list transaction id, cashier, branch, product, requested vs
available qty, reason, attempts. Resolution (`inventory.manage|physical` —
Owner/Manager; Admin view-only, Cashier excluded):

- `written_off` — accept the loss; the rejected transaction stays rejected, no
  stock or sale is created.
- `stock_replenished` — audited restock of the shortfall, then
  `retryTransaction` re-queues the **same** `clientTransactionId` (revalidation
  capped by `MAX_REVALIDATIONS`).

Known demo limitation: exceptions capture `lines[0]` for the product summary;
replenishment restocks that line's shortfall only.

## Returns & refunds

- Linked to the original sale; per-line qty ≤ sold − previously returned
  (checked inside the transaction, so concurrent returns can't double-refund).
- Refund = prorated line value net of the order discount × (1 + tax rate) —
  `pricing.refundForLine` guarantees a full return reproduces the sale total.
- Restock only when `resellable` and not quarantine-routed, via `'return'`
  movements. Pharmacy returns are always `quarantineInstead`.
- **Demo policies (unconfirmed — pending product decision):** 14-day exchange
  window for fashion/cosmetics; pharmacy quarantine routing; grocery
  resellable checks. Centralized in `pricing.ts`.

## Historical immutability

Sale lines freeze product name, SKU, variant, qty, unit price and line total at
checkout. Later catalog edits/archives never rewrite receipts.

## Backend integration path

Pages consume `SalesService` / `InventoryService` / `CatalogService` ports.
Swapping `Demo*Service` for `Api*Service` requires no page changes; the offline
queue's `SyncSubmitter` maps directly onto the server sync contract in
`BACKEND_DEPENDENCIES.md`.
