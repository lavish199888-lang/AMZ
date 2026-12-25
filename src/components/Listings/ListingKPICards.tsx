import React from 'react';
import { ListingSummaryMetrics } from '../../types';

interface ListingKPICardsProps {
  metrics: ListingSummaryMetrics;
  onFilterIssue?: (issue: 'undercut' | 'suppressed' | 'margin_risk' | 'missing_cost' | 'out_of_stock' | 'all') => void;
  activeIssueFilter?: string;
}

export const ListingKPICards: React.FC<ListingKPICardsProps> = ({
  metrics,
  onFilterIssue,
  activeIssueFilter = 'all',
}) => {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
      {/* 1. Total Listings */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-1">
          <span>Total Listings</span>
          <span className="w-2 h-2 rounded-full bg-slate-400"></span>
        </div>
        <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono">
          {metrics.totalListings.toLocaleString()}
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
          <span className="text-emerald-700 font-semibold">{metrics.activeListings.toLocaleString()} Active</span>
          <span>•</span>
          <span>{metrics.outOfStockListings.toLocaleString()} OOS</span>
        </div>
      </div>

      {/* 2. Buy Box Win Rate */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-1">
          <span>Buy Box Win Rate</span>
          <span className={`w-2 h-2 rounded-full ${metrics.buyBoxWinRate > 40 ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
        </div>
        <div className="text-2xl font-bold tracking-tight text-emerald-700 font-mono">
          {metrics.buyBoxWinRate}%
        </div>
        <div className="mt-1 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">{metrics.buyBoxWinningCount.toLocaleString()}</span> of {metrics.buyBoxAvailableCount.toLocaleString()} available
        </div>
      </div>

      {/* 3. Average Purchase Cost */}
      <button
        onClick={() => onFilterIssue?.(activeIssueFilter === 'missing_cost' ? 'all' : 'missing_cost')}
        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
          activeIssueFilter === 'missing_cost'
            ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-200 shadow-xs'
            : 'bg-white border-slate-200 hover:border-amber-300 shadow-2xs'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
          <span>Avg Purchase Cost</span>
          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
        </div>
        <div className="text-2xl font-bold tracking-tight text-slate-900 font-mono">
          SAR {metrics.avgPurchaseCost.toFixed(2)}
        </div>
        <div className="mt-1 text-[11px] text-slate-500 flex items-center justify-between">
          <span>{metrics.itemsWithCostCount.toLocaleString()} costs active</span>
          {metrics.missingCostCount > 0 && (
            <span className="text-amber-700 font-semibold">({metrics.missingCostCount} unconfirmed)</span>
          )}
        </div>
      </button>

      {/* 4. Competitors Undercutting */}
      <button
        onClick={() => onFilterIssue?.(activeIssueFilter === 'undercut' ? 'all' : 'undercut')}
        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
          activeIssueFilter === 'undercut'
            ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-200 shadow-xs'
            : 'bg-white border-slate-200 hover:border-rose-300 shadow-2xs'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-medium text-rose-700 mb-1">
          <span>Undercut by Competitors</span>
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
        </div>
        <div className="text-2xl font-bold tracking-tight text-rose-700 font-mono">
          {metrics.undercutCount.toLocaleString()}
        </div>
        <div className="mt-1 text-[11px] text-rose-600 font-medium">
          Price below your offer →
        </div>
      </button>

      {/* 4. Margin Risk Alert */}
      <button
        onClick={() => onFilterIssue?.(activeIssueFilter === 'margin_risk' ? 'all' : 'margin_risk')}
        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
          activeIssueFilter === 'margin_risk'
            ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-200 shadow-xs'
            : 'bg-white border-slate-200 hover:border-amber-300 shadow-2xs'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-medium text-amber-800 mb-1">
          <span>Below Break-Even Risk</span>
          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
        </div>
        <div className="text-2xl font-bold tracking-tight text-amber-800 font-mono">
          {metrics.marginRiskCount.toLocaleString()}
        </div>
        <div className="mt-1 text-[11px] text-amber-700 font-medium">
          Do NOT match price →
        </div>
      </button>

      {/* 5. Suppressed Buy Box */}
      <button
        onClick={() => onFilterIssue?.(activeIssueFilter === 'suppressed' ? 'all' : 'suppressed')}
        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
          activeIssueFilter === 'suppressed'
            ? 'bg-slate-100 border-slate-400 ring-2 ring-slate-300 shadow-xs'
            : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
        }`}
      >
        <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-1">
          <span>Suppressed Buy Box</span>
          <span className="w-2 h-2 rounded-full bg-slate-400"></span>
        </div>
        <div className="text-2xl font-bold tracking-tight text-slate-800 font-mono">
          {metrics.buyBoxSuppressedCount.toLocaleString()}
        </div>
        <div className="mt-1 text-[11px] text-slate-500">
          No featured offer winner
        </div>
      </button>

      {/* 6. Price Benchmark Average */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-1">
          <span>Avg My Price vs Lowest</span>
          <span className="w-2 h-2 rounded-full bg-blue-500"></span>
        </div>
        <div className="text-lg font-bold tracking-tight text-slate-900 font-mono flex items-baseline gap-1">
          <span>SAR {metrics.avgYourPrice.toFixed(1)}</span>
          <span className="text-xs font-normal text-slate-400">/</span>
          <span className="text-sm font-semibold text-slate-600">SAR {metrics.avgLowestPrice.toFixed(1)}</span>
        </div>
        <div className="mt-1 text-[11px] text-slate-500">
          Buy Box avg: <span className="font-semibold text-slate-700">SAR {metrics.avgBuyBoxPrice.toFixed(1)}</span>
        </div>
      </div>
    </div>
  );
};
