import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui/Toast';
import { NotificationSettings } from './NotificationSettings';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock('../../../lib/api-client', () => ({
  apiRequestOrThrow: mocks.request,
}));

const PREFS = [
  { id: '1', channel: 'IN_APP', category: 'low_stock', isEnabled: true, updatedAt: '' },
  { id: '2', channel: 'EMAIL', category: 'low_stock', isEnabled: true, updatedAt: '' },
  { id: '3', channel: 'IN_APP', category: 'payment', isEnabled: false, updatedAt: '' },
  { id: '4', channel: 'EMAIL', category: 'payment', isEnabled: false, updatedAt: '' },
];

function renderSettings() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <NotificationSettings />
      </ToastProvider>
    </I18nProvider>,
  );
}

beforeEach(() => {
  mocks.request.mockReset();
  mocks.request.mockResolvedValueOnce(PREFS);
});

afterEach(cleanup);

describe('NotificationSettings', () => {
  it('renders all 6 notification categories', async () => {
    renderSettings();
    await waitFor(() => expect(screen.getByText('Low Stock Alerts')).toBeInTheDocument());
    expect(screen.getByText('Sales Summaries')).toBeInTheDocument();
    expect(screen.getByText('Subscription & Billing')).toBeInTheDocument();
    expect(screen.getByText('Employee Invitations')).toBeInTheDocument();
    expect(screen.getByText('Business Updates')).toBeInTheDocument();
    expect(screen.getByText('Payment Notifications')).toBeInTheDocument();
  });

  it('shows Save Changes button disabled when no changes made', async () => {
    renderSettings();
    const btn = await screen.findByRole('button', { name: /save changes/i });
    expect(btn).toBeDisabled();
  });

  it('enables Save Changes after toggling a channel', async () => {
    renderSettings();
    await screen.findByText('Low Stock Alerts');

    // Click the In-App checkbox for low_stock — currently checked (enabled)
    const inAppCheckboxes = screen.getAllByLabelText('In-App');
    fireEvent.click(inAppCheckboxes[0]!);

    const btn = screen.getByRole('button', { name: /save changes/i });
    expect(btn).not.toBeDisabled();
  });

  it('calls POST preferences for each changed pair on save', async () => {
    mocks.request.mockResolvedValue({});
    renderSettings();
    await screen.findByText('Low Stock Alerts');

    // Toggle In-App for low_stock off
    const inAppCheckboxes = screen.getAllByLabelText('In-App');
    fireEvent.click(inAppCheckboxes[0]!);

    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(
        '/v1/notifications/preferences',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });

  it('calls reset endpoint and reloads when Reset to Defaults is confirmed', async () => {
    vi.stubGlobal('confirm', () => true);
    mocks.request.mockResolvedValue([]);
    renderSettings();
    await screen.findByText('Low Stock Alerts');

    fireEvent.click(screen.getByRole('button', { name: /reset to defaults/i }));

    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(
        '/v1/notifications/preferences/reset',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    vi.unstubAllGlobals();
  });

  it('does not call reset endpoint when user cancels the confirm', async () => {
    vi.stubGlobal('confirm', () => false);
    renderSettings();
    await screen.findByText('Low Stock Alerts');

    const callCountBefore = mocks.request.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /reset to defaults/i }));
    expect(mocks.request.mock.calls.length).toBe(callCountBefore);

    vi.unstubAllGlobals();
  });
});
