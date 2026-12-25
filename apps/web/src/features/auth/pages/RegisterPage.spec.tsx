import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { RegisterPage } from './RegisterPage';
import { ApiHttpError } from '../../../lib/api-client';
import { resetServiceModeForTests } from '../../../lib/service-mode';

const mocks = vi.hoisted(() => ({
  apiOnboardBusiness: vi.fn(),
  apiInitializePayment: vi.fn(),
  adoptApiSession: vi.fn(async () => {}),
}));
const { apiOnboardBusiness, apiInitializePayment, adoptApiSession } = mocks;

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiOnboardBusiness: mocks.apiOnboardBusiness };
});

vi.mock('../../../lib/api-payments', () => ({
  apiInitializePayment: mocks.apiInitializePayment,
  apiVerifyPayment: vi.fn(),
}));

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: { status: 'unauthenticated', user: null, memberships: [] },
      refreshSession: async () => {},
      signOut: () => {},
      signInDemo: () => {},
      signInApi: async () => {},
      adoptApiSession: mocks.adoptApiSession,
      registerMembershipForNewBusiness: () => {},
    }),
  };
});

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <I18nProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/app" element={<div>management workspace</div>} />
          <Route path="/demo" element={<div>demo gateway</div>} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Owner One' } });
  fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'o@x.example' } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'secret123' } });
  fireEvent.change(screen.getByLabelText(/confirm password/i), {
    target: { value: 'secret123' },
  });
  fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

  fireEvent.change(screen.getByLabelText(/business name/i), { target: { value: 'Selam Mart' } });
  fireEvent.click(screen.getByRole('button', { name: /grocery & food/i }));
  fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

  fireEvent.change(screen.getByLabelText(/first branch name/i), {
    target: { value: 'Main Branch' },
  });
}

beforeEach(() => {
  // Registration is an api-mode-only surface.
  vi.stubEnv('VITE_ARP_SERVICE_MODE', 'api');
  resetServiceModeForTests();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetServiceModeForTests();
  apiOnboardBusiness.mockReset();
  apiInitializePayment.mockReset();
  apiInitializePayment.mockResolvedValue({
    txRef: 'tx-test-1',
    checkoutUrl: 'https://checkout.chapa.co/test',
    amount: 1499,
    currency: 'ETB',
    status: 'PENDING',
  });
  adoptApiSession.mockClear();
});

describe('RegisterPage', () => {
  it('submits onboarding, adopts the session and starts Chapa checkout', async () => {
    apiOnboardBusiness.mockResolvedValue({
      business: {
        id: 'b1',
        name: 'Selam Mart',
        slug: 'selam-mart-x1',
        type: 'GROCERY',
        status: 'ACTIVE',
      },
      branch: { id: 'br1', name: 'Main Branch', code: 'MAIN' },
      membership: { id: 'm1', userId: 'u1', roleCode: 'OWNER', isOwner: true },
      tokens: { accessToken: 'at-1', expiresIn: 900 },
    });
    renderRegister();
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => expect(apiOnboardBusiness).toHaveBeenCalledTimes(1));
    const payload = apiOnboardBusiness.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      name: 'Selam Mart',
      type: 'GROCERY',
      ownerEmail: 'o@x.example',
      ownerFullName: 'Owner One',
      ownerPassword: 'secret123',
      defaultBranchName: 'Main Branch',
      defaultBranchCode: 'MAIN-BRANCH',
      defaultCurrency: 'ETB',
      timezone: 'Africa/Addis_Ababa',
    });
    expect(payload.slug).toMatch(/^selam-mart-[a-z0-9]+$/);

    await waitFor(() =>
      expect(adoptApiSession).toHaveBeenCalledWith({
        accessToken: 'at-1',
        expiresIn: 900,
        user: { id: 'u1', displayName: 'Owner One', email: 'o@x.example' },
      }),
    );

    // Default selection: Growth plan, monthly cycle — amount resolved
    // server-side; the client only sends plan code + cycle.
    await waitFor(() =>
      expect(apiInitializePayment).toHaveBeenCalledWith(
        expect.objectContaining({
          businessId: 'b1',
          planCode: 'growth',
          billingCycle: 'MONTHLY',
        }),
      ),
    );
  });

  it('sends the selected plan and yearly cycle to payment initialization', async () => {
    apiOnboardBusiness.mockResolvedValue({
      business: { id: 'b1', name: 'Selam Mart', slug: 's', type: 'GROCERY', status: 'ACTIVE' },
      branch: { id: 'br1', name: 'Main', code: 'MAIN' },
      membership: { id: 'm1', userId: 'u1', roleCode: 'OWNER', isOwner: true },
      tokens: { accessToken: 'at-1', expiresIn: 900 },
    });
    renderRegister();
    fillValidForm();

    fireEvent.click(screen.getByRole('radio', { name: /business/i }));
    fireEvent.click(screen.getByRole('radio', { name: /^yearly$/i }));
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() =>
      expect(apiInitializePayment).toHaveBeenCalledWith(
        expect.objectContaining({ planCode: 'business', billingCycle: 'ANNUAL' }),
      ),
    );
  });

  it('shows a retryable payment error without re-creating the account', async () => {
    apiOnboardBusiness.mockResolvedValue({
      business: { id: 'b1', name: 'Selam Mart', slug: 's', type: 'GROCERY', status: 'ACTIVE' },
      branch: { id: 'br1', name: 'Main', code: 'MAIN' },
      membership: { id: 'm1', userId: 'u1', roleCode: 'OWNER', isOwner: true },
      tokens: { accessToken: 'at-1', expiresIn: 900 },
    });
    apiInitializePayment.mockRejectedValueOnce(new Error('provider down'));
    renderRegister();
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/payment could not be started/i);
    expect(apiOnboardBusiness).toHaveBeenCalledTimes(1);

    // Retry: payment only — onboarding is not called again.
    fireEvent.click(screen.getByRole('button', { name: /retry payment/i }));
    await waitFor(() => expect(apiInitializePayment).toHaveBeenCalledTimes(2));
    expect(apiOnboardBusiness).toHaveBeenCalledTimes(1);
  });

  it('rejects mismatched passwords without calling the API', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Owner One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'o@x.example' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'secret123' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'different' },
    });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/passwords do not match/i);
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('rejects incomplete forms without calling the API', async () => {
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/required fields/i);
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('shows the conflict message when the server reports a duplicate', async () => {
    apiOnboardBusiness.mockRejectedValue(
      new ApiHttpError(404, 'not_found', 'Email already registered'),
    );
    renderRegister();
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already in use/i);
    expect(adoptApiSession).not.toHaveBeenCalled();
  });

  it('redirects to the demo gateway in demo mode', async () => {
    vi.stubEnv('VITE_ARP_SERVICE_MODE', 'demo');
    resetServiceModeForTests();
    renderRegister();
    expect(await screen.findByText('demo gateway')).toBeInTheDocument();
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('shows a generic error for unexpected failures', async () => {
    apiOnboardBusiness.mockRejectedValue(new Error('network down'));
    renderRegister();
    fillValidForm();

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/registration failed/i);
    expect(adoptApiSession).not.toHaveBeenCalled();
  });
});
