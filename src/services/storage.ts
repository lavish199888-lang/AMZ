import { AmazonTransaction, ProductCostRecord, ImportSummary, DailyExcelEntry } from '../types';
import { generateSampleTransactions, SAMPLE_PRODUCTS } from './sampleData';
import { getTransactionSignatures } from './csvParser';

// Storage keys - v2 ensures any previous demo/fake data is discarded
const STORAGE_KEY_TRANSACTIONS = 'amz_sa_real_transactions_v2';
const STORAGE_KEY_TRANSACTIONS_SAVED_AT = 'amz_sa_tx_saved_at_v2';
const STORAGE_KEY_PRODUCTS = 'amz_sa_real_products_v2';
const STORAGE_KEY_PRODUCTS_SAVED_AT = 'amz_sa_products_saved_at_v2';
const STORAGE_KEY_SETTINGS = 'amz_sa_real_settings_v2';
const STORAGE_KEY_RECOVERY = 'amz_sa_recovery_snapshot_v2';
const STORAGE_KEY_LAST_BACKUP = 'amz_sa_last_backup_permanent_v2';
const STORAGE_KEY_BACKUP_HISTORY = 'amz_sa_backup_history_v2';

// IndexedDB configuration for large datasets & backup history (avoids ~5MB localStorage limit)
const IDB_NAME = 'amz_sa_profit_tracker_db';
const IDB_VERSION = 1;
const IDB_STORE = 'kv_store';

// In-memory cache so synchronous reads always reflect latest writes even if localStorage hits quota
let cachedTransactions: AmazonTransaction[] | null = null;
let cachedProducts: ProductCostRecord[] | null = null;
let cachedRecoverySnapshot: RecoverySnapshot | null | undefined = undefined;
let cachedLastBackup: RecoverySnapshot | null | undefined = undefined;
let cachedBackupHistory: RecoverySnapshot[] | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openIdb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function evictSecondaryLocalStorageBackups(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_BACKUP_HISTORY);
    localStorage.removeItem(STORAGE_KEY_LAST_BACKUP);
    localStorage.removeItem(STORAGE_KEY_RECOVERY);
  } catch {
    // Ignore
  }
}

// Purge any old demo data & migrate/purge bloated localStorage backup history immediately
try {
  localStorage.removeItem('amz_sa_transactions_v1');
  localStorage.removeItem('amz_sa_products_v1');
  localStorage.removeItem('amz_sa_settings_v1');
} catch {
  // Ignore in sandboxes
}

export interface AppSettings {
  storeName: string;
  vatRate: number; // e.g. 15 for Saudi VAT
  currency: string; // 'SAR'
  targetMarginPercent: number; // e.g. 20%
}

const DEFAULT_SETTINGS: AppSettings = {
  storeName: 'Amazon.sa FMCG Store',
  vatRate: 15,
  currency: 'SAR',
  targetMarginPercent: 20,
};

export function getStoredSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (e) {
    console.error('Error loading settings', e);
  }
  return DEFAULT_SETTINGS;
}

export function saveStoredSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  } catch (e) {
    console.error('Error saving settings', e);
  }
}

export function getStoredProducts(): ProductCostRecord[] {
  if (cachedProducts !== null) {
    return cachedProducts;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRODUCTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedProducts = parsed;
        return parsed;
      }
    } else if (raw === null && !localStorage.getItem(STORAGE_KEY_PRODUCTS_SAVED_AT)) {
      // First visit initialization (only if never stored in IndexedDB yet)
      saveStoredProducts(SAMPLE_PRODUCTS);
      return SAMPLE_PRODUCTS;
    }
  } catch (e) {
    console.error('Error loading products from storage', e);
  }
  return [];
}

export function saveStoredProducts(products: ProductCostRecord[]): void {
  cachedProducts = products;
  const savedAt = Date.now();
  void idbSet(STORAGE_KEY_PRODUCTS, { data: products, savedAt });

  const serialized = JSON.stringify(products);
  try {
    localStorage.setItem(STORAGE_KEY_PRODUCTS, serialized);
    localStorage.setItem(STORAGE_KEY_PRODUCTS_SAVED_AT, String(savedAt));
  } catch {
    // Free up secondary backup keys in localStorage and retry once
    evictSecondaryLocalStorageBackups();
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, serialized);
      localStorage.setItem(STORAGE_KEY_PRODUCTS_SAVED_AT, String(savedAt));
    } catch {
      // IndexedDB & memory cache retain full products data safely
      try {
        localStorage.removeItem(STORAGE_KEY_PRODUCTS);
        localStorage.setItem(STORAGE_KEY_PRODUCTS_SAVED_AT, String(savedAt));
      } catch {
        // Ignore
      }
    }
  }
}

function normalizeTransactionsList(parsed: AmazonTransaction[]): { normalized: AmazonTransaction[]; needsSave: boolean } {
  let needsSave = false;
  const normalized = parsed.map((t) => {
    if (t.unitPurchaseCost !== undefined && t.unitPurchaseCost > 0) {
      const qty = Math.max(0, t.quantity ?? 1);
      const totalCost = t.type === 'Order' ? Number((qty * t.unitPurchaseCost).toFixed(2)) : 0;
      const netProfit = Number(((t.totalSettlement ?? 0) - totalCost).toFixed(2));
      const margin = (t.productSales ?? 0) !== 0 ? Number(((netProfit / t.productSales) * 100).toFixed(2)) : 0;
      if (t.totalPurchaseCost !== totalCost || t.netProfit !== netProfit || !t.hasPurchaseCost) {
        needsSave = true;
        return {
          ...t,
          totalPurchaseCost: totalCost,
          hasPurchaseCost: true,
          netProfit,
          profitMarginPercent: margin,
          isProfitable: netProfit > 0,
        };
      }
    }
    return t;
  });
  return { normalized, needsSave };
}

/**
 * Safely retrieves stored transactions.
 * Preserves each transaction's permanently saved historical purchase price.
 */
