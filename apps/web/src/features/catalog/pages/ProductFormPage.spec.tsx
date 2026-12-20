import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import { DemoDatabase } from '../../../lib/demo/idb';
import { DemoCatalogService } from '../api/demo-catalog.service';
import type { SessionState } from '../../../app/contexts/session';
import { ProductFormPage } from './ProductFormPage';

let mockSession: SessionState = { status: 'unauthenticated', user: null, memberships: [] };

vi.mock('../../../app/contexts/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../app/contexts/session')>();
  return {
    ...actual,
    useSession: () => ({
      session: mockSession,
      refreshSession: async () => {},
      signOut: () => {},
      signInDemo: () => {},
    }),
  };
});

let dbCounter = 0;

function ownerSession(businessId = 'biz-demo-grocery'): SessionState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Demo User' },
    memberships: [
      { businessId, role: 'owner', branchIds: [`${businessId.replace(/^biz-/, 'br-')}-main`] },
    ],
  };
}

function SetWorkspace({ businessId }: { businessId: string }) {
  const { setActiveBusiness, setActiveBranch } = useWorkspace();
  useEffect(() => {
    setActiveBusiness(businessId);
    setActiveBranch(`${businessId.replace(/^biz-/, 'br-')}-main`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);
  return null;
}

function renderForm(path = '/app/products/new', businessId = 'biz-demo-grocery') {
  mockSession = ownerSession(businessId);
  const service = new DemoCatalogService(
    new DemoDatabase(undefined, `arp-form-test-${++dbCounter}`),
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace businessId={businessId} />
            <Routes>
              <Route path="/app/products/new" element={<ProductFormPage service={service} />} />
              <Route
                path="/app/products/:productId/edit"
                element={<ProductFormPage service={service} />}
              />
            </Routes>
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
  return service;
}

/** Open a SearchableSelect combobox and return its input. */
function openSelect(label: string | RegExp) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  return input;
}

/** Leave the choose-a-product step via the custom-product path. */
async function enterCustomProduct() {
  fireEvent.click(await screen.findByRole('button', { name: /Create custom product/ }));
}

/** Leave the choose-a-product step by picking a template card. */
async function pickTemplate(name: RegExp | string) {
  fireEvent.click(await screen.findByRole('button', { name }));
}

afterEach(cleanup);

describe('ProductFormPage — selection-first UX', () => {
  it('populates fields from a selected product template', async () => {
    renderForm();
    await pickTemplate(/Teff \(1 kg\)/);

    await waitFor(() => {
      expect(screen.getByLabelText('Product name')).toHaveValue('Teff (1 kg)');
    });
    // Templates carry no price (no fabricated prices) — field stays empty
    // for the user to fill. SKU was auto-suggested.
    expect(screen.getByLabelText('Selling price')).toHaveValue(null);
    expect(screen.getByLabelText('SKU / product ID')).not.toHaveValue('');
    // Category hint "Grains & Staples" matches a seeded business category
    // (resolved once the async category list arrives).
    await waitFor(() => {
      expect(screen.getByLabelText('Category')).toHaveValue('Grains & Staples');
    });
  });

  it('groups template options by category hint', async () => {
    renderForm();
    // Category chips expose the seeded category groups for browsing.
    const chips = await screen.findByRole('group', { name: 'Category' });
    await waitFor(() => {
      expect(within(chips).getByRole('button', { name: /Grains & Staples/ })).toBeInTheDocument();
    });
    expect(within(chips).getByRole('button', { name: /Beverages/ })).toBeInTheDocument();
    // Template cards are rendered as selectable buttons.
    expect(await screen.findByRole('button', { name: /Teff \(1 kg\)/ })).toBeInTheDocument();
  });

  it('filters templates by search text and product type', async () => {
    renderForm();
    const search = await screen.findByLabelText('Search products…');
    fireEvent.change(search, { target: { value: 'paracetamol' } });
    expect(screen.queryByRole('button', { name: /Teff \(1 kg\)/ })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: '' } });

    // Product-type filter narrows the catalogue to matching templates.
    openSelect('Product type');
    fireEvent.change(screen.getByLabelText('Product type'), { target: { value: 'dairy' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Dairy Products' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Teff \(1 kg\)/ })).not.toBeInTheDocument();
    });
  });

  it('offers a custom-product path that resets template values', async () => {
    renderForm();
    await pickTemplate(/Teff \(1 kg\)/);
    await waitFor(() => {
      expect(screen.getByLabelText('Product name')).toHaveValue('Teff (1 kg)');
    });

    fireEvent.click(screen.getByRole('button', { name: /Choose a different product/ }));
    await enterCustomProduct();
    expect(screen.getByLabelText('Product name')).toHaveValue('');
    expect(screen.getByLabelText('Selling price')).toHaveValue(null);
  });

  it('offers searchable category, brand and unit dropdowns', async () => {
    renderForm();
    await enterCustomProduct();

    // Category: seeded business categories are selectable.
    openSelect('Category');
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'bev' } });
    const bev = await screen.findByRole('button', { name: 'Beverages' });
    fireEvent.click(bev);
    await waitFor(() => {
      expect(screen.getByLabelText('Category')).toHaveValue('Beverages');
    });

    // Brand: existing business brands listed; custom values allowed.
    openSelect('Brand');
    fireEvent.change(screen.getByLabelText('Brand'), { target: { value: 'Acme' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Use "Acme"' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Brand')).toHaveValue('Acme');
    });

    // Unit: grocery units come from shared reference data.
    openSelect('Unit');
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'kg' } });
    fireEvent.click(await screen.findByRole('button', { name: /Kilogram/ }));
    await waitFor(() => {
      expect(screen.getByLabelText('Unit')).toHaveValue('Kilogram (kg)');
    });
  });

  it('offers industry brand references and an unbranded option', async () => {
    renderForm();
    await enterCustomProduct();

    openSelect('Brand');
    // Shared reference brands for the grocery industry appear with origin.
    fireEvent.change(screen.getByLabelText('Brand'), { target: { value: 'coca' } });
    const coca = await screen.findByRole('button', { name: /Coca-Cola/ });
    fireEvent.click(coca);
    await waitFor(() => {
      expect(screen.getByLabelText('Brand')).toHaveValue('Coca-Cola — United States');
    });

    // The explicit unbranded option clears the brand.
    openSelect('Brand');
    fireEvent.click(await screen.findByRole('button', { name: /Unbranded/ }));
    await waitFor(() => {
      expect(screen.getByLabelText('Brand')).toHaveValue('');
    });
  });

  it('shows industry-specific attribute dropdowns for grocery', async () => {
    renderForm();
    await enterCustomProduct();
    // Grocery attrs load async from reference data; packaging/perishable are
    // dropdowns; weight stays text.
    await waitFor(() => {
      expect(screen.getByLabelText('Packaging')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Perishable')).toBeInTheDocument();
    expect(screen.getByLabelText('Storage')).toBeInTheDocument();
    // Pharmacy-only fields must not appear.
    expect(screen.queryByLabelText('Strength')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('SPF')).not.toBeInTheDocument();
  });

  it('creates a product without stock and offers a receive-stock action', async () => {
    const service = renderForm();
    await enterCustomProduct();
    fireEvent.change(screen.getByLabelText('Product name'), {
      target: { value: 'Test Soap' },
    });
    fireEvent.change(screen.getByLabelText('SKU / product ID'), {
      target: { value: 'TEST-SOAP-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    expect(await screen.findByText('Product created')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Receive stock' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to inventory' })).toBeInTheDocument();

    // The product exists but holds zero stock — creation never adds inventory.
    const page = await service.listProducts('biz-demo-grocery', { q: 'Test Soap' });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.stockByBranch.every((s) => s.onHand === 0)).toBe(true);
  });

  it('hydrates the form when editing an existing product', async () => {
    renderForm('/app/products/prod-g-teff-1/edit');
    await waitFor(() => {
      expect(screen.getByLabelText('Product name')).not.toHaveValue('');
    });
    expect(screen.getByLabelText('SKU / product ID')).toHaveValue('GR-TEFF-1KG');
    // Edit mode hides the template picker.
    expect(screen.queryByLabelText('Search products…')).not.toBeInTheDocument();
  });
});

describe('ProductFormPage — industry adaptation', () => {
  const cases: { businessId: string; present: string[]; absent: string[] }[] = [
    {
      businessId: 'biz-demo-grocery',
      present: ['Packaging', 'Perishable', 'Storage', 'Weight / size'],
      absent: ['Strength', 'SPF', 'Size', 'Shade'],
    },
    {
      businessId: 'biz-demo-fashion',
      present: ['Size', 'Color', 'Material', 'Target / gender', 'Clothing type'],
      absent: ['Strength', 'SPF', 'Perishable', 'Pack size'],
    },
    {
      businessId: 'biz-demo-pharmacy',
      present: ['Strength', 'Form', 'Pack size', 'Prescription'],
      absent: ['SPF', 'Shade', 'Perishable', 'Size'],
    },
    {
      businessId: 'biz-demo-cosmetics',
      present: ['Shade', 'Skin type', 'SPF', 'Volume'],
      absent: ['Strength', 'Pack size', 'Perishable', 'Material'],
    },
  ];

  it.each(cases)(
    'shows the right attribute fields for $businessId',
    async ({ businessId, present, absent }) => {
      renderForm('/app/products/new', businessId);
      // Industry resolves async from the business context — enter the
      // details step via the custom-product path, then wait for a field.
      await enterCustomProduct();
      await waitFor(() => {
        expect(screen.getByLabelText(present[0]!)).toBeInTheDocument();
      });
      for (const label of present) {
        expect(screen.getByLabelText(label)).toBeInTheDocument();
      }
      for (const label of absent) {
        expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
      }
    },
  );

  it('offers industry-specific templates and units for pharmacy', async () => {
    renderForm('/app/products/new', 'biz-demo-pharmacy');
    expect(await screen.findByRole('button', { name: /Paracetamol 500mg/ })).toBeInTheDocument();
    cleanup();

    renderForm('/app/products/new', 'biz-demo-pharmacy');
    await enterCustomProduct();
    openSelect('Unit');
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'strip' } });
    expect(await screen.findByRole('button', { name: /Strip/ })).toBeInTheDocument();
  });

  it.each([
    {
      businessId: 'biz-demo-grocery',
      present: ['Grains & Cereals', 'Fresh Produce', 'Beverages'],
      absent: ['Tablets', 'Footwear', 'Lip Products'],
    },
    {
      businessId: 'biz-demo-pharmacy',
      present: ['Tablets', 'Over-the-Counter Medicines', 'Vitamins & Supplements'],
      absent: ['Grains & Cereals', 'Dresses & Skirts', 'Skincare'],
    },
    {
      businessId: 'biz-demo-fashion',
      present: ['Footwear', "Men's Clothing", 'Jewelry'],
      absent: ['Tablets', 'Grains & Cereals', 'Fragrances & Perfumes'],
    },
    {
      businessId: 'biz-demo-cosmetics',
      present: ['Skincare', 'Fragrances & Perfumes', 'Sunscreen'],
      absent: ['Tablets', 'Footwear', 'Grains & Cereals'],
    },
  ])(
    'shows only $businessId product types in the type dropdown',
    async ({ businessId, present, absent }) => {
      renderForm('/app/products/new', businessId);
      openSelect('Product type');
      for (const label of present) {
        expect(await screen.findByRole('button', { name: label })).toBeInTheDocument();
      }
      for (const label of absent) {
        expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
      }
      cleanup();
    },
  );

  it('template selection fills the industry product type', async () => {
    renderForm('/app/products/new', 'biz-demo-grocery');
    await pickTemplate(/Teff \(1 kg\)/);
    await waitFor(() => {
      expect(screen.getByLabelText('Product type')).toHaveValue('Grains & Cereals');
    });
  });
});
