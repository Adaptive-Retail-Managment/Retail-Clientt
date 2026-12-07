import type {
  DeliveryInput,
  DeliveryInspectionInput,
  OrderPage,
  OrderQuery,
  PurchaseOrder,
  PurchaseOrderEvent,
  PurchaseOrderInput,
  PurchasingSummary,
  StoredPurchaseOrderStatus,
  Supplier,
  SupplierInput,
  SupplierPage,
  SupplierQuery,
} from './purchasing.types';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';

/**
 * Purchasing service port — suppliers, purchase orders and their receiving
 * lifecycle. Pages consume this interface only; the demo implementation is
 * IndexedDB-backed and permission-checked, and a future ApiPurchasingService
 * maps the same calls to /api/v1/businesses/{id}/purchasing/* without UI
 * changes.
 *
 * Invariants the implementation MUST guarantee:
 * - Catalog stays authoritative for products; PO lines store snapshots.
 * - Inventory stays authoritative for stock; accepted goods enter stock
 *   ONLY through the existing InventoryService receiving workflow —
 *   ordered/approved quantities never move stock.
 * - Purchase order numbers are unique per business and never reused.
 * - Approved/ordered orders are immutable; only drafts can be edited.
 * - Every mutation writes a PurchasingEvent audit record.
 * - All records are business-scoped; branch-scoped actors cannot cross
 *   their assigned branches.
 */
export interface PurchasingService {
  // -- Suppliers -------------------------------------------------------------
  listSuppliers(businessId: string, query?: SupplierQuery): Promise<SupplierPage>;
  getSupplier(businessId: string, supplierId: string): Promise<Supplier | null>;
  createSupplier(businessId: string, input: SupplierInput): Promise<Supplier>;
  updateSupplier(businessId: string, supplierId: string, input: SupplierInput): Promise<Supplier>;
  setSupplierStatus(
    businessId: string,
    supplierId: string,
    status: 'active' | 'inactive',
  ): Promise<Supplier>;
  /** Purchase orders that reference this supplier (historical snapshot kept). */
  listSupplierOrders(businessId: string, supplierId: string): Promise<PurchaseOrder[]>;

  // -- Purchase orders ---------------------------------------------------------
  listOrders(businessId: string, query?: OrderQuery): Promise<OrderPage>;
  getOrder(businessId: string, orderId: string): Promise<PurchaseOrder | null>;
  createOrder(businessId: string, input: PurchaseOrderInput): Promise<PurchaseOrder>;
  /** Draft orders only. */
  updateOrder(
    businessId: string,
    orderId: string,
    input: PurchaseOrderInput,
  ): Promise<PurchaseOrder>;
  /** draft → pending_approval. */
  submitOrder(businessId: string, orderId: string): Promise<PurchaseOrder>;
  /** pending_approval → approved (owner only). */
  approveOrder(businessId: string, orderId: string): Promise<PurchaseOrder>;
  /** approved → ordered (placed with the supplier). */
  placeOrder(businessId: string, orderId: string): Promise<PurchaseOrder>;
  /**
   * Cancel draft/pending_approval/approved orders, or an ordered order with
   * no deliveries started. Audit history is preserved.
   */
  cancelOrder(businessId: string, orderId: string, reason?: string): Promise<PurchaseOrder>;

  // -- Deliveries (linked to the existing inventory receiving workflow) ---------
  /** List ReceivingRecords that fulfil this purchase order. */
  listOrderDeliveries(businessId: string, orderId: string): Promise<ReceivingRecord[]>;
  /**
   * Start a delivery against an ordered/partially-received order. Creates a
   * pending ReceivingRecord through the InventoryService — no stock moves
   * until inspection. Validates outstanding quantities per line.
   */
  createDelivery(
    businessId: string,
    orderId: string,
    input: DeliveryInput,
  ): Promise<ReceivingRecord>;
  /**
   * Inspect a pending delivery for this order: accepted stock enters
   * inventory via the InventoryService, rejected stock never does. The PO
   * line quantities and status are rolled up atomically with the audit event.
   */
  inspectDelivery(
    businessId: string,
    orderId: string,
    receivingId: string,
    input: DeliveryInspectionInput,
  ): Promise<ReceivingRecord>;

  // -- Reporting & audit ---------------------------------------------------------
  getSummary(businessId: string): Promise<PurchasingSummary>;
  listEvents(businessId: string, entityId?: string): Promise<PurchaseOrderEvent[]>;
  /** Demo only: wipe stored demo records and reseed from fixtures. */
  resetDemoData(): Promise<void>;
}

export type { StoredPurchaseOrderStatus };
