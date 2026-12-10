import { describe, expect, it } from 'vitest';
import { requireWorkspaceContext, WorkspaceContextError } from './workspace-context';

const biz = { activeBusinessId: 'biz-1', activeBranchId: 'br-1' };
const noBiz = { activeBusinessId: null, activeBranchId: null };
const noBranch = { activeBusinessId: 'biz-1', activeBranchId: null };

describe('requireWorkspaceContext', () => {
  it('returns ids when business and branch are selected', () => {
    expect(requireWorkspaceContext(biz, { branch: 'required' })).toEqual({
      businessId: 'biz-1',
      branchId: 'br-1',
    });
  });

  it('allows a null branch for business-scoped calls', () => {
    expect(requireWorkspaceContext(noBranch)).toEqual({
      businessId: 'biz-1',
      branchId: null,
    });
  });

  it('throws a clear error when no business is selected — never guesses', () => {
    expect(() => requireWorkspaceContext(noBiz)).toThrow(WorkspaceContextError);
    expect(() => requireWorkspaceContext(noBiz)).toThrow(/No active business/);
  });

  it('throws when a branch-scoped call has no branch — never substitutes', () => {
    expect(() => requireWorkspaceContext(noBranch, { branch: 'required' })).toThrow(
      /No active branch/,
    );
  });
});
