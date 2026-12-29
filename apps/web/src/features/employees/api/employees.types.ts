/**
 * Employees domain — staff directory for a business.
 *
 * An employee record is either linked to a digital account (membership role)
 * or a physical-only "seller" record with no login. Role assignment respects
 * the platform role model: owner is never assignable here (ownership transfers
 * are out of scope), manager/cashier map to digital roles, and `null` role
 * means a seller without a digital account.
 *
 * Final Role Structure:
 * - Owner: Not assignable to employees (business ownership only)
 * - Manager: Digital role for operational management
 * - Cashier: Digital role for POS operations
 * - Seller: Physical-only staff without digital account (role = undefined)
 */

export type EmployeeAccountRole = 'manager' | 'cashier';

export type EmployeeStatus = 'active' | 'invited' | 'deactivated';

export interface EmployeeRecord {
  id: string;
  businessId: string;
  employeeCode: string;
  fullName: string;
  email?: string;
  phone?: string;
  /** Digital role when the employee has an account; undefined = seller. */
  role?: EmployeeAccountRole;
  status: EmployeeStatus;
  branchIds: string[];
  hiredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeInput {
  fullName: string;
  email?: string;
  phone?: string;
  role?: EmployeeAccountRole;
  branchIds: string[];
  hiredAt?: string;
}

export interface EmployeeUpdate {
  fullName?: string;
  email?: string;
  phone?: string;
  role?: EmployeeAccountRole | null;
  branchIds?: string[];
  hiredAt?: string;
}

export interface EmployeeListFilter {
  search?: string;
  status?: EmployeeStatus | 'all';
  role?: EmployeeAccountRole | 'seller' | 'all';
}

export interface EmployeesService {
  list(businessId: string, filter?: EmployeeListFilter): Promise<EmployeeRecord[]>;
  get(businessId: string, employeeId: string): Promise<EmployeeRecord>;
  create(businessId: string, input: EmployeeInput): Promise<EmployeeRecord>;
  update(businessId: string, employeeId: string, patch: EmployeeUpdate): Promise<EmployeeRecord>;
  setStatus(
    businessId: string,
    employeeId: string,
    status: 'active' | 'deactivated',
  ): Promise<EmployeeRecord>;
  /** Create an invited employee record that will claim a digital account. */
  invite(businessId: string, input: EmployeeInput & { email: string }): Promise<EmployeeRecord>;
  /** Resend an invitation email for a pending invitation. */
  resendInvitation(businessId: string, employeeId: string): Promise<void>;
  /** Revoke a pending invitation. */
  revokeInvitation(businessId: string, employeeId: string): Promise<void>;
}
