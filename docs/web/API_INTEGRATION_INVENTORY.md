# API integration inventory

Frontend ↔ backend contract map for the demo→API transition. Sources:

- **Contract doc:** `Retail-Server/docs/api/API_ARCHITECTURE.md` (Step-2 contract
  design — every endpoint below is _designed_, **none are implemented**; the
  server today exposes only `/health`, `/ready` and the `api` prefix).
- **Prisma schema:** `Retail-Server/apps/api/prisma/schema.prisma` — 161 models
  describe intended persistence, **not** API surface. A model never implies an
  endpoint.
- **Frontend ports:** `features/*/api/*.service.ts` interfaces +
  `lib/service-factories.ts` selection boundary.

Status legend: **Designed** = contract documented, unimplemented ·
**Not confirmed** = no contract exists · **Client ready** = frontend boundary
implemented and tested.

## Conventions (contract §1–§9, applies to every row)

- Base: `/api/v1/...`; unversioned `/health`, `/ready`. Auth: `Authorization:
Bearer` access token (memory) + httpOnly-cookie/OS-vault refresh. No tokens
  in localStorage; business/branch scope travels **in the URL path** — never
  headers. Success envelope `{ data, page?|nextCursor? }`; errors are RFC 9457
  problem documents (`code` is the stable branch key). Money = integer minor
  units `{amountMinor, currency}`; quantities = decimal strings. Unsafe writes
  accept `Idempotency-Key`; mutable resources use `version`/`If-Match`.
- Client-side: `apiRequestOrThrow` + `unwrapData` + `parseProblemDetails` in
  `lib/api-client.ts`; `api-auth.ts` typed endpoints; `workspace-context.ts`
  fails closed on missing business/branch.

## Inventory

