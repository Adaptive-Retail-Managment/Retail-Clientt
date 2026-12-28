import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { listDemoBusinesses } from '../../features/dashboard/api/demo-business-registry';
import { getServiceMode, ServiceModeError } from '../../lib/service-mode';
import {
  adoptApiSession as adoptApiTokens,
  apiSignIn,
  apiSignOut,
  refreshApiMemberships,
  restoreApiSession,
  type ApiRestoreErrorKind,
} from '../../lib/api-session';
import { apiUpdateLocale } from '../../lib/api-auth';
import { onLocaleChange, useTranslation } from '../../lib/i18n/i18n';

/**
 * Authentication/session state.
 *
 * The backend auth contract is a pending Retail-Server dependency. Until it
 * exists the session is a clearly-labeled DEMO session: the user picks a
 * role on /login or /demo, and the session — including the demo user,
 * their memberships and the selected role — is persisted to localStorage so
 * it survives refreshes and navigation. Nothing here involves credentials.
 *
 * Membership model: the demo user holds one membership per demo business —
 * the four seeded industry profiles plus every business created through
 * onboarding — each carrying the same selected role. This mirrors the real
 * "one account, many memberships" model without inventing an auth backend.
 */

export type AppRole = 'owner' | 'manager' | 'cashier';

export interface SessionUser {
  id: string;
  displayName: string;
  email?: string;
  /** Server-persisted UI language (P10); absent for demo users. */
  preferredLocale?: string;
  /**
   * Platform-level role code from GET /v1/auth/me (api mode only). Only
   * 'PLATFORM_OWNER' grants the platform admin area; the API enforces it.
   */
  platformRole?: string | null;
}

/** Server-provided plan entitlement summary (API mode only). */
export interface SessionPlanInfo {
  code: string;
  name: string;
  status: string;
  trialEndsAt?: string | null;
  /** Backend PlanFeature keys (snake_case). */
  featureKeys: string[];
  branchLimit: number | null;
}

export interface SessionMembership {
  businessId: string;
  role: AppRole;
  branchIds: string[];
  /**
   * API mode: subscription entitlements for UX gating (null = no
   * subscription). Undefined in demo mode — demo plans live in the
   * demo-plan-store instead.
   */
  plan?: SessionPlanInfo | null;
}

export type SessionStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'error';

export interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
  memberships: SessionMembership[];
  /** Why restoration failed when status==='error' (api mode only). */
  error?: ApiRestoreErrorKind | null;
}

/**
 * Planned permission keys, aligned with the final role boundaries.
 *
 * Enforcement is server-side; this map documents the intended client-side
 * route/UI gating and MUST be re-validated by the API. It is not an
 * authorization source of truth.
 *
 * Final Role Structure:
 * - Owner (Business Owner): Full authority within their business
 * - Manager: Operational management within assigned branches
 * - Cashier: Digital POS user with cashier operations access
 * - Seller: Physical staff without digital account (not represented here)
 * - Platform Owner: Platform-wide administrator (separate from business roles)
 */
export const ROLE_PERMISSIONS: Record<AppRole, readonly string[]> = {
  owner: [
    'subscription.manage',
    'business.settings',
    'branch.manage',
    'catalog.manage',
    'inventory.manage',
    'purchasing.manage',
    'suppliers.manage',
    'employees.manage',
    'expenses.manage',
    'reports.view',
    'ai.insights',
    'sales.view',
    'pos.access',
  ],
  manager: [
    'branch.operations',
    'inventory.physical',
    'catalog.view',
    'purchasing.prepare',
    'reports.branch',
    'sales.view',
    'pos.access',
  ],
  cashier: ['pos.access'],
};

export function roleHasPermission(role: AppRole, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

const SESSION_STORAGE_KEY = 'arp.demo.session.v1';

/** The four seeded demo business ids (mirrors mock-business-context.service). */
const SEEDED_DEMO_BUSINESSES: { businessId: string; branchIds: string[] }[] = [
  {
    businessId: 'biz-demo-grocery',
    branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
  },
  {
    businessId: 'biz-demo-fashion',
    branchIds: ['br-demo-fashion-main', 'br-demo-fashion-merkato'],
  },
  {
    businessId: 'biz-demo-pharmacy',
    branchIds: ['br-demo-pharmacy-main'],
  },
  {
    businessId: 'biz-demo-cosmetics',
    branchIds: ['br-demo-cosmetics-main', 'br-demo-cosmetics-bole'],
  },
];

const DEMO_USER: SessionUser = {
  id: 'demo-user',
  displayName: 'Demo User',
  email: 'demo@adaptive-retail.example',
};

export class SessionPersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionPersistenceError';
  }
}

/** Persisted demo session shape (localStorage). */
interface PersistedSession {
  user: SessionUser;
  memberships: SessionMembership[];
  /** Set when the session was created; refreshed on rehydration. */
  signedInAt: string;
}

