import { DEMO_ENVIRONMENT } from './mode';

/**
 * Generic IndexedDB store for demo-domain records (catalog, inventory, …).
 *
 * Separate from `lib/offline` (which persists the POS transaction queue):
 * demo records are structured domain data that must survive refresh and be
 * resettable to seed state, while offline transactions are an operational
 * queue. One database, one object store per entity, `businessId` indexes so
 * tenant data is always queried per business — records of different demo
 * businesses can never mix.
 *
 * Works in the browser and the Electron renderer (Chromium). Tests inject
 * `fake-indexeddb` via `import 'fake-indexeddb/auto'`.
 */

export const DEMO_DB_NAME = 'arp-demo-data';
export const DEMO_DB_VERSION = 4;

export const DEMO_STORES = {
  meta: 'meta',
  products: 'products',
  categories: 'categories',
  stockBalances: 'stockBalances',
  stockMovements: 'stockMovements',
  stocktakes: 'stocktakes',
  transfers: 'transfers',
  receivingRecords: 'receivingRecords',
  expiryReports: 'expiryReports',
  sales: 'sales',
  registerSessions: 'registerSessions',
  salesReturns: 'salesReturns',
  reconciliationExceptions: 'reconciliationExceptions',
  suppliers: 'suppliers',
  purchaseOrders: 'purchaseOrders',
  purchasingEvents: 'purchasingEvents',
} as const;

export type DemoStoreName = (typeof DEMO_STORES)[keyof typeof DEMO_STORES];

interface StoredRecord {
  id: string;
}

/** Handle passed to `DemoDatabase.transact` — all ops share one IDB tx. */
export interface DemoTransaction {
  get<T extends StoredRecord>(store: DemoStoreName, id: string): Promise<T | undefined>;
  getAll<T extends StoredRecord>(store: DemoStoreName, businessId?: string): Promise<T[]>;
  /** Fire-and-forget write; failures surface via the transaction's onerror. */
  put<T extends StoredRecord>(store: DemoStoreName, record: T): void;
  delete(store: DemoStoreName, id: string): void;
}

export class DemoStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DemoStoreError';
  }
}

