import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Shared reference options for the product form — controlled vocabularies
 * per industry. These are suggestions, not records: any value can still be
 * entered via the "custom" row, and the backend dedupes units/brands when
 * the product is saved (Unit/Brand upserts by code).
 */

export interface OptionItem {
  value: string;
  label: string;
}

const COMMON_UNITS: OptionItem[] = [
  { value: 'piece', label: 'Piece' },
  { value: 'pack', label: 'Pack' },
  { value: 'box', label: 'Box' },
  { value: 'dozen', label: 'Dozen' },
];

const UNITS_BY_INDUSTRY: Record<IndustryId, OptionItem[]> = {
  grocery: [
    ...COMMON_UNITS,
    { value: 'kg', label: 'Kilogram (kg)' },
    { value: 'g', label: 'Gram (g)' },
    { value: 'litre', label: 'Litre (L)' },
    { value: 'ml', label: 'Millilitre (ml)' },
    { value: 'bottle', label: 'Bottle' },
    { value: 'carton', label: 'Carton' },
    { value: 'tray', label: 'Tray' },
    { value: 'sachet', label: 'Sachet' },
    { value: 'bag', label: 'Bag' },
    { value: 'tin', label: 'Tin' },
    { value: 'loaf', label: 'Loaf' },
  ],
  fashion: [...COMMON_UNITS, { value: 'pair', label: 'Pair' }, { value: 'set', label: 'Set' }],
  pharmacy: [
    ...COMMON_UNITS,
    { value: 'strip', label: 'Strip' },
    { value: 'sachet', label: 'Sachet' },
    { value: 'bottle', label: 'Bottle' },
    { value: 'tube', label: 'Tube' },
    { value: 'box', label: 'Box' },
    { value: 'vial', label: 'Vial' },
  ],
  cosmetics: [
    ...COMMON_UNITS,
    { value: 'bottle', label: 'Bottle' },
    { value: 'tube', label: 'Tube' },
    { value: 'jar', label: 'Jar' },
    { value: 'tin', label: 'Tin' },
    { value: 'sachet', label: 'Sachet' },
  ],
};

export function unitOptionsFor(industry: IndustryId): OptionItem[] {
  return UNITS_BY_INDUSTRY[industry] ?? COMMON_UNITS;
}

/**
 * Industry product-type vocabularies — the demo mirror of the seeded
 * IndustryProductType rows. Keyed by stable type key; the label is the
 * display name. API mode loads these from the database instead.
 */
