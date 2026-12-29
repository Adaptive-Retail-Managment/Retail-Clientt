import type { IndustryId } from '../../onboarding/api/onboarding.service';

/**
 * Industry-specific product name reference data.
 * These are common product names per industry that can be selected from a dropdown.
 * The API provides these via /products/reference; demo mode uses this static data.
 */
export interface IndustryProductSeed {
  key: string;
  name: string;
  categoryKey?: string;
  productTypeKey?: string;
  sortOrder: number;
}

const GROCERY: IndustryProductSeed[] = [
  { key: 'basmati-rice', name: 'Basmati Rice', categoryKey: 'rice', sortOrder: 1 },
  { key: 'jasmine-rice', name: 'Jasmine Rice', categoryKey: 'rice', sortOrder: 2 },
  { key: 'white-flour', name: 'White Flour', categoryKey: 'flours-baking', sortOrder: 1 },
  {
    key: 'whole-wheat-flour',
    name: 'Whole Wheat Flour',
    categoryKey: 'flours-baking',
    sortOrder: 2,
  },
  { key: 'pasta', name: 'Pasta', categoryKey: 'pasta-noodles', sortOrder: 1 },
  { key: 'instant-noodles', name: 'Instant Noodles', categoryKey: 'pasta-noodles', sortOrder: 2 },
  { key: 'vegetable-oil', name: 'Vegetable Oil', categoryKey: 'oils-fats', sortOrder: 1 },
  { key: 'olive-oil', name: 'Olive Oil', categoryKey: 'oils-fats', sortOrder: 2 },
  { key: 'sugar', name: 'Sugar', categoryKey: 'sweeteners', sortOrder: 1 },
  { key: 'honey', name: 'Honey', categoryKey: 'sweeteners', sortOrder: 2 },
  { key: 'salt', name: 'Salt', categoryKey: 'seasonings-spices', sortOrder: 1 },
  { key: 'black-pepper', name: 'Black Pepper', categoryKey: 'seasonings-spices', sortOrder: 2 },
  { key: 'milk', name: 'Milk', categoryKey: 'dairy-eggs', sortOrder: 1 },
  { key: 'eggs', name: 'Eggs', categoryKey: 'dairy-eggs', sortOrder: 2 },
  { key: 'yogurt', name: 'Yogurt', categoryKey: 'dairy-eggs', sortOrder: 3 },
  { key: 'cheese', name: 'Cheese', categoryKey: 'dairy-eggs', sortOrder: 4 },
  { key: 'tomatoes', name: 'Tomatoes', categoryKey: 'fresh-produce', sortOrder: 1 },
  { key: 'onions', name: 'Onions', categoryKey: 'fresh-produce', sortOrder: 2 },
  { key: 'potatoes', name: 'Potatoes', categoryKey: 'fresh-produce', sortOrder: 3 },
  { key: 'carrots', name: 'Carrots', categoryKey: 'fresh-produce', sortOrder: 4 },
  { key: 'chicken', name: 'Chicken', categoryKey: 'meat-poultry', sortOrder: 1 },
  { key: 'beef', name: 'Beef', categoryKey: 'meat-poultry', sortOrder: 2 },
  { key: 'mineral-water', name: 'Mineral Water', categoryKey: 'water-juice', sortOrder: 1 },
  { key: 'fruit-juice', name: 'Fruit Juice', categoryKey: 'water-juice', sortOrder: 2 },
  { key: 'coffee', name: 'Coffee', categoryKey: 'hot-drinks', sortOrder: 1 },
  { key: 'tea', name: 'Tea', categoryKey: 'hot-drinks', sortOrder: 2 },
  { key: 'cola', name: 'Cola', categoryKey: 'soft-drinks', sortOrder: 1 },
  { key: 'bread', name: 'Bread', categoryKey: 'bakery', sortOrder: 1 },
  { key: 'cookies', name: 'Cookies', categoryKey: 'snacks-confectionery', sortOrder: 1 },
  { key: 'chocolate', name: 'Chocolate', categoryKey: 'snacks-confectionery', sortOrder: 2 },
  {
    key: 'canned-tomatoes',
    name: 'Canned Tomatoes',
    categoryKey: 'canned-preserved',
    sortOrder: 1,
  },
  {
    key: 'frozen-vegetables',
    name: 'Frozen Vegetables',
    categoryKey: 'frozen-foods',
    sortOrder: 1,
  },
  { key: 'baby-formula', name: 'Baby Formula', categoryKey: 'baby-food', sortOrder: 1 },
  { key: 'detergent', name: 'Detergent', categoryKey: 'household-cleaning', sortOrder: 1 },
  { key: 'soap', name: 'Soap', categoryKey: 'personal-care', sortOrder: 1 },
  { key: 'shampoo', name: 'Shampoo', categoryKey: 'personal-care', sortOrder: 2 },
];

