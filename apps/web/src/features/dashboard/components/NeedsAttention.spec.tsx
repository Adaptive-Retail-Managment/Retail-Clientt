import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { NeedsAttention } from './NeedsAttention';
import type { NotificationItem } from '../../notifications/hooks/use-notifications';

function renderAttention(
  status: 'idle' | 'loading' | 'ready' | 'error',
  items: NotificationItem[] = [],
) {
  return render(
    <MemoryRouter>
      <I18nProvider>
        <NeedsAttention status={status} items={items} />
      </I18nProvider>
    </MemoryRouter>,
  );
}

const ITEM: NotificationItem = {
  id: 'n1',
  kind: 'low_stock',
  severity: 'warning',
  titleKey: 'notifications.kind.low_stock.title',
  params: { name: 'Teff 25kg' },
  href: '/app/inventory/stock',
  at: '2026-01-01T00:00:00.000Z',
  read: false,
};

afterEach(cleanup);

describe('NeedsAttention', () => {
  it('shows a calm empty state when there is nothing to act on', () => {
    renderAttention('ready', []);
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View all notifications' })).not.toBeInTheDocument();
  });

  it('renders real items with their action links, urgent first', () => {
    renderAttention('ready', [
      {
        ...ITEM,
        id: 'info',
        severity: 'info',
        titleKey: 'notifications.kind.transfer_pending.title',
        params: { id: 'TR-1' },
      },
      {
        ...ITEM,
        id: 'danger',
        severity: 'danger',
        titleKey: 'notifications.kind.out_of_stock.title',
        params: { name: 'Paracetamol' },
      },
    ]);
    const links = screen.getAllByRole('link', { name: 'Open' });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/app/inventory/stock');
    expect(screen.getByRole('link', { name: 'View all notifications' })).toHaveAttribute(
      'href',
      '/app/notifications',
    );
  });

  it('shows an honest error line when the feed fails', () => {
    renderAttention('error', []);
    expect(screen.getByText('Notifications could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(/all caught up/i)).not.toBeInTheDocument();
  });
});
