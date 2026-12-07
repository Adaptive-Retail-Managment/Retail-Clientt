/**
 * Centralized demo/API service-mode selection.
 *
 * `UI → Hooks → Service Port → Service Implementation`. The mode decides which
 * implementation the factories in `service-factories.ts` hand to the hooks:
 *
 *  - `demo` (default) — IndexedDB-backed Demo*Service implementations.
 *  - `api`            — explicit opt-in via `VITE_ARP_SERVICE_MODE=api`.
 *
 * API mode NEVER falls back to demo data or privileged demo actors: domains
 * without an Api*Service implementation resolve to an unavailable service
 * that rejects every call with a clear ServiceModeError, which surfaces
 * through each page's existing error state.
 */

export type ServiceMode = 'demo' | 'api';

export class ServiceModeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServiceModeError';
  }
}

const VALID_MODES: readonly ServiceMode[] = ['demo', 'api'];

let cachedMode: ServiceMode | null = null;

/**
 * Resolve the active service mode. Defaults to 'demo' so the existing demo
 * workflow is unchanged. An unrecognized value is a configuration error —
 * never silently treated as demo.
 */
export function getServiceMode(): ServiceMode {
  if (cachedMode) return cachedMode;
  const raw = (import.meta.env.VITE_ARP_SERVICE_MODE as string | undefined)?.trim();
  if (!raw) {
    cachedMode = 'demo';
    return cachedMode;
  }
  if ((VALID_MODES as readonly string[]).includes(raw)) {
    cachedMode = raw as ServiceMode;
    return cachedMode;
  }
  throw new ServiceModeError(
    `Invalid VITE_ARP_SERVICE_MODE="${raw}" — expected one of: ${VALID_MODES.join(', ')}`,
  );
}

/** Test hook: clears the cached mode between tests. */
export function resetServiceModeForTests(): void {
  cachedMode = null;
}

const unavailableCache = new Map<string, object>();

/**
 * A service-port stand-in for domains whose Api*Service does not exist yet.
 * Every method rejects with ServiceModeError — pages show their normal error
 * state instead of silently receiving demo data. Instances are cached per
 * name so hook dependency arrays stay stable.
 */
export function unavailableService<T extends object>(name: string): T {
  const cached = unavailableCache.get(name);
  if (cached) return cached as T;
  const proxy = new Proxy({} as T, {
    get(_target, prop) {
      if (prop === 'then') return undefined; // never thenable
      return () =>
        Promise.reject(
          new ServiceModeError(
            `${name} is not implemented — API mode is enabled but no API adapter exists yet.`,
          ),
        );
    },
  });
  unavailableCache.set(name, proxy);
  return proxy;
}
