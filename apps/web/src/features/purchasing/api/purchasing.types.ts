import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Suppliers & Purchasing domain types.
 *
 * The purchasing feature owns supplier records, purchase orders, order
 * lines, status history and purchasing audit events. It deliberately does
 * NOT own products (catalog), stock balances/movements (inventory) or
 * receiving records (inventory `ReceivingRecord`, linked via
 * `purchaseOrderId`).
 *
 * Money is ETB major units like the rest of the demo; a future
 * ApiPurchasingService converts at the transport edge (see
 * docs/web/FRONTEND_API_CONTRACT_MAPPING.md).
 */

export type SupplierStatus = 'active' | 'inactive';

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  /** Industries the supplier covers, e.g. ['grocery','cosmetics']. */
  industries: IndustryId[];
  /** Informational payment terms only — no payment processing. */
  paymentTerms?: string;
  notes?: string;
  status: SupplierStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInput {
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  industries: IndustryId[];
  paymentTerms?: string;
  notes?: string;
}

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'ordered'
  | 'partially_received'
  | 'received'
  | 'cancelled';

/** Statuses a stored order can hold; partially_received/received are derived. */
export type StoredPurchaseOrderStatus = Exclude<
  PurchaseOrderStatus,
  'partially_received' | 'received'
>;

export interface PurchaseOrderLine {
  id: string;
  productId: string;
  variantId?: string;
  /** Historical snapshots taken at order time — never rewritten. */
  productName: string;
  productSku: string;
  variantName?: string;
  unitCost: number;
  orderedQty: number;
  /** Derived from linked ReceivingRecords — see DemoPurchasingService. */
  acceptedQty: number;
  rejectedQty: number;
  /** orderedQty − acceptedQty − rejectedQty − qty in pending deliveries. */
  outstandingQty: number;
}

export interface PurchaseOrder {
  id: string;
  /** Human-readable, unique per business, e.g. 'PO-0007'. */
  poNumber: string;
  businessId: string;
  branchId: string;
  supplierId: string;
  /** Snapshot of the supplier name at order time. */
  supplierName: string;
  status: PurchaseOrderStatus;
  expectedDeliveryDate?: string;
  notes?: string;
  lines: PurchaseOrderLine[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  createdBy: string;
  createdByName: string;
  submittedByName?: string;
  approvedByName?: string;
  submittedAt?: string;
  approvedAt?: string;
  orderedAt?: string;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderLineInput {
  productId: string;
  variantId?: string;
  orderedQty: number;
  /** Defaults to the catalog cost price when omitted. */
  unitCost?: number;
}

export interface PurchaseOrderInput {
  branchId: string;
  supplierId: string;
  expectedDeliveryDate?: string;
  notes?: string;
  discount?: number;
  tax?: number;
  lines: PurchaseOrderLineInput[];
}

export interface PurchaseOrderEvent {
  id: string;
  businessId: string;
  branchId?: string;
  actorId: string;
  actorName: string;
  action:
    | 'supplier.created'
    | 'supplier.updated'
    | 'supplier.status_changed'
    | 'po.created'
    | 'po.updated'
    | 'po.submitted'
    | 'po.approved'
    | 'po.ordered'
    | 'po.cancelled'
    | 'po.delivery_created'
    | 'po.delivery_inspected';
  entityType: 'supplier' | 'purchase_order';
  entityId: string;
  note?: string;
  createdAt: string;
}

export interface OrderQuery {
  branchId?: string;
  supplierId?: string;
  status?: PurchaseOrderStatus | 'all';
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface OrderPage {
  items: PurchaseOrder[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SupplierQuery {
  status?: SupplierStatus | 'all';
  industry?: IndustryId | 'all';
  q?: string;
  sort?: 'name' | '-name' | 'updated' | '-updated';
  page?: number;
  pageSize?: number;
}

export interface SupplierPage {
  items: Supplier[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DeliveryLineInput {
  productId: string;
  variantId?: string;
  deliveredQty: number;
  note?: string;
}

export interface DeliveryInput {
  lines: DeliveryLineInput[];
  notes?: string;
}

export interface DeliveryInspectionLine {
  productId: string;
  variantId?: string;
  acceptedQty: number;
  rejectedQty: number;
  note?: string;
}

export interface DeliveryInspectionInput {
  lines: DeliveryInspectionLine[];
  notes?: string;
}

export interface PurchasingSummary {
  activeSuppliers: number;
  draftOrders: number;
  pendingApproval: number;
  awaitingDelivery: number;
  partiallyReceived: number;
  completedOrders: number;
  cancelledOrders: number;
  outstandingUnits: number;
  receivedThisMonth: number;
}
