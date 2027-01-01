/**
 * Finance domain — operating expenses, salary tracking, supplier payments
 * and the financial overview/reports that feed the dashboard and Reports.
 *
 * Mirrors the Retail-Server finance/employees/purchasing endpoints:
 * - Expenses:        /businesses/{id}/expenses
 * - Salary:          /businesses/{id}/employees/salary-*
 * - Supplier payment:/businesses/{id}/purchasing/purchase-orders/{id}/payments
 * - Overview/reports:/businesses/{id}/finance/overview,
 *                     /businesses/{id}/reports/finance/*
 *
 * Money is ETB major units like the rest of the app.
 */

// -- Expenses ------------------------------------------------------------------

export const EXPENSE_CATEGORIES = [
  'RENT',
  'ELECTRICITY',
  'WATER',
  'INTERNET',
  'TRANSPORTATION',
  'UTILITIES',
  'MAINTENANCE',
  'SUPPLIES',
  'SALARIES',
  'MARKETING',
  'PACKAGING',
  'OFFICE_SUPPLIES',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_PAYMENT_METHODS = [
  'CASH',
  'CARD',
  'BANK_TRANSFER',
  'MOBILE_MONEY',
  'STORE_CREDIT',
  'OTHER',
] as const;
export type ExpensePaymentMethod = (typeof EXPENSE_PAYMENT_METHODS)[number];

export type ExpenseStatus = 'ACTIVE' | 'VOIDED';

export interface ExpenseRecord {
  id: string;
  businessId: string;
  /** null/undefined = business-wide expense. */
  branchId?: string | null;
  branchName?: string;
  /** System-generated reference (EXP-…); absent on legacy records. */
  reference?: string;
  /** Optional user-supplied receipt/invoice reference. */
  receiptRef?: string;
  /** Metadata of the uploaded receipt file, when one is attached. */
  receiptFileName?: string;
  receiptMimeType?: string;
  receiptSize?: number;
  title: string;
  category: ExpenseCategory;
  amount: number;
  /** ISO date (YYYY-MM-DD). */
  expenseDate: string;
  paymentMethod?: ExpensePaymentMethod;
  description?: string;
  status: ExpenseStatus;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseInput {
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  paymentMethod?: ExpensePaymentMethod;
  branchId?: string | null;
  receiptRef?: string;
  description?: string;
}

export type ExpenseUpdate = Partial<ExpenseInput>;

export interface ExpenseQuery {
  branchId?: string;
  category?: ExpenseCategory | 'all';
  status?: ExpenseStatus | 'all';
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface ExpensePage {
  items: ExpenseRecord[];
  total: number;
  page: number;
  pageSize: number;
  /** Sum of ACTIVE expenses matching the non-status filters. */
  totalAmount: number;
}

/** Downloaded receipt payload — the API returns base64 inside the JSON envelope. */
export interface ExpenseReceiptFile {
  fileName: string;
  mimeType: string;
  size: number;
  dataBase64: string;
}

// -- Salary tracking ------------------------------------------------------------

export type SalaryPeriodType = 'MONTHLY' | 'DAILY';
export type SalaryStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type SalaryPaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'MOBILE_MONEY';

/** Agreed salary terms stored on the employee. */
export interface SalaryTerms {
  employeeId: string;
  salaryType: SalaryPeriodType | null;
  salaryAmount: number | null;
}

export interface SalaryPayment {
  id: string;
  amount: number;
  paidAt: string;
  method?: SalaryPaymentMethod;
  reference?: string;
  notes?: string;
  recordedBy?: string;
}

/**
 * One salary obligation per employee per period — partial payments reduce
 * `remaining` but never create another obligation (no double-counting).
 */
export interface SalaryRecord {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  periodType: SalaryPeriodType;
  /** MONTHLY: 'YYYY-MM' · DAILY: 'YYYY-MM-DD' */
  periodKey: string;
  amountDue: number;
  amountPaid: number;
  remaining: number;
  status: SalaryStatus;
  currency: 'ETB';
  payments: SalaryPayment[];
  createdAt: string;
  updatedAt: string;
}

export interface SalaryRecordQuery {
  employeeId?: string;
  periodType?: SalaryPeriodType | 'all';
  periodKey?: string;
  status?: SalaryStatus | 'all';
  page?: number;
  pageSize?: number;
}

export interface SalaryRecordPage {
  items: SalaryRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SalaryReport extends SalaryRecordPage {
  summary: { amountDue: number; amountPaid: number; outstanding: number };
}

export interface EmployeeSalary {
  employeeId: string;
  terms: SalaryTerms;
  records: SalaryRecord[];
}

export interface SalaryPaymentInput {
  amount: number;
  paidAt?: string;
  method?: SalaryPaymentMethod;
  reference?: string;
  notes?: string;
}

// -- Supplier payments -----------------------------------------------------------

export type SupplierPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

export interface SupplierPayment {
  id: string;
  number?: string;
  amount: number;
  paidAt?: string;
  method?: string;
  reference?: string;
  notes?: string;
}

/** Payment position for one purchase order. */
export interface SupplierPaymentSummary {
  purchaseOrderId: string;
  poNumber?: string;
  supplierId?: string;
  supplierName?: string;
  /** PO total (inventory liability), never an operating expense. */
  total: number;
  paid: number;
  balance: number;
  status: SupplierPaymentStatus;
  payments: SupplierPayment[];
}

export interface SupplierPaymentInput {
  amount: number;
  method?: string;
  paidAt?: string;
  reference?: string;
  notes?: string;
}

// -- Financial overview & reports -------------------------------------------------

export interface FinanceDateRange {
  branchId?: string;
  from?: string;
  to?: string;
}

export interface FinanceOverview {
  totalRevenue: number;
  refunds: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  expenses: number;
  salaryExpense: number;
  netOperatingProfit: number;
  outstandingSupplierPayments: number;
  outstandingSalaries: number;
}

export interface ExpenseBreakdownRow {
  category: ExpenseCategory | string;
  total: number;
  count: number;
}

export interface ExpenseBreakdown {
  items: ExpenseBreakdownRow[];
  total: number;
}

export interface SupplierBalanceItem {
  purchaseOrderId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  supplierCode?: string;
  branchId: string;
  branchName?: string;
  poStatus: string;
  total: number;
  paid: number;
  balance: number;
  paymentStatus: SupplierPaymentStatus;
  payments: { number?: string; amount: number; paidAt?: string; method?: string }[];
}

export interface SupplierBalancesReport {
  items: SupplierBalanceItem[];
  suppliers: { supplierId: string; supplierName: string; outstanding: number }[];
  totalOutstanding: number;
}

export interface BranchProfitabilityItem {
  branchId: string;
  branchName: string;
  branchCode?: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
}

export interface BranchProfitabilityReport {
  items: BranchProfitabilityItem[];
}

// -- Money management: cash book ------------------------------------------------
//
// Non-POS cash activity only. POS sales and register sessions stay owned by
// POS — these records never duplicate till transactions.

export type CashEntryDirection = 'IN' | 'OUT';

export interface CashEntryRecord {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  direction: CashEntryDirection;
  amount: number;
  currency: string;
  /** Client-defined reason code (e.g. owner_deposit, petty_cash). */
  reason: string;
  /** ISO datetime. */
  occurredAt: string;
  reference: string;
  notes?: string;
  recordedBy?: string;
  createdAt: string;
}

export interface CashEntryInput {
  branchId: string;
  direction: CashEntryDirection;
  amount: number;
  reason: string;
  occurredAt?: string;
  notes?: string;
}

export interface CashEntryQuery {
  branchId?: string;
  direction?: CashEntryDirection | 'all';
  reason?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface CashEntryPage {
  items: CashEntryRecord[];
  total: number;
  page: number;
  pageSize: number;
  /** Totals over the whole filtered set, not just the current page. */
  totalIn: number;
  totalOut: number;
  net: number;
}

// -- Money management: supplier payable ledger -----------------------------------
//
// Standalone payables NOT tied to purchase orders — records of money owed
// and payments already made. Never executes payments, never creates POs.

export type SupplierLedgerKind = 'OWED' | 'PAYMENT';

export interface SupplierLedgerEntry {
  id: string;
  businessId: string;
  supplierId: string;
  supplierName?: string;
  supplierCode?: string;
  kind: SupplierLedgerKind;
  amount: number;
  currency: string;
  method?: ExpensePaymentMethod | string;
  occurredAt: string;
  reference: string;
  notes?: string;
  recordedBy?: string;
  createdAt: string;
}

export interface SupplierLedgerInput {
  supplierId: string;
  kind: SupplierLedgerKind;
  amount: number;
  method?: ExpensePaymentMethod;
  occurredAt?: string;
  notes?: string;
}

export interface SupplierLedgerQuery {
  supplierId?: string;
  kind?: SupplierLedgerKind | 'all';
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface SupplierLedgerPage {
  items: SupplierLedgerEntry[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SupplierLedgerBalance {
  supplierId: string;
  supplierName: string;
  supplierCode?: string;
  owed: number;
  paid: number;
  outstanding: number;
}

export interface SupplierLedgerSummary {
  items: SupplierLedgerBalance[];
  totalOutstanding: number;
}

// -- Financial records: unified activity feed -------------------------------------

export const FINANCIAL_ACTIVITY_TYPES = [
  'sale',
  'refund',
  'expense',
  'salary_payment',
  'supplier_payment',
  'cash_in',
  'cash_out',
] as const;
export type FinancialActivityType = (typeof FINANCIAL_ACTIVITY_TYPES)[number];

export interface FinancialActivityEntry {
  id: string;
  kind: FinancialActivityType | string;
  label: string;
  reference?: string;
  /** Signed amount — income positive, outflows negative. */
  amount: number;
  currency: string;
  status: string;
  branchId?: string | null;
  branchName?: string;
  /** ISO datetime. */
  at: string;
}

export interface FinancialActivityQuery {
  branchId?: string;
  from?: string;
  to?: string;
  type?: FinancialActivityType | 'all';
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface FinancialActivityPage {
  items: FinancialActivityEntry[];
  total: number;
  page: number;
  pageSize: number;
}
