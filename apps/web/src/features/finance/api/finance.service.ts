import type {
  BranchProfitabilityReport,
  EmployeeSalary,
  ExpenseBreakdown,
  ExpenseInput,
  ExpensePage,
  ExpenseQuery,
  ExpenseRecord,
  ExpenseUpdate,
  FinanceDateRange,
  FinanceOverview,
  SalaryPaymentInput,
  SalaryPeriodType,
  SalaryRecord,
  SalaryRecordPage,
  SalaryRecordQuery,
  SalaryReport,
  SalaryTerms,
  SupplierBalancesReport,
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

  // -- Financial overview & reports ----------------------------------------------
  getFinancialOverview(businessId: string, range?: FinanceDateRange): Promise<FinanceOverview>;
  getProfitLoss(businessId: string, range?: FinanceDateRange): Promise<FinanceOverview>;
  getExpenseBreakdown(businessId: string, range?: FinanceDateRange): Promise<ExpenseBreakdown>;
  getBranchProfitability(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<BranchProfitabilityReport>;
}
