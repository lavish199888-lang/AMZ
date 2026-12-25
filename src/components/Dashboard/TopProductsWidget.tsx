import React from 'react';
import { SkuProfitabilityRecord } from '../../types';
import { formatSAR } from '../../services/calculations';

interface TopProductsWidgetProps {
  products: SkuProfitabilityRecord[];
  onSelectSku?: (sku: string) => void;
}

export const TopProductsWidget: React.FC<TopProductsWidgetProps> = ({ products, onSelectSku }) => {
  // Sort by net profit descending
  const sorted = [...products].sort((a, b) => b.netProfit - a.netProfit).slice(0, 5);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Top FMCG Products by Profit</h3>
          <p className="text-xs text-slate-500 mt-0.5">Ranked by actual net margin after Amazon fees &amp; COGS</p>
        </div>
        <span className="text-xs text-slate-400 font-mono">Top {sorted.length}</span>
      </div>

      <div className="divide-y divide-slate-100 mt-2">
        {sorted.map((item, idx) => {
          const isPositive = item.netProfit >= 0;
          return (
            <div
              key={item.sku}
              onClick={() => onSelectSku && onSelectSku(item.sku)}
              className="py-3 flex items-center justify-between gap-4 hover:bg-slate-50/80 px-2 rounded-lg transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-mono font-semibold text-slate-400 w-4 text-center shrink-0">
                  #{idx + 1}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900 truncate">{item.sku}</span>
                    <span className="text-[11px] text-slate-400 font-mono shrink-0">
                      {item.unitsSold} units
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate max-w-sm mt-0.5">{item.title}</p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span
                  className={`text-sm font-bold font-mono tabular-nums block ${
                    isPositive ? 'text-slate-900' : 'text-rose-600'
                  }`}
                >
                  {formatSAR(item.netProfit)}
                </span>
                <span
                  className={`text-[11px] font-mono tabular-nums block mt-0.5 ${
                    isPositive ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {item.marginPercent}% margin
                </span>
              </div>
            </div>
          );
        })}

        {sorted.length === 0 && (
          <div className="py-6 text-center text-xs text-slate-500">No SKU data available for this range.</div>
        )}
      </div>
    </div>
  );
};
