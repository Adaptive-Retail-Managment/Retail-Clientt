import { allCatalogSeeds } from '../../catalog/api/catalog.seed';
import type { Product } from '../../catalog/api/catalog.types';
import type {
  ExpiryReport,
  ReceivingRecord,
  StockBalance,
  StockMovement,
  Stocktake,
  StockTransfer,
} from './inventory.types';

/**
 * Inventory seed fixtures.
 *
 * Balances are DERIVED from the catalog seed products' stockByBranch values —
 * the catalog fixtures are the single source of truth for opening stock, so
 * seeded inventory can never contradict the catalog. Workflow records
 * (stocktakes, transfers, receiving, expiry reports) are realistic examples
 * whose balance effects are already reflected in those opening quantities.
 */

export const ACTOR = {
  owner: 'Demo Owner',
  admin: 'Demo Admin',
  manager: 'Demo Manager',
  staff: 'Demo Staff',
};

function balanceId(businessId: string, branchId: string, productId: string, variantId?: string) {
  return `${businessId}|${branchId}|${productId}|${variantId ?? '-'}`;
}

function denorm(p: Product) {
  return {
    productName: p.name,
    productSku: p.sku,
    categoryId: p.categoryId,
    industry: p.industry,
  };
}

export interface InventorySeed {
  balances: StockBalance[];
  movements: StockMovement[];
  stocktakes: Stocktake[];
  transfers: StockTransfer[];
  receivingRecords: ReceivingRecord[];
  expiryReports: ExpiryReport[];
}

export function buildInventorySeed(): InventorySeed {
  const balances: StockBalance[] = [];
  const movements: StockMovement[] = [];
  const now = '2026-12-01T09:00:00.000Z';

  for (const seed of allCatalogSeeds()) {
    const businessId = seed.categories[0]!.businessId;
    for (const p of seed.products) {
      const base = denorm(p);
      for (const s of p.stockByBranch) {
        const id = balanceId(businessId, s.branchId, p.id);
        balances.push({
          id,
          businessId,
          branchId: s.branchId,
          productId: p.id,
          ...base,
          onHand: s.onHand,
          reserved: 0,
          quarantined: 0,
          reorderLevel: p.reorderLevel,
          updatedAt: now,
        });
        movements.push({
          id: `mov-seed-${id}`,
          businessId,
          branchId: s.branchId,
          productId: p.id,
          type: 'initial',
          qtyDelta: s.onHand,
          onHandBefore: 0,
          onHandAfter: s.onHand,
          reason: 'Opening stock',
          referenceType: 'manual',
          performedBy: ACTOR.owner,
          ...base,
          createdAt: '2026-10-01T08:00:00.000Z',
        });
      }
      for (const v of p.variants) {
        for (const s of v.stockByBranch) {
          const id = balanceId(businessId, s.branchId, p.id, v.id);
          balances.push({
            id,
            businessId,
            branchId: s.branchId,
            productId: p.id,
            variantId: v.id,
            productName: p.name,
            productSku: p.sku,
            variantName: v.name,
            variantSku: v.sku,
            categoryId: p.categoryId,
            industry: p.industry,
            onHand: s.onHand,
            reserved: 0,
            quarantined: 0,
            reorderLevel: p.reorderLevel,
            updatedAt: now,
          });
          movements.push({
            id: `mov-seed-${id}`,
            businessId,
            branchId: s.branchId,
            productId: p.id,
            variantId: v.id,
            type: 'initial',
            qtyDelta: s.onHand,
            onHandBefore: 0,
            onHandAfter: s.onHand,
            reason: 'Opening stock',
            referenceType: 'manual',
            performedBy: ACTOR.owner,
            productName: p.name,
            productSku: p.sku,
            variantName: v.name,
            createdAt: '2026-10-01T08:00:00.000Z',
          });
        }
      }
    }
  }

  const stocktakes = seedStocktakes(balances);
  const transfers = seedTransfers(balances);
  const receivingRecords = seedReceiving(balances);
  const expiryReports = seedExpiry(balances, movements);
  seedWorkflowMovements(balances, movements, transfers, receivingRecords);

  return { balances, movements, stocktakes, transfers, receivingRecords, expiryReports };
}

