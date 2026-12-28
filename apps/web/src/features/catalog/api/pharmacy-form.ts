const medicines = new Set([
  'prescription-medicines',
  'otc-medicines',
  'tablets',
  'capsules',
  'syrups-suspensions',
  'injections',
  'topical-medicines',
  'eye-ear-preparations',
  'vitamins-supplements',
]);

const medicineFields = new Set([
  'strength',
  'form',
  'packSize',
  'prescription',
  'activeIngredient',
  'route',
  'storage',
]);

// Keep the recorded medicine details on the product. Pack size can vary separately.
export function pharmacyFieldVisible(type: string, key: string): boolean {
  if (!type) return false;
  return medicines.has(type)
    ? medicineFields.has(key)
    : key === 'storage' || !medicineFields.has(key);
}

export function pharmacyVariantAxis(key: string): boolean {
  return key === 'packSize';
}