export function getStoredTransactions(): AmazonTransaction[] {
  if (cachedTransactions !== null) {
    return cachedTransactions;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TRANSACTIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const { normalized, needsSave } = normalizeTransactionsList(parsed);
        cachedTransactions = normalized;
        if (needsSave) {
          saveStoredTransactions(normalized);
        }
        return normalized;
      }
    } else if (raw === null && !localStorage.getItem(STORAGE_KEY_TRANSACTIONS_SAVED_AT)) {
      // First visit initialization (only if never saved to IndexedDB either)
      const sampleTxs = generateSampleTransactions();
      saveStoredTransactions(sampleTxs);
      return sampleTxs;
    }
  } catch (e) {
    console.error('Error loading transactions from storage', e);
  }
  return [];
}

export function saveStoredTransactions(transactions: AmazonTransaction[]): void {
  cachedTransactions = transactions;
  const savedAt = Date.now();
  void idbSet(STORAGE_KEY_TRANSACTIONS, { data: transactions, savedAt });

  const serialized = JSON.stringify(transactions);
  try {
    localStorage.setItem(STORAGE_KEY_TRANSACTIONS, serialized);
    localStorage.setItem(STORAGE_KEY_TRANSACTIONS_SAVED_AT, String(savedAt));
  } catch {
    // Evict bulky localStorage backup keys first so primary transactions always fit if possible
    evictSecondaryLocalStorageBackups();
    try {
      localStorage.setItem(STORAGE_KEY_TRANSACTIONS, serialized);
      localStorage.setItem(STORAGE_KEY_TRANSACTIONS_SAVED_AT, String(savedAt));
    } catch {
      // Dataset exceeds ~5MB localStorage quota; IndexedDB + in-memory cache hold the full dataset.
      // Remove stale localStorage transactions so reload hydrates cleanly from IndexedDB.
      try {
        localStorage.removeItem(STORAGE_KEY_TRANSACTIONS);
        localStorage.setItem(STORAGE_KEY_TRANSACTIONS_SAVED_AT, String(savedAt));
      } catch {
        // Ignore
      }
    }
  }
}

/**
 * Updates a product's active default purchase price in the Product Catalog.
 * 
 * CORE REQUIREMENT:
 * - This sets the DEFAULT purchase price for all FUTURE transactions/imports.
 * - EXISTING / OLD TRANSACTIONS ARE NEVER MODIFIED. Their historical purchase prices,
 *   COGS, and net profit records remain 100% frozen and preserved.
 */
export function updateProductDefaultCost(
  sku: string,
  unitCost: number,
  title?: string,
  category?: string,
  packagingCost?: number,
  supplier?: string
): { updatedProducts: ProductCostRecord[]; updatedTransactions: AmazonTransaction[] } {
  const products = getStoredProducts();
  const currentTransactions = getStoredTransactions();

  const existingIdx = products.findIndex((p) => p.sku.toLowerCase() === sku.toLowerCase());
  if (existingIdx >= 0) {
    products[existingIdx] = {
      ...products[existingIdx],
      unitPurchaseCost: unitCost,
      title: title || products[existingIdx].title,
      category: category || products[existingIdx].category,
      packagingCost: packagingCost !== undefined ? packagingCost : products[existingIdx].packagingCost,
      supplier: supplier || products[existingIdx].supplier,
      updatedAt: new Date().toISOString(),
    };
  } else {
    products.push({
      sku,
      title: title || sku,
      category: category || 'Grocery & FMCG',
      unitPurchaseCost: unitCost,
      packagingCost: packagingCost || 0,
      supplier: supplier || 'Local Distributor',
      updatedAt: new Date().toISOString(),
    });
  }

  // Save updated product catalog with new future default price
  saveStoredProducts(products);

  // Existing transactions are completely untouched!
  return { updatedProducts: products, updatedTransactions: currentTransactions };
}

/**
 * Bulk updates or adds product default purchase prices in the Product Catalog.
 * Existing transactions remain completely frozen and untouched.
 */
export function bulkUpdateProductCosts(
  costUpdates: Array<{ sku: string; cost: number; title?: string; asin?: string; category?: string }>
): ProductCostRecord[] {
  const products = getStoredProducts();
  const map = new Map<string, number>();
  products.forEach((p, idx) => map.set(p.sku.toLowerCase(), idx));

  for (const update of costUpdates) {
    if (!update.sku || update.cost < 0) continue;
    const key = update.sku.toLowerCase();
    if (map.has(key)) {
      const idx = map.get(key)!;
      products[idx] = {
        ...products[idx],
        unitPurchaseCost: update.cost,
        title: update.title || products[idx].title,
        asin: update.asin || products[idx].asin,
        updatedAt: new Date().toISOString(),
      };
    } else {
      products.push({
        sku: update.sku,
        asin: update.asin,
        title: update.title || update.sku,
        category: update.category || 'Grocery & FMCG',
        unitPurchaseCost: update.cost,
        packagingCost: 0,
        supplier: 'Wholesale Supplier',
        updatedAt: new Date().toISOString(),
      });
      map.set(key, products.length - 1);
    }
  }

  saveStoredProducts(products);
  return products;
}

/**
 * Backward compatibility alias: updates product default price for future transactions
 * without altering old transactions.
 */
export const updateProductCostAndRecalculate = updateProductDefaultCost;

/**
 * Updates the purchase price for a SINGLE SPECIFIC transaction.
 * - Updates only the targeted transaction in storage.
 * - Recalculates COGS, Net Profit, and Margin for THAT specific transaction.
 * - All other historical transactions for this SKU remain completely untouched.
 * - Also updates the product catalog default price so future transactions use this price.
 */
