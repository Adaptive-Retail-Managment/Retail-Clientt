# Backend dependencies — contracts the Retail-Server must provide

The frontend/desktop foundation is implemented only up to the boundaries below.
Everything past them is **blocked on backend work**; no frontend workaround has
been invented. Do not enable offline sync or authenticated features until these
contracts exist.

## 1. Authentication (blocks login, session, all protected routes)

Needed (contract now designed — `API_ARCHITECTURE.md` §12.1, §12.3):

- `POST /v1/auth/login` (credentials → `{accessToken, expiresIn, user}`),
  `POST /v1/auth/refresh` (rotation, cookie-based), `POST /v1/auth/logout`.
- `GET /v1/me/businesses` → memberships: `businessId`, `role`,
  `branchAccess` (all | branch-id list).
- `GET /v1/businesses/{id}/context` → branches, capabilities, permissions.
- Token transport is DECIDED: short-lived Bearer access token in memory;
  refresh via httpOnly Secure SameSite cookie (web) or OS credential vault
  through the main process (desktop). No localStorage tokens.

Frontend already supports: `setAuthTokenProvider()` / `bindApiAuthTokenProvider()`
in `api-client.ts`/`api-auth.ts`; typed `apiLogin`/`apiRefresh`/`apiLogout`/
`apiListMyBusinesses`/`apiGetBusinessContext`/`apiCreateBusiness` in
`lib/api-auth.ts` (unverified — server unimplemented); `SessionProvider`
models `unauthenticated | loading | authenticated` honestly.

## 2. Offline sale synchronization (blocks `OfflineQueue.processPending`)

The queue is fully implemented locally (`apps/web/src/lib/offline/`). The sync
endpoint is now **contract-designed** (Retail-Server
`docs/api/API_ARCHITECTURE.md` §12.11) though still unimplemented:

```
POST /api/v1/businesses/{businessId}/sync/operations
Device-Authorization: <device credential>   // issuance flow undesigned
{
  "deviceId": "uuid",
  "branchId": "uuid",
  "operations": [
    {
      "operationId": "uuid",      // == clientTransactionId; effective
n      "type": "sale.completed",   //   idempotency key is (deviceId, operationId)
      "occurredAt": "ISO-8601",
      "payload": { ...same shape as the sale command... }
    }
  ]
}
```

Per-operation outcomes: `accepted` | `duplicate` | `conflicted` |
`rejected`. A stock shortfall returns `conflicted` + `code:
INSUFFICIENT_STOCK` + `reconciliationExceptionId` — **no sale or movement is
committed** (D-025); the device keeps the transaction for manual resolution.

Required server semantics (unchanged):

- **Idempotency**: a repeated `operationId` returns the original
  result (`duplicate`), never a second sale. Mandatory for crash recovery —
  `recoverInterrupted()` resubmits `syncing` records that may already have
  been accepted.
- **Stock authority**: the server validates stock atomically. **No partial
  fulfillment** — insufficient stock conflicts the whole operation.
- **Outcome mapping** to the client `SyncSubmission` union:
  - `accepted`/`duplicate` (+ server id) → client marks `synced`
  - `rejected` (definitive, with reason) → client marks `rejected`
  - `conflicted` (stock/state mismatch needing review) → `conflict`
  - transport failure / 5xx / 429 → `retryable` → back to `pending`
- Reconciliation: `conflict`/`rejected` records stay visible on-device;
  resolution actions restricted server-side to Owner/Manager.

## 3. Health probes (already consumed)

`/health` and `/ready` are used by the system-status feature today; keep their
response shapes stable (`status`, `version`, `uptime`, db readiness/latency).

## 4. API base URL configuration

- Web dev: Vite proxy (`vite.config.ts`) → `http://localhost:4000`.
- Web production: `VITE_API_URL` build-time variable, or same-origin reverse proxy.
- Desktop packaged: `ARP_API_BASE_URL` in the Electron main-process environment,
  surfaced to the renderer via `app:get-runtime-config` IPC. **Never** a
  `VITE_` variable for secrets; the API base URL is not secret but must be
  configurable per environment.
