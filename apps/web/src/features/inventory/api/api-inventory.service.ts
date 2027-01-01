import { apiRequestOrThrow } from '../../../lib/api-client';
import type { InventoryService } from './inventory.service';
import type {
  AdjustmentInput,
  BalancePage,
  BalanceQuery,
  ExpiryReport,
  ExpiryReportInput,
  InventorySummary,
  MovementPage,
  MovementQuery,
  ReceivingInput,
  ReceivingInspectionInput,
  ReceivingRecord,
  StockBalance,
  StockMovement,
  Stocktake,
  StocktakeInput,
  StockTransfer,
  TransferInput,
} from './inventory.types';
import { ServiceModeError } from '../../../lib/service-mode';

const API_V1 = '/api/v1';

/** Unwraps {data} envelope when present; tolerates raw bodies. */
function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>)) {
    return (body as { data: T }).data;
  }
  return body as T;
}

function base(businessId: string) {
  return `${API_V1}/businesses/${encodeURIComponent(businessId)}/inventory`;
}

function qs(params: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

const MOVEMENT_TYPE_MAP: Record<string, StockMovement['type']> = {
  RECEIPT: 'receiving',
  SALE: 'sale',
  RETURN: 'return',
  ADJUSTMENT: 'adjustment',
  TRANSFER_OUT: 'transfer_out',
  TRANSFER_IN: 'transfer_in',
  STOCKTAKE: 'stocktake',
  LOSS: 'adjustment',
  RESERVATION_RELEASE: 'adjustment',
  RECONCILIATION: 'adjustment',
};

const REASON_TO_API: Record<AdjustmentInput['reason'], string> = {
  damaged: 'DAMAGE',
  expired: 'EXPIRY',
  lost: 'CORRECTION',
  found: 'FOUND',
  correction: 'CORRECTION',
  internal_use: 'CORRECTION',
  other: 'CORRECTION',
};

interface ApiBalance {
  id: string;
  balanceId: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  productId: string;
  variantId: string;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  categoryId?: string;
  industry?: string;
  unitName?: string;
  onHand: number;
  reserved: number;
  inTransit?: number;
  quarantined?: number;
  available?: number;
  updatedAt: string;
}

interface ApiMovement {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  productId: string;
  variantId: string;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  type: string;
  quantityDelta: number;
  unitCost?: number | null;
  totalCost?: number | null;
  currency?: string;
  referenceType?: string;
  referenceId?: string;
  reason?: string | null;
  performedBy?: string | null;
  occurredAt: string;
  recordedAt?: string;
}

interface ApiStocktakeLine {
  lineId: string;
  variantId: string;
  batchId?: string | null;
  productId: string;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  expectedQty: number;
  countedQty?: number;
  variance?: number;
  note?: string;
}

interface ApiStocktake {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  number?: string;
  status: string;
  dbStatus?: string;
  notes?: string | null;
  createdBy?: string | null;
  reviewedBy?: string | null;
  lines: ApiStocktakeLine[];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

interface ApiTransferLine {
  lineId: string;
  variantId: string;
  productId: string;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  qty: number;
  dispatchedQty?: number;
  receivedQty?: number;
  acceptedQty?: number;
  rejectedQty?: number;
}

interface ApiTransfer {
  id: string;
  businessId: string;
  number?: string;
  fromBranchId: string;
  fromBranchName?: string;
  toBranchId: string;
  toBranchName?: string;
  status: string;
  notes?: string | null;
  requestedBy?: string | null;
  approvedBy?: string | null;
  lines: ApiTransferLine[];
  createdAt: string;
  approvedAt?: string;
  dispatchedAt?: string;
  receivedAt?: string;
}

interface ApiReceiptLine {
  variantId: string;
  productId: string;
  productName?: string;
  productSku?: string;
  variantName?: string;
  variantSku?: string;
  expectedQty: number;
  deliveredQty: number;
  acceptedQty: number;
  rejectedQty: number;
  batchId?: string | null;
  batchNumber?: string | null;
  expiryDate?: string | null;
  unitCost?: number | null;
}

interface ApiReceipt {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  status: string;
  reference?: string | null;
  notes?: string | null;
  reason?: string | null;
  supplierReference?: string | null;
  createdBy?: string | null;
  createdAt: string;
  lines: ApiReceiptLine[];
}

interface ApiBatch {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  variantId: string;
  productId: string;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  batchNumber: string;
  expiryDate?: string | null;
  quantityReceived: number;
  quantityRemaining: number;
  status: string;
  unitCost?: number;
  currency?: string;
}

const STOCKTAKE_STATUS: Record<string, Stocktake['status']> = {
  draft: 'draft',
  in_progress: 'in_progress',
  pending_review: 'pending_review',
  completed: 'completed',
  cancelled: 'cancelled',
};

const TRANSFER_STATUS: Record<string, StockTransfer['status']> = {
  draft: 'draft',
  requested: 'requested',
  approved: 'approved',
  in_transit: 'in_transit',
  received: 'received',
  cancelled: 'cancelled',
};

function toBalance(b: ApiBalance): StockBalance {
  return {
    id: b.id,
    businessId: b.businessId,
    branchId: b.branchId,
    productId: b.productId,
    variantId: b.variantId,
    productName: b.productName,
    productSku: b.productSku,
    variantName: b.variantName,
    variantSku: b.variantSku,
    categoryId: b.categoryId,
    industry: b.industry ?? '',
    onHand: b.onHand,
    reserved: b.reserved,
    quarantined: b.quarantined ?? 0,
    reorderLevel: undefined,
    updatedAt: b.updatedAt,
  };
}

function toMovement(m: ApiMovement): StockMovement {
  return {
    id: m.id,
    businessId: m.businessId,
    branchId: m.branchId,
    productId: m.productId,
    variantId: m.variantId,
    type: MOVEMENT_TYPE_MAP[m.type] ?? 'adjustment',
    qtyDelta: m.quantityDelta,
    onHandBefore: 0,
    onHandAfter: 0,
    reason: m.reason ?? undefined,
    referenceId: m.referenceId,
    referenceType: 'manual',
    performedBy: m.performedBy ?? 'system',
    productName: m.productName,
    productSku: m.productSku,
    variantName: m.variantName,
    createdAt: m.occurredAt,
  };
}

function toStocktake(s: ApiStocktake): Stocktake {
  return {
    id: s.id,
    number: s.number,
    businessId: s.businessId,
    branchId: s.branchId,
    status: STOCKTAKE_STATUS[s.status] ?? 'draft',
    scope: 'full',
    createdBy: s.createdBy ?? 'system',
    reviewedBy: s.reviewedBy ?? undefined,
    notes: s.notes ?? undefined,
    lines: s.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      productName: l.productName,
      productSku: l.productSku,
      variantName: l.variantName,
      expectedQty: l.expectedQty,
      countedQty: l.countedQty,
      variance: l.variance,
      note: l.note,
    })),
    createdAt: s.createdAt,
    startedAt: s.startedAt,
    submittedAt: undefined,
    completedAt: s.completedAt,
  };
}