export function updateSingleTransactionCost(
  transactionId: string,
  sku: string,
  unitCost: number,
  title?: string
): {
  updatedProducts: ProductCostRecord[];
  updatedTransactions: AmazonTransaction[];
  updatedTransaction: AmazonTransaction | null;
} {
  const products = getStoredProducts();
  const transactions = getStoredTransactions();

  // 1. Update Product Catalog default price for future transactions
  if (sku) {
    const existingIdx = products.findIndex((p) => p.sku.toLowerCase() === sku.toLowerCase());
    if (existingIdx >= 0) {
      products[existingIdx] = {
        ...products[existingIdx],
        unitPurchaseCost: unitCost,
        title: title || products[existingIdx].title,
        updatedAt: new Date().toISOString(),
      };
    } else {
      products.push({
        sku,
        title: title || sku,
        category: 'Grocery & FMCG',
        unitPurchaseCost: unitCost,
        packagingCost: 0,
        supplier: 'Local Distributor',
        updatedAt: new Date().toISOString(),
      });
    }
    saveStoredProducts(products);
  }

  // 2. Update ONLY the target transaction
  let updatedTransaction: AmazonTransaction | null = null;
  const updatedTransactions = transactions.map((t) => {
    if (t.id === transactionId) {
      const qty = Math.max(0, t.quantity);
      const totalCost = unitCost > 0 && t.type === 'Order' ? Number((qty * unitCost).toFixed(2)) : 0;
      const netProfit = Number((t.totalSettlement - totalCost).toFixed(2));
      const margin = t.productSales !== 0 ? Number(((netProfit / t.productSales) * 100).toFixed(2)) : 0;
      const modified: AmazonTransaction = {
        ...t,
        sku: t.sku || sku,
        unitPurchaseCost: unitCost > 0 ? unitCost : undefined,
        totalPurchaseCost: totalCost,
        hasPurchaseCost: unitCost > 0,
        netProfit,
        profitMarginPercent: margin,
        isProfitable: netProfit > 0,
      };
      updatedTransaction = modified;
      return modified;
    }
    // Leave all other transactions untouched!
    return t;
  });

  saveStoredTransactions(updatedTransactions);
  return { updatedProducts: products, updatedTransactions, updatedTransaction };
}

/**
 * Assigns purchase cost ONLY to transactions that currently have MISSING cost (!hasPurchaseCost).
 * Transactions that already have a saved purchase price are NEVER overwritten!
 * Also updates the default purchase price in the Product Catalog for future transactions.
 */
export function assignCostToMissingTransactions(
  sku: string,
  unitCost: number,
  title?: string
): { updatedProducts: ProductCostRecord[]; updatedTransactions: AmazonTransaction[] } {
  const products = getStoredProducts();
  const transactions = getStoredTransactions();

  // 1. Update Product Catalog default price for future transactions
  const existingIdx = products.findIndex((p) => p.sku.toLowerCase() === sku.toLowerCase());
  if (existingIdx >= 0) {
    products[existingIdx] = {
      ...products[existingIdx],
      unitPurchaseCost: unitCost,
      title: title || products[existingIdx].title,
      updatedAt: new Date().toISOString(),
    };
  } else {
    products.push({
      sku,
      title: title || sku,
      category: 'Grocery & FMCG',
      unitPurchaseCost: unitCost,
      packagingCost: 0,
      supplier: 'Local Distributor',
      updatedAt: new Date().toISOString(),
    });
  }
  saveStoredProducts(products);

  // 2. Populate cost ONLY for transactions that previously had NO cost
  const updatedTransactions = transactions.map((t) => {
    if (t.sku && t.sku.toLowerCase() === sku.toLowerCase()) {
      // ONLY update if it didn't have a saved purchase cost before!
      if (!t.hasPurchaseCost || t.unitPurchaseCost === undefined || t.unitPurchaseCost === 0) {
        const qty = Math.max(0, t.quantity);
        const totalCost = unitCost > 0 && t.type === 'Order' ? Number((qty * unitCost).toFixed(2)) : 0;
        const netProfit = Number((t.totalSettlement - totalCost).toFixed(2));
        const margin = t.productSales !== 0 ? Number(((netProfit / t.productSales) * 100).toFixed(2)) : 0;
        return {
          ...t,
          unitPurchaseCost: unitCost > 0 ? unitCost : undefined,
          totalPurchaseCost: totalCost,
          hasPurchaseCost: unitCost > 0,
          netProfit,
          profitMarginPercent: margin,
          isProfitable: netProfit > 0,
        };
      }
    }
    // Existing transactions with saved prices are 100% preserved
    return t;
  });

  saveStoredTransactions(updatedTransactions);
  return { updatedProducts: products, updatedTransactions };
}

/**
 * Automatically compares uploaded transactions with existing database transactions.
 * - Skips all transactions already in the database using unique signatures/transaction IDs.
 * - Adds only new transactions to the database.
 * - Keeps existing purchase costs, quantities, and profit records 100% safe and untouched.
 * - Enriches new transactions with known SKU purchase costs from catalog.
 * - Adds any newly discovered SKUs into the product catalog.
 * - Returns accurate summary: totalUploadedRows, newTransactionsAdded, duplicateTransactionsSkipped, totalUniqueTransactions.
 */
