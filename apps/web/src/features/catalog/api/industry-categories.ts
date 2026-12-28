import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Standard category trees per industry — the frontend mirror of the
 * backend seed data in `products/reference/industry-reference.data.ts`
 * (Retail-Server). API-mode businesses already receive these categories
 * automatically at onboarding via IndustrySeedService; demo-mode businesses
 * get them lazily from DemoCatalogService, and the Categories page offers
 * them as one-click suggestions for any business that is missing them.
 *
 * Keys are stable identifiers (they become Category.slug for seeded rows);
 * names are what users see. parentKey links a subcategory to its top-level
 * category — every tree is at most two levels deep, matching the backend.
 */
export interface IndustryCategorySeed {
  key: string;
  name: string;
  parentKey?: string;
  sortOrder: number;
}

const GROCERY: IndustryCategorySeed[] = [
  { key: 'grains-staples', name: 'Grains & Staples', sortOrder: 1 },
  { key: 'rice', name: 'Rice', parentKey: 'grains-staples', sortOrder: 1 },
  { key: 'flours-baking', name: 'Flours & Baking', parentKey: 'grains-staples', sortOrder: 2 },
  { key: 'pasta-noodles', name: 'Pasta & Noodles', parentKey: 'grains-staples', sortOrder: 3 },
  { key: 'oils-fats', name: 'Oils & Fats', sortOrder: 2 },
  { key: 'sweeteners', name: 'Sugar & Sweeteners', sortOrder: 3 },
  { key: 'seasonings-spices', name: 'Seasonings & Spices', sortOrder: 4 },
  { key: 'dairy-eggs', name: 'Dairy & Eggs', sortOrder: 5 },
  { key: 'fresh-produce', name: 'Fresh Produce', sortOrder: 6 },
  { key: 'meat-poultry', name: 'Meat & Poultry', sortOrder: 7 },
  { key: 'beverages', name: 'Beverages', sortOrder: 8 },
  { key: 'water-juice', name: 'Water & Juice', parentKey: 'beverages', sortOrder: 1 },
  { key: 'hot-drinks', name: 'Coffee, Tea & Hot Drinks', parentKey: 'beverages', sortOrder: 2 },
  { key: 'soft-drinks', name: 'Soft Drinks & Syrups', parentKey: 'beverages', sortOrder: 3 },
  { key: 'bakery', name: 'Bakery', sortOrder: 9 },
  { key: 'snacks-confectionery', name: 'Snacks & Confectionery', sortOrder: 10 },
  { key: 'canned-preserved', name: 'Canned & Preserved Foods', sortOrder: 11 },
  { key: 'frozen-foods', name: 'Frozen Foods', sortOrder: 12 },
  { key: 'baby-food', name: 'Baby Food & Formula', sortOrder: 13 },
  { key: 'household-cleaning', name: 'Household & Cleaning', sortOrder: 14 },
  { key: 'personal-care', name: 'Personal Care', sortOrder: 15 },
  { key: 'pet-supplies', name: 'Pet Supplies', sortOrder: 16 },
];

const FASHION: IndustryCategorySeed[] = [
  { key: 'womens', name: "Women's", sortOrder: 1 },
  { key: 'womens-tops', name: 'Tops', parentKey: 'womens', sortOrder: 1 },
  { key: 'womens-bottoms', name: 'Bottoms', parentKey: 'womens', sortOrder: 2 },
  { key: 'womens-dresses', name: 'Dresses & Gowns', parentKey: 'womens', sortOrder: 3 },
  { key: 'womens-outerwear', name: 'Outerwear', parentKey: 'womens', sortOrder: 4 },
  { key: 'mens', name: "Men's", sortOrder: 2 },
  { key: 'mens-tops', name: 'Tops', parentKey: 'mens', sortOrder: 1 },
  { key: 'mens-bottoms', name: 'Bottoms', parentKey: 'mens', sortOrder: 2 },
  { key: 'mens-outerwear', name: 'Jackets & Outerwear', parentKey: 'mens', sortOrder: 3 },
  { key: 'kids', name: "Kids' & Baby", sortOrder: 3 },
  { key: 'kids-clothing', name: 'Clothing', parentKey: 'kids', sortOrder: 1 },
  { key: 'footwear', name: 'Footwear', sortOrder: 4 },
  { key: 'womens-footwear', name: "Women's Shoes", parentKey: 'footwear', sortOrder: 1 },
  { key: 'mens-footwear', name: "Men's Shoes", parentKey: 'footwear', sortOrder: 2 },
  { key: 'accessories', name: 'Accessories', sortOrder: 5 },
  { key: 'bags', name: 'Bags & Handbags', parentKey: 'accessories', sortOrder: 1 },
  { key: 'belts-hats', name: 'Belts, Hats & Caps', parentKey: 'accessories', sortOrder: 2 },
  { key: 'jewelry', name: 'Jewelry & Watches', parentKey: 'accessories', sortOrder: 3 },
  { key: 'underwear-lingerie', name: 'Underwear & Lingerie', sortOrder: 6 },
  { key: 'traditional', name: 'Traditional & Cultural Wear', sortOrder: 7 },
  { key: 'uniforms-workwear', name: 'Uniforms & Workwear', sortOrder: 8 },
];

