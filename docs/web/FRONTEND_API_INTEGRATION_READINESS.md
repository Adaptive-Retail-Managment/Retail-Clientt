# Frontend API integration readiness

Audit of the service architecture ahead of backend integration (frontend only —
no backend endpoints exist or are assumed).

## Architecture

`UI → Hooks → Service Port → Service Implementation`

- **Ports** (interfaces pages/hooks code against):
  - `features/catalog/api/catalog.service.ts` — `CatalogService`
  - `features/inventory/api/inventory.service.ts` — `InventoryService`
  - `features/pos/api/sales.service.ts` — `SalesService`
  - `features/dashboard/api/business-context.service.ts` — `BusinessContextService`
- **Implementations**: `Demo*Service` (IndexedDB, `lib/demo/idb.ts`) are the only
  implementations today. No `Api*Service` adapters exist yet — intentionally.
- **Actor model**: inventory/sales services take an `InventoryActor`/`SalesActor`
  (userId, displayName, permissions, branchIds). Hooks build it from
  `SessionProvider` membership + `ROLE_PERMISSIONS`. Catalog is actor-less
  (businessId-scoped reads only — a known gap; the API must enforce authZ).

## Service selection

`lib/service-mode.ts` + `lib/service-factories.ts` are the single selection
point:

- `VITE_ARP_SERVICE_MODE` = `demo` (default) | `api`. Invalid values throw
  `ServiceModeError` — never silently treated as demo.
- `getCatalogService()`, `createInventoryService(actor)`,
  `createSalesService(actor)` return Demo implementations in demo mode.
- In `api` mode they return cached `unavailableService` proxies: every call
  rejects with `ServiceModeError` naming the missing `Api*Service`. Pages show
  their existing error states — **no silent fallback to demo data, no
  privileged demo actors**.
- Privileged demo actor fallbacks (inventory→owner, sales→cashier) additionally
  require `isDemoEnvironment()`; outside demo mode an empty-permission actor
  fails closed.

## API client

`lib/api-client.ts` + `lib/api-config.ts`:

- `resolveApiBaseUrl()` — Electron runtime config (IPC) → `VITE_API_URL` →
  same-origin (Vite proxy in dev). `file://` without config → `ApiConfigError`.
- `apiRequest(path, { method, body, headers, timeoutMs, signal, validate })` —
  JSON in/out, `X-Request-Id` correlation header, injectable
  `setAuthTokenProvider()` (Bearer), timeout + abort. Throws `ApiRequestError`
  (`timeout|network|aborted|config`) when no HTTP response arrives; returns
  `{ ok, status, body }` otherwise.
- `apiRequestOrThrow` — business-endpoint variant: non-2xx throws
  `ApiHttpError` (`kind` + problem-details `code`/`correlationId` attached).
- `parseProblemDetails` / `apiHttpErrorFromResponse` — RFC 9457 problem
  documents per contract §6; `unwrapData` enforces the `{ data }` envelope.
- `ApiHttpError` + `httpErrorKind(status)` classify responses:
  401→unauthorized, 403→forbidden, 404→not_found, 409→conflict,
  4xx→validation, 5xx→server.
- `lib/api-auth.ts` — typed, tested client for the documented auth/context
  endpoints (`/api/v1/auth/*`, `/api/v1/me/businesses`,
  `/api/v1/businesses/{id}/context`, `POST /api/v1/businesses`) plus
  `bindApiAuthTokenProvider`. Prepared only — server unimplemented, demo
  session untouched.
- `lib/workspace-context.ts` — `requireWorkspaceContext` fails closed when
  business/branch selection is missing; for future Api*Service adapters.

## Business & branch context

`WorkspaceProvider` holds `activeBusinessId`/`activeBranchId`. Services validate
`businessId` on every call and `assertBranchScope(actor, branchId)` for
branch-limited roles. The API must re-validate all of this server-side —
frontend checks are UX, not security.

## Error mapping

| Domain error `.code`   | Meaning                              | API equivalent                 |
| ---------------------- | ------------------------------------ | ------------------------------ |
| `VALIDATION`           | bad input / stock rules              | 422 / `validation`             |
| `FORBIDDEN`            | permission/branch scope              | 403 / `forbidden`              |
| `NOT_FOUND`            | missing record                       | 404 / `not_found`              |
| `CONFLICT`             | state conflict (e.g. closed session) | 409 / `conflict`               |
| `DEMO_ONLY`            | demo-gated op                        | n/a                            |
| `ApiRequestError.kind` | no HTTP response                     | timeout/network/aborted/config |

## Known limitations

- No `Api*Service` implementations exist; api mode is a deliberate dead-end
  until contracts land (`docs/web/BACKEND_DEPENDENCIES.md`).
- `defaultBusinessContextService` (business profiles) and dashboard/onboarding
  mocks are separate from the three domain ports — still demo-only.
- Catalog service performs no permission checks (M1 design).
- Auth mechanism is contract-decided (Bearer + cookie refresh) and the typed
  client exists in `lib/api-auth.ts`, but SessionProvider still runs the demo
  session — wiring real login/refresh is future work pending the server.