export function importTransactionsWithDeduplication(
  incomingTransactions: AmazonTransaction[],
  incomingNewSkus: string[],
  fileName?: string
): {
  summary: ImportSummary;
  updatedTransactions: AmazonTransaction[];
  updatedProducts: ProductCostRecord[];
} {
  const currentTransactions = getStoredTransactions();
  const currentProducts = getStoredProducts();

  // 1. Index all existing transactions by all known signatures
  const existingSignatures = new Set<string>();
  for (const existing of currentTransactions) {
    for (const sig of getTransactionSignatures(existing)) {
      existingSignatures.add(sig);
    }
  }

  // 2. Prepare product cost map for enriching new transactions
  const productCostMap = new Map<string, number>();
  for (const p of currentProducts) {
    if (p.unitPurchaseCost > 0) {
      productCostMap.set(p.sku.toLowerCase(), p.unitPurchaseCost);
    }
  }

  // 3. Separate genuinely new transactions from duplicates (also deduplicating within batch)
  const newTransactionsToAdd: AmazonTransaction[] = [];
  const seenBatchSignatures = new Set<string>();
  let duplicateCount = 0;

  for (const incoming of incomingTransactions) {
    const incomingSigs = getTransactionSignatures(incoming);

    const isExistingInDb = incomingSigs.some((s) => existingSignatures.has(s));
    const isDuplicateInBatch = incomingSigs.some((s) => seenBatchSignatures.has(s));

    if (isExistingInDb || isDuplicateInBatch) {
      duplicateCount++;
      continue;
    }

    // Register signature so duplicates within the same file are also skipped
    for (const s of incomingSigs) {
      seenBatchSignatures.add(s);
    }

    // Calculate purchase cost and profit for the new transaction
    const sku = (incoming.sku || '').trim();
    const unitCost = sku ? productCostMap.get(sku.toLowerCase()) : undefined;
    const hasPurchaseCost = unitCost !== undefined && unitCost > 0;
    const totalPurchaseCost =
      hasPurchaseCost && incoming.type === 'Order'
        ? Number((Math.max(0, incoming.quantity) * unitCost).toFixed(2))
        : 0;
    const netProfit = Number((incoming.totalSettlement - totalPurchaseCost).toFixed(2));
    const profitMarginPercent =
      incoming.productSales !== 0
        ? Number(((netProfit / incoming.productSales) * 100).toFixed(2))
        : 0;

    newTransactionsToAdd.push({
      ...incoming,
      unitPurchaseCost: hasPurchaseCost ? unitCost : incoming.unitPurchaseCost,
      totalPurchaseCost: hasPurchaseCost ? totalPurchaseCost : (incoming.totalPurchaseCost || 0),
      hasPurchaseCost: hasPurchaseCost || incoming.hasPurchaseCost,
      netProfit,
      profitMarginPercent,
      isProfitable: netProfit > 0,
    });
  }

  // 4. Register newly discovered SKUs into product catalog (if not already present)
  const updatedProducts = [...currentProducts];
  const existingSkuSet = new Set(updatedProducts.map((p) => p.sku.toLowerCase()));
  for (const s of incomingNewSkus) {
    const cleanSku = s.trim();
    if (cleanSku && !existingSkuSet.has(cleanSku.toLowerCase())) {
      updatedProducts.push({
        sku: cleanSku,
        title: cleanSku,
        category: 'Grocery & FMCG',
        unitPurchaseCost: 0,
        packagingCost: 0,
        supplier: 'New Amazon SKU',
        updatedAt: new Date().toISOString(),
      });
      existingSkuSet.add(cleanSku.toLowerCase());
    }
  }

  // 5. Existing transactions are 100% preserved. Only new transactions are prepended.
  const updatedTransactions = [...newTransactionsToAdd, ...currentTransactions];

  // Save snapshot for safety and save updated data
  if (newTransactionsToAdd.length > 0) {
    saveRecoverySnapshot(
      `Imported ${newTransactionsToAdd.length} new transactions (${duplicateCount} duplicate(s) skipped)`,
      currentTransactions,
      currentProducts
    );
  }

  // Save to persistent storage
  saveStoredProducts(updatedProducts);
  saveStoredTransactions(updatedTransactions);

  // 6. Compute date range from uploaded rows
  let dateRange: { start: string; end: string } | null = null;
  if (incomingTransactions.length > 0) {
    const dates = incomingTransactions
      .map((t) => t.dateTime)
      .filter(Boolean)
      .sort();
    if (dates.length > 0) {
      dateRange = {
        start: dates[0].slice(0, 10),
        end: dates[dates.length - 1].slice(0, 10),
      };
    }
  }

  const summary: ImportSummary = {
    totalUploadedRows: incomingTransactions.length,
    newTransactionsAdded: newTransactionsToAdd.length,
    duplicateTransactionsSkipped: duplicateCount,
    totalUniqueTransactions: updatedTransactions.length,
    newSkusFound: incomingNewSkus,
    dateRange,
    timestamp: new Date().toISOString(),
    fileName,
  };

  return {
    summary,
    updatedTransactions,
    updatedProducts,
  };
}

export interface RecoverySnapshot {
  id: string;
  timestamp: string;
  label: string;
  transactionsCount: number;
  productsCount: number;
  transactions: AmazonTransaction[];
  products: ProductCostRecord[];
}

export function getRecoverySnapshot(): RecoverySnapshot | null {
  if (cachedRecoverySnapshot !== undefined) {
    return cachedRecoverySnapshot;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RECOVERY);
    if (raw) {
      const parsed = JSON.parse(raw);
      cachedRecoverySnapshot = parsed;
      return parsed;
    }
  } catch (e) {
    console.error('Error reading recovery snapshot', e);
  }
  return null;
}

export function getLastBackupSnapshot(): RecoverySnapshot | null {
  if (cachedLastBackup !== undefined && cachedLastBackup !== null) {
    return cachedLastBackup;
  }
  try {
    // 1. Try active undo snapshot
    const active = getRecoverySnapshot();
    if (active) return active;

    // 2. Try legacy persistent last backup in localStorage if still present
    const rawLast = localStorage.getItem(STORAGE_KEY_LAST_BACKUP);
    if (rawLast) {
      const parsed = JSON.parse(rawLast);
      cachedLastBackup = parsed;
      return parsed;
    }

    // 3. Try latest from history
    const history = getBackupHistory();
    if (history.length > 0) return history[0];
  } catch (e) {
    console.error('Error reading last backup snapshot', e);
  }
  return null;
}

export function getBackupHistory(): RecoverySnapshot[] {
  if (cachedBackupHistory !== null) {
    return cachedBackupHistory;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BACKUP_HISTORY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedBackupHistory = parsed;
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error reading backup history', e);
  }
  return [];
}

