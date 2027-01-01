import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { VerifyEmailPage } from './VerifyEmailPage';

const mocks = vi.hoisted(() => ({
  apiVerifyEmail: vi.fn(),
  apiInitializePayment: vi.fn(),
  ensureFreshAccessToken: vi.fn(),
  refreshSession: vi.fn(),
}));

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiVerifyEmail: mocks.apiVerifyEmail };
});

vi.mock('../../../lib/api-payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-payments')>();
  return { ...actual, apiInitializePayment: mocks.apiInitializePayment };
});

vi.mock('../../../lib/api-session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-session')>();
  return { ...actual, ensureFreshAccessToken: mocks.ensureFreshAccessToken };
});

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({ refreshSession: mocks.refreshSession }),
  };
});

function renderVerifyEmail(entry?: string) {
  return render(
    <MemoryRouter
      initialEntries={[
        entry ??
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
  mocks.apiInitializePayment.mockReset().mockRejectedValue(new Error('provider down'));
  mocks.ensureFreshAccessToken.mockReset().mockResolvedValue('token-1');
  mocks.refreshSession.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe('VerifyEmailPage', () => {
  it('verifies the code, restores the session, then starts checkout with retry', async () => {
    renderVerifyEmail();
    fireEvent.change(screen.getByLabelText(/verification code/i), {
      target: { value: '123456' },
    });
    fireEvent.submit(screen.getByLabelText(/verification code/i).closest('form')!);

    await waitFor(() => {
      expect(mocks.apiVerifyEmail).toHaveBeenCalledWith('123456');
      expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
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
    expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('prefills the code from the ?code= query param in the verification email', () => {
    renderVerifyEmail('/verify-email?code=654321');
    expect(screen.getByLabelText(/verification code/i)).toHaveValue('654321');
  });
});
