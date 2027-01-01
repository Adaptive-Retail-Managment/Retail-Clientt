import type { ReportsActor } from '../../reports/api/demo-reports.service';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import { findPlan } from '../../subscription/api/subscription-plans';
import { getDemoPlanId } from '../../subscription/api/demo-plan-store';
import type { Branch, BranchInput, BranchesService, UpdateBranchRequest } from './branches.types';

export class DemoBranchesError extends Error {
  constructor(
    message: string,
    readonly code: 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT',
  ) {
    super(message);
    this.name = 'DemoBranchesError';
  }
}

const STORAGE_KEY = 'arp.demo.branches.v1';
const MAX_BRANCHES_PER_BUSINESS = 100;

/**
 * DEMO branches store — localStorage-backed, clearly separated from real
 * business data (same pattern as the demo employees store). Seeded from the
 * demo business-context profiles so every demo business starts with its
 * documented branches; all reads/writes are scoped to businessId.
 */

type StoreShape = Record<string, Branch[]>;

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

function codeFromName(name: string, taken: Set<string>): string {
  const base =
    name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 12) || 'BR';
  let code = base;
  let seq = 2;
  while (taken.has(code)) {
    code = `${base}-${seq}`;
    seq += 1;
  }
  return code;
}

function toBranch(
  businessId: string,
  partial: Omit<Branch, 'businessId' | 'createdAt' | 'updatedAt'> & {
    createdAt?: string;
    updatedAt?: string;
  },
): Branch {
  const now = new Date().toISOString();
  return {
    ...partial,
    businessId,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  };
}

/**
 * Branches service. Reads require a branch/employees permission; mutations
 * require `branch.manage` (owner in the demo role model). The subscription
 * branch limit is enforced on create and reactivation using the demo plan.
 */
export class DemoBranchesService implements BranchesService {
  constructor(private readonly actor: ReportsActor | null) {}

  private requireRead(): void {
    const perms = this.actor?.permissions ?? [];
    const allowed = ['branch.manage', 'branch.operations', 'employees.manage', 'business.settings'];
    if (!this.actor || !allowed.some((p) => perms.includes(p))) {
      throw new DemoBranchesError('Branch access permission required', 'FORBIDDEN');
    }
  }

  private requireManage(): void {
    if (!this.actor || !this.actor.permissions.includes('branch.manage')) {
      throw new DemoBranchesError('branch.manage permission required', 'FORBIDDEN');
    }
  }

