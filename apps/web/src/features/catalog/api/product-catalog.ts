import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Predefined product catalogue — reference data shared by demo and api modes.
 * These are TEMPLATES, not business records: picking one prefills the Add
 * Product form; the saved product is always an independent business record
 * owned by CatalogService. MODERNMANAGE does not use barcodes — SKU is the
 * internal identifier.
 */

export interface ProductTemplate {
  id: string;
  industry: IndustryId;
  name: string;
  /** Suggested base unit, e.g. 'piece', 'kg', 'strip', 'bottle'. */
  unit: string;
  /** Suggested selling price in ETB (editable). */
  price?: number;
  /** Free-text category hint shown in the picker. */
  categoryHint: string;
  /** Industry product-type key (matches IndustryProductType.key). */
  typeKey?: string;
  /** Industry-specific attribute defaults. */
  attributes?: Record<string, string>;
}

const GROCERY: ProductTemplate[] = [
  {
    id: 'tpl-gr-teff',
    typeKey: 'grains-cereals',
    industry: 'grocery',
    name: 'Teff (1 kg)',
    unit: 'piece',
    price: 85,
    categoryHint: 'Grains & Staples',
    attributes: { weight: '1 kg', packaging: 'pack' },
  },
  {
    id: 'tpl-gr-rice',
    typeKey: 'grains-cereals',
    industry: 'grocery',
    name: 'Rice (5 kg)',
    unit: 'piece',
    price: 320,
    categoryHint: 'Grains & Staples',
    attributes: { weight: '5 kg', packaging: 'bag' },
  },
  {
    id: 'tpl-gr-flour',
    typeKey: 'grains-cereals',
    industry: 'grocery',
    name: 'Wheat Flour (1 kg)',
    unit: 'piece',
    price: 45,
    categoryHint: 'Grains & Staples',
    attributes: { weight: '1 kg' },
  },
  {
    id: 'tpl-gr-oil',
    typeKey: 'cooking-oils',
    industry: 'grocery',
    name: 'Cooking Oil (1 L)',
    unit: 'bottle',
    price: 180,
    categoryHint: 'Oils & Fats',
    attributes: { volume: '1 L' },
  },
  {
    id: 'tpl-gr-sugar',
    typeKey: 'cooking-ingredients',
    industry: 'grocery',
    name: 'Sugar (1 kg)',
    unit: 'piece',
    price: 55,
    categoryHint: 'Sweeteners',
    attributes: { weight: '1 kg' },
  },
  {
    id: 'tpl-gr-salt',
    typeKey: 'cooking-ingredients',
    industry: 'grocery',
    name: 'Iodized Salt (1 kg)',
    unit: 'piece',
    price: 25,
    categoryHint: 'Seasonings',
    attributes: { weight: '1 kg' },
  },
  {
    id: 'tpl-gr-milk',
    typeKey: 'dairy',
    industry: 'grocery',
    name: 'UHT Milk (1 L)',
    unit: 'carton',
    price: 95,
    categoryHint: 'Dairy',
    attributes: { volume: '1 L', perishable: 'yes' },
  },
  {
    id: 'tpl-gr-egg',
    typeKey: 'dairy',
    industry: 'grocery',
    name: 'Eggs (tray of 30)',
    unit: 'tray',
    price: 210,
    categoryHint: 'Dairy & Eggs',
  },
  {
    id: 'tpl-gr-bread',
    typeKey: 'bakery',
    industry: 'grocery',
    name: 'Fresh Bread',
    unit: 'piece',
    price: 35,
    categoryHint: 'Bakery',
    attributes: { perishable: 'yes' },
  },
  {
    id: 'tpl-gr-coffee',
    typeKey: 'coffee-tea',
    industry: 'grocery',
    name: 'Coffee (250 g)',
    unit: 'pack',
    price: 140,
    categoryHint: 'Beverages',
    attributes: { weight: '250 g' },
  },
  {
    id: 'tpl-gr-water',
    typeKey: 'bottled-water',
    industry: 'grocery',
    name: 'Bottled Water (0.5 L)',
    unit: 'bottle',
    price: 15,
    categoryHint: 'Beverages',
    attributes: { volume: '0.5 L' },
  },
  {
    id: 'tpl-gr-soap',
    typeKey: 'household-cleaning',
    industry: 'grocery',
    name: 'Laundry Soap',
    unit: 'piece',
    price: 30,
    categoryHint: 'Household',
    attributes: { packaging: 'bar' },
  },
];

