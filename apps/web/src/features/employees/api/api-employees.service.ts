import { apiRequestOrThrow } from '../../../lib/api-client';
import type { EmployeesService } from './employees.types';
import type {
  EmployeeInput,
  EmployeeListFilter,
  EmployeeRecord,
  EmployeeUpdate,
} from './employees.types';

const API_V1 = '/api/v1';

interface ApiEmployeeResponse {
  id: string;
  businessId: string;
  employeeCode: string;
  fullName: string;
  phone?: string;
  email?: string;
  status: string;
  hiredAt?: string;
  createdAt: string;
  updatedAt: string;
  roleCode?: string;
  branches: { id: string; name: string }[];
}

interface ApiCreateInvitationDto {
  fullName: string;
  email: string;
  roleCode: string;
  branchIds: string[];
}

interface ApiInvitationResponse {
  id: string;
  email: string;
  roleCode: string;
  status: string;
  expiresAt: string;
}

function fromApiEmployee(api: ApiEmployeeResponse): EmployeeRecord {
  return {
    id: api.id,
    businessId: api.businessId,
    employeeCode: api.employeeCode,
    fullName: api.fullName,
    phone: api.phone,
    email: api.email,
    status: api.status.toLowerCase() as 'active' | 'invited' | 'deactivated',
    hiredAt: api.hiredAt,
    createdAt: api.createdAt,
    updatedAt: api.updatedAt,
    role: api.roleCode as 'manager' | 'cashier' | undefined,
    branchIds: api.branches.map((b) => b.id),
  };
}

/**
 * API-based employees service — connects to the backend employees endpoints.
 * Requires `employees.manage` permission enforced by the route guard.
 */
export class ApiEmployeesService implements EmployeesService {
  async list(businessId: string, filter?: EmployeeListFilter): Promise<EmployeeRecord[]> {
    const params = new URLSearchParams();
    if (filter?.search) params.set('search', filter.search);
    if (filter?.status && filter.status !== 'all')
      params.set('status', filter.status.toUpperCase());

    const response = await apiRequestOrThrow<ApiEmployeeResponse[]>(
      `${API_V1}/businesses/${businessId}/employees?${params.toString()}`,
    );
    if (!response) return [];
    return response.map(fromApiEmployee);
  }

  async get(businessId: string, employeeId: string): Promise<EmployeeRecord> {
    const response = await apiRequestOrThrow<ApiEmployeeResponse>(
      `${API_V1}/businesses/${businessId}/employees/${employeeId}`,
    );
    if (!response) throw new Error('Employee not found');
    return fromApiEmployee(response);
  }

  async create(businessId: string, input: EmployeeInput): Promise<EmployeeRecord> {
    const response = await apiRequestOrThrow<ApiEmployeeResponse>(
      `${API_V1}/businesses/${businessId}/employees`,
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          hiredAt: input.hiredAt,
          branchIds: input.branchIds || [],
        }),
      },
    );
    if (!response) throw new Error('Failed to create employee');
    return fromApiEmployee(response);
  }

  async update(
    businessId: string,
    employeeId: string,
    patch: EmployeeUpdate,
  ): Promise<EmployeeRecord> {
    const response = await apiRequestOrThrow<ApiEmployeeResponse>(
      `${API_V1}/businesses/${businessId}/employees/${employeeId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: patch.fullName,
          email: patch.email,
          phone: patch.phone,
          hiredAt: patch.hiredAt,
          branchIds: patch.branchIds,
        }),
      },
    );
    if (!response) throw new Error('Failed to update employee');
    return fromApiEmployee(response);
  }

  async setStatus(
    businessId: string,
    employeeId: string,
    status: 'active' | 'deactivated',
  ): Promise<EmployeeRecord> {
    const response = await apiRequestOrThrow<ApiEmployeeResponse>(
      `${API_V1}/businesses/${businessId}/employees/${employeeId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: status.toUpperCase() }),
      },
    );
    if (!response) throw new Error('Failed to update employee status');
    return fromApiEmployee(response);
  }

  async invite(
    businessId: string,
    input: EmployeeInput & { email: string },
  ): Promise<EmployeeRecord> {
    const invitationDto: ApiCreateInvitationDto = {
      fullName: input.fullName,
      email: input.email,
      roleCode: input.role ?? 'cashier',
      branchIds: input.branchIds || [],
    };

    const response = await apiRequestOrThrow<ApiInvitationResponse>(
      `${API_V1}/businesses/${businessId}/employees/invitations`,
      {
        method: 'POST',
        body: JSON.stringify(invitationDto),
      },
    );

    if (!response) throw new Error('Failed to create invitation');

    // For invitations, we return a mock employee record with status 'invited'
    // The real employee record will be created when the invitation is accepted
    return {
      id: response.id,
      businessId,
      employeeCode: 'PENDING',
      fullName: invitationDto.fullName,
      email: invitationDto.email,
      status: 'invited',
      role: response.roleCode as 'manager' | 'cashier',
      branchIds: invitationDto.branchIds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  async resendInvitation(businessId: string, employeeId: string): Promise<void> {
    await apiRequestOrThrow<{ message: string }>(
      `${API_V1}/businesses/${businessId}/employees/${employeeId}/invitations/resend`,
      {
        method: 'POST',
      },
    );
  }

  async revokeInvitation(businessId: string, employeeId: string): Promise<void> {
    await apiRequestOrThrow<{ message: string }>(
      `${API_V1}/businesses/${businessId}/employees/${employeeId}/invitations/revoke`,
      {
        method: 'POST',
      },
    );
  }
}
