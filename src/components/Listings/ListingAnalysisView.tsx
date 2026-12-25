import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AmazonListingItem,
  AmazonTransaction,
  ProductCostRecord,
  ListingFilterState,
} from '../../types';
import {
  parseListingsCsv,
  parseListingsExcel,
  calculateListingMetrics,
  exportListingsToExcel,
  exportListingsToCsv,
} from '../../services/listingService';
import { ListingKPICards } from './ListingKPICards';
import { ListingCharts } from './ListingCharts';
import { ListingTable } from './ListingTable';
import { ListingDetailModal } from './ListingDetailModal';
import { AmazonApiSetupModal } from './AmazonApiSetupModal';

interface ListingAnalysisViewProps {
  products: ProductCostRecord[];
  transactions?: AmazonTransaction[];
  onSaveProductCost: (
    sku: string,
    cost: number,
    title?: string,
    category?: string,
    packagingCost?: number,
    supplier?: string
  ) => void;
  onBulkSaveProductCosts?: (
    updates: Array<{ sku: string; cost: number; title?: string; asin?: string; category?: string }>
  ) => void;
}

const DEFAULT_CSV_PATH = '/assets/aistudio/Amazon_SA_All_Listings_7179_476a63cb.csv';

export const ListingAnalysisView: React.FC<ListingAnalysisViewProps> = ({
  products,
  transactions,
  onSaveProductCost,
  onBulkSaveProductCosts,
}) => {
  const [rawCsvText, setRawCsvText] = useState<string | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string>('Amazon_SA_All_Listings_7179.xlsx');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [showCharts, setShowCharts] = useState<boolean>(true);
  const [autoEstimateBenchmark, setAutoEstimateBenchmark] = useState<boolean>(true);
  const [benchmarkRate, setBenchmarkRate] = useState<number>(65);
  const [isCostToolsOpen, setIsCostToolsOpen] = useState<boolean>(false);

  // Selected item modal & SP-API modal
  const [selectedListing, setSelectedListing] = useState<AmazonListingItem | null>(null);
  const [isApiModalOpen, setIsApiModalOpen] = useState<boolean>(false);

  // File upload input refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const costFileInputRef = useRef<HTMLInputElement>(null);

  // Filter state
  const [filters, setFilters] = useState<ListingFilterState>({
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
  });

  // Load default CSV on mount
  useEffect(() => {
    let isCancelled = false;
    async function loadDefaultListings() {
      try {
        setIsLoading(true);
        const res = await fetch(DEFAULT_CSV_PATH);
        if (!res.ok) {
          throw new Error(`Failed to load listings dataset (status: ${res.status})`);
        }
        const text = await res.text();
        if (!isCancelled) {
          setRawCsvText(text);
          setSourceFileName('Amazon_SA_All_Listings_7179.xlsx');
          setIsLoading(false);
        }
      } catch (err: any) {
        if (!isCancelled) {
          console.error('Error fetching default listings file:', err);
          setErrorNotice('Unable to load default listings file automatically. You can upload it manually below.');
          setIsLoading(false);
        }
      }
    }

    loadDefaultListings();
    return () => {
      isCancelled = true;
    };
  }, []);

  // Parse listings with reactive enrichment from products catalog and transactions
  const listings = useMemo<AmazonListingItem[]>(() => {
    if (!rawCsvText) return [];
    return parseListingsCsv(rawCsvText, products, 20, transactions, autoEstimateBenchmark);
  }, [rawCsvText, products, transactions, autoEstimateBenchmark]);

  // Aggregate summary metrics
  const metrics = useMemo(() => {
    return calculateListingMetrics(listings);
  }, [listings]);

  // Distinct brand list sorted by frequency
  const allBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of listings) {
      if (!item.brand || item.brand === 'Other') continue;
      counts.set(item.brand, (counts.get(item.brand) || 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([_, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([brand]) => brand);
  }, [listings]);

  // Handle new file upload (CSV or XLSX)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setSourceFileName(file.name);

    if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer;
          const parsed = parseListingsExcel(buffer, products, 20);
          // Export back to CSV text representation for reactive memoization
          const worksheet = (window as any).XLSX
            ? (window as any).XLSX.utils.json_to_sheet(parsed)
            : null;
          // As fallback, we can also store the items directly
          setRawCsvText(
            [
              'ASIN,SKU,FNSKU,Product Name,Your Price (SAR),Status,Available Qty,Fulfillment,Buy Box Price (SAR),Lowest Price (SAR),Date Created',
              ...parsed.map(
                (p) =>
                  `"${p.asin}","${p.sku}","${p.fnsku}","${p.productName.replace(/"/g, '""')}",${p.yourPrice},"${p.status}",${p.availableQty},"${p.fulfillment}",${p.buyBoxPrice ?? ''},${p.lowestPrice ?? ''},"${p.dateCreated}"`
              ),
            ].join('\n')
          );
          setIsLoading(false);
          setErrorNotice(null);
        } catch (err: any) {
          console.error('Error parsing Excel:', err);
          setErrorNotice('Failed to parse Excel file. Please ensure it is an Amazon listing report.');
          setIsLoading(false);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = (evt) => {
        const text = evt.target?.result as string;
        setRawCsvText(text);
        setIsLoading(false);
        setErrorNotice(null);
      };
      reader.readAsText(file);
    }

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Export handlers
  const handleExportExcel = () => {
    if (listings.length === 0) return;
    exportListingsToExcel(listings, `Amazon_SA_Listing_BuyBox_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportCsv = () => {
    if (listings.length === 0) return;
    exportListingsToCsv(listings, `Amazon_SA_Listing_BuyBox_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  // Quick cost update propagation
  const handleQuickUpdateCost = (sku: string, cost: number, title?: string) => {
    onSaveProductCost(sku, cost, title);
  };

  // Bulk auto-fill benchmark costs (e.g. 65% of selling price)
  const handleAutoFillBenchmarkCosts = () => {
    if (!onBulkSaveProductCosts || listings.length === 0) return;
    const updates = listings
      .filter((item) => item.yourPrice > 0 && item.isMissingCost)
      .map((item) => ({
        sku: item.sku,
        asin: item.asin,
        title: item.productName,
        category: 'Grocery & FMCG',
        cost: Number((item.yourPrice * (benchmarkRate / 100)).toFixed(2)),
      }));

    if (updates.length > 0) {
      onBulkSaveProductCosts(updates);
      setSuccessNotice(
        `✓ Successfully set ${benchmarkRate}% wholesale purchase cost (SAR) for ${updates.length.toLocaleString()} products!`
      );
      setIsCostToolsOpen(false);
      setTimeout(() => setSuccessNotice(null), 5000);
    }
  };

  // CSV upload for purchase costs
  const handleCostCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const updates: Array<{ sku: string; cost: number }> = [];
        for (let i = 0; i < lines.length; i++) {
          const parts = lines[i].split(',');
          if (parts.length >= 2) {
            const rawSku = parts[0].trim().replace(/^["']|["']$/g, '');
            const rawCost = parts[1].trim().replace(/[^0-9.]/g, '');
            const cost = parseFloat(rawCost);
            if (rawSku && !isNaN(cost) && cost >= 0) {
              updates.push({ sku: rawSku, cost });
            }
          }
        }
        if (updates.length > 0 && onBulkSaveProductCosts) {
          onBulkSaveProductCosts(updates);
          setSuccessNotice(`✓ Successfully imported purchase costs for ${updates.length.toLocaleString()} products!`);
          setIsCostToolsOpen(false);
          setTimeout(() => setSuccessNotice(null), 5000);
        }
      } catch (err) {
        console.error('Failed to parse cost CSV', err);
        setErrorNotice('Failed to parse cost CSV. Ensure file format is SKU,Cost.');
      }
    };
    reader.readAsText(file);
    if (costFileInputRef.current) costFileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 pb-16">
      {/* View Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-slate-900 text-white">
                Live Analysis
              </span>
              <span className="text-xs text-slate-500 font-mono">
                Source: <strong className="text-slate-800">{sourceFileName}</strong> ({listings.length.toLocaleString()} listings)
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Listing &amp; Buy Box Analysis
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Real-time competitive price comparison, Buy Box status, and profit margin protection for Amazon.sa
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Purchase Cost Manager Button */}
            <button
              onClick={() => setIsCostToolsOpen(true)}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              title="Manage purchase costs and auto-estimate wholesale benchmarks"
            >
              <span>🏷️</span>
              <span>Purchase Cost Tools</span>
            </button>

            {/* SP-API Status / Setup button */}
            <button
              onClick={() => setIsApiModalOpen(true)}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200"
              title="View live Amazon SP-API connection details"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>Amazon.sa SP-API</span>
            </button>

            {/* Toggle Charts */}
            <button
              onClick={() => setShowCharts((prev) => !prev)}
              className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold border border-slate-200 transition-colors cursor-pointer"
            >
              {showCharts ? 'Hide Visual Charts' : 'Show Visual Charts'}
            </button>

            {/* Upload File */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".csv,.xlsx,.xls"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold border border-slate-300 transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <span>📁</span>
              <span>Upload New Report</span>
            </button>

            {/* Export Dropdown / Buttons */}
            <button
              onClick={handleExportExcel}
              disabled={listings.length === 0}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 shadow-xs flex items-center gap-1.5"
            >
              <span>📊</span>
              <span>Export Excel</span>
            </button>

            <button
              onClick={handleExportCsv}
              disabled={listings.length === 0}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 shadow-xs"
            >
              CSV
            </button>
          </div>
        </div>

        {/* Success Notice */}
        {successNotice && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 flex items-center justify-between animate-in fade-in">
            <span className="font-medium">{successNotice}</span>
            <button
              onClick={() => setSuccessNotice(null)}
              className="text-emerald-700 hover:text-emerald-950 font-bold ml-2 cursor-pointer"
            >
              &times;
            </button>
          </div>
        )}

        {/* Error Notice */}
        {errorNotice && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between">
            <span>{errorNotice}</span>
            <button
              onClick={() => setErrorNotice(null)}
              className="text-rose-500 hover:text-rose-800 font-bold ml-2 cursor-pointer"
            >
              &times;
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-2xs">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-slate-900 border-t-transparent mb-3"></div>
          <div className="text-sm font-semibold text-slate-800">
            Parsing 7,179 listings &amp; computing Buy Box metrics...
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Analyzing competitor spreads, break-even costs, and target profit recommendations
          </div>
        </div>
      ) : (
        <>
          {/* KPI Metrics Strip */}
          <ListingKPICards
            metrics={metrics}
            activeIssueFilter={filters.issueFilter}
            onFilterIssue={(issue) => setFilters({ ...filters, issueFilter: issue })}
          />

          {/* Collapsible Visual Charts */}
          {showCharts && (
            <ListingCharts
              items={listings}
              metrics={metrics}
              selectedBrand={filters.brand === 'all' ? '' : filters.brand}
              onSelectBrand={(b) => setFilters({ ...filters, brand: b ? b : 'all' })}
            />
          )}

          {/* Main Comparison & Listing Table */}
          <ListingTable
            items={listings}
            allBrands={allBrands}
            filters={filters}
            onFilterChange={setFilters}
            onSelectListing={setSelectedListing}
            onQuickUpdateCost={handleQuickUpdateCost}
          />
        </>
      )}

      {/* Detail Modal */}
      {selectedListing && (
        <ListingDetailModal
          item={selectedListing}
          onClose={() => setSelectedListing(null)}
          onUpdateCost={handleQuickUpdateCost}
        />
      )}

      {/* Hidden File Input for Cost CSV */}
      <input
        type="file"
        ref={costFileInputRef}
        onChange={handleCostCsvUpload}
        accept=".csv"
        className="hidden"
      />

      {/* Purchase Cost Manager & Benchmark Modal */}
      {isCostToolsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-8">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                  <span className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                    Purchase Cost &amp; Profit Engine
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Manage Product Purchase Costs (SAR)
                </h2>
              </div>
              <button
                onClick={() => setIsCostToolsOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-xl leading-none p-1 cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Current Coverage Summary */}
            <div className="my-4 bg-amber-50/80 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span>Catalog Cost Coverage</span>
                <span className="font-mono text-sm">
                  {metrics.itemsWithCostCount.toLocaleString()} / {listings.length.toLocaleString()} Active
                </span>
              </div>
              <div className="text-[11px] text-amber-900 leading-relaxed">
                Purchase costs are required to compute your <strong>break-even threshold</strong>, protect against loss-making competitor matches, and provide exact target profit recommendations.
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-amber-200/60">
                <span>Average Active Cost:</span>
                <span className="font-bold">SAR {metrics.avgPurchaseCost.toFixed(2)}</span>
              </div>
            </div>

            {/* Option 1: Auto-Fill Wholesale Benchmark */}
            <div className="space-y-4 text-xs text-slate-700">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <span>⚡ Option 1: Auto-Fill Wholesale Benchmark Rate</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  For FMCG products in Saudi Arabia, wholesale cost is typically 60% – 70% of retail price. You can populate this benchmark across all unset listings in 1 click and customize any item later.
                </p>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-700">Rate:</label>
                    <input
                      type="number"
                      min="10"
                      max="95"
                      value={benchmarkRate}
                      onChange={(e) => setBenchmarkRate(Number(e.target.value))}
                      className="w-16 px-2 py-1 bg-white border border-slate-300 rounded font-mono text-xs text-center focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                    <span className="text-slate-500 font-medium">% of Selling Price</span>
                  </div>
                  <button
                    onClick={handleAutoFillBenchmarkCosts}
                    className="flex-1 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs transition-colors cursor-pointer shadow-xs text-center"
                  >
                    Auto-Fill Unset Listings
                  </button>
                </div>
              </div>

              {/* Option 2: Import CSV */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <span>📁 Option 2: Import Purchase Cost CSV</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Upload a standard CSV file with headers: <code className="bg-slate-200 px-1 py-0.5 rounded font-mono text-[10px]">SKU, Cost</code> or <code className="bg-slate-200 px-1 py-0.5 rounded font-mono text-[10px]">ASIN, Cost</code>.
                </p>
                <button
                  onClick={() => costFileInputRef.current?.click()}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold rounded-lg text-xs transition-colors cursor-pointer shadow-2xs"
                >
                  Choose Cost CSV File...
                </button>
              </div>

              {/* Benchmark Display Toggle */}
              <div className="flex items-center justify-between pt-2 px-1">
                <span className="text-[11px] text-slate-600">
                  Show estimated wholesale benchmark when cost is unset:
                </span>
                <button
                  type="button"
                  onClick={() => setAutoEstimateBenchmark((prev) => !prev)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    autoEstimateBenchmark ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      autoEstimateBenchmark ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setIsCostToolsOpen(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer shadow-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Amazon SP-API Transparent Connection Modal */}
      <AmazonApiSetupModal
        isOpen={isApiModalOpen}
        onClose={() => setIsApiModalOpen(false)}
      />
    </div>
  );
};
