import React, { useState } from 'react';
import { QuantityDailyData, ProductQuantityData } from '../../types';

interface QuantitySoldChartProps {
  dailyQuantities: QuantityDailyData[];
  productQuantities: ProductQuantityData[];
  totalUnits: number;
}

export const QuantitySoldChart: React.FC<QuantitySoldChartProps> = ({
  dailyQuantities,
  productQuantities,
  totalUnits,
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'product'>('daily');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (totalUnits === 0 && dailyQuantities.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
        No unit sales recorded in this date range.
      </div>
    );
  }

  // Daily Chart sizing
  const maxDailyUnits = Math.max(...dailyQuantities.map((d) => d.units), 5);
  const chartHeight = 200;
  const paddingX = 40;
  const paddingY = 20;
  const innerHeight = chartHeight - paddingY * 2;
  const barWidth = Math.max(12, Math.min(26, 600 / (dailyQuantities.length || 1)));
  const barGap = Math.max(6, Math.min(14, barWidth * 0.4));
  const totalContentWidth = Math.max(640, paddingX * 2 + dailyQuantities.length * (barWidth + barGap));

  const getY = (units: number) => {
    const norm = maxDailyUnits > 0 ? units / (maxDailyUnits * 1.15) : 0;
    return paddingY + innerHeight - norm * innerHeight;
  };

  const hoveredDaily = hoveredIdx !== null ? dailyQuantities[hoveredIdx] : null;

  // Average units per day
  const avgUnitsPerDay =
    dailyQuantities.length > 0 ? (totalUnits / dailyQuantities.length).toFixed(1) : '0';

  // Top product by volume
  const topProduct = productQuantities.length > 0 ? productQuantities[0] : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Header with View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">Quantity Sold Analytics</h3>
            <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md font-mono">
              {totalUnits} Units
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Unit sales velocity across calendar days and individual SKU distributions
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            onClick={() => {
              setViewMode('daily');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              viewMode === 'daily'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Units Trend
          </button>
          <button
            onClick={() => {
              setViewMode('product');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              viewMode === 'product'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Product Breakdown ({productQuantities.length})
          </button>
        </div>
      </div>

      {/* Aggregate Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 my-3 bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs">
        <div>
          <span className="text-[11px] text-slate-500 block">Total Volume Sold</span>
          <span className="text-sm font-bold font-mono text-slate-900 mt-0.5 block">
            {totalUnits} units
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Daily Average Velocity</span>
          <span className="text-sm font-bold font-mono text-blue-700 mt-0.5 block">
            {avgUnitsPerDay} units / day
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Top Volume SKU</span>
          <span className="text-sm font-bold font-mono text-slate-900 mt-0.5 block truncate">
            {topProduct ? `${topProduct.sku} (${topProduct.unitsSold})` : 'N/A'}
          </span>
        </div>
      </div>

      {/* Mode 1: Daily Trend */}
      {viewMode === 'daily' && (
        <div className="mt-2">
          {/* Hover display */}
          <div className="min-h-6 flex items-center justify-between text-xs mb-2">
            {hoveredDaily ? (
              <span className="font-mono text-slate-800 bg-slate-100 px-2.5 py-1 rounded border border-slate-200">
                <strong>{hoveredDaily.label}</strong>: {hoveredDaily.units} units ({hoveredDaily.orders} orders)
              </span>
            ) : (
              <span className="text-[11px] text-slate-400 italic">
                Hover over days to view daily units shipped
              </span>
            )}
          </div>

          <div className="w-full overflow-x-auto pb-2">
            <svg
              viewBox={`0 0 ${totalContentWidth} ${chartHeight}`}
              className="h-52 select-none mx-auto"
              style={{ width: `${totalContentWidth}px`, minWidth: '100%' }}
            >
              {/* Grid line */}
              <line
                x1={paddingX}
                y1={paddingY}
                x2={totalContentWidth - 20}
                y2={paddingY}
                stroke="#f1f5f9"
                strokeWidth="1"
              />
              <line
                x1={paddingX}
                y1={paddingY + innerHeight}
                x2={totalContentWidth - 20}
                y2={paddingY + innerHeight}
                stroke="#cbd5e1"
                strokeWidth="1"
              />

              {/* Y Labels */}
              <text
                x={paddingX - 8}
                y={paddingY + 4}
                textAnchor="end"
                className="text-[10px] fill-slate-400 font-mono"
              >
                {Math.round(maxDailyUnits * 1.15)}
              </text>
              <text
                x={paddingX - 8}
                y={paddingY + innerHeight + 3}
                textAnchor="end"
                className="text-[10px] fill-slate-400 font-mono"
              >
                0
              </text>

              {/* Daily bars */}
              {dailyQuantities.map((d, idx) => {
                const x = paddingX + idx * (barWidth + barGap);
                const y = getY(d.units);
                const height = Math.max(3, paddingY + innerHeight - y);
                const isHovered = hoveredIdx === idx;

                return (
                  <g
                    key={d.date}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <rect
                      x={x - barGap / 2}
                      y={paddingY}
                      width={barWidth + barGap}
                      height={innerHeight}
                      fill={isHovered ? '#f1f5f9' : 'transparent'}
                    />

                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={height}
                      rx={2}
                      fill="#3b82f6"
                      opacity={hoveredIdx !== null && !isHovered ? 0.4 : 0.9}
                      stroke={isHovered ? '#1e3a8a' : 'transparent'}
                      strokeWidth={isHovered ? 1.5 : 0}
                    />

                    {(dailyQuantities.length <= 15 || idx % Math.ceil(dailyQuantities.length / 10) === 0) && (
                      <text
                        x={x + barWidth / 2}
                        y={chartHeight - 4}
                        textAnchor="middle"
                        className="text-[9px] fill-slate-500 font-mono"
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Mode 2: Product Breakdown */}
      {viewMode === 'product' && (
        <div className="mt-3 space-y-2.5 max-h-80 overflow-y-auto pr-1">
          {productQuantities.map((p) => {
            return (
              <div
                key={p.sku}
                className="p-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="min-w-0 pr-2">
                    <span className="font-mono font-semibold text-slate-900 block truncate">{p.sku}</span>
                    <span className="text-[11px] text-slate-500 block truncate">{p.title}</span>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <strong className="text-sm text-slate-900 block tabular-nums">{p.unitsSold} units</strong>
                    <span className="text-[10px] text-slate-500">
                      {p.percentageOfTotal}% share {p.refundedUnits > 0 && `(${p.refundedUnits} ref)`}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                  <div
                    className="bg-blue-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${p.percentageOfTotal}%` }}
                  />
                </div>
              </div>
            );
          })}

          {productQuantities.length === 0 && (
            <p className="text-xs text-slate-500 py-4 text-center">No product volume records available.</p>
          )}
        </div>
      )}
    </div>
  );
};
