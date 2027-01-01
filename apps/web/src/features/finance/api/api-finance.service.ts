import { apiRequestOrThrow } from '../../../lib/api-client';
import type { FinanceService } from './finance.service';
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
  FinancialActivityEntry,
  FinancialActivityPage,
  FinancialActivityQuery,
  SalaryPayment,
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

const API_V1 = '/api/v1';
const base = (b: string) => `${API_V1}/businesses/${encodeURIComponent(b)}`;

const qs = (p: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams(
    Object.entries(p).filter(([, v]) => v !== undefined && v !== '') as [string, string][],
  ).toString();
  return s ? `?${s}` : '';
};

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

// -- Wire shapes (backend DTOs) -------------------------------------------------

interface ApiExpense {
  id: string;
  businessId: string;
  branchId?: string;
  branchName?: string;
  reference?: string;
  receiptRef?: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  receiptSize?: number;
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod?: string;
  description?: string;
  status: string;
  recordedBy?: string;
  createdAt: string;
  updatedAt: string;
}

interface ApiSalaryPayment {
  id: string;
  amount: number;
  paidAt: string;
  method?: string;
  reference?: string;
  notes?: string;
  recordedBy?: string;
}

interface ApiSalaryRecord {
  id: string;
  businessId: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  periodType: string;
  periodKey: string;
  amountDue: number;
  amountPaid: number;
  remaining: number;
  status: string;
  currency: string;
  payments: ApiSalaryPayment[];
  createdAt: string;
  updatedAt: string;
}

interface ApiSupplierPayment {
  id?: string;
  number?: string;
  amount: number;
  paidAt?: string;
  method?: string;
  reference?: string;
  notes?: string;
}

interface ApiCashEntry {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  direction: string;
  amount: number;
  currency: string;
  reason: string;
  occurredAt: string;
  reference: string;
  notes?: string;
  recordedBy?: string;
  createdAt: string;
}

interface ApiLedgerEntry {
  id: string;
  businessId: string;
  supplierId: string;
  supplierName?: string;
  supplierCode?: string;
  kind: string;
  amount: number;
  currency: string;
  method?: string;
  occurredAt: string;
  reference: string;
  notes?: string;
  recordedBy?: string;
  createdAt: string;
}

interface ApiLedgerSummaryItem {
  supplierId: string;
  supplierName: string;
  supplierCode?: string;
  owed: number;
  paid: number;
  outstanding: number;
}

interface ApiActivityEntry {
  id: string;
  kind: string;
  label: string;
  reference?: string;
  amount: number;
  currency: string;
  status: string;
  branchId?: string | null;
  branchName?: string;
  at: string;
}

interface ApiPaymentSummary {
  purchaseOrderId?: string;
  poNumber?: string;
  supplierId?: string;
  supplierName?: string;
  total: number;
  paid: number;
  balance: number;
  paymentStatus?: string;
  status?: string;
  payments: ApiSupplierPayment[];
}

// -- Mappers ---------------------------------------------------------------------

const upper = <T extends string>(v: string | undefined, fallback: T): T =>
  (v ?? fallback).toUpperCase().replace(/ /g, '_') as T;

function toExpense(e: ApiExpense): ExpenseRecord {
  return {
    id: e.id,
    businessId: e.businessId,
    branchId: e.branchId ?? null,
    branchName: e.branchName,
    reference: e.reference,
    receiptRef: e.receiptRef,
    receiptFileName: e.receiptFileName,
    receiptMimeType: e.receiptMimeType,
    receiptSize: e.receiptSize,
    title: e.title,
    category: upper(e.category, 'OTHER') as ExpenseRecord['category'],
    amount: e.amount,
    expenseDate: e.expenseDate,
    paymentMethod: e.paymentMethod
      ? (upper(e.paymentMethod, 'CASH') as ExpenseRecord['paymentMethod'])
      : undefined,
    description: e.description,
    status: e.status.toUpperCase() === 'VOIDED' ? 'VOIDED' : 'ACTIVE',
    createdByName: e.recordedBy,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  };
}

