import type { ReportsActor } from '../../reports/api/demo-reports.service';
import type { CatalogService } from '../../catalog/api/catalog.service';
import type { EmployeesService } from '../../employees/api/employees.types';
import type { PurchasingService } from '../../purchasing/api/purchasing.service';
import type { SalesService } from '../../pos/api/sales.service';
import type {
  BranchProfitabilityReport,
  CashEntryInput,
  CashEntryPage,
  CashEntryQuery,
  CashEntryRecord,
  EmployeeSalary,
  ExpenseBreakdown,
  ExpenseCategory,
  ExpenseInput,
  ExpensePage,
  ExpenseQuery,
  ExpenseReceiptFile,
  ExpenseRecord,
  ExpenseStatus,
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
  SalaryStatus,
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
import type { FinanceService } from './finance.service';

export class DemoFinanceError extends Error {
  constructor(
    message: string,
    readonly code: 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT',
  ) {
    super(message);
    this.name = 'DemoFinanceError';
  }
}

const STORAGE_KEY = 'arp.demo.finance.v1';
const MAX_PAGE_SIZE = 100;

interface DemoReceipt {
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

interface BusinessFinance {
  expenses: ExpenseRecord[];
  /** expenseId → uploaded receipt (demo stores the file as a data URL). */
  expenseReceipts?: Record<string, DemoReceipt>;
  /** employeeId → agreed salary terms. */
  salaryTerms: Record<string, SalaryTerms>;
  salaryRecords: SalaryRecord[];
  /** purchaseOrderId → payments recorded against that order. */
  supplierPayments: Record<string, SupplierPayment[]>;
  /** Non-POS cash in/out entries (money management). */
  cashEntries: CashEntryRecord[];
  /** Standalone supplier payables — owed amounts and payments made. */
  supplierLedger: SupplierLedgerEntry[];
}

type StoreShape = Record<string, BusinessFinance>;

function emptyBusiness(): BusinessFinance {
  return {
    expenses: [],
    salaryTerms: {},
    salaryRecords: [],
    supplierPayments: {},
    cashEntries: [],
    supplierLedger: [],
  };
}

function readStore(): StoreShape {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoreShape;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: StoreShape): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage full/blocked — demo data simply won't persist.
  }
}

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const now = () => new Date().toISOString();

function inRange(iso: string | undefined, from?: string, to?: string): boolean {
  if (!iso) return true;
  const d = iso.slice(0, 10);
  if (from && d < from.slice(0, 10)) return false;
  if (to && d > to.slice(0, 10)) return false;
  return true;
}

function periodStatus(due: number, paid: number): SalaryStatus {
  if (paid >= due - 1e-9) return 'PAID';
  return paid > 0 ? 'PARTIAL' : 'UNPAID';
}

/**
 * DEMO finance store — localStorage-backed expense/salary/supplier-payment
 * records plus read-time aggregation over the demo sales, purchasing and
 * catalog services.
 *
 * Demo-mode simplifications (API mode is authoritative):
 * - COGS uses the variant/product CURRENT cost price — demo sales do not
 *   snapshot unit cost, so historical-cost drift is possible in demo only.
 * - Branch profitability attributes expenses by their branchId; business-wide
 *   (null-branch) expenses count toward totals but not a branch row.
 */
export class DemoFinanceService implements FinanceService {
  constructor(
    private readonly actor: ReportsActor,
    private readonly deps: {
      sales: SalesService;
      purchasing: PurchasingService;
      catalog: CatalogService;
      employees?: EmployeesService;
      /** Demo branch display names (business context profiles). */
      getBranchName?: (branchId: string) => Promise<string | undefined>;
    },
  ) {}

  // -- Access helpers ---------------------------------------------------------

  private businessData(businessId: string): BusinessFinance {
    const store = readStore();
    return (store[businessId] ??= emptyBusiness());
  }

  private save(businessId: string, data: BusinessFinance): void {
    const store = readStore();
    store[businessId] = data;
    writeStore(store);
  }

  private canRead(): boolean {
    return (
      this.actor.permissions.includes('reports.view') ||
      this.actor.permissions.includes('reports.branch')
    );
  }

  private businessWide(): boolean {
    return this.actor.permissions.includes('reports.view');
  }

  /** Effective branch filter: explicit wins, else restricted actor's branches. */
  private branchScope(range?: FinanceDateRange): { in?: string[]; unrestricted: boolean } {
    if (this.businessWide()) {
      return range?.branchId
        ? { in: [range.branchId], unrestricted: false }
        : { unrestricted: true };
    }
    const ids = this.actor.branchIds ?? [];
    if (range?.branchId) return { in: [range.branchId], unrestricted: false };
    return { in: ids, unrestricted: false };
  }

  private inBranchScope(branchId: string | null | undefined, scope: { in?: string[] }): boolean {
    if (!scope.in) return true;
    if (branchId == null) return this.businessWide();
    return scope.in.includes(branchId);
  }

  private requireRead(): void {
    if (!this.canRead())
      throw new DemoFinanceError('Financial reports are not permitted', 'FORBIDDEN');
  }

  private requireExpenses(): void {
    if (!this.actor.permissions.includes('expenses.manage')) {
      throw new DemoFinanceError('Expense management is not permitted', 'FORBIDDEN');
    }
  }

  private requireEmployees(): void {
    if (!this.actor.permissions.includes('employees.manage')) {
      throw new DemoFinanceError('Salary management is not permitted', 'FORBIDDEN');
    }
  }

  private requirePurchasing(): void {
    if (!this.actor.permissions.includes('purchasing.manage')) {
      throw new DemoFinanceError('Supplier payments are not permitted', 'FORBIDDEN');
    }
  }

  private requireSuppliers(): void {
    if (!this.actor.permissions.includes('suppliers.manage')) {
      throw new DemoFinanceError('Supplier ledger management is not permitted', 'FORBIDDEN');
    }
  }

