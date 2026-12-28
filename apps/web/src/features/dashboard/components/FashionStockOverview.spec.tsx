import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../../lib/i18n/i18n';
import type { Product } from '../../catalog/api/catalog.types';
import type { BusinessProfile } from '../api/business-context.service';
import { FashionStockOverview } from './FashionStockOverview';

const mocks = vi.hoisted(() => ({ listProducts: vi.fn(), can: vi.fn() }));
vi.mock('../../../lib/service-factories', () => ({
  getCatalogService: () => ({ listProducts: mocks.listProducts }),
}));
vi.mock('../../../app/hooks/use-permissions', () => ({
  useActivePermissions: () => ({ can: mocks.can }),
}));

const profile: BusinessProfile = {
  businessId: 'business',
  businessName: 'Fashion shop',
  industry: 'fashion',
  branchId: 'branch-a',
  branchName: 'Main',
  branches: [],
  isDemo: true,
};

const product: Product = {
  id: 'shirt',
  businessId: 'business',
  name: 'Shirt',
  sku: 'SHIRT',
  industry: 'fashion',
  productType: 'standard',
  status: 'active',
  costPrice: 10,
  sellingPrice: 20,
  currency: 'ETB',
  unit: 'piece',
  images: [],
  stockByBranch: [],
  variants: [
    {
      id: 'v1',
      sku: 'SHIRT-M-BLUE',
      name: 'M / Blue',
      status: 'active',
      attributes: { size: 'M', color: 'Blue' },
      stockByBranch: [{ branchId: 'branch-a', onHand: 4, reserved: 1 }],
    },
  ],
  createdAt: '',
  updatedAt: '',
};

function view(branchId = 'branch-a') {
  return (
    <MemoryRouter>
      <I18nProvider>
        <FashionStockOverview profile={{ ...profile, branchId }} />
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  mocks.listProducts.mockReset();
  mocks.can.mockReset().mockReturnValue(true);
});
afterEach(cleanup);

describe('FashionStockOverview', () => {
  it('includes stock from later catalog pages', async () => {
    mocks.listProducts
      .mockResolvedValueOnce({ items: [{ ...product, variants: [] }], total: 2 })
      .mockResolvedValueOnce({ items: [product], total: 2 });
    render(view());
    expect(await screen.findByText('Blue')).toBeInTheDocument();
    expect(mocks.listProducts).toHaveBeenCalledWith('business', {
      status: 'active',
      page: 2,
      pageSize: 50,
    });
  });
  it('retries a failed load and updates when the branch changes', async () => {
    mocks.listProducts.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({
      items: [product],
      total: 1,
    });
    const { rerender } = render(view());
    expect(await screen.findByText('Could not load fashion stock.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Blue')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Shirt/ })).toHaveAttribute(
      'href',
      '/app/products/shirt',
    );
    rerender(view('branch-b'));
    expect(await screen.findByText(/No variant stock balances/)).toBeInTheDocument();
    expect(screen.queryByText('Blue')).not.toBeInTheDocument();
  });

  it('does not load stock when catalog access is unavailable', () => {
    mocks.can.mockReturnValue(false);
    render(view());
    expect(screen.queryByText('Size and color stock')).not.toBeInTheDocument();
    expect(mocks.listProducts).not.toHaveBeenCalled();
  });
});