export function getSampleFallbackSnapshot(): RecoverySnapshot {
  const sampleTxs = generateSampleTransactions();
  return {
    id: 'snap-sample-dataset',
    timestamp: new Date().toISOString(),
    label: 'Standard Amazon.sa FMCG Dataset (23 Sample Orders)',
    transactionsCount: sampleTxs.length,
    productsCount: SAMPLE_PRODUCTS.length,
    transactions: sampleTxs,
    products: SAMPLE_PRODUCTS,
  };
}

export function saveRecoverySnapshot(
  label: string,
  txs?: AmazonTransaction[],
  prods?: ProductCostRecord[]
): RecoverySnapshot {
  const transactions = txs ?? getStoredTransactions();
  const products = prods ?? getStoredProducts();
  const snapshot: RecoverySnapshot = {
    id: `snap-${Date.now()}`,
    timestamp: new Date().toISOString(),
    label,
    transactionsCount: transactions.length,
    productsCount: products.length,
    transactions,
    products,
  };

  // Update in-memory caches immediately
  cachedRecoverySnapshot = snapshot;
  cachedLastBackup = snapshot;
  const currentHistory = getBackupHistory();
  const updatedHistory = [snapshot, ...currentHistory.filter((s) => s.id !== snapshot.id)].slice(0, 5);
  cachedBackupHistory = updatedHistory;

  // Persist snapshots in IndexedDB (high capacity, never throws localStorage QuotaExceededError)
  void idbSet(STORAGE_KEY_RECOVERY, snapshot);
  void idbSet(STORAGE_KEY_LAST_BACKUP, snapshot);
  void idbSet(STORAGE_KEY_BACKUP_HISTORY, updatedHistory);

  // Remove oversized backup history / duplicate backup keys from localStorage so active data never runs out of quota
  try {
    localStorage.removeItem(STORAGE_KEY_BACKUP_HISTORY);
    localStorage.removeItem(STORAGE_KEY_LAST_BACKUP);
  } catch {
    // Ignore
  }

  // Only mirror active undo toast snapshot to localStorage if compact (< 500 KB)
  try {
    const serialized = JSON.stringify(snapshot);
    if (serialized.length < 500_000) {
      localStorage.setItem(STORAGE_KEY_RECOVERY, serialized);
    } else {
      localStorage.removeItem(STORAGE_KEY_RECOVERY);
    }
  } catch {
    // Safely rely on IndexedDB + memory cache if localStorage is full
    try {
      localStorage.removeItem(STORAGE_KEY_RECOVERY);
    } catch {
      // Ignore
    }
  }

  return snapshot;
}

export function clearRecoverySnapshot(): void {
  // Clear only the active undo toast notification, keeping persistent last backup intact
  cachedRecoverySnapshot = null;
  void idbDelete(STORAGE_KEY_RECOVERY);
  try {
    localStorage.removeItem(STORAGE_KEY_RECOVERY);
  } catch {
    // Ignore
  }
}

/**
 * Hydrates in-memory caches and migrates any legacy bloated localStorage backups into IndexedDB
 * on app startup so large datasets and backup history persist reliably without QuotaExceededError.
 */
export async function hydrateStorageFromIndexedDB(): Promise<{
  transactions?: AmazonTransaction[];
  products?: ProductCostRecord[];
  recoverySnapshot?: RecoverySnapshot | null;
  lastBackup?: RecoverySnapshot | null;
}> {
  const result: {
    transactions?: AmazonTransaction[];
    products?: ProductCostRecord[];
    recoverySnapshot?: RecoverySnapshot | null;
    lastBackup?: RecoverySnapshot | null;
  } = {};

  try {
    // 1. Migrate legacy localStorage backup history / last backup to IndexedDB & free localStorage space
    const legacyHistoryRaw = localStorage.getItem(STORAGE_KEY_BACKUP_HISTORY);
    const idbHistory = await idbGet<RecoverySnapshot[]>(STORAGE_KEY_BACKUP_HISTORY);
    if (idbHistory && Array.isArray(idbHistory)) {
      cachedBackupHistory = idbHistory;
    } else if (legacyHistoryRaw) {
      try {
        const parsed = JSON.parse(legacyHistoryRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          cachedBackupHistory = parsed.slice(0, 5);
          await idbSet(STORAGE_KEY_BACKUP_HISTORY, cachedBackupHistory);
        }
      } catch {
        // Ignore corrupt legacy JSON
      }
    }
    if (legacyHistoryRaw !== null) {
      localStorage.removeItem(STORAGE_KEY_BACKUP_HISTORY);
    }

    const legacyLastRaw = localStorage.getItem(STORAGE_KEY_LAST_BACKUP);
    const idbLast = await idbGet<RecoverySnapshot>(STORAGE_KEY_LAST_BACKUP);
    if (idbLast) {
      cachedLastBackup = idbLast;
      result.lastBackup = idbLast;
    } else if (legacyLastRaw) {
      try {
        const parsed = JSON.parse(legacyLastRaw);
        cachedLastBackup = parsed;
        result.lastBackup = parsed;
        await idbSet(STORAGE_KEY_LAST_BACKUP, parsed);
      } catch {
        // Ignore
      }
    }
    if (legacyLastRaw !== null) {
      localStorage.removeItem(STORAGE_KEY_LAST_BACKUP);
    }

    const idbRecovery = await idbGet<RecoverySnapshot>(STORAGE_KEY_RECOVERY);
    if (idbRecovery !== undefined) {
      cachedRecoverySnapshot = idbRecovery;
      result.recoverySnapshot = idbRecovery;
    }

    // 2. Hydrate transactions if IndexedDB has newer or larger dataset than localStorage
    const idbTxWrap = await idbGet<{ data: AmazonTransaction[]; savedAt: number }>(STORAGE_KEY_TRANSACTIONS);
    const lsTxSavedAt = Number(localStorage.getItem(STORAGE_KEY_TRANSACTIONS_SAVED_AT) || '0');
    const lsHasTx = localStorage.getItem(STORAGE_KEY_TRANSACTIONS) !== null;

    if (idbTxWrap && Array.isArray(idbTxWrap.data)) {
      if (!lsHasTx || idbTxWrap.savedAt >= lsTxSavedAt) {
        const { normalized } = normalizeTransactionsList(idbTxWrap.data);
        cachedTransactions = normalized;
        result.transactions = normalized;
      }
    }

    // 3. Hydrate products if IndexedDB has newer dataset than localStorage
    const idbProdWrap = await idbGet<{ data: ProductCostRecord[]; savedAt: number }>(STORAGE_KEY_PRODUCTS);
    const lsProdSavedAt = Number(localStorage.getItem(STORAGE_KEY_PRODUCTS_SAVED_AT) || '0');
    const lsHasProd = localStorage.getItem(STORAGE_KEY_PRODUCTS) !== null;

    if (idbProdWrap && Array.isArray(idbProdWrap.data)) {
      if (!lsHasProd || idbProdWrap.savedAt >= lsProdSavedAt) {
        cachedProducts = idbProdWrap.data;
        result.products = idbProdWrap.data;
      }
    }
  } catch (e) {
    console.error('IndexedDB hydration skipped:', e);
  }

  return result;
}

