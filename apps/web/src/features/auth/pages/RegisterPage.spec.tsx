import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { RegisterPage } from './RegisterPage';
import { ApiHttpError } from '../../../lib/api-client';
import { resetServiceModeForTests } from '../../../lib/service-mode';

const mocks = vi.hoisted(() => ({
  apiOnboardBusiness: vi.fn(),
}));
const { apiOnboardBusiness } = mocks;

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiOnboardBusiness: mocks.apiOnboardBusiness };
});

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <I18nProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerificationRoute />} />
          <Route path="/app" element={<div>management workspace</div>} />
          <Route path="/demo" element={<div>demo gateway</div>} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function VerificationRoute() {
  const { search } = useLocation();
  return <div data-testid="verification-route">{search}</div>;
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
});

describe('RegisterPage', () => {
  it('submits onboarding and routes to email verification without adopting a session', async () => {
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

    const params = new URLSearchParams(
      (await screen.findByTestId('verification-route')).textContent ?? '',
    );
    expect(params.get('userId')).toBe('u1');
    expect(params.get('email')).toBe('o@x.example');
    expect(params.get('businessId')).toBe('b1');
    expect(params.get('planCode')).toBe('growth');
    expect(params.get('billingCycle')).toBe('MONTHLY');
    expect(params.get('idempotencyKey')).toMatch(/^reg-/);
  });

  it('preserves the selected plan and yearly cycle for checkout after verification', async () => {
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

    const params = new URLSearchParams(
      (await screen.findByTestId('verification-route')).textContent ?? '',
    );
    expect(params.get('planCode')).toBe('business');
    expect(params.get('billingCycle')).toBe('ANNUAL');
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
  });
});
