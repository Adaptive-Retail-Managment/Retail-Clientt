import type { BusinessProfile } from './business-context.service';
import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Demo-only registry of businesses created through the onboarding flow.
 *
 * The static DEMO_PROFILES cover the four seeded industries; businesses a
 * visitor creates via /onboarding are persisted here (localStorage) so the
 * context switcher, dashboard and module pages can select them. They behave
 * like any other demo business: no seeded catalog/inventory data, so the
 * user experiences real empty states and can build their own data.
 *
 * Nothing here is a real backend record — it exists purely so the demo
 * journey "create business → switch to it → set it up" is coherent.
 */

export interface DemoBusinessRecord {
  businessId: string;
  businessName: string;
  industry: IndustryId;
  branchId: string;
  branchName: string;
  contactPhone?: string;
  contactEmail?: string;
  createdAt: string;
}

const STORAGE_KEY = 'arp.demo.businesses.v1';

export function listDemoBusinesses(): DemoBusinessRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DemoBusinessRecord[]) : [];
  } catch {
    return [];
  }
}

export function registerDemoBusiness(record: DemoBusinessRecord): void {
  try {
    const existing = listDemoBusinesses().filter((b) => b.businessId !== record.businessId);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...existing, record]));
  } catch {
    // Storage blocked — onboarding still completes; the business just won't
    // appear in the switcher until storage is available.
  }
}

export function demoBusinessToProfile(record: DemoBusinessRecord): BusinessProfile {
  return {
    businessId: record.businessId,
    businessName: record.businessName,
    industry: record.industry,
    branchId: record.branchId,
    branchName: record.branchName,
    branches: [{ branchId: record.branchId, branchName: record.branchName }],
    contactPhone: record.contactPhone,
    contactEmail: record.contactEmail,
    isDemo: true,
  };
}