export function restoreSnapshot(snapshot: RecoverySnapshot): {
  restoredTransactions: AmazonTransaction[];
  restoredProducts: ProductCostRecord[];
} {
  saveStoredTransactions(snapshot.transactions);
  saveStoredProducts(snapshot.products);
  clearRecoverySnapshot();
  return {
    restoredTransactions: snapshot.transactions,
    restoredProducts: snapshot.products,
  };
}

export function bulkDeleteTransactions(idsToDelete: string[]): {
  remainingTransactions: AmazonTransaction[];
  deletedSnapshot: RecoverySnapshot;
} {
  const current = getStoredTransactions();
  const idSet = new Set(idsToDelete);
  const toDelete = current.filter((t) => idSet.has(t.id));
  const remaining = current.filter((t) => !idSet.has(t.id));

  const deletedSnapshot = saveRecoverySnapshot(
    `Deleted ${toDelete.length} transaction(s)`,
    current,
    getStoredProducts()
  );

  saveStoredTransactions(remaining);
  return { remainingTransactions: remaining, deletedSnapshot };
}

export function clearAllTransactions(): RecoverySnapshot {
  const currentTxs = getStoredTransactions();
  const currentProducts = getStoredProducts();
  const snapshot = saveRecoverySnapshot(
    `Cleared all ${currentTxs.length} transaction(s)`,
    currentTxs,
    currentProducts
  );
  saveStoredTransactions([]);
  return snapshot;
}

export function bulkDeleteProducts(skusToDelete: string[]): {
  remainingProducts: ProductCostRecord[];
  deletedSnapshot: RecoverySnapshot;
} {
  const currentProds = getStoredProducts();
  const skuSet = new Set(skusToDelete.map((s) => s.toLowerCase()));
  const remaining = currentProds.filter((p) => !skuSet.has(p.sku.toLowerCase()));

  const deletedSnapshot = saveRecoverySnapshot(
    `Deleted ${skusToDelete.length} product cost(s)`,
    getStoredTransactions(),
    currentProds
  );

  saveStoredProducts(remaining);
  return { remainingProducts: remaining, deletedSnapshot };
}

export function clearAllProducts(): RecoverySnapshot {
  const currentTxs = getStoredTransactions();
  const currentProds = getStoredProducts();
  const snapshot = saveRecoverySnapshot(
    `Cleared all ${currentProds.length} product cost(s)`,
    currentTxs,
    currentProds
  );
  saveStoredProducts([]);
  return snapshot;
}

export function clearAllData(): RecoverySnapshot {
  const currentTxs = getStoredTransactions();
  const currentProds = getStoredProducts();
  const snapshot = saveRecoverySnapshot(
    `Wiped entire database (${currentTxs.length} txs, ${currentProds.length} products)`,
    currentTxs,
    currentProds
  );
  saveStoredTransactions([]);
  saveStoredProducts([]);
  return snapshot;
}

// --------------------------------------------------------------------------
// Excel-Style Daily Sales, Purchase & Profit Dashboard Storage
// --------------------------------------------------------------------------
export const STORAGE_KEY_EXCEL_DAILY = 'amz_sa_excel_daily_entries_v1';

export const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

export function formatToExcelDate(dateStr: string): string {
  if (!dateStr) return '';
  if (/^\d{1,2}-[A-Za-z]{3}$/.test(dateStr)) return dateStr;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = d.getDate();
  const month = MONTH_NAMES_SHORT[d.getMonth()] || 'Jan';
  return `${day}-${month}`;
}

export function generateDatesForYear(year: number = 2026): DailyExcelEntry[] {
  const entries: DailyExcelEntry[] = [];
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  
  for (let cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    const isoDate = `${yyyy}-${mm}-${dd}`;
    const day = cur.getDate();
    const month = MONTH_NAMES_SHORT[cur.getMonth()];
    entries.push({
      id: `day-${isoDate}`,
      date: isoDate,
      displayDate: `${day}-${month}`,
      grossSale: 0,
      sale: 0,
      purchase: 0,
      netSettlement: 0,
      amazonFees: 0,
      totalAmazonFees: 0,
      netProfit: 0,
    });
  }
  return entries;
}

