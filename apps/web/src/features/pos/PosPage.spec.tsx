import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../../lib/i18n/i18n';
import { SessionProvider } from '../../app/contexts/session';
import { WorkspaceProvider } from '../../app/contexts/workspace';
import { PosPage } from './PosPage';
import { MockPosService } from './api/pos.service';

function renderPos() {
  return render(
    <I18nProvider>
      <SessionProvider>
        <WorkspaceProvider>
          <PosPage service={new MockPosService()} />
        </WorkspaceProvider>
      </SessionProvider>
    </I18nProvider>,
  );
}

function cartRegion() {
  return screen.getByRole('complementary', { name: 'Cart' });
}

afterEach(cleanup);

describe('PosPage', () => {
  it('renders the product grid and empty cart', async () => {
    renderPos();
    expect(await screen.findByText('Teff 1kg')).toBeInTheDocument();
    expect(screen.getByText('Cart is empty — tap a product to add it.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Charge/ })).toBeDisabled();
  });

  it('adds products to the cart and updates totals', async () => {
    renderPos();
    fireEvent.click(await screen.findByRole('button', { name: /Teff 1kg/ }));
    fireEvent.click(screen.getByRole('button', { name: /Fresh Milk 1L/ }));

    const cart = cartRegion();
    expect(within(cart).getByText('2')).toBeInTheDocument(); // item count badge
    // Teff 85 + Milk 95 = 180 subtotal; +15% tax = 27; total 207
    expect(within(cart).getByText('ETB 180.00')).toBeInTheDocument();
    expect(within(cart).getByText('ETB 207.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Charge ETB 207\.00/ })).toBeEnabled();
  });

  it('adjusts quantities and removes lines', async () => {
    renderPos();
    fireEvent.click(await screen.findByRole('button', { name: /Teff 1kg/ }));
    fireEvent.click(screen.getByRole('button', { name: /Teff 1kg/ }));

    const cart = cartRegion();
    fireEvent.click(within(cart).getByLabelText('Decrease quantity'));
    expect(within(cart).getByText('ETB 97.75')).toBeInTheDocument(); // 85 + 15% tax

    fireEvent.click(within(cart).getByLabelText('Decrease quantity'));
    expect(screen.getByText('Cart is empty — tap a product to add it.')).toBeInTheDocument();
  });

  it('filters products by search', async () => {
    renderPos();
    await screen.findByText('Teff 1kg');
    fireEvent.change(screen.getByLabelText('Search products or SKU…'), {
      target: { value: 'milk' },
    });
    expect(screen.getByText('Fresh Milk 1L')).toBeInTheDocument();
    expect(screen.queryByText('Teff 1kg')).not.toBeInTheDocument();
  });

  it('shows the offline indicator state', async () => {
    renderPos();
    await screen.findByText('Teff 1kg');
    // jsdom navigator.onLine defaults to true.
    expect(screen.getByText('Online')).toBeInTheDocument();
  });
});
