import { apiGetBusinessContext, apiListMyBusinesses } from '../../../lib/api-auth';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type {
  BusinessBranch,
  BusinessContextService,
  BusinessProfile,
} from './business-context.service';

const TYPE_TO_INDUSTRY: Record<string, IndustryId> = {
  GROCERY: 'grocery',
  FASHION: 'fashion',
  PHARMACY: 'pharmacy',
  COSMETICS: 'cosmetics',
};

function toProfile(ctx: Awaited<ReturnType<typeof apiGetBusinessContext>>): BusinessProfile {
  const branches: BusinessBranch[] = ctx.branches
    .filter((b) => b.isActive)
    .map((b) => ({ branchId: b.id, branchName: b.name }));
  const first = branches[0];
  return {
    businessId: ctx.business.id,
    businessName: ctx.business.name,
    industry: TYPE_TO_INDUSTRY[ctx.business.type] ?? 'grocery',
    branchId: first?.branchId ?? '',
    branchName: first?.branchName ?? '',
    branches,
    isDemo: false,
  };
}

/**
 * Real Platform business-context service: resolves business profiles from
 * GET /v1/businesses/{id}/context (membership-guarded server-side). Never
 * touches the demo profile registry.
 */
export class ApiBusinessContextService implements BusinessContextService {
  async getContext(businessId: string): Promise<BusinessProfile> {
    return toProfile(await apiGetBusinessContext(businessId));
  }

  async listProfiles(): Promise<BusinessProfile[]> {
    const mine = await apiListMyBusinesses();
    const profiles = await Promise.all(
      mine.map((m) =>
        apiGetBusinessContext(m.businessId)
          .then(toProfile)
          .catch(() => null),
      ),
    );
    return profiles.filter((p): p is BusinessProfile => p !== null);
  }
}

export const apiBusinessContextService = new ApiBusinessContextService();
