import type { ComponentType } from 'react';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type { BusinessProfile } from '../api/business-context.service';
import { PharmacyExpiryOverview } from './PharmacyExpiryOverview';
import { GroceryStockOverview } from './GroceryStockOverview';
import { CosmeticsStockOverview } from './CosmeticsStockOverview';
import { FashionStockOverview } from './FashionStockOverview';

/** Industry-specific widgets receive the selected business and branch. */
export type IndustryWidget = ComponentType<{ profile: BusinessProfile }>;

export const INDUSTRY_WIDGETS: Record<IndustryId, IndustryWidget[]> = {
  grocery: [GroceryStockOverview],
  fashion: [FashionStockOverview],
  pharmacy: [PharmacyExpiryOverview],
  cosmetics: [CosmeticsStockOverview],
};
