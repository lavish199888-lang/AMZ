import React, { useState, useMemo, useEffect } from 'react';
import {
  AmazonListingItem,
  ListingFilterState,
} from '../../types';
import { useExcelCellSelection } from '../../hooks/useExcelCellSelection';
import { ExcelSelectionStatusBar } from '../Common/ExcelSelectionStatusBar';

interface ListingTableProps {
  items: AmazonListingItem[];
  allBrands: string[];
  filters: ListingFilterState;
  onFilterChange: (filters: ListingFilterState) => void;
  onSelectListing: (item: AmazonListingItem) => void;
  onQuickUpdateCost: (sku: string, cost: number, title?: string) => void;
}

export const ListingTable: React.FC<ListingTableProps> = ({
  items,
  allBrands,
  filters,
  onFilterChange,
  onSelectListing,
  onQuickUpdateCost,
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [costModalSku, setCostModalSku] = useState<{ sku: string; title: string; currentCost?: number } | null>(null);
  const [costInput, setCostInput] = useState<string>('');
  const [inlineEditingSku, setInlineEditingSku] = useState<string | null>(null);
  const [inlineCostVal, setInlineCostVal] = useState<string>('');

  // Excel-style cell selection and statistics
  const excelSelection = useExcelCellSelection();

  const handleStartInlineEdit = (e: React.MouseEvent, item: AmazonListingItem) => {
    e.stopPropagation();
    setInlineEditingSku(item.sku);
    setInlineCostVal(item.cogs ? item.cogs.toString() : '');
  };

  const handleSaveInlineCost = (item: AmazonListingItem) => {
    const cost = parseFloat(inlineCostVal);
    if (!isNaN(cost) && cost >= 0) {
      onQuickUpdateCost(item.sku, cost, item.productName);
    }
    setInlineEditingSku(null);
  };

  // 1. Filter items based on filter state
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Search query across ASIN, SKU, title, brand
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase();
        const matchesQuery =
          item.asin.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.productName.toLowerCase().includes(q) ||
          item.brand.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }

      // Brand filter
      if (filters.brand && filters.brand !== 'all') {
        if (item.brand.toLowerCase() !== filters.brand.toLowerCase()) return false;
      }

      // Status filter
      if (filters.status && filters.status !== 'all') {
        const itemStatus = item.status.toLowerCase();
        if (filters.status === 'Active' && (!itemStatus.includes('active') || itemStatus.includes('inactive'))) {
          return false;
        }
        if (filters.status === 'Out of stock' && !itemStatus.includes('out of stock') && item.availableQty > 0) {
          return false;
        }
        if (filters.status === 'Inactive' && !itemStatus.includes('inactive')) {
          return false;
        }
      }

      // Buy Box status filter
      if (filters.buyBoxStatus && filters.buyBoxStatus !== 'all') {
        if (item.buyBoxStatus !== filters.buyBoxStatus) return false;
      }

      // Fulfillment filter
      if (filters.fulfillment && filters.fulfillment !== 'all') {
        if (filters.fulfillment === 'AFN' && !item.fulfillment.toUpperCase().includes('AFN')) return false;
        if (filters.fulfillment === 'MFN' && !item.fulfillment.toUpperCase().includes('MFN')) return false;
      }

      // Issue filter
      if (filters.issueFilter && filters.issueFilter !== 'all') {
        if (filters.issueFilter === 'undercut' && !item.isUndercutByCompetitor) return false;
        if (filters.issueFilter === 'suppressed' && !item.isBuyBoxSuppressed) return false;
        if (filters.issueFilter === 'out_of_stock' && !item.isOutOfStock) return false;
        if (filters.issueFilter === 'inactive' && !item.isInactive) return false;
        if (filters.issueFilter === 'missing_cost' && !item.isMissingCost) return false;
        if (filters.issueFilter === 'margin_risk' && item.recommendationType !== 'protect_margin') return false;
      }

      // Purchase Cost dropdown filter
      if (filters.costFilter && filters.costFilter !== 'all') {
        if (filters.costFilter === 'verified') {
          if (!item.cogs || item.isEstimatedCost || item.isMissingCost) return false;
        } else if (filters.costFilter === 'estimated') {
          if (!item.isEstimatedCost) return false;
        } else if (filters.costFilter === 'missing') {
          if (!item.isMissingCost && item.cogs && !item.isEstimatedCost) return false;
        } else if (filters.costFilter === 'under20') {
          if (item.cogs === undefined || item.cogs >= 20) return false;
        } else if (filters.costFilter === '20to50') {
          if (item.cogs === undefined || item.cogs < 20 || item.cogs > 50) return false;
        } else if (filters.costFilter === 'over50') {
          if (item.cogs === undefined || item.cogs <= 50) return false;
        }
      }

      // Purchase Cost Range (Min / Max in SAR)
      if (filters.minCost && filters.minCost.trim() !== '') {
        const min = parseFloat(filters.minCost);
        if (!isNaN(min) && (item.cogs === undefined || item.cogs < min)) return false;
      }
      if (filters.maxCost && filters.maxCost.trim() !== '') {
        const max = parseFloat(filters.maxCost);
        if (!isNaN(max) && (item.cogs === undefined || item.cogs > max)) return false;
      }

      return true;
    });
  }, [items, filters]);

  // 2. Sort items
  const sortedItems = useMemo(() => {
    const list = [...filteredItems];
    list.sort((a, b) => {
      switch (filters.sortBy) {
        case 'priceDiffAsc': {
          // Biggest undercut first (most negative diffVsLowestSAR)
          const diffA = a.diffVsLowestSAR ?? 999999;
          const diffB = b.diffVsLowestSAR ?? 999999;
          return diffA - diffB;
        }
        case 'priceDiffDesc': {
          const diffA = a.diffVsLowestSAR ?? -999999;
          const diffB = b.diffVsLowestSAR ?? -999999;
          return diffB - diffA;
        }
        case 'yourPriceDesc':
          return b.yourPrice - a.yourPrice;
        case 'yourPriceAsc':
          return a.yourPrice - b.yourPrice;
        case 'costDesc':
          return (b.cogs ?? 0) - (a.cogs ?? 0);
        case 'costAsc':
          return (a.cogs ?? 0) - (b.cogs ?? 0);
        case 'qtyDesc':
          return b.availableQty - a.availableQty;
        case 'productName':
          return a.productName.localeCompare(b.productName);
        case 'status':
          return a.status.localeCompare(b.status);
        default:
          return 0;
      }
    });
    return list;
  }, [filteredItems, filters.sortBy]);

  // 3. Pagination math
  const totalPages = Math.max(1, Math.ceil(sortedItems.length / pageSize));
  const currentPageSafe = Math.min(currentPage, totalPages);
  const pagedItems = useMemo(() => {
    const start = (currentPageSafe - 1) * pageSize;
    return sortedItems.slice(start, start + pageSize);
  }, [sortedItems, currentPageSafe, pageSize]);

  // Pre-register all visible cells on current page for instant keyboard selection & calculation
  useEffect(() => {
    excelSelection.clearRegistry();
    pagedItems.forEach((item, index) => {
      excelSelection.registerCell(index, 0, null, `${item.productName} ${item.asin} ${item.sku} ${item.brand}`);
      excelSelection.registerCell(index, 1, item.status, `${item.status} ${item.fulfillment}`);
      excelSelection.registerCell(index, 2, item.availableQty, String(item.availableQty));
      excelSelection.registerCell(index, 3, item.yourPrice, `SAR ${item.yourPrice.toFixed(2)}`);
      excelSelection.registerCell(index, 4, item.cogs ?? null, item.cogs ? `SAR ${item.cogs.toFixed(2)}` : '');
      excelSelection.registerCell(index, 5, item.lowestPrice, item.lowestPrice !== null ? `SAR ${item.lowestPrice.toFixed(2)}` : '');
      excelSelection.registerCell(index, 6, item.buyBoxPrice, item.buyBoxPrice !== null ? `SAR ${item.buyBoxPrice.toFixed(2)}` : '');
      excelSelection.registerCell(index, 7, item.diffVsLowestSAR, item.diffVsLowestSAR !== null ? `${item.diffVsLowestSAR} SAR` : '');
      excelSelection.registerCell(index, 8, null, item.buyBoxStatus);
      excelSelection.registerCell(index, 9, item.recommendedPrice ?? null, item.recommendedPrice ? `SAR ${item.recommendedPrice.toFixed(2)}` : '');
    });
  }, [pagedItems]);

  useEffect(() => {
    excelSelection.clearSelection();
  }, [currentPage, filters]);

  const handleOpenCostModal = (e: React.MouseEvent, item: AmazonListingItem) => {
    e.stopPropagation();
    setCostModalSku({
      sku: item.sku,
      title: item.productName,
      currentCost: item.cogs,
    });
    setCostInput(item.cogs ? item.cogs.toString() : '');
  };

  const handleSaveCostModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!costModalSku) return;
    const cost = parseFloat(costInput);
    if (!isNaN(cost) && cost >= 0) {
      onQuickUpdateCost(costModalSku.sku, cost, costModalSku.title);
      setCostModalSku(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden mb-12">
      {/* Table Control & Filter Bar */}
      <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[240px]">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 text-xs">
              🔍
            </span>
            <input
              type="text"
              placeholder="Search by ASIN, SKU, Product Title, or Brand..."
              value={filters.searchQuery}
              onChange={(e) => {
                onFilterChange({ ...filters, searchQuery: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full pl-8 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent"
            />
            {filters.searchQuery && (
              <button
                onClick={() => onFilterChange({ ...filters, searchQuery: '' })}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Purchase Cost Box (Alongside Search Box - Focus Mode Target) */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50/90 border border-amber-300 rounded-lg text-xs shrink-0 shadow-2xs">
            <span className="text-amber-950 font-bold flex items-center gap-1">
              <span>🏷️</span>
              <span>Purchase Cost:</span>
            </span>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Min SAR"
              value={filters.minCost || ''}
              onChange={(e) => {
                onFilterChange({ ...filters, minCost: e.target.value });
                setCurrentPage(1);
              }}
              className="w-16 px-2 py-1 bg-white border border-amber-300 rounded font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-600 text-xs font-semibold"
              title="Filter by Minimum Purchase Cost (SAR)"
            />
            <span className="text-amber-600 font-bold">-</span>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Max SAR"
              value={filters.maxCost || ''}
              onChange={(e) => {
                onFilterChange({ ...filters, maxCost: e.target.value });
                setCurrentPage(1);
              }}
              className="w-16 px-2 py-1 bg-white border border-amber-300 rounded font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-600 text-xs font-semibold"
              title="Filter by Maximum Purchase Cost (SAR)"
            />
            {(filters.minCost || filters.maxCost) && (
              <button
                onClick={() => {
                  onFilterChange({ ...filters, minCost: '', maxCost: '' });
                  setCurrentPage(1);
                }}
                className="text-amber-700 hover:text-amber-950 p-0.5 font-bold cursor-pointer text-xs ml-0.5"
                title="Clear cost range filter"
              >
                ✕
              </button>
            )}
          </div>

          {/* Quick Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Purchase Cost Dropdown Box */}
            <select
              value={filters.costFilter || 'all'}
              onChange={(e) => {
                onFilterChange({ ...filters, costFilter: e.target.value as any });
                setCurrentPage(1);
              }}
              className="px-3 py-2 bg-amber-50 border border-amber-300 text-amber-950 font-semibold rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-600 shadow-2xs"
            >
              <option value="all">🏷️ All Purchase Costs</option>
              <option value="verified">✅ Verified Invoice Costs</option>
              <option value="estimated">⚡ Estimated Benchmark (65%)</option>
              <option value="missing">⚠️ Missing / Unset Costs</option>
              <option value="under20">💰 Cost &lt; 20 SAR</option>
              <option value="20to50">💰 Cost 20 – 50 SAR</option>
              <option value="over50">💰 Cost &gt; 50 SAR</option>
            </select>

            {/* Brand Dropdown */}
            <select
              value={filters.brand}
              onChange={(e) => {
                onFilterChange({ ...filters, brand: e.target.value });
                setCurrentPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="all">All Brands ({allBrands.length})</option>
              {allBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            {/* Status Dropdown */}
            <select
              value={filters.status}
              onChange={(e) => {
                onFilterChange({ ...filters, status: e.target.value as any });
                setCurrentPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="all">All Statuses</option>
              <option value="Active">Active Only</option>
              <option value="Out of stock">Out of Stock</option>
              <option value="Inactive">Inactive</option>
            </select>

            {/* Buy Box Status Dropdown */}
            <select
              value={filters.buyBoxStatus}
              onChange={(e) => {
                onFilterChange({ ...filters, buyBoxStatus: e.target.value as any });
                setCurrentPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="all">All Buy Box States</option>
              <option value="Winning">Winning Buy Box</option>
              <option value="Losing">Losing (Undercut)</option>
              <option value="Suppressed">Suppressed / None</option>
              <option value="Priced Below">Priced Below BB</option>
            </select>

            {/* Issues Filter Dropdown */}
            <select
              value={filters.issueFilter}
              onChange={(e) => {
                onFilterChange({ ...filters, issueFilter: e.target.value as any });
                setCurrentPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="all">All Pricing Issues</option>
              <option value="undercut">🚨 Competitor Undercutting</option>
              <option value="margin_risk">⚠️ Break-Even Margin Risk</option>
              <option value="suppressed">📦 Suppressed Buy Box</option>
              <option value="missing_cost">🏷️ Missing Purchase Cost</option>
              <option value="out_of_stock">⛔ Out of Stock</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={filters.sortBy}
              onChange={(e) => {
                onFilterChange({ ...filters, sortBy: e.target.value as any });
                setCurrentPage(1);
              }}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="priceDiffAsc">Sort: Heaviest Undercut First</option>
              <option value="priceDiffDesc">Sort: Highest Advantage First</option>
              <option value="yourPriceDesc">Sort: My Price (High to Low)</option>
              <option value="yourPriceAsc">Sort: My Price (Low to High)</option>
              <option value="costDesc">Sort: Purchase Cost (High to Low)</option>
              <option value="costAsc">Sort: Purchase Cost (Low to High)</option>
              <option value="qtyDesc">Sort: Available Qty (High to Low)</option>
              <option value="productName">Sort: Product Title (A-Z)</option>
            </select>
          </div>
        </div>

        {/* Filter Badges & Match Count */}
        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <div className="flex items-center gap-2">
            <span>
              Showing <strong className="text-slate-900">{filteredItems.length.toLocaleString()}</strong> of{' '}
              {items.length.toLocaleString()} listings
            </span>
            {(filters.searchQuery ||
              filters.brand !== 'all' ||
              filters.status !== 'all' ||
              filters.buyBoxStatus !== 'all' ||
              filters.issueFilter !== 'all' ||
              (filters.costFilter && filters.costFilter !== 'all') ||
              filters.minCost ||
              filters.maxCost) && (
              <button
                onClick={() =>
                  onFilterChange({
                    searchQuery: '',
                    brand: 'all',
                    status: 'all',
                    buyBoxStatus: 'all',
                    fulfillment: 'all',
                    issueFilter: 'all',
                    costFilter: 'all',
                    minCost: '',
                    maxCost: '',
                    sortBy: 'priceDiffAsc',
                  })
                }
                className="text-xs text-rose-600 hover:text-rose-700 font-semibold cursor-pointer underline ml-2"
              >
                Reset All Filters
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px]">Rows per page:</span>
            {[25, 50, 100].map((size) => (
              <button
                key={size}
                onClick={() => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                  pageSize === size ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100/80 text-slate-600 font-semibold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <th className="py-3 px-4 w-64">Product &amp; ASIN / SKU</th>
              <th className="py-3 px-3 text-center w-24">Status &amp; FBA</th>
              <th className="py-3 px-3 text-center w-16">Qty</th>
              {/* 4 Distinct Pricing & Cost Columns */}
              <th className="py-3 px-3 text-right w-28 bg-slate-50 font-bold text-slate-900 border-x border-slate-200/60">
                My Selling Price
              </th>
              <th className="py-3 px-3 text-right w-32 bg-amber-50/80 font-bold text-amber-950 border-r border-slate-200/60">
                Purchase Cost
              </th>
              <th className="py-3 px-3 text-right w-28 bg-slate-50 font-bold text-slate-900 border-r border-slate-200/60">
                Lowest Offer
              </th>
              <th className="py-3 px-3 text-right w-28 bg-slate-50 font-bold text-slate-900 border-r border-slate-200/60">
                Buy Box Price
              </th>
              {/* Competitor Delta & Buy Box Status */}
              <th className="py-3 px-3 text-center w-32">Competitor Gap</th>
              <th className="py-3 px-3 text-center w-32">Buy Box Status</th>
              <th className="py-3 px-4 text-left w-60">Profit Recommendation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagedItems.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-slate-500">
                  <div className="text-2xl mb-2">🔍</div>
                  <div className="text-sm font-semibold text-slate-700">No listings found</div>
                  <div className="text-xs text-slate-400 mt-1">
                    Try adjusting your search terms or clearing your active filters.
                  </div>
                </td>
              </tr>
            ) : (
              pagedItems.map((item, index) => {
                const isUndercut = item.isUndercutByCompetitor;
                const isWinning = item.buyBoxStatus === 'Winning';
                const isSuppressed = item.buyBoxStatus === 'Suppressed';

                const getCellClass = (colIdx: number, extra = '') => {
                  const isCellActive = excelSelection.isCellSelected(index, colIdx);
                  const isLead = excelSelection.isCellLead(index, colIdx);
                  return `${extra} transition-colors select-none ${
                    isCellActive
                      ? isLead
                        ? 'bg-blue-200/90 text-blue-950 font-bold ring-2 ring-blue-600 ring-inset shadow-xs'
                        : 'bg-blue-100/90 text-blue-950 font-bold ring-1 ring-blue-500 ring-inset shadow-2xs'
                      : ''
                  }`;
                };

                return (
                  <tr
                    key={item.id}
                    onDoubleClick={() => onSelectListing(item)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                  >
                    {/* Column 0: Product Title & ASIN / SKU */}
                    <td
                      data-excel-cell={`${index}:0`}
                      className={getCellClass(0, 'py-3 px-4')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 0, item.productName, item.productName, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 0, item.productName, item.productName)}
                    >
                      <div className="font-medium text-slate-900 line-clamp-2 group-hover:text-blue-900" title={item.productName}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectListing(item);
                          }}
                          className="hover:underline text-left cursor-pointer"
                        >
                          {item.productName}
                        </button>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-slate-500">
                        <span className="font-semibold text-slate-700">{item.asin}</span>
                        <span>•</span>
                        <span className="truncate max-w-[130px]">{item.sku}</span>
                        <span>•</span>
                        <span className="px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded font-sans text-[10px]">
                          {item.brand}
                        </span>
                      </div>
                    </td>

                    {/* Column 1: Status & Fulfillment */}
                    <td
                      data-excel-cell={`${index}:1`}
                      className={getCellClass(1, 'py-3 px-3 text-center')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 1, item.status, `${item.status} ${item.fulfillment}`, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 1, item.status, `${item.status} ${item.fulfillment}`)}
                    >
                      <div className="inline-flex flex-col items-center gap-1">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            item.status.toLowerCase().includes('active') && !item.status.toLowerCase().includes('inactive')
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status.toLowerCase().includes('out of stock')
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {item.status}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {item.fulfillment}
                        </span>
                      </div>
                    </td>

                    {/* Column 2: Available Quantity */}
                    <td
                      data-excel-cell={`${index}:2`}
                      className={getCellClass(2, 'py-3 px-3 text-center font-mono font-medium')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 2, item.availableQty, String(item.availableQty), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 2, item.availableQty, String(item.availableQty))}
                    >
                      <span className={item.availableQty === 0 ? 'text-amber-700 font-bold' : 'text-slate-800'}>
                        {item.availableQty}
                      </span>
                    </td>

                    {/* Column 3: My Selling Price (SAR) */}
                    <td
                      data-excel-cell={`${index}:3`}
                      className={getCellClass(3, 'py-3 px-3 text-right font-mono font-bold text-slate-900 bg-slate-50/50 border-x border-slate-200/50')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 3, item.yourPrice, `SAR ${item.yourPrice.toFixed(2)}`, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 3, item.yourPrice, `SAR ${item.yourPrice.toFixed(2)}`)}
                    >
                      SAR {item.yourPrice.toFixed(2)}
                    </td>

                    {/* Column 4: Purchase Cost (SAR) - Direct Inline Editable */}
                    <td
                      data-excel-cell={`${index}:4`}
                      className={getCellClass(4, 'py-3 px-3 text-right font-mono bg-amber-50/40 border-r border-slate-200/50')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(index, 4, item.cogs ?? null, item.cogs ? `SAR ${item.cogs.toFixed(2)}` : '', e)
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(index, 4, item.cogs ?? null, item.cogs ? `SAR ${item.cogs.toFixed(2)}` : '')
                      }
                    >
                      {inlineEditingSku === item.sku ? (
                        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <span className="text-[10px] text-slate-400">SAR</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            autoFocus
                            value={inlineCostVal}
                            onChange={(e) => setInlineCostVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveInlineCost(item);
                              if (e.key === 'Escape') setInlineEditingSku(null);
                            }}
                            className="w-16 px-1.5 py-0.5 text-xs bg-white border border-slate-400 rounded font-mono text-right focus:outline-none focus:ring-1 focus:ring-slate-900"
                          />
                          <button
                            onClick={() => handleSaveInlineCost(item)}
                            className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer font-bold"
                            title="Save purchase cost"
                          >
                            ✓
                          </button>
                          <button
                            onClick={() => setInlineEditingSku(null)}
                            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer text-xs"
                            title="Cancel"
                          >
                            ✕
                          </button>
                        </div>
                      ) : item.cogs ? (
                        <div className="flex items-center justify-end gap-1.5 group/cost">
                          <span className="font-bold text-slate-900">
                            SAR {item.cogs.toFixed(2)}
                          </span>
                          {item.isEstimatedCost && (
                            <span
                              className="text-[9px] px-1 py-0.2 rounded bg-amber-100 text-amber-800 font-sans font-semibold"
                              title="Estimated wholesale benchmark (65%). Click pencil to customize."
                            >
                              Est
                            </span>
                          )}
                          <button
                            onClick={(e) => handleStartInlineEdit(e, item)}
                            className="opacity-0 group-hover/cost:opacity-100 text-slate-400 hover:text-slate-800 p-0.5 rounded cursor-pointer transition-opacity text-xs"
                            title="Edit Purchase Cost"
                          >
                            ✏️
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end">
                          <button
                            onClick={(e) => handleStartInlineEdit(e, item)}
                            className="px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-100 hover:bg-amber-200 text-amber-900 cursor-pointer transition-colors border border-amber-300 shadow-2xs"
                            title="Click to enter purchase cost for this SKU"
                          >
                            + Add Cost
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Column 5: Lowest Offer Price (SAR) */}
                    <td
                      data-excel-cell={`${index}:5`}
                      className={getCellClass(5, 'py-3 px-3 text-right font-mono border-r border-slate-200/50 bg-slate-50/50')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(index, 5, item.lowestPrice, item.lowestPrice !== null ? `SAR ${item.lowestPrice.toFixed(2)}` : '', e)
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(index, 5, item.lowestPrice, item.lowestPrice !== null ? `SAR ${item.lowestPrice.toFixed(2)}` : '')
                      }
                    >
                      {item.lowestPrice !== null ? (
                        <span
                          className={
                            item.lowestPrice < item.yourPrice
                              ? 'text-rose-700 font-bold'
                              : item.lowestPrice === item.yourPrice
                              ? 'text-emerald-700 font-semibold'
                              : 'text-blue-700'
                          }
                        >
                          SAR {item.lowestPrice.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal italic">None</span>
                      )}
                    </td>

                    {/* Column 6: Buy Box Price (SAR) */}
                    <td
                      data-excel-cell={`${index}:6`}
                      className={getCellClass(6, 'py-3 px-3 text-right font-mono border-r border-slate-200/50 bg-slate-50/50')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(index, 6, item.buyBoxPrice, item.buyBoxPrice !== null ? `SAR ${item.buyBoxPrice.toFixed(2)}` : '', e)
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(index, 6, item.buyBoxPrice, item.buyBoxPrice !== null ? `SAR ${item.buyBoxPrice.toFixed(2)}` : '')
                      }
                    >
                      {item.buyBoxPrice !== null ? (
                        <span
                          className={
                            item.buyBoxPrice < item.yourPrice
                              ? 'text-rose-700 font-bold'
                              : 'text-slate-900 font-bold'
                          }
                        >
                          SAR {item.buyBoxPrice.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal italic">Suppressed</span>
                      )}
                    </td>

                    {/* Column 7: Competitor Gap (SAR & %) */}
                    <td
                      data-excel-cell={`${index}:7`}
                      className={getCellClass(7, 'py-3 px-3 text-center font-mono')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(
                          index,
                          7,
                          item.diffVsLowestSAR,
                          item.diffVsLowestSAR !== null ? `${item.diffVsLowestSAR} SAR` : '',
                          e
                        )
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(
                          index,
                          7,
                          item.diffVsLowestSAR,
                          item.diffVsLowestSAR !== null ? `${item.diffVsLowestSAR} SAR` : ''
                        )
                      }
                    >
                      {item.diffVsLowestSAR !== null ? (
                        <div className="flex flex-col items-center">
                          <span
                            className={`text-xs font-bold ${
                              item.diffVsLowestSAR < 0
                                ? 'text-rose-600'
                                : item.diffVsLowestSAR === 0
                                ? 'text-emerald-700'
                                : 'text-blue-600'
                            }`}
                          >
                            {item.diffVsLowestSAR > 0 ? `+${item.diffVsLowestSAR.toFixed(2)}` : item.diffVsLowestSAR.toFixed(2)} SAR
                          </span>
                          <span
                            className={`text-[10px] font-semibold ${
                              item.diffVsLowestPct !== null && item.diffVsLowestPct < 0
                                ? 'text-rose-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {item.diffVsLowestPct !== null && item.diffVsLowestPct > 0 ? `+${item.diffVsLowestPct}%` : `${item.diffVsLowestPct}%`}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">-</span>
                      )}
                    </td>

                    {/* Column 8: Buy Box Status & Holder */}
                    <td
                      data-excel-cell={`${index}:8`}
                      className={getCellClass(8, 'py-3 px-3 text-center')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(index, 8, null, item.buyBoxStatus, e)
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(index, 8, null, item.buyBoxStatus)
                      }
                    >
                      {isWinning ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                          Winning (You)
                        </span>
                      ) : isUndercut ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-600"></span>
                          Lost (Competitor)
                        </span>
                      ) : isSuppressed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                          Suppressed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                          Priced Below
                        </span>
                      )}
                    </td>

                    {/* Column 9: Profit Protection Recommendation */}
                    <td
                      data-excel-cell={`${index}:9`}
                      className={getCellClass(9, 'py-3 px-4')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(
                          index,
                          9,
                          item.recommendedPrice ?? null,
                          item.recommendedPrice ? `SAR ${item.recommendedPrice.toFixed(2)}` : '',
                          e
                        )
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(
                          index,
                          9,
                          item.recommendedPrice ?? null,
                          item.recommendedPrice ? `SAR ${item.recommendedPrice.toFixed(2)}` : ''
                        )
                      }
                    >
                      {item.cogs ? (
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                item.recommendationType === 'protect_margin'
                                  ? 'bg-rose-100 text-rose-900 border border-rose-300'
                                  : item.recommendationType === 'match_bb'
                                  ? 'bg-blue-100 text-blue-900 border border-blue-300'
                                  : item.recommendationType === 'increase_to_bb'
                                  ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                  : 'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {item.recommendationType === 'protect_margin'
                                ? '⚠️ Do Not Match'
                                : item.recommendationType === 'match_bb'
                                ? `Match SAR ${item.recommendedPrice?.toFixed(2)}`
                                : item.recommendationType === 'increase_to_bb'
                                ? `Raise to SAR ${item.recommendedPrice?.toFixed(2)}`
                                : `Target: SAR ${item.recommendedPrice?.toFixed(2)}`}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              Cost: SAR {item.cogs.toFixed(2)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5" title={item.recommendationReason}>
                            {item.recommendationReason}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-500 italic">No cost recorded</span>
                          <button
                            onClick={(e) => handleOpenCostModal(e, item)}
                            className="text-[10px] font-semibold px-2 py-0.5 bg-slate-900 text-white rounded hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
                            title="Assign purchase cost to calculate target profit recommendation"
                          >
                            + Add Cost
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
        <div>
          Showing page <strong className="text-slate-900">{currentPageSafe}</strong> of{' '}
          <strong className="text-slate-900">{totalPages}</strong> ({sortedItems.length.toLocaleString()} total filtered listings)
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setCurrentPage(1)}
            disabled={currentPageSafe <= 1}
            className="px-2.5 py-1.5 rounded border border-slate-200 bg-white font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
          >
            « First
          </button>
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPageSafe <= 1}
            className="px-2.5 py-1.5 rounded border border-slate-200 bg-white font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
          >
            ‹ Prev
          </button>
          <span className="px-3 py-1 font-mono font-semibold text-slate-900">
            {currentPageSafe} / {totalPages}
          </span>
          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPageSafe >= totalPages}
            className="px-2.5 py-1.5 rounded border border-slate-200 bg-white font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
          >
            Next ›
          </button>
          <button
            onClick={() => setCurrentPage(totalPages)}
            disabled={currentPageSafe >= totalPages}
            className="px-2.5 py-1.5 rounded border border-slate-200 bg-white font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
          >
            Last »
          </button>
        </div>
      </div>

      {/* Quick Cost Modal Popover */}
      {costModalSku && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-sm font-bold text-slate-900 mb-1">
              Set Purchase Cost for Profit Protection
            </h3>
            <p className="text-xs text-slate-500 mb-3 line-clamp-2">
              {costModalSku.title}
            </p>
            <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 text-xs font-mono mb-4 text-slate-700">
              SKU: <strong className="text-slate-900">{costModalSku.sku}</strong>
            </div>

            <form onSubmit={handleSaveCostModal} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unit Purchase Cost (SAR)
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-xs text-slate-400 font-medium">
                    SAR
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    autoFocus
                    placeholder="e.g. 18.50"
                    value={costInput}
                    onChange={(e) => setCostInput(e.target.value)}
                    className="w-full pl-12 pr-4 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  This cost will calculate your break-even threshold and protect future orders without altering historical transactions.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCostModalSku(null)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors shadow-sm"
                >
                  Save &amp; Protect Margin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excel-Style Selection Status Bar */}
      <ExcelSelectionStatusBar
        stats={excelSelection.stats}
        selectedCount={excelSelection.selectedCellKeys.size}
        onClearSelection={excelSelection.clearSelection}
      />
    </div>
  );
};