function toTransfer(t: ApiTransfer): StockTransfer {
  return {
    id: t.id,
    number: t.number,
    businessId: t.businessId,
    fromBranchId: t.fromBranchId,
    toBranchId: t.toBranchId,
    status: TRANSFER_STATUS[t.status] ?? 'draft',
    lines: t.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      productName: l.productName,
      productSku: l.productSku,
      variantName: l.variantName,
      qty: l.qty,
    })),
    requestedBy: t.requestedBy ?? 'system',
    approvedBy: t.approvedBy ?? undefined,
    notes: t.notes ?? undefined,
    createdAt: t.createdAt,
    approvedAt: t.approvedAt,
    dispatchedAt: t.dispatchedAt,
    receivedAt: t.receivedAt,
  };
}

function toReceipt(r: ApiReceipt): ReceivingRecord {
  return {
    id: r.id,
    businessId: r.businessId,
    branchId: r.branchId,
    reference: r.reference ?? undefined,
    status: r.status === 'completed' ? 'completed' : 'inspected',
    lines: r.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      productName: l.productName ?? '',
      productSku: l.productSku ?? '',
      variantName: l.variantName,
      expectedQty: l.expectedQty,
      deliveredQty: l.deliveredQty,
      acceptedQty: l.acceptedQty,
      rejectedQty: l.rejectedQty,
      unitCost: l.unitCost ?? undefined,
      batchNumber: l.batchNumber ?? undefined,
      expiryDate: l.expiryDate ?? undefined,
    })),
    createdBy: r.createdBy ?? 'system',
    notes: r.notes ?? undefined,
    createdAt: r.createdAt,
  };
}