function buildMemberships(role: AppRole): SessionMembership[] {
  const seeded = SEEDED_DEMO_BUSINESSES.map((b) => ({
    businessId: b.businessId,
    role,
    branchIds: [...b.branchIds],
  }));
  // Onboarding-created businesses join the membership set so the demo user
  // can switch to them with the same role.
  const known = new Set(seeded.map((m) => m.businessId));
  const custom = listDemoBusinesses()
    .filter((b) => !known.has(b.businessId))
    .map((b) => ({
      businessId: b.businessId,
      role,
      branchIds: [b.branchId],
    }));
  return [...seeded, ...custom];
}

function persistSession(session: PersistedSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage blocked (private mode/quota): the session stays in memory for
    // this tab only; refresh will land unauthenticated. Honest degradation.
  }
}

function readPersistedSession(): PersistedSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSession;
    if (
      !parsed ||
      !parsed.user ||
      !Array.isArray(parsed.memberships) ||
      parsed.memberships.length === 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearPersistedSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore — nothing to clear.
  }
}

/**
 * Revalidates a persisted session against the CURRENT business registry.
 * Memberships whose business no longer exists are dropped. A session whose
 * memberships are all gone is treated as stale and cleared — the user must
 * sign in again. This prevents zombie memberships referencing removed demo
 * businesses while keeping sign-in durable across refresh.
 */
function revalidatePersisted(persisted: PersistedSession): PersistedSession | null {
  const known = new Set([
    ...SEEDED_DEMO_BUSINESSES.map((b) => b.businessId),
    ...listDemoBusinesses().map((b) => b.businessId),
  ]);
  const memberships = persisted.memberships.filter((m) => known.has(m.businessId));
  if (memberships.length === 0) return null;
  return { ...persisted, memberships };
}

