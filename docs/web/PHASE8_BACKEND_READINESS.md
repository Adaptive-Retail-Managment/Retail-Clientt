# Phase 8 backend readiness gate — result: BLOCKED

Date: 2026-12-08 · Branch: `feature/member-2-design-system-shell-pos` ·
Backend inspected: `Retail-Server` @ `feature/database-foundation-sosi-1221`
(HEAD `d8fd5df` — PostgreSQL foundation migration only; working tree clean
except an untracked review zip).

## Gate outcome

The mandatory readiness gate **failed**: no authentication or business-context
endpoint exists. Per the phase stop-condition, the vertical slice is **not**
claimed complete. Everything below is verified against the _running_ server,
not just documentation.

## Live probe evidence

Server started locally (`apps/api`, `pnpm dev`, port 4000):

| Probe                                          | Result                                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /health`                                  | `200 {"status":"ok",...}` — liveness works                                       |
| `GET /ready`                                   | `503/degraded` — `checks.database.status:"down"` (Postgres on :5433 not running) |
| `POST /api/v1/auth/login`                      | `404 Cannot POST` — route absent                                                 |
| `POST /api/v1/auth/refresh`                    | `404` — absent                                                                   |
| `POST /api/v1/auth/logout`                     | `404` — absent                                                                   |
| `GET /api/v1/me/businesses`                    | `404` — absent                                                                   |
| `GET /api/v1/businesses/{id}/context`          | `404` — absent                                                                   |
| `GET /api/v1/businesses/{id}/products`         | `404` — absent                                                                   |
| `GET /api/v1/businesses/{id}/products/{id}`    | `404` — absent                                                                   |
| `POST /api/v1/businesses/{id}/sync/operations` | `404` — absent                                                                   |

Reproduce anytime: `node apps/web/scripts/api-readiness-probe.mjs` (added this
phase) against a running API.

Only `HealthController` (`/health`, `/ready`) is mapped — confirmed in
`app.module.ts` and startup route logs. `@arp/contracts` contains only the
Electron bridge types; the Prisma schema (161 models) is persistence design,
not API surface.

## What the frontend already has (verified with mocked tests, 319/319 suite)

- `lib/api-client.ts` — transport, timeouts, aborts, `X-Request-Id`, Bearer
  token-provider hook, `ApiRequestError` kinds, RFC 9457 problem parsing,
  `{data}` envelope unwrap, `apiRequestOrThrow`.
- `lib/api-auth.ts` — typed clients for every documented auth/context
  endpoint + `bindApiAuthTokenProvider`. Contract-shaped only; **not wired**
  into `SessionProvider`.
- `lib/workspace-context.ts` — fail-closed business/branch resolution.
- `lib/service-mode.ts` + `service-factories.ts` — explicit demo/api boundary;
  api mode returns `unavailableService` proxies (loud `ServiceModeError`,
  never demo data).
- `lib/offline/` — durable queue + injected `SyncSubmitter` seam.
- Route guards (`app/guards.tsx`) work identically for any session source.

## Exact backend work required (in dependency order)

1. **Database up** — Postgres on :5433 (docker/infra) so `/ready` passes.
2. **Auth module** — `POST /api/v1/auth/login|refresh|logout` per contract
   §12.1 (access token + httpOnly-cookie refresh, rotation, reuse detection).
   Seed at least one user with known credentials for E2E.
3. **Memberships/context** — `GET /api/v1/me/businesses`,
   `GET /api/v1/businesses/{id}/context` per §12.3; membership re-validation
   middleware (revoked → 404).
4. **Business create** — `POST /api/v1/businesses` per §12.2 (Owner membership
   in same transaction).
5. **Catalog reads** — `GET /api/v1/businesses/{id}/products` (+ `/{id}`)
   with `{data, page}` envelope; permission `catalog:product:read`-equivalent.
   Writes (`POST/PATCH`) only if implemented — frontend will implement reads
   first regardless.
6. **Problem-details + validation pipe** on all routes (§6) so
   `apiRequestOrThrow`/`parseProblemDetails` deliver `code`/`correlationId`.
7. **Permission-key mapping** — contract uses `catalog:product:write` style;
   frontend `ROLE_PERMISSIONS` uses `catalog.manage` style. Backend must
   publish the canonical key list; frontend adapters will map.
8. **Later (other slices):** sales, sync envelope + `Device-Authorization`
   issuance, suppliers/PO/receiving, returns, notifications, reports,
   settings, subscription.

## Frontend work already possible without the backend

None remaining for this slice — transport, envelope, error mapping, auth
client shapes, workspace guard, mode boundary and all tests are done. The
next frontend step is blocked on items 2–5 above; when they land,
`api-readiness-probe.mjs` verifies route existence before adapter work.
