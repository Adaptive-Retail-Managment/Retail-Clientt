/**
 * Backend readiness probe — Phase 8 gate.
 *
 * Checks which contract endpoints the REAL Retail-Server actually implements.
 * Prints ROUTE-EXISTS / MISSING per endpoint. Exits 0 always (it's a report,
 * not a gate) — use it before starting API-integration work.
 *
 * Usage: node scripts/api-readiness-probe.mjs [baseUrl]
 *        default baseUrl: http://localhost:4000
 *
 * Requires the API running (cd Retail-Server/apps/api && pnpm dev).
 * Unauthenticated probes only — they verify route existence, not auth flows.
 * A route that exists but rejects the dummy id/auth still counts as existing;
 * Nest's "Cannot GET/POST ..." 404 body is what marks a route MISSING.
 */
const BASE = (process.argv[2] ?? 'http://localhost:4000').replace(/\/+$/, '');

const CHECKS = [
  ['liveness', 'GET', '/health'],
  ['readiness', 'GET', '/ready'],
  ['auth.login', 'POST', '/api/v1/auth/login'],
  ['auth.refresh', 'POST', '/api/v1/auth/refresh'],
  ['auth.logout', 'POST', '/api/v1/auth/logout'],
  ['me.businesses', 'GET', '/api/v1/me/businesses'],
  ['business.context', 'GET', '/api/v1/businesses/{id}/context'],
  ['catalog.list', 'GET', '/api/v1/businesses/{id}/products'],
  ['catalog.detail', 'GET', '/api/v1/businesses/{id}/products/{id}'],
  ['sync.operations', 'POST', '/api/v1/businesses/{id}/sync/operations'],
];

async function probe(method, path) {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
      signal: AbortSignal.timeout(5000),
    });
    const text = await res.text();
    // Nest route-miss: {"message":"Cannot GET /api/v1/...","statusCode":404}
    const routeMissing = res.status === 404 && /Cannot (GET|POST|PUT|PATCH|DELETE)/.test(text);
    return { status: res.status, routeMissing };
  } catch {
    return { status: 'unreachable', routeMissing: true };
  }
}

console.log(`Probing ${BASE}\n`);
let existing = 0;
for (const [name, method, path] of CHECKS) {
  const { status, routeMissing } = await probe(
    method,
    path.replaceAll('{id}', '00000000-0000-0000-0000-000000000000'),
  );
  const exists = !routeMissing;
  if (exists) existing += 1;
  console.log(
    `${exists ? 'ROUTE-EXISTS' : 'MISSING     '}  ${name.padEnd(18)} ${method.padEnd(4)} ${path.padEnd(46)} -> ${status}`,
  );
}
console.log(
  `\n${existing}/${CHECKS.length} probed routes exist (route-level only, unauthenticated).`,
);
