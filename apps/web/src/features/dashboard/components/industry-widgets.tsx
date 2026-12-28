import type { ComponentType } from 'react';
import type { IndustryId } from '../../onboarding/api/onboarding.service';
import type { BusinessProfile } from '../api/business-context.service';
import { FashionStockOverview } from './FashionStockOverview';

/** Industry-specific widgets receive the selected business and branch. */
export type IndustryWidget = ComponentType<{ profile: BusinessProfile }>;

const EMPTY: IndustryWidget[] = [];

export const INDUSTRY_WIDGETS: Record<IndustryId, IndustryWidget[]> = {
  grocery: EMPTY,
  fashion: [FashionStockOverview],
  pharmacy: EMPTY,
  cosmetics: EMPTY,
};
