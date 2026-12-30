import { apiRequestOrThrow } from '../../../lib/api-client';
import type {
  EmployeeInput,
  EmployeeListFilter,
  EmployeeRecord,
  EmployeeUpdate,
  EmployeesService,
} from './employees.types';

const API_V1 = '/api/v1';

/** Unwraps {data} envelope when present; tolerates raw bodies. */
function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

function base(businessId: string) {
  return `${API_V1}/businesses/${encodeURIComponent(businessId)}/employees`;
}

function qs(params: Record<string, string | number | undefined>): string {
  const s = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '') as [string, string][],
  ).toString();
  return s ? `?${s}` : '';
}

/**
 * Real Platform employees service — maps the EmployeesService port onto
 * /api/v1/businesses/{id}/employees*. Server enforces employees.manage
 * permission on all operations. Demo IndexedDB is never touched.
 */
export class ApiEmployeesService implements EmployeesService {
  async list(businessId: string, filter?: EmployeeListFilter): Promise<EmployeeRecord[]> {
    const body = await apiRequestOrThrow<unknown>(
      `${base(businessId)}${qs(filter as Record<string, string | number>)}`,
    );
    return unwrap<EmployeeRecord[]>(body);
  }

  async get(businessId: string, employeeId: string): Promise<EmployeeRecord> {
    const body = await apiRequestOrThrow<unknown>(
      `${base(businessId)}/${encodeURIComponent(employeeId)}`,
    );
    return unwrap<EmployeeRecord>(body);
  }

  async create(businessId: string, input: EmployeeInput): Promise<EmployeeRecord> {
    const body = await apiRequestOrThrow<unknown>(`${base(businessId)}`, {
      method: 'POST',
      body: input,
    });
    return unwrap<EmployeeRecord>(body);
  }

  async update(
    businessId: string,
    employeeId: string,
    patch: EmployeeUpdate,
  ): Promise<EmployeeRecord> {
    const body = await apiRequestOrThrow<unknown>(
      `${base(businessId)}/${encodeURIComponent(employeeId)}`,
      {
        method: 'PATCH',
        body: patch,
      },
    );
    return unwrap<EmployeeRecord>(body);
  }

  async setStatus(
    businessId: string,
    employeeId: string,
    status: 'active' | 'deactivated',
  ): Promise<EmployeeRecord> {
    const body = await apiRequestOrThrow<unknown>(
      `${base(businessId)}/${encodeURIComponent(employeeId)}/status`,
      {
        method: 'PATCH',
        body: { status },
      },
    );
    return unwrap<EmployeeRecord>(body);
  }

  async invite(
    businessId: string,
    input: EmployeeInput & { email: string },
  ): Promise<EmployeeRecord> {
    const body = await apiRequestOrThrow<unknown>(
      `${base(businessId)}/invitations`,
      {
        method: 'POST',
        body: input,
      },
    );
    return unwrap<EmployeeRecord>(body);
  }
}
