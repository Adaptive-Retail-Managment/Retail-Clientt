import { describe, expect, it, vi } from 'vitest';
import { ApiOnboardingService } from './api-onboarding.service';
import type { OnboardingSubmission } from './onboarding.service';

const apiCreateBusiness = vi.hoisted(() => vi.fn());

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiCreateBusiness };
});

const submission: OnboardingSubmission = {
  business: { name: 'Selam Fashion', description: '', phone: '', email: '', address: '' },
  industry: 'fashion',
  defaultBranch: { name: 'Main Store', address: '', phone: '' },
};

describe('ApiOnboardingService — additional business creation', () => {
  it('calls apiCreateBusiness (POST /api/v1/businesses) with the mapped payload', async () => {
    apiCreateBusiness.mockResolvedValue({
      business: { id: 'biz-2', name: 'Selam Fashion', businessType: 'FASHION', status: 'ACTIVE' },
      membership: { id: 'm2', role: 'OWNER', branchAccess: 'all' },
      branch: { id: 'br-2', name: 'Main Store', code: 'MAIN-STORE' },
    });

    const result = await new ApiOnboardingService().submit(submission);

    expect(apiCreateBusiness).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Selam Fashion',
        businessType: 'FASHION',
        firstBranch: expect.objectContaining({ name: 'Main Store' }),
      }),
    );
    expect(result.businessId).toBe('biz-2');
    expect(result.branchId).toBe('br-2');
    expect(result.persistedRemotely).toBe(true);
  });

  it('wraps HTTP failures in OnboardingSubmitError', async () => {
    const { ApiHttpError } = await import('../../../lib/api-client');
    apiCreateBusiness.mockRejectedValue(new ApiHttpError(403, 'forbidden', 'nope'));
    await expect(new ApiOnboardingService().submit(submission)).rejects.toThrow(
      /Business creation failed/,
    );
  });
});
