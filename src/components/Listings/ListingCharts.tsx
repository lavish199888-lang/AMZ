import React, { useMemo } from 'react';
import { AmazonListingItem, ListingSummaryMetrics } from '../../types';

interface ListingChartsProps {
  items: AmazonListingItem[];
  metrics: ListingSummaryMetrics;
  onSelectBrand?: (brand: string) => void;
  selectedBrand?: string;
}

export const ListingCharts: React.FC<ListingChartsProps> = ({
  items,
  metrics,
  onSelectBrand,
  selectedBrand,
}) => {
  // 1. Price Spread Buckets (for active listings with lowest price available)
  const priceSpread = useMemo(() => {
    let deepUndercut = 0; // > 30% cheaper
    let moderateUndercut = 0; // 15 - 30% cheaper
    let slightUndercut = 0; // 1 - 15% cheaper
    let matchedPrice = 0; // 0% diff
    let competitorHigher = 0; // competitor is more expensive

    for (const item of items) {
      if (item.diffVsLowestPct === null) continue;
      const pct = item.diffVsLowestPct;
      if (pct < -30) deepUndercut++;
      else if (pct < -15) moderateUndercut++;
      else if (pct < -0.5) slightUndercut++;
      else if (pct <= 0.5) matchedPrice++;
      else competitorHigher++;
    }

    const totalWithLowest = deepUndercut + moderateUndercut + slightUndercut + matchedPrice + competitorHigher;

    return {
      deepUndercut,
      moderateUndercut,
      slightUndercut,
      matchedPrice,
      competitorHigher,
      totalWithLowest,
    };
  }, [items]);

  // 2. Top Brands with Undercut Pressure
  const topUndercutBrands = useMemo(() => {
    const map = new Map<string, { total: number; undercut: number; winning: number }>();
    for (const item of items) {
      if (item.brand === 'Other') continue;
      const existing = map.get(item.brand) || { total: 0, undercut: 0, winning: 0 };
      existing.total++;
      if (item.isUndercutByCompetitor) existing.undercut++;
      if (item.buyBoxStatus === 'Winning') existing.winning++;
      map.set(item.brand, existing);
    }

    return Array.from(map.entries())
      .map(([brand, stats]) => ({
        brand,
        ...stats,
        undercutRate: Math.round((stats.undercut / stats.total) * 100),
      }))
      .filter((b) => b.total >= 10)
      .sort((a, b) => b.undercut - a.undercut)
      .slice(0, 6);
  }, [items]);

  const winningPct = metrics.buyBoxAvailableCount > 0
    ? Math.round((metrics.buyBoxWinningCount / metrics.buyBoxAvailableCount) * 100)
    : 0;
  const losingPct = metrics.buyBoxAvailableCount > 0
    ? Math.round((metrics.buyBoxLosingCount / metrics.buyBoxAvailableCount) * 100)
    : 0;
  const pricedBelowPct = metrics.buyBoxAvailableCount > 0
    ? Math.round((metrics.buyBoxPricedBelowCount / metrics.buyBoxAvailableCount) * 100)
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
      {/* Chart 1: Buy Box Status & Market Share */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Buy Box Status Distribution</h3>
            <span className="text-[11px] font-medium text-slate-500">
              {metrics.buyBoxAvailableCount.toLocaleString()} with Buy Box
            </span>
          </div>

          {/* Segmented Bar */}
          <div className="h-4 w-full bg-slate-100 rounded-full overflow-hidden flex mb-4">
            <div
              style={{ width: `${winningPct}%` }}
              className="bg-emerald-600 transition-all hover:bg-emerald-500"
              title={`Winning Buy Box: ${metrics.buyBoxWinningCount} (${winningPct}%)`}
            />
            <div
              style={{ width: `${losingPct}%` }}
              className="bg-rose-500 transition-all hover:bg-rose-400"
              title={`Competitor Winning: ${metrics.buyBoxLosingCount} (${losingPct}%)`}
            />
            <div
              style={{ width: `${pricedBelowPct}%` }}
              className="bg-blue-500 transition-all hover:bg-blue-400"
              title={`Priced Below BB: ${metrics.buyBoxPricedBelowCount} (${pricedBelowPct}%)`}
            />
          </div>

          {/* Legend Items */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span className="text-slate-700 font-medium">You (Winning Buy Box)</span>
              </div>
              <div className="font-mono text-slate-900 font-semibold">
                {metrics.buyBoxWinningCount.toLocaleString()} ({winningPct}%)
              </div>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                <span className="text-slate-700 font-medium">Competitor Winning (Undercut)</span>
              </div>
              <div className="font-mono text-slate-900 font-semibold">
                {metrics.buyBoxLosingCount.toLocaleString()} ({losingPct}%)
              </div>
            </div>

            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                <span className="text-slate-700 font-medium">Priced Below Buy Box</span>
              </div>
              <div className="font-mono text-slate-900 font-semibold">
                {metrics.buyBoxPricedBelowCount.toLocaleString()} ({pricedBelowPct}%)
              </div>
            </div>

            <div className="flex items-center justify-between py-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span>
                <span className="text-slate-600">Suppressed (No Featured Offer)</span>
              </div>
              <div className="font-mono text-slate-600 font-medium">
                {metrics.buyBoxSuppressedCount.toLocaleString()}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Target: Maintain 65%+ win rate</span>
          <span className="font-semibold text-emerald-700">{winningPct >= 65 ? 'On Target' : 'Action Needed'}</span>
        </div>
      </div>

      {/* Chart 2: Competitor Undercut Variance */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Competitor Price Gap Spread</h3>
            <span className="text-[11px] font-medium text-slate-500">
              {priceSpread.totalWithLowest.toLocaleString()} listings analyzed
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            {/* >30% cheaper */}
            <div>
              <div className="flex justify-between text-slate-700 mb-1">
                <span className="text-rose-700 font-medium">Competitor &gt;30% Cheaper</span>
                <span className="font-mono font-semibold text-slate-900">{priceSpread.deepUndercut}</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${priceSpread.totalWithLowest ? (priceSpread.deepUndercut / priceSpread.totalWithLowest) * 100 : 0}%` }}
                  className="h-full bg-rose-600 rounded-full"
                />
              </div>
            </div>

            {/* 15-30% cheaper */}
            <div>
              <div className="flex justify-between text-slate-700 mb-1">
                <span className="text-rose-600 font-medium">Competitor 15% - 30% Cheaper</span>
                <span className="font-mono font-semibold text-slate-900">{priceSpread.moderateUndercut}</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${priceSpread.totalWithLowest ? (priceSpread.moderateUndercut / priceSpread.totalWithLowest) * 100 : 0}%` }}
                  className="h-full bg-rose-400 rounded-full"
                />
              </div>
            </div>

            {/* 1-15% cheaper */}
            <div>
              <div className="flex justify-between text-slate-700 mb-1">
                <span className="text-amber-700 font-medium">Competitor 1% - 15% Cheaper</span>
                <span className="font-mono font-semibold text-slate-900">{priceSpread.slightUndercut}</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${priceSpread.totalWithLowest ? (priceSpread.slightUndercut / priceSpread.totalWithLowest) * 100 : 0}%` }}
                  className="h-full bg-amber-500 rounded-full"
                />
              </div>
            </div>

            {/* Matched */}
            <div>
              <div className="flex justify-between text-slate-700 mb-1">
                <span className="text-emerald-700 font-medium">Exact Price Match (Winning)</span>
                <span className="font-mono font-semibold text-slate-900">{priceSpread.matchedPrice}</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${priceSpread.totalWithLowest ? (priceSpread.matchedPrice / priceSpread.totalWithLowest) * 100 : 0}%` }}
                  className="h-full bg-emerald-500 rounded-full"
                />
              </div>
            </div>

            {/* Higher */}
            <div>
              <div className="flex justify-between text-slate-700 mb-1">
                <span className="text-blue-700 font-medium">Competitor More Expensive</span>
                <span className="font-mono font-semibold text-slate-900">{priceSpread.competitorHigher}</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${priceSpread.totalWithLowest ? (priceSpread.competitorHigher / priceSpread.totalWithLowest) * 100 : 0}%` }}
                  className="h-full bg-blue-500 rounded-full"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
          Tip: Match 1-15% gap products first to reclaim Buy Box with minimal margin sacrifice.
        </div>
      </div>

      {/* Chart 3: Top Undercut Brands */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Top Brands Under Price Pressure</h3>
            <span className="text-[11px] font-medium text-slate-500">Click brand to filter</span>
          </div>

          <div className="space-y-2 text-xs">
            {topUndercutBrands.map((b) => {
              const isSelected = selectedBrand === b.brand;
              return (
                <button
                  key={b.brand}
                  onClick={() => onSelectBrand?.(isSelected ? '' : b.brand)}
                  className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white font-medium'
                      : 'hover:bg-slate-50 border border-slate-100 text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-rose-500'}`}></span>
                    <span className="font-medium truncate max-w-[130px]">{b.brand}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-mono ${isSelected ? 'text-rose-200' : 'text-rose-600'}`}>
                      {b.undercut} undercut
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${isSelected ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-600'}`}>
                      {b.total} total
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between items-center">
          <span>Active brand filters:</span>
          {selectedBrand ? (
            <button
              onClick={() => onSelectBrand?.('')}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              Clear filter ({selectedBrand})
            </button>
          ) : (
            <span className="text-slate-400">None</span>
          )}
        </div>
      </div>
    </div>
  );
};
