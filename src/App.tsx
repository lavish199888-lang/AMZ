import { useState, useMemo, useEffect } from 'react';
import {
  AmazonTransaction,
  ProductCostRecord,
  DateFilterPreset,
  ImportSummary,
} from './types';
import {
  getStoredTransactions,
  getStoredProducts,
  saveStoredTransactions,
  saveStoredProducts,
  updateProductDefaultCost,
  updateSingleTransactionCost,
  assignCostToMissingTransactions,
  clearAllData,
  clearAllTransactions,
  clearAllProducts,
  bulkDeleteTransactions,
  bulkDeleteProducts,
  getRecoverySnapshot,
  clearRecoverySnapshot,
  getLastBackupSnapshot,
  getSampleFallbackSnapshot,
  RecoverySnapshot,
  importTransactionsWithDeduplication,
  hydrateStorageFromIndexedDB,
} from './services/storage';
import {
  calculateMetrics,
  groupDailyFinancials,
  groupMonthlyFinancials,
  calculateSkuProfitability,
  filterTransactionsByDate,
} from './services/calculations';
import { Header, NavTab } from './components/Header';
import { DashboardView } from './components/Dashboard/DashboardView';
import { TransactionsView } from './components/Transactions/TransactionsView';
import { ProductsView } from './components/Products/ProductsView';
import { ImportView } from './components/Import/ImportView';
import { ReportsView } from './components/Reports/ReportsView';
import { TransactionDetailModal } from './components/Transactions/TransactionDetailModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { RestoreToast } from './components/Common/RestoreToast';
import { RestoreModal } from './components/Common/RestoreModal';