function batchToExpiry(b: ApiBatch): ExpiryReport {
  const status =
    b.status === 'QUARANTINED'
      ? 'quarantined'
      : b.status === 'EXPIRED' || b.status === 'DISPOSED'
        ? 'disposed'
        : b.status === 'DEPLETED'
          ? 'released'
          : 'reported';
  return {
    id: `batch:${b.id}`,
    businessId: b.businessId,
    branchId: b.branchId,
    productId: b.productId,
    variantId: b.variantId,
    productName: b.productName,
    productSku: b.productSku,
    variantName: b.variantName,
    batchLabel: b.batchNumber,
    expiryDate: b.expiryDate ?? undefined,
    reportedQty: b.quantityRemaining,
    status,
    reportedBy: 'system',
    quarantinedQty: b.status === 'QUARANTINED' ? b.quantityRemaining : 0,
    createdAt: '',
  };
}

let idempotencyCounter = 0;
function idemKey(prefix: string): string {
  idempotencyCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idempotencyCounter}`;
}

/**
 * Real Platform inventory service — maps the InventoryService port onto
 * /api/v1/businesses/{id}/inventory/*. Demo IndexedDB is never touched;
 * all stock changes are server-side, transactional and audited.
 *
 * Notes on mapping:
 *  - Product-level calls resolve to the product's default variant server-side.
 *  - Receipts post stock immediately; inspectReceiving records rejected
 *    quantities as negative ADJUSTMENT movements.
 *  - Expiry reports are batch-centric: batch:{id} ids quarantine/release the
 *    lot directly; reportExpiry creates an EXPIRY_RISK alert server-side is
 *    NOT supported — instead it quarantines via the batch endpoint when a
 *    matching batch exists (see reportExpiry).
 */
export class ApiInventoryService implements InventoryService {
  private async get<T>(path: string): Promise<T> {
    const body = await apiRequestOrThrow<unknown>(path);
    return unwrap<T>(body);
  }

  private async post<T>(path: string, body?: unknown): Promise<T> {
    const res = await apiRequestOrThrow<unknown>(path, {
      method: 'POST',
      body: body ?? {},
    });
    return unwrap<T>(res);
  }

  // -- Balances ------------------------------------------------------------

  async listBalances(businessId: string, query: BalanceQuery = {}): Promise<BalancePage> {
    const page = await this.get<ApiBalance[]>(
      `${base(businessId)}/balances${qs({
        branchId: query.branchId,
        q: query.q,
        categoryId: query.categoryId,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    const items = (
      Array.isArray(page) ? page : ((page as unknown as { items: ApiBalance[] }).items ?? [])
    ).map(toBalance);
    const total = Array.isArray(page)
      ? items.length
      : ((page as unknown as { total?: number }).total ?? items.length);
    return {
      items,
      total,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    };
  }

  async getBalance(
    businessId: string,
    branchId: string,
    productId: string,
    variantId?: string,
  ): Promise<StockBalance | null> {
    try {
      const b = await this.get<ApiBalance>(
        `${base(businessId)}/balances/lookup${qs({ branchId, productId, variantId })}`,
      );
      return b ? toBalance(b) : null;
    } catch {
      return null;
    }
  }

  // -- Adjustments & movements ----------------------------------------------

  async adjustStock(businessId: string, input: AdjustmentInput): Promise<StockMovement> {
    const result = await this.post<{ lines: { movementId: string }[] }>(
      `${base(businessId)}/branches/${input.branchId}/adjustments`,
      {
        lines: [
          {
            variantId: input.variantId,
            quantityDelta: input.qtyDelta,
            reason: REASON_TO_API[input.reason] ?? 'CORRECTION',
            reasonText: input.notes ?? input.reason,
          },
        ],
        idempotencyKey: idemKey('adj'),
      },
    );
    // Fetch the movement back for the full audit shape.
    const page = await this.listMovements(businessId, {
      branchId: input.branchId,
      pageSize: 5,
    });
    const movementId = result.lines?.[0]?.movementId;
    const found = page.items.find((m) => m.id === movementId) ?? page.items[0];
    if (!found) throw new Error('Adjustment posted but movement not found');
    return found;
  }

  async listMovements(businessId: string, query: MovementQuery = {}): Promise<MovementPage> {
    const res = await this.get<{ items: ApiMovement[]; total: number } | ApiMovement[]>(
      `${base(businessId)}/movements${qs({
        branchId: query.branchId,
        type: query.type && query.type !== 'all' ? query.type.toUpperCase() : undefined,
        from: query.from,
        to: query.to,
        q: query.q,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    const items = (Array.isArray(res) ? res : (res.items ?? [])).map(toMovement);
    const total = Array.isArray(res) ? items.length : (res.total ?? items.length);
    return { items, total, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
  }

  // -- Stocktakes ------------------------------------------------------------

  async listStocktakes(businessId: string): Promise<Stocktake[]> {
    const rows = await this.get<ApiStocktake[]>(`${base(businessId)}/stocktakes`);
    return (Array.isArray(rows) ? rows : []).map(toStocktake);
  }

  async getStocktake(businessId: string, stocktakeId: string): Promise<Stocktake | null> {
    try {
      return toStocktake(
        await this.get<ApiStocktake>(`${base(businessId)}/stocktakes/${stocktakeId}`),
      );
    } catch {
      return null;
    }
  }

  async createStocktake(businessId: string, input: StocktakeInput): Promise<Stocktake> {
    const s = await this.post<ApiStocktake>(
      `${base(businessId)}/branches/${input.branchId}/stocktakes`,
      { notes: input.notes, variantIds: undefined, idempotencyKey: idemKey('stk') },
    );
    return toStocktake(s);
  }

  async submitStocktakeCounts(
    businessId: string,
    stocktakeId: string,
    counts: { productId: string; variantId?: string; countedQty: number; note?: string }[],
  ): Promise<Stocktake> {
    // counts arrive product-scoped; the API is variant-scoped. The stocktake
    // lines carry variantId — resolve via the session's own lines.
    const session = await this.getStocktake(businessId, stocktakeId);
    if (!session) throw new Error('Stocktake not found');
    const lineVariant = new Map(
      session.lines.map((l) => [`${l.productId}|${l.variantId ?? '-'}`, l.variantId]),
    );
    const payload = counts.map((c) => ({
      variantId:
        c.variantId ??
        lineVariant.get(`${c.productId}|-`) ??
        lineVariant.get(`${c.productId}|${c.variantId}`),
      countedQuantity: c.countedQty,
      notes: c.note,
    }));
    if (payload.some((p) => !p.variantId)) {
      throw new Error('Could not resolve a variant for every counted line');
    }
    const s = await this.post<ApiStocktake>(
      `${base(businessId)}/stocktakes/${stocktakeId}/counts`,
      { counts: payload },
    );
    return toStocktake(s);
  }

  async submitStocktake(businessId: string, stocktakeId: string): Promise<Stocktake> {
    return toStocktake(
      await this.post<ApiStocktake>(`${base(businessId)}/stocktakes/${stocktakeId}/submit`),
    );
  }

  async approveStocktake(businessId: string, stocktakeId: string): Promise<Stocktake> {
    return toStocktake(
      await this.post<ApiStocktake>(`${base(businessId)}/stocktakes/${stocktakeId}/complete`),
    );
  }

  async cancelStocktake(businessId: string, stocktakeId: string): Promise<Stocktake> {
    return toStocktake(
      await this.post<ApiStocktake>(`${base(businessId)}/stocktakes/${stocktakeId}/cancel`),
    );
  }

  // -- Transfers ---------------------------------------------------------------

  async listTransfers(businessId: string): Promise<StockTransfer[]> {
    const rows = await this.get<ApiTransfer[]>(`${base(businessId)}/transfers`);
    return (Array.isArray(rows) ? rows : []).map(toTransfer);
  }

  async getTransfer(businessId: string, transferId: string): Promise<StockTransfer | null> {
    try {
      return toTransfer(await this.get<ApiTransfer>(`${base(businessId)}/transfers/${transferId}`));
    } catch {
      return null;
    }
  }

  async createTransfer(businessId: string, input: TransferInput): Promise<StockTransfer> {
    // input.lines are product-scoped; resolve variants via balances lookup is
    // not possible here — the API accepts variantId, so product-level lines
    // must already carry variantId. Fall back to productId as variantId is
    // invalid; the server rejects unknown variants honestly.
    const t = await this.post<ApiTransfer>(`${base(businessId)}/transfers`, {
      fromBranchId: input.fromBranchId,
      toBranchId: input.toBranchId,
      notes: input.notes,
      lines: input.lines.map((l) => ({
        variantId: l.variantId ?? l.productId,
        quantity: l.qty,
      })),
      idempotencyKey: idemKey('trf'),
    });
    return toTransfer(t);
  }

  private async transferAction(
    businessId: string,
    transferId: string,
    action: string,
    body?: unknown,
  ): Promise<StockTransfer> {
    return toTransfer(
      await this.post<ApiTransfer>(`${base(businessId)}/transfers/${transferId}/${action}`, body),
    );
  }

  approveTransfer(businessId: string, transferId: string) {
    return this.transferAction(businessId, transferId, 'approve');
  }
  dispatchTransfer(businessId: string, transferId: string) {
    return this.transferAction(businessId, transferId, 'dispatch');
  }
  receiveTransfer(businessId: string, transferId: string) {
    return this.transferAction(businessId, transferId, 'receive', {
      idempotencyKey: idemKey('rcv'),
    });
  }
  cancelTransfer(businessId: string, transferId: string) {
    return this.transferAction(businessId, transferId, 'cancel');
  }

  // -- Receiving & inspection ---------------------------------------------------

  async listReceiving(businessId: string): Promise<ReceivingRecord[]> {
    const rows = await this.get<ApiReceipt[]>(`${base(businessId)}/receipts`);
    return (Array.isArray(rows) ? rows : []).map(toReceipt);
  }

  async getReceiving(businessId: string, receivingId: string): Promise<ReceivingRecord | null> {
    try {
      return toReceipt(await this.get<ApiReceipt>(`${base(businessId)}/receipts/${receivingId}`));
    } catch {
      return null;
    }
  }

  async createReceiving(businessId: string, input: ReceivingInput): Promise<ReceivingRecord> {
    const r = await this.post<ApiReceipt>(
      `${base(businessId)}/branches/${input.branchId}/receipts`,
      {
        lines: input.lines.map((l) => ({
          variantId: l.variantId ?? l.productId,
          quantity: l.deliveredQty,
          unitCost: l.unitCost,
          batchNumber: l.batchNumber?.trim() || undefined,
          expiryDate: l.expiryDate || undefined,
        })),
        reference: input.reference,
        notes: input.notes,
        reason: input.reason,
        supplierReference: input.supplierReference,
        otherExplanation: input.otherExplanation,
        idempotencyKey: idemKey('grn'),
      },
    );
    return toReceipt(r);
  }

  /**
   * API receipts post stock on creation. Inspection therefore records the
   * rejected quantities as negative ADJUSTMENT movements so on-hand matches
   * accepted goods, and returns the receipt with accepted/rejected split.
   */
  async inspectReceiving(
    businessId: string,
    receivingId: string,
    input: ReceivingInspectionInput,
  ): Promise<ReceivingRecord> {
    const record = await this.getReceiving(businessId, receivingId);
    if (!record) throw new Error('Receiving record not found');

    for (const line of input.lines) {
      const recordLine = record.lines.find(
        (l) => (l.variantId ?? l.productId) === (line.variantId ?? line.productId),
      );
      const delivered = recordLine?.deliveredQty ?? line.acceptedQty + (line.rejectedQty ?? 0);
      const rejectedQty = line.rejectedQty ?? Math.max(0, delivered - line.acceptedQty);
      if (rejectedQty <= 0) continue;
      await this.post(`${base(businessId)}/branches/${record.branchId}/adjustments`, {
        lines: [
          {
            variantId: line.variantId ?? recordLine?.variantId ?? line.productId,
            quantityDelta: -rejectedQty,
            reason: 'DAMAGE',
            reasonText: line.note ?? 'Receiving inspection rejection',
          },
        ],
        idempotencyKey: idemKey('insp'),
      });
    }

    // Re-fetch is unnecessary — receipts are immutable; return merged view.
    return {
      ...record,
      status: 'completed',
      lines: record.lines.map((l) => {
        const inputLine = input.lines.find(
          (i) => (i.variantId ?? i.productId) === (l.variantId ?? l.productId),
        );
        if (!inputLine) return l;
        return {
          ...l,
          acceptedQty: inputLine.acceptedQty,
          rejectedQty: inputLine.rejectedQty ?? Math.max(0, l.deliveredQty - inputLine.acceptedQty),
        };
      }),
    };
  }

  // -- Expiry & quarantine ---------------------------------------------------------

  async listExpiryReports(businessId: string): Promise<ExpiryReport[]> {
    const rows = await this.get<ApiBatch[]>(
      `${base(businessId)}/expiry${qs({ withinDays: 3650 })}`,
    );
    return (Array.isArray(rows) ? rows : []).map(batchToExpiry);
  }

  async getExpiryReport(businessId: string, reportId: string): Promise<ExpiryReport | null> {
    if (!reportId.startsWith('batch:')) return null;
    const batchId = reportId.slice(6);
    const rows = await this.get<ApiBatch[]>(`${base(businessId)}/batches${qs({ pageSize: 100 })}`);
    const b = (
      Array.isArray(rows) ? rows : ((rows as unknown as { items: ApiBatch[] }).items ?? [])
    ).find((x) => x.id === batchId);
    return b ? batchToExpiry(b) : null;
  }

  /**
   * Reports an expiry concern for a variant. The schema has no standalone
   * expiry-report entity; when the input carries a batchLabel matching a
   * batch it is returned directly (quarantine via quarantineExpiry). Without
   * a batch the report cannot be persisted — throws honestly instead of
   * faking demo state.
   */
  async reportExpiry(businessId: string, input: ExpiryReportInput): Promise<ExpiryReport> {
    const rows = await this.get<ApiBatch[]>(
      `${base(businessId)}/batches${qs({ branchId: input.branchId, variantId: input.variantId, pageSize: 100 })}`,
    );
    const items = Array.isArray(rows)
      ? rows
      : ((rows as unknown as { items: ApiBatch[] }).items ?? []);
    const batch = input.batchLabel
      ? items.find((b) => b.batchNumber === input.batchLabel)
      : items.find((b) => b.quantityRemaining > 0);
    if (!batch) {
      throw new ServiceModeError(
        'No matching stock batch for this expiry report — record the batch number on receipt first',
      );
    }
    return batchToExpiry(batch);
  }

  async verifyExpiry(businessId: string, reportId: string): Promise<ExpiryReport> {
    // Verification is implicit: listing already surfaces at-risk batches.
    const report = await this.getExpiryReport(businessId, reportId);
    if (!report) throw new Error('Expiry report not found');
    return report;
  }

  async quarantineExpiry(
    businessId: string,
    reportId: string,
    _qty?: number,
  ): Promise<ExpiryReport> {
    if (!reportId.startsWith('batch:')) throw new Error('Unsupported expiry report id');
    const report = await this.getExpiryReport(businessId, reportId);
    if (!report) throw new Error('Expiry report not found');
    const batchId = reportId.slice(6);
    // Need branchId — fetch batches page and find it.
    const rows = await this.get<ApiBatch[]>(`${base(businessId)}/batches${qs({ pageSize: 100 })}`);
    const b = (
      Array.isArray(rows) ? rows : ((rows as unknown as { items: ApiBatch[] }).items ?? [])
    ).find((x) => x.id === batchId);
    if (!b) throw new Error('Batch not found');
    await this.post(`${base(businessId)}/branches/${b.branchId}/batches/${b.id}/quarantine`, {
      reason: 'Expiry quarantine',
    });
    return { ...report, status: 'quarantined', quarantinedQty: report.reportedQty };
  }

  async resolveExpiry(
    businessId: string,
    reportId: string,
    outcome: 'released' | 'disposed',
  ): Promise<ExpiryReport> {
    const report = await this.getExpiryReport(businessId, reportId);
    if (!report) throw new Error('Expiry report not found');
    const batchId = reportId.slice(6);
    const rows = await this.get<ApiBatch[]>(`${base(businessId)}/batches${qs({ pageSize: 100 })}`);
    const b = (
      Array.isArray(rows) ? rows : ((rows as unknown as { items: ApiBatch[] }).items ?? [])
    ).find((x) => x.id === batchId);
    if (!b) throw new Error('Batch not found');
    if (outcome === 'released') {
      await this.post(`${base(businessId)}/branches/${b.branchId}/batches/${b.id}/release`, {});
      return { ...report, status: 'released', quarantinedQty: 0 };
    }
    // Disposed: write the quarantined quantity off as a DAMAGE adjustment.
    await this.post(`${base(businessId)}/branches/${b.branchId}/adjustments`, {
      lines: [
        {
          variantId: b.variantId,
          quantityDelta: -b.quantityRemaining,
          reason: 'EXPIRY',
          reasonText: `Disposed expired batch ${b.batchNumber}`,
        },
      ],
      idempotencyKey: idemKey('exp'),
    });
    return { ...report, status: 'disposed', quarantinedQty: 0, reportedQty: 0 };
  }

  // -- Summary & demo --------------------------------------------------------------

  async getSummary(businessId: string, branchId?: string | null): Promise<InventorySummary> {
    const s = await this.get<Record<string, number>>(
      `${base(businessId)}/summary${qs({ branchId: branchId ?? undefined })}`,
    );
    return {
      totalItems: s.totalItems ?? 0,
      totalUnits: s.totalUnits ?? 0,
      availableUnits: s.availableUnits ?? 0,
      quarantinedUnits: s.quarantinedUnits ?? 0,
      lowStockItems: s.lowStockItems ?? 0,
      outOfStockItems: s.outOfStockItems ?? 0,
      quarantinedItems: s.quarantinedItems ?? 0,
      pendingStocktakes: s.pendingStocktakes ?? 0,
      pendingTransfers: s.pendingTransfers ?? 0,
      pendingReceiving: s.pendingReceiving ?? 0,
      expiringSoonItems: s.expiringSoonItems ?? 0,
    };
  }

  async resetDemoData(): Promise<void> {
    throw new ServiceModeError('resetDemoData is only available in Demo Mode');
  }
}
