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
