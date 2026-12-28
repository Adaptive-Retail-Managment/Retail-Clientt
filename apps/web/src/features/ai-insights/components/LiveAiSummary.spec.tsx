import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../../lib/i18n/i18n';
import { LiveAiSummary } from './LiveAiSummary';

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../../../app/contexts/workspace', () => ({
  useWorkspace: () => ({ workspace: { activeBusinessId: 'business', activeBranchId: 'branch' } }),
}));
vi.mock('../../../app/hooks/use-permissions', () => ({
  useActivePermissions: () => ({ can: () => true }),
}));
vi.mock('../../../lib/api-client', () => ({ apiRequestOrThrow: mocks.request }));

beforeEach(() => {
  mocks.request.mockReset();
  mocks.request.mockResolvedValueOnce({
    salesSummary: { totalSales: 3, totalRevenue: 120, uniqueProducts: 2, currency: 'ETB' },
    topProducts: [],
  });
});
afterEach(cleanup);

describe('LiveAiSummary', () => {
  it('generates a summary only after the user requests it', async () => {
    mocks.request.mockResolvedValueOnce({ text: 'Three sales were completed.' });
    render(
      <I18nProvider>
        <LiveAiSummary />
      </I18nProvider>,
    );
    const button = await screen.findByRole('button', { name: 'Generate summary' });
    expect(mocks.request).toHaveBeenCalledTimes(1);
    fireEvent.click(button);
    expect(await screen.findByText('Three sales were completed.')).toBeInTheDocument();
    expect(mocks.request).toHaveBeenLastCalledWith(
      '/api/v1/businesses/business/ai/insights/ai-summary',
      { method: 'POST', body: { branchId: 'branch' } },
    );
  });
});
