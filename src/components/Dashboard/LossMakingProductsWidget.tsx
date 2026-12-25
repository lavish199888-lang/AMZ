import React from 'react';
import { SkuProfitabilityRecord } from '../../types';
import { formatSAR } from '../../services/calculations';

interface LossMakingProductsWidgetProps {
  products: SkuProfitabilityRecord[];
  onSelectSku?: (sku: string) => void;
}

export const LossMakingProductsWidget: React.FC<LossMakingProductsWidgetProps> = ({
  products,
  onSelectSku,
}) => {
  // Filter for loss-making products and sort by worst loss first
  const lossProducts = products
    .filter((p) => p.netProfit < 0)
    .sort((a, b) => a.netProfit - b.netProfit);

  const totalLoss = lossProducts.reduce((sum, p) => sum + p.netProfit, 0);

  return (
    <div className="bg-white rounded-xl border border-rose-200 p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-rose-100">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-rose-950">Loss-Making Products</h3>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                lossProducts.length > 0
                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              {lossProducts.length} {lossProducts.length === 1 ? 'Product' : 'Products'} in Red
            </span>
          </div>
          <p className="text-xs text-rose-800/80 mt-0.5">
            Products with negative net margins caused by Amazon fee drag, returns, or unoptimized purchase cost
          </p>
        </div>

        {lossProducts.length > 0 && (
          <div className="text-right text-xs">
            <span className="text-rose-700">Cumulative Loss:</span>{' '}
            <strong className="text-rose-600 font-mono font-bold text-sm">
              {formatSAR(totalLoss, { showSign: true })}
            </strong>
          </div>
        )}
      </div>

      {/* Loss List */}
      <div className="divide-y divide-rose-100 mt-2">
        {lossProducts.map((item) => {
          // Identify root causes
          const isFeeHeavy = item.totalSales > 0 && Math.abs(item.totalAmazonFees) > item.totalSales * 0.4;
          const isHighReturns = item.returnRate > 10;
          const isHighCost = item.totalSales > 0 && item.totalPurchaseCost > item.totalSales * 0.6;

          return (
            <div
              key={item.sku}
              onClick={() => onSelectSku && onSelectSku(item.sku)}
              className="py-3 px-2 rounded-lg hover:bg-rose-50/60 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-3">
                {/* Details */}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-rose-950 group-hover:underline truncate">
                      {item.sku}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {item.unitsSold} sold
                      {item.refundedUnits > 0 && ` · ${item.refundedUnits} refunded`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate max-w-md mt-0.5" title={item.title}>
                    {item.title}
                  </p>

                  {/* Diagnostic Badges */}
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap text-[10px] font-medium">
                    {isHighReturns && (
                      <span className="bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.5 rounded">
                        High Returns ({item.returnRate}%)
                      </span>
                    )}
                    {isFeeHeavy && (
                      <span className="bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded">
                        Heavy Amazon Fees ({formatSAR(item.totalAmazonFees)})
                      </span>
                    )}
                    {isHighCost && (
                      <span className="bg-purple-100 text-purple-900 border border-purple-300 px-1.5 py-0.5 rounded">
                        High Purchase Cost ({formatSAR(item.totalPurchaseCost)})
                      </span>
                    )}
                    {!isHighReturns && !isFeeHeavy && !isHighCost && (
                      <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                        Negative margin per unit
                      </span>
                    )}
                  </div>
                </div>

                {/* Net Loss & Breakdown */}
                <div className="text-right shrink-0">
                  <span className="text-sm font-bold font-mono tabular-nums text-rose-600 block">
                    {formatSAR(item.netProfit, { showSign: true })}
                  </span>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      Sales: {formatSAR(item.totalSales)}
                    </span>
                    <span className="text-[11px] font-bold font-mono text-rose-700 bg-rose-100 px-1.5 py-0.2 rounded">
                      {item.marginPercent}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {lossProducts.length === 0 && (
          <div className="py-8 text-center text-xs space-y-2">
            <div className="w-9 h-9 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-base">
              ✓
            </div>
            <p className="font-semibold text-slate-800">Zero Loss-Making Products</p>
            <p className="text-slate-500 max-w-sm mx-auto text-[11px]">
              All products in this date range are operating with positive net profit after accounting for COGS and Amazon fees.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
