import { apiRequestOrThrow, ApiHttpError, ApiRequestError } from '../../../lib/api-client';
import { OfflineQueue, getOfflineStore, type OfflineTransaction } from '../../../lib/offline';
import type { SalesService } from './sales.service';
import type {
  CheckoutInput,
  CheckoutResult,
  HandoverResult,
  RegisterBranchConfig,
  RegisterCashier,
  RegisterSession,
  RegisterSessionDetail,
  ReconciliationException,
  Sale,
  SalePage,
  SaleQuery,
  SalesReturn,
  SellableItem,
} from './sales.types';

const API_V1 = '/api/v1';

function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

const base = (b: string) => `${API_V1}/businesses/${encodeURIComponent(b)}`;
const qs = (p: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams(
    Object.entries(p).filter(([, v]) => v !== undefined && v !== '') as [string, string][],
  ).toString();
  return s ? `?${s}` : '';
};

interface ApiSaleItem extends Record<string, unknown> {
  lineId?: string;
}

interface ApiSale {
  id: string;
  businessId: string;
  branchId: string;
  receiptNo?: string;
  receiptNumber?: string;
  status: string;
  cashierName?: string;
  cashierMembershipId?: string;
  items: (ApiSaleItem & {
    variantId?: string;
    productId?: string;
    productName: string;
    productSku: string;
    variantName?: string;
    variantSku?: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
  })[];
  itemCount?: number;
  subtotal: number;
  discount: number;
  tax?: number;
  total: number;
  payments?: { method: string; amount: number; status: string }[];
  changeTotal?: number;
  clientTransactionId?: string;
  createdAt: string;
}

interface ApiRegisterSession {
  id: string;
  businessId: string;
  branchId: string;
  terminalId?: string;
  registerName?: string;
  registerCode?: string;
  cashierMembershipId?: string;
  openedBy?: string;
  openedByName?: string;
  openingFloat: number;
  openingSource?: string;
  previousShiftId?: string | null;
  closedByMembershipId?: string | null;
  closedBy?: string | null;
  closedByName?: string | null;
  closedAt?: string;
  expectedCash?: number;
  actualCash?: number;
  difference?: number;
  closingNotes?: string | null;
  requiresReview?: boolean;
  reviewedAt?: string | null;
  status: string;
  shiftStatus?: string;
  openedAt?: string;
  createdAt?: string;
}

function toRegisterSession(s: ApiRegisterSession): RegisterSession {
  const open = s.shiftStatus
    ? s.shiftStatus === 'OPEN' || s.shiftStatus === 'CLOSING'
    : s.status !== 'closed';
  return {
    id: s.id,
    businessId: s.businessId,
    branchId: s.branchId,
    terminalId: s.terminalId,
    registerName: s.registerName ?? s.registerCode ?? 'Register',
    registerCode: s.registerCode,
    openedBy: s.openedBy ?? s.cashierMembershipId ?? '',
    openedByName: s.openedByName ?? '',
    openingFloat: s.openingFloat,
    openingSource: s.openingSource,
    previousShiftId: s.previousShiftId ?? undefined,
    closedBy: s.closedBy ?? s.closedByMembershipId ?? undefined,
    closedByName: s.closedByName ?? undefined,
    closedAt: s.closedAt,
    expectedCash: s.expectedCash,
    actualCash: s.actualCash,
    difference: s.difference,
    closingNotes: s.closingNotes ?? undefined,
    requiresReview: s.requiresReview,
    reviewedAt: s.reviewedAt ?? undefined,
    shiftStatus: s.shiftStatus as RegisterSession['shiftStatus'],
    status: open ? 'open' : 'closed',
    openedAt: s.openedAt,
    createdAt: s.createdAt ?? s.openedAt ?? '',
  };
}

