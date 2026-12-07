import type { RegisterSession, Sale, SaleItem, SalesReturn } from './sales.types';

/**
 * Demo sales fixtures — historical records consistent with the catalog seed
 * (real product ids/SKUs/prices). Sales do NOT write stock: balances were
 * already seeded by the inventory module; these records exist so history,
 * receipts, register sessions and returns render with realistic data.
 */

const GROCERY = 'biz-demo-grocery';
const PHARMACY = 'biz-demo-pharmacy';
const FASHION = 'biz-demo-fashion';
const COSMETICS = 'biz-demo-cosmetics';

const G_MAIN = 'br-demo-grocery-main';
const G_BOLE = 'br-demo-grocery-bole';
const P_MAIN = 'br-demo-pharmacy-main';
const F_MAIN = 'br-demo-fashion-main';
const C_MAIN = 'br-demo-cosmetics-main';

function item(
  productId: string,
  name: string,
  sku: string,
  qty: number,
  unitPrice: number,
  extra?: Partial<SaleItem>,
): SaleItem {
  return {
    productId,
    productName: name,
    productSku: sku,
    qty,
    unitPrice,
    lineTotal: qty * unitPrice,
    ...extra,
  };
}

function sale(
  partial: Omit<Sale, 'tax' | 'total' | 'itemCount' | 'subtotal' | 'syncStatus' | 'status'> & {
    status?: Sale['status'];
    syncStatus?: Sale['syncStatus'];
  },
): Sale {
  const { status = 'completed', syncStatus = 'synced', ...rest } = partial;
  const subtotal = rest.items.reduce((s, i) => s + i.lineTotal, 0);
  const taxable = subtotal - rest.discount;
  const tax = Math.round(taxable * 0.15 * 100) / 100;
  return {
    ...rest,
    status,
    syncStatus,
    itemCount: rest.items.reduce((n, i) => n + i.qty, 0),
    subtotal,
    tax,
    total: Math.round((taxable + tax) * 100) / 100,
  };
}