function toSalaryPayment(p: ApiSalaryPayment): SalaryPayment {
  return {
    id: p.id,
    amount: p.amount,
    paidAt: p.paidAt,
    method: p.method ? (upper(p.method, 'CASH') as SalaryPayment['method']) : undefined,
    reference: p.reference,
    notes: p.notes,
    recordedBy: p.recordedBy,
  };
}

function toSalaryRecord(r: ApiSalaryRecord): SalaryRecord {
  return {
    id: r.id,
    businessId: r.businessId,
    employeeId: r.employeeId,
    employeeName: r.employeeName,
    employeeCode: r.employeeCode,
    periodType: upper(r.periodType, 'MONTHLY') as SalaryPeriodType,
    periodKey: r.periodKey,
    amountDue: r.amountDue,
    amountPaid: r.amountPaid,
    remaining: r.remaining,
    status: upper(r.status, 'UNPAID') as SalaryRecord['status'],
    currency: 'ETB',
    payments: (r.payments ?? []).map(toSalaryPayment),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function toPaymentSummary(s: ApiPaymentSummary, purchaseOrderId: string): SupplierPaymentSummary {
  const status = upper(
    s.status ?? s.paymentStatus ?? 'UNPAID',
    'UNPAID',
  ) as SupplierPaymentSummary['status'];
  return {
    purchaseOrderId: s.purchaseOrderId ?? purchaseOrderId,
    poNumber: s.poNumber,
    supplierId: s.supplierId,
    supplierName: s.supplierName,
    total: s.total,
    paid: s.paid,
    balance: s.balance,
    status,
    payments: (s.payments ?? []).map((p) => ({
      id: p.id ?? `${purchaseOrderId}-${p.number ?? p.amount}`,
      number: p.number,
      amount: p.amount,
      paidAt: p.paidAt,
      method: p.method,
      reference: p.reference,
      notes: p.notes,
    })),
  };
}

const rangeQs = (r?: FinanceDateRange) => qs({ branchId: r?.branchId, from: r?.from, to: r?.to });

function toCashEntry(e: ApiCashEntry): CashEntryRecord {
  return {
    id: e.id,
    businessId: e.businessId,
    branchId: e.branchId,
    branchName: e.branchName,
    direction: e.direction === 'OUT' ? 'OUT' : 'IN',
    amount: e.amount,
    currency: e.currency,
    reason: e.reason,
    occurredAt: e.occurredAt,
    reference: e.reference,
    notes: e.notes,
    recordedBy: e.recordedBy,
    createdAt: e.createdAt,
  };
}

function toLedgerEntry(e: ApiLedgerEntry): SupplierLedgerEntry {
  return {
    id: e.id,
    businessId: e.businessId,
    supplierId: e.supplierId,
    supplierName: e.supplierName,
    supplierCode: e.supplierCode,
    kind: e.kind === 'OWED' ? 'OWED' : 'PAYMENT',
    amount: e.amount,
    currency: e.currency,
    method: e.method,
    occurredAt: e.occurredAt,
    reference: e.reference,
    notes: e.notes,
    recordedBy: e.recordedBy,
    createdAt: e.createdAt,
  };
}

function toActivityEntry(e: ApiActivityEntry): FinancialActivityEntry {
  return {
    id: e.id,
    kind: e.kind,
    label: e.label,
    reference: e.reference,
    amount: e.amount,
    currency: e.currency,
    status: e.status,
    branchId: e.branchId ?? null,
    branchName: e.branchName,
    at: e.at,
  };
}

/**
 * REST adapter for the finance endpoints. Stateless — the session token is
 * attached by apiRequestOrThrow's registered auth provider.
 */
export class ApiFinanceService implements FinanceService {
  private async get<T>(path: string): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path));
  }

  private async send<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    return unwrap<T>(
      await apiRequestOrThrow<unknown>(path, {
        method,
        body,
      }),
    );
  }

  // -- Expenses ---------------------------------------------------------------

  async listExpenses(businessId: string, query: ExpenseQuery = {}): Promise<ExpensePage> {
    const res = await this.get<ExpensePage & { items: ApiExpense[]; totalAmount: number }>(
      `${base(businessId)}/expenses${qs({
        branchId: query.branchId,
        category: query.category && query.category !== 'all' ? query.category : undefined,
        status: query.status && query.status !== 'all' ? query.status : undefined,
        from: query.from,
        to: query.to,
        q: query.q,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    return { ...res, items: res.items.map(toExpense) };
  }

  async getExpense(businessId: string, expenseId: string): Promise<ExpenseRecord> {
    return toExpense(await this.get<ApiExpense>(`${base(businessId)}/expenses/${expenseId}`));
  }

  async createExpense(businessId: string, input: ExpenseInput): Promise<ExpenseRecord> {
    return toExpense(
      await this.send<ApiExpense>('POST', `${base(businessId)}/expenses`, {
        title: input.title,
        category: input.category,
        amount: input.amount,
        expenseDate: input.expenseDate,
        paymentMethod: input.paymentMethod,
        branchId: input.branchId ?? undefined,
        receiptRef: input.receiptRef,
        description: input.description,
      }),
    );
  }

  async updateExpense(
    businessId: string,
    expenseId: string,
    patch: ExpenseUpdate,
  ): Promise<ExpenseRecord> {
    return toExpense(
      await this.send<ApiExpense>('PATCH', `${base(businessId)}/expenses/${expenseId}`, {
        ...patch,
        branchId: patch.branchId === undefined ? undefined : patch.branchId,
      }),
    );
  }

  async voidExpense(businessId: string, expenseId: string): Promise<ExpenseRecord> {
    return toExpense(
      await this.send<ApiExpense>('POST', `${base(businessId)}/expenses/${expenseId}/void`),
    );
  }

  async uploadExpenseReceipt(
    businessId: string,
    expenseId: string,
    file: File,
  ): Promise<ExpenseRecord> {
    const form = new FormData();
    form.append('file', file, file.name);
    return toExpense(
      unwrap<ApiExpense>(
        await apiRequestOrThrow<unknown>(
          `${base(businessId)}/expenses/${expenseId}/receipt`,
          { method: 'POST', body: form, timeoutMs: 60000 },
        ),
      ),
    );
  }

  async getExpenseReceipt(businessId: string, expenseId: string): Promise<ExpenseReceiptFile> {
    return unwrap<ExpenseReceiptFile>(
      await apiRequestOrThrow<unknown>(
        `${base(businessId)}/expenses/${expenseId}/receipt`,
      ),
    );
  }

  // -- Salary tracking ---------------------------------------------------------

  async listSalaryRecords(
    businessId: string,
    query: SalaryRecordQuery = {},
  ): Promise<SalaryRecordPage> {
    const res = await this.get<{
      items: ApiSalaryRecord[];
      total: number;
      page: number;
      pageSize: number;
    }>(
      `${base(businessId)}/employees/salary-records${qs({
        employeeId: query.employeeId,
        periodType: query.periodType && query.periodType !== 'all' ? query.periodType : undefined,
        periodKey: query.periodKey,
        status: query.status && query.status !== 'all' ? query.status : undefined,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    return { ...res, items: res.items.map(toSalaryRecord) };
  }

  async getSalaryReport(
    businessId: string,
    range?: FinanceDateRange,
    page = 1,
    pageSize = 50,
  ): Promise<SalaryReport> {
    const res = await this.get<SalaryReport & { items: ApiSalaryRecord[] }>(
      `${base(businessId)}/reports/finance/salary${qs({
        branchId: range?.branchId,
        from: range?.from,
        to: range?.to,
        page,
        pageSize,
      })}`,
    );
    return {
      ...res,
      items: res.items.map(toSalaryRecord),
      summary: res.summary ?? { amountDue: 0, amountPaid: 0, outstanding: 0 },
    };
  }

  async getEmployeeSalary(businessId: string, employeeId: string): Promise<EmployeeSalary> {
    const res = await this.get<{
      employee?: { salaryType?: string | null; salaryAmount?: number | null };
      records: ApiSalaryRecord[];
    }>(`${base(businessId)}/employees/${employeeId}/salary`);
    return {
      employeeId,
      terms: {
        employeeId,
        salaryType: res.employee?.salaryType
          ? (upper(res.employee.salaryType, 'MONTHLY') as SalaryPeriodType)
          : null,
        salaryAmount: res.employee?.salaryAmount ?? null,
      },
      records: res.records.map(toSalaryRecord),
    };
  }

  async setSalaryTerms(
    businessId: string,
    employeeId: string,
    terms: { salaryType: SalaryPeriodType | null; salaryAmount: number | null },
  ): Promise<SalaryTerms> {
    // Backend returns the full employee-salary payload { employee, records }.
    const res = await this.send<{
      employee?: { salaryType?: string | null; salaryAmount?: number | null };
    }>('PUT', `${base(businessId)}/employees/${employeeId}/salary-terms`, terms);
    return {
      employeeId,
      salaryType: res.employee?.salaryType
        ? (upper(res.employee.salaryType, 'MONTHLY') as SalaryPeriodType)
        : null,
      salaryAmount: res.employee?.salaryAmount ?? null,
    };
  }

  async upsertSalaryRecord(
    businessId: string,
    employeeId: string,
    input: { periodType: SalaryPeriodType; periodKey: string; amountDue?: number },
  ): Promise<SalaryRecord> {
    return toSalaryRecord(
      await this.send<ApiSalaryRecord>(
        'POST',
        `${base(businessId)}/employees/${employeeId}/salary-records`,
        input,
      ),
    );
  }

  async recordSalaryPayment(
    businessId: string,
    recordId: string,
    input: SalaryPaymentInput,
  ): Promise<SalaryRecord> {
    return toSalaryRecord(
      await this.send<ApiSalaryRecord>(
        'POST',
        `${base(businessId)}/employees/salary-records/${recordId}/payments`,
        input,
      ),
    );
  }

  // -- Supplier payments --------------------------------------------------------

  async getSupplierPaymentSummary(
    businessId: string,
    purchaseOrderId: string,
  ): Promise<SupplierPaymentSummary> {
    const res = await this.get<ApiPaymentSummary>(
      `${base(businessId)}/purchasing/purchase-orders/${purchaseOrderId}/payment-summary`,
    );
    return toPaymentSummary(res, purchaseOrderId);
  }

  async listSupplierPayments(
    businessId: string,
    purchaseOrderId: string,
  ): Promise<SupplierPayment[]> {
    const res = await this.get<ApiSupplierPayment[] | { items: ApiSupplierPayment[] }>(
      `${base(businessId)}/purchasing/purchase-orders/${purchaseOrderId}/payments`,
    );
    const items = Array.isArray(res) ? res : (res.items ?? []);
    return items.map((p, i) => ({
      id: p.id ?? `sp-${i}`,
      number: p.number,
      amount: p.amount,
      paidAt: p.paidAt,
      method: p.method,
      reference: p.reference,
      notes: p.notes,
    }));
  }

  async recordSupplierPayment(
    businessId: string,
    purchaseOrderId: string,
    input: SupplierPaymentInput,
  ): Promise<SupplierPaymentSummary> {
    const res = await this.send<ApiPaymentSummary>(
      'POST',
      `${base(businessId)}/purchasing/purchase-orders/${purchaseOrderId}/payments`,
      input,
    );
    return toPaymentSummary(res, purchaseOrderId);
  }

  async getSupplierBalances(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<SupplierBalancesReport> {
    const res = await this.get<SupplierBalancesReport>(
      `${base(businessId)}/reports/finance/supplier-balances${rangeQs(range)}`,
    );
    return {
      ...res,
      items: res.items ?? [],
      suppliers: res.suppliers ?? [],
    };
  }

  // -- Cash book (non-POS) -------------------------------------------------------

  async listCashEntries(businessId: string, query: CashEntryQuery = {}): Promise<CashEntryPage> {
    const res = await this.get<CashEntryPage & { items: ApiCashEntry[] }>(
      `${base(businessId)}/cash-entries${qs({
        branchId: query.branchId,
        direction: query.direction && query.direction !== 'all' ? query.direction : undefined,
        reason: query.reason,
        from: query.from,
        to: query.to,
        q: query.q,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    return { ...res, items: res.items.map(toCashEntry) };
  }

  async createCashEntry(businessId: string, input: CashEntryInput): Promise<CashEntryRecord> {
    return toCashEntry(
      await this.send<ApiCashEntry>('POST', `${base(businessId)}/cash-entries`, {
        branchId: input.branchId,
        direction: input.direction,
        amount: input.amount,
        reason: input.reason,
        occurredAt: input.occurredAt,
        notes: input.notes,
      }),
    );
  }

  // -- Supplier payable ledger -----------------------------------------------------

  async listSupplierLedger(
    businessId: string,
    query: SupplierLedgerQuery = {},
  ): Promise<SupplierLedgerPage> {
    const res = await this.get<SupplierLedgerPage & { items: ApiLedgerEntry[] }>(
      `${base(businessId)}/supplier-ledger${qs({
        supplierId: query.supplierId,
        kind: query.kind && query.kind !== 'all' ? query.kind : undefined,
        from: query.from,
        to: query.to,
        q: query.q,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    return { ...res, items: res.items.map(toLedgerEntry) };
  }

  async getSupplierLedgerSummary(businessId: string): Promise<SupplierLedgerSummary> {
    const res = await this.get<{ items: ApiLedgerSummaryItem[]; totalOutstanding: number }>(
      `${base(businessId)}/supplier-ledger/summary`,
    );
    return { items: res.items ?? [], totalOutstanding: res.totalOutstanding ?? 0 };
  }

  async createSupplierLedgerEntry(
    businessId: string,
    input: SupplierLedgerInput,
  ): Promise<SupplierLedgerEntry> {
    return toLedgerEntry(
      await this.send<ApiLedgerEntry>('POST', `${base(businessId)}/supplier-ledger`, {
        supplierId: input.supplierId,
        kind: input.kind,
        amount: input.amount,
        method: input.method,
        occurredAt: input.occurredAt,
        notes: input.notes,
      }),
    );
  }

  // -- Financial activity feed -------------------------------------------------------

  async getFinancialActivity(
    businessId: string,
    query: FinancialActivityQuery = {},
  ): Promise<FinancialActivityPage> {
    const res = await this.get<FinancialActivityPage & { items: ApiActivityEntry[] }>(
      `${base(businessId)}/reports/finance/activity${qs({
        branchId: query.branchId,
        from: query.from,
        to: query.to,
        type: query.type && query.type !== 'all' ? query.type : undefined,
        q: query.q,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    return { ...res, items: res.items.map(toActivityEntry) };
  }

  // -- Financial overview & reports ----------------------------------------------

  async getFinancialOverview(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<FinanceOverview> {
    return this.get<FinanceOverview>(`${base(businessId)}/finance/overview${rangeQs(range)}`);
  }

  async getProfitLoss(businessId: string, range?: FinanceDateRange): Promise<FinanceOverview> {
    return this.get<FinanceOverview>(
      `${base(businessId)}/reports/finance/profit-loss${rangeQs(range)}`,
    );
  }

  async getExpenseBreakdown(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<ExpenseBreakdown> {
    return this.get<ExpenseBreakdown>(
      `${base(businessId)}/reports/finance/expense-breakdown${rangeQs(range)}`,
    );
  }

  async getBranchProfitability(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<BranchProfitabilityReport> {
    const res = await this.get<BranchProfitabilityReport>(
      `${base(businessId)}/reports/finance/branch-profitability${rangeQs(range)}`,
    );
    return { items: res.items ?? [] };
  }
}
