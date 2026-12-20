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
import { useSession, type SessionMembership } from './session';
import { getServiceMode } from '../../lib/service-mode';

/**
 * Active workspace context: which business and branch the user is operating
 * in. The selection is persisted to localStorage so it survives refreshes
 * and in-app navigation, and is revalidated against the session's
 * memberships — a persisted business/branch the user no longer has a
 * membership for is reset to the first valid membership (not silently kept).
 *
 * All modules read the same context: dashboard, inventory, purchasing,
 * reports and services all resolve the active business/branch from here, so
 * switching updates the entire application consistently.
 */

export interface WorkspaceState {
  activeBusinessId: string | null;
  activeBranchId: string | null;
}

interface WorkspaceContextValue {
  workspace: WorkspaceState;
  setActiveBusiness: (businessId: string | null) => void;
  setActiveBranch: (branchId: string | null) => void;
}

/**
 * Mode-scoped persistence key. Demo mode keeps the legacy
 * `arp.demo.workspace.v1` key so existing selections survive unchanged;
 * api mode uses `arp.api.workspace.v1`. Selections still must validate
 * against the current session's memberships, but scoping prevents one
 * mode's visit from overwriting the other's remembered workspace.
 */
function workspaceStorageKey(): string {
  return `arp.${getServiceMode()}.workspace.v1`;
}

const EMPTY: WorkspaceState = { activeBusinessId: null, activeBranchId: null };

function persistWorkspace(state: WorkspaceState): void {
  try {
    window.localStorage.setItem(workspaceStorageKey(), JSON.stringify(state));
  } catch {
    // Storage blocked — selection survives only in memory.
  }
}

function readPersistedWorkspace(): WorkspaceState | null {
  try {
    const raw = window.localStorage.getItem(workspaceStorageKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (typeof parsed?.activeBusinessId !== 'string' && parsed?.activeBusinessId !== null) {
      return null;
    }
    return {
      activeBusinessId: parsed.activeBusinessId ?? null,
      activeBranchId: parsed.activeBranchId ?? null,
    };
  } catch {
    return null;
  }
}

function clearPersistedWorkspace(): void {
  try {
    window.localStorage.removeItem(workspaceStorageKey());
  } catch {
    // Ignore.
  }
}

/** Does the branch belong to the membership's business? */
function branchIsValid(membership: SessionMembership, branchId: string | null): boolean {
  if (!branchId) return false;
  return membership.branchIds.includes(branchId);
}

/**
 * Resolve a persisted selection against current memberships:
 * - No memberships → empty workspace.
 * - Persisted business has a membership → keep it; validate the branch, and
 *   if the branch is invalid reset to the membership's first branch.
 * - Persisted business has no membership → fall back to the FIRST
 *   membership's business + first branch (deterministic, not a silent
 *   arbitrary choice), unless nothing is persisted.
 */
function resolveWorkspace(
  persisted: WorkspaceState | null,
  memberships: SessionMembership[],
): WorkspaceState {
  if (memberships.length === 0) return EMPTY;
  if (persisted?.activeBusinessId) {
    const membership = memberships.find((m) => m.businessId === persisted.activeBusinessId);
    if (membership) {
      const branch = branchIsValid(membership, persisted.activeBranchId)
        ? persisted.activeBranchId!
        : (membership.branchIds[0] ?? null);
      return { activeBusinessId: membership.businessId, activeBranchId: branch };
    }
  }
  const first = memberships[0]!;
  return {
    activeBusinessId: first.businessId,
    activeBranchId: first.branchIds[0] ?? null,
  };
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [workspace, setWorkspace] = useState<WorkspaceState>(EMPTY);
  // Avoid clobbering a restored selection before the session resolves.
  const restored = useRef(false);

  // Restore + revalidate whenever the session's memberships change
  // (initial hydration, sign-in, sign-out, new-business registration).
  useEffect(() => {
    if (session.status === 'loading') return;
    if (session.status === 'unauthenticated') {
      clearPersistedWorkspace();
      setWorkspace(EMPTY);
      restored.current = true;
      return;
    }
    const persisted = restored.current ? workspace : readPersistedWorkspace();
    restored.current = true;
    const next = resolveWorkspace(persisted, session.memberships);
    persistWorkspace(next);
    setWorkspace(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status, session.memberships]);

  const setActiveBusiness = useCallback((businessId: string | null) => {
    setWorkspace(() => {
      const next: WorkspaceState = {
        activeBusinessId: businessId,
        // A branch belongs to a business; switching business resets it. The
        // caller (switcher) sets the new default branch immediately after.
        activeBranchId: null,
      };
      persistWorkspace(next);
      return next;
    });
  }, []);

  const setActiveBranch = useCallback((branchId: string | null) => {
    setWorkspace((w) => {
      const next = { ...w, activeBranchId: branchId };
      persistWorkspace(next);
      return next;
    });
  }, []);

  const value = useMemo<WorkspaceContextValue>(
    () => ({ workspace, setActiveBusiness, setActiveBranch }),
    [workspace, setActiveBusiness, setActiveBranch],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return ctx;
}
