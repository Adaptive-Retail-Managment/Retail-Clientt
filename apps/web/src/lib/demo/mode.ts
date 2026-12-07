/**
 * Demo environment configuration.
 *
 * The application currently runs entirely on demo services — there is no
 * backend catalog/auth API yet. This module makes that explicit and gives
 * every demo service a single place to check "are we in demo mode?" so demo
 * code can never accidentally fire real network requests.
 *
 * When the real API lands, `isDemoEnvironment()` becomes the switch point:
 * service factories choose Api*Service vs Demo*Service implementations while
 * pages and UI components stay unchanged.
 */

export interface DemoEnvironment {
  /** Always true until real backend services replace the demo layer. */
  readonly enabled: boolean;
  /** Bump when seed fixtures change shape; stored data older than this reseeds. */
  readonly seedVersion: number;
  /** Marker persisted with demo records so they can never be mistaken for API data. */
  readonly dataTag: 'demo';
}

export const DEMO_ENVIRONMENT: DemoEnvironment = {
  enabled: true,
  seedVersion: 1,
  dataTag: 'demo',
};

/**
 * Guard for demo-only operations (e.g. reset demo data). In a future
 * production build this returns false and demo mutations are rejected.
 */
export function isDemoEnvironment(): boolean {
  return DEMO_ENVIRONMENT.enabled;
}
