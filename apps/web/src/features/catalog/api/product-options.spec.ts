import { describe, expect, it } from 'vitest';
import {
  ATTRIBUTE_DROPDOWN_KEYS,
  ATTRIBUTE_FIELD_KEYS,
  ATTRIBUTE_MULTI_SELECT_KEYS,
  ATTRIBUTE_OPTIONS,
  ATTRIBUTE_PRODUCT_TYPE_KEYS,
  mergeOptions,
  suggestSku,
  unitOptionsFor,
} from './product-options';
import type { IndustryId } from '../../onboarding/api/onboarding.service';

const INDUSTRIES: IndustryId[] = ['grocery', 'fashion', 'pharmacy', 'cosmetics'];

describe('unitOptionsFor', () => {
  it('returns industry-specific units for every industry', () => {
    for (const industry of INDUSTRIES) {
      const units = unitOptionsFor(industry).map((u) => u.value);
      expect(units).toContain('piece');
      expect(units.length).toBeGreaterThan(4);
    }
    expect(unitOptionsFor('grocery').map((u) => u.value)).toEqual(
      expect.arrayContaining(['kg', 'litre', 'ml']),
    );
    expect(unitOptionsFor('pharmacy').map((u) => u.value)).toContain('strip');
    expect(unitOptionsFor('fashion').map((u) => u.value)).toContain('pair');
  });
});

describe('mergeOptions', () => {
  it('appends new values without duplicating existing ones', () => {
    const base = [
      { value: 'piece', label: 'Piece' },
      { value: 'kg', label: 'Kilogram (kg)' },
    ];
    const merged = mergeOptions(base, ['KG', 'bottle', '  ', 'piece']);
    expect(merged.map((o) => o.value)).toEqual(['piece', 'kg', 'bottle']);
  });
});

describe('ATTRIBUTE_OPTIONS / ATTRIBUTE_DROPDOWN_KEYS', () => {
  it('every dropdown key has options for its industry', () => {
    for (const industry of INDUSTRIES) {
      for (const key of ATTRIBUTE_DROPDOWN_KEYS[industry]) {
        expect(ATTRIBUTE_OPTIONS[industry][key]?.length, `${industry}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('industries expose distinct attribute vocabularies', () => {
    expect(ATTRIBUTE_DROPDOWN_KEYS.pharmacy).toContain('strength');
    expect(ATTRIBUTE_DROPDOWN_KEYS.fashion).toEqual(
      expect.arrayContaining(['size', 'color', 'material']),
    );
    expect(ATTRIBUTE_DROPDOWN_KEYS.grocery).toContain('perishable');
    expect(ATTRIBUTE_DROPDOWN_KEYS.cosmetics).toContain('spf');
    // Pharmacy-only keys must not leak into grocery.
    expect(ATTRIBUTE_OPTIONS.grocery.strength).toBeUndefined();
  });

  it('multi-select keys always have vocabularies', () => {
    for (const industry of INDUSTRIES) {
      for (const key of ATTRIBUTE_MULTI_SELECT_KEYS[industry]) {
        expect(ATTRIBUTE_OPTIONS[industry][key]?.length, `${industry}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('product-type scoping only references keys with definitions', () => {
    for (const industry of INDUSTRIES) {
      for (const [key, typeKeys] of Object.entries(ATTRIBUTE_PRODUCT_TYPE_KEYS[industry])) {
        expect(ATTRIBUTE_FIELD_KEYS[industry], `${industry}.${key}`).toContain(key);
        expect(typeKeys.length, `${industry}.${key}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('suggestSku', () => {
  it('slugifies the name and adds a suffix', () => {
    const sku = suggestSku('Fresh Bread!');
    expect(sku).toMatch(/^FRESH-BREAD-[A-Z0-9]{4}$/);
  });

  it('falls back for empty names and stays reasonably short', () => {
    expect(suggestSku('')).toMatch(/^PROD-[A-Z0-9]{4}$/);
    expect(suggestSku('x'.repeat(100)).length).toBeLessThanOrEqual(29);
  });
});
