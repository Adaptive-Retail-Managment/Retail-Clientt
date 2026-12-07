import { ROLE_PERMISSIONS, useSession, type AppRole } from '../contexts/session';
import { useWorkspace } from '../contexts/workspace';

export interface ActivePermissions {
  /** Effective permissions for the session's role in the active business. */
  permissions: readonly string[];
  role: AppRole | null;
  /** Membership for the active business (undefined when context is foreign). */
  businessId: string | null;
  can: (permission: string) => boolean;
}

/**
 * Resolves the caller's permissions for the currently selected business —
 * the same membership lookup the sidebar uses. Used by feature pages to
 * gate write actions (catalog.manage) vs read-only views (catalog.view).
 *
 * NOTE: this is UX gating only. The backend must enforce permissions
 * independently — frontend checks are never a security boundary.
 */
export function useActivePermissions(): ActivePermissions {
  const { session } = useSession();
  const { workspace } = useWorkspace();

  const membership = workspace.activeBusinessId
    ? session.memberships.find((m) => m.businessId === workspace.activeBusinessId)
    : session.memberships[0];

  const permissions = membership ? ROLE_PERMISSIONS[membership.role] : [];
  const can = (permission: string) => permissions.includes(permission);

  return {
    permissions,
    role: membership?.role ?? null,
    businessId: membership?.businessId ?? null,
    can,
  };
}