const FASHION: ProductTemplate[] = [
  {
    id: 'tpl-fa-tshirt',
    typeKey: 'shirts-tops',
    industry: 'fashion',
    name: 'Cotton T-Shirt',
    unit: 'piece',
    price: 350,
    categoryHint: 'Tops',
    attributes: { size: 'M', color: 'Assorted', material: 'cotton' },
  },
  {
    id: 'tpl-fa-shirt',
    typeKey: 'shirts-tops',
    industry: 'fashion',
    name: 'Button-Up Shirt',
    unit: 'piece',
    price: 650,
    categoryHint: 'Tops',
    attributes: { size: 'M', color: 'White', material: 'cotton' },
  },
  {
    id: 'tpl-fa-jeans',
    typeKey: 'trousers-jeans',
    industry: 'fashion',
    name: 'Denim Jeans',
    unit: 'piece',
    price: 1200,
    categoryHint: 'Bottoms',
    attributes: { size: '32', color: 'Blue', material: 'denim' },
  },
  {
    id: 'tpl-fa-dress',
    typeKey: 'dresses-skirts',
    industry: 'fashion',
    name: 'Dress',
    unit: 'piece',
    price: 1500,
    categoryHint: 'Dresses',
    attributes: { size: 'M', color: 'Assorted' },
  },
  {
    id: 'tpl-fa-shoe',
    typeKey: 'footwear',
    industry: 'fashion',
    name: 'Casual Shoes',
    unit: 'pair',
    price: 2200,
    categoryHint: 'Footwear',
    attributes: { size: '42', color: 'Black' },
  },
  {
    id: 'tpl-fa-bag',
    typeKey: 'bags-handbags',
    industry: 'fashion',
    name: 'Handbag',
    unit: 'piece',
    price: 1800,
    categoryHint: 'Accessories',
    attributes: { color: 'Brown', material: 'leather' },
  },
  {
    id: 'tpl-fa-belt',
    typeKey: 'belts-wallets',
    industry: 'fashion',
    name: 'Leather Belt',
    unit: 'piece',
    price: 450,
    categoryHint: 'Accessories',
    attributes: { size: 'M', color: 'Brown' },
  },
  {
    id: 'tpl-fa-cap',
    typeKey: 'hats-headwear',
    industry: 'fashion',
    name: 'Baseball Cap',
    unit: 'piece',
    price: 280,
    categoryHint: 'Accessories',
    attributes: { color: 'Navy' },
  },
];

const PHARMACY: ProductTemplate[] = [
  {
    id: 'tpl-ph-paracetamol',
    typeKey: 'otc-medicines',
    industry: 'pharmacy',
    name: 'Paracetamol 500mg',
    unit: 'strip',
    price: 30,
    categoryHint: 'Analgesics',
    attributes: { strength: '500 mg', form: 'tablet', packSize: '10 tablets' },
  },
  {
    id: 'tpl-ph-ibuprofen',
    typeKey: 'otc-medicines',
    industry: 'pharmacy',
    name: 'Ibuprofen 400mg',
    unit: 'strip',
    price: 45,
    categoryHint: 'Analgesics',
    attributes: { strength: '400 mg', form: 'tablet', packSize: '10 tablets' },
  },
  {
    id: 'tpl-ph-amoxicillin',
    typeKey: 'prescription-medicines',
    industry: 'pharmacy',
    name: 'Amoxicillin 500mg',
    unit: 'strip',
    price: 120,
    categoryHint: 'Antibiotics',
    attributes: { strength: '500 mg', form: 'capsule', packSize: '21 capsules' },
  },
  {
    id: 'tpl-ph-ors',
    typeKey: 'otc-medicines',
    industry: 'pharmacy',
    name: 'Oral Rehydration Salts',
    unit: 'sachet',
    price: 25,
    categoryHint: 'Rehydration',
    attributes: { form: 'powder', packSize: '1 sachet' },
  },
  {
    id: 'tpl-ph-vitc',
    typeKey: 'vitamins-supplements',
    industry: 'pharmacy',
    name: 'Vitamin C 1000mg',
    unit: 'strip',
    price: 150,
    categoryHint: 'Vitamins',
    attributes: { strength: '1000 mg', form: 'tablet', packSize: '10 tablets' },
  },
  {
    id: 'tpl-ph-bandage',
    typeKey: 'wound-care-products',
    industry: 'pharmacy',
    name: 'Sterile Bandage',
    unit: 'piece',
    price: 20,
    categoryHint: 'First Aid',
    attributes: { packSize: '1 roll' },
  },
  {
    id: 'tpl-ph-syrup',
    typeKey: 'syrups-suspensions',
    industry: 'pharmacy',
    name: 'Cough Syrup 100ml',
    unit: 'bottle',
    price: 180,
    categoryHint: 'Cold & Flu',
    attributes: { volume: '100 ml', form: 'syrup' },
  },
  {
    id: 'tpl-ph-cream',
    typeKey: 'topical-medicines',
    industry: 'pharmacy',
    name: 'Antiseptic Cream 20g',
    unit: 'tube',
    price: 90,
    categoryHint: 'Topical',
    attributes: { volume: '20 g', form: 'cream' },
  },
];

