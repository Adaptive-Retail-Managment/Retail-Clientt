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
  '400 mg',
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

const GROCERY_STORAGE: OptionItem[] = [
  { value: 'ambient', label: 'Ambient (room temperature)' },
  { value: 'chilled', label: 'Chilled (refrigerated)' },
  { value: 'frozen', label: 'Frozen' },
  { value: 'dry', label: 'Dry store' },
];

const PHARMACY_STORAGE: OptionItem[] = [
  { value: 'ambient', label: 'Ambient (room temperature)' },
  { value: 'chilled', label: 'Chilled 2–8°C' },
  { value: 'frozen', label: 'Frozen' },
  { value: 'protect-from-light', label: 'Protect from light' },
];

const WEIGHTS: OptionItem[] = [
  '50 g',
  '100 g',
  '250 g',
  '500 g',
  '750 g',
  '1 kg',
  '2 kg',
  '5 kg',
  '10 kg',
  '25 kg',
].map((v) => ({ value: v, label: v }));

const VOLUMES: OptionItem[] = [
  '50 ml',
  '100 ml',
  '250 ml',
  '500 ml',
  '750 ml',
  '1 L',
  '1.5 L',
  '2 L',
  '5 L',
].map((v) => ({ value: v, label: v }));

const FITS: OptionItem[] = [
  { value: 'slim', label: 'Slim' },
  { value: 'regular', label: 'Regular' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'oversized', label: 'Oversized' },
];

const STYLES: OptionItem[] = [
  { value: 'casual', label: 'Casual' },
  { value: 'formal', label: 'Formal' },
  { value: 'sport', label: 'Sport' },
  { value: 'traditional', label: 'Traditional' },
  { value: 'office', label: 'Office' },
];

const SEASONS: OptionItem[] = [
  { value: 'summer', label: 'Summer' },
  { value: 'winter', label: 'Winter' },
  { value: 'all-season', label: 'All season' },
  { value: 'rain', label: 'Rain' },
];

const SHOE_SIZES: OptionItem[] = [
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  '43',
  '44',
  '45',
  '46',
].map((v) => ({ value: v, label: `EU ${v}` }));

const ROUTES: OptionItem[] = [
  { value: 'oral', label: 'Oral' },
  { value: 'topical', label: 'Topical' },
  { value: 'injectable', label: 'Injectable' },
  { value: 'inhaled', label: 'Inhaled' },
  { value: 'ophthalmic', label: 'Ophthalmic (eye)' },
  { value: 'otic', label: 'Otic (ear)' },
  { value: 'rectal', label: 'Rectal' },
  { value: 'vaginal', label: 'Vaginal' },
];

const HAIR_TYPES_ATTR: OptionItem[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'wavy', label: 'Wavy' },
  { value: 'curly', label: 'Curly' },
  { value: 'coily', label: 'Coily' },
  { value: 'all', label: 'All hair types' },
];

const FINISHES: OptionItem[] = [
  { value: 'matte', label: 'Matte' },
  { value: 'dewy', label: 'Dewy' },
  { value: 'satin', label: 'Satin' },
  { value: 'glossy', label: 'Glossy' },
  { value: 'natural', label: 'Natural' },
];

const FRAGRANCE_TYPES: OptionItem[] = [
  { value: 'floral', label: 'Floral' },
  { value: 'musky', label: 'Musky' },
  { value: 'citrus', label: 'Citrus' },
  { value: 'woody', label: 'Woody' },
  { value: 'oriental', label: 'Oriental' },
  { value: 'fresh', label: 'Fresh' },
  { value: 'unscented', label: 'Unscented' },
];

const INTENDED_USES: OptionItem[] = [
  { value: 'face', label: 'Face' },
  { value: 'body', label: 'Body' },
  { value: 'hair', label: 'Hair' },
  { value: 'lips', label: 'Lips' },
  { value: 'eyes', label: 'Eyes' },
  { value: 'nails', label: 'Nails' },
  { value: 'all', label: 'All over' },
];

// Product-type key groups — mirror the backend seed's scoping so demo mode
// filters attribute fields exactly like API mode.
const GROCERY_FOOD_TYPES = [
  'fresh-produce',
  'fruits',
  'vegetables',
  'dairy',
  'bakery',
  'meat-poultry',
  'fish-seafood',
  'packaged-foods',
  'grains-cereals',
  'pulses-legumes',
  'cooking-ingredients',
  'cooking-oils',
  'beverages',
  'bottled-water',
  'juices-soft-drinks',
  'coffee-tea',
  'snacks-confectionery',
  'frozen-foods',
];

const PHARMACY_MED_TYPES = [
  'prescription-medicines',
  'otc-medicines',
  'tablets',
  'capsules',
  'syrups-suspensions',
  'injections',
  'topical-medicines',
  'eye-ear-preparations',
  'vitamins-supplements',
  'first-aid-products',
  'wound-care-products',
];