| Domain           | Frontend capability (port)                                                                                      | Backend contract needed                                                                                                                                                                                                                                                                                                                                                                     | Contract status                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Demo `SessionProvider` (role pick, persisted memberships); `lib/api-auth.ts` prepared                           | `POST /v1/auth/login` `{email,password}` → `{accessToken,expiresIn,user}`; `POST /v1/auth/refresh` (cookie); `POST /v1/auth/logout`; password-reset request                                                                                                                                                                                                                                 | **Designed** — client ready, server absent. Refresh=rotation+reuse detection; 401→single refresh→sign-out                     |
| Membership       | `session.memberships` (role+branchIds per business)                                                             | `GET /v1/me/businesses` → `[{businessId,name,businessType,role,branchAccess,lastUsedAt}]`; per-request membership re-validation (revoked → 404)                                                                                                                                                                                                                                             | **Designed** — `apiListMyBusinesses` ready                                                                                    |
| Business         | Onboarding create; `BusinessContextSwitcher`; `business-context.service` port (mock impl)                       | `POST /v1/businesses` `{name,businessType,currency,timezone,firstBranch}` → 201 `{business,membership,branch}`; `GET /v1/businesses/{id}/context` → `{business,membership,branches,capabilities,permissions}`                                                                                                                                                                               | **Designed** — `apiCreateBusiness`/`apiGetBusinessContext` ready. Permissions shape navigation only                           |
| Branches         | `activeBranchId` workspace selection; branch switcher                                                           | Branch list inside business context response; branch-scoped routes `/businesses/{b}/branches/{br}/...`                                                                                                                                                                                                                                                                                      | **Designed** (via context endpoint; no standalone branch CRUD confirmed)                                                      |
| Catalog          | `CatalogService` port; `DemoCatalogService`; product/category/variant pages                                     | `POST/GET/PATCH /v1/businesses/{b}/products` — create contract §12.4 (variants, attributes, unit); `409 DUPLICATE_SKU`, `422 ATTRIBUTE_REQUIRED/INVALID_UNIT`; permission `catalog:product:write`                                                                                                                                                                                           | **Partially designed** — create documented; list/update/query params **Not confirmed** in detail                              |
| Inventory        | `InventoryService` port; balances, movements, stocktakes, transfers, receiving records, expiry                  | `POST /v1/businesses/{b}/branches/{br}/inventory/adjustments` `{reason,note,lines[{productId,variantId,quantityDelta,unitId}]}` + `Idempotency-Key` → `{movementId,lines[{quantityBefore/After}]}`; permission `inventory:stock:adjust` (Owner/Manager — never Business Admin); `422 INSUFFICIENT_STOCK` rejects whole batch                                                                | **Partially designed** — adjustments documented; balances/movements/stocktake/transfer **read+write contracts Not confirmed** |
| Suppliers        | Inside `PurchasingService` port (`Supplier`, `SupplierPage`, `SupplierQuery`)                                   | Supplier CRUD under business scope — **no dedicated contract section**                                                                                                                                                                                                                                                                                                                      | **Not confirmed**                                                                                                             |
| Purchasing       | `PurchasingService` port; PO lifecycle draft→…→received                                                         | `POST /v1/businesses/{b}/purchase-orders` `{supplierId,branchId,expectedAt,lines[{productId,variantId,quantity,unitCost}]}` → `draft`; `POST .../{id}/approve` (`procurement:po:approve`, Owner/Manager); `POST .../{id}/receivings` `{receivedAt,lines[{poLineId,quantity,batch?}]}` + Idempotency-Key; errors `409 PO_NOT_APPROVED`, `422 OVER_RECEIPT`, `409 VERSION_CONFLICT`           | **Designed** — create/approve/receive documented; list/detail/query **Not confirmed**                                         |
| Receiving        | Receiving records inside purchasing/inventory flows                                                             | Covered by `purchase-orders/{id}/receivings` (accepted quantities only affect stock; partial allowed)                                                                                                                                                                                                                                                                                       | **Designed** (as PO sub-resource)                                                                                             |
| POS / Sales      | `SalesService` port; `PosPage`; register sessions; checkout                                                     | `POST /v1/businesses/{b}/branches/{br}/sales` `{terminalId,shiftId,customerId,items[{productId,variantId,quantity,unitPrice}],payments[{method,amount}],clientCreatedAt}` + Idempotency-Key → `{saleId,receiptNumber,status,total,change,items,completedAt}`; permission `sales:sale:create` (Owner/Manager/Cashier); `422 PRICE_CHANGED` returns authoritative price; stock+payment atomic | **Designed** — sale create documented; sale list/detail/register-session contracts **Not confirmed**                          |
| Returns          | `SalesReturn` type inside sales domain; return/refund/quarantine flows                                          | `POST /v1/businesses/{b}/returns` `{saleId,branchId,reason,lines[{saleItemId,quantity}]}` → `requested`; `POST .../{id}/inspect` (Owner/Manager); `POST .../{id}/approve` `{refunds[{method,amount}]}` + Idempotency-Key (`after-sales:refund:approve`); errors `422 REFUND_EXCEEDS_PAID`, `409 INVALID_RETURN_STATE`; approved restock → inventory movement                                | **Designed** — lifecycle documented; list/detail **Not confirmed**                                                            |
| Offline POS sync | `OfflineQueue` (durable IDB, state machine, `processPending(submitter)`); `SyncSubmitter` injection point ready | `POST /v1/businesses/{b}/sync/operations` `{deviceId,branchId,operations[{operationId,type:'sale.completed',occurredAt,payload}]}` + `Device-Authorization` header → per-op `{outcome: accepted                                                                                                                                                                                             | duplicate                                                                                                                     | conflicted | rejected, code, reconciliationExceptionId}`; `conflicted`+`INSUFFICIENT_STOCK` = no commit + exception record (D-025) | **Designed** — envelope documented; `SyncSubmitter` adapter **Not implemented** (awaiting server) |
| Reports          | `ReportsService` port; 7 report pages aggregating domain services                                               | No report endpoints confirmed — frontend aggregates client-side today                                                                                                                                                                                                                                                                                                                       | **Not confirmed** — likely server read-models/facts (schema has `*DailyFact`, `ReportDefinition`, `ExportJob`)                |
| Notifications    | `NotificationsService` port; computed from domain signals                                                       | `Notification`/`NotificationDelivery`/`NotificationPreference` models exist; retrieval/read-state endpoints **Not confirmed**                                                                                                                                                                                                                                                               | **Not confirmed**                                                                                                             |
| Settings         | Settings page (language + business info; editing marked unavailable)                                            | `BusinessConfiguration`/`BusinessSetting`/`BranchSetting` models exist; GET/PATCH contracts **Not confirmed**                                                                                                                                                                                                                                                                               | **Not confirmed**                                                                                                             |
| Subscription     | Placeholder module (`/app/subscription`) — honest "planned"                                                     | `POST /v1/businesses/{b}/subscription/checkout-sessions` `{planId,billingCycle}` → `{paymentAttemptId,provider:'chapa',checkoutUrl,expiresAt}`; `POST /v1/webhooks/chapa` (signature-verified, public); client can never self-activate                                                                                                                                                      | **Designed** (checkout+webhook); plan-listing/status endpoints **Not confirmed**                                              |
| Forecasting/AI   | `ai-insights` placeholder module                                                                                | `GET /v1/businesses/{b}/intelligence/forecasts?...`; `GET/POST .../intelligence/recommendations[/{id}/review]` — advisory only, no stock/price/payment writes                                                                                                                                                                                                                               | **Designed** — out of current frontend scope                                                                                  |

## Cross-cutting confirmations

- **Auth transport:** Bearer access token (memory) + refresh via httpOnly cookie
  (web) / OS vault via main process (desktop). `setAuthTokenProvider` +
  `bindApiAuthTokenProvider` ready; **no token in localStorage** — matches
  contract §7.
- **Tenant isolation:** URL-path scoping; server re-validates membership per
  request; `requireWorkspaceContext` fails closed client-side. No
  `X-Business-Id`-style headers — contract forbids header-based selection.
- **Idempotency:** `Idempotency-Key` header on sale/adjustment/receiving/
  return-approve/checkout; `clientTransactionId` doubles as offline operation
  id (`(deviceId, operationId)` effective key).
- **Concurrency:** `version` + `If-Match`; `409 VERSION_CONFLICT`.
- **Pagination:** mandatory; `page/pageSize` (max 100) or `cursor/limit`.

## Blockers requiring backend developer input

1. **All `/api/v1` business routes are unimplemented** — only health probes exist.
2. List/read contracts for catalog, inventory balances/movements, sales,
   suppliers, POs, returns, notifications, reports, settings are undocumented
   beyond the create/command examples above.
3. Device credential issuance for `Device-Authorization` on sync is undesigned.
4. Permission-string mapping: contract uses `catalog:product:write`-style keys;
   frontend `ROLE_PERMISSIONS` uses `catalog.manage`-style keys — a mapping
   table is needed before adapters land.
5. Refresh-token delivery to the desktop renderer (main-process flow) is
   undesigned.
