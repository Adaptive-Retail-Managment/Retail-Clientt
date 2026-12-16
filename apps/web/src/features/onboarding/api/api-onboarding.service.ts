import { apiCreateBusiness } from '../../../lib/api-auth';
import { ApiHttpError } from '../../../lib/api-client';
import {
  OnboardingSubmitError,
  type OnboardingResult,
  type OnboardingService,
  type OnboardingSubmission,
} from './onboarding.service';

const INDUSTRY_TO_BUSINESS_TYPE: Record<OnboardingSubmission['industry'], string> = {
  grocery: 'GROCERY',
  fashion: 'FASHION',
  pharmacy: 'PHARMACY',
  cosmetics: 'COSMETICS',
};

/** Derive a valid branch code (2–32 chars, letters/digits/-/_). */
function branchCodeFor(name: string): string {
  const code = name
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return code.length >= 2 ? code : 'MAIN';
}

/**
 * Real onboarding adapter — POST /api/v1/businesses. Requires an
 * authenticated session (access token via bindApiAuthTokenProvider).
 * `persistedRemotely: true` only after the server confirms creation.
 */
export class ApiOnboardingService implements OnboardingService {
  async submit(input: OnboardingSubmission): Promise<OnboardingResult> {
    try {
      const created = await apiCreateBusiness({
        name: input.business.name,
        businessType: INDUSTRY_TO_BUSINESS_TYPE[input.industry],
        currency: 'ETB',
        timezone: 'Africa/Addis_Ababa',
        firstBranch: {
          name: input.defaultBranch.name,
          code: branchCodeFor(input.defaultBranch.name),
        },
      });
      return {
        businessId: created.business.id,
        branchId: created.branch.id,
        industry: input.industry,
        submittedAt: new Date().toISOString(),
        persistedRemotely: true,
      };
    } catch (error) {
      if (error instanceof ApiHttpError) {
        throw new OnboardingSubmitError(
          `Business creation failed (${error.kind}${error.code ? `: ${error.code}` : ''})`,
          { cause: error },
        );
      }
      throw new OnboardingSubmitError('Business creation failed — network error', {
        cause: error,
      });
    }
  }
}