const COSMETICS: ProductTemplate[] = [
  {
    id: 'tpl-co-lotion',
    typeKey: 'body-care',
    industry: 'cosmetics',
    name: 'Body Lotion 500ml',
    unit: 'bottle',
    price: 450,
    categoryHint: 'Body Care',
    attributes: { volume: '500 ml', skinType: 'all' },
  },
  {
    id: 'tpl-co-shampoo',
    typeKey: 'shampoos-conditioners',
    industry: 'cosmetics',
    name: 'Hair Shampoo 400ml',
    unit: 'bottle',
    price: 280,
    categoryHint: 'Hair Care',
    attributes: { volume: '400 ml' },
  },
  {
    id: 'tpl-co-soap',
    typeKey: 'bath-shower',
    industry: 'cosmetics',
    name: 'Beauty Soap',
    unit: 'piece',
    price: 60,
    categoryHint: 'Cleansing',
    attributes: { skinType: 'all' },
  },
  {
    id: 'tpl-co-lipstick',
    typeKey: 'lip-products',
    industry: 'cosmetics',
    name: 'Lipstick',
    unit: 'piece',
    price: 350,
    categoryHint: 'Makeup',
    attributes: { shade: 'Red' },
  },
  {
    id: 'tpl-co-foundation',
    typeKey: 'face-makeup',
    industry: 'cosmetics',
    name: 'Foundation',
    unit: 'piece',
    price: 650,
    categoryHint: 'Makeup',
    attributes: { shade: 'Medium', skinType: 'all' },
  },
  {
    id: 'tpl-co-perfume',
    typeKey: 'fragrances-perfumes',
    industry: 'cosmetics',
    name: 'Eau de Parfum 50ml',
    unit: 'bottle',
    price: 1800,
    categoryHint: 'Fragrance',
    attributes: { volume: '50 ml' },
  },
  {
    id: 'tpl-co-sunscreen',
    typeKey: 'sunscreen',
    industry: 'cosmetics',
    name: 'Sunscreen SPF50 100ml',
    unit: 'tube',
    price: 550,
    categoryHint: 'Sun Care',
    attributes: { volume: '100 ml', spf: '50' },
  },
  {
    id: 'tpl-co-talc',
    typeKey: 'body-care',
    industry: 'cosmetics',
    name: 'Talcum Powder 200g',
    unit: 'tin',
    price: 160,
    categoryHint: 'Body Care',
    attributes: { weight: '200 g' },
  },
];

const TEMPLATES: Record<IndustryId, ProductTemplate[]> = {
  grocery: GROCERY,
  fashion: FASHION,
  pharmacy: PHARMACY,
  cosmetics: COSMETICS,
};

/** All templates for an industry, optionally filtered by free-text query. */
export function searchProductTemplates(industry: IndustryId, query = ''): ProductTemplate[] {
  const q = query.trim().toLowerCase();
  const all = TEMPLATES[industry] ?? [];
  if (!q) return all;
  return all.filter(
    (t) =>
      t.name.toLowerCase().includes(q) ||
      t.categoryHint.toLowerCase().includes(q) ||
      Object.values(t.attributes ?? {}).some((v) => v.toLowerCase().includes(q)),
  );
}

export function getProductTemplate(industry: IndustryId, id: string): ProductTemplate | undefined {
  return (TEMPLATES[industry] ?? []).find((t) => t.id === id);
}
