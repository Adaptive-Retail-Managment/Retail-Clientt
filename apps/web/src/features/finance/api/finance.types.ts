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
  'MARKETING',
  'PACKAGING',
  'MAINTENANCE',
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
] as const;
export type ExpensePaymentMethod = (typeof EXPENSE_PAYMENT_METHODS)[number];

export type ExpenseStatus = 'ACTIVE' | 'VOIDED';

export interface ExpenseRecord {
  id: string;
  businessId: string;
  /** null/undefined = business-wide expense. */
  branchId?: string | null;
  branchName?: string;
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