const PHARMACY: IndustryCategorySeed[] = [
  { key: 'analgesics', name: 'Pain Relief & Analgesics', sortOrder: 1 },
  { key: 'antibiotics', name: 'Antibiotics & Antivirals', sortOrder: 2 },
  { key: 'vitamins-supplements', name: 'Vitamins & Supplements', sortOrder: 3 },
  { key: 'cold-flu', name: 'Cold, Flu & Allergy', sortOrder: 4 },
  { key: 'cough-throat', name: 'Cough & Throat', parentKey: 'cold-flu', sortOrder: 1 },
  { key: 'antihistamines', name: 'Antihistamines', parentKey: 'cold-flu', sortOrder: 2 },
  { key: 'gi-health', name: 'Digestive & GI Health', sortOrder: 5 },
  { key: 'antacids', name: 'Antacids', parentKey: 'gi-health', sortOrder: 1 },
  { key: 'rehydration', name: 'Oral Rehydration', parentKey: 'gi-health', sortOrder: 2 },
  { key: 'first-aid', name: 'First Aid & Wound Care', sortOrder: 6 },
  { key: 'bandages-dressings', name: 'Bandages & Dressings', parentKey: 'first-aid', sortOrder: 1 },
  { key: 'antiseptics', name: 'Antiseptics & Disinfectants', parentKey: 'first-aid', sortOrder: 2 },
  { key: 'topical', name: 'Topical Treatments', sortOrder: 7 },
  { key: 'dermatology', name: 'Dermatology', parentKey: 'topical', sortOrder: 1 },
  { key: 'eye-ear', name: 'Eye & Ear Care', sortOrder: 8 },
  { key: 'baby-child', name: 'Baby & Child Health', sortOrder: 9 },
  { key: 'diapering', name: 'Diapers & Wipes', parentKey: 'baby-child', sortOrder: 1 },
  { key: 'medical-devices', name: 'Medical Devices', sortOrder: 10 },
  {
    key: 'diagnostics',
    name: 'Diagnostics & Monitoring',
    parentKey: 'medical-devices',
    sortOrder: 1,
  },
  { key: 'consumables', name: 'Medical Consumables', parentKey: 'medical-devices', sortOrder: 2 },
  { key: 'feminine-care', name: 'Feminine & Reproductive Health', sortOrder: 11 },
  { key: 'sexual-health', name: 'Sexual Health', parentKey: 'feminine-care', sortOrder: 1 },
  { key: 'contraception', name: 'Contraception', parentKey: 'feminine-care', sortOrder: 2 },
];

