import {
  createBranch,
  deactivateBranch,
  deleteBranch,
  getBranch,
  listBranches,
  reactivateBranch,
  updateBranch,
} from './branches.api';
import type {
  Branch,
  BranchInput,
  BranchesService,
  UpdateBranchRequest,
} from './branches.types';

/**
 * API branches service — delegates to the /v1/businesses/{id}/branches
 * endpoints. Tenant isolation, permissions and subscription branch limits
 * are enforced server-side; the client surfaces the problem-details errors.
 */
export class ApiBranchesService implements BranchesService {
  list(businessId: string): Promise<Branch[]> {
    return listBranches(businessId);
  }

  get(businessId: string, branchId: string): Promise<Branch> {
    return getBranch(businessId, branchId);
  }

  create(businessId: string, input: BranchInput): Promise<Branch> {
    return createBranch(businessId, input);
  }

  update(businessId: string, branchId: string, patch: UpdateBranchRequest): Promise<Branch> {
    return updateBranch(businessId, branchId, patch);
  }

  setActive(businessId: string, branchId: string, active: boolean): Promise<Branch> {
    return active
      ? reactivateBranch(businessId, branchId)
      : deactivateBranch(businessId, branchId);
  }

  remove(businessId: string, branchId: string): Promise<void> {
    return deleteBranch(businessId, branchId);
  }
}
