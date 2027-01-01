import type { IndustryId } from '../onboarding/api/onboarding.service';

/**
 * Roles represented in the help system.
 * SELLER is intentionally excluded — sellers are physical workers without a
 * digital login and are only described inside Employee documentation.
 */
export type HelpRole = 'platform_owner' | 'owner' | 'manager' | 'cashier' | 'guest';

/**
 * Interactive walkthrough ids. Walkthroughs are short, task-focused tours
 * that highlight real UI controls — they never submit business transactions.
 */
export type TourId =
  // Getting started
  | 'registration'
  | 'getting-started'
  | 'switch-business-branch'
  // Products & inventory
  | 'add-product'
  | 'add-category'
  | 'import-products'
  | 'product-variants'
  | 'view-edit-products'
  // Stock operations
  | 'receive-stock'
  | 'opening-stock'
  | 'transfer-stock'
  | 'adjust-stock'
  | 'stock-count'
  | 'stock-movements'
  // Money management
  | 'record-expense'
  | 'upload-expense-receipt'
  | 'supplier-payment'
  | 'partial-payment'
  | 'cash-movement'
  // People & branch management
  | 'add-employee'
  | 'add-branch'
  | 'invite-manager'
  | 'invite-cashier'
  | 'assign-branch-access'
  // POS & sales
  | 'pos-open'
  | 'pos-search-cart'
  | 'pos-checkout'
  | 'pos-receipt'
  | 'pos-offline-sync'
  // Reports & intelligence
  | 'reports-overview'
  | 'reports-sales'
  | 'reports-inventory'
  | 'reports-financial'
  | 'ai-insights'
  | 'ai-forecast'
  // Subscription
  | 'subscription';

/** Walkthrough grouping shown on the Help Center landing page. */
export type WalkthroughGroup =
  | 'getting-started'
  | 'products'
  | 'stock'
  | 'money'
  | 'people'
  | 'pos'
  | 'reports'
  | 'subscription';

export type HelpCategory =
  | 'getting-started'
  | 'catalog'
  | 'inventory'
  | 'purchasing'
  | 'pos'
  | 'team'
  | 'finance'
  | 'reports'
  | 'ai'
  | 'subscription'
  | 'settings'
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
  /**
   * When true the step keeps polling for the target until it appears
   * (used after "click this button" instructions that open a dialog).
   * Without it a missing target degrades to a centered card after a short
   * timeout so the tour never gets stuck.
   */
  waitForTarget?: boolean;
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
  /** Grouping used by the Walkthroughs section of the Help Center. */
  group: WalkthroughGroup;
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
  /** Optional related Help Center content id (tutorial / faq / troubleshoot). */
  contentId?: string;
}

/** One numbered step inside a tutorial. */
export interface TutorialStepDef {
  titleKey: string;
  bodyKey: string;
}

/** Cross-links between help content pieces. */
export interface HelpContentLink {
  tutorialId?: string;
  tourId?: TourId;
  faqId?: string;
  troubleshootId?: string;
}

/**
 * Detailed learning guide (Tutorials section). Explains how a feature works
 * without requiring the user to perform it — the linked walkthrough covers
 * the hands-on version.
 */
export interface HelpTutorialDef {
  id: string;
  /** Module the tutorial belongs to (drives grouping + filtering). */
  module: HelpCategory;
  titleKey: string;
  summaryKey: string;
  introKey: string;
  /** What the feature does. */
  whatKey: string;
  /** When to use it. */
  whenKey: string;
  /** Short prerequisite statements (rendered as a bullet list). */
  prerequisiteKeys: readonly string[];
  /** Numbered step-by-step instructions. */
  steps: readonly TutorialStepDef[];
  /** Optional practical example (industry-flavoured where relevant). */
  exampleKey?: string;
  industryTipKeys?: Partial<Record<IndustryId, string>>;
  /** Important notes — extra things the user must know. */
  noteKeys?: readonly string[];
  /** Common mistakes to avoid. */
  mistakeKeys?: readonly string[];
  /** Related tutorial ids (rendered as links). */
  relatedTutorialIds?: readonly string[];
  /** Optional connected guided walkthrough. */
  tourId?: TourId;
  /** Optional real application screenshots (paths under /help/). */
  images?: readonly string[];
  /** Optional direct navigation link to the relevant app page. */
  route?: string;
  routeLabelKey?: string;
  roles: readonly HelpRole[];
  featured?: boolean;
}

/**
 * Structured troubleshooting entry (Troubleshooting section):
 * problem → possible causes → resolution steps → escalation → related help.
 */
export interface HelpTroubleshootDef {
  id: string;
  category: HelpCategory;
  titleKey: string;
  /** The problem as the user experiences it. */
  problemKey: string;
  /** Possible causes (bullet list). */
  causeKeys: readonly string[];
  /** Resolution steps (ordered list). */
  resolutionKeys: readonly string[];
  /** What to do when the issue continues. */
  escalateKey: string;
  roles: readonly HelpRole[];
  related?: HelpContentLink;
}

export interface HelpFaqDef {
  id: string;
  category: HelpCategory;
  questionKey: string;
  answerKey: string;
  roles: readonly HelpRole[];
  /** Optional links to related tutorial / walkthrough / troubleshooting. */
  related?: HelpContentLink;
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