/**
 * Synthesizes the movement records that the seeded workflow fixtures imply —
 * opening balances already reflect their final state, so before/after values
 * are reconstructed around the current on-hand. Keeps the audit trail
 * consistent: every completed transfer/receipt has matching movements.
 */
function seedWorkflowMovements(
  balances: StockBalance[],
  movements: StockMovement[],
  transfers: StockTransfer[],
  receivingRecords: ReceivingRecord[],
): void {
  const balanceAt = (branchId: string, productId: string, variantId?: string) =>
    balances.find(
      (b) =>
        b.branchId === branchId &&
        b.productId === productId &&
        (b.variantId ?? undefined) === (variantId ?? undefined),
    );

  for (const tr of transfers) {
    if (!['in_transit', 'received'].includes(tr.status)) continue;
    for (const line of tr.lines) {
      const src = balanceAt(tr.fromBranchId, line.productId, line.variantId);
      // Source was deducted at dispatch: current onHand is the "after".
      movements.push({
        id: `mov-seed-${tr.id}-out-${line.productId}-${line.variantId ?? '-'}`,
        businessId: tr.businessId,
        branchId: tr.fromBranchId,
        productId: line.productId,
        variantId: line.variantId,
        type: 'transfer_out',
        qtyDelta: -line.qty,
        onHandBefore: (src?.onHand ?? 0) + line.qty,
        onHandAfter: src?.onHand ?? 0,
        reason: `Transfer ${tr.id} → ${tr.toBranchId}`,
        referenceId: tr.id,
        referenceType: 'transfer',
        performedBy: tr.dispatchedBy ?? tr.requestedBy,
        productName: line.productName,
        productSku: line.productSku,
        variantName: line.variantName,
        createdAt: tr.dispatchedAt ?? tr.approvedAt ?? tr.createdAt,
      });
      if (tr.status === 'received') {
        const dst = balanceAt(tr.toBranchId, line.productId, line.variantId);
        movements.push({
          id: `mov-seed-${tr.id}-in-${line.productId}-${line.variantId ?? '-'}`,
          businessId: tr.businessId,
          branchId: tr.toBranchId,
          productId: line.productId,
          variantId: line.variantId,
          type: 'transfer_in',
          qtyDelta: line.qty,
          onHandBefore: (dst?.onHand ?? 0) - line.qty,
          onHandAfter: dst?.onHand ?? 0,
          reason: `Transfer ${tr.id} from ${tr.fromBranchId}`,
          referenceId: tr.id,
          referenceType: 'transfer',
          performedBy: tr.receivedBy ?? tr.requestedBy,
          productName: line.productName,
          productSku: line.productSku,
          variantName: line.variantName,
          createdAt: tr.receivedAt ?? tr.createdAt,
        });
      }
    }
  }

  for (const rcv of receivingRecords) {
    if (rcv.status !== 'completed') continue;
    for (const line of rcv.lines) {
      if (!line.acceptedQty) continue;
      const bal = balanceAt(rcv.branchId, line.productId, line.variantId);
      movements.push({
        id: `mov-seed-${rcv.id}-${line.productId}-${line.variantId ?? '-'}`,
        businessId: rcv.businessId,
        branchId: rcv.branchId,
        productId: line.productId,
        variantId: line.variantId,
        type: 'receiving',
        qtyDelta: line.acceptedQty,
        onHandBefore: (bal?.onHand ?? 0) - line.acceptedQty,
        onHandAfter: bal?.onHand ?? 0,
        reason: `Delivery ${rcv.reference ?? rcv.id} accepted`,
        referenceId: rcv.id,
        referenceType: 'receiving',
        performedBy: rcv.inspectedBy ?? rcv.createdBy,
        productName: line.productName,
        productSku: line.productSku,
        variantName: line.variantName,
        createdAt: rcv.inspectedAt ?? rcv.createdAt,
      });
    }
  }
}

// -- Workflow fixtures -------------------------------------------------------