const FASHION: IndustryProductSeed[] = [
  { key: 't-shirt', name: 'T-Shirt', categoryKey: 'womens-tops', sortOrder: 1 },
  { key: 'blouse', name: 'Blouse', categoryKey: 'womens-tops', sortOrder: 2 },
  { key: 'dress', name: 'Dress', categoryKey: 'womens-dresses', sortOrder: 1 },
  { key: 'jeans', name: 'Jeans', categoryKey: 'womens-bottoms', sortOrder: 1 },
  { key: 'skirt', name: 'Skirt', categoryKey: 'womens-bottoms', sortOrder: 2 },
  { key: 'jacket', name: 'Jacket', categoryKey: 'womens-outerwear', sortOrder: 1 },
  { key: 'coat', name: 'Coat', categoryKey: 'womens-outerwear', sortOrder: 2 },
  { key: 'mens-tshirt', name: "Men's T-Shirt", categoryKey: 'mens-tops', sortOrder: 1 },
  { key: 'shirt', name: 'Shirt', categoryKey: 'mens-tops', sortOrder: 2 },
  { key: 'mens-jeans', name: "Men's Jeans", categoryKey: 'mens-bottoms', sortOrder: 1 },
  { key: 'trousers', name: 'Trousers', categoryKey: 'mens-bottoms', sortOrder: 2 },
  { key: 'mens-jacket', name: "Men's Jacket", categoryKey: 'mens-outerwear', sortOrder: 1 },
  { key: 'blazer', name: 'Blazer', categoryKey: 'mens-outerwear', sortOrder: 2 },
  { key: 'kids-tshirt', name: 'Kids T-Shirt', categoryKey: 'kids-clothing', sortOrder: 1 },
  { key: 'kids-jeans', name: 'Kids Jeans', categoryKey: 'kids-clothing', sortOrder: 2 },
  { key: 'sneakers', name: 'Sneakers', categoryKey: 'womens-footwear', sortOrder: 1 },
  { key: 'heels', name: 'Heels', categoryKey: 'womens-footwear', sortOrder: 2 },
  { key: 'mens-shoes', name: "Men's Shoes", categoryKey: 'mens-footwear', sortOrder: 1 },
  { key: 'boots', name: 'Boots', categoryKey: 'mens-footwear', sortOrder: 2 },
  { key: 'handbag', name: 'Handbag', categoryKey: 'bags', sortOrder: 1 },
  { key: 'backpack', name: 'Backpack', categoryKey: 'bags', sortOrder: 2 },
  { key: 'belt', name: 'Belt', categoryKey: 'belts-hats', sortOrder: 1 },
  { key: 'hat', name: 'Hat', categoryKey: 'belts-hats', sortOrder: 2 },
  { key: 'watch', name: 'Watch', categoryKey: 'jewelry', sortOrder: 1 },
  { key: 'necklace', name: 'Necklace', categoryKey: 'jewelry', sortOrder: 2 },
  { key: 'traditional-dress', name: 'Traditional Dress', categoryKey: 'traditional', sortOrder: 1 },
  { key: 'uniform', name: 'Uniform', categoryKey: 'uniforms-workwear', sortOrder: 1 },
];

