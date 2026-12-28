/**
 * Centralized demo/API service-mode selection.
 *
 * `UI → Hooks → Service Port → Service Implementation`. The mode decides which
 * implementation the factories in `service-factories.ts` hand to the hooks:
 *
 *  - `demo` — IndexedDB-backed Demo*Service implementations (local demo).
 *  - `demo-api` — Real Platform: HTTP services against the Retail-Server demo API.
 *  - `api`  — Real Platform: HTTP services against the Retail-Server production API.
 *
 * Mode resolution is RUNTIME, not build-time:
 *   1. `VITE_ARP_SERVICE_MODE` env var — an explicit pin that wins and
 *      disables runtime switching (deployment override).
 *   2. `localStorage['arp.mode.v1']` — the user's persisted choice.
 *   3. Default: 'api' in production builds, 'demo' in development/tests.
 *
 * Switching modes persists the choice and performs a full page navigation so
 * every provider, factory cache and module re-initializes under the new mode.
 *
 * API mode NEVER falls back to demo data or privileged demo actors: domains
 * without an Api*Service implementation resolve to an unavailable service
 * that rejects every call with a clear ServiceModeError, which surfaces
 * through each page's existing error state.
 */

export type ServiceMode = 'demo' | 'demo-api' | 'api';

export class ServiceModeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServiceModeError';
  }
}

const VALID_MODES: readonly ServiceMode[] = ['demo', 'demo-api', 'api'];

/** localStorage key for the user's explicit runtime mode choice. */
export const SERVICE_MODE_STORAGE_KEY = 'arp.mode.v1';

let cachedMode: ServiceMode | null = null;

/** Inputs to the pure resolver — injectable so every branch is testable. */
export interface ServiceModeEnv {
  /** VITE_ARP_SERVICE_MODE value; a non-empty value pins the mode. */
  pin?: string | null;
  /** Production build flag (import.meta.env.PROD). */
  isProd?: boolean;
  /** Raw localStorage['arp.mode.v1'] value (already read; may be invalid). */
  stored?: string | null;
}

function isValidMode(value: string): value is ServiceMode {
  return (VALID_MODES as readonly string[]).includes(value);
}

/**
 * Pure mode resolver. Precedence: env pin > stored user choice > default.
 * An invalid pin is a configuration error (throws); an invalid stored value
 * is ignored and falls through to the default.
 */
export function resolveServiceMode({ pin, isProd = false, stored }: ServiceModeEnv): ServiceMode {
  const pinned = pin?.trim();
  if (pinned) {
    if (isValidMode(pinned)) return pinned;
    throw new ServiceModeError(
      `Invalid VITE_ARP_SERVICE_MODE="${pinned}" — expected one of: ${VALID_MODES.join(', ')}`,
    );
  }
  if (stored && isValidMode(stored)) return stored;
  return isProd ? 'api' : 'demo';
}

function readStoredMode(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(SERVICE_MODE_STORAGE_KEY);
  } catch {
    // Storage blocked (private mode/quota) — fall through to the default.
    return null;
  }
}

/**
 * Resolve the active service mode. Production builds default to the Real
 * Platform ('api'); development and tests default to 'demo' so existing
 * workflows are unchanged. An explicit env pin or stored user choice wins.
 *
 * When VITE_DEMO_API_URL is set, the 'demo' mode automatically upgrades to
 * 'demo-api' to use the public demo API instead of local IndexedDB.
 */
export function getServiceMode(): ServiceMode {
  if (cachedMode) return cachedMode;
  let mode = resolveServiceMode({
    pin: import.meta.env.VITE_ARP_SERVICE_MODE as string | undefined,
    isProd: import.meta.env.PROD,
    stored: readStoredMode(),
  });

  // Auto-upgrade 'demo' to 'demo-api' when a demo API URL is configured
  if (mode === 'demo' && import.meta.env.VITE_DEMO_API_URL) {
    mode = 'demo-api';
  }

  cachedMode = mode;
  return cachedMode;
}

/** True when VITE_ARP_SERVICE_MODE pins the mode — runtime switching is off. */
export function isServiceModePinned(): boolean {
  return Boolean((import.meta.env.VITE_ARP_SERVICE_MODE as string | undefined)?.trim());
}

function persistServiceModeChoice(mode: ServiceMode): void {
  try {
    window.localStorage.setItem(SERVICE_MODE_STORAGE_KEY, mode);
  } catch {
    // Storage blocked — the navigation still happens; the choice just won't
    // survive the next reload (mode falls back to the default).
  }
}

export type ModeNavigate = (url: string) => void;

function defaultNavigate(url: string): void {
  window.location.assign(url);
}

/**
 * Switch the service mode: persist the choice, then perform a FULL page
 * navigation so providers, service factories and module caches re-initialize
 * under the new mode. Demo and API sessions stay isolated because each mode
 * only ever reads its own storage.
 *
 * Throws ServiceModeError when the mode is pinned by VITE_ARP_SERVICE_MODE.
 */
export function switchServiceMode(
  mode: ServiceMode,
  navigate: ModeNavigate = defaultNavigate,
): void {
  if (isServiceModePinned()) {
    throw new ServiceModeError(
      'Service mode is fixed by deployment configuration (VITE_ARP_SERVICE_MODE) and cannot be switched at runtime.',
    );
  }
  persistServiceModeChoice(mode);
  cachedMode = mode;
  navigate(mode === 'demo' ? '/demo' : '/login');
}

/** Enter Demo Mode: persist 'demo' and reload into the /demo gateway. */
export function enterDemoMode(navigate?: ModeNavigate): void {
  switchServiceMode('demo', navigate);
}

/** Exit Demo Mode: persist 'api' and reload into the Real Platform login. */
export function exitDemoMode(navigate?: ModeNavigate): void {
  switchServiceMode('api', navigate);
}

/** Test hook: clears the cached mode and stored choice between tests. */
export function resetServiceModeForTests(): void {
  cachedMode = null;
  try {
    window.localStorage?.removeItem(SERVICE_MODE_STORAGE_KEY);
  } catch {
    // Ignore — test environments without storage simply skip this.
  }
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
