import React, { useState } from 'react';
import { FeesBreakdownSummary, FeesBreakdownItem } from '../../types';
import { formatSAR } from '../../services/calculations';

interface AmazonFeesBreakdownChartProps {
  feesSummary: FeesBreakdownSummary;
}

export const AmazonFeesBreakdownChart: React.FC<AmazonFeesBreakdownChartProps> = ({ feesSummary }) => {
  const [activeItem, setActiveItem] = useState<FeesBreakdownItem | null>(null);

  const { items, totalFees, totalSales, feeToSalesRatio } = feesSummary;

  if (totalFees === 0 && items.every((i) => i.amount === 0)) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
        No Amazon fee deductions recorded for this date period.
      </div>
    );
  }

  // Calculate donut slices (SVG pie chart)
  const size = 180;
  const strokeWidth = 28;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const slices = items.map((item) => {
    const fraction = totalFees > 0 ? item.amount / totalFees : 0;
    const strokeDasharray = `${fraction * circumference} ${circumference}`;
    const strokeDashoffset = -cumulativeOffset;
    cumulativeOffset += fraction * circumference;
    return {
      ...item,
      strokeDasharray,
      strokeDashoffset,
    };
  });

  const displayItem = activeItem || items[0] || null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Amazon.sa Fees Breakdown</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Transparent breakdown of referral commissions, FBA logistics &amp; platform charges
          </p>
        </div>

        <div className="flex items-center gap-2 bg-rose-50 text-rose-800 px-3 py-1.5 rounded-lg border border-rose-200/60 text-xs font-semibold">
          <span>Total Amazon Take:</span>
          <span className="font-mono">{formatSAR(totalFees)}</span>
          <span className="text-[11px] font-normal text-rose-600">({feeToSalesRatio}% of sales)</span>
        </div>
      </div>

      {/* Main Visual Row: Donut + Detailed Cards */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center mt-5">
        {/* Left: Donut Chart with Center Display */}
        <div className="md:col-span-5 flex flex-col items-center justify-center p-3">
          <div className="relative w-44 h-44 flex items-center justify-center">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rotate-[-90deg]">
              {/* Background ring */}
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth={strokeWidth}
              />

              {/* Slices */}
              {slices.map((slice) => {
                const isHovered = activeItem?.id === slice.id;
                return (
                  <circle
                    key={slice.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={slice.strokeDasharray}
                    strokeDashoffset={slice.strokeDashoffset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setActiveItem(slice)}
                    onMouseLeave={() => setActiveItem(null)}
                  />
                );
              })}
            </svg>

            {/* Donut Center Info */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="text-[11px] text-slate-400 font-medium">Total Fees</span>
              <span className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatSAR(totalFees)}
              </span>
              {totalSales > 0 && (
                <span className="text-[10px] text-slate-500 font-mono mt-0.5">
                  {feeToSalesRatio}% load
                </span>
              )}
            </div>
          </div>

          <span className="text-[11px] text-slate-400 mt-2 text-center">
            Hover over donut slices or cards below to inspect
          </span>
        </div>

        {/* Right: Detailed Fee Ledger Cards */}
        <div className="md:col-span-7 space-y-3">
          {items.map((item) => {
            const isHovered = activeItem?.id === item.id;
            return (
              <div
                key={item.id}
                onMouseEnter={() => setActiveItem(item)}
                onMouseLeave={() => setActiveItem(null)}
                className={`p-3 rounded-lg border transition-all cursor-pointer ${
                  isHovered
                    ? 'border-slate-400 bg-slate-50 shadow-xs ring-1 ring-slate-400/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    ></span>
                    <span className="font-semibold text-slate-900">{item.name}</span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-slate-900 text-sm block">
                      {formatSAR(item.amount)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5 pt-1.5 border-t border-slate-100">
                  <span className="text-slate-400 max-w-[200px] truncate">{item.description}</span>
                  <div className="flex items-center gap-3 font-mono shrink-0">
                    <span className="font-semibold text-slate-700">{item.percentOfTotalFees}% of fees</span>
                    {totalSales > 0 && (
                      <span className="text-slate-500">({item.percentOfSales}% of sales)</span>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${item.percentOfTotalFees}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
