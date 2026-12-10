/**
 * Workspace-context resolution for API-bound service adapters.
 *
 * The backend contract carries business/branch scope in the URL path and
 * re-validates membership on every request — the client must never guess or
 * substitute an id. Adapters call these helpers before building a request so
 * a missing selection produces an explicit, understandable error instead of
 * a silent wrong-tenant call.
 */

export class WorkspaceContextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceContextError';
  }
}

export interface WorkspaceIds {
  businessId: string;
  branchId: string | null;
}

/**
 * Resolve the active workspace into request-scoped ids.
 * - `businessId` is required — there is no sensible default tenant.
 * - `branchId` is required only when `options.branch` is 'required'
 *   (branch-scoped endpoints); business-scoped calls may omit it.
 */
export function requireWorkspaceContext(
  workspace: { activeBusinessId: string | null; activeBranchId: string | null },
  options: { branch?: 'required' | 'optional' } = {},
): WorkspaceIds {
  const { activeBusinessId, activeBranchId } = workspace;
  if (!activeBusinessId) {
    throw new WorkspaceContextError(
      'No active business selected — choose a business before calling the API.',
    );
  }
  if (options.branch === 'required' && !activeBranchId) {
    throw new WorkspaceContextError(
      'No active branch selected — choose a branch before calling this endpoint.',
    );
  }
  return { businessId: activeBusinessId, branchId: activeBranchId };
}
