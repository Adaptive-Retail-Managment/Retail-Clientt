export interface Branch {
  id: string;
  businessId: string;
  name: string;
  code: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  region?: string;
  phone?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

export interface BranchDetail extends Branch {
  employeeCount: number;
  activeSessions: number;
  salesCount: number;
  lastActivityAt?: string;
}

export interface CreateBranchRequest {
  name: string;
  code: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  region?: string;
  phone?: string;
}

export interface UpdateBranchRequest {
  name?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  region?: string;
  phone?: string;
}

/** Payload for creating a branch (code is required and unique per business). */
export type BranchInput = CreateBranchRequest;

/**
 * Branches domain boundary for the People & Branch Management module.
 * Mutations are permission-gated (`branch.manage`); deactivation preserves
 * the record and all of its history — branches are only removed through
 * `remove`, which implementations restrict to inactive records.
 */
export interface BranchesService {
  list(businessId: string): Promise<Branch[]>;
  get(businessId: string, branchId: string): Promise<Branch>;
  create(businessId: string, input: BranchInput): Promise<Branch>;
  update(businessId: string, branchId: string, patch: UpdateBranchRequest): Promise<Branch>;
  /** Activate or deactivate a branch without touching its history. */
  setActive(businessId: string, branchId: string, active: boolean): Promise<Branch>;
  /** Permanently remove a branch — inactive records only. */
  remove(businessId: string, branchId: string): Promise<void>;
}
