import { apiRequestOrThrow } from '../../../lib/api-client';
import type { PurchasingService } from './purchasing.service';
import type {
  DeliveryInput,
  DeliveryInspectionInput,
  OrderPage,
  OrderQuery,
  PurchaseOrder,
  PurchaseOrderInput,
  PurchaseOrderStatus,
  PurchasingSummary,
  PurchaseOrderEvent,
  Supplier,
  SupplierInput,
  SupplierPage,
  SupplierQuery,
} from './purchasing.types';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';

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

interface ApiSupplier {
  id: string;
  businessId: string;
  code: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

interface ApiPoLine {
  id: string;
  variantId: string;
  productId: string;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  orderedQty: number;
  unitCost: number;
  acceptedQty?: number;
  rejectedQty?: number;
  receivedQty?: number;
  outstandingQty?: number;
  lineTotal?: number;
}

interface ApiPo {
  id: string;
  businessId: string;
  branchId: string;
  branchName?: string;
  supplierId: string;
  supplierName?: string;
  poNumber?: string;
  number?: string;
  status: string;
  expectedDeliveryDate?: string;
  expectedAt?: string;
  notes?: string;
  lines: ApiPoLine[];
  subtotal: number;
  total: number;
  createdBy?: string;
  approvedByUserId?: string;
  approvedAt?: string;
  sentAt?: string;
  createdAt: string;
  updatedAt: string;
}

function toSupplier(s: ApiSupplier): Supplier {
  return {
    id: s.id,
    businessId: s.businessId,
    name: s.name,
    contactPerson: undefined,
    phone: s.phone,
    email: s.email,
    address: s.address,
    industries: [],
    paymentTerms: s.notes,
    notes: s.notes,
    status: s.status === 'ACTIVE' ? 'active' : 'inactive',
    createdBy: '',
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

function toOrder(po: ApiPo): PurchaseOrder {
  const status = (po.status === 'ordered' ? 'ordered' : po.status) as PurchaseOrderStatus;
  return {
    id: po.id,
    poNumber: po.poNumber ?? po.number ?? po.id,
    businessId: po.businessId,
    branchId: po.branchId,
    supplierId: po.supplierId,
    supplierName: po.supplierName ?? '',
    status,
    expectedDeliveryDate: po.expectedDeliveryDate ?? po.expectedAt?.slice(0, 10),
    notes: po.notes,
    lines: (po.lines ?? []).map((l) => ({
      id: l.id,
      productId: l.productId,
      variantId: l.variantId,
      productName: l.productName,
      productSku: l.productSku,
      variantName: l.variantName,
      unitCost: l.unitCost,
      orderedQty: l.orderedQty,
      acceptedQty: l.acceptedQty ?? 0,
      rejectedQty: l.rejectedQty ?? 0,
      outstandingQty:
        l.outstandingQty ?? Math.max(0, l.orderedQty - (l.acceptedQty ?? 0) - (l.rejectedQty ?? 0)),
    })),
    subtotal: po.subtotal,
    discount: 0,
    tax: 0,
    total: po.total,
    createdBy: po.createdBy ?? '',
    createdByName: '',
    approvedByName: undefined,
    approvedAt: po.approvedAt,
    orderedAt: po.sentAt,
    createdAt: po.createdAt,
    updatedAt: po.updatedAt,
  };
}

function toReceivingRecord(r: {
  id: string;
  businessId?: string;
  branchId?: string;
  purchaseOrderId?: string;
  receiptNumber?: string;
  number?: string;
  status?: string;
  supplierDeliveryNote?: string;
  notes?: string;
  lines?: {
    purchaseOrderLineId?: string;
    variantId?: string;
    receivedQuantity?: number;
    acceptedQuantity?: number;
    rejectedQuantity?: number;
    unitCost?: number;
  }[];
  receivedAt?: string;
  createdAt?: string;
}): ReceivingRecord {
  return {
    id: r.id,
    businessId: r.businessId ?? '',
    branchId: r.branchId ?? '',
    reference: r.receiptNumber ?? r.number,
    purchaseOrderId: r.purchaseOrderId,
    status: (r.status ?? '').toLowerCase() === 'posted' ? 'completed' : 'inspected',
    lines: (r.lines ?? []).map((l) => ({
      productId: '',
      variantId: l.variantId,
      productName: '',
      productSku: '',
      expectedQty: l.receivedQuantity ?? 0,
      deliveredQty: l.receivedQuantity ?? 0,
      acceptedQty: l.acceptedQuantity ?? 0,
      rejectedQty: l.rejectedQuantity ?? 0,
    })),
    createdBy: '',
    notes: r.notes ?? r.supplierDeliveryNote,
    createdAt: r.receivedAt ?? r.createdAt ?? new Date().toISOString(),
    inspectedAt: r.receivedAt,
  };
}

const ORDER_STATUS_DB: Record<string, string> = {
  draft: 'DRAFT',
  pending_approval: 'PENDING_APPROVAL',
  approved: 'APPROVED',
  ordered: 'SENT',
  partially_received: 'PARTIALLY_RECEIVED',
  received: 'RECEIVED',
  cancelled: 'CANCELLED',
};

/**
 * Real Platform purchasing service — maps the PurchasingService port onto
 * /api/v1/businesses/{id}/suppliers + /purchase-orders. Server computes all
 * totals, enforces lifecycle permissions and performs atomic receiving via
 * StockLedgerService. API receiving is a single atomic step (GoodsReceipt
 * POSTED) — the demo two-step pending→inspect flow maps onto it: createDelivery
 * performs the full receive; inspectDelivery is not applicable and throws.
 */
export class ApiPurchasingService implements PurchasingService {
  private async get<T>(path: string): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path));
  }
  private async post<T>(path: string, body?: unknown): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path, { method: 'POST', body: body ?? {} }));
  }
  private async patch<T>(path: string, body?: unknown): Promise<T> {
    return unwrap<T>(await apiRequestOrThrow<unknown>(path, { method: 'PATCH', body: body ?? {} }));
  }

  // -- Suppliers -------------------------------------------------------------

  async listSuppliers(businessId: string, query: SupplierQuery = {}): Promise<SupplierPage> {
    const res = await this.get<{ items: ApiSupplier[]; total: number } | ApiSupplier[]>(
      `${base(businessId)}/suppliers${qs({
        q: query.q,
        status: query.status && query.status !== 'all' ? query.status.toUpperCase() : undefined,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    const items = (Array.isArray(res) ? res : (res.items ?? [])).map(toSupplier);
    const total = Array.isArray(res) ? items.length : (res.total ?? items.length);
    return { items, total, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
  }

  async getSupplier(businessId: string, supplierId: string): Promise<Supplier | null> {
    try {
      return toSupplier(await this.get<ApiSupplier>(`${base(businessId)}/suppliers/${supplierId}`));
    } catch {
      return null;
    }
  }

  async createSupplier(businessId: string, input: SupplierInput): Promise<Supplier> {
    return toSupplier(
      await this.post<ApiSupplier>(`${base(businessId)}/suppliers`, {
        name: input.name,
        email: input.email,
        phone: input.phone,
        address: input.address,
        notes: input.paymentTerms ?? input.notes,
      }),
    );
  }

  async updateSupplier(
    businessId: string,
    supplierId: string,
    input: SupplierInput,
  ): Promise<Supplier> {
    return toSupplier(
      await this.patch<ApiSupplier>(`${base(businessId)}/suppliers/${supplierId}`, {
        name: input.name,
        email: input.email,
        phone: input.phone,
        address: input.address,
        notes: input.paymentTerms ?? input.notes,
      }),
    );
  }

  async setSupplierStatus(
    businessId: string,
    supplierId: string,
    status: 'active' | 'inactive',
  ): Promise<Supplier> {
    return toSupplier(
      await this.post<ApiSupplier>(`${base(businessId)}/suppliers/${supplierId}/status`, {
        status: status === 'active' ? 'ACTIVE' : 'INACTIVE',
      }),
    );
  }

  async listSupplierOrders(businessId: string, supplierId: string): Promise<PurchaseOrder[]> {
    const page = await this.listOrders(businessId, { supplierId, pageSize: 100 });
    return page.items;
  }

  // -- Purchase orders ---------------------------------------------------------

  async listOrders(businessId: string, query: OrderQuery = {}): Promise<OrderPage> {
    const res = await this.get<{ items: ApiPo[]; total: number } | ApiPo[]>(
      `${base(businessId)}/purchase-orders${qs({
        branchId: query.branchId,
        supplierId: query.supplierId,
        status: query.status && query.status !== 'all' ? ORDER_STATUS_DB[query.status] : undefined,
        q: query.q,
        from: query.from,
        to: query.to,
        page: query.page,
        pageSize: query.pageSize,
      })}`,
    );
    const items = (Array.isArray(res) ? res : (res.items ?? [])).map(toOrder);
    const total = Array.isArray(res) ? items.length : (res.total ?? items.length);
    return { items, total, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
  }

  async getOrder(businessId: string, orderId: string): Promise<PurchaseOrder | null> {
    try {
      return toOrder(await this.get<ApiPo>(`${base(businessId)}/purchase-orders/${orderId}`));
    } catch {
      return null;
    }
  }

  private orderBody(input: PurchaseOrderInput) {
    return {
      branchId: input.branchId,
      supplierId: input.supplierId,
      expectedAt: input.expectedDeliveryDate,
      notes: input.notes,
      discount: input.discount,
      lines: input.lines.map((l) => ({
        variantId: l.variantId ?? l.productId,
        orderedQuantity: l.orderedQty,
        unitCost: l.unitCost,
        notes: undefined,
      })),
      idempotencyKey: `po-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    };
  }

  async createOrder(businessId: string, input: PurchaseOrderInput): Promise<PurchaseOrder> {
    return toOrder(
      await this.post<ApiPo>(`${base(businessId)}/purchase-orders`, this.orderBody(input)),
    );
  }

  async updateOrder(
    businessId: string,
    orderId: string,
    input: PurchaseOrderInput,
  ): Promise<PurchaseOrder> {
    return toOrder(
      await this.patch<ApiPo>(
        `${base(businessId)}/purchase-orders/${orderId}`,
        this.orderBody(input),
      ),
    );
  }

  async submitOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    return toOrder(
      await this.post<ApiPo>(`${base(businessId)}/purchase-orders/${orderId}/submit`, {}),
    );
  }

  async approveOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    return toOrder(
      await this.post<ApiPo>(`${base(businessId)}/purchase-orders/${orderId}/approve`, {}),
    );
  }

  async placeOrder(businessId: string, orderId: string): Promise<PurchaseOrder> {
    return toOrder(
      await this.post<ApiPo>(`${base(businessId)}/purchase-orders/${orderId}/place`, {}),
    );
  }

  async cancelOrder(businessId: string, orderId: string, reason?: string): Promise<PurchaseOrder> {
    return toOrder(
      await this.post<ApiPo>(`${base(businessId)}/purchase-orders/${orderId}/cancel`, { reason }),
    );
  }

  // -- Deliveries ---------------------------------------------------------------

  async listOrderDeliveries(businessId: string, orderId: string): Promise<ReceivingRecord[]> {
    const rows = await this.get<
      {
        id: string;
        businessId?: string;
        branchId?: string;
        purchaseOrderId?: string;
        receiptNumber?: string;
        status?: string;
        notes?: string;
        lines?: {
          variantId?: string;
          receivedQuantity?: number;
          acceptedQuantity?: number;
          rejectedQuantity?: number;
        }[];
        receivedAt?: string;
      }[]
    >(`${base(businessId)}/purchase-orders/${orderId}/deliveries`);
    return (Array.isArray(rows) ? rows : []).map((r) =>
      toReceivingRecord({ ...r, purchaseOrderId: orderId }),
    );
  }

  /**
   * API receiving is atomic — POST /deliveries validates outstanding qty,
   * writes the GoodsReceipt, restocks via StockLedgerService and rolls up the
   * PO status in one transaction. Maps product/variant lines to PO line ids.
   */
  async createDelivery(
    businessId: string,
    orderId: string,
    input: DeliveryInput,
  ): Promise<ReceivingRecord> {
    const order = await this.getOrder(businessId, orderId);
    if (!order) throw new Error('Purchase order not found');
    const lineIdFor = (productId: string, variantId?: string) =>
      order.lines.find((l) => l.variantId === (variantId ?? productId) || l.productId === productId)
        ?.id;
    const res = await this.post<{
      receipt: { id: string; number: string; status: string; receivedAt: string };
      order: ApiPo;
    }>(`${base(businessId)}/purchase-orders/${orderId}/deliveries`, {
      lines: input.lines.map((l) => ({
        purchaseOrderLineId: lineIdFor(l.productId, l.variantId),
        receivedQuantity: l.deliveredQty,
      })),
      notes: input.notes,
      idempotencyKey: `gr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    });
    return toReceivingRecord({
      id: res.receipt.id,
      businessId,
      branchId: order.branchId,
      purchaseOrderId: orderId,
      receiptNumber: res.receipt.number,
      status: res.receipt.status,
      notes: input.notes,
      receivedAt: res.receipt.receivedAt,
      lines: order.lines.map((l) => ({
        variantId: l.variantId,
        receivedQuantity: l.orderedQty,
        acceptedQuantity: l.orderedQty,
        rejectedQuantity: 0,
      })),
    });
  }

  async inspectDelivery(
    businessId: string,
    orderId: string,
    receivingId: string,
    _input: DeliveryInspectionInput,
  ): Promise<ReceivingRecord> {
    // API-mode receiving is atomic at createDelivery — there is no pending
    // inspection state. Return the posted receipt for UI compatibility.
    const deliveries = await this.listOrderDeliveries(businessId, orderId);
    const found = deliveries.find((d) => d.id === receivingId);
    if (!found) throw new Error('Delivery not found');
    return found;
  }

  // -- Reporting -----------------------------------------------------------------

  async getSummary(businessId: string): Promise<PurchasingSummary> {
    const [sup, orders] = await Promise.all([
      this.listSuppliers(businessId, { pageSize: 1 }),
      this.listOrders(businessId, { pageSize: 100 }),
    ]);
    const items = orders.items;
    const count = (s: PurchaseOrderStatus) => items.filter((o) => o.status === s).length;
    return {
      activeSuppliers: sup.total,
      draftOrders: count('draft'),
      pendingApproval: count('pending_approval'),
      awaitingDelivery: count('ordered') + count('approved'),
      partiallyReceived: count('partially_received'),
      completedOrders: count('received'),
      cancelledOrders: count('cancelled'),
      outstandingUnits: items.reduce(
        (a, o) => a + o.lines.reduce((x, l) => x + l.outstandingQty, 0),
        0,
      ),
      receivedThisMonth: items.filter(
        (o) =>
          o.status === 'received' && o.updatedAt?.startsWith(new Date().toISOString().slice(0, 7)),
      ).length,
    };
  }

  async listEvents(): Promise<PurchaseOrderEvent[]> {
    return [];
  }

  async resetDemoData(): Promise<void> {
    throw new Error('resetDemoData is only available in Demo Mode');
  }
}