function daysAgo(days: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

export interface SalesSeed {
  sales: Sale[];
  sessions: RegisterSession[];
  returns: SalesReturn[];
}

export function buildSalesSeed(): SalesSeed {
  const sessions: RegisterSession[] = [
    {
      id: 'rs-demo-grocery-main-open',
      businessId: GROCERY,
      branchId: G_MAIN,
      registerName: 'Register 1',
      openedBy: 'demo-cashier',
      openedByName: 'Demo Cashier',
      openingFloat: 500,
      status: 'open',
      createdAt: daysAgo(0, 8),
    },
    {
      id: 'rs-demo-grocery-bole-yesterday',
      businessId: GROCERY,
      branchId: G_BOLE,
      registerName: 'Register 1',
      openedBy: 'demo-cashier',
      openedByName: 'Demo Cashier',
      openingFloat: 500,
      closedBy: 'demo-cashier',
      closedByName: 'Demo Cashier',
      closedAt: daysAgo(1, 21),
      expectedCash: 1830,
      actualCash: 1830,
      difference: 0,
      status: 'closed',
      createdAt: daysAgo(1, 8),
    },
    {
      id: 'rs-demo-pharmacy-yesterday',
      businessId: PHARMACY,
      branchId: P_MAIN,
      registerName: 'Register 1',
      openedBy: 'demo-cashier',
      openedByName: 'Demo Cashier',
      openingFloat: 1000,
      closedBy: 'demo-cashier',
      closedByName: 'Demo Cashier',
      closedAt: daysAgo(1, 20),
      expectedCash: 2210,
      actualCash: 2205,
      difference: -5,
      status: 'closed',
      createdAt: daysAgo(1, 8),
    },
    {
      id: 'rs-demo-fashion-week',
      businessId: FASHION,
      branchId: F_MAIN,
      registerName: 'Register 1',
      openedBy: 'demo-cashier',
      openedByName: 'Demo Cashier',
      openingFloat: 800,
      status: 'open',
      createdAt: daysAgo(2, 9),
    },
  ];

  const sales: Sale[] = [
    sale({
      id: 'sale-demo-g-001',
      receiptNo: 'RCP-G-0001',
      businessId: GROCERY,
      branchId: G_MAIN,
      registerSessionId: 'rs-demo-grocery-main-open',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(0, 9),
      items: [
        item('prod-g-teff-1', 'Teff (ዳጉሳ) 1kg', 'GR-TEFF-1KG', 2, 85),
        item('prod-g-sugar-1', 'White Sugar 1kg', 'GR-SUGAR-1KG', 1, 65),
        item('prod-g-milk-1l', 'Fresh Cow Milk 1L', 'DA-MILK-1L', 2, 95),
      ],
      discount: 0,
      payment: {
        method: 'cash',
        amountTendered: 500,
        changeGiven: 500 - Math.round(430 * 1.15 * 100) / 100,
        status: 'completed',
      },
    }),
    sale({
      id: 'sale-demo-g-002',
      receiptNo: 'RCP-G-0002',
      businessId: GROCERY,
      branchId: G_MAIN,
      registerSessionId: 'rs-demo-grocery-main-open',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(0, 11),
      items: [
        item('prod-g-rice-5', 'Long Grain Rice 5kg', 'GR-RICE-5KG', 1, 320),
        item('prod-g-oil-1l', 'Sunflower Cooking Oil 1L', 'GR-OIL-1L', 2, 210),
        item('prod-g-biscuit', 'Cream Biscuits Assorted 400g', 'SN-BISC-400', 3, 65),
      ],
      discount: 20,
      payment: {
        method: 'card',
        cardReference: 'SIM-448211',
        status: 'simulated',
      },
    }),
    sale({
      id: 'sale-demo-g-003',
      receiptNo: 'RCP-G-0003',
      businessId: GROCERY,
      branchId: G_MAIN,
      registerSessionId: 'rs-demo-grocery-main-open',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(0, 13),
      items: [
        item('prod-g-water-15', 'Bottled Drinking Water 1.5L', 'GR-WATER-15', 6, 30),
        item('prod-g-cola', 'Cola Soft Drink 500ml', 'BV-COLA-500', 4, 25),
        item('prod-g-soap-4', 'Bar Soap 4-pack', 'HM-SOAP-4', 2, 120),
      ],
      discount: 0,
      payment: {
        method: 'cash',
        amountTendered: 400,
        changeGiven: 400 - Math.round(470 * 1.15 * 100) / 100,
        status: 'completed',
      },
    }),
    sale({
      id: 'sale-demo-g-004',
      receiptNo: 'RCP-G-0004',
      businessId: GROCERY,
      branchId: G_BOLE,
      registerSessionId: 'rs-demo-grocery-bole-yesterday',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(1, 10),
      items: [
        item('prod-g-teff-25', 'Teff (ዳጉሳ) 25kg sack', 'GR-TEFF-25KG', 1, 1950),
        item('prod-g-eggs-tray', 'Fresh Eggs — tray of 30', 'DA-EGG-TRAY', 2, 240),
      ],
      discount: 0,
      payment: { method: 'cash', amountTendered: 2500, changeGiven: 412.5, status: 'completed' },
    }),
    sale({
      id: 'sale-demo-g-005',
      receiptNo: 'RCP-G-0005',
      businessId: GROCERY,
      branchId: G_BOLE,
      registerSessionId: 'rs-demo-grocery-bole-yesterday',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(1, 15),
      items: [
        item('prod-g-tomato-fresh', 'Fresh Tomato 1kg', 'FP-TOMATO-1KG', 3, 40),
        item('prod-g-potato', 'Potato 1kg', 'FP-POTATO-1KG', 2, 35),
        item('prod-g-bread', 'White Bread loaf', 'BA-BREAD-LOAF', 4, 35),
      ],
      discount: 0,
      payment: { method: 'card', cardReference: 'SIM-447980', status: 'simulated' },
    }),
    sale({
      id: 'sale-demo-p-001',
      receiptNo: 'RCP-P-0001',
      businessId: PHARMACY,
      branchId: P_MAIN,
      registerSessionId: 'rs-demo-pharmacy-yesterday',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(1, 9),
      items: [
        item('prod-p-paracetamol', 'Paracetamol 500mg tablets — 20 tablets', 'RX-PARA-500', 2, 28),
        item('prod-p-vitc', 'Vitamin C 1000mg effervescent — tube of 20', 'VIT-C-1000', 1, 210),
        item('prod-p-bandage', 'Adhesive Bandages — pack of 20', 'FA-BAND-20', 3, 70),
      ],
      discount: 0,
      payment: {
        method: 'cash',
        amountTendered: 500,
        changeGiven: 500 - Math.round(389 * 1.15 * 100) / 100,
        status: 'completed',
      },
    }),
    sale({
      id: 'sale-demo-p-002',
      receiptNo: 'RCP-P-0002',
      businessId: PHARMACY,
      branchId: P_MAIN,
      registerSessionId: 'rs-demo-pharmacy-yesterday',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(2, 14),
      items: [
        item('prod-p-ors', 'Oral Rehydration Salts (ORS) — box of 10 sachets', 'OTC-ORS-10', 2, 55),
        item('prod-p-sanitizer', 'Hand Sanitizer 500ml', 'PC-SAN-500', 1, 165),
      ],
      discount: 0,
      payment: { method: 'card', cardReference: 'SIM-447102', status: 'simulated' },
    }),
    sale({
      id: 'sale-demo-f-001',
      receiptNo: 'RCP-F-0001',
      businessId: FASHION,
      branchId: F_MAIN,
      registerSessionId: 'rs-demo-fashion-week',
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(2, 11),
      items: [
        item('prod-f-tee', 'Cotton Crew T-Shirt', 'FA-TEE', 2, 380, {
          variantId: 'var-f-tee-m',
          variantName: 'Medium',
          variantSku: 'FA-TEE-M',
          unitPrice: 380,
        }),
        item('prod-f-belt', 'Genuine Leather Belt', 'FA-BELT', 1, 550),
      ],
      discount: 0,
      payment: {
        method: 'cash',
        amountTendered: 1500,
        changeGiven: 1500 - Math.round(1310 * 1.15 * 100) / 100,
        status: 'completed',
      },
    }),
    sale({
      id: 'sale-demo-c-001',
      receiptNo: 'RCP-C-0001',
      businessId: COSMETICS,
      branchId: C_MAIN,
      registerSessionId: undefined,
      cashierId: 'demo-cashier',
      cashierName: 'Demo Cashier',
      createdAt: daysAgo(1, 16),
      items: [
        item('prod-c-serum', 'Hydrating Facial Serum 30ml', 'CS-SERUM-30', 1, 650),
        item('prod-c-lipstick', 'Matte Lipstick', 'MK-LIP-MATTE', 2, 290, {
          variantId: 'var-c-lip-red',
          variantName: 'Classic Red',
          variantSku: 'MK-LIP-RED',
        }),
      ],
      discount: 50,
      payment: { method: 'card', cardReference: 'SIM-447555', status: 'simulated' },
    }),
  ];

  const returns: SalesReturn[] = [
    {
      id: 'ret-demo-g-001',
      businessId: GROCERY,
      branchId: G_MAIN,
      saleId: 'sale-demo-g-003',
      receiptNo: 'RCP-G-0003',
      status: 'approved',
      lines: [
        {
          productId: 'prod-g-cola',
          productName: 'Cola Soft Drink 500ml',
          productSku: 'BV-COLA-500',
          qty: 1,
          reason: 'Customer changed mind — unopened',
          resellable: true,
        },
      ],
      refundMethod: 'cash',
      refundAmount: 28.75,
      createdBy: 'demo-manager',
      createdByName: 'Demo Manager',
      resolvedBy: 'demo-manager',
      resolvedByName: 'Demo Manager',
      resolvedAt: daysAgo(0, 17),
      createdAt: daysAgo(0, 16),
    },
  ];

  return { sales, sessions, returns };
}