  /** Ledger reads: reports viewers plus supplier/purchasing admins. */
  private canReadLedger(): boolean {
    return (
      this.canRead() ||
      this.actor.permissions.includes('suppliers.manage') ||
      this.actor.permissions.includes('purchasing.manage')
    );
  }

  private nextReference(prefix: string, count: number): string {
    return `${prefix}-${String(count + 1).padStart(6, '0')}`;
  }

  /** Best-effort supplier display name for ledger rows (demo only). */
  private async supplierName(businessId: string, supplierId: string): Promise<string> {
    try {
      const s = await this.deps.purchasing.getSupplier(businessId, supplierId);
      return s?.name ?? supplierId;
    } catch {
      return supplierId;
    }
  }

  // -- Expenses ----------------------------------------------------------------

  async listExpenses(businessId: string, query: ExpenseQuery = {}): Promise<ExpensePage> {
    this.requireRead();
    const data = this.businessData(businessId);
    const scope = this.branchScope(query as FinanceDateRange);
    const status: ExpenseStatus | 'all' = query.status ?? 'ACTIVE';
    const q = query.q?.trim().toLowerCase();

    let items = data.expenses.filter((e) => {
      if (status !== 'all' && e.status !== status) return false;
      if (!this.inBranchScope(e.branchId, scope)) return false;
      if (query.category && query.category !== 'all' && e.category !== query.category) return false;
      if (!inRange(e.expenseDate, query.from, query.to)) return false;
      if (q && !`${e.title} ${e.description ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    items = [...items].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));

    // totalAmount mirrors the API: ACTIVE rows matching the non-status filters.
    const withoutStatus = data.expenses.filter((e) => {
      if (!this.inBranchScope(e.branchId, scope)) return false;
      if (query.category && query.category !== 'all' && e.category !== query.category) return false;
      if (!inRange(e.expenseDate, query.from, query.to)) return false;
      if (q && !`${e.title} ${e.description ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const totalAmount = withoutStatus
      .filter((e) => e.status === 'ACTIVE')
      .reduce((a, e) => a + e.amount, 0);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? 25));
    return {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      pageSize,
      totalAmount,
    };
  }

  async getExpense(businessId: string, expenseId: string): Promise<ExpenseRecord> {
    this.requireRead();
    const rec = this.businessData(businessId).expenses.find((e) => e.id === expenseId);
    if (!rec) throw new DemoFinanceError('Expense not found', 'NOT_FOUND');
    return rec;
  }

  async createExpense(businessId: string, input: ExpenseInput): Promise<ExpenseRecord> {
    this.requireExpenses();
    if (!input.title?.trim()) throw new DemoFinanceError('Title is required', 'VALIDATION');
    if (!(input.amount > 0)) throw new DemoFinanceError('Amount must be positive', 'VALIDATION');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) {
      throw new DemoFinanceError('expenseDate must be YYYY-MM-DD', 'VALIDATION');
    }
    // Restricted actors may only file expenses against their branches.
    if (
      !this.businessWide() &&
      input.branchId &&
      !(this.actor.branchIds ?? []).includes(input.branchId)
    ) {
      throw new DemoFinanceError('Branch is not accessible', 'FORBIDDEN');
    }
    const data = this.businessData(businessId);
    const rec: ExpenseRecord = {
      id: uid(),
      businessId,
      branchId: input.branchId ?? null,
      reference: this.nextReference('EXP', data.expenses.length),
      receiptRef: input.receiptRef?.trim() || undefined,
      title: input.title.trim(),
      category: input.category,
      amount: input.amount,
      expenseDate: input.expenseDate,
      paymentMethod: input.paymentMethod,
      description: input.description?.trim() || undefined,
      status: 'ACTIVE',
      createdByName: this.actor.displayName,
      createdAt: now(),
      updatedAt: now(),
    };
    data.expenses.push(rec);
    this.save(businessId, data);
    return rec;
  }

  async updateExpense(
    businessId: string,
    expenseId: string,
    patch: ExpenseUpdate,
  ): Promise<ExpenseRecord> {
    this.requireExpenses();
    const data = this.businessData(businessId);
    const rec = data.expenses.find((e) => e.id === expenseId);
    if (!rec) throw new DemoFinanceError('Expense not found', 'NOT_FOUND');
    if (rec.status === 'VOIDED')
      throw new DemoFinanceError('Voided expenses cannot be edited', 'CONFLICT');
    if (patch.title !== undefined) rec.title = patch.title.trim();
    if (patch.category !== undefined) rec.category = patch.category;
    if (patch.amount !== undefined) {
      if (!(patch.amount > 0)) throw new DemoFinanceError('Amount must be positive', 'VALIDATION');
      rec.amount = patch.amount;
    }
    if (patch.expenseDate !== undefined) rec.expenseDate = patch.expenseDate;
    if (patch.paymentMethod !== undefined) rec.paymentMethod = patch.paymentMethod;
    if (patch.branchId !== undefined) rec.branchId = patch.branchId;
    if (patch.receiptRef !== undefined) rec.receiptRef = patch.receiptRef?.trim() || undefined;
    if (patch.description !== undefined) rec.description = patch.description?.trim() || undefined;
    rec.updatedAt = now();
    this.save(businessId, data);
    return rec;
  }

  async voidExpense(businessId: string, expenseId: string): Promise<ExpenseRecord> {
    this.requireExpenses();
    const data = this.businessData(businessId);
    const rec = data.expenses.find((e) => e.id === expenseId);
    if (!rec) throw new DemoFinanceError('Expense not found', 'NOT_FOUND');
    rec.status = 'VOIDED';
    rec.updatedAt = now();
    this.save(businessId, data);
    return rec;
  }

  async uploadExpenseReceipt(
    businessId: string,
    expenseId: string,
    file: File,
  ): Promise<ExpenseRecord> {
    this.requireExpenses();
    const data = this.businessData(businessId);
    const rec = data.expenses.find((e) => e.id === expenseId);
    if (!rec) throw new DemoFinanceError('Expense not found', 'NOT_FOUND');
    if (rec.status === 'VOIDED') {
      throw new DemoFinanceError('Voided expenses cannot be edited', 'CONFLICT');
    }
    const allowed: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    const ext = allowed[file.type];
    if (!ext || file.size === 0) {
      throw new DemoFinanceError(
        'Receipt must be a JPEG, PNG, WebP image or PDF file',
        'VALIDATION',
      );
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new DemoFinanceError('Receipt file is too large (max 5 MB)', 'VALIDATION');
    }
    const declaredExt = file.name.split('.').pop()?.toLowerCase();
    const extMime: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      pdf: 'application/pdf',
    };
    if (declaredExt && extMime[declaredExt] !== file.type) {
      throw new DemoFinanceError('File extension does not match its content type', 'VALIDATION');
    }

    const dataUrl = await new Promise<string>((resolvePromise, rejectPromise) => {
      const reader = new FileReader();
      reader.onload = () => resolvePromise(String(reader.result));
      reader.onerror = () => rejectPromise(new DemoFinanceError('Could not read file', 'VALIDATION'));
      reader.readAsDataURL(file);
    });

    data.expenseReceipts = data.expenseReceipts ?? {};
    data.expenseReceipts[expenseId] = {
      fileName: file.name.slice(0, 300),
      mimeType: file.type,
      size: file.size,
      dataUrl,
    };
    rec.receiptFileName = file.name.slice(0, 300);
    rec.receiptMimeType = file.type;
    rec.receiptSize = file.size;
    rec.updatedAt = now();
    this.save(businessId, data);
    return rec;
  }

