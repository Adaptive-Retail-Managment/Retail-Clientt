import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { ToastProvider } from '../../../components/ui';
import { WorkspaceProvider, useWorkspace } from '../../../app/contexts/workspace';
import type { AppRole, SessionState } from '../../../app/contexts/session';
import type { ImportParseResult, ImportValidateResult } from '../api/product-import';
import { ProductImportPage } from './ProductImportPage';

let mockSession: SessionState = { status: 'unauthenticated', user: null, memberships: [] };
let mockMode = 'api';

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

vi.mock('../../../lib/service-mode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/service-mode')>();
  return { ...actual, getServiceMode: () => mockMode };
});

const parseMock = vi.fn();
const validateMock = vi.fn();
const executeMock = vi.fn();
const stockMock = vi.fn();
const templateMock = vi.fn();

vi.mock('../api/product-import', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/product-import')>();
  return {
    ...actual,
    parseImportFile: (...a: unknown[]) => parseMock(...a),
    validateImport: (...a: unknown[]) => validateMock(...a),
    executeImport: (...a: unknown[]) => executeMock(...a),
    postOpeningStock: (...a: unknown[]) => stockMock(...a),
    downloadImportTemplate: (...a: unknown[]) => templateMock(...a),
  };
});

vi.mock('../../../lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/api-client')>();
  return { ...actual, apiRequestOrThrow: vi.fn(async () => []) };
});

function authenticated(role: AppRole): SessionState {
  return {
    status: 'authenticated',
    user: { id: 'u1', displayName: 'Import User' },
    memberships: [{ businessId: 'biz-api-1', role, branchIds: ['br-1'] }],
  };
}

function SetWorkspace() {
  const { setActiveBusiness, setActiveBranch } = useWorkspace();
  useEffect(() => {
    setActiveBusiness('biz-api-1');
    setActiveBranch('br-1');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function renderPage(role: AppRole = 'owner') {
  mockSession = authenticated(role);
  return render(
    <MemoryRouter initialEntries={['/app/products/import']}>
      <I18nProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <SetWorkspace />
            <Routes>
              <Route path="/app/products/import" element={<ProductImportPage />} />
            </Routes>
          </WorkspaceProvider>
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  );
}

const PARSED: ImportParseResult = {
  format: 'csv',
  fileName: 'products.csv',
  sheetName: 'Sheet1',
  sheets: [{ name: 'Sheet1', index: 0, rowCount: 2 }],
  columns: ['Product Name', 'SKU', 'Selling Price'],
  rows: [
    ['Rice', 'R-1', '150'],
    ['Oil', 'O-1', '300'],
  ],
  industry: 'GROCERY',
  suggestions: [
    {
      index: 0,
      header: 'Product Name',
      samples: ['Rice'],
      suggestion: { field: 'name', confidence: 'high', reason: 'synonym' },
    },
    {
      index: 1,
      header: 'SKU',
      samples: ['R-1'],
      suggestion: { field: 'sku', confidence: 'high', reason: 'synonym' },
    },
    {
      index: 2,
      header: 'Selling Price',
      samples: ['150'],
      suggestion: { field: 'sellingPrice', confidence: 'high', reason: 'synonym' },
    },
  ],
  mappingOptions: [
    { field: 'name', label: 'Product name' },
    { field: 'sku', label: 'SKU' },
    { field: 'sellingPrice', label: 'Selling price' },
    { field: 'ignore', label: 'Ignore column' },
  ],
};

const VALIDATION: ImportValidateResult = {
  industry: 'GROCERY',
  summary: {
    totalRows: 2,
    valid: 2,
    warnings: 0,
    errors: 0,
    duplicates: 0,
    excluded: 0,
    variantRows: 0,
  },
  rows: [
    {
      rowNumber: 1,
      status: 'valid',
      name: 'Rice',
      sku: 'R-1',
      productTypeKey: 'grains-cereals',
      sellingPrice: 150,
      issues: [],
      product: { name: 'Rice', sku: 'R-1', sellingPrice: 150 },
    },
    {
      rowNumber: 2,
      status: 'warning',
      name: 'Oil',
      sku: 'O-1',
      productTypeKey: 'cooking-oils',
      sellingPrice: 300,
      issues: [{ code: 'unknown_brand', message: 'Brand not found' }],
      product: { name: 'Oil', sku: 'O-1', sellingPrice: 300 },
    },
  ],
  groups: [],
};

function uploadFile() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['a,b\n1,2'], 'products.csv', { type: 'text/csv' });
  fireEvent.change(input, { target: { files: [file] } });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mockMode = 'api';
});

