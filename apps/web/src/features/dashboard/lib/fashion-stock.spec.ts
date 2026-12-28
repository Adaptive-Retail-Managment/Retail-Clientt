import { describe, expect, it } from 'vitest';
import type { Product, ProductVariant } from '../../catalog/api/catalog.types';
import { summarizeFashionStock } from './fashion-stock';

function variant(
  id: string,
  attributes: Record<string, string>,
  onHand: number,
  reserved = 0,
): ProductVariant {
  return {
    id,
    sku: id,
    name: id,
    status: 'active',
    attributes,
    stockByBranch: [{ branchId: 'branch-a', onHand, reserved }],
  };
}

function product(variants: ProductVariant[]): Product {
  return {
    id: 'p1',
    businessId: 'business',
    name: 'Shirt',
    sku: 'shirt',
    industry: 'fashion',
    productType: 'standard',
    status: 'active',
    costPrice: 10,
    sellingPrice: 20,
    currency: 'ETB',
    unit: 'piece',
    images: [],
    variants,
    stockByBranch: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('summarizeFashionStock', () => {
  it('totals available stock by size and color and lists low variants', () => {
    const result = summarizeFashionStock(
      [
        product([
          variant('small-blue', { size: 'S', color: 'Blue' }, 8, 2),
          variant('large-blue', { size: 'L', color: 'Blue' }, 3, 1),
          variant('large-red', { size: 'L', color: 'Red' }, 0),
        ]),
      ],
      'branch-a',
    );
    expect(result.sizes).toEqual([
      { name: 'S', available: 6 },
      { name: 'L', available: 2 },
    ]);
    expect(result.colors).toEqual([
      { name: 'Blue', available: 8 },
      { name: 'Red', available: 0 },
    ]);
    expect(result.lowStock.map((r) => r.variantId)).toEqual(['large-red', 'large-blue']);
  });

  it('excludes other branches, archived variants and other industries', () => {
    const archived = { ...variant('old', { size: 'S' }, 1), status: 'archived' as const };
    const p = product([variant('new', { size: 'M' }, 4), archived]);
    expect(summarizeFashionStock([p], 'branch-b').trackedVariants).toBe(0);
    expect(summarizeFashionStock([p], 'branch-a').trackedVariants).toBe(1);
    expect(summarizeFashionStock([{ ...p, industry: 'grocery' }], 'branch-a').trackedVariants).toBe(
      0,
    );
  });
});