export const PRODUCT_TYPES_BY_INDUSTRY: Record<IndustryId, OptionItem[]> = {
  grocery: [
    { value: 'fresh-produce', label: 'Fresh Produce' },
    { value: 'fruits', label: 'Fruits' },
    { value: 'vegetables', label: 'Vegetables' },
    { value: 'dairy', label: 'Dairy Products' },
    { value: 'bakery', label: 'Bakery Products' },
    { value: 'meat-poultry', label: 'Meat & Poultry' },
    { value: 'fish-seafood', label: 'Fish & Seafood' },
    { value: 'packaged-foods', label: 'Packaged Foods' },
    { value: 'grains-cereals', label: 'Grains & Cereals' },
    { value: 'pulses-legumes', label: 'Pulses & Legumes' },
    { value: 'cooking-ingredients', label: 'Cooking Ingredients' },
    { value: 'cooking-oils', label: 'Cooking Oils' },
    { value: 'beverages', label: 'Beverages' },
    { value: 'bottled-water', label: 'Bottled Water' },
    { value: 'juices-soft-drinks', label: 'Juices & Soft Drinks' },
    { value: 'coffee-tea', label: 'Coffee & Tea' },
    { value: 'snacks-confectionery', label: 'Snacks & Confectionery' },
    { value: 'frozen-foods', label: 'Frozen Foods' },
    { value: 'household-cleaning', label: 'Household Cleaning Products' },
    { value: 'personal-care', label: 'Personal Care Products' },
  ],
  fashion: [
    { value: 'mens-clothing', label: "Men's Clothing" },
    { value: 'womens-clothing', label: "Women's Clothing" },
    { value: 'kids-clothing', label: "Children's Clothing" },
    { value: 'shirts-tops', label: 'Shirts & Tops' },
    { value: 'trousers-jeans', label: 'Trousers & Jeans' },
    { value: 'dresses-skirts', label: 'Dresses & Skirts' },
    { value: 'jackets-coats', label: 'Jackets & Coats' },
    { value: 'traditional-clothing', label: 'Traditional Clothing' },
    { value: 'sportswear', label: 'Sportswear' },
    { value: 'underwear-sleepwear', label: 'Underwear & Sleepwear' },
    { value: 'footwear', label: 'Footwear' },
    { value: 'bags-handbags', label: 'Bags & Handbags' },
    { value: 'fashion-accessories', label: 'Fashion Accessories' },
    { value: 'jewelry', label: 'Jewelry' },
    { value: 'belts-wallets', label: 'Belts & Wallets' },
    { value: 'hats-headwear', label: 'Hats & Headwear' },
  ],
  pharmacy: [
    { value: 'prescription-medicines', label: 'Prescription Medicines' },
    { value: 'otc-medicines', label: 'Over-the-Counter Medicines' },
    { value: 'tablets', label: 'Tablets' },
    { value: 'capsules', label: 'Capsules' },
    { value: 'syrups-suspensions', label: 'Syrups & Suspensions' },
    { value: 'injections', label: 'Injections' },
    { value: 'topical-medicines', label: 'Topical Medicines' },
    { value: 'eye-ear-preparations', label: 'Eye & Ear Preparations' },
    { value: 'vitamins-supplements', label: 'Vitamins & Supplements' },
    { value: 'medical-devices', label: 'Medical Devices' },
    { value: 'medical-consumables', label: 'Medical Consumables' },
    { value: 'first-aid-products', label: 'First Aid Products' },
    { value: 'wound-care-products', label: 'Wound Care Products' },
    { value: 'diagnostic-supplies', label: 'Diagnostic Supplies' },
    { value: 'personal-care-hygiene', label: 'Personal Care & Hygiene' },
  ],
  cosmetics: [
    { value: 'skincare', label: 'Skincare' },
    { value: 'facial-cleansers', label: 'Facial Cleansers' },
    { value: 'moisturizers', label: 'Moisturizers' },
    { value: 'serums-treatments', label: 'Serums & Treatments' },
    { value: 'sunscreen', label: 'Sunscreen' },
    { value: 'makeup', label: 'Makeup' },
    { value: 'lip-products', label: 'Lip Products' },
    { value: 'face-makeup', label: 'Face Makeup' },
    { value: 'eye-makeup', label: 'Eye Makeup' },
    { value: 'haircare', label: 'Haircare' },
    { value: 'shampoos-conditioners', label: 'Shampoos & Conditioners' },
    { value: 'hair-treatments', label: 'Hair Treatments' },
    { value: 'hair-styling', label: 'Hair Styling Products' },
    { value: 'fragrances-perfumes', label: 'Fragrances & Perfumes' },
    { value: 'body-care', label: 'Body Care' },
    { value: 'bath-shower', label: 'Bath & Shower Products' },
    { value: 'nail-care', label: 'Nail Care' },
    { value: 'beauty-tools-accessories', label: 'Beauty Tools & Accessories' },
  ],
};

export function productTypeOptionsFor(industry: IndustryId): OptionItem[] {
  return PRODUCT_TYPES_BY_INDUSTRY[industry] ?? [];
}

