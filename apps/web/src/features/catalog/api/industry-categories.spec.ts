import { describe, expect, it } from 'vitest';
import {
  INDUSTRY_CATEGORIES,
  industryCategoriesFor,
  industryCategorySuggestions,
  missingIndustryCategories,
} from './industry-categories';

/**
 * The frontend category trees must mirror the backend seed data
 * (Retail-Server industry-reference.data.ts) — same keys, names, parents
 * and sort order — so demo suggestions and API-seeded businesses agree.
 */
describe('INDUSTRY_CATEGORIES', () => {
  it('covers all four industries with non-empty trees', () => {
    for (const industry of ['grocery', 'fashion', 'pharmacy', 'cosmetics'] as const) {
      expect(INDUSTRY_CATEGORIES[industry].length).toBeGreaterThan(10);
    }
  });

  it('has unique keys and valid parent references per industry', () => {
    for (const seeds of Object.values(INDUSTRY_CATEGORIES)) {
      const keys = new Set(seeds.map((s) => s.key));
      expect(keys.size).toBe(seeds.length);
      for (const seed of seeds) {
        if (seed.parentKey) {
          const parent = seeds.find((s) => s.key === seed.parentKey);
          expect(parent, `missing parent ${seed.parentKey}`).toBeTruthy();
          expect(parent!.parentKey, 'trees are at most two levels deep').toBeUndefined();
        }
      }
    }
  });
});

describe('industryCategorySuggestions / missingIndustryCategories', () => {
  it('resolves parent names for subcategories', () => {
    const tops = industryCategorySuggestions('fashion').filter((s) => s.name === 'Tops');
    expect(tops).toHaveLength(2);
    expect(tops.map((s) => s.parentName).sort()).toEqual(["Men's", "Women's"]);
  });

  it('reports nothing missing when the business already has the tree', () => {
    const existing = industryCategorySuggestions('grocery').map((s) => ({
      name: s.name,
      parentName: s.parentName,
    }));
    expect(missingIndustryCategories('grocery', existing)).toHaveLength(0);
  });

  it('matches children by parent so duplicate names are not false positives', () => {
    // Fashion has "Tops" under both Women's and Men's — having only the
    // Women's one must still suggest the Men's one.
    const existing = [{ name: 'Tops', parentName: "Women's" }];
    const missing = missingIndustryCategories('fashion', existing);
    const mensTops = missing.find((s) => s.key === 'mens-tops');
    expect(mensTops).toBeTruthy();
    expect(missing.some((s) => s.key === 'womens-tops')).toBe(false);
  });

  it('returns empty for unknown industry', () => {
    expect(industryCategoriesFor(null)).toEqual([]);
    expect(missingIndustryCategories(undefined, [])).toEqual([]);
  });
});
