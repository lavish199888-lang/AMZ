import React, { useState } from 'react';
import { TransactionTypeBreakdownItem } from '../../types';
import { formatSAR } from '../../services/calculations';

interface TransactionTypeBreakdownChartProps {
  typeData: TransactionTypeBreakdownItem[];
  totalTransactionsCount: number;
}

export const TransactionTypeBreakdownChart: React.FC<TransactionTypeBreakdownChartProps> = ({
  typeData,
  totalTransactionsCount,
}) => {
  const [activeType, setActiveType] = useState<string | null>(null);

  if (totalTransactionsCount === 0 || typeData.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
        No transaction records available to categorize.
      </div>
    );
  }

  // Summary counts
  const ordersItem = typeData.find((t) => t.type === 'Order');
  const refundsItem = typeData.find((t) => t.type === 'Refund');
  const adjustmentsItem = typeData.find((t) => t.type === 'Adjustment');
  const serviceFeesItem = typeData.find((t) => t.type === 'Service Fee');

  const orderCount = ordersItem?.count || 0;
  const refundCount = refundsItem?.count || 0;
  const refundRate = orderCount + refundCount > 0 ? ((refundCount / (orderCount + refundCount)) * 100).toFixed(1) : '0';

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">Transaction Type Composition</h3>
            <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md font-mono">
              {totalTransactionsCount} Total Events
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Breakdown across Orders, Customer Refunds, Inventory Adjustments &amp; Service Charges
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-slate-500">
            Refund Rate:{' '}
            <strong className={Number(refundRate) > 5 ? 'text-rose-600 font-mono' : 'text-slate-900 font-mono'}>
              {refundRate}%
            </strong>
          </span>
        </div>
      </div>

      {/* Proportional Segmented Bar */}
      <div className="my-4">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
          <span>Type Volume Distribution</span>
          <span className="text-[11px] text-slate-400">Click or hover segment to highlight</span>
        </div>
        <div className="w-full bg-slate-100 h-4 rounded-lg overflow-hidden flex shadow-2xs">
          {typeData.map((item) => {
            const isHovered = activeType === item.type;
            return (
              <div
                key={item.type}
                onMouseEnter={() => setActiveType(item.type)}
                onMouseLeave={() => setActiveType(null)}
                className="h-full transition-all duration-200 cursor-pointer relative"
                style={{
                  width: `${item.percentageOfCount}%`,
                  backgroundColor: item.color,
                  opacity: activeType && !isHovered ? 0.35 : 1,
                }}
                title={`${item.type}: ${item.count} (${item.percentageOfCount}%)`}
              />
            );
          })}
        </div>
      </div>

      {/* Detailed Type Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
        {typeData.map((item) => {
          const isSelected = activeType === item.type;
          const isPositiveProfit = item.netProfit >= 0;

          return (
            <div
              key={item.type}
              onMouseEnter={() => setActiveType(item.type)}
              onMouseLeave={() => setActiveType(null)}
              className={`p-3 rounded-lg border transition-all cursor-pointer ${
                isSelected
                  ? 'border-slate-400 bg-slate-50 shadow-xs ring-1 ring-slate-400/30'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs shrink-0" style={{ backgroundColor: item.color }}></span>
                  <span className="font-bold text-slate-900">{item.type}</span>
                </div>
                <span className="font-mono text-slate-600 font-semibold text-xs">
                  {item.count} ({item.percentageOfCount}%)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] mt-2.5 pt-2 border-t border-slate-100 font-mono">
                <div>
                  <span className="text-slate-400 block text-[10px]">Gross Sales</span>
                  <span className="text-slate-800 font-medium">{formatSAR(item.totalSales)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Settlement</span>
                  <span className="text-slate-800 font-medium">{formatSAR(item.totalSettlement)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Purchase Cost</span>
                  <span className="text-slate-800 font-medium">{formatSAR(item.totalPurchaseCost)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Net Profit</span>
                  <span className={`font-bold ${isPositiveProfit ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {formatSAR(item.netProfit, { showSign: true })}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