export default function App() {
  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    try {
      const saved = localStorage.getItem('amazon_sa_active_tab');
      if (saved && ['dashboard', 'transactions', 'products', 'import', 'reports'].includes(saved)) {
        return saved as NavTab;
      }
    } catch {}
    return 'dashboard';
  });

  const handleSelectTab = (tab: NavTab) => {
    setCurrentTab(tab);
    try {
      localStorage.setItem('amazon_sa_active_tab', tab);
    } catch {}
  };

  const [transactions, setTransactions] = useState<AmazonTransaction[]>(() => getStoredTransactions());
  const [products, setProducts] = useState<ProductCostRecord[]>(() => getStoredProducts());
  const [recoverySnapshot, setRecoverySnapshot] = useState<RecoverySnapshot | null>(() => getRecoverySnapshot());
  const [lastBackup, setLastBackup] = useState<RecoverySnapshot | null>(() => getLastBackupSnapshot());
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [restoreSuccessNotice, setRestoreSuccessNotice] = useState<string | null>(null);

  // Hydrate large datasets and backup history from IndexedDB on mount
  useEffect(() => {
    let active = true;
    hydrateStorageFromIndexedDB().then((hydrated) => {
      if (!active) return;
      if (hydrated.transactions) {
        setTransactions(hydrated.transactions);
      }
      if (hydrated.products) {
        setProducts(hydrated.products);
      }
      if (hydrated.recoverySnapshot !== undefined) {
        setRecoverySnapshot(hydrated.recoverySnapshot);
      }
      if (hydrated.lastBackup !== undefined) {
        setLastBackup(hydrated.lastBackup);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Filters for dashboard
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Modals
  const [selectedTransaction, setSelectedTransaction] = useState<AmazonTransaction | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Synchronize product costs on transactions
  const productCostMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      if (p.unitPurchaseCost > 0) {
        map[p.sku.toLowerCase()] = p.unitPurchaseCost;
      }
    }
    return map;
  }, [products]);

  // Filtered transactions for the selected dashboard date preset
  const dashboardTransactions = useMemo(() => {
    return filterTransactionsByDate(transactions, datePreset, customStartDate, customEndDate);
  }, [transactions, datePreset, customStartDate, customEndDate]);

  // Metrics for dashboard
  const metrics = useMemo(() => {
    return calculateMetrics(dashboardTransactions);
  }, [dashboardTransactions]);

  // Daily & Monthly aggregations
  const dailyData = useMemo(() => {
    return groupDailyFinancials(dashboardTransactions);
  }, [dashboardTransactions]);

  const monthlyData = useMemo(() => {
    return groupMonthlyFinancials(dashboardTransactions);
  }, [dashboardTransactions]);

  // SKU matrix stats
  const skuStats = useMemo(() => {
    return calculateSkuProfitability(dashboardTransactions, productCostMap);
  }, [dashboardTransactions, productCostMap]);

  // 1. Manual Price Update in Product Costs Catalog:
  // Updates the product catalog default price for future transactions/imports only.
  // Existing / old transactions remain 100% frozen and untouched!
  const handleSaveProductCatalogCost = (
    sku: string,
    cost: number,
    title?: string,
    category?: string,
    packagingCost?: number,
    supplier?: string
  ) => {
    const { updatedProducts } = updateProductDefaultCost(
      sku,
      cost,
      title,
      category,
      packagingCost,
      supplier
    );
    setProducts([...updatedProducts]);
  };

  // 2. Transaction Detail Ledger Save:
  // Saves purchase price permanently to THIS specific transaction,
  // sets it as the future default for this SKU, and leaves other past transactions untouched.
  const handleUpdateSingleTransactionCost = (
    transactionId: string,
    sku: string,
    cost: number,
    title?: string
  ) => {
    const { updatedProducts, updatedTransactions, updatedTransaction } = updateSingleTransactionCost(
      transactionId,
      sku,
      cost,
      title
    );
    setProducts([...updatedProducts]);
    setTransactions([...updatedTransactions]);
    if (updatedTransaction) {
      setSelectedTransaction(updatedTransaction);
    }
  };

  // 3. Missing Cost Alert:
  // Assigns initial cost to transactions that currently have NO cost recorded (!hasPurchaseCost).
  // Saves the future default. Existing transactions that already have a saved price are NOT changed.
  const handleAssignMissingCost = (sku: string, cost: number, title?: string) => {
    const { updatedProducts, updatedTransactions } = assignCostToMissingTransactions(sku, cost, title);
    setProducts([...updatedProducts]);
    setTransactions([...updatedTransactions]);
  };

  const handleCommitImport = (
    incomingTxs: AmazonTransaction[],
    newSkus: string[],
    fileName?: string
  ): ImportSummary => {
    const { summary, updatedTransactions, updatedProducts } = importTransactionsWithDeduplication(
      incomingTxs,
      newSkus,
      fileName
    );
    setProducts([...updatedProducts]);
    setTransactions([...updatedTransactions]);
    return summary;
  };

  // Bulk Deletion & Snapshot Recovery Handlers
  const handleBulkDeleteTransactions = (ids: string[]) => {
    const { remainingTransactions, deletedSnapshot } = bulkDeleteTransactions(ids);
    setTransactions(remainingTransactions);
    setRecoverySnapshot(deletedSnapshot);
    setLastBackup(deletedSnapshot);
    if (selectedTransaction && ids.includes(selectedTransaction.id)) {
      setSelectedTransaction(null);
    }
  };

  const handleClearAllTransactions = () => {
    const snapshot = clearAllTransactions();
    setTransactions([]);
    setRecoverySnapshot(snapshot);
    setLastBackup(snapshot);
    setSelectedTransaction(null);
  };

  const handleBulkDeleteProducts = (skus: string[]) => {
    const { remainingProducts, deletedSnapshot } = bulkDeleteProducts(skus);
    setProducts(remainingProducts);
    setRecoverySnapshot(deletedSnapshot);
    setLastBackup(deletedSnapshot);
  };

  const handleClearAllProducts = () => {
    const snapshot = clearAllProducts();
    setProducts([]);
    setRecoverySnapshot(snapshot);
    setLastBackup(snapshot);
  };

  const handleClearAllData = () => {
    const snapshot = clearAllData();
    setTransactions([]);
    setProducts([]);
    setRecoverySnapshot(snapshot);
    setLastBackup(snapshot);
    setSelectedTransaction(null);
  };

  const handleRestoreSnapshot = (snapshotToRestore?: RecoverySnapshot) => {
    const target =
      snapshotToRestore ||
      recoverySnapshot ||
      lastBackup ||
      getLastBackupSnapshot() ||
      getSampleFallbackSnapshot();

    if (!target) return;
    saveStoredTransactions(target.transactions);
    saveStoredProducts(target.products);
    setTransactions([...target.transactions]);
    setProducts([...target.products]);
    clearRecoverySnapshot();
    setRecoverySnapshot(null);
    setLastBackup(target);
    setRestoreSuccessNotice(
      `Last backup restored successfully! (${target.transactionsCount} orders, ${target.productsCount} products recovered)`
    );
    setTimeout(() => {
      setRestoreSuccessNotice(null);
    }, 4500);
  };

  const handleImportBackup = (data: { transactions: AmazonTransaction[]; products: ProductCostRecord[] }) => {
    saveStoredProducts(data.products);
    saveStoredTransactions(data.transactions);
    setProducts(data.products);
    setTransactions(data.transactions);
    clearRecoverySnapshot();
    setRecoverySnapshot(null);
    setRestoreSuccessNotice(
      `Backup imported successfully! (${data.transactions.length} orders, ${data.products.length} products loaded)`
    );
    setTimeout(() => {
      setRestoreSuccessNotice(null);
    }, 4500);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      {/* Strict Top Bar Contract Header */}
      <Header
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenRestoreModal={() => setIsRestoreModalOpen(true)}
        hasPendingRestore={!!recoverySnapshot}
      />

      {/* Floating Success Notice */}
      {restoreSuccessNotice && (
        <div className="fixed top-20 right-6 z-50 bg-emerald-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-emerald-700 flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
          <span className="text-xs font-semibold">{restoreSuccessNotice}</span>
          <button
            onClick={() => setRestoreSuccessNotice(null)}
            className="text-emerald-300 hover:text-white text-base leading-none p-1 cursor-pointer ml-2"
          >
            &times;
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {currentTab === 'dashboard' && (
          <DashboardView
            metrics={metrics}
            dailyData={dailyData}
            monthlyData={monthlyData}
            skuStats={skuStats}
            transactions={dashboardTransactions}
            products={products}
            datePreset={datePreset}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            onSelectDatePreset={setDatePreset}
            onChangeCustomDates={(s, e) => {
              setCustomStartDate(s);
              setCustomEndDate(e);
            }}
            onSaveProductCost={handleAssignMissingCost}
            onSelectTransaction={setSelectedTransaction}
            onNavigateToTab={handleSelectTab}
          />
        )}

        {currentTab === 'transactions' && (
          <TransactionsView
            transactions={transactions}
            onSelectTransaction={setSelectedTransaction}
            onUpdateCost={handleSaveProductCatalogCost}
            onBulkDeleteTransactions={handleBulkDeleteTransactions}
            onClearAllTransactions={handleClearAllTransactions}
            hasRecoverySnapshot={!!recoverySnapshot}
            onRestoreLastSnapshot={() => setIsRestoreModalOpen(true)}
          />
        )}

        {currentTab === 'products' && (
          <ProductsView
            products={products}
            transactions={transactions}
            onSaveCost={handleSaveProductCatalogCost}
            onBulkDeleteProducts={handleBulkDeleteProducts}
            onClearAllProducts={handleClearAllProducts}
            hasRecoverySnapshot={!!recoverySnapshot}
            onRestoreLastSnapshot={() => setIsRestoreModalOpen(true)}
          />
        )}

        {currentTab === 'import' && (
          <ImportView
            products={products}
            existingTransactions={transactions}
            onCommitImport={handleCommitImport}
            onNavigateToTab={handleSelectTab}
          />
        )}

        {currentTab === 'reports' && (
          <ReportsView
            skuStats={skuStats}
            transactions={transactions}
            products={products}
          />
        )}
      </main>

      {/* Transaction Detail Ledger Modal */}
      {selectedTransaction && (
        <TransactionDetailModal
          transaction={selectedTransaction}
          onClose={() => setSelectedTransaction(null)}
          onUpdateCost={handleSaveProductCatalogCost}
          onUpdateTransactionCost={handleUpdateSingleTransactionCost}
        />
      )}

      {/* Settings & Backup Modal */}
      {isSettingsOpen && (
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          onClearAllData={handleClearAllData}
          onClearAllTransactions={handleClearAllTransactions}
          onClearAllProducts={handleClearAllProducts}
          onRestoreSnapshot={() => handleRestoreSnapshot()}
          snapshot={recoverySnapshot || lastBackup}
          totalTransactionsCount={transactions.length}
          totalProductsCount={products.length}
          onImportBackup={handleImportBackup}
        />
      )}

      {/* Dedicated Restore Last Backup Modal */}
      <RestoreModal
        isOpen={isRestoreModalOpen}
        onClose={() => setIsRestoreModalOpen(false)}
        lastSnapshot={recoverySnapshot || lastBackup}
        onRestore={handleRestoreSnapshot}
        currentTransactionsCount={transactions.length}
        currentProductsCount={products.length}
      />

      {/* Floating Restore Toast */}
      <RestoreToast
        snapshot={recoverySnapshot}
        onRestore={() => handleRestoreSnapshot()}
        onDismiss={() => {
          clearRecoverySnapshot();
          setRecoverySnapshot(null);
        }}
      />
    </div>
  );
}