const COSMETICS_SKIN_TYPES = [
  'skincare',
  'facial-cleansers',
  'moisturizers',
  'serums-treatments',
  'sunscreen',
  'makeup',
  'face-makeup',
  'eye-makeup',
  'body-care',
  'bath-shower',
];

const COSMETICS_MAKEUP_TYPES = ['makeup', 'lip-products', 'face-makeup', 'eye-makeup'];

const COSMETICS_SUN_TYPES = [
  'sunscreen',
  'skincare',
  'facial-cleansers',
  'moisturizers',
  'serums-treatments',
];

const COSMETICS_HAIR_TYPES = [
  'haircare',
  'shampoos-conditioners',
  'hair-treatments',
  'hair-styling',
];

const COSMETICS_FINISH_TYPES = COSMETICS_SKIN_TYPES.filter(
  (k) => k !== 'body-care' && k !== 'bath-shower',
);

const COSMETICS_FRAGRANCE_TYPES = ['fragrances-perfumes', 'body-care', 'bath-shower'];

/**
 * Attribute vocabularies per industry — the demo mirror of the seeded
 * AttributeDefinition rows (industry-reference.data.ts). Keys without an
 * entry here are free-text fields.
 */
export const ATTRIBUTE_OPTIONS: Record<IndustryId, Record<string, OptionItem[]>> = {
  grocery: {
    weight: WEIGHTS,
    volume: VOLUMES,
    packaging: PACKAGING,
    perishable: YES_NO,
    storage: GROCERY_STORAGE,
  },
  fashion: {
    size: SIZES,
    color: COLORS,
    material: MATERIALS,
    gender: GENDERS,
    clothingType: CLOTHING_TYPES,
    fit: FITS,
    style: STYLES,
    season: SEASONS,
    shoeSize: SHOE_SIZES,
  },
  pharmacy: {
    strength: STRENGTHS,
    form: FORMS,
    packSize: PACK_SIZES,
    prescription: PRESCRIPTIONS,
    route: ROUTES,
    storage: PHARMACY_STORAGE,
    // activeIngredient stays free text (no vocab entry).
  },
  cosmetics: {
    volume: VOLUMES,
    weight: WEIGHTS,
    skinType: SKIN_TYPES,
    shade: COLORS,
    spf: SPFS,
    packaging: PACKAGING,
    hairType: HAIR_TYPES_ATTR,
    finish: FINISHES,
    fragranceType: FRAGRANCE_TYPES,
    intendedUse: INTENDED_USES,
  },
};

/** Attribute keys rendered as searchable dropdowns per industry. */
export const ATTRIBUTE_DROPDOWN_KEYS: Record<IndustryId, string[]> = {
  grocery: ['weight', 'volume', 'packaging', 'perishable', 'storage'],
  fashion: [
    'size',
    'color',
    'material',
    'gender',
    'clothingType',
    'fit',
    'style',
    'season',
    'shoeSize',
  ],
  pharmacy: ['strength', 'form', 'packSize', 'prescription', 'route', 'storage'],
  cosmetics: [
    'volume',
    'weight',
    'shade',
    'skinType',
    'spf',
    'packaging',
    'hairType',
    'finish',
    'fragranceType',
    'intendedUse',
  ],
};

/**
 * Attribute keys that accept multiple values per industry — the demo mirror
 * of the seeded MULTI_SELECT AttributeDefinition rows. Values persist as a
 * comma-separated string in the existing attribute map.
 */
export const ATTRIBUTE_MULTI_SELECT_KEYS: Record<IndustryId, string[]> = {
  grocery: ['storage'],
  fashion: ['material'],
  pharmacy: ['storage'],
  cosmetics: ['skinType', 'hairType', 'intendedUse'],
};

/**
 * Product-type scoping per attribute key — mirrors the seeded
 * AttributeDefinition.productTypeKeys. Absent key = all product types.
 */
export const ATTRIBUTE_PRODUCT_TYPE_KEYS: Record<IndustryId, Record<string, string[]>> = {
  grocery: {
    perishable: GROCERY_FOOD_TYPES,
    storage: GROCERY_FOOD_TYPES,
  },
  fashion: {
    shoeSize: ['footwear'],
  },
  pharmacy: {
    strength: PHARMACY_MED_TYPES,
    form: PHARMACY_MED_TYPES,
    packSize: PHARMACY_MED_TYPES,
    prescription: PHARMACY_MED_TYPES,
    activeIngredient: PHARMACY_MED_TYPES,
    route: PHARMACY_MED_TYPES,
  },
  cosmetics: {
    skinType: COSMETICS_SKIN_TYPES,
    shade: COSMETICS_MAKEUP_TYPES,
    spf: COSMETICS_SUN_TYPES,
    hairType: COSMETICS_HAIR_TYPES,
    finish: COSMETICS_FINISH_TYPES,
    fragranceType: COSMETICS_FRAGRANCE_TYPES,
  },
};

