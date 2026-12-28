import type { Product } from '../../catalog/api/catalog.types';

export interface FashionStockRow {
  productId: string;
  variantId: string;
  name: string;
  variantName: string;
  available: number;
}

export interface FashionStock {
  sizes: { name: string; available: number }[];
  colors: { name: string; available: number }[];
  lowStock: FashionStockRow[];
  trackedVariants: number;
}

/** Summarize only active variants with a recorded balance at the selected branch. */
export function summarizeFashionStock(products: Product[], branchId: string): FashionStock {
  const sizes = new Map<string, number>();
  const colors = new Map<string, number>();
  const lowStock: FashionStockRow[] = [];
  let trackedVariants = 0;

  for (const product of products) {
    if (product.status !== 'active' || product.industry !== 'fashion') continue;
    for (const variant of product.variants) {
      if (variant.status !== 'active') continue;
      const balance = variant.stockByBranch.find((b) => b.branchId === branchId);
      if (!balance) continue;
      const available = Math.max(0, balance.onHand - (balance.reserved ?? 0));
      trackedVariants++;
      const size = (variant.attributes?.size ?? variant.attributes?.shoeSize)?.trim();
      const color = variant.attributes?.color?.trim();
      if (size) sizes.set(size, (sizes.get(size) ?? 0) + available);
      if (color) colors.set(color, (colors.get(color) ?? 0) + available);
      if (available <= (product.reorderLevel ?? 5)) {
        lowStock.push({
          productId: product.id,
          variantId: variant.id,
          name: product.name,
          variantName: variant.name,
          available,
        });
      }
    }
  }

  const ranked = (values: Map<string, number>) =>
    [...values]
      .map(([name, available]) => ({ name, available }))
      .sort((a, b) => b.available - a.available || a.name.localeCompare(b.name));
  lowStock.sort((a, b) => a.available - b.available || a.name.localeCompare(b.name));
  return { sizes: ranked(sizes), colors: ranked(colors), lowStock, trackedVariants };
}
