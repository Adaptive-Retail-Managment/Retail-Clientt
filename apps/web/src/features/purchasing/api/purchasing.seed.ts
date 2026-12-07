import { DEMO_STORES, type DemoStoreName } from '../../../lib/demo/idb';
import type {
  PurchaseOrder,
  PurchaseOrderEvent,
  PurchaseOrderLine,
  Supplier,
} from './purchasing.types';
import type { ReceivingRecord } from '../../inventory/api/inventory.types';

/**
 * Demo seed for the purchasing module. Suppliers and purchase orders exist
 * for every demo business; a few orders are pre-linked to completed
 * ReceivingRecords so partially-received/received states are visible on
 * first load. Product references use real catalog seed IDs — purchasing
 * never duplicates catalog data.
 *
 * NOTE: the linked receiving records live in the shared receivingRecords
 * store (owned by the inventory domain). If the inventory seed version is
 * bumped and reseeds, these links reset — a known demo-data coupling.
 */

const G = 'biz-demo-grocery';
const F = 'biz-demo-fashion';
const P = 'biz-demo-pharmacy';
const C = 'biz-demo-cosmetics';

const T = (iso: string) => iso;

function supplier(partial: Omit<Supplier, 'createdAt' | 'updatedAt'> & { at?: string }): Supplier {
  const at = partial.at ?? T('2025-11-02T08:00:00.000Z');
  return { ...partial, createdAt: at, updatedAt: at };
}

function line(
  partial: Omit<PurchaseOrderLine, 'acceptedQty' | 'rejectedQty' | 'outstandingQty'>,
): PurchaseOrderLine {
  return { ...partial, acceptedQty: 0, rejectedQty: 0, outstandingQty: partial.orderedQty };
}

function order(
  partial: Omit<
    PurchaseOrder,
    'subtotal' | 'discount' | 'tax' | 'total' | 'createdAt' | 'updatedAt'
  > & {
    at?: string;
    createdAt?: string;
    updatedAt?: string;
    discount?: number;
    tax?: number;
  },
): PurchaseOrder {
  const { at, discount: disc, tax: tx, ...rest } = partial;
  const createdAt = partial.createdAt ?? at ?? T('2025-11-10T09:00:00.000Z');
  const subtotal = rest.lines.reduce((s, l) => s + l.unitCost * l.orderedQty, 0);
  const discount = disc ?? 0;
  const tax = tx ?? 0;
  return {
    ...rest,
    subtotal: Math.round(subtotal * 100) / 100,
    discount,
    tax,
    total: Math.round((subtotal - discount + tax) * 100) / 100,
    createdAt,
    updatedAt: partial.updatedAt ?? createdAt,
  };
}

function receiving(partial: Omit<ReceivingRecord, 'createdAt'> & { at?: string }): ReceivingRecord {
  const { at, ...rest } = partial;
  return { ...rest, createdAt: at ?? T('2025-12-01T10:00:00.000Z') };
}

function event(
  partial: Omit<PurchaseOrderEvent, 'createdAt'> & { at?: string },
): PurchaseOrderEvent {
  const { at, ...rest } = partial;
  return { ...rest, createdAt: at ?? T('2025-11-10T09:05:00.000Z') };
}

export interface PurchasingSeed {
  suppliers: Supplier[];
  orders: PurchaseOrder[];
  receivingRecords: ReceivingRecord[];
  events: PurchaseOrderEvent[];
  /** businessId → next PO sequence number. */
  sequences: Record<string, number>;
}