/**
 * Ordered attribute keys shown on the product form per industry — the demo
 * mirror of the seeded AttributeDefinition rows.
 */
export const ATTRIBUTE_FIELD_KEYS: Record<IndustryId, string[]> = {
  grocery: ['weight', 'volume', 'packaging', 'perishable', 'storage'],
  fashion: [
    'size',
    'color',
    'material',
    'gender',
    'clothingType',
    'fit',
    'style',
    'season',
    'shoeSize',
  ],
  pharmacy: [
    'strength',
    'form',
    'packSize',
    'prescription',
    'activeIngredient',
    'route',
    'storage',
  ],
  cosmetics: [
    'volume',
    'weight',
    'skinType',
    'shade',
    'spf',
    'packaging',
    'hairType',
    'finish',
    'fragranceType',
    'intendedUse',
  ],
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
  fit: 'Fit',
  style: 'Style',
  season: 'Season',
  shoeSize: 'Shoe size (EU)',
  strength: 'Strength / concentration',
  form: 'Dosage form',
  packSize: 'Pack size',
  prescription: 'Prescription classification',
  activeIngredient: 'Active ingredient',
  route: 'Administration route',
  skinType: 'Skin type',
  shade: 'Shade / color',
  spf: 'SPF',
  hairType: 'Hair type',
  finish: 'Finish',
  fragranceType: 'Fragrance type',
  intendedUse: 'Intended use',
};

/**
 * Recommended variant axes per industry product-type key — advisory only.
 * The variant builder uses these to suggest which attributes differentiate
 * sellable variants (e.g. size+color for apparel, strength+pack size for
 * medicines, volume for beverages). Attribute values still persist through
 * the existing variant-attribute mechanism; defs flagged `isVariantAxis`
 * are always included in addition to these recommendations.
 */
export const VARIANT_AXIS_KEYS_BY_TYPE: Record<string, string[]> = {
  // Fashion & Clothing
  'mens-clothing': ['size', 'color'],
  'womens-clothing': ['size', 'color'],
  'kids-clothing': ['size', 'color'],
  'shirts-tops': ['size', 'color'],
  'trousers-jeans': ['size', 'color'],
  'dresses-skirts': ['size', 'color'],
  'jackets-coats': ['size', 'color'],
  'traditional-clothing': ['size', 'color'],
  sportswear: ['size', 'color'],
  'underwear-sleepwear': ['size', 'color'],
  footwear: ['size', 'color', 'shoeSize'],
  'bags-handbags': ['color'],
  'fashion-accessories': ['color'],
  // Pharmacy & Medicine — devices/consumables get no recommended axes;
  // distinct sellable models are entered as manual variants.
  'prescription-medicines': ['strength', 'form', 'packSize'],
  'otc-medicines': ['strength', 'form', 'packSize'],
  tablets: ['strength', 'form', 'packSize'],
  capsules: ['strength', 'form', 'packSize'],
  'syrups-suspensions': ['strength', 'packSize'],
  injections: ['strength', 'packSize'],
  'topical-medicines': ['strength', 'packSize'],
  'eye-ear-preparations': ['strength', 'packSize'],
  'vitamins-supplements': ['packSize'],
  // Cosmetics & Beauty
  skincare: ['volume', 'skinType'],
  'facial-cleansers': ['volume', 'skinType'],
  moisturizers: ['volume', 'skinType'],
  'serums-treatments': ['volume', 'skinType'],
  sunscreen: ['spf', 'volume', 'skinType'],
  makeup: ['shade'],
  'lip-products': ['shade'],
  'face-makeup': ['shade', 'finish'],
  'eye-makeup': ['shade', 'finish'],
  haircare: ['volume', 'hairType'],
  'shampoos-conditioners': ['volume', 'hairType'],
  'hair-treatments': ['volume', 'hairType'],
  'hair-styling': ['volume', 'hairType'],
  'fragrances-perfumes': ['volume', 'fragranceType'],
  'body-care': ['volume', 'skinType'],
  'bath-shower': ['volume'],
  'nail-care': ['shade'],
  // Grocery & Food — pack weight/volume axes
  'fresh-produce': ['weight'],
  fruits: ['weight'],
  vegetables: ['weight'],
  dairy: ['volume', 'weight'],
  bakery: ['weight'],
  'meat-poultry': ['weight'],
  'fish-seafood': ['weight'],
  'packaged-foods': ['weight', 'volume'],
  'grains-cereals': ['weight'],
  'pulses-legumes': ['weight'],
  'cooking-ingredients': ['weight', 'volume'],
  'cooking-oils': ['volume'],
  beverages: ['volume'],
  'bottled-water': ['volume'],
  'juices-soft-drinks': ['volume'],
  'coffee-tea': ['weight', 'volume'],
  'snacks-confectionery': ['weight', 'volume'],
  'frozen-foods': ['weight', 'volume'],
  'household-cleaning': ['volume'],
  'personal-care': ['volume'],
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