function seedStocktakes(balances: StockBalance[]): Stocktake[] {
  const groceryMain = balances.filter(
    (b) =>
      b.businessId === 'biz-demo-grocery' && b.branchId === 'br-demo-grocery-main' && !b.variantId,
  );
  const dairy = groceryMain.filter((b) => b.categoryId === 'cat-g-dairy');
  const pharmacyMain = balances.filter((b) => b.businessId === 'biz-demo-pharmacy');

  const line = (b: StockBalance, counted?: number) => ({
    productId: b.productId,
    productName: b.productName,
    productSku: b.productSku,
    expectedQty: b.onHand,
    countedQty: counted,
    variance: counted !== undefined ? counted - b.onHand : undefined,
  });

  return [
    {
      id: 'st-demo-grocery-dairy',
      businessId: 'biz-demo-grocery',
      branchId: 'br-demo-grocery-main',
      status: 'in_progress',
      scope: 'partial',
      createdBy: ACTOR.manager,
      notes: 'Monthly dairy section count',
      lines: dairy.map((b) => line(b)),
      createdAt: '2026-11-28T10:00:00.000Z',
      startedAt: '2026-11-28T10:05:00.000Z',
    },
    {
      id: 'st-demo-pharmacy-full',
      businessId: 'biz-demo-pharmacy',
      branchId: 'br-demo-pharmacy-main',
      status: 'pending_review',
      scope: 'full',
      createdBy: ACTOR.manager,
      reviewedBy: undefined,
      notes: 'End-of-month full count',
      lines: pharmacyMain.map((b) => line(b, b.onHand + (b.productSku === 'OTC-ORS-10' ? -2 : 0))),
      createdAt: '2026-11-20T09:00:00.000Z',
      startedAt: '2026-11-20T09:10:00.000Z',
      submittedAt: '2026-11-25T16:00:00.000Z',
    },
    {
      id: 'st-demo-grocery-oct',
      businessId: 'biz-demo-grocery',
      branchId: 'br-demo-grocery-bole',
      status: 'completed',
      scope: 'partial',
      createdBy: ACTOR.manager,
      reviewedBy: ACTOR.owner,
      notes: 'Bole dry-goods recount — no variance',
      lines: balances
        .filter(
          (b) =>
            b.businessId === 'biz-demo-grocery' &&
            b.branchId === 'br-demo-grocery-bole' &&
            b.categoryId === 'cat-g-staples',
        )
        .map((b) => ({ ...line(b, b.onHand), variance: 0 })),
      createdAt: '2026-10-28T08:00:00.000Z',
      startedAt: '2026-10-28T08:30:00.000Z',
      submittedAt: '2026-10-29T12:00:00.000Z',
      completedAt: '2026-10-30T09:00:00.000Z',
    },
  ];
}

function seedTransfers(balances: StockBalance[]): StockTransfer[] {
  const find = (businessId: string, branchId: string, sku: string, variantSku?: string) =>
    balances.find(
      (b) =>
        b.businessId === businessId &&
        b.branchId === branchId &&
        b.productSku === sku &&
        (variantSku ? b.variantSku === variantSku : !b.variantId),
    );

  // Received transfer: main→bole moved 10 bags of rice and 6 oil bottles.
  // Opening balances already reflect the post-transfer state.
  const rice = find('biz-demo-grocery', 'br-demo-grocery-main', 'GR-RICE-5KG');
  const oil = find('biz-demo-grocery', 'br-demo-grocery-main', 'GR-OIL-1L');

  // In-transit transfer: 4 detergent packs bole→main, source already deducted.
  const detergent = find('biz-demo-grocery', 'br-demo-grocery-bole', 'HM-DET-1KG');

  // Approved (not yet dispatched): fashion shoes merkato→main.
  const shoe = find('biz-demo-fashion', 'br-demo-fashion-merkato', 'FA-SHOE-RUN', 'FA-SHOE-42');

  const line = (b: StockBalance | undefined, qty: number) =>
    b
      ? {
          productId: b.productId,
          variantId: b.variantId,
          productName: b.productName,
          productSku: b.productSku,
          variantName: b.variantName,
          qty,
        }
      : null;

  return [
    {
      id: 'tr-demo-grocery-rice-oil',
      businessId: 'biz-demo-grocery',
      fromBranchId: 'br-demo-grocery-main',
      toBranchId: 'br-demo-grocery-bole',
      status: 'received',
      lines: [line(rice, 10), line(oil, 6)].filter(Boolean) as StockTransfer['lines'],
      requestedBy: ACTOR.manager,
      approvedBy: ACTOR.owner,
      dispatchedBy: ACTOR.manager,
      receivedBy: ACTOR.manager,
      notes: 'Restock Bole branch',
      createdAt: '2026-11-18T09:00:00.000Z',
      approvedAt: '2026-11-18T11:00:00.000Z',
      dispatchedAt: '2026-11-19T08:00:00.000Z',
      receivedAt: '2026-11-19T14:00:00.000Z',
    },
    {
      id: 'tr-demo-grocery-detergent',
      businessId: 'biz-demo-grocery',
      fromBranchId: 'br-demo-grocery-bole',
      toBranchId: 'br-demo-grocery-main',
      status: 'in_transit',
      lines: [line(detergent, 4)].filter(Boolean) as StockTransfer['lines'],
      requestedBy: ACTOR.manager,
      approvedBy: ACTOR.owner,
      dispatchedBy: ACTOR.manager,
      notes: 'Main branch detergent top-up',
      createdAt: '2026-12-01T08:00:00.000Z',
      approvedAt: '2026-12-01T10:00:00.000Z',
      dispatchedAt: '2026-12-02T09:00:00.000Z',
    },
    {
      id: 'tr-demo-fashion-shoes',
      businessId: 'biz-demo-fashion',
      fromBranchId: 'br-demo-fashion-merkato',
      toBranchId: 'br-demo-fashion-main',
      status: 'approved',
      lines: [line(shoe, 2)].filter(Boolean) as StockTransfer['lines'],
      requestedBy: ACTOR.manager,
      approvedBy: ACTOR.owner,
      notes: 'EU 42 runners to Bole floor',
      createdAt: '2026-12-02T13:00:00.000Z',
      approvedAt: '2026-12-03T09:00:00.000Z',
    },
  ];
}

