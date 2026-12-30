import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type {
  EmployeeInput,
  EmployeeListFilter,
  EmployeeRecord,
  EmployeeStatus,
  EmployeeUpdate,
  EmployeesService,
} from './employees.types';

export class DemoEmployeesError extends Error {
  constructor(
    message: string,
    readonly code: 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT',
  ) {
    super(message);
    this.name = 'DemoEmployeesError';
  }
}

const STORAGE_KEY = 'arp.demo.employees.v1';
const MAX_EMPLOYEES_PER_BUSINESS = 200;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Roles that may be assigned to an employee's digital account. */
const ASSIGNABLE_ROLES = ['manager', 'cashier'] as const;

/**
 * DEMO employees store — localStorage-backed, clearly separated from real
 * business data (same pattern as notifications-read). Every read/write is
 * scoped to businessId; there is no cross-tenant path.
 */

interface StoreShape {
  [businessId: string]: EmployeeRecord[];
}

function readStore(): StoreShape {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoreShape;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: StoreShape): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage blocked: mutations become no-ops; reads still return seeds.
  }
}

function seedEmployees(businessId: string): EmployeeRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: `emp-${businessId}-1`,
      businessId,
      employeeCode: 'EMP-001',
      fullName: 'Aster Bekele',
      email: 'aster@demo.example',
      phone: '+251911000001',
      role: 'manager',
      status: 'active',
      branchIds: [],
      hiredAt: '2025-01-15',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `emp-${businessId}-2`,
      businessId,
      employeeCode: 'EMP-002',
      fullName: 'Yonas Girma',
      phone: '+251911000002',
      status: 'active',
      branchIds: [],
      hiredAt: '2025-03-01',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `emp-${businessId}-3`,
      businessId,
      employeeCode: 'EMP-003',
      fullName: 'Hanna Tadesse',
      email: 'hanna@demo.example',
      role: 'cashier',
      status: 'invited',
      branchIds: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function listFor(store: StoreShape, businessId: string): EmployeeRecord[] {
  const existing = store[businessId];
  if (existing) return existing;
  const seeded = seedEmployees(businessId);
  store[businessId] = seeded;
  return seeded;
}

let counter = 0;
function nextId(): string {
  counter += 1;
  return `emp-${Date.now().toString(36)}-${counter}`;
}

function validateInput(input: EmployeeInput, requireEmail: boolean): void {
  if (!input.fullName.trim()) {
    throw new DemoEmployeesError('Full name is required', 'VALIDATION');
  }
  if (requireEmail && (!input.email || !EMAIL_RE.test(input.email))) {
    throw new DemoEmployeesError('A valid email is required to invite', 'VALIDATION');
  }
  if (input.email && !EMAIL_RE.test(input.email)) {
    throw new DemoEmployeesError('Invalid email address', 'VALIDATION');
  }
  if (input.role && !(ASSIGNABLE_ROLES as readonly string[]).includes(input.role)) {
    throw new DemoEmployeesError('Role cannot be assigned', 'VALIDATION');
  }
}

