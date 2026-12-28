import { describe, expect, it } from 'vitest';
import { fashionFieldVisible, fashionVariantAxis } from './fashion-form';

describe('fashion product fields', () => {
  it('uses product type instead of repeating clothing type', () => {
    expect(fashionFieldVisible('shirts-tops', 'clothingType')).toBe(false);
    expect(fashionFieldVisible('shirts-tops', 'shoeSize')).toBe(false);
    expect(fashionFieldVisible('shirts-tops', 'material')).toBe(true);
  });

  it('uses shoe size for footwear and only relevant variant axes for accessories', () => {
    expect(fashionFieldVisible('footwear', 'size')).toBe(false);
    expect(fashionVariantAxis('footwear', 'shoeSize')).toBe(true);
    expect(fashionVariantAxis('footwear', 'size')).toBe(false);
    expect(fashionVariantAxis('bags-handbags', 'color')).toBe(true);
    expect(fashionVariantAxis('bags-handbags', 'size')).toBe(false);
    expect(fashionVariantAxis('', 'color')).toBe(false);
  });
});