function seedReceiving(balances: StockBalance[]): ReceivingRecord[] {
  const find = (businessId: string, sku: string) =>
    balances.find((b) => b.businessId === businessId && b.productSku === sku && !b.variantId);

  const ors = find('biz-demo-pharmacy', 'OTC-ORS-10');
  const cereal = find('biz-demo-grocery', 'GR-TEFF-25KG');

  const line = (
    b: StockBalance | undefined,
    expected: number,
    delivered: number,
    accepted: number,
    rejected: number,
  ) =>
    b
      ? {
          productId: b.productId,
          productName: b.productName,
          productSku: b.productSku,
          expectedQty: expected,
          deliveredQty: delivered,
          acceptedQty: accepted,
          rejectedQty: rejected,
        }
      : null;

  return [
    {
      id: 'rcv-demo-pharmacy-ors',
      businessId: 'biz-demo-pharmacy',
      branchId: 'br-demo-pharmacy-main',
      reference: 'SUP-DELIVERY-1042',
      status: 'pending',
      lines: [line(ors, 20, 20, 0, 0)].filter(Boolean) as ReceivingRecord['lines'],
      createdBy: ACTOR.manager,
      notes: 'MedSupply wholesale drop-off — awaiting inspection',
      createdAt: '2026-12-04T07:30:00.000Z',
    },
    {
      id: 'rcv-demo-grocery-teff',
      businessId: 'biz-demo-grocery',
      branchId: 'br-demo-grocery-main',
      reference: 'SUP-FARM-2210',
      status: 'completed',
      lines: [line(cereal, 6, 6, 6, 0)].filter(Boolean) as ReceivingRecord['lines'],
      createdBy: ACTOR.manager,
      inspectedBy: ACTOR.manager,
      notes: 'Teff cooperative delivery — all accepted',
      createdAt: '2026-11-10T08:00:00.000Z',
      inspectedAt: '2026-11-10T10:30:00.000Z',
    },
  ];
}