const PHARMACY: IndustryProductSeed[] = [
  { key: 'paracetamol', name: 'Paracetamol', categoryKey: 'analgesics', sortOrder: 1 },
  { key: 'ibuprofen', name: 'Ibuprofen', categoryKey: 'analgesics', sortOrder: 2 },
  { key: 'aspirin', name: 'Aspirin', categoryKey: 'analgesics', sortOrder: 3 },
  { key: 'amoxicillin', name: 'Amoxicillin', categoryKey: 'antibiotics', sortOrder: 1 },
  { key: 'azithromycin', name: 'Azithromycin', categoryKey: 'antibiotics', sortOrder: 2 },
  { key: 'vitamin-c', name: 'Vitamin C', categoryKey: 'vitamins-supplements', sortOrder: 1 },
  { key: 'multivitamin', name: 'Multivitamin', categoryKey: 'vitamins-supplements', sortOrder: 2 },
  { key: 'calcium', name: 'Calcium', categoryKey: 'vitamins-supplements', sortOrder: 3 },
  { key: 'cough-syrup', name: 'Cough Syrup', categoryKey: 'cough-throat', sortOrder: 1 },
  { key: 'throat-lozenges', name: 'Throat Lozenges', categoryKey: 'cough-throat', sortOrder: 2 },
  { key: 'antihistamine', name: 'Antihistamine', categoryKey: 'antihistamines', sortOrder: 1 },
  { key: 'antacid', name: 'Antacid', categoryKey: 'antacids', sortOrder: 1 },
  { key: 'ors', name: 'Oral Rehydration Solution', categoryKey: 'rehydration', sortOrder: 1 },
  { key: 'bandage', name: 'Bandage', categoryKey: 'bandages-dressings', sortOrder: 1 },
  { key: 'gauze', name: 'Gauze', categoryKey: 'bandages-dressings', sortOrder: 2 },
  { key: 'antiseptic', name: 'Antiseptic', categoryKey: 'antiseptics', sortOrder: 1 },
  { key: 'disinfectant', name: 'Disinfectant', categoryKey: 'antiseptics', sortOrder: 2 },
  { key: 'cream', name: 'Topical Cream', categoryKey: 'dermatology', sortOrder: 1 },
  { key: 'ointment', name: 'Ointment', categoryKey: 'dermatology', sortOrder: 2 },
  { key: 'eye-drops', name: 'Eye Drops', categoryKey: 'eye-ear', sortOrder: 1 },
  { key: 'ear-drops', name: 'Ear Drops', categoryKey: 'eye-ear', sortOrder: 2 },
  { key: 'diapers', name: 'Diapers', categoryKey: 'diapering', sortOrder: 1 },
  { key: 'wipes', name: 'Baby Wipes', categoryKey: 'diapering', sortOrder: 2 },
  { key: 'thermometer', name: 'Thermometer', categoryKey: 'diagnostics', sortOrder: 1 },
  {
    key: 'blood-pressure-monitor',
    name: 'Blood Pressure Monitor',
    categoryKey: 'diagnostics',
    sortOrder: 2,
  },
  { key: 'gloves', name: 'Medical Gloves', categoryKey: 'consumables', sortOrder: 1 },
  { key: 'masks', name: 'Face Masks', categoryKey: 'consumables', sortOrder: 2 },
  { key: 'condoms', name: 'Condoms', categoryKey: 'contraception', sortOrder: 1 },
];