export function buildPurchasingSeed(): PurchasingSeed {
  const suppliers: Supplier[] = [
    // -- Grocery -------------------------------------------------------------
    supplier({
      id: 'sup-g-addy',
      businessId: G,
      name: 'Addis Ababa Grain Suppliers',
      contactPerson: 'Almaz Bekele',
      phone: '+251 911 234 567',
      email: 'sales@aags.et',
      address: 'Bole Road, Addis Ababa',
      industries: ['grocery'],
      paymentTerms: '30 days',
      notes: 'Primary dry-goods supplier; delivers twice weekly.',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-g-fresh',
      businessId: G,
      name: 'Gulle Fresh Produce PLC',
      contactPerson: 'Dawit Tesfaye',
      phone: '+251 929 111 222',
      address: 'Gulle Market, Addis Ababa',
      industries: ['grocery'],
      paymentTerms: 'COD',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-g-home',
      businessId: G,
      name: 'Habesha Home Essentials',
      contactPerson: 'Sara Girma',
      phone: '+251 945 333 444',
      email: 'orders@habesha.et',
      industries: ['grocery', 'cosmetics'],
      status: 'inactive',
      notes: 'Deactivated — moved to quarterly purchasing.',
      createdBy: 'Demo Owner',
    }),
    // -- Fashion ---------------------------------------------------------------
    supplier({
      id: 'sup-f-merkato',
      businessId: F,
      name: 'Mercato Textile Wholesalers',
      contactPerson: 'Yonas Alemu',
      phone: '+251 911 555 666',
      email: 'wholesale@mercatotextile.et',
      address: 'Mercato, Addis Ababa',
      industries: ['fashion'],
      paymentTerms: '14 days',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-f-import',
      businessId: F,
      name: 'Addis Garment Imports',
      contactPerson: 'Hanna Tadesse',
      phone: '+251 929 777 888',
      industries: ['fashion'],
      paymentTerms: '50% advance',
      notes: 'Imported basics; 3-week lead time.',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-f-local',
      businessId: F,
      name: 'Piassa Tailors Cooperative',
      contactPerson: 'Mekdes Haile',
      phone: '+251 911 999 000',
      industries: ['fashion'],
      paymentTerms: 'COD',
      status: 'inactive',
      createdBy: 'Demo Owner',
    }),
    // -- Pharmacy ---------------------------------------------------------------
    supplier({
      id: 'sup-p-med',
      businessId: P,
      name: 'Ethiopian Pharma Distributors',
      contactPerson: 'Dr. Selamawit Getachew',
      phone: '+251 911 121 314',
      email: 'supply@epharm.et',
      address: 'Mexico Square, Addis Ababa',
      industries: ['pharmacy'],
      paymentTerms: '30 days',
      notes: 'Licensed wholesaler; cold-chain for insulin.',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-p-care',
      businessId: P,
      name: 'MedSupply Care Ethiopia',
      contactPerson: 'Fitsum Alemayehu',
      phone: '+251 929 141 516',
      industries: ['pharmacy'],
      paymentTerms: 'COD',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    // -- Cosmetics -----------------------------------------------------------------
    supplier({
      id: 'sup-c-beauty',
      businessId: C,
      name: 'Beauty World Trading',
      contactPerson: 'Liya Kebede',
      phone: '+251 911 171 819',
      email: 'info@beautyworld.et',
      address: 'Bole Medhanialem, Addis Ababa',
      industries: ['cosmetics'],
      paymentTerms: '14 days',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-c-natura',
      businessId: C,
      name: 'Natura Cosmetics Factory',
      contactPerson: 'Bethlehem Assefa',
      phone: '+251 929 202 122',
      industries: ['cosmetics'],
      paymentTerms: '30 days',
      status: 'active',
      createdBy: 'Demo Owner',
    }),
    supplier({
      id: 'sup-c-old',
      businessId: C,
      name: 'Zema Beauty Supplies',
      contactPerson: 'Rahel Mulugeta',
      industries: ['cosmetics'],
      status: 'inactive',
      notes: 'Superseded by Beauty World Trading.',
      createdBy: 'Demo Owner',
    }),
  ];

  const orders: PurchaseOrder[] = [
    // -- Grocery ------------------------------------------------------------------
    order({
      id: 'po-g-0001',
      poNumber: 'PO-0001',
      businessId: G,
      branchId: 'br-demo-grocery-main',
      supplierId: 'sup-g-addy',
      supplierName: 'Addis Ababa Grain Suppliers',
      status: 'ordered',
      expectedDeliveryDate: '2025-12-20',
      notes: 'Monthly dry-goods restock.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      submittedByName: 'Demo Owner',
      approvedByName: 'Demo Owner',
      submittedAt: '2025-11-10T09:05:00.000Z',
      approvedAt: '2025-11-10T10:00:00.000Z',
      orderedAt: '2025-11-11T08:30:00.000Z',
      createdAt: '2025-11-10T09:00:00.000Z',
      updatedAt: '2025-11-11T08:30:00.000Z',
      at: '2025-11-10T09:00:00.000Z',
      lines: [
        line({
          id: 'pol-g-0001-1',
          productId: 'prod-g-teff-1',
          productName: 'Teff (premium)',
          productSku: 'GRO-TEFF-1',
          unitCost: 95,
          orderedQty: 40,
        }),
        line({
          id: 'pol-g-0001-2',
          productId: 'prod-g-rice-5',
          productName: 'Rice (5kg bag)',
          productSku: 'GRO-RICE-5',
          unitCost: 310,
          orderedQty: 25,
        }),
        line({
          id: 'pol-g-0001-3',
          productId: 'prod-g-oil-1l',
          productName: 'Cooking oil (1L)',
          productSku: 'GRO-OIL-1L',
          unitCost: 145,
          orderedQty: 60,
        }),
      ],
    }),
    order({
      id: 'po-g-0002',
      poNumber: 'PO-0002',
      businessId: G,
      branchId: 'br-demo-grocery-bole',
      supplierId: 'sup-g-fresh',
      supplierName: 'Gulle Fresh Produce PLC',
      status: 'draft',
      expectedDeliveryDate: '2025-12-22',
      notes: 'Draft — awaiting manager review.',
      createdBy: 'demo-manager',
      createdByName: 'Demo Manager',
      createdAt: '2025-12-08T11:00:00.000Z',
      updatedAt: '2025-12-08T11:00:00.000Z',
      at: '2025-12-08T11:00:00.000Z',
      lines: [
        line({
          id: 'pol-g-0002-1',
          productId: 'prod-g-tomato-fresh',
          productName: 'Tomatoes (fresh)',
          productSku: 'GRO-TOM-FRESH',
          unitCost: 28,
          orderedQty: 80,
        }),
        line({
          id: 'pol-g-0002-2',
          productId: 'prod-g-potato',
          productName: 'Potatoes',
          productSku: 'GRO-POTATO',
          unitCost: 22,
          orderedQty: 100,
        }),
      ],
    }),
    order({
      id: 'po-g-0003',
      poNumber: 'PO-0003',
      businessId: G,
      branchId: 'br-demo-grocery-main',
      supplierId: 'sup-g-addy',
      supplierName: 'Addis Ababa Grain Suppliers',
      status: 'pending_approval',
      expectedDeliveryDate: '2025-12-18',
      notes: 'Sugar & detergent restock — needs owner approval.',
      createdBy: 'demo-manager',
      createdByName: 'Demo Manager',
      submittedByName: 'Demo Manager',
      submittedAt: '2025-12-10T14:20:00.000Z',
      createdAt: '2025-12-10T14:00:00.000Z',
      updatedAt: '2025-12-10T14:20:00.000Z',
      at: '2025-12-10T14:00:00.000Z',
      lines: [
        line({
          id: 'pol-g-0003-1',
          productId: 'prod-g-sugar-1',
          productName: 'Sugar (1kg)',
          productSku: 'GRO-SUGAR-1',
          unitCost: 52,
          orderedQty: 120,
        }),
        line({
          id: 'pol-g-0003-2',
          productId: 'prod-g-detergent',
          productName: 'Detergent powder',
          productSku: 'GRO-DET-1',
          unitCost: 118,
          orderedQty: 45,
        }),
      ],
    }),
    order({
      id: 'po-g-0004',
      poNumber: 'PO-0004',
      businessId: G,
      branchId: 'br-demo-grocery-main',
      supplierId: 'sup-g-home',
      supplierName: 'Habesha Home Essentials',
      status: 'cancelled',
      notes: 'Cancelled — supplier deactivated.',
      cancelReason: 'Supplier moved to quarterly purchasing.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      cancelledAt: '2025-11-25T09:00:00.000Z',
      createdAt: '2025-11-20T10:00:00.000Z',
      updatedAt: '2025-11-25T09:00:00.000Z',
      at: '2025-11-20T10:00:00.000Z',
      lines: [
        line({
          id: 'pol-g-0004-1',
          productId: 'prod-g-soap-4',
          productName: 'Bath soap (4-pack)',
          productSku: 'GRO-SOAP-4',
          unitCost: 78,
          orderedQty: 30,
        }),
      ],
    }),
    // -- Fashion --------------------------------------------------------------------
    order({
      id: 'po-f-0001',
      poNumber: 'PO-0001',
      businessId: F,
      branchId: 'br-demo-fashion-main',
      supplierId: 'sup-f-merkato',
      supplierName: 'Mercato Textile Wholesalers',
      status: 'ordered',
      expectedDeliveryDate: '2025-12-19',
      notes: 'Winter basics restock — partially delivered.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      submittedByName: 'Demo Owner',
      approvedByName: 'Demo Owner',
      submittedAt: '2025-11-12T09:10:00.000Z',
      approvedAt: '2025-11-12T11:00:00.000Z',
      orderedAt: '2025-11-13T08:00:00.000Z',
      createdAt: '2025-11-12T09:00:00.000Z',
      updatedAt: '2025-12-01T10:00:00.000Z',
      at: '2025-11-12T09:00:00.000Z',
      lines: [
        line({
          id: 'pol-f-0001-1',
          productId: 'prod-f-tote',
          productName: 'Canvas tote bag',
          productSku: 'FAS-TOTE-1',
          unitCost: 190,
          orderedQty: 50,
        }),
        line({
          id: 'pol-f-0001-2',
          productId: 'prod-f-socks',
          productName: 'Cotton socks (3-pack)',
          productSku: 'FAS-SOCKS-1',
          unitCost: 95,
          orderedQty: 20,
        }),
      ],
    }),
    order({
      id: 'po-f-0002',
      poNumber: 'PO-0002',
      businessId: F,
      branchId: 'br-demo-fashion-merkato',
      supplierId: 'sup-f-import',
      supplierName: 'Addis Garment Imports',
      status: 'approved',
      expectedDeliveryDate: '2025-12-28',
      notes: 'Approved — awaiting dispatch to supplier.',
      createdBy: 'demo-manager',
      createdByName: 'Demo Manager',
      submittedByName: 'Demo Manager',
      approvedByName: 'Demo Owner',
      submittedAt: '2025-12-05T13:00:00.000Z',
      approvedAt: '2025-12-06T09:30:00.000Z',
      createdAt: '2025-12-05T12:30:00.000Z',
      updatedAt: '2025-12-06T09:30:00.000Z',
      at: '2025-12-05T12:30:00.000Z',
      lines: [
        line({
          id: 'pol-f-0002-1',
          productId: 'prod-f-polo',
          productName: 'Polo shirt',
          productSku: 'FAS-POLO-1',
          unitCost: 420,
          orderedQty: 35,
        }),
      ],
    }),
    order({
      id: 'po-f-0003',
      poNumber: 'PO-0003',
      businessId: F,
      branchId: 'br-demo-fashion-main',
      supplierId: 'sup-f-merkato',
      supplierName: 'Mercato Textile Wholesalers',
      status: 'draft',
      notes: 'Draft — seasonal accessories.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      createdAt: '2025-12-09T15:00:00.000Z',
      updatedAt: '2025-12-09T15:00:00.000Z',
      at: '2025-12-09T15:00:00.000Z',
      lines: [
        line({
          id: 'pol-f-0003-1',
          productId: 'prod-f-backpack',
          productName: 'Day backpack',
          productSku: 'FAS-BAG-1',
          unitCost: 390,
          orderedQty: 15,
        }),
      ],
    }),
    // -- Pharmacy ---------------------------------------------------------------------
    order({
      id: 'po-p-0001',
      poNumber: 'PO-0001',
      businessId: P,
      branchId: 'br-demo-pharmacy-main',
      supplierId: 'sup-p-med',
      supplierName: 'Ethiopian Pharma Distributors',
      status: 'ordered',
      expectedDeliveryDate: '2025-11-15',
      notes: 'Fully received — see linked deliveries.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      submittedByName: 'Demo Owner',
      approvedByName: 'Demo Owner',
      submittedAt: '2025-11-01T09:00:00.000Z',
      approvedAt: '2025-11-01T10:00:00.000Z',
      orderedAt: '2025-11-02T08:00:00.000Z',
      createdAt: '2025-11-01T08:30:00.000Z',
      updatedAt: '2025-11-20T11:00:00.000Z',
      at: '2025-11-01T08:30:00.000Z',
      lines: [
        line({
          id: 'pol-p-0001-1',
          productId: 'prod-p-paracetamol',
          productName: 'Paracetamol 500mg',
          productSku: 'PHA-PARA-500',
          unitCost: 4.5,
          orderedQty: 100,
        }),
        line({
          id: 'pol-p-0001-2',
          productId: 'prod-p-ors',
          productName: 'Oral rehydration salts',
          productSku: 'PHA-ORS-1',
          unitCost: 22,
          orderedQty: 60,
        }),
        line({
          id: 'pol-p-0001-3',
          productId: 'prod-p-vitc',
          productName: 'Vitamin C 1000mg',
          productSku: 'PHA-VITC-1',
          unitCost: 65,
          orderedQty: 40,
        }),
      ],
    }),
    order({
      id: 'po-p-0002',
      poNumber: 'PO-0002',
      businessId: P,
      branchId: 'br-demo-pharmacy-main',
      supplierId: 'sup-p-med',
      supplierName: 'Ethiopian Pharma Distributors',
      status: 'pending_approval',
      expectedDeliveryDate: '2026-01-05',
      notes: 'Insulin cold-chain order — owner approval required.',
      createdBy: 'demo-manager',
      createdByName: 'Demo Manager',
      submittedByName: 'Demo Manager',
      submittedAt: '2025-12-11T10:00:00.000Z',
      createdAt: '2025-12-11T09:30:00.000Z',
      updatedAt: '2025-12-11T10:00:00.000Z',
      at: '2025-12-11T09:30:00.000Z',
      lines: [
        line({
          id: 'pol-p-0002-1',
          productId: 'prod-p-insulin',
          productName: 'Insulin (cold chain)',
          productSku: 'PHA-INS-1',
          unitCost: 420,
          orderedQty: 10,
        }),
        line({
          id: 'pol-p-0002-2',
          productId: 'prod-p-bandage',
          productName: 'Sterile bandages',
          productSku: 'PHA-BAND-1',
          unitCost: 18,
          orderedQty: 50,
        }),
      ],
    }),
    order({
      id: 'po-p-0003',
      poNumber: 'PO-0003',
      businessId: P,
      branchId: 'br-demo-pharmacy-main',
      supplierId: 'sup-p-care',
      supplierName: 'MedSupply Care Ethiopia',
      status: 'draft',
      notes: 'Draft — first-aid supplies.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      createdAt: '2025-12-12T08:00:00.000Z',
      updatedAt: '2025-12-12T08:00:00.000Z',
      at: '2025-12-12T08:00:00.000Z',
      lines: [
        line({
          id: 'pol-p-0003-1',
          productId: 'prod-p-thermometer',
          productName: 'Digital thermometer',
          productSku: 'PHA-THERM-1',
          unitCost: 145,
          orderedQty: 12,
        }),
      ],
    }),
    // -- Cosmetics ----------------------------------------------------------------------
    order({
      id: 'po-c-0001',
      poNumber: 'PO-0001',
      businessId: C,
      branchId: 'br-demo-cosmetics-main',
      supplierId: 'sup-c-beauty',
      supplierName: 'Beauty World Trading',
      status: 'ordered',
      expectedDeliveryDate: '2025-12-21',
      notes: 'Holiday-season cosmetics restock.',
      createdBy: 'demo-owner',
      createdByName: 'Demo Owner',
      submittedByName: 'Demo Owner',
      approvedByName: 'Demo Owner',
      submittedAt: '2025-11-15T09:00:00.000Z',
      approvedAt: '2025-11-15T10:30:00.000Z',
      orderedAt: '2025-11-16T08:00:00.000Z',
      createdAt: '2025-11-15T08:30:00.000Z',
      updatedAt: '2025-11-16T08:00:00.000Z',
      at: '2025-11-15T08:30:00.000Z',
      lines: [
        line({
          id: 'pol-c-0001-1',
          productId: 'prod-c-serum',
          productName: 'Vitamin C serum',
          productSku: 'COS-SERUM-1',
          unitCost: 480,
          orderedQty: 25,
        }),
        line({
          id: 'pol-c-0001-2',
          productId: 'prod-c-lipstick',
          productName: 'Matte lipstick',
          productSku: 'COS-LIP-1',
          unitCost: 210,
          orderedQty: 40,
        }),
      ],
    }),
    order({
      id: 'po-c-0002',
      poNumber: 'PO-0002',
      businessId: C,
      branchId: 'br-demo-cosmetics-bole',
      supplierId: 'sup-c-natura',
      supplierName: 'Natura Cosmetics Factory',
      status: 'approved',
      expectedDeliveryDate: '2026-01-08',
      notes: 'Local skincare line — approved.',
      createdBy: 'demo-manager',
      createdByName: 'Demo Manager',
      submittedByName: 'Demo Manager',
      approvedByName: 'Demo Owner',
      submittedAt: '2025-12-08T11:00:00.000Z',
      approvedAt: '2025-12-09T09:00:00.000Z',
      createdAt: '2025-12-08T10:30:00.000Z',
      updatedAt: '2025-12-09T09:00:00.000Z',
      at: '2025-12-08T10:30:00.000Z',
      lines: [
        line({
          id: 'pol-c-0002-1',
          productId: 'prod-c-cream',
          productName: 'Moisturizing cream',
          productSku: 'COS-CREAM-1',
          unitCost: 260,
          orderedQty: 30,
        }),
      ],
    }),
  ];

  // Linked deliveries: fashion PO-0001 partially received, pharmacy PO-0001
  // fully received. Completed records carry the accepted/rejected quantities
  // the PO derives from.
  const receivingRecords: ReceivingRecord[] = [
    receiving({
      id: 'rcv-f-0001',
      businessId: F,
      branchId: 'br-demo-fashion-main',
      reference: 'PO-0001 — delivery 1',
      purchaseOrderId: 'po-f-0001',
      status: 'completed',
      createdBy: 'Demo Manager',
      inspectedBy: 'Demo Manager',
      inspectedAt: '2025-12-01T11:30:00.000Z',
      notes: 'First partial delivery; two tote bags damaged in transit.',
      at: '2025-11-30T09:00:00.000Z',
      lines: [
        {
          productId: 'prod-f-tote',
          productName: 'Canvas tote bag',
          productSku: 'FAS-TOTE-1',
          expectedQty: 40,
          deliveredQty: 40,
          acceptedQty: 38,
          rejectedQty: 2,
          note: '2 units torn handles — rejected',
        },
        {
          productId: 'prod-f-socks',
          productName: 'Cotton socks (3-pack)',
          productSku: 'FAS-SOCKS-1',
          expectedQty: 20,
          deliveredQty: 20,
          acceptedQty: 20,
          rejectedQty: 0,
        },
      ],
    }),
    receiving({
      id: 'rcv-p-0001',
      businessId: P,
      branchId: 'br-demo-pharmacy-main',
      reference: 'PO-0001 — delivery 1',
      purchaseOrderId: 'po-p-0001',
      status: 'completed',
      createdBy: 'Demo Manager',
      inspectedBy: 'Demo Manager',
      inspectedAt: '2025-11-18T14:00:00.000Z',
      at: '2025-11-17T08:00:00.000Z',
      lines: [
        {
          productId: 'prod-p-paracetamol',
          productName: 'Paracetamol 500mg',
          productSku: 'PHA-PARA-500',
          expectedQty: 100,
          deliveredQty: 100,
          acceptedQty: 100,
          rejectedQty: 0,
        },
        {
          productId: 'prod-p-ors',
          productName: 'Oral rehydration salts',
          productSku: 'PHA-ORS-1',
          expectedQty: 60,
          deliveredQty: 60,
          acceptedQty: 55,
          rejectedQty: 5,
          note: '5 sachets past expiry — rejected',
        },
        {
          productId: 'prod-p-vitc',
          productName: 'Vitamin C 1000mg',
          productSku: 'PHA-VITC-1',
          expectedQty: 40,
          deliveredQty: 40,
          acceptedQty: 40,
          rejectedQty: 0,
        },
      ],
    }),
  ];

  const events: PurchaseOrderEvent[] = [
    event({
      id: 'pev-g-1',
      businessId: G,
      branchId: 'br-demo-grocery-main',
      actorId: 'demo-owner',
      actorName: 'Demo Owner',
      action: 'supplier.created',
      entityType: 'supplier',
      entityId: 'sup-g-addy',
      at: '2025-11-02T08:00:00.000Z',
    }),
    event({
      id: 'pev-g-2',
      businessId: G,
      branchId: 'br-demo-grocery-main',
      actorId: 'demo-owner',
      actorName: 'Demo Owner',
      action: 'po.created',
      entityType: 'purchase_order',
      entityId: 'po-g-0001',
      at: '2025-11-10T09:00:00.000Z',
    }),
    event({
      id: 'pev-g-3',
      businessId: G,
      branchId: 'br-demo-grocery-main',
      actorId: 'demo-owner',
      actorName: 'Demo Owner',
      action: 'po.ordered',
      entityType: 'purchase_order',
      entityId: 'po-g-0001',
      at: '2025-11-11T08:30:00.000Z',
    }),
    event({
      id: 'pev-f-1',
      businessId: F,
      branchId: 'br-demo-fashion-main',
      actorId: 'demo-manager',
      actorName: 'Demo Manager',
      action: 'po.delivery_inspected',
      entityType: 'purchase_order',
      entityId: 'po-f-0001',
      note: 'Delivery 1 inspected — 38/40 totes accepted',
      at: '2025-12-01T11:30:00.000Z',
    }),
    event({
      id: 'pev-p-1',
      businessId: P,
      branchId: 'br-demo-pharmacy-main',
      actorId: 'demo-owner',
      actorName: 'Demo Owner',
      action: 'po.created',
      entityType: 'purchase_order',
      entityId: 'po-p-0001',
      at: '2025-11-01T08:30:00.000Z',
    }),
    event({
      id: 'pev-p-2',
      businessId: P,
      branchId: 'br-demo-pharmacy-main',
      actorId: 'demo-manager',
      actorName: 'Demo Manager',
      action: 'po.delivery_inspected',
      entityType: 'purchase_order',
      entityId: 'po-p-0001',
      note: 'Fully received; 5 ORS rejected (expired)',
      at: '2025-11-18T14:00:00.000Z',
    }),
  ];

  return {
    suppliers,
    orders,
    receivingRecords,
    events,
    sequences: { [G]: 4, [F]: 3, [P]: 3, [C]: 2 },
  };
}

export const PURCHASING_STORES: readonly DemoStoreName[] = [
  DEMO_STORES.suppliers,
  DEMO_STORES.purchaseOrders,
  DEMO_STORES.purchasingEvents,
  // purchasing seeds linked receiving records into the shared store
  DEMO_STORES.receivingRecords,
] as const;
