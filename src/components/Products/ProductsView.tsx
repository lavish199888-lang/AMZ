import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ProductCostRecord, AmazonTransaction } from '../../types';
import { formatSAR } from '../../services/calculations';
import {
  getStoredProductImageMap,
  saveStoredProductImages,
  loadProductImagesFromIdb,
  CachedProductImageInfo,
} from '../../services/storage';
import { ConfirmModal } from '../Common/ConfirmModal';
import { useExcelCellSelection } from '../../hooks/useExcelCellSelection';
import { ExcelSelectionStatusBar } from '../Common/ExcelSelectionStatusBar';

interface ProductsViewProps {
  products: ProductCostRecord[];
  transactions: AmazonTransaction[];
  onSaveCost: (
    sku: string,
    cost: number,
    title?: string,
    category?: string,
    packagingCost?: number,
    supplier?: string
  ) => void;
  onBulkDeleteProducts: (skus: string[]) => void;
  onClearAllProducts: () => void;
  hasRecoverySnapshot: boolean;
  onRestoreLastSnapshot: () => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  transactions,
  onSaveCost,
  onBulkDeleteProducts,
  onClearAllProducts,
  hasRecoverySnapshot,
  onRestoreLastSnapshot,
}) => {
  const [search, setSearch] = useState('');
  const [filterMissing, setFilterMissing] = useState(false);
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [inlinePrice, setInlinePrice] = useState<string>('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Selected SKUs for bulk operations
  const [selectedSkus, setSelectedSkus] = useState<Set<string>>(new Set());

  // New product form state
  const [newSku, setNewSku] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Dairy & Chilled');
  const [newCost, setNewCost] = useState('');
  const [newSupplier, setNewSupplier] = useState('');

  // Amazon product image cache & lookup state
  const [productImages, setProductImages] = useState<Record<string, CachedProductImageInfo>>(() =>
    getStoredProductImageMap()
  );
  const [loadingImageSkus, setLoadingImageSkus] = useState<Set<string>>(new Set());
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(new Set());
  const [previewImageItem, setPreviewImageItem] = useState<{
    sku: string;
    title: string;
    imageUrl: string;
    asin?: string | null;
  } | null>(null);
  const attemptedSkusRef = useRef<Set<string>>(new Set());

  // Calculate live sales and volume per SKU from transactions
  const skuMetrics = useMemo(() => {
    const stats: Record<
      string,
      { unitsSold: number; totalSales: number; totalSettlement: number; orderCount: number }
    > = {};

    for (const t of transactions) {
      if (!t.sku) continue;
      const k = t.sku.toLowerCase();
      if (!stats[k]) {
        stats[k] = { unitsSold: 0, totalSales: 0, totalSettlement: 0, orderCount: 0 };
      }
      if (t.type === 'Order') {
        stats[k].unitsSold += Math.max(0, t.quantity);
        stats[k].orderCount += 1;
      }
      stats[k].totalSales += t.productSales || 0;
      stats[k].totalSettlement += t.totalSettlement || 0;
    }

    return stats;
  }, [transactions]);

  // Combined product list (including SKUs that exist in transactions but not yet in products catalog)
  const allProductItems = useMemo(() => {
    const map = new Map<string, ProductCostRecord>();

    for (const p of products) {
      map.set(p.sku.toLowerCase(), p);
    }

    for (const t of transactions) {
      if (!t.sku) continue;
      const key = t.sku.toLowerCase();
      const existing = map.get(key);
      const txTitle = (t.description || '').trim();
      const hasRealTxTitle = txTitle && txTitle.toLowerCase() !== key;

      if (!existing) {
        map.set(key, {
          sku: t.sku,
          title: txTitle || t.sku,
          category: 'Grocery & FMCG',
          unitPurchaseCost: 0,
          updatedAt: t.dateTime,
        });
      } else if (
        hasRealTxTitle &&
        (!existing.title || existing.title.trim().toLowerCase() === key)
      ) {
        map.set(key, {
          ...existing,
          title: txTitle,
        });
      }
    }

    let list = Array.from(map.values());

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.sku.toLowerCase().includes(q) ||
          p.title.toLowerCase().includes(q) ||
          (p.category && p.category.toLowerCase().includes(q))
      );
    }

    if (filterMissing) {
      list = list.filter((p) => !p.unitPurchaseCost || p.unitPurchaseCost <= 0);
    }

    return list;
  }, [products, transactions, search, filterMissing]);

  // Hydrate cached product images from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadProductImagesFromIdb().then((idbMap) => {
      if (!active || !idbMap || Object.keys(idbMap).length === 0) return;
      setProductImages((prev) => ({ ...idbMap, ...prev }));
    });
    return () => {
      active = false;
    };
  }, []);

  // Fetch missing product images from Amazon.sa in smooth batches
  useEffect(() => {
    let cancelled = false;

    const pending = allProductItems.filter((item) => {
      const key = item.sku.toLowerCase();
      const attemptKey = `${key}::${(item.title || '').trim().toLowerCase()}`;
      if (item.imageUrl) return false;
      if (productImages[key]?.imageUrl) return false;
      if (attemptedSkusRef.current.has(attemptKey)) return false;
      return true;
    });

    if (pending.length === 0) return;

    const fetchBatches = async () => {
      const BATCH_SIZE = 4;
      // Fetch up to 80 uncached visible products per view cycle
      const queue = pending.slice(0, 80);

      for (let i = 0; i < queue.length; i += BATCH_SIZE) {
        if (cancelled) return;
        const batch = queue.slice(i, i + BATCH_SIZE);
        const batchKeys = batch.map((b) => b.sku.toLowerCase());
        batch.forEach((b) =>
          attemptedSkusRef.current.add(`${b.sku.toLowerCase()}::${(b.title || '').trim().toLowerCase()}`)
        );

        setLoadingImageSkus((prev) => {
          const next = new Set(prev);
          batchKeys.forEach((k) => next.add(k));
          return next;
        });

        try {
          const res = await fetch('/api/amazon/product-images', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: batch.map((b) => ({
                sku: b.sku,
                asin: b.asin,
                title: b.title,
              })),
            }),
          });

          if (res.ok && !cancelled) {
            const payload = await res.json();
            const imagesObj = payload?.images || {};
            const updates: Record<string, CachedProductImageInfo> = {};

            for (const item of batch) {
              const found = imagesObj[item.sku];
              if (found && found.imageUrl) {
                updates[item.sku.toLowerCase()] = {
                  imageUrl: found.imageUrl,
                  asin: found.asin || item.asin || null,
                };
              }
            }

            if (Object.keys(updates).length > 0) {
              saveStoredProductImages(updates);
              setProductImages((prev) => ({ ...prev, ...updates }));
            }
          }
        } catch {
          // Non-blocking: leave placeholder if network temporarily unavailable
        } finally {
          if (!cancelled) {
            setLoadingImageSkus((prev) => {
              const next = new Set(prev);
              batchKeys.forEach((k) => next.delete(k));
              return next;
            });
          }
        }
      }
    };

    void fetchBatches();

    return () => {
      cancelled = true;
    };
  }, [allProductItems]);

  // Selection helpers
  const handleToggleSelectAll = () => {
    if (selectedSkus.size === allProductItems.length && allProductItems.length > 0) {
      setSelectedSkus(new Set());
    } else {
      setSelectedSkus(new Set(allProductItems.map((p) => p.sku)));
    }
  };

  const handleToggleSelectSku = (sku: string) => {
    const next = new Set(selectedSkus);
    if (next.has(sku)) {
      next.delete(sku);
    } else {
      next.add(sku);
    }
    setSelectedSkus(next);
  };

  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    subMessage?: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Delete',
    onConfirm: () => {},
  });

  const handleDeleteSelected = () => {
    if (selectedSkus.size === 0) return;
    const count = selectedSkus.size;
    setConfirmModalConfig({
      isOpen: true,
      title: `Delete ${count} Selected Product Cost${count > 1 ? 's' : ''}?`,
      message: `Are you sure you want to delete ${count} selected product purchase cost(s)? Transactions referencing these SKUs will revert to unset cost.`,
      subMessage: 'An automatic restore point is created immediately so you can undo anytime.',
      confirmLabel: `Delete ${count} Product${count > 1 ? 's' : ''}`,
      onConfirm: () => {
        onBulkDeleteProducts(Array.from(selectedSkus));
        setSelectedSkus(new Set());
        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const handleClearAll = () => {
    if (products.length === 0) return;
    const count = products.length;
    setConfirmModalConfig({
      isOpen: true,
      title: `Delete All ${count} Product Costs?`,
      message: `Are you sure you want to delete ALL ${count} product costs from your catalog?`,
      subMessage: 'A complete restore snapshot is created automatically before deletion so you can recover your cost catalog with one click.',
      confirmLabel: `Delete All ${count} Costs`,
      onConfirm: () => {
        onClearAllProducts();
        setSelectedSkus(new Set());
        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const handleStartInlineEdit = (item: ProductCostRecord) => {
    setEditingSku(item.sku);
    setInlinePrice(item.unitPurchaseCost > 0 ? String(item.unitPurchaseCost) : '');
  };

  const handleSaveInline = (sku: string, title: string, category: string) => {
    const val = parseFloat(inlinePrice);
    if (!isNaN(val) && val >= 0) {
      onSaveCost(sku, val, title, category);
      setEditingSku(null);
    }
  };

  const handleAddProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSku.trim()) return;
    const costVal = parseFloat(newCost) || 0;
    onSaveCost(newSku.trim().toUpperCase(), costVal, newTitle.trim(), newCategory, 0, newSupplier.trim());
    setIsAddModalOpen(false);
    setNewSku('');
    setNewTitle('');
    setNewCost('');
    setNewSupplier('');
  };

  const handleExportCsv = () => {
    const headers = ['SKU', 'Product Title', 'Category', 'Unit Purchase Cost (SAR)', 'Supplier', 'Units Sold', 'Total Sales (SAR)'];
    const rows = allProductItems.map((p) => {
      const stat = skuMetrics[p.sku.toLowerCase()] || { unitsSold: 0, totalSales: 0 };
      return [
        `"${p.sku}"`,
        `"${p.title.replace(/"/g, '""')}"`,
        `"${p.category || ''}"`,
        p.unitPurchaseCost || 0,
        `"${p.supplier || ''}"`,
        stat.unitsSold,
        Number(stat.totalSales.toFixed(2)),
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `amazon_sa_product_costs_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const isAllSelected = allProductItems.length > 0 && selectedSkus.size === allProductItems.length;

  const excelSelection = useExcelCellSelection();

  // Pre-register all visible cells for instant keyboard selection & calculation
  useEffect(() => {
    excelSelection.clearRegistry();
    allProductItems.forEach((p, index) => {
      const stat = skuMetrics[p.sku.toLowerCase()] || { unitsSold: 0, totalSales: 0 };
      const hasCost = p.unitPurchaseCost > 0;
      excelSelection.registerCell(index, 1, p.sku, p.sku);
      excelSelection.registerCell(index, 2, p.title, p.title);
      excelSelection.registerCell(index, 3, p.category || 'General FMCG', p.category || 'General FMCG');
      excelSelection.registerCell(index, 4, stat.unitsSold, String(stat.unitsSold));
      excelSelection.registerCell(index, 5, stat.totalSales, formatSAR(stat.totalSales));
      excelSelection.registerCell(index, 6, hasCost ? p.unitPurchaseCost : null, hasCost ? formatSAR(p.unitPurchaseCost) : '');
      excelSelection.registerCell(index, 7, null, hasCost ? 'Active' : 'Unset');
    });
  }, [allProductItems, skuMetrics]);

  useEffect(() => {
    excelSelection.clearSelection();
  }, [search, filterMissing]);

  const getCellClass = (rowIndex: number, colIndex: number) => {
    const isCellActive = excelSelection.isCellSelected(rowIndex, colIndex);
    const isLead = excelSelection.isCellLead(rowIndex, colIndex);
    return `transition-colors select-none ${
      isCellActive
        ? isLead
          ? 'bg-blue-200/90 text-blue-950 font-bold ring-2 ring-blue-600 ring-inset shadow-xs'
          : 'bg-blue-100/90 text-blue-950 font-bold ring-1 ring-blue-500 ring-inset shadow-2xs'
        : ''
    }`;
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Product Costs &amp; COGS Catalog</h1>
            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              Future Defaults Safe
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Product Costs mein price update karne se future transactions ke liye default price save hoti hai. Purani transactions ka purchase price aur profit bilkul safe rehta hai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRestoreLastSnapshot && (
            <button
              onClick={onRestoreLastSnapshot}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-xs flex items-center gap-1.5 ${
                hasRecoverySnapshot
                  ? 'text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200'
                  : 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
              }`}
              title="Restore last backup point or recently deleted data"
            >
              <span>↩</span>
              <span>{hasRecoverySnapshot ? 'Restore Deleted Data' : 'Restore Last Backup'}</span>
            </button>
          )}

          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
          >
            Export Cost Sheet
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
          >
            + Add Product Cost
          </button>

          {products.length > 0 && (
            <button
              onClick={handleClearAll}
              className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
              title="Delete all product costs with restore backup"
            >
              Bulk Delete All ({products.length})
            </button>
          )}
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedSkus.size > 0 && (
        <div className="bg-slate-900 text-white p-3 rounded-xl flex items-center justify-between text-xs shadow-lg animate-in fade-in duration-150">
          <div className="flex items-center gap-3">
            <span className="font-semibold">{selectedSkus.size} product(s) selected</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedSkus(new Set())}
              className="px-3 py-1.5 text-slate-300 hover:text-white rounded cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleDeleteSelected}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 font-semibold text-white rounded-lg transition-colors cursor-pointer shadow-xs"
            >
              Delete Selected ({selectedSkus.size})
            </button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <input
            type="text"
            placeholder="Search SKU, Product Title, or Category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-3 pr-8 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
            >
              &times;
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilterMissing((prev) => !prev)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              filterMissing
                ? 'bg-amber-100 text-amber-900 border-amber-300 font-semibold'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {filterMissing ? 'Showing Missing Costs Only' : 'Filter Missing Costs'}
          </button>
          <span className="text-xs text-slate-500 font-mono">
            {allProductItems.length} products
          </span>
        </div>
      </div>

      {/* Product Cost Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium whitespace-nowrap">
                <th className="py-3 px-3 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={handleToggleSelectAll}
                    className="rounded border-slate-300 cursor-pointer"
                    title="Select all products"
                  />
                </th>
                <th className="py-3 px-2.5 w-14 text-center">Image</th>
                <th className="py-3 px-3.5">SKU</th>
                <th className="py-3 px-3.5">Product Title</th>
                <th className="py-3 px-3.5">Category</th>
                <th className="py-3 px-3.5 text-right">Units Sold</th>
                <th className="py-3 px-3.5 text-right">Gross Sales</th>
                <th className="py-3 px-3.5 text-right">Unit Purchase Cost</th>
                <th className="py-3 px-3.5 text-center">Status</th>
                <th className="py-3 px-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allProductItems.map((p, rowIndex) => {
                const stat = skuMetrics[p.sku.toLowerCase()] || { unitsSold: 0, totalSales: 0 };
                const isEditing = editingSku === p.sku;
                const hasCost = p.unitPurchaseCost > 0;
                const isSelected = selectedSkus.has(p.sku);
                const skuKey = p.sku.toLowerCase();
                const cachedImg = productImages[skuKey];
                const resolvedImgUrl = p.imageUrl || cachedImg?.imageUrl || '';
                const resolvedAsin = p.asin || cachedImg?.asin || undefined;
                const isImgValid = !!resolvedImgUrl && !failedImageUrls.has(resolvedImgUrl);
                const isImgLoading = loadingImageSkus.has(skuKey);

                return (
                  <tr
                    key={p.sku}
                    className={`transition-colors ${
                      isSelected ? 'bg-amber-50/60 hover:bg-amber-100/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectSku(p.sku)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                      {isImgValid ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImageItem({
                              sku: p.sku,
                              title: p.title,
                              imageUrl: resolvedImgUrl,
                              asin: resolvedAsin,
                            })
                          }
                          className="w-10 h-10 mx-auto rounded-lg border border-slate-200 bg-white p-0.5 flex items-center justify-center overflow-hidden hover:border-slate-400 hover:shadow-xs transition-all cursor-zoom-in"
                          title="Click to preview Amazon product image"
                        >
                          <img
                            src={resolvedImgUrl}
                            alt={p.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImageUrls((prev) => {
                                const next = new Set(prev);
                                next.add(resolvedImgUrl);
                                return next;
                              })
                            }
                            className="w-full h-full object-contain"
                          />
                        </button>
                      ) : isImgLoading ? (
                        <div
                          className="w-10 h-10 mx-auto rounded-lg border border-slate-200 bg-slate-100 animate-pulse"
                          title="Loading Amazon product image..."
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImageItem({
                              sku: p.sku,
                              title: p.title,
                              imageUrl: '',
                              asin: resolvedAsin,
                            })
                          }
                          className="w-10 h-10 mx-auto rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 flex items-center justify-center text-slate-300 hover:text-slate-500 transition-colors cursor-pointer"
                          title="Click to fetch or set Amazon image"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                          </svg>
                        </button>
                      )}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:1`}
                      className={`py-3 px-3.5 font-mono font-bold text-slate-900 whitespace-nowrap ${getCellClass(rowIndex, 1)}`}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(rowIndex, 1, p.sku, p.sku, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(rowIndex, 1, p.sku, p.sku)}
                    >
                      {p.sku}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:2`}
                      className={`py-3 px-3.5 max-w-sm ${getCellClass(rowIndex, 2)}`}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(rowIndex, 2, p.title, p.title, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(rowIndex, 2, p.title, p.title)}
                    >
                      <p className="text-slate-800 font-medium truncate">{p.title}</p>
                      {p.supplier && <span className="text-[11px] text-slate-400 block mt-0.5">{p.supplier}</span>}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:3`}
                      className={`py-3 px-3.5 text-slate-600 whitespace-nowrap ${getCellClass(rowIndex, 3)}`}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(rowIndex, 3, p.category || 'General FMCG', p.category || 'General FMCG', e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(rowIndex, 3, p.category || 'General FMCG', p.category || 'General FMCG')}
                    >
                      {p.category || 'General FMCG'}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:4`}
                      className={`py-3 px-3.5 text-right font-mono tabular-nums text-slate-700 ${getCellClass(rowIndex, 4)}`}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(rowIndex, 4, stat.unitsSold, String(stat.unitsSold), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(rowIndex, 4, stat.unitsSold, String(stat.unitsSold))}
                    >
                      {stat.unitsSold}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:5`}
                      className={`py-3 px-3.5 text-right font-mono tabular-nums text-slate-900 font-medium ${getCellClass(rowIndex, 5)}`}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(rowIndex, 5, stat.totalSales, formatSAR(stat.totalSales), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(rowIndex, 5, stat.totalSales, formatSAR(stat.totalSales))}
                    >
                      {formatSAR(stat.totalSales)}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:6`}
                      className={`py-3 px-3.5 text-right font-mono tabular-nums ${getCellClass(rowIndex, 6)}`}
                      onMouseDown={(e) =>
                        !isEditing &&
                        excelSelection.handleCellMouseDown(
                          rowIndex,
                          6,
                          hasCost ? p.unitPurchaseCost : null,
                          hasCost ? formatSAR(p.unitPurchaseCost) : '',
                          e
                        )
                      }
                      onMouseEnter={() =>
                        !isEditing &&
                        excelSelection.handleCellMouseEnter(
                          rowIndex,
                          6,
                          hasCost ? p.unitPurchaseCost : null,
                          hasCost ? formatSAR(p.unitPurchaseCost) : ''
                        )
                      }
                    >
                      {isEditing ? (
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <span className="text-xs font-mono text-slate-400">SAR</span>
                          <input
                            type="number"
                            step="0.01"
                            autoFocus
                            value={inlinePrice}
                            onChange={(e) => setInlinePrice(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveInline(p.sku, p.title, p.category);
                              if (e.key === 'Escape') setEditingSku(null);
                            }}
                            className="w-20 px-2 py-1 text-xs border border-slate-900 rounded font-mono text-right"
                          />
                        </div>
                      ) : (
                        <span
                          onClick={() => handleStartInlineEdit(p)}
                          className={`font-semibold cursor-pointer hover:underline ${
                            hasCost ? 'text-slate-900' : 'text-amber-700'
                          }`}
                          title="Click to edit purchase cost"
                        >
                          {hasCost ? formatSAR(p.unitPurchaseCost) : 'Set Cost'}
                        </span>
                      )}
                    </td>
                    <td
                      data-excel-cell={`${rowIndex}:7`}
                      className={`py-3 px-3.5 text-center whitespace-nowrap ${getCellClass(rowIndex, 7)}`}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(rowIndex, 7, null, hasCost ? 'Active' : 'Unset', e)
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(rowIndex, 7, null, hasCost ? 'Active' : 'Unset')
                      }
                    >
                      {hasCost ? (
                        <span className="text-[11px] font-medium text-emerald-700">Active</span>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-700">Unset</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {isEditing ? (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleSaveInline(p.sku, p.title, p.category)}
                            className="px-2 py-1 text-xs font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingSku(null)}
                            className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleStartInlineEdit(p)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}

              {allProductItems.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    <p className="font-semibold text-slate-700">No products in catalog yet</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Click <strong>+ Add Product Cost</strong> to manually add your FMCG SKUs, or upload an Amazon report to automatically extract all active SKUs.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Product Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Add New Product Purchase Cost</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAddProductSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="font-medium text-slate-700 block mb-1">SKU (Exact match as in Amazon)</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ALM-MILK-1L-04"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 font-mono uppercase focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">Product Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Almarai Long Life Milk 1L Pack of 4"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-slate-700 block mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                  >
                    <option value="Dairy & Chilled">Dairy &amp; Chilled</option>
                    <option value="Cleaning & Laundry">Cleaning &amp; Laundry</option>
                    <option value="Staples & Grains">Staples &amp; Grains</option>
                    <option value="Beverages">Beverages</option>
                    <option value="Cooking Oils">Cooking Oils</option>
                    <option value="Breakfast & Cereals">Breakfast &amp; Cereals</option>
                    <option value="Spreads & Sweets">Spreads &amp; Sweets</option>
                    <option value="Personal & Home Care">Personal &amp; Home Care</option>
                    <option value="Condiments">Condiments</option>
                    <option value="Baking & Flour">Baking &amp; Flour</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="font-medium text-slate-700 block mb-1">Unit Purchase Cost (SAR)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="font-medium text-slate-700 block mb-1">Supplier / Wholesaler (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Almarai Direct / Binzagr Co."
                  value={newSupplier}
                  onChange={(e) => setNewSupplier(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer shadow-xs"
                >
                  Save Product Cost
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Bulk Actions */}
      <ConfirmModal
        isOpen={confirmModalConfig.isOpen}
        title={confirmModalConfig.title}
        message={confirmModalConfig.message}
        subMessage={confirmModalConfig.subMessage}
        confirmLabel={confirmModalConfig.confirmLabel}
        onConfirm={confirmModalConfig.onConfirm}
        onCancel={() => setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Amazon Product Image Preview Lightbox */}
      {previewImageItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setPreviewImageItem(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-sm w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-slate-700">{previewImageItem.sku}</span>
              <button
                type="button"
                onClick={() => setPreviewImageItem(null)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>
            <div className="p-6 bg-white flex items-center justify-center min-h-[180px]">
              {previewImageItem.imageUrl ? (
                <img
                  src={previewImageItem.imageUrl}
                  alt={previewImageItem.title}
                  referrerPolicy="no-referrer"
                  className="max-h-64 w-auto object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">No Amazon image matched yet</span>
              )}
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-medium text-slate-800">{previewImageItem.title}</p>
              <div className="flex items-center justify-between text-[11px] gap-2">
                <span className="text-slate-500 font-mono truncate">
                  {previewImageItem.asin ? `ASIN: ${previewImageItem.asin}` : 'Amazon.sa Catalog'}
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const target = previewImageItem;
                      const skuKey = target.sku.toLowerCase();
                      setLoadingImageSkus((prev) => new Set(prev).add(skuKey));
                      try {
                        const res = await fetch('/api/amazon/product-images', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            forceRefresh: true,
                            items: [{ sku: target.sku, asin: target.asin || undefined, title: target.title }],
                          }),
                        });
                        if (res.ok) {
                          const data = await res.json();
                          const found = data?.images?.[target.sku];
                          if (found?.imageUrl) {
                            const updated = { imageUrl: found.imageUrl, asin: found.asin || target.asin || null };
                            saveStoredProductImages({ [skuKey]: updated });
                            setProductImages((prev) => ({ ...prev, [skuKey]: updated }));
                            setPreviewImageItem({
                              ...target,
                              imageUrl: found.imageUrl,
                              asin: updated.asin,
                            });
                          }
                        }
                      } finally {
                        setLoadingImageSkus((prev) => {
                          const next = new Set(prev);
                          next.delete(skuKey);
                          return next;
                        });
                      }
                    }}
                    className="font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    &#x21bb; Re-fetch
                  </button>
                  <a
                    href={
                      previewImageItem.asin && /^B0[A-Z0-9]{8}$/i.test(previewImageItem.asin)
                        ? `https://www.amazon.sa/dp/${previewImageItem.asin}`
                        : `https://www.amazon.sa/s?k=${encodeURIComponent(previewImageItem.title)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-amber-700 hover:text-amber-800 underline"
                  >
                    View on Amazon.sa &rarr;
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Excel-like Selection Status Bar */}
      <ExcelSelectionStatusBar
        stats={excelSelection.stats}
        selectedCount={excelSelection.selectedCellKeys.size}
        onClearSelection={excelSelection.clearSelection}
      />
    </div>
  );
};