const COSMETICS: IndustryProductSeed[] = [
  { key: 'face-wash', name: 'Face Wash', categoryKey: 'cleansers', sortOrder: 1 },
  { key: 'toner', name: 'Toner', categoryKey: 'cleansers', sortOrder: 2 },
  { key: 'cleansing-balm', name: 'Cleansing Balm', categoryKey: 'cleansers', sortOrder: 3 },
  { key: 'moisturizer', name: 'Moisturizer', categoryKey: 'moisturizers', sortOrder: 1 },
  { key: 'day-cream', name: 'Day Cream', categoryKey: 'moisturizers', sortOrder: 2 },
  { key: 'night-cream', name: 'Night Cream', categoryKey: 'moisturizers', sortOrder: 3 },
  { key: 'serum', name: 'Serum', categoryKey: 'serums-treatments', sortOrder: 1 },
  { key: 'face-oil', name: 'Face Oil', categoryKey: 'serums-treatments', sortOrder: 2 },
  { key: 'sunscreen', name: 'Sunscreen', categoryKey: 'sunscreens', sortOrder: 1 },
  { key: 'after-sun-lotion', name: 'After-Sun Lotion', categoryKey: 'after-sun', sortOrder: 1 },
  { key: 'shampoo', name: 'Shampoo', categoryKey: 'shampoos', sortOrder: 1 },
  { key: 'conditioner', name: 'Conditioner', categoryKey: 'shampoos', sortOrder: 2 },
  { key: 'hair-mask', name: 'Hair Mask', categoryKey: 'hair-treatments', sortOrder: 1 },
  { key: 'hair-oil', name: 'Hair Oil', categoryKey: 'hair-treatments', sortOrder: 2 },
  { key: 'hair-spray', name: 'Hair Spray', categoryKey: 'styling', sortOrder: 1 },
  { key: 'mousse', name: 'Mousse', categoryKey: 'styling', sortOrder: 2 },
  { key: 'foundation', name: 'Foundation', categoryKey: 'face-makeup', sortOrder: 1 },
  { key: 'concealer', name: 'Concealer', categoryKey: 'face-makeup', sortOrder: 2 },
  { key: 'powder', name: 'Powder', categoryKey: 'face-makeup', sortOrder: 3 },
  { key: 'eyeshadow', name: 'Eyeshadow', categoryKey: 'eye-makeup', sortOrder: 1 },
  { key: 'mascara', name: 'Mascara', categoryKey: 'eye-makeup', sortOrder: 2 },
  { key: 'eyeliner', name: 'Eyeliner', categoryKey: 'eye-makeup', sortOrder: 3 },
  { key: 'lipstick', name: 'Lipstick', categoryKey: 'lips', sortOrder: 1 },
  { key: 'lip-gloss', name: 'Lip Gloss', categoryKey: 'lips', sortOrder: 2 },
  { key: 'nail-polish', name: 'Nail Polish', categoryKey: 'nails', sortOrder: 1 },
  { key: 'perfume', name: 'Perfume', categoryKey: 'perfumes', sortOrder: 1 },
  { key: 'deodorant', name: 'Deodorant', categoryKey: 'deodorants', sortOrder: 1 },
  { key: 'body-wash', name: 'Body Wash', categoryKey: 'soaps-bodywash', sortOrder: 1 },
  { key: 'body-lotion', name: 'Body Lotion', categoryKey: 'lotions-body', sortOrder: 1 },
  { key: 'body-butter', name: 'Body Butter', categoryKey: 'lotions-body', sortOrder: 2 },
  { key: 'toothpaste', name: 'Toothpaste', categoryKey: 'oral-care', sortOrder: 1 },
  { key: 'mouthwash', name: 'Mouthwash', categoryKey: 'oral-care', sortOrder: 2 },
];

export const INDUSTRY_PRODUCTS: Record<IndustryId, IndustryProductSeed[]> = {
  grocery: GROCERY,
  fashion: FASHION,
  pharmacy: PHARMACY,
  cosmetics: COSMETICS,
};

export function industryProductsFor(
  industry: IndustryId | null | undefined,
): IndustryProductSeed[] {
  return (industry && INDUSTRY_PRODUCTS[industry]) || [];
}
