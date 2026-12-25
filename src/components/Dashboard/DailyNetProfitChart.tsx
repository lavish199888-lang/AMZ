import React, { useState } from 'react';
import { DailyFinancialData } from '../../types';
import { formatSAR } from '../../services/calculations';

interface DailyNetProfitChartProps {
  dailyData: DailyFinancialData[];
}

export const DailyNetProfitChart: React.FC<DailyNetProfitChartProps> = ({ dailyData }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (dailyData.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
        No daily profit records available for this period.
      </div>
    );
  }

  // Summary calculations
  let profitableDays = 0;
  let lossDays = 0;
  let totalProfit = 0;
  let bestDay: DailyFinancialData | null = null;
  let worstDay: DailyFinancialData | null = null;

  for (const d of dailyData) {
    totalProfit += d.netProfit;
    if (d.netProfit >= 0) {
      profitableDays++;
    } else {
      lossDays++;
    }
    if (!bestDay || d.netProfit > bestDay.netProfit) bestDay = d;
    if (!worstDay || d.netProfit < worstDay.netProfit) worstDay = d;
  }

  // Chart layout dimensions
  const barWidth = Math.max(14, Math.min(28, 640 / (dailyData.length || 1)));
  const barGap = Math.max(6, Math.min(14, barWidth * 0.4));
  const paddingX = 45;
  const paddingY = 24;
  const chartHeight = 220;
  const innerHeight = chartHeight - paddingY * 2;
  const totalContentWidth = Math.max(680, paddingX * 2 + dailyData.length * (barWidth + barGap));

  // Determine scale
  const maxProfit = Math.max(...dailyData.map((d) => d.netProfit), 10);
  const minProfit = Math.min(...dailyData.map((d) => d.netProfit), -10);

  // Buffer scales
  const maxVal = Math.max(10, maxProfit * 1.15);
  const minVal = Math.min(0, minProfit < 0 ? minProfit * 1.15 : 0);
  const range = maxVal - minVal || 1;

  // Zero line position
  const zeroY = paddingY + innerHeight * (maxVal / range);

  const getY = (val: number) => {
    return paddingY + innerHeight * ((maxVal - val) / range);
  };

  const hoveredItem = hoveredIdx !== null ? dailyData[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">Daily Net Profit &amp; Loss</h3>
            <span className="text-[11px] font-medium text-slate-500 font-mono">
              ({dailyData.length} active {dailyData.length === 1 ? 'day' : 'days'})
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Date-wise bottom-line profit after product purchase cost, Amazon referral, and FBA fees
          </p>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-xs font-medium">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block shadow-2xs"></span>
            <span className="text-slate-700">Profit Day ({profitableDays})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-rose-500 inline-block shadow-2xs"></span>
            <span className="text-slate-700">Loss Day ({lossDays})</span>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 bg-slate-50/70 p-3 rounded-lg border border-slate-100">
        <div>
          <span className="text-[11px] text-slate-500 block">Period Net Profit</span>
          <span
            className={`text-sm font-bold font-mono tabular-nums mt-0.5 block ${
              totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {formatSAR(totalProfit, { showSign: true })}
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Win Rate</span>
          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5 block">
            {dailyData.length > 0 ? ((profitableDays / dailyData.length) * 100).toFixed(0) : 0}% profitable
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Best Profit Day</span>
          <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-0.5 block truncate">
            {bestDay ? `${bestDay.label} (${formatSAR(bestDay.netProfit)})` : 'N/A'}
          </span>
        </div>
        <div>
          <span className="text-[11px] text-slate-500 block">Lowest / Loss Day</span>
          <span className="text-sm font-bold font-mono tabular-nums text-rose-600 mt-0.5 block truncate">
            {worstDay ? `${worstDay.label} (${formatSAR(worstDay.netProfit)})` : 'N/A'}
          </span>
        </div>
      </div>

      {/* Tooltip Hover Display */}
      <div className="min-h-7 flex items-center justify-between text-xs mb-2 px-1">
        {hoveredItem ? (
          <div className="flex flex-wrap items-center gap-3 bg-slate-900 text-white px-3 py-1.5 rounded-md font-mono text-[11px] shadow-sm animate-in fade-in duration-100">
            <span className="font-semibold text-slate-200">{hoveredItem.label}:</span>
            <span>
              Net Profit:{' '}
              <strong className={hoveredItem.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {formatSAR(hoveredItem.netProfit, { showSign: true })}
              </strong>
            </span>
            <span className="text-slate-400">|</span>
            <span>Sales: {formatSAR(hoveredItem.sales)}</span>
            <span className="text-slate-400">|</span>
            <span>COGS: {formatSAR(hoveredItem.purchaseCost)}</span>
            <span className="text-slate-400">|</span>
            <span>Amazon Fees: {formatSAR(hoveredItem.fees)}</span>
            <span className="text-slate-400">|</span>
            <span>{hoveredItem.orderCount} Orders</span>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400 italic">
            Hover over any bar to inspect exact daily profit, COGS &amp; Amazon fee ledger
          </span>
        )}
      </div>

      {/* Scrollable Chart View */}
      <div className="w-full overflow-x-auto pb-2">
        <svg
          viewBox={`0 0 ${totalContentWidth} ${chartHeight}`}
          className="h-60 select-none mx-auto"
          style={{ width: `${totalContentWidth}px`, minWidth: '100%' }}
        >
          {/* Grid lines */}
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
            stroke="#f1f5f9"
            strokeWidth="1"
          />

          {/* Zero baseline (highlighted) */}
          <line
            x1={paddingX}
            y1={zeroY}
            x2={totalContentWidth - 20}
            y2={zeroY}
            stroke="#94a3b8"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />

          {/* Y-axis labels */}
          <text x={paddingX - 8} y={paddingY + 4} textAnchor="end" className="text-[10px] fill-slate-400 font-mono">
            {formatSAR(maxVal, { decimals: 0 })}
          </text>
          <text x={paddingX - 8} y={zeroY + 3} textAnchor="end" className="text-[10px] fill-slate-600 font-mono font-semibold">
            0 SAR
          </text>
          {minVal < 0 && (
            <text
              x={paddingX - 8}
              y={paddingY + innerHeight}
              textAnchor="end"
              className="text-[10px] fill-rose-500 font-mono"
            >
              {formatSAR(minVal, { decimals: 0 })}
            </text>
          )}

          {/* Bars */}
          {dailyData.map((d, idx) => {
            const x = paddingX + idx * (barWidth + barGap);
            const isProfit = d.netProfit >= 0;
            const barY = isProfit ? getY(d.netProfit) : zeroY;
            const height = Math.max(3, Math.abs(zeroY - getY(d.netProfit)));
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={d.date}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Background hover column */}
                <rect
                  x={x - barGap / 2}
                  y={paddingY}
                  width={barWidth + barGap}
                  height={innerHeight}
                  fill={isHovered ? '#f8fafc' : 'transparent'}
                />

                {/* Actual profit/loss bar */}
                <rect
                  x={x}
                  y={barY}
                  width={barWidth}
                  height={height}
                  rx={2}
                  fill={isProfit ? '#10b981' : '#ef4444'}
                  opacity={hoveredIdx !== null && !isHovered ? 0.45 : 1}
                  className="transition-all duration-150"
                  stroke={isHovered ? '#0f172a' : 'transparent'}
                  strokeWidth={isHovered ? 1.5 : 0}
                />

                {/* Day label */}
                {(dailyData.length <= 15 || idx % Math.ceil(dailyData.length / 12) === 0) && (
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
  );
};