export const INITIAL_SAMPLE_EXCEL_ENTRIES: DailyExcelEntry[] = [
  {
    id: 'excel-sample-1',
    date: '2026-01-01',
    displayDate: '1-Jan',
    grossSale: 2132.64,
    sale: 2132.64,
    amazonFees: 319.90,
    totalAmazonFees: 319.90,
    netSettlement: 1812.74,
    purchase: 1081.22,
    netProfit: 731.52, // 1812.74 - 1081.22
  },
  {
    id: 'excel-sample-2',
    date: '2026-01-02',
    displayDate: '2-Jan',
    grossSale: 19.56,
    sale: 19.56,
    purchase: 3.00,
    netSettlement: 13.13,
    amazonFees: 6.43,
    totalAmazonFees: 6.43,
    netProfit: 10.13,
  },
  {
    id: 'excel-sample-3',
    date: '2026-01-03',
    displayDate: '3-Jan',
    grossSale: 21.05,
    sale: 21.05,
    purchase: 0.00,
    netSettlement: 14.09,
    amazonFees: 6.96,
    totalAmazonFees: 6.96,
    netProfit: 14.09,
  },
  {
    id: 'excel-sample-4',
    date: '2026-01-04',
    displayDate: '4-Jan',
    grossSale: 54.20,
    sale: 54.20,
    purchase: 16.50,
    netSettlement: 39.57,
    amazonFees: 14.63,
    totalAmazonFees: 14.63,
    netProfit: 23.07,
  },
  {
    id: 'excel-sample-5',
    date: '2026-01-05',
    displayDate: '5-Jan',
    grossSale: 102.40,
    sale: 102.40,
    purchase: 28.00,
    netSettlement: 74.34,
    amazonFees: 28.06,
    totalAmazonFees: 28.06,
    netProfit: 46.34,
  },
  {
    id: 'excel-sample-6',
    date: '2026-01-06',
    displayDate: '6-Jan',
    grossSale: 48.75,
    sale: 48.75,
    purchase: 15.00,
    netSettlement: 35.64,
    amazonFees: 13.11,
    totalAmazonFees: 13.11,
    netProfit: 20.64,
  },
  {
    id: 'excel-sample-7',
    date: '2026-01-07',
    displayDate: '7-Jan',
    grossSale: 82.30,
    sale: 82.30,
    purchase: 22.40,
    netSettlement: 60.55,
    amazonFees: 21.75,
    totalAmazonFees: 21.75,
    netProfit: 38.15,
  },
  {
    id: 'excel-sample-8',
    date: '2026-01-08',
    displayDate: '8-Jan',
    grossSale: 65.00,
    sale: 65.00,
    purchase: 0.00,
    netSettlement: 47.45,
    amazonFees: 17.55,
    totalAmazonFees: 17.55,
    netProfit: 47.45,
  },
  {
    id: 'excel-sample-9',
    date: '2026-01-09',
    displayDate: '9-Jan',
    grossSale: 145.90,
    sale: 145.90,
    purchase: 41.20,
    netSettlement: 94.76,
    amazonFees: 36.14,
    totalAmazonFees: 36.14,
    netProfit: 53.56,
  },
  {
    id: 'excel-sample-10',
    date: '2026-01-10',
    displayDate: '10-Jan',
    grossSale: 92.15,
    sale: 92.15,
    purchase: 26.00,
    netSettlement: 67.83,
    amazonFees: 24.32,
    totalAmazonFees: 24.32,
    netProfit: 41.83,
  },
  {
    id: 'excel-sample-11',
    date: '2026-01-11',
    displayDate: '11-Jan',
    grossSale: 38.50,
    sale: 38.50,
    purchase: 11.00,
    netSettlement: 27.92,
    amazonFees: 10.58,
    totalAmazonFees: 10.58,
    netProfit: 16.92,
  },
  {
    id: 'excel-sample-12',
    date: '2026-01-12',
    displayDate: '12-Jan',
    grossSale: 76.80,
    sale: 76.80,
    purchase: 19.50,
    netSettlement: 56.38,
    amazonFees: 20.42,
    totalAmazonFees: 20.42,
    netProfit: 36.88,
  },
];

