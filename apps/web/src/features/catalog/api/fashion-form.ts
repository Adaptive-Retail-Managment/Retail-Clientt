import { VARIANT_AXIS_KEYS_BY_TYPE } from './product-options';

// Product type already describes the garment. Keep legacy values on edits.
export function fashionFieldVisible(type: string, key: string): boolean {
  if (!type || key === 'clothingType') return false;
  if (type === 'footwear' && key === 'size') return false;
  if (type !== 'footwear' && key === 'shoeSize') return false;
  return true;
}

export function fashionVariantAxis(type: string, key: string): boolean {
  if (!type) return false;
  if (type === 'footwear') return key === 'shoeSize' || key === 'color';
  const recommended = VARIANT_AXIS_KEYS_BY_TYPE[type];
  return recommended ? recommended.includes(key) : ['size', 'color'].includes(key);
}
