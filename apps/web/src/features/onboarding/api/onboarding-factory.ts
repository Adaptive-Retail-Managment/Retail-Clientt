import { getServiceMode } from '../../../lib/service-mode';
import type { OnboardingService } from './onboarding.service';
import { defaultOnboardingService } from './mock-onboarding.service';
import { ApiOnboardingService } from './api-onboarding.service';

let cached: OnboardingService | null = null;

/**
 * Mode-aware onboarding service: api mode posts to POST /v1/businesses;
 * demo mode keeps the honest in-memory mock. Kept separate from
 * lib/service-factories so importing it does not pull the demo IndexedDB
 * chain into environments without IndexedDB (e.g. isolated page specs).
 */
export function getOnboardingService(): OnboardingService {
  if (!cached) {
    cached = getServiceMode() === 'api' ? new ApiOnboardingService() : defaultOnboardingService;
  }
  return cached;
}