export function normalizeExcelDailyEntry(raw: any): DailyExcelEntry {
  // If it's one of the initial sample rows, merge default values if fees were 0
  const sampleMatch = INITIAL_SAMPLE_EXCEL_ENTRIES.find((s) => s.id === raw.id || s.date === raw.date);

  const grossSale = Number(raw.grossSale ?? raw.sale ?? sampleMatch?.grossSale ?? 0);
  const purchase = Number(raw.purchase ?? sampleMatch?.purchase ?? 0);
  
  let amazonFees = Number(raw.amazonFees ?? raw.totalAmazonFees ?? (raw.grossSale ? 0 : sampleMatch?.amazonFees) ?? 0);
  let netSettlement = Number(raw.netSettlement ?? (raw.grossSale ? 0 : sampleMatch?.netSettlement) ?? 0);

  // If fees was 0 in raw, check sampleMatch
  if (amazonFees === 0 && sampleMatch && sampleMatch.amazonFees > 0) {
    amazonFees = sampleMatch.amazonFees;
  }

  // If fees is still 0, but netSettlement is less than grossSale on a positive sale day, calculate the deducted fees
  if (amazonFees === 0 && grossSale > 0 && netSettlement > 0 && netSettlement < grossSale) {
    amazonFees = Number((grossSale - netSettlement).toFixed(2));
  }

  if (isNaN(netSettlement) || netSettlement === 0) {
    if (grossSale > 0 && amazonFees > 0) {
      netSettlement = Number((grossSale - amazonFees).toFixed(2));
    } else if (sampleMatch && sampleMatch.netSettlement > 0) {
      netSettlement = sampleMatch.netSettlement;
    } else if (grossSale > 0) {
      netSettlement = grossSale;
    }
  }

  const isFeeMissing = raw.isFeeMissing ?? (grossSale > 0 && amazonFees === 0);
  // NET PROFIT = NET SETTLEMENT - PURCHASE
  const netProfit = Number((netSettlement - purchase).toFixed(2));

  return {
    id: raw.id || `entry-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    date: raw.date || '2026-01-01',
    displayDate: raw.displayDate || formatToExcelDate(raw.date || '2026-01-01'),
    grossSale,
    sale: grossSale,
    purchase,
    netSettlement,
    amazonFees,
    totalAmazonFees: amazonFees,
    netProfit,
    isFeeMissing,
    notes: raw.notes || '',
  };
}

export function getStoredExcelDailyEntries(): DailyExcelEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXCEL_DAILY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeExcelDailyEntry);
      }
    }
  } catch (e) {
    console.error('Error loading excel daily entries from localStorage:', e);
  }
  return INITIAL_SAMPLE_EXCEL_ENTRIES;
}

export function saveStoredExcelDailyEntries(entries: DailyExcelEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_EXCEL_DAILY, JSON.stringify(entries));
  } catch (e) {
    console.error('Error saving excel daily entries to localStorage:', e);
  }
}

/**
 * Aggregates Amazon transactions by date with exact Amazon fees, settlement, and purchase COGS.
 * Intelligently captures fees and marks days where fee data is truly missing.
 */
export function syncDailyEntriesFromTransactions(transactions: AmazonTransaction[]): DailyExcelEntry[] {
  interface DayAccumulator {
    displayDate: string;
    grossSale: number;
    amazonFees: number;
    actualSettlement: number;
    purchase: number;
  }

  const map = new Map<string, DayAccumulator>();

  transactions.forEach((tx) => {
    if (!tx.dateTime) return;
    const d = new Date(tx.dateTime);
    if (isNaN(d.getTime())) return;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const isoDate = `${yyyy}-${mm}-${dd}`;
    const displayDate = `${d.getDate()}-${MONTH_NAMES_SHORT[d.getMonth()]}`;

    const existing = map.get(isoDate) || {
      displayDate,
      grossSale: 0,
      amazonFees: 0,
      actualSettlement: 0,
      purchase: 0,
    };

    // 1. Gross Sale (positive sales from customer orders)
    if (tx.type === 'Order') {
      existing.grossSale += (tx.productSales || 0);
    } else if (tx.productSales > 0) {
      existing.grossSale += tx.productSales;
    }

    // 2. Real Amazon Fees directly from report
    let fees = Math.abs(tx.sellingFees || 0) + Math.abs(tx.fbaFees || 0) + Math.abs((tx.otherTransactionFees || 0) + (tx.other || 0));
    // If explicit fee columns are 0, check if totalSettlement was lower than productSales on an order
    if (fees === 0 && tx.productSales > 0 && tx.totalSettlement > 0 && tx.totalSettlement < tx.productSales) {
      fees = Math.abs(Number((tx.productSales - tx.totalSettlement).toFixed(2)));
    }
    existing.amazonFees += fees;

    // 3. Real Amazon Net Settlement directly from report
    existing.actualSettlement += (tx.totalSettlement || 0);

    // 4. Real Product Purchase Cost (COGS)
    existing.purchase += (tx.totalPurchaseCost || 0);

    map.set(isoDate, existing);
  });

  const sortedDates = Array.from(map.keys()).sort();
  if (sortedDates.length === 0) return [];

  return sortedDates.map((dateStr) => {
    const val = map.get(dateStr)!;
    const grossSale = Number(val.grossSale.toFixed(2));
    let amazonFees = Number(val.amazonFees.toFixed(2));
    let netSettlement = Number(val.actualSettlement.toFixed(2));
    const purchase = Number(val.purchase.toFixed(2));

    // If fees was 0, but netSettlement < grossSale, deduce the fee
    if (amazonFees === 0 && grossSale > 0 && netSettlement > 0 && netSettlement < grossSale) {
      amazonFees = Number((grossSale - netSettlement).toFixed(2));
    }

    // If netSettlement is 0 but we have sales and fees
    if (netSettlement === 0 && grossSale > 0) {
      netSettlement = amazonFees > 0 ? Number((grossSale - amazonFees).toFixed(2)) : grossSale;
    }

    const isFeeMissing = grossSale > 0 && amazonFees === 0;

    // NET PROFIT = NET SETTLEMENT - PURCHASE
    const netProfit = Number((netSettlement - purchase).toFixed(2));

    return {
      id: `amz-sync-${dateStr}`,
      date: dateStr,
      displayDate: val.displayDate,
      grossSale,
      sale: grossSale,
      purchase,
      netSettlement,
      amazonFees,
      totalAmazonFees: amazonFees,
      netProfit,
      isFeeMissing,
    };
  });
}

// --------------------------------------------------------------------------
// Amazon Product Thumbnail Image Cache (SKU -> { imageUrl, asin })
// --------------------------------------------------------------------------
const STORAGE_KEY_PRODUCT_IMAGES = 'amz_sa_product_images_v2';
try {
  localStorage.removeItem('amz_sa_product_images_v1');
} catch {
  // Ignore
}

export interface CachedProductImageInfo {
  imageUrl: string;
  asin?: string | null;
}

export function getStoredProductImageMap(): Record<string, CachedProductImageInfo> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRODUCT_IMAGES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

export function saveStoredProductImages(updates: Record<string, CachedProductImageInfo>): void {
  if (!updates || Object.keys(updates).length === 0) return;
  try {
    const existing = getStoredProductImageMap();
    const merged = { ...existing, ...updates };
    void idbSet(STORAGE_KEY_PRODUCT_IMAGES, merged);
    const serialized = JSON.stringify(merged);
    if (serialized.length < 450_000) {
      localStorage.setItem(STORAGE_KEY_PRODUCT_IMAGES, serialized);
    }
  } catch {
    // Ignore quota errors; IndexedDB retains full image cache
  }
}

export async function loadProductImagesFromIdb(): Promise<Record<string, CachedProductImageInfo>> {
  const local = getStoredProductImageMap();
  const idb = await idbGet<Record<string, CachedProductImageInfo>>(STORAGE_KEY_PRODUCT_IMAGES);
  if (idb && typeof idb === 'object') {
    return { ...local, ...idb };
  }
  return local;
}

