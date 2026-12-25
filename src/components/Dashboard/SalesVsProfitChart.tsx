import React, { useState } from 'react';
import { DailyFinancialData, WeeklyFinancialData, MonthlyFinancialData } from '../../types';
import { formatSAR } from '../../services/calculations';

interface SalesVsProfitChartProps {
  dailyData: DailyFinancialData[];
  weeklyData: WeeklyFinancialData[];
  monthlyData: MonthlyFinancialData[];
}

type FrequencyMode = 'daily' | 'weekly' | 'monthly';

export const SalesVsProfitChart: React.FC<SalesVsProfitChartProps> = ({
  dailyData,
  weeklyData,
  monthlyData,
}) => {
  const [mode, setMode] = useState<FrequencyMode>('daily');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Normalize data for current mode
  const currentData =
    mode === 'daily'
      ? dailyData.map((d) => ({
          key: d.date,
          label: d.label,
          sales: d.sales,
          profit: d.netProfit,
          cogs: d.purchaseCost,
          fees: d.fees,
          margin: d.sales !== 0 ? (d.netProfit / d.sales) * 100 : 0,
        }))
      : mode === 'weekly'
      ? weeklyData.map((w) => ({
          key: w.week,
          label: w.label,
          sales: w.sales,
          profit: w.netProfit,
          cogs: w.purchaseCost,
          fees: w.fees,
          margin: w.marginPercent,
        }))
      : monthlyData.map((m) => ({
          key: m.month,
          label: m.label,
          sales: m.sales,
          profit: m.netProfit,
          cogs: m.purchaseCost,
          fees: m.sales - m.settlement, // approximate fees
          margin: m.marginPercent,
        }));

  if (currentData.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500 text-xs">
        No sales vs net profit records available for this period.
      </div>
    );
  }

  // Aggregate totals
  const totalSales = currentData.reduce((sum, d) => sum + d.sales, 0);
  const totalProfit = currentData.reduce((sum, d) => sum + d.profit, 0);
  const avgMargin = totalSales > 0 ? (totalProfit / totalSales) * 100 : 0;

  // Chart layout
  const chartHeight = 220;
  const paddingX = 45;
  const paddingY = 25;
  const innerHeight = chartHeight - paddingY * 2;

  const barPairWidth = Math.max(16, Math.min(36, 600 / (currentData.length || 1)));
  const singleBarWidth = barPairWidth * 0.45;
  const barGap = Math.max(8, Math.min(20, barPairWidth * 0.5));
  const totalContentWidth = Math.max(680, paddingX * 2 + currentData.length * (barPairWidth + barGap));

  // Scale
  const maxSales = Math.max(...currentData.map((d) => d.sales), 10);
  const minProfit = Math.min(...currentData.map((d) => d.profit), 0);
  const maxVal = maxSales * 1.15;
  const minVal = minProfit < 0 ? minProfit * 1.15 : 0;
  const range = maxVal - minVal || 1;

  const zeroY = paddingY + innerHeight * (maxVal / range);

  const getY = (val: number) => {
    return paddingY + innerHeight * ((maxVal - val) / range);
  };

  const hoveredItem = hoveredIdx !== null ? currentData[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Header with Mode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Gross Sales vs Net Profit</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Direct comparison of top-line revenue vs bottom-line retained earnings in SAR
          </p>
        </div>

        {/* Comparison frequency selector */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            onClick={() => {
              setMode('daily');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'daily' ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily ({dailyData.length})
          </button>
          <button
            onClick={() => {
              setMode('weekly');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'weekly' ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Weekly ({weeklyData.length})
          </button>
          <button
            onClick={() => {
              setMode('monthly');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'monthly' ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly ({monthlyData.length})
          </button>
        </div>
      </div>

      {/* Aggregate Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 py-3 px-3.5 my-3 bg-slate-50 rounded-lg text-xs border border-slate-100">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-slate-400 inline-block"></span>
            <span className="text-slate-600">Total Sales:</span>
            <strong className="text-slate-900 font-mono">{formatSAR(totalSales)}</strong>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block"></span>
            <span className="text-slate-600">Net Profit:</span>
            <strong className={`font-mono ${totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              {formatSAR(totalProfit, { showSign: true })}
            </strong>
          </div>
        </div>

        <div className="text-slate-600">
          Average Margin:{' '}
          <strong className="text-slate-900 font-mono">{avgMargin.toFixed(1)}%</strong>
        </div>
      </div>

      {/* Hover Info */}
      <div className="min-h-7 flex items-center justify-between text-xs mb-2 px-1">
        {hoveredItem ? (
          <div className="flex flex-wrap items-center gap-3 bg-slate-900 text-white px-3 py-1.5 rounded-md font-mono text-[11px] shadow-sm animate-in fade-in duration-100">
            <span className="font-semibold text-slate-200">{hoveredItem.label}:</span>
            <span>Sales: {formatSAR(hoveredItem.sales)}</span>
            <span className="text-slate-400">|</span>
            <span>
              Net Profit:{' '}
              <strong className={hoveredItem.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {formatSAR(hoveredItem.profit, { showSign: true })}
              </strong>
            </span>
            <span className="text-slate-400">|</span>
            <span>Margin: {hoveredItem.margin.toFixed(1)}%</span>
            {hoveredItem.cogs > 0 && (
              <>
                <span className="text-slate-400">|</span>
                <span>COGS: {formatSAR(hoveredItem.cogs)}</span>
              </>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-slate-400 italic">
            Hover over any period to compare gross sales vs actual net profit
          </span>
        )}
      </div>

      {/* SVG Canvas */}
      <div className="w-full overflow-x-auto pb-2">
        <svg
          viewBox={`0 0 ${totalContentWidth} ${chartHeight}`}
          className="h-60 select-none mx-auto"
          style={{ width: `${totalContentWidth}px`, minWidth: '100%' }}
        >
          {/* Grid lines */}
          <line x1={paddingX} y1={paddingY} x2={totalContentWidth - 20} y2={paddingY} stroke="#f1f5f9" strokeWidth="1" />
          <line
            x1={paddingX}
            y1={paddingY + innerHeight}
            x2={totalContentWidth - 20}
            y2={paddingY + innerHeight}
            stroke="#f1f5f9"
            strokeWidth="1"
          />
          <line
            x1={paddingX}
            y1={zeroY}
            x2={totalContentWidth - 20}
            y2={zeroY}
            stroke="#cbd5e1"
            strokeWidth="1"
            strokeDasharray="4 3"
          />

          {/* Y-axis */}
          <text x={paddingX - 8} y={paddingY + 4} textAnchor="end" className="text-[10px] fill-slate-400 font-mono">
            {formatSAR(maxVal, { decimals: 0 })}
          </text>
          <text x={paddingX - 8} y={zeroY + 3} textAnchor="end" className="text-[10px] fill-slate-500 font-mono">
            0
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

          {/* Paired Bars: Sales (Slate) & Net Profit (Emerald / Rose) */}
          {currentData.map((d, idx) => {
            const groupX = paddingX + idx * (barPairWidth + barGap);
            const salesX = groupX;
            const profitX = groupX + singleBarWidth;

            const salesY = getY(d.sales);
            const salesHeight = Math.max(2, Math.abs(zeroY - salesY));

            const isPositiveProfit = d.profit >= 0;
            const profitY = isPositiveProfit ? getY(d.profit) : zeroY;
            const profitHeight = Math.max(2, Math.abs(zeroY - getY(d.profit)));

            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={d.key}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Background hover highlight */}
                <rect
                  x={groupX - barGap / 4}
                  y={paddingY}
                  width={barPairWidth + barGap / 2}
                  height={innerHeight}
                  fill={isHovered ? '#f1f5f9' : 'transparent'}
                />

                {/* Sales Bar */}
                <rect
                  x={salesX}
                  y={salesY}
                  width={singleBarWidth}
                  height={salesHeight}
                  rx={2}
                  fill="#94a3b8"
                  opacity={hoveredIdx !== null && !isHovered ? 0.4 : 0.85}
                />

                {/* Profit Bar */}
                <rect
                  x={profitX}
                  y={profitY}
                  width={singleBarWidth}
                  height={profitHeight}
                  rx={2}
                  fill={isPositiveProfit ? '#059669' : '#e11d48'}
                  opacity={hoveredIdx !== null && !isHovered ? 0.4 : 1}
                  stroke={isHovered ? '#0f172a' : 'transparent'}
                  strokeWidth={isHovered ? 1.5 : 0}
                />

                {/* X label */}
                {(currentData.length <= 14 || idx % Math.ceil(currentData.length / 10) === 0) && (
                  <text
                    x={groupX + barPairWidth / 2}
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
