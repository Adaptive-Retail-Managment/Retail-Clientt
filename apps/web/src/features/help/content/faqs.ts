import type { HelpFaqDef } from '../types';

/**
 * Frequently asked questions, grouped by module category. Answers describe
 * actual application behaviour; `related` links point at the matching
 * tutorial, walkthrough or troubleshooting entry.
 */
export const HELP_FAQS: readonly HelpFaqDef[] = [
  // ── Getting Started ────────────────────────────────────────────────
  {
    id: 'faq.gs.checklist',
    category: 'getting-started',
    questionKey: 'help.faq.gsChecklist.q',
    answerKey: 'help.faq.gsChecklist.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tutorialId: 'tut-dashboard', tourId: 'getting-started' },
  },
  {
    id: 'faq.gs.switching',
    category: 'getting-started',
    questionKey: 'help.faq.gsSwitching.q',
    answerKey: 'help.faq.gsSwitching.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tourId: 'switch-business-branch' },
  },
  {
    id: 'faq.gs.roles',
    category: 'getting-started',
    questionKey: 'help.faq.gsRoles.q',
    answerKey: 'help.faq.gsRoles.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tutorialId: 'tut-roles' },
  },
  {
    id: 'faq.gs.language',
    category: 'getting-started',
    questionKey: 'help.faq.gsLanguage.q',
    answerKey: 'help.faq.gsLanguage.a',
    roles: ['platform_owner', 'owner', 'manager', 'cashier'],
  },

  // ── Products & Inventory ───────────────────────────────────────────
  {
    id: 'faq.cat.stock',
    category: 'catalog',
    questionKey: 'help.faq.catStock.q',
    answerKey: 'help.faq.catStock.a',
    roles: ['owner', 'manager'],
    related: { tutorialId: 'tut-products', troubleshootId: 'ts.product-errors' },
  },
  {
    id: 'faq.cat.variants',
    category: 'catalog',
    questionKey: 'help.faq.catVariants.q',
    answerKey: 'help.faq.catVariants.a',
    roles: ['owner', 'manager'],
    related: { tutorialId: 'tut-variants', tourId: 'product-variants' },
  },
  {
    id: 'faq.cat.import',
    category: 'catalog',
    questionKey: 'help.faq.catImport.q',
    answerKey: 'help.faq.catImport.a',
    roles: ['owner'],
    related: {
      tutorialId: 'tut-import',
      tourId: 'import-products',
      troubleshootId: 'ts.import-errors',
    },
  },
  {
    id: 'faq.cat.edit',
    category: 'catalog',
    questionKey: 'help.faq.catEdit.q',
    answerKey: 'help.faq.catEdit.a',
    roles: ['owner', 'manager'],
    related: { tourId: 'view-edit-products' },
  },

  // ── Stock Operations ───────────────────────────────────────────────
  {
    id: 'faq.inv.receiveAdjust',
    category: 'inventory',
    questionKey: 'help.faq.invReceiveAdjust.q',
    answerKey: 'help.faq.invReceiveAdjust.a',
    roles: ['owner', 'manager'],
    related: { tutorialId: 'tut-receiving', tourId: 'receive-stock' },
  },
  {
    id: 'faq.inv.transfer',
    category: 'inventory',
    questionKey: 'help.faq.invTransfer.q',
    answerKey: 'help.faq.invTransfer.a',
    roles: ['owner', 'manager'],
    related: {
      tutorialId: 'tut-transfers',
      tourId: 'transfer-stock',
      troubleshootId: 'ts.transfer-errors',
    },
  },
  {
    id: 'faq.inv.count',
    category: 'inventory',
    questionKey: 'help.faq.invCount.q',
    answerKey: 'help.faq.invCount.a',
    roles: ['owner', 'manager'],
    related: { tutorialId: 'tut-counts', tourId: 'stock-count' },
  },
  {
    id: 'faq.inv.stockout',
    category: 'inventory',
    questionKey: 'help.faq.invStockout.q',
    answerKey: 'help.faq.invStockout.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { troubleshootId: 'ts.insufficient-stock' },
  },

  // ── Money Management ───────────────────────────────────────────────
  {
    id: 'faq.money.partial',
    category: 'finance',
    questionKey: 'help.faq.moneyPartial.q',
    answerKey: 'help.faq.moneyPartial.a',
    roles: ['owner'],
    related: { tutorialId: 'tut-suppliers', tourId: 'partial-payment' },
  },
  {
    id: 'faq.money.receipt',
    category: 'finance',
    questionKey: 'help.faq.moneyReceipt.q',
    answerKey: 'help.faq.moneyReceipt.a',
    roles: ['owner'],
    related: { tourId: 'upload-expense-receipt', troubleshootId: 'ts.receipt-upload' },
  },
  {
    id: 'faq.money.balance',
    category: 'finance',
    questionKey: 'help.faq.moneyBalance.q',
    answerKey: 'help.faq.moneyBalance.a',
    roles: ['owner'],
    related: { tutorialId: 'tut-suppliers' },
  },
  {
    id: 'faq.money.cash',
    category: 'finance',
    questionKey: 'help.faq.moneyCash.q',
    answerKey: 'help.faq.moneyCash.a',
    roles: ['owner'],
    related: { tourId: 'cash-movement' },
  },

  // ── People & Branch ────────────────────────────────────────────────
  {
    id: 'faq.team.sellerAccount',
    category: 'team',
    questionKey: 'help.faq.teamSellerAccount.q',
    answerKey: 'help.faq.teamSellerAccount.a',
    roles: ['owner', 'manager'],
    related: { tutorialId: 'tut-employees' },
  },
  {
    id: 'faq.team.roles',
    category: 'team',
    questionKey: 'help.faq.teamRoles.q',
    answerKey: 'help.faq.teamRoles.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tutorialId: 'tut-roles' },
  },
  {
    id: 'faq.team.managerAccess',
    category: 'team',
    questionKey: 'help.faq.teamManagerAccess.q',
    answerKey: 'help.faq.teamManagerAccess.a',
    roles: ['owner'],
    related: { tourId: 'assign-branch-access', troubleshootId: 'ts.permissions' },
  },
  {
    id: 'faq.team.invite',
    category: 'team',
    questionKey: 'help.faq.teamInvite.q',
    answerKey: 'help.faq.teamInvite.a',
    roles: ['owner'],
    related: { tutorialId: 'tut-invitations', troubleshootId: 'ts.invitations' },
  },

  // ── POS & Sales ────────────────────────────────────────────────────
  {
    id: 'faq.pos.offline',
    category: 'pos',
    questionKey: 'help.faq.posOffline.q',
    answerKey: 'help.faq.posOffline.a',
    roles: ['owner', 'manager', 'cashier'],
    related: {
      tutorialId: 'tut-pos-offline',
      tourId: 'pos-offline-sync',
      troubleshootId: 'ts.pos-offline',
    },
  },
  {
    id: 'faq.pos.history',
    category: 'pos',
    questionKey: 'help.faq.posHistory.q',
    answerKey: 'help.faq.posHistory.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tourId: 'pos-receipt' },
  },
  {
    id: 'faq.pos.pending',
    category: 'pos',
    questionKey: 'help.faq.posPending.q',
    answerKey: 'help.faq.posPending.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { troubleshootId: 'ts.pos-offline' },
  },
  {
    id: 'faq.pos.register',
    category: 'pos',
    questionKey: 'help.faq.posRegister.q',
    answerKey: 'help.faq.posRegister.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tourId: 'pos-open' },
  },

  // ── Reports & Intelligence ─────────────────────────────────────────
  {
    id: 'faq.rep.empty',
    category: 'reports',
    questionKey: 'help.faq.repEmpty.q',
    answerKey: 'help.faq.repEmpty.a',
    roles: ['owner', 'manager'],
    related: { tutorialId: 'tut-reports', troubleshootId: 'ts.reports-empty' },
  },
  {
    id: 'faq.rep.forecast',
    category: 'reports',
    questionKey: 'help.faq.repForecast.q',
    answerKey: 'help.faq.repForecast.a',
    roles: ['owner'],
    related: { tutorialId: 'tut-ai', troubleshootId: 'ts.ai-forecast' },
  },
  {
    id: 'faq.rep.filters',
    category: 'reports',
    questionKey: 'help.faq.repFilters.q',
    answerKey: 'help.faq.repFilters.a',
    roles: ['owner', 'manager'],
    related: { tourId: 'reports-sales' },
  },

  // ── Subscriptions & Payments ───────────────────────────────────────
  {
    id: 'faq.sub.branches',
    category: 'subscription',
    questionKey: 'help.faq.subBranches.q',
    answerKey: 'help.faq.subBranches.a',
    roles: ['owner'],
    related: { tutorialId: 'tut-subscription', troubleshootId: 'ts.subscription-limits' },
  },
  {
    id: 'faq.sub.limit',
    category: 'subscription',
    questionKey: 'help.faq.subLimit.q',
    answerKey: 'help.faq.subLimit.a',
    roles: ['owner'],
    related: { troubleshootId: 'ts.subscription-limits' },
  },
  {
    id: 'faq.sub.upgrade',
    category: 'subscription',
    questionKey: 'help.faq.subUpgrade.q',
    answerKey: 'help.faq.subUpgrade.a',
    roles: ['owner'],
    related: { tourId: 'subscription', troubleshootId: 'ts.chapa-payment' },
  },
  {
    id: 'faq.sub.plans',
    category: 'subscription',
    questionKey: 'help.faq.subPlans.q',
    answerKey: 'help.faq.subPlans.a',
    roles: ['owner'],
    related: { tutorialId: 'tut-subscription' },
  },

  // ── Account & Settings ─────────────────────────────────────────────
  {
    id: 'faq.set.business',
    category: 'settings',
    questionKey: 'help.faq.setBusiness.q',
    answerKey: 'help.faq.setBusiness.a',
    roles: ['owner', 'manager', 'cashier'],
    related: { tourId: 'switch-business-branch' },
  },
  {
    id: 'faq.set.profile',
    category: 'settings',
    questionKey: 'help.faq.setProfile.q',
    answerKey: 'help.faq.setProfile.a',
    roles: ['platform_owner', 'owner', 'manager', 'cashier'],
    related: { troubleshootId: 'ts.login' },
  },
];
