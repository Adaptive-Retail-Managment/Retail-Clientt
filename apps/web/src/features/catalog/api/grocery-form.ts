import { VARIANT_AXIS_KEYS_BY_TYPE } from './product-options';

export function groceryFieldVisible(type: string, key: string): boolean {
  // The inventory checkbox owns perishability.
  if (!type || key === 'perishable') return false;
  const axes = VARIANT_AXIS_KEYS_BY_TYPE[type];
  if (axes && (key === 'weight' || key === 'volume')) return axes.includes(key);
  return true;
}

export function groceryVariantAxis(key: string): boolean {
  return key === 'weight' || key === 'volume';
}

export function legacyPerishable(value: string | undefined): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'yes' || normalized === 'true') return true;
  if (normalized === 'no' || normalized === 'false') return false;
  return undefined;
}
