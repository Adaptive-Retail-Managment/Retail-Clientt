/**
 * POS product catalog boundary. Mock implementation serves a small generic
 * retail catalog for the POS layout foundation; replace with a real
 * catalog API when the backend contract exists.
 */

export interface PosProduct {
  id: string;
  name: string;
  /** Price in ETB. */
  price: number;
  sku: string;
  category: string;
}

export interface PosService {
  listProducts(): Promise<PosProduct[]>;
}

const DEMO_PRODUCTS: readonly PosProduct[] = [
  { id: 'p-1', name: 'Teff 1kg', price: 85, sku: 'GR-001', category: 'grains' },
  { id: 'p-2', name: 'Cooking Oil 1L', price: 210, sku: 'GR-002', category: 'pantry' },
  { id: 'p-3', name: 'Tomato Paste 400g', price: 45, sku: 'GR-003', category: 'pantry' },
  { id: 'p-4', name: 'Rice 5kg', price: 320, sku: 'GR-004', category: 'grains' },
  { id: 'p-5', name: 'Sugar 1kg', price: 65, sku: 'GR-005', category: 'pantry' },
  { id: 'p-6', name: 'Fresh Milk 1L', price: 95, sku: 'DA-001', category: 'dairy' },
  { id: 'p-7', name: 'White Bread', price: 35, sku: 'BA-001', category: 'bakery' },
  { id: 'p-8', name: 'Cheese 200g', price: 120, sku: 'DA-002', category: 'dairy' },
  { id: 'p-9', name: 'Cotton T-Shirt', price: 450, sku: 'FA-001', category: 'apparel' },
  { id: 'p-10', name: 'Hand Soap', price: 55, sku: 'HM-001', category: 'household' },
  { id: 'p-11', name: 'Shampoo 400ml', price: 180, sku: 'HM-002', category: 'household' },
  { id: 'p-12', name: 'Bottled Water 1.5L', price: 30, sku: 'GR-006', category: 'beverages' },
];

export class MockPosService implements PosService {
  async listProducts(): Promise<PosProduct[]> {
    return [...DEMO_PRODUCTS];
  }
}

export const defaultPosService: PosService = new MockPosService();