  async getExpenseReceipt(businessId: string, expenseId: string): Promise<ExpenseReceiptFile> {
    this.requireRead();
    const stored = this.businessData(businessId).expenseReceipts?.[expenseId];
    if (!stored) throw new DemoFinanceError('No receipt attached to this expense', 'NOT_FOUND');
    const comma = stored.dataUrl.indexOf(',');
    return {
      fileName: stored.fileName,
      mimeType: stored.mimeType,
      size: stored.size,
      dataBase64: comma >= 0 ? stored.dataUrl.slice(comma + 1) : stored.dataUrl,
    };
  }

  // -- Salary tracking ------------------------------------------------------------

  async listSalaryRecords(
    businessId: string,
    query: SalaryRecordQuery = {},
  ): Promise<SalaryRecordPage> {
    this.requireEmployees();
    const data = this.businessData(businessId);
    let items = data.salaryRecords.filter((r) => {
      if (query.employeeId && r.employeeId !== query.employeeId) return false;
      if (query.periodType && query.periodType !== 'all' && r.periodType !== query.periodType)
        return false;
      if (query.periodKey && r.periodKey !== query.periodKey) return false;
      if (query.status && query.status !== 'all' && r.status !== query.status) return false;
      return true;
    });
    items = [...items].sort((a, b) => b.periodKey.localeCompare(a.periodKey));
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? 50));
    return {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      pageSize,
    };
  }

  async getSalaryReport(
    businessId: string,
    range?: FinanceDateRange,
    page = 1,
    pageSize = 50,
  ): Promise<SalaryReport> {
    // Salary obligations are not branch-attributed — business-wide only,
    // matching the backend reports.view requirement.
    if (!this.businessWide()) {
      throw new DemoFinanceError('Salary report requires business-wide report access', 'FORBIDDEN');
    }
    const fromKey = range?.from?.slice(0, 10) ?? null;
    const toKey = range?.to?.slice(0, 10) ?? null;
    const fromMonth = range?.from?.slice(0, 7) ?? null;
    const toMonth = range?.to?.slice(0, 7) ?? null;
    const items = this.businessData(businessId)
      .salaryRecords.filter((r) => {
        const inRange =
          (!fromKey && !toKey) ||
          (r.periodType === 'MONTHLY'
            ? (!fromMonth || r.periodKey >= fromMonth) && (!toMonth || r.periodKey <= toMonth)
            : (!fromKey || r.periodKey >= fromKey) && (!toKey || r.periodKey <= toKey));
        return inRange;
      })
      .sort((a, b) => b.periodKey.localeCompare(a.periodKey));
    const size = Math.min(MAX_PAGE_SIZE, Math.max(1, pageSize));
    const start = (Math.max(1, page) - 1) * size;
    return {
      items: items.slice(start, start + size),
      total: items.length,
      page,
      pageSize: size,
      summary: {
        amountDue: items.reduce((a, r) => a + r.amountDue, 0),
        amountPaid: items.reduce((a, r) => a + r.amountPaid, 0),
        outstanding: items.reduce((a, r) => a + r.remaining, 0),
      },
    };
  }

  async getEmployeeSalary(businessId: string, employeeId: string): Promise<EmployeeSalary> {
    this.requireEmployees();
    const data = this.businessData(businessId);
    const terms = data.salaryTerms[employeeId] ?? {
      employeeId,
      salaryType: null,
      salaryAmount: null,
    };
    const records = data.salaryRecords
      .filter((r) => r.employeeId === employeeId)
      .sort((a, b) => b.periodKey.localeCompare(a.periodKey));
    return { employeeId, terms, records };
  }

  async setSalaryTerms(
    businessId: string,
    employeeId: string,
    terms: { salaryType: SalaryPeriodType | null; salaryAmount: number | null },
  ): Promise<SalaryTerms> {
    this.requireEmployees();
    if (terms.salaryAmount !== null && !(terms.salaryAmount >= 0)) {
      throw new DemoFinanceError('Salary amount must be non-negative', 'VALIDATION');
    }
    const data = this.businessData(businessId);
    const next: SalaryTerms = {
      employeeId,
      salaryType: terms.salaryType,
      salaryAmount: terms.salaryAmount,
    };
    data.salaryTerms[employeeId] = next;
    this.save(businessId, data);
    return next;
  }

  async upsertSalaryRecord(
    businessId: string,
    employeeId: string,
    input: { periodType: SalaryPeriodType; periodKey: string; amountDue?: number },
  ): Promise<SalaryRecord> {
    this.requireEmployees();
    const data = this.businessData(businessId);
    // One obligation per employee+period — never duplicated.
    const existing = data.salaryRecords.find(
      (r) => r.employeeId === employeeId && r.periodKey === input.periodKey,
    );
    if (existing) return existing;

    const terms = data.salaryTerms[employeeId];
    const due = input.amountDue ?? terms?.salaryAmount ?? 0;
    if (!(due > 0)) {
      throw new DemoFinanceError(
        'Salary amount is required — set terms or pass amountDue',
        'VALIDATION',
      );
    }
    let employeeName = 'Employee';
    let employeeCode: string | undefined;
    if (this.deps.employees) {
      try {
        const emp = await this.deps.employees.get(businessId, employeeId);
        employeeName = emp.fullName;
        employeeCode = emp.employeeCode;
      } catch {
        /* employee lookup is best-effort in demo */
      }
    }
    const paid = 0;
    const rec: SalaryRecord = {
      id: uid(),
      businessId,
      employeeId,
      employeeName,
      employeeCode,
      periodType: input.periodType,
      periodKey: input.periodKey,
      amountDue: due,
      amountPaid: paid,
      remaining: due - paid,
      status: periodStatus(due, paid),
      currency: 'ETB',
      payments: [],
      createdAt: now(),
      updatedAt: now(),
    };
    data.salaryRecords.push(rec);
    this.save(businessId, data);
    return rec;
  }

  async recordSalaryPayment(
    businessId: string,
    recordId: string,
    input: SalaryPaymentInput,
  ): Promise<SalaryRecord> {
    this.requireEmployees();
    if (!(input.amount > 0))
      throw new DemoFinanceError('Payment amount must be positive', 'VALIDATION');
    const data = this.businessData(businessId);
    const rec = data.salaryRecords.find((r) => r.id === recordId);
    if (!rec) throw new DemoFinanceError('Salary record not found', 'NOT_FOUND');
    const payment: SalaryPayment = {
      id: uid(),
      amount: input.amount,
      paidAt: input.paidAt ?? now(),
      method: input.method,
      reference: input.reference,
      notes: input.notes,
      recordedBy: this.actor.displayName,
    };
    rec.payments.push(payment);
    // Accumulate paid amount; cap at amountDue so partial+final never overpay.
    rec.amountPaid = Math.min(rec.amountDue, rec.amountPaid + input.amount);
    rec.remaining = Math.max(0, rec.amountDue - rec.amountPaid);
    rec.status = periodStatus(rec.amountDue, rec.amountPaid);
    rec.updatedAt = now();
    this.save(businessId, data);
    return rec;
  }

  // -- Supplier payments -----------------------------------------------------------

  private supplierPaymentsFor(data: BusinessFinance, poId: string): SupplierPayment[] {
    return (data.supplierPayments[poId] ??= []);
  }

  private async orderOrThrow(businessId: string, poId: string) {
    const order = await this.deps.purchasing.getOrder(businessId, poId);
    if (!order) throw new DemoFinanceError('Purchase order not found', 'NOT_FOUND');
    if (order.status === 'cancelled' || order.status === 'draft') {
      throw new DemoFinanceError('Payments can only be recorded on submitted orders', 'CONFLICT');
    }
    return order;
  }

  async getSupplierPaymentSummary(
    businessId: string,
    purchaseOrderId: string,
  ): Promise<SupplierPaymentSummary> {
    this.requireRead();
    const order = await this.orderOrThrow(businessId, purchaseOrderId);
    const data = this.businessData(businessId);
    const payments = [...this.supplierPaymentsFor(data, purchaseOrderId)].sort((a, b) =>
      (a.paidAt ?? '').localeCompare(b.paidAt ?? ''),
    );
    const paid = payments.reduce((a, p) => a + p.amount, 0);
    const balance = Math.max(0, order.total - paid);
    return {
      purchaseOrderId,
      poNumber: order.poNumber,
      supplierId: order.supplierId,
      supplierName: order.supplierName,
      total: order.total,
      paid,
      balance,
      status: balance <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
      payments,
    };
  }

  async listSupplierPayments(
    businessId: string,
    purchaseOrderId: string,
  ): Promise<SupplierPayment[]> {
    const summary = await this.getSupplierPaymentSummary(businessId, purchaseOrderId);
    return summary.payments;
  }

  async recordSupplierPayment(
    businessId: string,
    purchaseOrderId: string,
    input: SupplierPaymentInput,
  ): Promise<SupplierPaymentSummary> {
    this.requirePurchasing();
    if (!(input.amount > 0))
      throw new DemoFinanceError('Payment amount must be positive', 'VALIDATION');
    const order = await this.orderOrThrow(businessId, purchaseOrderId);
    const data = this.businessData(businessId);
    const payments = this.supplierPaymentsFor(data, purchaseOrderId);
    const paid = payments.reduce((a, p) => a + p.amount, 0);
    const balance = order.total - paid;
    if (input.amount > balance + 1e-9) {
      throw new DemoFinanceError('Payment exceeds the outstanding balance', 'VALIDATION');
    }
    const seq = payments.length + 1;
    payments.push({
      id: uid(),
      number: `SP-${String(seq).padStart(3, '0')}`,
      amount: input.amount,
      paidAt: input.paidAt ?? now(),
      method: input.method,
      reference: input.reference,
      notes: input.notes,
    });
    this.save(businessId, data);
    return this.getSupplierPaymentSummary(businessId, purchaseOrderId);
  }

  async getSupplierBalances(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<SupplierBalancesReport> {
    this.requireRead();
    const scope = this.branchScope(range);
    const data = this.businessData(businessId);
    // Page through all orders (demo volumes are small).
    const orders = [];
    for (let page = 1; page <= 50; page++) {
      const res = await this.deps.purchasing.listOrders(businessId, { page, pageSize: 100 });
      orders.push(...res.items);
      if (orders.length >= res.total || res.items.length === 0) break;
    }
    const items = [];
    for (const po of orders) {
      if (po.status === 'draft' || po.status === 'cancelled') continue;
      if (scope.in && !scope.in.includes(po.branchId)) continue;
      const payments = [...(data.supplierPayments[po.id] ?? [])].sort((a, b) =>
        (a.paidAt ?? '').localeCompare(b.paidAt ?? ''),
      );
      const paid = payments.reduce((a, p) => a + p.amount, 0);
      const balance = Math.max(0, po.total - paid);
      items.push({
        purchaseOrderId: po.id,
        poNumber: po.poNumber,
        supplierId: po.supplierId,
        supplierName: po.supplierName,
        branchId: po.branchId,
        branchName: await this.deps.getBranchName?.(po.branchId),
        poStatus: po.status,
        total: po.total,
        paid,
        balance,
        paymentStatus: (balance <= 0
          ? 'PAID'
          : paid > 0
            ? 'PARTIAL'
            : 'UNPAID') as SupplierPaymentSummary['status'],
        payments: payments.map((p) => ({
          number: p.number,
          amount: p.amount,
          paidAt: p.paidAt,
          method: p.method,
        })),
      });
    }
    const bySupplier = new Map<string, { supplierName: string; outstanding: number }>();
    for (const i of items) {
      const cur = bySupplier.get(i.supplierId) ?? { supplierName: i.supplierName, outstanding: 0 };
      cur.outstanding += i.balance;
      bySupplier.set(i.supplierId, cur);
    }
    return {
      items,
      suppliers: [...bySupplier.entries()].map(([supplierId, v]) => ({
        supplierId,
        supplierName: v.supplierName,
        outstanding: v.outstanding,
      })),
      totalOutstanding: items.reduce((a, i) => a + i.balance, 0),
    };
  }

  // -- Aggregation ---------------------------------------------------------------

  /** Fetch every completed sale + approved return for the business. */
  private async loadSales(businessId: string) {
    const sales = [];
    for (let page = 1; page <= 100; page++) {
      const res = await this.deps.sales.listSales(businessId, {
        status: 'completed',
        page,
        pageSize: 200,
      });
      sales.push(...res.items);
      if (sales.length >= res.total || res.items.length === 0) break;
    }
    const returns = await this.deps.sales.listReturns(businessId);
    return { sales, returns: returns.filter((r) => r.status === 'approved') };
  }

  /** productId / variantId → current cost price (demo approximation). */
  private async loadCosts(businessId: string) {
    const costs = new Map<string, number>();
    for (let page = 1; page <= 50; page++) {
      const res = await this.deps.catalog.listProducts(businessId, { page, pageSize: 200 });
      for (const p of res.items) {
        costs.set(`p:${p.id}`, p.costPrice);
        for (const v of p.variants ?? []) {
          if (v.costPrice !== undefined) costs.set(`v:${v.id}`, v.costPrice);
        }
      }
      if (res.items.length === 0 || page * 200 >= res.total) break;
    }
    return costs;
  }

  private lineCost(costs: Map<string, number>, productId: string, variantId?: string): number {
    if (variantId && costs.has(`v:${variantId}`)) return costs.get(`v:${variantId}`)!;
    return costs.get(`p:${productId}`) ?? 0;
  }

  private async computeFinancials(businessId: string, range?: FinanceDateRange) {
    const scope = this.branchScope(range);
    const [{ sales, returns }, costs] = await Promise.all([
      this.loadSales(businessId),
      this.loadCosts(businessId),
    ]);
    const data = this.businessData(businessId);

    let revenue = 0;
    let refundsTotal = 0;
    let cogs = 0;
    const byBranch = new Map<string, { revenue: number; cogs: number; expenses: number }>();
    const bucket = (id: string) => {
      let b = byBranch.get(id);
      if (!b) {
        b = { revenue: 0, cogs: 0, expenses: 0 };
        byBranch.set(id, b);
      }
      return b;
    };

    const returnedQty = new Map<string, number>(); // `${saleId}:${productId}:${variantId}`
    for (const r of returns) {
      if (!inRange(r.createdAt, range?.from, range?.to)) continue;
      if (scope.in && !scope.in.includes(r.branchId)) continue;
      revenue -= r.refundAmount;
      refundsTotal += r.refundAmount;
      for (const l of r.lines) {
        const key = `${r.saleId}:${l.productId}:${l.variantId ?? ''}`;
        returnedQty.set(key, (returnedQty.get(key) ?? 0) + l.qty);
      }
    }

    for (const s of sales) {
      if (!inRange(s.createdAt, range?.from, range?.to)) continue;
      if (scope.in && !scope.in.includes(s.branchId)) continue;
      revenue += s.total;
      const b = bucket(s.branchId);
      b.revenue += s.total;
      for (const item of s.items) {
        const key = `${s.id}:${item.productId}:${item.variantId ?? ''}`;
        const returned = returnedQty.get(key) ?? 0;
        const qty = Math.max(0, item.qty - returned);
        const cost = this.lineCost(costs, item.productId, item.variantId);
        const lineCogs = qty * cost;
        cogs += lineCogs;
        b.cogs += lineCogs;
      }
    }

    // Expenses: ACTIVE only, in branch scope, in date range.
    const expenseByCategory = new Map<string, { total: number; count: number }>();
    let expenseTotal = 0;
    for (const e of data.expenses) {
      if (e.status !== 'ACTIVE') continue;
      if (!inRange(e.expenseDate, range?.from, range?.to)) continue;
      // Business-wide viewers see null-branch expenses too; restricted actors
      // only see expenses on their assigned branches.
      if (!this.inBranchScope(e.branchId, scope)) continue;
      expenseTotal += e.amount;
      const cat = expenseByCategory.get(e.category) ?? { total: 0, count: 0 };
      cat.total += e.amount;
      cat.count += 1;
      expenseByCategory.set(e.category, cat);
      if (e.branchId) bucket(e.branchId).expenses += e.amount;
    }

    // Salary obligations count once per period; outstanding = all unpaid now.
    let salaryExpense = 0;
    let outstandingSalaries = 0;
    for (const r of data.salaryRecords) {
      outstandingSalaries += r.remaining;
      const inR =
        (!range?.from && !range?.to) ||
        (r.periodType === 'MONTHLY'
          ? (!range?.from || r.periodKey >= range.from.slice(0, 7)) &&
            (!range?.to || r.periodKey <= range.to.slice(0, 7))
          : (!range?.from || r.periodKey >= range.from.slice(0, 10)) &&
            (!range?.to || r.periodKey <= range.to.slice(0, 10)));
      if (inR) salaryExpense += r.amountDue;
    }

    const balances = await this.getSupplierBalances(businessId, range);

    return {
      revenue,
      refunds: refundsTotal,
      cogs,
      expenseTotal,
      salaryExpense,
      outstandingSalaries,
      outstandingSuppliers: balances.totalOutstanding,
      byBranch,
      expenseByCategory,
    };
  }

  private overviewFrom(
    f: Awaited<ReturnType<DemoFinanceService['computeFinancials']>>,
  ): FinanceOverview {
    const grossProfit = f.revenue - f.cogs;
    const operatingExpenses = f.expenseTotal + f.salaryExpense;
    return {
      totalRevenue: f.revenue,
      refunds: f.refunds,
      cogs: f.cogs,
      grossProfit,
      operatingExpenses,
      expenses: f.expenseTotal,
      salaryExpense: f.salaryExpense,
      netOperatingProfit: grossProfit - operatingExpenses,
      outstandingSupplierPayments: f.outstandingSuppliers,
      outstandingSalaries: f.outstandingSalaries,
    };
  }

  async getFinancialOverview(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<FinanceOverview> {
    this.requireRead();
    return this.overviewFrom(await this.computeFinancials(businessId, range));
  }

  async getProfitLoss(businessId: string, range?: FinanceDateRange): Promise<FinanceOverview> {
    this.requireRead();
    return this.overviewFrom(await this.computeFinancials(businessId, range));
  }

  async getExpenseBreakdown(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<ExpenseBreakdown> {
    this.requireRead();
    const f = await this.computeFinancials(businessId, range);
    const items = [...f.expenseByCategory.entries()]
      .map(([category, v]) => ({
        category: category as ExpenseCategory,
        total: v.total,
        count: v.count,
      }))
      .sort((a, b) => b.total - a.total);
    return { items, total: f.expenseTotal };
  }

  async getBranchProfitability(
    businessId: string,
    range?: FinanceDateRange,
  ): Promise<BranchProfitabilityReport> {
    this.requireRead();
    const f = await this.computeFinancials(businessId, range);
    const items = await Promise.all(
      [...f.byBranch.entries()].map(async ([branchId, v]) => {
        const gross = v.revenue - v.cogs;
        return {
          branchId,
          branchName: (await this.deps.getBranchName?.(branchId)) ?? branchId,
          revenue: v.revenue,
          cogs: v.cogs,
          grossProfit: gross,
          operatingExpenses: v.expenses,
          netProfit: gross - v.expenses,
        };
      }),
    );
    items.sort((a, b) => b.revenue - a.revenue);
    return { items };
  }

  // -- Cash book (non-POS) ---------------------------------------------------------

  async listCashEntries(businessId: string, query: CashEntryQuery = {}): Promise<CashEntryPage> {
    this.requireExpenses();
    const scope = this.branchScope(query);
    const data = this.businessData(businessId);
    const direction = query.direction && query.direction !== 'all' ? query.direction : null;
    const q = query.q?.trim().toLowerCase();

    const filtered = data.cashEntries.filter((c) => {
      if (direction && c.direction !== direction) return false;
      if (!this.inBranchScope(c.branchId, scope)) return false;
      if (query.reason && c.reason !== query.reason) return false;
      if (!inRange(c.occurredAt, query.from, query.to)) return false;
      if (q && !`${c.reference} ${c.notes ?? ''} ${c.reason}`.toLowerCase().includes(q))
        return false;
      return true;
    });
    const totalIn = filtered
      .filter((c) => c.direction === 'IN')
      .reduce((a, c) => a + c.amount, 0);
    const totalOut = filtered
      .filter((c) => c.direction === 'OUT')
      .reduce((a, c) => a + c.amount, 0);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? 25));
    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total: filtered.length,
      page,
      pageSize,
      totalIn,
      totalOut,
      net: totalIn - totalOut,
    };
  }

  async createCashEntry(businessId: string, input: CashEntryInput): Promise<CashEntryRecord> {
    this.requireExpenses();
    if (!input.branchId) throw new DemoFinanceError('Branch is required', 'VALIDATION');
    if (!this.businessWide() && !(this.actor.branchIds ?? []).includes(input.branchId)) {
      throw new DemoFinanceError('Branch is not accessible', 'FORBIDDEN');
    }
    if (!(input.amount > 0))
      throw new DemoFinanceError('Amount must be positive', 'VALIDATION');
    if (!input.reason?.trim()) throw new DemoFinanceError('Reason is required', 'VALIDATION');
    if (input.direction !== 'IN' && input.direction !== 'OUT') {
      throw new DemoFinanceError('Direction must be IN or OUT', 'VALIDATION');
    }
    const data = this.businessData(businessId);
    const rec: CashEntryRecord = {
      id: uid(),
      businessId,
      branchId: input.branchId,
      branchName: await this.deps.getBranchName?.(input.branchId),
      direction: input.direction,
      amount: input.amount,
      currency: 'ETB',
      reason: input.reason.trim(),
      occurredAt: input.occurredAt ?? now(),
      reference: this.nextReference('CASH', data.cashEntries.length),
      notes: input.notes?.trim() || undefined,
      recordedBy: this.actor.displayName,
      createdAt: now(),
    };
    data.cashEntries.push(rec);
    this.save(businessId, data);
    return rec;
  }

  // -- Supplier payable ledger ------------------------------------------------------

  private async withSupplierNames(
    businessId: string,
    entries: SupplierLedgerEntry[],
  ): Promise<SupplierLedgerEntry[]> {
    const cache = new Map<string, string>();
    return Promise.all(
      entries.map(async (e) => ({
        ...e,
        supplierName: e.supplierName ?? (await this.supplierNameCached(businessId, e.supplierId, cache)),
      })),
    );
  }

  private async supplierNameCached(
    businessId: string,
    supplierId: string,
    cache: Map<string, string>,
  ): Promise<string> {
    if (!cache.has(supplierId)) cache.set(supplierId, await this.supplierName(businessId, supplierId));
    return cache.get(supplierId)!;
  }

  async listSupplierLedger(
    businessId: string,
    query: SupplierLedgerQuery = {},
  ): Promise<SupplierLedgerPage> {
    if (!this.canReadLedger()) {
      throw new DemoFinanceError('Supplier ledger is not permitted', 'FORBIDDEN');
    }
    const data = this.businessData(businessId);
    const kind = query.kind && query.kind !== 'all' ? query.kind : null;
    const q = query.q?.trim().toLowerCase();
    const named = await this.withSupplierNames(businessId, data.supplierLedger);
    const filtered = named.filter((e) => {
      if (query.supplierId && e.supplierId !== query.supplierId) return false;
      if (kind && e.kind !== kind) return false;
      if (!inRange(e.occurredAt, query.from, query.to)) return false;
      if (
        q &&
        !`${e.reference} ${e.notes ?? ''} ${e.supplierName ?? ''}`.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? 25));
    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async getSupplierLedgerSummary(businessId: string): Promise<SupplierLedgerSummary> {
    if (!this.canReadLedger()) {
      throw new DemoFinanceError('Supplier ledger is not permitted', 'FORBIDDEN');
    }
    const data = this.businessData(businessId);
    const named = await this.withSupplierNames(businessId, data.supplierLedger);
    const bySupplier = new Map<
      string,
      { supplierName: string; owed: number; paid: number }
    >();
    for (const e of named) {
      const cur =
        bySupplier.get(e.supplierId) ?? { supplierName: e.supplierName ?? e.supplierId, owed: 0, paid: 0 };
      if (e.kind === 'OWED') cur.owed += e.amount;
      else cur.paid += e.amount;
      bySupplier.set(e.supplierId, cur);
    }
    const items = [...bySupplier.entries()]
      .map(([supplierId, v]) => ({
        supplierId,
        supplierName: v.supplierName,
        owed: v.owed,
        paid: v.paid,
        outstanding: Math.max(0, v.owed - v.paid),
      }))
      .sort((a, b) => b.outstanding - a.outstanding);
    return {
      items,
      totalOutstanding: items.reduce((a, i) => a + i.outstanding, 0),
    };
  }

  async createSupplierLedgerEntry(
    businessId: string,
    input: SupplierLedgerInput,
  ): Promise<SupplierLedgerEntry> {
    this.requireSuppliers();
    if (!(input.amount > 0))
      throw new DemoFinanceError('Amount must be positive', 'VALIDATION');
    // Verify the supplier belongs to this business.
    const supplier = await this.deps.purchasing.getSupplier(businessId, input.supplierId);
    if (!supplier) throw new DemoFinanceError('Supplier not found', 'NOT_FOUND');

    const data = this.businessData(businessId);
    if (input.kind === 'PAYMENT') {
      const owed = data.supplierLedger
        .filter((e) => e.supplierId === input.supplierId && e.kind === 'OWED')
        .reduce((a, e) => a + e.amount, 0);
      const paid = data.supplierLedger
        .filter((e) => e.supplierId === input.supplierId && e.kind === 'PAYMENT')
        .reduce((a, e) => a + e.amount, 0);
      const outstanding = owed - paid;
      if (input.amount > outstanding + 1e-9) {
        throw new DemoFinanceError(
          `Payment exceeds the outstanding balance of ${outstanding}`,
          'VALIDATION',
        );
      }
    } else if (input.kind !== 'OWED') {
      throw new DemoFinanceError('Kind must be OWED or PAYMENT', 'VALIDATION');
    }
    const rec: SupplierLedgerEntry = {
      id: uid(),
      businessId,
      supplierId: input.supplierId,
      supplierName: supplier.name,
      kind: input.kind,
      amount: input.amount,
      currency: 'ETB',
      method: input.kind === 'PAYMENT' ? input.method : undefined,
      occurredAt: input.occurredAt ?? now(),
      reference: this.nextReference('SPL', data.supplierLedger.length),
      notes: input.notes?.trim() || undefined,
      recordedBy: this.actor.displayName,
      createdAt: now(),
    };
    data.supplierLedger.push(rec);
    this.save(businessId, data);
    return rec;
  }

  // -- Financial activity feed -------------------------------------------------------

  async getFinancialActivity(
    businessId: string,
    query: FinancialActivityQuery = {},
  ): Promise<FinancialActivityPage> {
    this.requireRead();
    const scope = this.branchScope(query);
    const data = this.businessData(businessId);
    const type = query.type && query.type !== 'all' ? query.type : null;
    const q = query.q?.trim().toLowerCase();

    const entries: FinancialActivityEntry[] = [];
    const push = (e: FinancialActivityEntry) => {
      if (type && e.kind !== type) return;
      if (q && !`${e.label} ${e.reference ?? ''} ${e.branchName ?? ''}`.toLowerCase().includes(q))
        return;
      entries.push(e);
    };

    const [{ sales, returns }, ledgerNamed] = await Promise.all([
      this.loadSales(businessId),
      this.withSupplierNames(businessId, data.supplierLedger),
    ]);

    for (const s of sales) {
      if (!inRange(s.createdAt, query.from, query.to)) continue;
      if (scope.in && !scope.in.includes(s.branchId)) continue;
      push({
        id: `sale:${s.id}`,
        kind: 'sale',
        label: `Sale ${s.receiptNo}`,
        reference: s.receiptNo,
        amount: s.total,
        currency: 'ETB',
        status: 'COMPLETED',
        branchId: s.branchId,
        branchName: await this.deps.getBranchName?.(s.branchId),
        at: s.createdAt,
      });
    }
    for (const r of returns) {
      if (!inRange(r.createdAt, query.from, query.to)) continue;
      if (scope.in && !scope.in.includes(r.branchId)) continue;
      push({
        id: `refund:${r.id}`,
        kind: 'refund',
        label: `Refund ${r.receiptNo}`,
        amount: -r.refundAmount,
        currency: 'ETB',
        status: 'APPROVED',
        branchId: r.branchId,
        branchName: await this.deps.getBranchName?.(r.branchId),
        at: r.createdAt,
      });
    }
    for (const e of data.expenses) {
      if (e.status !== 'ACTIVE') continue;
      if (!inRange(e.expenseDate, query.from, query.to)) continue;
      if (!this.inBranchScope(e.branchId, scope)) continue;
      push({
        id: `expense:${e.id}`,
        kind: 'expense',
        label: e.title,
        reference: e.reference ?? e.receiptRef,
        amount: -e.amount,
        currency: 'ETB',
        status: e.status,
        branchId: e.branchId,
        branchName: e.branchName ?? (e.branchId ? await this.deps.getBranchName?.(e.branchId) : undefined),
        at: `${e.expenseDate}T00:00:00.000Z`,
      });
    }
    for (const r of data.salaryRecords) {
      for (const p of r.payments) {
        if (!inRange(p.paidAt, query.from, query.to)) continue;
        push({
          id: `salary_payment:${p.id}`,
          kind: 'salary_payment',
          label: `Salary — ${r.employeeName}`,
          reference: p.reference ?? `${r.periodType} ${r.periodKey}`,
          amount: -p.amount,
          currency: 'ETB',
          status: 'PAID',
          branchId: null,
          at: p.paidAt,
        });
      }
    }
    // PO-tied supplier payments.
    for (const [poId, payments] of Object.entries(data.supplierPayments)) {
      let order: { supplierName?: string; poNumber?: string; branchId?: string } | null = null;
      try {
        order = await this.deps.purchasing.getOrder(businessId, poId);
      } catch {
        /* order may be gone in demo */
      }
      for (const p of payments) {
        const at = p.paidAt ?? '';
        if (!inRange(at, query.from, query.to)) continue;
        if (order?.branchId && scope.in && !scope.in.includes(order.branchId)) continue;
        push({
          id: `supplier_payment:${p.id ?? poId}`,
          kind: 'supplier_payment',
          label: `Supplier payment — ${order?.supplierName ?? 'Supplier'}`,
          reference: p.reference ?? p.number,
          amount: -p.amount,
          currency: 'ETB',
          status: 'PAID',
          branchId: order?.branchId ?? null,
          branchName: order?.branchId ? await this.deps.getBranchName?.(order.branchId) : undefined,
          at,
        });
      }
    }
    // Standalone supplier-ledger payments (not PO-tied).
    for (const l of ledgerNamed) {
      if (l.kind !== 'PAYMENT') continue;
      if (!inRange(l.occurredAt, query.from, query.to)) continue;
      if (!this.businessWide()) continue; // business-wide only, like the API
      push({
        id: `supplier_ledger:${l.id}`,
        kind: 'supplier_payment',
        label: `Supplier payment — ${l.supplierName ?? l.supplierId}`,
        reference: l.reference,
        amount: -l.amount,
        currency: l.currency,
        status: 'RECORDED',
        branchId: null,
        at: l.occurredAt,
      });
    }
    for (const c of data.cashEntries) {
      if (!inRange(c.occurredAt, query.from, query.to)) continue;
      if (!this.inBranchScope(c.branchId, scope)) continue;
      const isIn = c.direction === 'IN';
      push({
        id: `cash_entry:${c.id}`,
        kind: isIn ? 'cash_in' : 'cash_out',
        label: `Cash ${isIn ? 'in' : 'out'} — ${c.reason}`,
        reference: c.reference,
        amount: isIn ? c.amount : -c.amount,
        currency: c.currency,
        status: 'RECORDED',
        branchId: c.branchId,
        branchName: c.branchName ?? (await this.deps.getBranchName?.(c.branchId)),
        at: c.occurredAt,
      });
    }

    entries.sort((a, b) => b.at.localeCompare(a.at));
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? 50));
    return {
      items: entries.slice((page - 1) * pageSize, page * pageSize),
      total: entries.length,
      page,
      pageSize,
    };
  }
}