  private async ensureSeeded(businessId: string): Promise<Branch[]> {
    const store = readStore();
    if (store[businessId]) return store[businessId]!;
    const now = new Date().toISOString();
    let seeded: Branch[] = [];
    try {
      const profile = await defaultBusinessContextService.getContext(businessId);
      const used = new Set<string>();
      seeded = profile.branches.map((b) => {
        const code = codeFromName(b.branchName, used);
        used.add(code);
        return toBranch(businessId, {
          id: b.branchId,
          name: b.branchName,
          code,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
      });
    } catch {
      seeded = [];
    }
    store[businessId] = seeded;
    writeStore(store);
    return seeded;
  }

  private async listAll(businessId: string): Promise<Branch[]> {
    this.requireRead();
    return this.ensureSeeded(businessId);
  }

  private branchLimit(businessId: string): number | null {
    const plan = findPlan(getDemoPlanId(businessId));
    return plan?.maxBranches ?? null;
  }

  private assertBranchLimit(businessId: string, projectedActive: number): void {
    const limit = this.branchLimit(businessId);
    if (limit === null) return;
    if (projectedActive > limit) {
      throw new DemoBranchesError(
        `Branch limit reached (${limit}). Upgrade your plan to add more branches.`,
        'CONFLICT',
      );
    }
  }

  private activeCount(list: Branch[]): number {
    return list.filter((b) => b.isActive).length;
  }

  async list(businessId: string): Promise<Branch[]> {
    const list = await this.listAll(businessId);
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }

  async get(businessId: string, branchId: string): Promise<Branch> {
    const list = await this.listAll(businessId);
    const found = list.find((b) => b.id === branchId);
    if (!found) throw new DemoBranchesError('Branch not found', 'NOT_FOUND');
    return found;
  }

  async create(businessId: string, input: BranchInput): Promise<Branch> {
    this.requireManage();
    if (!input.name?.trim()) {
      throw new DemoBranchesError('Branch name is required', 'VALIDATION');
    }
    if (!input.code?.trim()) {
      throw new DemoBranchesError('Branch code is required', 'VALIDATION');
    }
    const store = readStore();
    const list = await this.ensureSeeded(businessId);
    if (list.length >= MAX_BRANCHES_PER_BUSINESS) {
      throw new DemoBranchesError('Branch limit reached for this business', 'CONFLICT');
    }
    const code = input.code.trim().toUpperCase();
    if (list.some((b) => b.code.toUpperCase() === code)) {
      throw new DemoBranchesError('A branch with this code already exists', 'CONFLICT');
    }
    const now = new Date().toISOString();
    const record = toBranch(businessId, {
      id: `br-${Date.now().toString(36)}-${list.length + 1}`,
      name: input.name.trim(),
      code,
      addressLine1: input.addressLine1?.trim() || undefined,
      addressLine2: input.addressLine2?.trim() || undefined,
      city: input.city?.trim() || undefined,
      region: input.region?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    this.assertBranchLimit(businessId, this.activeCount(list) + 1);
    list.push(record);
    store[businessId] = list;
    writeStore(store);
    return record;
  }

  async update(businessId: string, branchId: string, patch: UpdateBranchRequest): Promise<Branch> {
    this.requireManage();
    const store = readStore();
    const list = await this.ensureSeeded(businessId);
    const idx = list.findIndex((b) => b.id === branchId);
    if (idx === -1) throw new DemoBranchesError('Branch not found', 'NOT_FOUND');
    const cur = list[idx]!;
    const updated: Branch = {
      ...cur,
      name: patch.name?.trim() || cur.name,
      addressLine1:
        patch.addressLine1 === undefined
          ? cur.addressLine1
          : patch.addressLine1.trim() || undefined,
      addressLine2:
        patch.addressLine2 === undefined
          ? cur.addressLine2
          : patch.addressLine2.trim() || undefined,
      city: patch.city === undefined ? cur.city : patch.city.trim() || undefined,
      region: patch.region === undefined ? cur.region : patch.region.trim() || undefined,
      phone: patch.phone === undefined ? cur.phone : patch.phone.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store[businessId] = list;
    writeStore(store);
    return updated;
  }

  async setActive(businessId: string, branchId: string, active: boolean): Promise<Branch> {
    this.requireManage();
    const store = readStore();
    const list = await this.ensureSeeded(businessId);
    const idx = list.findIndex((b) => b.id === branchId);
    if (idx === -1) throw new DemoBranchesError('Branch not found', 'NOT_FOUND');
    const cur = list[idx]!;
    if (cur.isActive === active) return cur;
    if (active) {
      this.assertBranchLimit(businessId, this.activeCount(list) + 1);
    }
    // Deactivation never removes the record — history is preserved.
    const updated: Branch = { ...cur, isActive: active, updatedAt: new Date().toISOString() };
    list[idx] = updated;
    store[businessId] = list;
    writeStore(store);
    return updated;
  }

  async remove(businessId: string, branchId: string): Promise<void> {
    this.requireManage();
    const store = readStore();
    const list = await this.ensureSeeded(businessId);
    const idx = list.findIndex((b) => b.id === branchId);
    if (idx === -1) throw new DemoBranchesError('Branch not found', 'NOT_FOUND');
    if (list[idx]!.isActive) {
      throw new DemoBranchesError('Deactivate the branch before deleting it', 'VALIDATION');
    }
    list.splice(idx, 1);
    store[businessId] = list;
    writeStore(store);
  }
}