function toSale(s: ApiSale): Sale {
  const pay = s.payments?.[0];
  const method = ((pay?.method ?? 'CASH').toLowerCase() === 'cash' ? 'cash' : 'card') as
    'cash' | 'card';
  const cashAmount = (s.payments ?? [])
    .filter((p) => p.method === 'CASH')
    .reduce((a, p) => a + p.amount, 0);
  return {
    id: s.id,
    receiptNo: s.receiptNo ?? s.receiptNumber ?? s.id,
    businessId: s.businessId,
    branchId: s.branchId,
    cashierId: s.cashierMembershipId ?? '',
    cashierName: s.cashierName ?? 'system',
    items: s.items.map((i) => ({
      lineId: (i as { lineId?: string }).lineId,
      productId: i.productId ?? '',
      variantId: i.variantId,
      productName: i.productName,
      productSku: i.productSku,
      variantName: i.variantName,
      variantSku: i.variantSku,
      qty: i.qty,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
    })),
    itemCount: s.itemCount ?? s.items.reduce((a, i) => a + i.qty, 0),
    subtotal: s.subtotal,
    discount: s.discount,
    tax: s.tax ?? 0,
    total: s.total,
    payment: {
      method,
      amountTendered: pay?.amount,
      changeGiven: s.changeTotal ?? 0,
      status: pay?.status === 'CAPTURED' ? 'completed' : 'simulated',
    },
    cashAmount: cashAmount > 0 ? cashAmount : undefined,
    status: s.status === 'voided' ? 'voided' : 'completed',
    clientTransactionId: s.clientTransactionId,
    syncStatus: s.clientTransactionId ? 'synced' : 'synced',
    createdAt: s.createdAt,
  };
}

/**
 * Real Platform POS service — maps the SalesService port onto
 * /api/v1/businesses/{id}/sales + /pos/sellable. Checkout is atomic
 * server-side (sale + stock deduction + payment + receipt in one tx).
 *
 * Offline foundation: when the API is unreachable (network/timeout, not a
 * server rejection), the checkout is persisted to the durable OfflineQueue
 * with a stable clientTransactionId and returned as queuedOffline — it is
 * NEVER presented as server-confirmed. syncPending() drains the queue by
 * replaying each sale through checkout with its original idempotency key;
 * the server dedupes via (offlineDeviceId, operationId)/idempotencyKey.
 */
export class ApiSalesService implements SalesService {
  private readonly queue = new OfflineQueue(getOfflineStore());