export class DemoDatabase {
  private readonly factory: IDBFactory;
  private readonly dbName: string;
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(factory?: IDBFactory, dbName = DEMO_DB_NAME) {
    const resolved = factory ?? globalThis.indexedDB;
    if (!resolved) {
      throw new DemoStoreError('IndexedDB is not available in this environment');
    }
    this.factory = resolved;
    this.dbName = dbName;
  }

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = this.factory.open(this.dbName, DEMO_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DEMO_STORES.meta)) {
          db.createObjectStore(DEMO_STORES.meta, { keyPath: 'key' });
        }
        for (const name of [
          DEMO_STORES.products,
          DEMO_STORES.categories,
          DEMO_STORES.stockBalances,
          DEMO_STORES.stockMovements,
          DEMO_STORES.stocktakes,
          DEMO_STORES.transfers,
          DEMO_STORES.receivingRecords,
          DEMO_STORES.expiryReports,
          DEMO_STORES.sales,
          DEMO_STORES.registerSessions,
          DEMO_STORES.salesReturns,
          DEMO_STORES.reconciliationExceptions,
          DEMO_STORES.suppliers,
          DEMO_STORES.purchaseOrders,
          DEMO_STORES.purchasingEvents,
        ]) {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: 'id' });
            store.createIndex('businessId', 'businessId', { unique: false });
          }
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error ?? new DemoStoreError('Failed to open demo database'));
      request.onblocked = () =>
        reject(new DemoStoreError('Demo database upgrade blocked by another connection'));
    });
    return this.dbPromise;
  }

  /** All records in a store (optionally scoped to one business via index). */
  async getAll<T extends StoredRecord>(store: DemoStoreName, businessId?: string): Promise<T[]> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const objectStore = tx.objectStore(store);
      const request = businessId
        ? objectStore.index('businessId').getAll(businessId)
        : objectStore.getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error ?? new DemoStoreError('Demo read failed'));
    });
  }

  async get<T extends StoredRecord>(store: DemoStoreName, id: string): Promise<T | undefined> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const request = tx.objectStore(store).get(id);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error ?? new DemoStoreError('Demo read failed'));
    });
  }

  /** Atomic single-record upsert. */
  async put<T extends StoredRecord>(store: DemoStoreName, record: T): Promise<void> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const request = tx.objectStore(store).put(record);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new DemoStoreError('Demo write failed'));
    });
  }

  async delete(store: DemoStoreName, id: string): Promise<void> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const request = tx.objectStore(store).delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new DemoStoreError('Demo delete failed'));
    });
  }

  /**
   * Atomic bulk write inside ONE readwrite transaction — used for seeding so
   * a partially-written dataset can never be observed.
   */
  async bulkPut<T extends StoredRecord>(store: DemoStoreName, records: T[]): Promise<void> {
    if (records.length === 0) return;
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const objectStore = tx.objectStore(store);
      for (const record of records) objectStore.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new DemoStoreError('Demo bulk write failed'));
      tx.onabort = () => reject(tx.error ?? new DemoStoreError('Demo bulk write aborted'));
    });
  }

  /**
   * Atomic multi-store readwrite transaction. `fn` receives a transaction
   * handle; every read/write inside shares one IDB transaction, so a thrown
   * error or failed request aborts ALL writes — no partial updates. Use for
   * operations that must keep balances and their movement records consistent.
   */
  async transact<T>(stores: DemoStoreName[], fn: (tx: DemoTransaction) => Promise<T>): Promise<T> {
    const db = await this.db();
    return new Promise<T>((resolve, reject) => {
      const idbTx = db.transaction(stores, 'readwrite');
      let outcome: { ok: true; value: T } | { ok: false; error: unknown } | null = null;

      const request = <R>(store: DemoStoreName, make: (os: IDBObjectStore) => IDBRequest<R>) =>
        new Promise<R>((res, rej) => {
          const r = make(idbTx.objectStore(store));
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error ?? new DemoStoreError('Demo tx request failed'));
        });

      const tx: DemoTransaction = {
        get: <V extends StoredRecord>(store: DemoStoreName, id: string) =>
          request<V | undefined>(store, (os) => os.get(id)),
        getAll: <V extends StoredRecord>(store: DemoStoreName, businessId?: string) =>
          businessId
            ? request<V[]>(store, (os) => os.index('businessId').getAll(businessId))
            : request<V[]>(store, (os) => os.getAll()),
        put: <V extends StoredRecord>(store: DemoStoreName, record: V) => {
          idbTx.objectStore(store).put(record);
        },
        delete: (store: DemoStoreName, id: string) => {
          idbTx.objectStore(store).delete(id);
        },
      };

      fn(tx).then(
        (value) => {
          outcome = { ok: true, value };
        },
        (error) => {
          outcome = { ok: false, error };
          idbTx.abort();
        },
      );

      idbTx.oncomplete = () => {
        if (outcome?.ok) resolve(outcome.value);
        else reject(outcome && !outcome.ok ? outcome.error : new DemoStoreError('Demo tx failed'));
      };
      idbTx.onerror = () => reject(idbTx.error ?? new DemoStoreError('Demo tx request failed'));
      idbTx.onabort = () =>
        reject(outcome && !outcome.ok ? outcome.error : new DemoStoreError('Demo tx aborted'));
    });
  }

  /** Read/write a meta value (e.g. seeded seedVersion flag). */
  async getMeta<T>(key: string): Promise<T | undefined> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DEMO_STORES.meta, 'readonly');
      const request = tx.objectStore(DEMO_STORES.meta).get(key);
      request.onsuccess = () => resolve((request.result as { value?: T } | undefined)?.value);
      request.onerror = () => reject(request.error ?? new DemoStoreError('Demo meta read failed'));
    });
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DEMO_STORES.meta, 'readwrite');
      const request = tx.objectStore(DEMO_STORES.meta).put({ key, value });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new DemoStoreError('Demo meta write failed'));
    });
  }

  /** Clear only the given stores — lets each domain reset independently. */
  async clearStores(names: DemoStoreName[]): Promise<void> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, 'readwrite');
      for (const name of names) tx.objectStore(name).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new DemoStoreError('Demo clear failed'));
      tx.onabort = () => reject(tx.error ?? new DemoStoreError('Demo clear aborted'));
    });
  }

  /** Wipe every demo store — used by full demo resets. */
  async clearAll(): Promise<void> {
    await this.clearStores(Object.values(DEMO_STORES));
  }
}

/** Shared singleton for the renderer process. */
let sharedDemoDb: DemoDatabase | null = null;

export function getDemoDatabase(): DemoDatabase {
  sharedDemoDb ??= new DemoDatabase();
  return sharedDemoDb;
}

/** Test hook: drop the cached connection so a fresh DB name can be used. */
export function resetDemoDatabaseForTests(): void {
  sharedDemoDb = null;
}

export { DEMO_ENVIRONMENT };
