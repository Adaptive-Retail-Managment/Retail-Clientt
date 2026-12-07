
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Authentication/session state.
 *
 * The backend auth contract is a pending Retail-Server dependency, so the
 * provider currently reports 'unauthenticated' and exposes no sign-in. The
 * shape is final enough for feature code to consume; wiring to real
 * endpoints happens when the API contract lands (see docs/web/BACKEND_DEPENDENCIES.md).
 */

export type AppRole = 'owner' | 'business_admin' | 'manager' | 'cashier';

export interface SessionUser {
  id: string;
  displayName: string;
  email?: string;
}

export interface SessionMembership {
  businessId: string;
  role: AppRole;
  branchIds: string[];
}

export type SessionStatus = 'loading' | 'unauthenticated' | 'authenticated';

export interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
  memberships: SessionMembership[];
}

/**
 * Planned permission keys, aligned with the role boundaries in
 * docs/requirements/MASTER_PROJECT_REQUIREMENTS_AND_DECISION_DOCUMENT.md §3.
 *
 * Enforcement is server-side; this map documents the intended client-side
 * route/UI gating and MUST be re-validated by the API. It is not an
 * authorization source of truth.
 *
 * Boundary notes:
 * - Owner has business-wide authority but does NOT get pos.access by default —
 *   POS access must be explicitly authorized.
 * - Business Admin is digital-only: no inventory.physical, no pos.access.
 * - Manager covers assigned-branch physical operations; branch-scope
 *   enforcement is a future integration requirement.
 * - Cashier gets pos.access only. pos.ownHistory and pos.refundRequest are
 *   documented future capabilities and intentionally NOT activated yet.
 * - Physical Seller has no AppRole — no digital account in MVP.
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
    'reports.view',
    'ai.insights',
    'sales.view',
  ],
  business_admin: [
    'business.settings.digital',
    'catalog.manage',
    'inventory.records',
    'employees.manage',
    'purchasing.records',
    'suppliers.manage',
    'reports.view',
    'sales.view',
  ],
  manager: [
    'branch.operations',
    'inventory.physical',
    'catalog.view',
    'purchasing.prepare',
    'reports.branch',
    'sales.view',
  ],
  cashier: ['pos.access'],
};

export function roleHasPermission(role: AppRole, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

interface SessionContextValue {
  session: SessionState;
  /** Placeholder until the auth API contract exists; resolves unauthenticated. */
  refreshSession: () => Promise<void>;
  signOut: () => void;
  /**
   * DEV/DEMO ONLY: creates an in-memory authenticated session for a given
   * role so role-based layouts can be exercised before the auth API exists.
   * Nothing is persisted and no credentials are involved. Remove when real
   * authentication lands.
   */
  signInDemo: (role: AppRole) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const UNAUTHENTICATED: SessionState = {
  status: 'unauthenticated',
  user: null,
  memberships: [],
};

const DEMO_USER: SessionUser = { id: 'demo-user', displayName: 'Demo User' };

/** Demo membership bound to the grocery demo business profile. */
function demoMembership(role: AppRole): SessionMembership {
  return {
    businessId: 'biz-demo-grocery',
    role,
    branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>(UNAUTHENTICATED);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      refreshSession: async () => {
        // Backend auth contract pending — nothing to refresh yet.
      },
      signOut: () => setSession(UNAUTHENTICATED),
      signInDemo: (role) =>
        setSession({
          status: 'authenticated',
          user: DEMO_USER,
          memberships: [demoMembership(role)],
        }),
    }),
    [session],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