  private async get<T>(path: string): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path));
  }

  private async post<T>(path: string, body?: unknown): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path, { method: 'POST', body: body ?? {} }));
  }

  private async put<T>(path: string, body?: unknown): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path, { method: 'PUT', body: body ?? {} }));
  }

  private async patch<T>(path: string, body?: unknown): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path, { method: 'PATCH', body: body ?? {} }));
  }

  async listSellable(businessId: string, branchId: string): Promise<SellableItem[]> {
    const rows = await this.get<
      {
        productId: string;
        variantId?: string;
        name: string;
        sku: string;
        variantName?: string;
        variantSku?: string;
        categoryId?: string;
        industry?: string;
        price: number;
        unit?: string;
        available: number;
        lowStock?: boolean;
        outOfStock?: boolean;
      }[]
    >(`${base(businessId)}/pos/sellable${qs({ branchId })}`);
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      productId: r.productId,
      variantId: r.variantId,
      name: r.name,
      sku: r.sku,
      variantName: r.variantName,
      variantSku: r.variantSku,
      categoryId: r.categoryId,
      industry: r.industry ?? '',
      price: r.price,
      unit: r.unit ?? 'unit',
      available: r.available,
      lowStock: r.lowStock ?? false,
      outOfStock: r.outOfStock ?? false,
    }));
  }

  // -- Register sessions -------------------------------------------------------

  async listSessions(businessId: string): Promise<RegisterSession[]> {
    const res = await this.get<{ items: ApiRegisterSession[] } | ApiRegisterSession[]>(
      `${base(businessId)}/register-sessions${qs({ pageSize: 100 })}`,
    );
    const items = Array.isArray(res) ? res : (res.items ?? []);
    return items.map(toRegisterSession);
  }

  async getSessionDetail(businessId: string, sessionId: string): Promise<RegisterSessionDetail> {
    const res = await this.get<
      ApiRegisterSession & {
        handovers?: {
          id: string;
          fromMembershipId: string;
          toMembershipId: string;
          expectedCash: number;
          actualCash: number;
          variance: number;
          notes?: string;
          createdAt: string;
        }[];
      }
    >(`${base(businessId)}/register-sessions/${encodeURIComponent(sessionId)}`);
    const { handovers, ...session } = res;
    return {
      session: toRegisterSession(session),
      handovers: (handovers ?? []).map((h) => ({
        id: h.id,
        fromMembershipId: h.fromMembershipId,
        toMembershipId: h.toMembershipId,
        expectedCash: h.expectedCash,
        actualCash: h.actualCash,
        variance: h.variance,
        notes: h.notes,
        createdAt: h.createdAt,
      })),
    };
  }

  async getOpenSession(businessId: string, branchId: string): Promise<RegisterSession | null> {
    const session = await this.get<ApiRegisterSession | null>(
      `${base(businessId)}/branches/${encodeURIComponent(branchId)}/register-sessions/current`,
    );
    return session ? toRegisterSession(session) : null;
  }

  async ensureSession(businessId: string, branchId: string): Promise<RegisterSession> {
    const session = await this.post<ApiRegisterSession>(
      `${base(businessId)}/branches/${encodeURIComponent(branchId)}/register-sessions/ensure`,
      {},
    );
    return toRegisterSession(session);
  }

  async openSession(
    businessId: string,
    input: { branchId: string; registerName?: string; openingFloat?: number },
  ): Promise<RegisterSession> {
    const session = await this.post<ApiRegisterSession>(
      `${base(businessId)}/branches/${encodeURIComponent(input.branchId)}/register-sessions`,
      input.openingFloat === undefined ? {} : { openingFloat: input.openingFloat },
    );
    return toRegisterSession(session);
  }

  async closeSession(
    businessId: string,
    sessionId: string,
    input: { actualCash: number; notes?: string },
  ): Promise<RegisterSession> {
    const session = await this.post<ApiRegisterSession>(
      `${base(businessId)}/register-sessions/${encodeURIComponent(sessionId)}/close`,
      { actualCash: input.actualCash, notes: input.notes },
    );
    return toRegisterSession(session);
  }

  async recordMovement(
    businessId: string,
    sessionId: string,
    input: { type: 'CASH_IN' | 'CASH_OUT'; amount: number; reason?: string },
  ): Promise<void> {
    await this.post(
      `${base(businessId)}/register-sessions/${encodeURIComponent(sessionId)}/movements`,
      input,
    );
  }

  async handoverSession(
    businessId: string,
    sessionId: string,
    input: { toMembershipId: string; actualCash: number; notes?: string },
  ): Promise<HandoverResult> {
    const res = await this.post<{
      handover: {
        id: string;
        fromShiftId: string;
        toShiftId: string;
        fromMembershipId: string;
        toMembershipId: string;
        expectedCash: number;
        actualCash: number;
        variance: number;
        notes?: string;
        createdAt: string;
      };
      fromSession: ApiRegisterSession;
      toSession: ApiRegisterSession;
    }>(`${base(businessId)}/register-sessions/${encodeURIComponent(sessionId)}/handover`, input);
    return {
      handover: res.handover,
      fromSession: toRegisterSession(res.fromSession),
      toSession: toRegisterSession(res.toSession),
    };
  }

  async listOpenSessions(businessId: string, branchId?: string): Promise<RegisterSession[]> {
    const rows = await this.get<ApiRegisterSession[] | { items: ApiRegisterSession[] }>(
      `${base(businessId)}/register-sessions/open${qs({ branchId })}`,
    );
    const items = Array.isArray(rows) ? rows : (rows.items ?? []);
    return items.map(toRegisterSession);
  }

  async listRegisterCashiers(businessId: string, branchId: string): Promise<RegisterCashier[]> {
    return this.get<RegisterCashier[]>(
      `${base(businessId)}/branches/${encodeURIComponent(branchId)}/register-cashiers`,
    );
  }

  async getRegisterConfig(businessId: string, branchId: string): Promise<RegisterBranchConfig> {
    return this.get<RegisterBranchConfig>(
      `${base(businessId)}/branches/${encodeURIComponent(branchId)}/register-config`,
    );
  }

  async updateRegisterConfig(
    businessId: string,
    branchId: string,
    input: Partial<{
      autoOpen: boolean;
      openingFloat: number | null;
      varianceReviewThreshold: number;
      staleHours: number;
    }>,
  ): Promise<RegisterBranchConfig> {
    // The PUT response omits the terminals list — refetch the full config.
    await this.put(
      `${base(businessId)}/branches/${encodeURIComponent(branchId)}/register-config`,
      input,
    );
    return this.getRegisterConfig(businessId, branchId);
  }

  async updateTerminal(
    businessId: string,
    branchId: string,
    terminalId: string,
    input: { name?: string; defaultOpeningFloat?: number | null },
  ): Promise<RegisterBranchConfig['terminals'][number]> {
    return this.patch<RegisterBranchConfig['terminals'][number]>(
      `${base(businessId)}/branches/${encodeURIComponent(branchId)}/pos-terminals/${encodeURIComponent(terminalId)}`,
      input,
    );
  }

  async checkout(businessId: string, input: CheckoutInput): Promise<CheckoutResult> {
    const clientTransactionId =
      input.clientTransactionId ??
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `tx-${Date.now()}`);
    const toBackendMethod = (m: string) => (m === 'cash' ? 'CASH' : 'CARD');
    const body = {
      lines: input.lines.map((l) => ({
        variantId: l.variantId ?? l.productId, // productId fallback rejected server-side if invalid
        quantity: l.qty,
      })),
      ...(input.payments?.length
        ? {
            payments: input.payments.map((p) => ({
              method: toBackendMethod(p.method),
              amount: p.amount,
              amountTendered: p.amountTendered,
            })),
          }
        : {
            payment: {
              method: toBackendMethod(input.payment.method),
              amountTendered: input.payment.amountTendered,
            },
          }),
      discount: input.payments?.length ? undefined : input.payment.discount,
      idempotencyKey: clientTransactionId,
      clientTransactionId,
      shiftId: input.registerSessionId,
    };
    try {
      const sale = toSale(
        await this.post<ApiSale>(`${base(businessId)}/branches/${input.branchId}/sales`, body),
      );
      return { sale, queuedOffline: false };
    } catch (error) {
      // Only queue on transport failure — never on server rejection.
      if (
        error instanceof ApiRequestError &&
        (error.kind === 'network' || error.kind === 'timeout')
      ) {
        await this.queue.enqueue({
          kind: 'sale',
          clientTransactionId,
          businessId,
          branchId: input.branchId,
          payload: { businessId, branchId: input.branchId, body },
        });
        return {
          sale: {
            id: clientTransactionId,
            receiptNo: 'PENDING',
            businessId,
            branchId: input.branchId,
            cashierId: '',
            cashierName: '',
            items: [],
            itemCount: 0,
            subtotal: 0,
            discount: 0,
            tax: 0,
            total: 0,
            payment: { method: input.payment.method, status: 'simulated' },
            status: 'completed',
            clientTransactionId,
            syncStatus: 'pending_sync',
            createdAt: new Date().toISOString(),
          },
          queuedOffline: true,
        };
      }
      throw error;
    }
  }

  async listSales(businessId: string, query: SaleQuery = {}): Promise<SalePage> {
    const syncFilter =
      query.syncStatus && query.syncStatus !== 'all' ? query.syncStatus : null;
    // Pending/rejected offline sales exist only in the local queue — the
    // server never saw them, so those filters are answered locally.
    if (syncFilter === 'pending_sync' || syncFilter === 'rejected') {
      return this.listQueuedSales(businessId, query, syncFilter);
    }
    const res = await this.get<{ items: ApiSale[]; total: number } | ApiSale[]>(
      `${base(businessId)}/sales${qs({
        branchId: query.branchId,
        q: query.q,
        method: query.method && query.method !== 'all' ? query.method.toUpperCase() : undefined,
        status: query.status && query.status !== 'all' ? query.status.toUpperCase() : undefined,
        cashierMembershipId: query.cashierId,
        from: query.from,
        to: query.to,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    const items = (Array.isArray(res) ? res : (res.items ?? [])).map(toSale);
    const total = Array.isArray(res) ? items.length : (res.total ?? items.length);
    return { items, total, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
  }

  /**
   * Sale-shaped view of local offline-queue records for the sync-status
   * filters. Queued sales carry only the checkout payload (no catalog
   * snapshots or cashier identity), so unknown fields render as placeholders
   * and the cashier filter cannot be applied to them.
   */
  private async listQueuedSales(
    businessId: string,
    query: SaleQuery,
    syncStatus: 'pending_sync' | 'rejected',
  ): Promise<SalePage> {
    const states =
      syncStatus === 'pending_sync' ? ['pending', 'syncing'] : ['rejected', 'conflict'];
    let items = (await this.queue.list())
      .filter((t) => t.businessId === businessId && states.includes(t.state))
      .map((t) => this.queuedTxToSale(t));

    if (query.branchId) items = items.filter((s) => s.branchId === query.branchId);
    if (query.method && query.method !== 'all') {
      items = items.filter((s) => s.payment.method === query.method);
    }
    if (query.status && query.status !== 'all') {
      items = items.filter((s) => s.status === query.status);
    }
    if (query.from) items = items.filter((s) => s.createdAt >= query.from!);
    if (query.to) items = items.filter((s) => s.createdAt <= `${query.to}T23:59:59.999Z`);
    const q = query.q?.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (s) =>
          s.receiptNo.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          (s.clientTransactionId ?? '').toLowerCase().includes(q),
      );
    }

    const dir = query.sort?.startsWith('-') ? -1 : 1;
    const sortKey = (query.sort ?? '-date').replace(/^-/, '');
    items = [...items].sort((a, b) => compareQueuedSales(a, b, sortKey) * dir);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 20));
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
  }

  private queuedTxToSale(tx: OfflineTransaction): Sale {
    const payload = tx.payload as {
      branchId?: string;
      body?: {
        lines?: { variantId?: string; quantity?: number }[];
        payment?: { method?: string; amount?: number; amountTendered?: number };
        payments?: { method?: string; amount?: number; amountTendered?: number }[];
        discount?: number;
      };
    };
    const body = payload.body ?? {};
    const parts = body.payments?.length
      ? body.payments
      : body.payment
        ? [body.payment]
        : [];
    const method = (parts.some((p) => p.method === 'CASH') ? 'cash' : 'card') as
      | 'cash'
      | 'card';
    const total = parts.reduce((a, p) => a + (p.amount ?? 0), 0);
    const cashAmount = parts
      .filter((p) => p.method === 'CASH')
      .reduce((a, p) => a + (p.amount ?? 0), 0);
    return {
      id: tx.clientTransactionId,
      receiptNo: `PENDING-${tx.clientTransactionId.slice(-6).toUpperCase()}`,
      businessId: tx.businessId,
      branchId: payload.branchId ?? tx.branchId,
      cashierId: '',
      cashierName: '—',
      items: (body.lines ?? []).map((l) => ({
        productId: l.variantId ?? '',
        variantId: l.variantId,
        productName: '—',
        productSku: '',
        qty: l.quantity ?? 0,
        unitPrice: 0,
        lineTotal: 0,
      })),
      itemCount: (body.lines ?? []).reduce((a, l) => a + (l.quantity ?? 0), 0),
      subtotal: total,
      discount: body.discount ?? 0,
      tax: 0,
      total,
      payment: {
        method,
        amountTendered: parts.find((p) => p.method === 'CASH')?.amountTendered,
        status: 'simulated',
      },
      cashAmount: cashAmount > 0 ? cashAmount : undefined,
      status: 'completed',
      clientTransactionId: tx.clientTransactionId,
      syncStatus: tx.state === 'rejected' || tx.state === 'conflict' ? 'rejected' : 'pending_sync',
      createdAt: tx.createdAt,
    };
  }

  async getSale(businessId: string, saleId: string): Promise<Sale | null> {
    try {
      return toSale(await this.get<ApiSale>(`${base(businessId)}/sales/${saleId}`));
    } catch {
      return null;
    }
  }

  async resetDemoData(): Promise<void> {
    throw new Error('resetDemoData is only available in Demo Mode');
  }

  async listReturns(businessId: string): Promise<SalesReturn[]> {
    const rows = await this.get<
      {
        id: string;
        businessId: string;
        branchId: string;
        saleId: string;
        receiptNo?: string;
        status: string;
        lines: { productName: string; qty: number; reason?: string }[];
        createdAt: string;
      }[]
    >(`${base(businessId)}/returns`);
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      id: r.id,
      businessId: r.businessId,
      branchId: r.branchId,
      saleId: r.saleId,
      receiptNo: r.receiptNo ?? '',
      status: r.status === 'rejected' ? 'rejected' : 'approved',
      lines: (r.lines ?? []).map((l) => ({
        productId: '',
        productName: l.productName,
        productSku: '',
        qty: l.qty,
        reason: l.reason ?? '',
        resellable: true,
      })),
      refundMethod: 'cash',
      refundAmount: 0,
      createdBy: '',
      createdByName: 'system',
      createdAt: r.createdAt,
    }));
  }

  async getReturn(businessId: string, returnId: string): Promise<SalesReturn | null> {
    const all = await this.listReturns(businessId);
    return all.find((r) => r.id === returnId) ?? null;
  }

  async createReturn(
    businessId: string,
    input: {
      saleId: string;
      lines: {
        productId: string;
        variantId?: string;
        qty: number;
        reason: string;
        resellable: boolean;
      }[];
      refundMethod: 'cash' | 'card';
      inspectionNotes?: string;
      exchangeNote?: string;
    },
  ): Promise<SalesReturn> {
    // Need the sale's line ids — fetch the sale first.
    const sale = await this.getSale(businessId, input.saleId);
    if (!sale) throw new Error('Sale not found');
    const lineIdFor = (productId: string, variantId?: string) =>
      sale.items.find((i) => i.productId === productId && (!variantId || i.variantId === variantId))
        ?.lineId ?? sale.items.find((i) => i.variantId === (variantId ?? productId))?.lineId;
    // ApiSale items expose lineId? Ensure mapping carries it.
    const result = await this.post<{ id: string; refundTotal: number }>(
      `${base(businessId)}/sales/${input.saleId}/returns`,
      {
        lines: input.lines.map((l) => ({
          saleLineId: lineIdFor(l.productId, l.variantId) ?? l.variantId ?? l.productId,
          quantity: l.qty,
          reason: l.reason,
          restock: l.resellable,
        })),
        refundMethod: input.refundMethod === 'card' ? 'CARD' : 'CASH',
        idempotencyKey: `ret-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      },
    );
    return {
      id: result.id,
      businessId,
      branchId: sale.branchId,
      saleId: input.saleId,
      receiptNo: sale.receiptNo,
      status: 'approved',
      lines: input.lines.map((l) => ({
        productId: l.productId,
        variantId: l.variantId,
        productName: '',
        productSku: '',
        qty: l.qty,
        reason: l.reason,
        resellable: l.resellable,
      })),
      refundMethod: input.refundMethod,
      refundAmount: result.refundTotal ?? 0,
      exchangeNote: input.exchangeNote,
      inspectionNotes: input.inspectionNotes,
      createdBy: '',
      createdByName: 'system',
      createdAt: new Date().toISOString(),
    };
  }

  // -- Offline queue ---------------------------------------------------------

  async listPendingTransactions(): Promise<OfflineTransaction[]> {
    return this.queue.list();
  }

  /**
   * Drain the durable offline queue through OfflineQueue.processPending —
   * guarded state transitions (pending → syncing → synced/rejected/conflict/
   * pending-retry). Each record submits with its original
   * clientTransactionId; the server dedupes via the idempotency key so a
   * replayed submission can never double-apply. HTTP 4xx → rejected,
   * 409 → conflict, network/timeout/5xx → retryable back to pending.
   */
  async syncPending(): Promise<{ synced: number; rejected: number; remaining: number }> {
    const attempted = new Set((await this.queue.list('pending')).map((t) => t.clientTransactionId));
    await this.queue.processPending({
      submit: async (tx) => {
        const payload = (
          tx as { payload?: { businessId: string; branchId: string; body: unknown } }
        ).payload;
        if (!payload) return { outcome: 'rejected' as const, reason: 'Missing payload' };
        try {
          const res = await this.post<ApiSale>(
            `${base(payload.businessId)}/branches/${payload.branchId}/sales`,
            payload.body,
          );
          return { outcome: 'accepted' as const, serverTransactionId: res.id };
        } catch (error) {
          if (error instanceof ApiHttpError) {
            if (error.status === 409)
              return { outcome: 'conflict' as const, reason: error.message };
            if (error.status >= 400 && error.status < 500)
              return { outcome: 'rejected' as const, reason: error.message };
          }
          return {
            outcome: 'retryable' as const,
            reason: error instanceof Error ? error.message : 'Submission failed',
          };
        }
      },
    });
    const all = await this.queue.list();
    const synced = all.filter(
      (t) => attempted.has(t.clientTransactionId) && t.state === 'synced',
    ).length;
    const rejected = all.filter(
      (t) =>
        attempted.has(t.clientTransactionId) && (t.state === 'rejected' || t.state === 'conflict'),
    ).length;
    const remaining = (await this.queue.list('pending')).length;
    return { synced, rejected, remaining };
  }

  async retryTransaction(clientTransactionId: string): Promise<void> {
    // Audited revalidation: rejected/conflict → syncing (bounded by
    // MAX_REVALIDATIONS) → submit once → terminal or retryable state.
    const tx = await this.queue.get(clientTransactionId);
    if (!tx || (tx.state !== 'rejected' && tx.state !== 'conflict')) return;
    const syncing = await this.queue.markSyncing(clientTransactionId);
    if (!syncing || syncing.state !== 'syncing') return;
    const payload = (
      syncing as { payload?: { businessId: string; branchId: string; body: unknown } }
    ).payload;
    if (!payload) {
      await this.queue.markRejected(clientTransactionId, 'Missing payload');
      return;
    }
    try {
      const res = await this.post<ApiSale>(
        `${base(payload.businessId)}/branches/${payload.branchId}/sales`,
        payload.body,
      );
      await this.queue.markSynced(clientTransactionId, res.id);
    } catch (error) {
      if (error instanceof ApiHttpError && error.status >= 400 && error.status < 500) {
        await this.queue.markRejected(clientTransactionId, error.message);
      } else {
        await this.queue.markRetryable(
          clientTransactionId,
          error instanceof Error ? error.message : 'Retry failed',
        );
      }
    }
  }

  async listExceptions(): Promise<ReconciliationException[]> {
    return [];
  }

  async resolveException(): Promise<ReconciliationException> {
    throw new Error('Reconciliation exceptions are not supported by the API yet');
  }
}

function compareQueuedSales(a: Sale, b: Sale, sort: string): number {
  switch (sort) {
    case 'date':
      return a.createdAt.localeCompare(b.createdAt);
    case 'total':
      return a.total - b.total;
    case 'receipt':
      return a.receiptNo.localeCompare(b.receiptNo);
    default:
      return 0;
  }
}
