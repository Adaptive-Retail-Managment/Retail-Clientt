// Product fields and variant axes serve different purposes in cosmetics.
const skin = ['volume', 'skinType', 'intendedUse'];
const makeup = ['shade', 'finish', 'intendedUse'];
const hair = ['volume', 'hairType', 'intendedUse'];
const fragrance = ['volume', 'fragranceType', 'intendedUse'];

const fields: Record<string, readonly string[]> = {
  skincare: skin,
  'facial-cleansers': skin,
  moisturizers: skin,
  'serums-treatments': skin,
  sunscreen: ['spf', ...skin],
  makeup,
  'lip-products': makeup,
  'face-makeup': makeup,
  'eye-makeup': makeup,
  haircare: hair,
  'shampoos-conditioners': hair,
  'hair-treatments': hair,
  'hair-styling': hair,
  'fragrances-perfumes': fragrance,
  'body-care': skin,
  'bath-shower': ['volume', 'intendedUse'],
  'nail-care': ['shade', 'finish', 'intendedUse'],
};

export function cosmeticsFieldVisible(type: string, key: string): boolean {
  if (!type) return false;
  const known = fields[type];
  return known ? known.includes(key) : true;
}

export function cosmeticsVariantAxis(key: string): boolean {
  return ['shade', 'volume', 'weight'].includes(key);
}
