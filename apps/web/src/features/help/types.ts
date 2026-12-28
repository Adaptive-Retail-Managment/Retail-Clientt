import type { IndustryId } from '../onboarding/api/onboarding.service';

/**
 * Roles represented in the help system.
 * SELLER is intentionally excluded — sellers are physical workers without a
 * digital login and are only described inside Employee documentation.
 */
export type HelpRole = 'platform_owner' | 'owner' | 'manager' | 'cashier' | 'guest';

export type TourId =
  | 'registration'
  | 'business-setup'
  | 'business-branches'
  | 'products-add-import'
  | 'products-categories-attrs'
  | 'inventory-stock'
  | 'suppliers-purchasing'
  | 'pos-sales'
  | 'register-session'
  | 'employees'
  | 'salaries-expenses'
  | 'reports'
  | 'ai-insights'
  | 'subscription';

export type HelpCategory =
  | 'getting-started'
  | 'catalog'
  | 'inventory'
  | 'purchasing'
  | 'pos'
  | 'team'
  | 'finance'
  | 'ai'
  | 'subscription'
  | 'platform'
  | 'troubleshooting';

export type ChecklistItemId =
  | 'business'
  | 'branch'
  | 'product'
  | 'import'
  | 'inventory'
  | 'supplier'
  | 'purchase'
  | 'sale'
  | 'reports'
  | 'employees';

export interface TourStepDef {
  id: string;
  /** Route to navigate to before highlighting the target element. */
  route?: string;
  /** Stable selector (prefer `[data-tour="..."]`). Missing elements fall back gracefully. */
  target?: string;
  /** i18n key for the step title. */
  titleKey: string;
  /** i18n key for the step explanation. */
  bodyKey: string;
  /** Optional industry-specific extra note i18n keys. */
  industryNoteKeys?: Partial<Record<IndustryId, string>>;
  /** Optional tip shown in a subtle callout inside the step card. */
  tipKey?: string;
  /** Preferred popover placement relative to the highlighted target. */
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'center';
}

export interface TourDef {
  id: TourId;
  category: HelpCategory;
  titleKey: string;
  descriptionKey: string;
  /** Roles allowed to start/see this tour. */
  roles: readonly HelpRole[];
  /** Optional permission gate (any-of). Checked against active membership. */
  requiredAnyPermissions?: readonly string[];
  /** Optional plan feature gate (any-of, demo mode UX parity). */
  planFeatures?: readonly string[];
  startRoute: string;
  estimatedMinutes: number;
  steps: readonly TourStepDef[];
}

export interface ContextualHelpDef {
  id: string;
  titleKey: string;
  summaryKey: string;
  /** For form fields: what it means. */
  meaningKey?: string;
  /** For form fields: why it is needed. */
  whyNeededKey?: string;
  /** Whether the field is required in the form. */
  required?: boolean;
  /** Example of a valid value. */
  exampleKey?: string;
  /** What happens after submitting this field/form. */
  afterSubmitKey?: string;
  /** Industry-specific guidance keyed by IndustryId. */
  industryTipKeys?: Partial<Record<IndustryId, string>>;
  /** Optional related Help Center article id. */
  articleId?: string;
}

export interface HelpArticleDef {
  id: string;
  category: HelpCategory;
  titleKey: string;
  summaryKey: string;
  bodyKey: string;
  tags: readonly string[];
  roles: readonly HelpRole[];
  industryTipKeys?: Partial<Record<IndustryId, string>>;
  /** Optional direct navigation link to the relevant app page. */
  route?: string;
  routeLabelKey?: string;
  /** Optional connected guided walkthrough. */
  tourId?: TourId;
  featured?: boolean;
}

export interface HelpFaqDef {
  id: string;
  category: HelpCategory;
  questionKey: string;
  answerKey: string;
  roles: readonly HelpRole[];
}

export interface HelpStorageState {
  completedTours: TourId[];
  skippedTours: TourId[];
  tourProgress: Partial<Record<TourId, number>>;
  checklistDismissed: boolean;
  checklistVisited: {
    reports?: boolean;
    importSkipped?: boolean;
  };
  viewedArticles: string[];
}

export const EMPTY_HELP_STORAGE: HelpStorageState = {
  completedTours: [],
  skippedTours: [],
  tourProgress: {},
  checklistDismissed: false,
  checklistVisited: {},
  viewedArticles: [],
};

export type ChecklistItemStatus = 'done' | 'pending' | 'unavailable';

export interface GettingStartedItem {
  id: ChecklistItemId;
  status: ChecklistItemStatus;
  href: string;
  tourId: TourId;
  labelKey: string;
  hintKey: string;
  /** True for optional items like import products / employees. */
  optional?: boolean;
  /** If unavailable in API mode because adapter is not live yet. */
  noteKey?: string;
}
