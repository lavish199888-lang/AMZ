import React from 'react';
import { SkuProfitabilityRecord } from '../../types';
import { formatSAR } from '../../services/calculations';

interface TopProfitableProductsWidgetProps {
  products: SkuProfitabilityRecord[];
  onSelectSku?: (sku: string) => void;
}

export const TopProfitableProductsWidget: React.FC<TopProfitableProductsWidgetProps> = ({
  products,
  onSelectSku,
}) => {
  // Filter for products with positive profit and sort descending, top 10
  const top10 = products
    .filter((p) => p.netProfit > 0)
    .sort((a, b) => b.netProfit - a.netProfit)
    .slice(0, 10);

  const maxProfit = top10.length > 0 ? top10[0].netProfit : 1;
  const totalTop10Profit = top10.reduce((sum, p) => sum + p.netProfit, 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">Top 10 Profitable Products</h3>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
              Top Performers
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Ranked by total net profit retained after COGS, Amazon referral &amp; FBA fulfillment fees
          </p>
        </div>

        {top10.length > 0 && (
          <div className="text-right text-xs">
            <span className="text-slate-400">Top 10 Profit:</span>{' '}
            <strong className="text-emerald-700 font-mono font-bold">{formatSAR(totalTop10Profit)}</strong>
          </div>
        )}
      </div>

      {/* List */}
      <div className="divide-y divide-slate-100 mt-2">
        {top10.map((item, idx) => {
          const rank = idx + 1;
          const rankBadgeColor =
            rank === 1
              ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
              : rank === 2
              ? 'bg-slate-200 text-slate-800 border-slate-300 font-bold'
              : rank === 3
              ? 'bg-orange-100 text-orange-900 border-orange-300 font-bold'
              : 'bg-slate-50 text-slate-500 border-slate-200';

          const profitShare = maxProfit > 0 ? (item.netProfit / maxProfit) * 100 : 0;

          return (
            <div
              key={item.sku}
              onClick={() => onSelectSku && onSelectSku(item.sku)}
              className="py-3 px-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-3">
                {/* Left: Rank & Product Details */}
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-md text-xs font-mono flex items-center justify-center shrink-0 border mt-0.5 ${rankBadgeColor}`}
                  >
                    #{rank}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                        {item.sku}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono shrink-0">
                        {item.unitsSold} {item.unitsSold === 1 ? 'unit' : 'units'} sold
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate max-w-md mt-0.5" title={item.title}>
                      {item.title}
                    </p>
                  </div>
                </div>

                {/* Right: Net Profit & Margin */}
                <div className="text-right shrink-0">
                  <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 block">
                    {formatSAR(item.netProfit, { showSign: true })}
                  </span>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      Sales: {formatSAR(item.totalSales, { decimals: 0 })}
                    </span>
                    <span className="text-[11px] font-semibold font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded">
                      {item.marginPercent}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Profit contribution bar */}
              <div className="mt-2 flex items-center gap-2">
                <div className="flex-1 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${profitShare}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 font-mono shrink-0">
                  {profitShare.toFixed(0)}% of #1
                </span>
              </div>
            </div>
          );
        })}

        {top10.length === 0 && (
          <div className="py-8 text-center text-xs text-slate-500">
            No products with positive net profit in this date filter.
          </div>
        )}
      </div>
    </div>
  );
};