const COSMETICS: IndustryCategorySeed[] = [
  { key: 'skincare', name: 'Skincare', sortOrder: 1 },
  { key: 'cleansers', name: 'Cleansers & Toners', parentKey: 'skincare', sortOrder: 1 },
  { key: 'moisturizers', name: 'Moisturizers & Creams', parentKey: 'skincare', sortOrder: 2 },
  { key: 'serums-treatments', name: 'Serums & Treatments', parentKey: 'skincare', sortOrder: 3 },
  { key: 'sun-care', name: 'Sun Care', sortOrder: 2 },
  { key: 'sunscreens', name: 'Sunscreens', parentKey: 'sun-care', sortOrder: 1 },
  { key: 'after-sun', name: 'After-Sun & Tan', parentKey: 'sun-care', sortOrder: 2 },
  { key: 'haircare', name: 'Hair Care', sortOrder: 3 },
  { key: 'shampoos', name: 'Shampoos & Conditioners', parentKey: 'haircare', sortOrder: 1 },
  { key: 'hair-treatments', name: 'Hair Treatments & Oils', parentKey: 'haircare', sortOrder: 2 },
  { key: 'styling', name: 'Hair Styling', parentKey: 'haircare', sortOrder: 3 },
  { key: 'makeup', name: 'Makeup', sortOrder: 4 },
  { key: 'face-makeup', name: 'Face Makeup', parentKey: 'makeup', sortOrder: 1 },
  { key: 'eye-makeup', name: 'Eye Makeup', parentKey: 'makeup', sortOrder: 2 },
  { key: 'lips', name: 'Lip Products', parentKey: 'makeup', sortOrder: 3 },
  { key: 'nails', name: 'Nail Care', sortOrder: 5 },
  { key: 'fragrance', name: 'Fragrance', sortOrder: 6 },
  { key: 'perfumes', name: 'Perfumes & Eau de Parfum', parentKey: 'fragrance', sortOrder: 1 },
  { key: 'deodorants', name: 'Deodorants & Antiperspirants', parentKey: 'fragrance', sortOrder: 2 },
  { key: 'body-care', name: 'Body Care', sortOrder: 7 },
  { key: 'soaps-bodywash', name: 'Soaps & Body Wash', parentKey: 'body-care', sortOrder: 1 },
  { key: 'lotions-body', name: 'Lotions & Butters', parentKey: 'body-care', sortOrder: 2 },
  { key: 'hand-foot-care', name: 'Hand & Foot Care', parentKey: 'body-care', sortOrder: 3 },
  { key: 'oral-care', name: 'Oral Care', sortOrder: 8 },
  { key: 'baby-beauty', name: 'Baby Beauty & Care', sortOrder: 9 },
  { key: 'tools-accessories', name: 'Tools & Accessories', sortOrder: 10 },
];

export const INDUSTRY_CATEGORIES: Record<IndustryId, IndustryCategorySeed[]> = {
  grocery: GROCERY,
  fashion: FASHION,
  pharmacy: PHARMACY,
  cosmetics: COSMETICS,
};

export function industryCategoriesFor(
  industry: IndustryId | null | undefined,
): IndustryCategorySeed[] {
  return (industry && INDUSTRY_CATEGORIES[industry]) || [];
}

/** Flattened suggestion row: the seed plus its parent's display name. */
export interface IndustryCategorySuggestion extends IndustryCategorySeed {
  parentName?: string;
}

/** Every standard category for an industry with parent names resolved. */
export function industryCategorySuggestions(
  industry: IndustryId | null | undefined,
): IndustryCategorySuggestion[] {
  const seeds = industryCategoriesFor(industry);
  const byKey = new Map(seeds.map((s) => [s.key, s]));
  return seeds.map((s) => ({
    ...s,
    parentName: s.parentKey ? byKey.get(s.parentKey)?.name : undefined,
  }));
}

/** Identity used to compare a business category with a standard seed. */
function norm(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * True when `existing` already covers this seed — matched by name within the
 * same parent (names legitimately repeat across parents, e.g. fashion "Tops").
 * `existing` is a flat list of {name,parentName} pairs for the business.
 */
export function industryCategoryMissing(
  seed: IndustryCategorySuggestion,
  existing: readonly { name: string; parentName?: string }[],
): boolean {
  const parent = norm(seed.parentName ?? '');
  return !existing.some(
    (c) => norm(c.name) === norm(seed.name) && norm(c.parentName ?? '') === parent,
  );
}

export function missingIndustryCategories(
  industry: IndustryId | null | undefined,
  existing: readonly { name: string; parentName?: string }[],
): IndustryCategorySuggestion[] {
  return industryCategorySuggestions(industry).filter((s) => industryCategoryMissing(s, existing));
}