describe('ProductImportPage', () => {
  it('shows the API-mode notice in demo mode', () => {
    mockMode = 'demo';
    renderPage('owner');
    expect(screen.getByText('Import is available in API mode')).toBeInTheDocument();
  });

  it('denies users without catalog.manage', () => {
    renderPage('cashier');
    expect(screen.getByText('No permission')).toBeInTheDocument();
  });

  it('walks the full wizard: upload → mapping → validation → preview → done', async () => {
    parseMock.mockResolvedValue(PARSED);
    validateMock.mockResolvedValue(VALIDATION);
    executeMock.mockResolvedValue({
      summary: { totalRows: 2, created: 2, skipped: 0, failed: 0 },
      results: [
        { rowNumber: 1, status: 'created', productId: 'p1', sku: 'R-1' },
        { rowNumber: 2, status: 'created', productId: 'p2', sku: 'O-1' },
      ],
    });
    renderPage('owner');

    // Stage 1 — upload.
    expect(screen.getByText('Drop your spreadsheet here')).toBeInTheDocument();
    uploadFile();

    // Stage 2 — mapping with server suggestions preselected.
    expect(await screen.findByText('Map columns to product fields')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Product name')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Validate rows' }));

    // Stage 3 — validation summary.
    expect(await screen.findByText('Validation results')).toBeInTheDocument();
    expect(screen.getByText('Variant groups')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review rows' }));

    // Stage 4 — preview rows with statuses.
    expect(await screen.findByText('Rice')).toBeInTheDocument();
    expect(screen.getByText('O-1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Import 2 products/ }));

    // Stage 5 — done summary.
    expect(await screen.findByText('Import complete')).toBeInTheDocument();
    expect(screen.getByText('2 product(s) imported.')).toBeInTheDocument();
    expect(executeMock).toHaveBeenCalledTimes(1);
    const execPayload = executeMock.mock.calls[0]![1] as { idempotencyKey?: string };
    expect(execPayload.idempotencyKey).toBeTruthy();
  });

  it('blocks confirmation while errors exist', async () => {
    parseMock.mockResolvedValue(PARSED);
    validateMock.mockResolvedValue({
      ...VALIDATION,
      summary: { ...VALIDATION.summary, valid: 1, errors: 1 },
      rows: [VALIDATION.rows[0]!, { ...VALIDATION.rows[1]!, status: 'error' as const }],
    });
    renderPage('owner');
    uploadFile();
    await screen.findByText('Map columns to product fields');
    fireEvent.click(screen.getByRole('button', { name: 'Validate rows' }));
    await screen.findByText('Validation results');
    fireEvent.click(screen.getByRole('button', { name: 'Review rows' }));
    const confirm = await screen.findByRole('button', { name: /Import 1 products/ });
    expect(confirm).toBeDisabled();
  });

  it('surfaces parse failures without advancing', async () => {
    parseMock.mockRejectedValue(new Error('The .xlsx file is corrupted'));
    renderPage('owner');
    uploadFile();
    expect(await screen.findByText('The .xlsx file is corrupted')).toBeInTheDocument();
    expect(screen.queryByText('Map columns to product fields')).not.toBeInTheDocument();
    await waitFor(() => expect(parseMock).toHaveBeenCalledTimes(1));
  });
});