interface SessionContextValue {
  session: SessionState;
  /** Rehydrate from storage (used on mount and after business registry changes). */
  refreshSession: () => Promise<void>;
  signOut: () => void;
  /**
   * API mode only: real email/password sign-in. Resolves with the signed-in
   * SessionUser (including platformRole) so callers can route by role;
   * throws the typed API error on failure. Demo mode: rejects — use
   * signInDemo.
   */
  signInApi: (email: string, password: string) => Promise<SessionUser>;
  /**
   * API mode only: adopt an access token already issued by the server —
   * currently the public POST /v1/businesses/onboarding response, which
   * registers the owner, creates the first business and sets the refresh
   * cookie in one call. Memberships are re-fetched from the API.
   */
  adoptApiSession: (input: {
    accessToken: string;
    expiresIn?: number;
    user: SessionUser;
  }) => Promise<void>;
  /**
   * DEMO ONLY: creates a persisted authenticated session for a given role.
   * The demo user receives a membership (same role) for every seeded demo
   * business and every onboarding-created business. No credentials.
   * `platformOwner: true` additionally marks the demo user as
   * PLATFORM_OWNER so the /platform demo console is reachable — demo data
   * only, never real platform records.
   */
  signInDemo: (role: AppRole, options?: { platformOwner?: boolean }) => void;
  /**
   * DEMO ONLY: switch the active demo user's role across all memberships
   * (experience preview). Persists like signInDemo; no-op in API mode.
   */
  setDemoRole: (role: AppRole) => void;
  /**
   * DEMO ONLY: ensures a membership exists for a business created through
   * onboarding (owner-style default). Called by the onboarding flow so the
   * new business is immediately selectable with the active session's role.
   */
  registerMembershipForNewBusiness: (businessId: string, branchId: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const UNAUTHENTICATED: SessionState = {
  status: 'unauthenticated',
  user: null,
  memberships: [],
  error: null,
};

function sessionFromApiRestore(
  result: Awaited<ReturnType<typeof restoreApiSession>>,
): SessionState {
  if (result.status === 'authenticated') {
    return {
      status: 'authenticated',
      user: result.session.user,
      memberships: result.session.memberships,
      error: null,
    };
  }
  if (result.status === 'unauthenticated') return UNAUTHENTICATED;
  return { status: 'error', user: null, memberships: [], error: result.kind };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>(() => ({
    status: 'loading',
    user: null,
    memberships: [],
    error: null,
  }));
  const hydrated = useRef(false);

  // One-time hydration: api mode restores via the httpOnly refresh cookie;
  // demo mode rehydrates the persisted demo session from localStorage.
  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    if (getServiceMode() === 'api') {
      void restoreApiSession().then((result) => setSession(sessionFromApiRestore(result)));
      return;
    }
    const persisted = readPersistedSession();
    const valid = persisted ? revalidatePersisted(persisted) : null;
    if (valid) {
      setSession({
        status: 'authenticated',
        user: valid.user,
        memberships: valid.memberships,
      });
    } else {
      if (persisted) clearPersistedSession();
      setSession(UNAUTHENTICATED);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    if (getServiceMode() === 'api') {
      const result = await restoreApiSession();
      setSession(sessionFromApiRestore(result));
      return;
    }
    const persisted = readPersistedSession();
    const valid = persisted ? revalidatePersisted(persisted) : null;
    if (valid) {
      persistSession(valid);
      setSession({
        status: 'authenticated',
        user: valid.user,
        memberships: valid.memberships,
      });
    } else {
      clearPersistedSession();
      setSession(UNAUTHENTICATED);
    }
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      refreshSession,
      signOut: () => {
        if (getServiceMode() === 'api') {
          void apiSignOut();
          setSession(UNAUTHENTICATED);
          return;
        }
        clearPersistedSession();
        setSession(UNAUTHENTICATED);
      },
      signInApi: async (email, password) => {
        if (getServiceMode() !== 'api') {
          throw new Error('Real sign-in is only available in API service mode');
        }
        const api = await apiSignIn(email, password);
        setSession({
          status: 'authenticated',
          user: api.user,
          memberships: api.memberships,
          error: null,
        });
        return api.user;
      },
      adoptApiSession: async ({ accessToken, expiresIn, user }) => {
        if (getServiceMode() !== 'api') {
          throw new ServiceModeError(
            'Adopting an API session is only available in API service mode',
          );
        }
        const api = await adoptApiTokens({ accessToken, expiresIn, user });
        setSession({
          status: 'authenticated',
          user: api.user,
          memberships: api.memberships,
          error: null,
        });
      },
      signInDemo: (role, options) => {
        // Defense in depth: the /demo gateway already hides demo sign-in in
        // api mode, but a direct call must never create a demo session there.
        const mode = getServiceMode();
        if (mode !== 'demo' && mode !== 'demo-api') {
          throw new ServiceModeError(
            'Demo sign-in is only available in Demo Mode — the Real Platform uses email/password sign-in.',
          );
        }
        const next: PersistedSession = {
          user: options?.platformOwner
            ? { ...DEMO_USER, platformRole: 'PLATFORM_OWNER' }
            : DEMO_USER,
          memberships: buildMemberships(role),
          signedInAt: new Date().toISOString(),
        };
        persistSession(next);
        setSession({
          status: 'authenticated',
          user: next.user,
          memberships: next.memberships,
          error: null,
        });
      },
      setDemoRole: (role) => {
        const mode = getServiceMode();
        if (mode !== 'demo' && mode !== 'demo-api') return;
        setSession((prev) => {
          if (prev.status !== 'authenticated' || !prev.user) return prev;
          const memberships = prev.memberships.map((m) => ({ ...m, role }));
          // Switching to a business role drops the platform-owner flag —
          // the /platform console is only for the dedicated demo persona.
          const user = { ...prev.user, platformRole: null };
          const next: PersistedSession = {
            user,
            memberships,
            signedInAt: readPersistedSession()?.signedInAt ?? new Date().toISOString(),
          };
          persistSession(next);
          return { status: 'authenticated', user, memberships, error: null };
        });
      },
      registerMembershipForNewBusiness: (businessId, branchId) => {
        // API mode: the server already created the membership — just refetch.
        if (getServiceMode() === 'api') {
          void refreshApiMemberships().then((memberships) => {
            if (!memberships) return;
            setSession((prev) =>
              prev.status === 'authenticated' && prev.user
                ? { status: 'authenticated', user: prev.user, memberships, error: null }
                : prev,
            );
          });
          return;
        }
        // Attach the new business to the CURRENT session (any role) so the
        // creator can operate it immediately; if there is no session the
        // onboarding flow signs in as owner afterwards.
        setSession((prev) => {
          if (prev.status !== 'authenticated' || !prev.user) return prev;
          const role = prev.memberships[0]?.role ?? 'owner';
          if (prev.memberships.some((m) => m.businessId === businessId)) return prev;
          const next: PersistedSession = {
            user: prev.user,
            memberships: [...prev.memberships, { businessId, role, branchIds: [branchId] }],
            signedInAt: new Date().toISOString(),
          };
          persistSession(next);
          return {
            status: 'authenticated',
            user: next.user,
            memberships: next.memberships,
            error: null,
          };
        });
      },
    }),
    [session, refreshSession],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}

/**
 * Locale ↔ session bridge (P10). Rendered inside BOTH <I18nProvider> and
 * <SessionProvider> (see main.tsx) — kept out of SessionProvider itself so
 * session specs that don't mount I18nProvider keep working.
 *
 * - Applies the signed-in user's preference: server value wins in API
 *   mode; demo/anonymous users fall back to their per-user device pref.
 * - Explicit language switches PATCH /auth/me in API mode (best-effort —
 *   offline changes still apply locally via localStorage).
 */
export function SessionLocaleSync(): null {
  const { session } = useSession();
  const { applyUserLocale } = useTranslation();
  const user = session.status === 'authenticated' ? session.user : null;

  useEffect(() => {
    applyUserLocale(user?.id ?? null, user?.preferredLocale ?? null);
  }, [user, applyUserLocale]);

  useEffect(
    () =>
      onLocaleChange((locale) => {
        if (getServiceMode() !== 'api' || !user) return;
        void apiUpdateLocale(locale).catch(() => {});
      }),
    [user],
  );

  return null;
}
