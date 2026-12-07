import type { BusinessContextService, BusinessProfile } from './business-context.service';
import { demoBusinessToProfile, listDemoBusinesses } from './demo-business-registry';

export interface MockBusinessContextOptions {
  delayMs?: number;
}

/**
 * Demo business profiles — one per supported industry.
 *
 * These are explicitly DEMO data (`isDemo: true`, `biz-demo-*`/`br-demo-*`
 * ids). They exist so every industry can be exercised before the backend
 * onboarding/business APIs exist. They are not real businesses and their ids
 * must never be treated as database identifiers.
 *
 * Each profile lists every demo branch so branch-scoped demo data (stock,
 * prices) can be exercised per branch. `branchId`/`branchName` remains the
 * default branch.
 */
const DEMO_PROFILES: readonly BusinessProfile[] = [
  {
    businessId: 'biz-demo-grocery',
    businessName: 'Demo Grocery Store',
    industry: 'grocery',
    branchId: 'br-demo-grocery-main',
    branchName: 'Main Branch',
    branches: [
      { branchId: 'br-demo-grocery-main', branchName: 'Main Branch' },
      { branchId: 'br-demo-grocery-bole', branchName: 'Bole Branch' },
    ],
    contactPhone: '+251 11 000 0001',
    contactEmail: 'hello@demogrocery.example',
    isDemo: true,
  },
  {
    businessId: 'biz-demo-fashion',
    businessName: 'Demo Fashion Store',
    industry: 'fashion',
    branchId: 'br-demo-fashion-main',
    branchName: 'Bole Branch',
    branches: [
      { branchId: 'br-demo-fashion-main', branchName: 'Bole Branch' },
      { branchId: 'br-demo-fashion-merkato', branchName: 'Merkato Branch' },
    ],
    contactPhone: '+251 11 000 0002',
    contactEmail: 'hello@demofashion.example',
    isDemo: true,
  },
  {
    businessId: 'biz-demo-pharmacy',
    businessName: 'Demo Pharmacy',
    industry: 'pharmacy',
    branchId: 'br-demo-pharmacy-main',
    branchName: 'Central Branch',
    branches: [{ branchId: 'br-demo-pharmacy-main', branchName: 'Central Branch' }],
    contactPhone: '+251 11 000 0003',
    contactEmail: 'hello@demopharmacy.example',
    isDemo: true,
  },
  {
    businessId: 'biz-demo-cosmetics',
    businessName: 'Demo Cosmetics Store',
    industry: 'cosmetics',
    branchId: 'br-demo-cosmetics-main',
    branchName: 'Mexico Branch',
    branches: [
      { branchId: 'br-demo-cosmetics-main', branchName: 'Mexico Branch' },
      { branchId: 'br-demo-cosmetics-bole', branchName: 'Bole Branch' },
    ],
    contactPhone: '+251 11 000 0004',
    contactEmail: 'hello@democosmetics.example',
    isDemo: true,
  },
];

/**
 * Static demo profiles plus any businesses created through the demo
 * onboarding flow (persisted in the demo business registry). Registry
 * entries are appended after the seeded profiles and deduplicated by id.
 */
function allProfiles(): BusinessProfile[] {
  const seeded = new Set(DEMO_PROFILES.map((p) => p.businessId));
  const custom = listDemoBusinesses()
    .filter((b) => !seeded.has(b.businessId))
    .map(demoBusinessToProfile);
  return [...DEMO_PROFILES, ...custom];
}

export class MockBusinessContextService implements BusinessContextService {
  private readonly delayMs: number;

  constructor(options: MockBusinessContextOptions = {}) {
    this.delayMs = options.delayMs ?? 0;
  }

  async listProfiles(): Promise<BusinessProfile[]> {
    await this.delay(this.delayMs);
    return allProfiles();
  }

  async getContext(businessId: string): Promise<BusinessProfile> {
    await this.delay(this.delayMs);
    const profile = allProfiles().find((p) => p.businessId === businessId);
    if (!profile) {
      throw new Error(`Unknown demo business profile: ${businessId}`);
    }
    return profile;
  }

  private delay(ms: number): Promise<void> {
    return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
  }
}

export const defaultBusinessContextService: BusinessContextService =
  new MockBusinessContextService();
