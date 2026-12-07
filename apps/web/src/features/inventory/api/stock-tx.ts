import { DEMO_STORES, type DemoTransaction } from '../../../lib/demo/idb';
import type { Product } from '../../catalog/api/catalog.types';
import { balanceId, DemoInventoryError } from './demo-inventory.service';
import type { StockBalance, StockMovement } from './inventory.types';

/**
 * Stock mutation helpers that run INSIDE a caller-owned `DemoDatabase.transact`.
 *
 * These live in the inventory module so the inventory service remains the
 * single authority for balance/movement writes — the POS sales service calls
 * them within its own multi-store transaction (sale + payment + register +
 * stock commit atomically), exactly as a future `POST /sales` endpoint would
 * perform the same writes server-side. Do not duplicate balance logic in
 * feature code; extend this file instead.
 */

export interface StockProductInfo {
  product: Product;
  productName: string;
  productSku: string;
  variantName?: string;
  variantSku?: string;
  categoryId?: string;
  industry: string;
  reorderLevel?: number;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Resolve product + variant display fields inside an open transaction. */
export async function productInfoTx(
  tx: DemoTransaction,
  businessId: string,
  productId: string,
  variantId?: string,
): Promise<StockProductInfo> {
  const product = await tx.get<Product>(DEMO_STORES.products, productId);
  if (!product || product.businessId !== businessId) {
    throw new DemoInventoryError('Product not found in this business', 'VALIDATION');
  }
  const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
  if (variantId && !variant) {
    throw new DemoInventoryError('Variant not found on this product', 'VALIDATION');
  }
  return {
    product,
    productName: product.name,
    productSku: product.sku,
    variantName: variant?.name,
    variantSku: variant?.sku,
    categoryId: product.categoryId,
    industry: product.industry,
    reorderLevel: product.reorderLevel,
  };
}

export interface StockDeltaParams {
  businessId: string;
  branchId: string;
  productId: string;
  variantId?: string;
  /** Signed change applied to onHand (negative for deductions). */
  qtyDelta: number;
  type: StockMovement['type'];
  reason?: string;
  referenceId?: string;
  referenceType?: StockMovement['referenceType'];
  performedBy: string;
  notes?: string;
}

export interface StockDeltaResult {
  balance: StockBalance;
  movement: StockMovement;
}

/**
 * Apply a signed stock delta and append its movement record. Validates that
 * the resulting onHand never goes below reserved (available >= 0). The caller
 * owns the transaction, so a later failure rolls this write back too.
 */
export async function applyStockDelta(
  tx: DemoTransaction,
  params: StockDeltaParams,
): Promise<StockDeltaResult> {
  const info = await productInfoTx(tx, params.businessId, params.productId, params.variantId);
  const { product: _product, ...display } = info;
  const id = balanceId(params.businessId, params.branchId, params.productId, params.variantId);
  const existing = await tx.get<StockBalance>(DEMO_STORES.stockBalances, id);
  const before = existing?.onHand ?? 0;
  const reserved = existing?.reserved ?? 0;
  const after = before + params.qtyDelta;
  if (after < 0 || after < reserved) {
    throw new DemoInventoryError(
      'Stock change would make available quantity negative',
      'VALIDATION',
    );
  }
  const balance: StockBalance = {
    id,
    businessId: params.businessId,
    branchId: params.branchId,
    productId: params.productId,
    variantId: params.variantId,
    ...display,
    onHand: after,
    reserved,
    quarantined: existing?.quarantined ?? 0,
    reorderLevel: info.reorderLevel,
    updatedAt: nowIso(),
  };
  const movement: StockMovement = {
    id: uid('mov'),
    businessId: params.businessId,
    branchId: params.branchId,
    productId: params.productId,
    variantId: params.variantId,
    type: params.type,
    qtyDelta: params.qtyDelta,
    onHandBefore: before,
    onHandAfter: after,
    reason: params.reason,
    referenceId: params.referenceId,
    referenceType: params.referenceType,
    performedBy: params.performedBy,
    notes: params.notes,
    productName: display.productName,
    productSku: display.productSku,
    variantName: display.variantName,
    createdAt: nowIso(),
  };
  tx.put(DEMO_STORES.stockBalances, balance);
  tx.put(DEMO_STORES.stockMovements, movement);
  return { balance, movement };
}
