import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoFinanceService, DemoFinanceError } from './demo-finance.service';
import type { ReportsActor } from '../../reports/api/demo-reports.service';

const owner: ReportsActor = {
  userId: 'u1',
  displayName: 'Owner',
  permissions: ['reports.view', 'expenses.manage', 'employees.manage', 'purchasing.manage'],
  branchIds: ['b1'],
};

const manager: ReportsActor = {
  userId: 'u2',
  displayName: 'Manager',
  permissions: ['reports.branch'],
  branchIds: ['b1'],
};

function makeDeps() {
  return {
    sales: {
      listSales: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 200 }),
      listReturns: vi.fn().mockResolvedValue([]),
    },
    purchasing: {
      listOrders: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 }),
      getOrder: vi.fn(),
    },
    catalog: {
      listProducts: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 200 }),
    },
    employees: {
      get: vi.fn().mockRejectedValue(new Error('not found')),
    },
  } as never;
}

beforeEach(() => window.localStorage.clear());

describe('DemoFinanceService — expenses', () => {
  it('creates and lists an expense; void excludes it from totals', async () => {
    const svc = new DemoFinanceService(owner, makeDeps());
    const rec = await svc.createExpense('biz-1', {
      title: 'Rent',
      category: 'RENT',
      amount: 5000,
      expenseDate: '2026-12-01',
    });
    expect(rec.status).toBe('ACTIVE');
    const page = await svc.listExpenses('biz-1');
    expect(page.totalAmount).toBe(5000);
    await svc.voidExpense('biz-1', rec.id);
    const after = await svc.listExpenses('biz-1', { status: 'all' });
    expect(after.totalAmount).toBe(0);
  });

  it('rejects expense writes for non-owner roles', async () => {
    const svc = new DemoFinanceService(manager, makeDeps());
    await expect(
      svc.createExpense('biz-1', {
        title: 'x',
        category: 'OTHER',
        amount: 1,
        expenseDate: '2026-12-01',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('DemoFinanceService — salary', () => {
  it('one obligation per period; partial + final payments never double-count', async () => {
    const svc = new DemoFinanceService(owner, makeDeps());
    await svc.setSalaryTerms('biz-1', 'emp-1', { salaryType: 'MONTHLY', salaryAmount: 10000 });
    const rec = await svc.upsertSalaryRecord('biz-1', 'emp-1', {
      periodType: 'MONTHLY',
      periodKey: '2026-12',
    });
    expect(rec.amountDue).toBe(10000);
    // Replay same period → same record, no duplicate.
    const again = await svc.upsertSalaryRecord('biz-1', 'emp-1', {
      periodType: 'MONTHLY',
      periodKey: '2026-12',
    });
    expect(again.id).toBe(rec.id);

    const partial = await svc.recordSalaryPayment('biz-1', rec.id, { amount: 4000 });
    expect(partial.amountPaid).toBe(4000);
    expect(partial.status).toBe('PARTIAL');
    const final = await svc.recordSalaryPayment('biz-1', rec.id, { amount: 6000 });
    expect(final.amountPaid).toBe(10000);
    expect(final.remaining).toBe(0);
    expect(final.status).toBe('PAID');

    const overview = await svc.getFinancialOverview('biz-1');
    // Salary expense counted ONCE (10000), outstanding 0.
    expect(overview.salaryExpense).toBe(10000);
    expect(overview.outstandingSalaries).toBe(0);
  });

  it('rejects overpayment beyond the remaining balance cap', async () => {
    const svc = new DemoFinanceService(owner, makeDeps());
    const rec = await svc.upsertSalaryRecord('biz-1', 'emp-1', {
      periodType: 'DAILY',
      periodKey: '2026-12-01',
      amountDue: 500,
    });
    const over = await svc.recordSalaryPayment('biz-1', rec.id, { amount: 9999 });
    expect(over.amountPaid).toBe(500);
    expect(over.remaining).toBe(0);
  });
});

describe('DemoFinanceService — supplier payments', () => {
  function depsWithOrder(total = 20000) {
    const deps = makeDeps();
    (deps as { purchasing: { getOrder: ReturnType<typeof vi.fn> } }).purchasing.getOrder = vi
      .fn()
      .mockResolvedValue({
        id: 'po-1',
        poNumber: 'PO-0001',
        supplierId: 'sup-1',
        supplierName: 'Supplier',
        branchId: 'b1',
        status: 'ordered',
        total,
      });
    return deps;
  }

  it('records partial payments and reports the outstanding balance', async () => {
    const svc = new DemoFinanceService(owner, depsWithOrder());
    const first = await svc.recordSupplierPayment('biz-1', 'po-1', { amount: 8000 });
    expect(first.paid).toBe(8000);
    expect(first.balance).toBe(12000);
    expect(first.status).toBe('PARTIAL');
    const second = await svc.recordSupplierPayment('biz-1', 'po-1', { amount: 12000 });
    expect(second.status).toBe('PAID');
    // Supplier payments are liabilities — they must NOT appear in OpEx.
    const overview = await svc.getFinancialOverview('biz-1');
    expect(overview.operatingExpenses).toBe(0);
    expect(overview.outstandingSupplierPayments).toBe(0);
  });

  it('rejects a payment larger than the outstanding balance', async () => {
    const svc = new DemoFinanceService(owner, depsWithOrder());
    await expect(
      svc.recordSupplierPayment('biz-1', 'po-1', { amount: 25000 }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('requires purchasing permission to record payments', async () => {
    const svc = new DemoFinanceService(manager, depsWithOrder());
    await expect(
      svc.recordSupplierPayment('biz-1', 'po-1', { amount: 100 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('DemoFinanceError', () => {
  it('is an Error with a stable code', () => {
    const e = new DemoFinanceError('x', 'VALIDATION');
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe('VALIDATION');
  });
});