function seedExpiry(balances: StockBalance[], movements: StockMovement[]): ExpiryReport[] {
  const pharmacy = 'biz-demo-pharmacy';
  const main = 'br-demo-pharmacy-main';
  const find = (sku: string, variantSku?: string) =>
    balances.find(
      (b) =>
        b.businessId === pharmacy &&
        b.branchId === main &&
        b.productSku === sku &&
        (variantSku ? b.variantSku === variantSku : !b.variantId),
    );

  const cough = find('OTC-COUGH-100');
  const multivit = find('VIT-MULTI-200');
  const insulin = find('RX-INSULIN-PEN');

  // Quarantined: 5 bottles of cough syrup pulled from sale. The seeded
  // balance for this product already carries quarantined=5 (see below).
  const reports: ExpiryReport[] = [
    {
      id: 'exp-demo-cough',
      businessId: pharmacy,
      branchId: main,
      productId: cough?.productId ?? '',
      productName: cough?.productName ?? '',
      productSku: cough?.productSku ?? '',
      batchLabel: 'BATCH-CGH-2025-11',
      expiryDate: '2026-11-30',
      reportedQty: 5,
      status: 'quarantined',
      reason: 'Near expiry — verify before sale',
      reportedBy: ACTOR.staff,
      verifiedBy: ACTOR.manager,
      quarantinedQty: 5,
      notes: 'Batch labelled Nov 2025; pulled pending disposal review',
      createdAt: '2026-11-27T09:00:00.000Z',
      verifiedAt: '2026-11-27T11:00:00.000Z',
      quarantinedAt: '2026-11-27T11:05:00.000Z',
    },
    {
      id: 'exp-demo-multivit',
      businessId: pharmacy,
      branchId: main,
      productId: multivit?.productId ?? '',
      productName: multivit?.productName ?? '',
      productSku: multivit?.productSku ?? '',
      batchLabel: 'BATCH-MVT-2026-01',
      expiryDate: '2027-01-15',
      reportedQty: 3,
      status: 'reported',
      reason: 'Possible temperature excursion during delivery',
      reportedBy: ACTOR.staff,
      quarantinedQty: 0,
      notes: 'Awaiting manager verification',
      createdAt: '2026-12-03T15:00:00.000Z',
    },
    {
      id: 'exp-demo-insulin',
      businessId: pharmacy,
      branchId: main,
      productId: insulin?.productId ?? '',
      productName: insulin?.productName ?? '',
      productSku: insulin?.productSku ?? '',
      batchLabel: 'BATCH-INS-2025-08',
      expiryDate: '2026-08-01',
      reportedQty: 2,
      status: 'disposed',
      reason: 'Expired stock written off',
      reportedBy: ACTOR.staff,
      verifiedBy: ACTOR.manager,
      quarantinedQty: 2,
      notes: 'Disposed per pharmacy disposal log',
      createdAt: '2026-09-02T10:00:00.000Z',
      verifiedAt: '2026-09-02T12:00:00.000Z',
      quarantinedAt: '2026-09-02T12:30:00.000Z',
      resolvedAt: '2026-09-05T09:00:00.000Z',
    },
  ];

  // Apply quarantine state to balances + matching movement records.
  for (const report of reports) {
    const balance = balances.find(
      (b) =>
        b.businessId === report.businessId &&
        b.branchId === report.branchId &&
        b.productId === report.productId,
    );
    if (!balance) continue;
    if (report.status === 'quarantined') {
      // Quarantine moves units out of onHand into the quarantined counter.
      balance.onHand -= report.quarantinedQty;
      balance.quarantined = report.quarantinedQty;
      movements.push({
        id: `mov-seed-quar-${report.id}`,
        businessId: report.businessId,
        branchId: report.branchId,
        productId: report.productId,
        type: 'quarantine',
        qtyDelta: -report.quarantinedQty,
        onHandBefore: balance.onHand + report.quarantinedQty,
        onHandAfter: balance.onHand,
        reason: report.reason,
        referenceId: report.id,
        referenceType: 'expiry',
        performedBy: ACTOR.manager,
        productName: report.productName,
        productSku: report.productSku,
        createdAt: report.quarantinedAt!,
      });
    } else if (report.status === 'disposed') {
      // Disposal already reduced onHand in opening stock; record the movement.
      movements.push({
        id: `mov-seed-disp-${report.id}`,
        businessId: report.businessId,
        branchId: report.branchId,
        productId: report.productId,
        type: 'release',
        qtyDelta: -report.quarantinedQty,
        onHandBefore: balance.onHand + report.quarantinedQty,
        onHandAfter: balance.onHand,
        reason: 'Expired stock disposed',
        referenceId: report.id,
        referenceType: 'expiry',
        performedBy: ACTOR.manager,
        productName: report.productName,
        productSku: report.productSku,
        createdAt: report.resolvedAt!,
      });
    }
  }

  return reports;
}
