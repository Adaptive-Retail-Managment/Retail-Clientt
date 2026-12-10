import { useEffect, useState } from 'react';
import { defaultBusinessContextService } from '../../dashboard/api/mock-business-context.service';
import { getCatalogService } from '../../../lib/service-factories';
import { createPurchasingService } from '../../../lib/service-factories';
import type { ReportsActor } from '../api/demo-reports.service';
import type { InventoryActor } from '../../inventory/api/demo-inventory.service';

export interface FilterOption {
  id: string;
  label: string;
}

export interface ReportFilterOptions {
  branches: FilterOption[];
  categories: FilterOption[];
  products: FilterOption[];
  suppliers: FilterOption[];
  loading: boolean;
}

/**
 * Loads the small lookup sets the report filter bars need. Read-only; all
 * sources are existing services (business context, catalog, purchasing).
 */
export function useReportFilterOptions(
  businessId: string | null,
  actor: InventoryActor | null,
): ReportFilterOptions {
  const [state, setState] = useState<ReportFilterOptions>({
    branches: [],
    categories: [],
    products: [],
    suppliers: [],
    loading: true,
  });

  useEffect(() => {
    if (!businessId) {
      setState({ branches: [], categories: [], products: [], suppliers: [], loading: false });
      return;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));

    const catalog = getCatalogService();
    const purchasingActor: ReportsActor = actor ?? {
      userId: 'anonymous',
      displayName: 'Anonymous',
      permissions: [],
      branchIds: [],
    };
    const purchasing = createPurchasingService(purchasingActor);

    Promise.allSettled([
      defaultBusinessContextService.getContext(businessId),
      catalog.listCategories(businessId),
      catalog.listProducts(businessId, { status: 'all', pageSize: 50 }),
      purchasing.listSuppliers(businessId, { pageSize: 50 }),
    ]).then(([ctx, cats, prods, sups]) => {
      if (cancelled) return;
      setState({
        branches:
          ctx.status === 'fulfilled'
            ? ctx.value.branches.map((b) => ({ id: b.branchId, label: b.branchName }))
            : [],
        categories:
          cats.status === 'fulfilled' ? cats.value.map((c) => ({ id: c.id, label: c.name })) : [],
        products:
          prods.status === 'fulfilled'
            ? prods.value.items.map((p) => ({ id: p.id, label: p.name }))
            : [],
        suppliers:
          sups.status === 'fulfilled'
            ? sups.value.items.map((s) => ({ id: s.id, label: s.name }))
            : [],
        loading: false,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, actor]);

  return state;
}
