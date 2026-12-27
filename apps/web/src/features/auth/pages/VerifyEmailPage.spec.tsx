import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { VerifyEmailPage } from './VerifyEmailPage';

const mocks = vi.hoisted(() => ({
  apiVerifyEmail: vi.fn(),
  apiRequestOrThrow: vi.fn(),
  apiInitializePayment: vi.fn(),
  adoptApiSession: vi.fn(),
}));

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiVerifyEmail: mocks.apiVerifyEmail };
});

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...actual, apiRequestOrThrow: mocks.apiRequestOrThrow };
});

vi.mock('../../../lib/api-payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-payments')>();
  return { ...actual, apiInitializePayment: mocks.apiInitializePayment };
});

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({ adoptApiSession: mocks.adoptApiSession }),
  };
});

function renderVerifyEmail() {
  return render(
    <MemoryRouter
      initialEntries={[
        '/verify-email?userId=u1&email=owner%40business.et&businessId=b1&planCode=growth&billingCycle=ANNUAL&idempotencyKey=reg-test',
      ]}
    >
      <I18nProvider>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.apiVerifyEmail.mockReset().mockResolvedValue({ message: 'Verified' });
  mocks.apiRequestOrThrow.mockReset().mockResolvedValue({
    accessToken: 'at-1',
    expiresIn: 900,
    user: { id: 'u1', email: 'owner@business.et', displayName: 'Owner One' },
  });
  mocks.apiInitializePayment.mockReset().mockRejectedValue(new Error('provider down'));
  mocks.adoptApiSession.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe('VerifyEmailPage', () => {
  it('verifies the code before starting checkout and allows payment retry', async () => {
    renderVerifyEmail();
    fireEvent.change(screen.getByLabelText(/verification code/i), {
      target: { value: '123456' },
    });
    fireEvent.submit(screen.getByLabelText(/verification code/i).closest('form')!);

    await waitFor(() => {
      expect(mocks.apiVerifyEmail).toHaveBeenCalledWith('123456');
      expect(mocks.apiRequestOrThrow).toHaveBeenCalledWith('/v1/businesses/onboarding/complete', {
        method: 'POST',
        body: { userId: 'u1' },
      });
      expect(mocks.adoptApiSession).toHaveBeenCalledWith({
        accessToken: 'at-1',
        expiresIn: 900,
        user: { id: 'u1', email: 'owner@business.et', displayName: 'Owner One' },
      });
      expect(mocks.apiInitializePayment).toHaveBeenCalledWith({
        businessId: 'b1',
        planCode: 'growth',
        billingCycle: 'ANNUAL',
        idempotencyKey: 'reg-test',
      });
    });

    fireEvent.click(await screen.findByRole('button', { name: /retry payment/i }));
    await waitFor(() => expect(mocks.apiInitializePayment).toHaveBeenCalledTimes(2));
    expect(mocks.apiVerifyEmail).toHaveBeenCalledTimes(1);
    expect(mocks.apiRequestOrThrow).toHaveBeenCalledTimes(1);
  });
});