/** Merge shared options with business-specific values already in use. */
export function mergeOptions(base: OptionItem[], extra: string[]): OptionItem[] {
  const seen = new Set(base.map((o) => o.value.toLowerCase()));
  const merged = [...base];
  for (const raw of extra) {
    const v = raw.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    merged.push({ value: v, label: v });
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Industry attribute vocabularies. Keys match the attribute records used by
// templates and the form's INDUSTRY_FIELDS.
// ---------------------------------------------------------------------------

const PACKAGING: OptionItem[] = [
  'pack',
  'bag',
  'box',
  'bottle',
  'carton',
  'bar',
  'loose',
  'sachet',
  'tray',
  'jar',
  'tube',
].map((v) => ({ value: v, label: v }));

const SIZES: OptionItem[] = [
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '32',
  '34',
  '36',
  '38',
  '40',
  '42',
  '44',
  '46',
].map((v) => ({ value: v, label: v }));

const COLORS: OptionItem[] = [
  'Black',
  'White',
  'Navy',
  'Blue',
  'Red',
  'Green',
  'Yellow',
  'Brown',
  'Beige',
  'Grey',
  'Pink',
  'Purple',
  'Orange',
  'Assorted',
].map((v) => ({ value: v, label: v }));

const MATERIALS: OptionItem[] = [
  'cotton',
  'polyester',
  'denim',
  'wool',
  'leather',
  'silk',
  'linen',
  'nylon',
  'blend',
].map((v) => ({ value: v, label: v }));

const GENDERS: OptionItem[] = [
  { value: 'men', label: 'Men' },
  { value: 'women', label: 'Women' },
  { value: 'kids', label: 'Kids' },
  { value: 'unisex', label: 'Unisex' },
];

const CLOTHING_TYPES: OptionItem[] = [
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'dress', label: 'Dress' },
  { value: 'outerwear', label: 'Outerwear' },
  { value: 'footwear', label: 'Footwear' },
  { value: 'accessory', label: 'Accessory' },
  { value: 'underwear', label: 'Underwear' },
];

const FORMS: OptionItem[] = [
  'tablet',
  'capsule',
  'syrup',
  'suspension',
  'cream',
  'ointment',
  'gel',
  'powder',
  'injection',
  'suppository',
  'drops',
  'inhaler',
].map((v) => ({ value: v, label: v }));

const STRENGTHS: OptionItem[] = [
  '50 mg',
  '100 mg',
  '250 mg',
  '500 mg',
  '750 mg',
  '1000 mg',
  '5 mg',
  '10 mg',
  '20 mg',
  '5 ml',
  '10 ml',
  '2.5 ml',
  '0.5%',
  '1%',
  '5%',
].map((v) => ({ value: v, label: v }));

const PACK_SIZES: OptionItem[] = [
  '1 strip',
  '10 tablets',
  '20 tablets',
  '21 capsules',
  '30 tablets',
  '1 bottle',
  '1 tube',
  '1 sachet',
  '1 box',
  '1 vial',
  '100 ml',
  '200 ml',
  '500 ml',
].map((v) => ({ value: v, label: v }));

const PRESCRIPTIONS: OptionItem[] = [
  { value: 'OTC', label: 'Over the counter (OTC)' },
  { value: 'PRESCRIPTION', label: 'Prescription only' },
  { value: 'CONTROLLED', label: 'Controlled substance' },
];

const SKIN_TYPES: OptionItem[] = [
  { value: 'all', label: 'All skin types' },
  { value: 'dry', label: 'Dry' },
  { value: 'oily', label: 'Oily' },
  { value: 'combination', label: 'Combination' },
  { value: 'sensitive', label: 'Sensitive' },
  { value: 'normal', label: 'Normal' },
];

const SPFS: OptionItem[] = ['15', '30', '50', 'none'].map((v) => ({
  value: v,
  label: v === 'none' ? 'No SPF' : `SPF ${v}`,
}));

const YES_NO: OptionItem[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const STORAGE: OptionItem[] = [
  { value: 'ambient', label: 'Ambient (room temperature)' },
  { value: 'chilled', label: 'Chilled' },
  { value: 'frozen', label: 'Frozen' },
  { value: 'dry', label: 'Dry store' },
];

export const ATTRIBUTE_OPTIONS: Record<IndustryId, Record<string, OptionItem[]>> = {
  grocery: {
    packaging: PACKAGING,
    perishable: YES_NO,
    storage: STORAGE,
  },
  fashion: {
    size: SIZES,
    color: COLORS,
    material: MATERIALS,
    gender: GENDERS,
    clothingType: CLOTHING_TYPES,
  },
  pharmacy: {
    form: FORMS,
    strength: STRENGTHS,
    packSize: PACK_SIZES,
    prescription: PRESCRIPTIONS,
  },
  cosmetics: {
    skinType: SKIN_TYPES,
    shade: COLORS,
    spf: SPFS,
    packaging: PACKAGING,
  },
};

/** Attribute keys rendered as searchable dropdowns per industry. */
export const ATTRIBUTE_DROPDOWN_KEYS: Record<IndustryId, string[]> = {
  grocery: ['packaging', 'perishable', 'storage'],
  fashion: ['size', 'color', 'material', 'gender', 'clothingType'],
  pharmacy: ['form', 'strength', 'packSize', 'prescription'],
  cosmetics: ['skinType', 'shade', 'spf', 'packaging'],
};

/**
 * Ordered attribute keys shown on the product form per industry — the demo
 * mirror of the seeded AttributeDefinition rows. Keys present in
 * ATTRIBUTE_DROPDOWN_KEYS render as dropdowns; the rest are free text.
 */
export const ATTRIBUTE_FIELD_KEYS: Record<IndustryId, string[]> = {
  grocery: ['weight', 'volume', 'packaging', 'perishable', 'storage'],
  fashion: ['size', 'color', 'material', 'gender', 'clothingType'],
  pharmacy: ['strength', 'form', 'packSize', 'prescription'],
  cosmetics: ['volume', 'weight', 'shade', 'skinType', 'spf', 'packaging'],
};

/** Fallback English labels for attribute keys (i18n takes precedence in UI). */
export const ATTRIBUTE_LABELS: Record<string, string> = {
  weight: 'Weight / pack size',
  volume: 'Volume',
  packaging: 'Packaging',
  perishable: 'Perishable',
  storage: 'Storage requirement',
  size: 'Size',
  color: 'Color',
  material: 'Material',
  gender: 'Target / gender',
  clothingType: 'Clothing type',
  strength: 'Strength / concentration',
  form: 'Dosage form',
  packSize: 'Pack size',
  prescription: 'Prescription classification',
  skinType: 'Skin type',
  shade: 'Shade / color',
  spf: 'SPF',
};

/**
 * Suggest a SKU from the product name: slugified, uppercased, truncated,
 * with a short random suffix so it stays unique within the business.
 */
export function suggestSku(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .toUpperCase();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${base || 'PROD'}-${suffix}`;
}