function filterEmployees(
  list: EmployeeRecord[],
  filter: EmployeeListFilter | undefined,
): EmployeeRecord[] {
  if (!filter) return list;
  const q = filter.search?.trim().toLowerCase();
  return list.filter((e) => {
    if (filter.status && filter.status !== 'all' && e.status !== filter.status) return false;
    if (filter.role && filter.role !== 'all') {
      if (filter.role === 'seller' ? e.role !== undefined : e.role !== filter.role) return false;
    }
    if (q) {
      const hay = `${e.fullName} ${e.employeeCode} ${e.email ?? ''} ${e.phone ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Employees service. Requires `employees.manage` (owner).
 * All records are namespaced by businessId; branch scoping is enforced via
 * the branchIds stored on each record and the actor's branchIds.
 */
export class DemoEmployeesService implements EmployeesService {
  constructor(private readonly actor: ReportsActor | null) {}

  private requireManage(): void {
    if (!this.actor || !this.actor.permissions.includes('employees.manage')) {
      throw new DemoEmployeesError('employees.manage permission required', 'FORBIDDEN');
    }
  }

  private scopedBranchIds(recordBranchIds: string[]): string[] {
    if (!this.actor) return recordBranchIds;
    const assigned = this.actor.branchIds ?? [];
    if (assigned.length === 0) return recordBranchIds;
    // Actors with branch restrictions only see/manage overlapping branches.
    const allowed = new Set(assigned);
    return recordBranchIds.filter((b) => allowed.has(b));
  }

  async list(businessId: string, filter?: EmployeeListFilter): Promise<EmployeeRecord[]> {
    this.requireManage();
    const store = readStore();
    const all = filterEmployees(listFor(store, businessId), filter);
    return all.map((e) => ({ ...e, branchIds: this.scopedBranchIds(e.branchIds) }));
  }

  async get(businessId: string, employeeId: string): Promise<EmployeeRecord> {
    this.requireManage();
    const store = readStore();
    const found = listFor(store, businessId).find((e) => e.id === employeeId);
    if (!found) throw new DemoEmployeesError('Employee not found', 'NOT_FOUND');
    return { ...found, branchIds: this.scopedBranchIds(found.branchIds) };
  }

  async create(businessId: string, input: EmployeeInput): Promise<EmployeeRecord> {
    this.requireManage();
    validateInput(input, false);
    const store = readStore();
    const list = listFor(store, businessId);
    if (list.length >= MAX_EMPLOYEES_PER_BUSINESS) {
      throw new DemoEmployeesError('Employee limit reached for this business', 'CONFLICT');
    }
    const now = new Date().toISOString();
    const codes = list.map((e) => e.employeeCode);
    let seq = list.length + 1;
    let code = `EMP-${String(seq).padStart(3, '0')}`;
    while (codes.includes(code)) {
      seq += 1;
      code = `EMP-${String(seq).padStart(3, '0')}`;
    }
    const record: EmployeeRecord = {
      id: nextId(),
      businessId,
      employeeCode: code,
      fullName: input.fullName.trim(),
      email: input.email?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      role: input.role,
      status: input.role ? 'active' : 'active',
      branchIds: input.branchIds,
      hiredAt: input.hiredAt,
      createdAt: now,
      updatedAt: now,
    };
    list.push(record);
    writeStore(store);
    return record;
  }

  async update(
    businessId: string,
    employeeId: string,
    patch: EmployeeUpdate,
  ): Promise<EmployeeRecord> {
    this.requireManage();
    const store = readStore();
    const list = listFor(store, businessId);
    const idx = list.findIndex((e) => e.id === employeeId);
    if (idx === -1) throw new DemoEmployeesError('Employee not found', 'NOT_FOUND');
    const cur = list[idx]!;
    const next: EmployeeInput = {
      fullName: patch.fullName ?? cur.fullName,
      email: patch.email === undefined ? cur.email : patch.email || undefined,
      phone: patch.phone === undefined ? cur.phone : patch.phone || undefined,
      role: patch.role === undefined ? cur.role : (patch.role ?? undefined),
      branchIds: patch.branchIds ?? cur.branchIds,
      hiredAt: patch.hiredAt ?? cur.hiredAt,
    };
    validateInput(next, false);
    // Removing the digital role converts the account to a seller record.
    const roleChanged = patch.role !== undefined && patch.role !== cur.role;
    const updated: EmployeeRecord = {
      ...cur,
      fullName: next.fullName.trim(),
      email: next.email,
      phone: next.phone,
      role: next.role,
      branchIds: next.branchIds,
      hiredAt: next.hiredAt,
      status: roleChanged && !next.role ? 'active' : cur.status,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    writeStore(store);
    return updated;
  }

  async setStatus(
    businessId: string,
    employeeId: string,
    status: 'active' | 'deactivated',
  ): Promise<EmployeeRecord> {
    this.requireManage();
    const store = readStore();
    const list = listFor(store, businessId);
    const idx = list.findIndex((e) => e.id === employeeId);
    if (idx === -1) throw new DemoEmployeesError('Employee not found', 'NOT_FOUND');
    const cur = list[idx]!;
    if (status === 'active' && cur.status === 'invited') {
      // Invited employees activate only after claiming their account; the UI
      // surfaces this via the invite flow, not by direct activation.
      throw new DemoEmployeesError(
        'Invited employees activate via invitation acceptance',
        'CONFLICT',
      );
    }
    const updated: EmployeeRecord = {
      ...cur,
      status: status === 'deactivated' ? 'deactivated' : 'active',
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    writeStore(store);
    return updated;
  }

  async invite(
    businessId: string,
    input: EmployeeInput & { email: string },
  ): Promise<EmployeeRecord> {
    this.requireManage();
    validateInput(input, true);
    if (!input.role) {
      throw new DemoEmployeesError('A digital role is required for invitations', 'VALIDATION');
    }
    if (!input.branchIds || input.branchIds.length === 0) {
      throw new DemoEmployeesError('Branch assignment is required for invitations', 'VALIDATION');
    }
    const store = readStore();
    const list = listFor(store, businessId);
    const dup = list.find(
      (e) =>
        e.email?.toLowerCase() === input.email.trim().toLowerCase() && e.status !== 'deactivated',
    );
    if (dup) throw new DemoEmployeesError('An active employee already uses this email', 'CONFLICT');
    if (list.length >= MAX_EMPLOYEES_PER_BUSINESS) {
      throw new DemoEmployeesError('Employee limit reached for this business', 'CONFLICT');
    }
    const now = new Date().toISOString();
    const codes = list.map((e) => e.employeeCode);
    let seq = list.length + 1;
    let code = `EMP-${String(seq).padStart(3, '0')}`;
    while (codes.includes(code)) {
      seq += 1;
      code = `EMP-${String(seq).padStart(3, '0')}`;
    }
    const record: EmployeeRecord = {
      id: nextId(),
      businessId,
      employeeCode: code,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      phone: input.phone?.trim() || undefined,
      role: input.role,
      status: 'invited',
      branchIds: input.branchIds,
      hiredAt: input.hiredAt,
      createdAt: now,
      updatedAt: now,
    };
    list.push(record);
    writeStore(store);
    return record;
  }

  async resendInvitation(businessId: string, employeeId: string): Promise<void> {
    this.requireManage();
    const store = readStore();
    const list = listFor(store, businessId);
    const idx = list.findIndex((e) => e.id === employeeId);
    if (idx === -1) throw new DemoEmployeesError('Employee not found', 'NOT_FOUND');
    const cur = list[idx]!;
    if (cur.status !== 'invited') {
      throw new DemoEmployeesError('Only pending invitations can be resent', 'CONFLICT');
    }
    // In demo mode, just update the timestamp to simulate resend
    list[idx] = {
      ...cur,
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
  }

  async revokeInvitation(businessId: string, employeeId: string): Promise<void> {
    this.requireManage();
    const store = readStore();
    const list = listFor(store, businessId);
    const idx = list.findIndex((e) => e.id === employeeId);
    if (idx === -1) throw new DemoEmployeesError('Employee not found', 'NOT_FOUND');
    const cur = list[idx]!;
    if (cur.status !== 'invited') {
      throw new DemoEmployeesError('Only pending invitations can be revoked', 'CONFLICT');
    }
    // Remove the invited employee record
    list.splice(idx, 1);
    writeStore(store);
  }
}

// Keep the type import referenced for consumers that filter by status union.
export type { EmployeeStatus };
