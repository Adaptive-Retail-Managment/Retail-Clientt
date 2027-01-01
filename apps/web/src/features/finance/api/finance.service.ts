import type {
  BranchProfitabilityReport,
  CashEntryInput,
  CashEntryPage,
  CashEntryQuery,
  CashEntryRecord,
  EmployeeSalary,
  ExpenseBreakdown,
  ExpenseInput,
  ExpensePage,
  ExpenseQuery,
  ExpenseReceiptFile,
  ExpenseRecord,
  ExpenseUpdate,
  FinanceDateRange,
  FinanceOverview,
  FinancialActivityPage,
  FinancialActivityQuery,
  SalaryPaymentInput,
  SalaryPeriodType,
  SalaryRecord,
  SalaryRecordPage,
  SalaryRecordQuery,
  SalaryReport,
  SalaryTerms,
  SupplierBalancesReport,
  SupplierLedgerEntry,
  SupplierLedgerInput,
  SupplierLedgerPage,
  SupplierLedgerQuery,
  SupplierLedgerSummary,
  SupplierPayment,
  SupplierPaymentInput,
  SupplierPaymentSummary,
} from './finance.types';

/**
 * Finance service port — expenses, salary tracking, supplier payments and
 * financial reports. Pages consume this interface only; DemoFinanceService
 * (localStorage) and ApiFinanceService (REST) are selected centrally in
 * lib/service-factories.ts.
 *
 * Invariants the implementation MUST guarantee:
 * - Financial totals are computed server-side / from stored records —
 *   clients never submit totals.
 * - A salary period produces ONE obligation; partial payments reduce the
 *   balance without creating another expense.
 * - Supplier payments settle inventory liabilities — they never enter
 *   operating expenses and never change stock.
 * - All records are business-scoped; branch-restricted actors only see
 *   their assigned branches.
 */
export interface FinanceService {
  // -- Expenses ---------------------------------------------------------------
  listExpenses(businessId: string, query?: ExpenseQuery): Promise<ExpensePage>;
  getExpense(businessId: string, expenseId: string): Promise<ExpenseRecord>;
  createExpense(businessId: string, input: ExpenseInput): Promise<ExpenseRecord>;
  updateExpense(
    businessId: string,
    expenseId: string,
    patch: ExpenseUpdate,
  ): Promise<ExpenseRecord>;
  /** Void keeps the record for audit but excludes it from totals. */
  voidExpense(businessId: string, expenseId: string): Promise<ExpenseRecord>;
  /** Upload or replace the receipt file (JPEG/PNG/WebP/PDF, max 5 MB). */
  uploadExpenseReceipt(businessId: string, expenseId: string, file: File): Promise<ExpenseRecord>;
  /** Download the attached receipt — authorized users only. */
  getExpenseReceipt(businessId: string, expenseId: string): Promise<ExpenseReceiptFile>;

  // -- Salary tracking ---------------------------------------------------------
  listSalaryRecords(businessId: string, query?: SalaryRecordQuery): Promise<SalaryRecordPage>;
  /** Salary expense report — requires business-wide reports.view. */
  getSalaryReport(
    businessId: string,
    range?: FinanceDateRange,
    page?: number,
    pageSize?: number,
  ): Promise<SalaryReport>;
  getEmployeeSalary(businessId: string, employeeId: string): Promise<EmployeeSalary>;
  setSalaryTerms(
    businessId: string,
    employeeId: string,
    terms: { salaryType: SalaryPeriodType | null; salaryAmount: number | null },
  ): Promise<SalaryTerms>;
  /** Create (or reuse) the obligation for one employee+period — idempotent. */
  upsertSalaryRecord(
    businessId: string,
    employeeId: string,
    input: { periodType: SalaryPeriodType; periodKey: string; amountDue?: number },
  ): Promise<SalaryRecord>;
  recordSalaryPayment(
    businessId: string,
    recordId: string,
    input: SalaryPaymentInput,
  ): Promise<SalaryRecord>;

  // -- Supplier payments --------------------------------------------------------
  getSupplierPaymentSummary(
    businessId: string,
    purchaseOrderId: string,
  ): Promise<SupplierPaymentSummary>;
  listSupplierPayments(businessId: string, purchaseOrderId: string): Promise<SupplierPayment[]>;
  recordSupplierPayment(
    businessId: string,
    purchaseOrderId: string,
    input: SupplierPaymentInput,
  ): Promise<SupplierPaymentSummary>;
  /** Outstanding balances across all non-cancelled purchase orders. */
  getSupplierBalances(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<SupplierBalancesReport>;

  // -- Cash book (non-POS cash in/out) ------------------------------------------
  /** expenses.manage — owner-only financial administration. */
  listCashEntries(businessId: string, query?: CashEntryQuery): Promise<CashEntryPage>;
  createCashEntry(businessId: string, input: CashEntryInput): Promise<CashEntryRecord>;

  // -- Supplier payable ledger ----------------------------------------------------
  /** Records of amounts owed and payments already made — not tied to POs. */
  listSupplierLedger(
    businessId: string,
    query?: SupplierLedgerQuery,
  ): Promise<SupplierLedgerPage>;
  getSupplierLedgerSummary(businessId: string): Promise<SupplierLedgerSummary>;
  /** suppliers.manage — owner-only; payments never exceed recorded owed. */
  createSupplierLedgerEntry(
    businessId: string,
    input: SupplierLedgerInput,
  ): Promise<SupplierLedgerEntry>;

  // -- Financial activity feed -----------------------------------------------------
  /** Read-only unified feed: sales, refunds, expenses, salaries, supplier
   *  payments, cash in/out. Requires reports.view/reports.branch. */
  getFinancialActivity(
    businessId: string,
    query?: FinancialActivityQuery,
  ): Promise<FinancialActivityPage>;

  // -- Financial overview & reports ----------------------------------------------
  getFinancialOverview(businessId: string, range?: FinanceDateRange): Promise<FinanceOverview>;
  getProfitLoss(businessId: string, range?: FinanceDateRange): Promise<FinanceOverview>;
  getExpenseBreakdown(businessId: string, range?: FinanceDateRange): Promise<ExpenseBreakdown>;
  getBranchProfitability(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<BranchProfitabilityReport>;
}
