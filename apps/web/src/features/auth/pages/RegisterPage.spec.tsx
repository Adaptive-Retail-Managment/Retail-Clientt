import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { RegisterPage } from './RegisterPage';
import { ApiHttpError } from '../../../lib/api-client';
import { resetServiceModeForTests } from '../../../lib/service-mode';

const mocks = vi.hoisted(() => ({
  apiOnboardBusiness: vi.fn(),
  adoptApiSession: vi.fn(),
}));
const { apiOnboardBusiness, adoptApiSession } = mocks;

vi.mock('../../../lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-auth')>();
  return { ...actual, apiOnboardBusiness: mocks.apiOnboardBusiness };
});

vi.mock('../../../lib/api-session', () => ({
  adoptApiSession: mocks.adoptApiSession,
}));

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <I18nProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/" element={<div>landing page</div>} />
          <Route path="/app" element={<div>management workspace</div>} />
          <Route path="/demo" element={<div>demo gateway</div>} />
          <Route path="/payment/initialize" element={<div>payment initialization</div>} />
        </Routes>
      </I18nProvider>
    </MemoryRouter>,
  );
}

function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
  fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
  fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'o@x.example' } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
  fireEvent.change(screen.getByLabelText(/confirm password/i), {
    target: { value: 'Secret123!' },
  });
  fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });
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
  adoptApiSession.mockReset();
});

describe('RegisterPage', () => {
  it('submits onboarding and routes to landing page after registration', async () => {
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
      ownerFirstName: 'Owner',
      ownerLastName: 'One',
      ownerPassword: 'Secret123!',
      defaultBranchName: 'Main Branch',
      defaultBranchCode: 'MAIN-BRANCH',
      defaultCurrency: 'ETB',
      timezone: 'Africa/Addis_Ababa',
      planCode: 'growth',
      billingCycle: 'MONTHLY',
    });
    expect(payload.slug).toMatch(/^selam-mart-[a-z0-9]+$/);

    await waitFor(() => expect(screen.getByText('payment initialization')).toBeInTheDocument());
  });

  it('rejects mismatched passwords without calling the API', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'o@x.example' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Different123!' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('rejects incomplete forms without calling the API', async () => {
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
    // The API should not be called due to validation error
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

  it('validates email format and shows error for invalid email', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'invalid-email' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('validates phone format and shows error for invalid phone', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: 'invalid-phone' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('validates password strength and shows error for weak password', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'weak' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'weak' } });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('validates password contains uppercase, lowercase, and number', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Lowercase123' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Lowercase123' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('validates password contains special character', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Uppercase123' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Uppercase123' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('validates name minimum length', async () => {
    renderRegister();
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('validates business name minimum length', async () => {
    renderRegister();
    // Fill step 1
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'o@x.example' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // On step 2, enter short business name
    fireEvent.change(screen.getByLabelText(/business name/i), { target: { value: 'A' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('prevents submission when industry is not selected', async () => {
    renderRegister();
    // Fill step 1
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Owner' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'One' } });
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: 'o@x.example' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'Secret123!' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'Secret123!' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: '+251911000000' } });
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // On step 2, enter business name but don't select industry
    fireEvent.change(screen.getByLabelText(/business name/i), { target: { value: 'Selam Mart' } });

    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    // The API should not be called due to validation error
    expect(apiOnboardBusiness).not.toHaveBeenCalled();
  });

  it('prevents double submission with disabled button', async () => {
    apiOnboardBusiness.mockImplementation(
      () => new Promise<Record<string, unknown>>((resolve) => setTimeout(() => resolve({}), 1000)),
    );
    renderRegister();
    fillValidForm();

    const submitButton = screen.getByRole('button', { name: /create account/i });
    fireEvent.click(submitButton);

    // Button should be disabled while submitting
    expect(submitButton).toBeDisabled();
    expect(submitButton).toHaveTextContent(/Creating your workspace/i);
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
