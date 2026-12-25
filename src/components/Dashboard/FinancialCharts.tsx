import React, { useState } from 'react';
import { DailyFinancialData, MonthlyFinancialData } from '../../types';
import { formatSAR } from '../../services/calculations';

interface FinancialChartsProps {
  dailyData: DailyFinancialData[];
  monthlyData: MonthlyFinancialData[];
}

export const FinancialCharts: React.FC<FinancialChartsProps> = ({ dailyData, monthlyData }) => {
  const [chartMode, setChartMode] = useState<'daily' | 'monthly' | 'fees'>('daily');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (dailyData.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
        No transaction chart data available for the selected period.
      </div>
    );
  }

  const chartHeight = 220;
  const chartWidth = 720;
  const paddingX = 40;
  const paddingY = 25;
  const innerWidth = chartWidth - paddingX * 2;
  const innerHeight = chartHeight - paddingY * 2;

  const maxSales = Math.max(...dailyData.map((d) => d.sales), 100);
  const minProfit = Math.min(...dailyData.map((d) => d.netProfit), 0);
  const maxProfit = Math.max(...dailyData.map((d) => d.netProfit), 50);
  const maxScale = Math.max(maxSales, maxProfit) * 1.15;
  const minScale = minProfit < 0 ? minProfit * 1.2 : 0;
  const range = maxScale - minScale || 1;

  const getY = (val: number) => {
    const norm = (val - minScale) / range;
    return paddingY + innerHeight - norm * innerHeight;
  };

  const getX = (idx: number) => {
    if (dailyData.length <= 1) return paddingX + innerWidth / 2;
    return paddingX + (idx / (dailyData.length - 1)) * innerWidth;
  };

  const zeroY = getY(0);

  const salesPath = dailyData.reduce((acc, curr, idx) => {
    const x = getX(idx);
    const y = getY(curr.sales);
    return idx === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
  }, '');

  const profitPath = dailyData.reduce((acc, curr, idx) => {
    const x = getX(idx);
    const y = getY(curr.netProfit);
    return idx === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
  }, '');

  const profitArea =
    dailyData.length > 0
      ? `${profitPath} L ${getX(dailyData.length - 1)} ${zeroY} L ${getX(0)} ${zeroY} Z`
      : '';

  const hoveredDaily = hoveredIdx !== null ? dailyData[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
      {/* Chart Header & Mode Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Financial Performance &amp; Profit Trends</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Real calculated gross sales, Amazon fees, and true net profit in SAR
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            onClick={() => setChartMode('daily')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              chartMode === 'daily' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Trends
          </button>
          <button
            onClick={() => setChartMode('monthly')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              chartMode === 'monthly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Profit
          </button>
          <button
            onClick={() => setChartMode('fees')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              chartMode === 'fees' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Fee Breakdown
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      {chartMode === 'daily' && (
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-400 inline-block"></span>
                <span>Gross Sales</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-emerald-600 inline-block"></span>
                <span>Net Profit</span>
              </span>
            </div>

            {hoveredDaily ? (
              <div className="font-mono tabular-nums text-slate-800 bg-slate-50 px-2.5 py-1 rounded border border-slate-200">
                <strong>{hoveredDaily.label}</strong>: Sales {formatSAR(hoveredDaily.sales)} | Profit{' '}
                <span className={hoveredDaily.netProfit >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-600 font-bold'}>
                  {formatSAR(hoveredDaily.netProfit)}
                </span>{' '}
                | Cost {formatSAR(hoveredDaily.purchaseCost)}
              </div>
            ) : (
              <span className="text-slate-400 italic">Hover points for ledger detail</span>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-56 select-none"
              style={{ minWidth: '480px' }}
            >
              <defs>
                <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              <line
                x1={paddingX}
                y1={paddingY}
                x2={chartWidth - paddingX}
                y2={paddingY}
                stroke="#f1f5f9"
                strokeWidth="1"
              />
              <line
                x1={paddingX}
                y1={zeroY}
                x2={chartWidth - paddingX}
                y2={zeroY}
                stroke="#cbd5e1"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <line
                x1={paddingX}
                y1={paddingY + innerHeight}
                x2={chartWidth - paddingX}
                y2={paddingY + innerHeight}
                stroke="#f1f5f9"
                strokeWidth="1"
              />

              <text x={paddingX - 6} y={zeroY + 3} textAnchor="end" className="text-[10px] fill-slate-400 font-mono">
                0
              </text>
              <text x={paddingX - 6} y={paddingY + 4} textAnchor="end" className="text-[10px] fill-slate-400 font-mono">
                {Math.round(maxScale)}
              </text>

              <path d={profitArea} fill="url(#profitFill)" />
              <path d={salesPath} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="3 3" />
              <path d={profitPath} fill="none" stroke="#059669" strokeWidth="2.5" />

              {dailyData.map((d, idx) => {
                const x = getX(idx);
                const yProfit = getY(d.netProfit);
                const isHovered = hoveredIdx === idx;

                return (
                  <g
                    key={d.date}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    {isHovered && (
                      <line
                        x1={x}
                        y1={paddingY}
                        x2={x}
                        y2={paddingY + innerHeight}
                        stroke="#94a3b8"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                    )}

                    <circle
                      cx={x}
                      cy={yProfit}
                      r={isHovered ? 5 : 3.5}
                      fill="#059669"
                      stroke="#ffffff"
                      strokeWidth="2"
                    />

                    <rect
                      x={x - innerWidth / (dailyData.length * 2 || 1)}
                      y={0}
                      width={innerWidth / (dailyData.length || 1)}
                      height={chartHeight}
                      fill="transparent"
                    />

                    {(dailyData.length <= 10 || idx % Math.ceil(dailyData.length / 8) === 0) && (
                      <text
                        x={x}
                        y={chartHeight - 6}
                        textAnchor="middle"
                        className="text-[10px] fill-slate-400 font-mono"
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

      {chartMode === 'monthly' && (
        <div className="mt-4 space-y-3">
          {monthlyData.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No monthly records yet.</p>
          ) : (
            <div className="space-y-3">
              {monthlyData.map((m) => {
                const isPositive = m.netProfit >= 0;
                return (
                  <div key={m.month} className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-900">{m.label}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        Sales: {formatSAR(m.sales)} · Margin: {m.marginPercent}%
                      </span>
                    </div>

                    <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden flex">
                      <div
                        className="bg-slate-400 h-full"
                        style={{
                          width: `${m.sales > 0 ? Math.min(100, (m.purchaseCost / m.sales) * 100) : 0}%`,
                        }}
                      />
                      <div
                        className={isPositive ? 'bg-emerald-600 h-full' : 'bg-rose-500 h-full'}
                        style={{
                          width: `${m.sales > 0 ? Math.min(100, (Math.abs(m.netProfit) / m.sales) * 100) : 0}%`,
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2 font-mono tabular-nums">
                      <span>COGS: {formatSAR(m.purchaseCost)}</span>
                      <span>Amazon Settlement: {formatSAR(m.settlement)}</span>
                      <span className={isPositive ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                        Net Profit: {formatSAR(m.netProfit)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {chartMode === 'fees' && (
        <div className="mt-4">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <h4 className="text-xs font-semibold text-slate-800 mb-3">Amazon Fee Composition</h4>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Every SAR deducted by Amazon.sa is classified into Referral Commissions, FBA Logistics (Pick &amp; Pack),
              Promotional Seller Discounts, and Monthly Account Subscriptions.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-white rounded-md border border-slate-200">
                <span className="text-slate-500 block">Referral Fees</span>
                <span className="text-sm font-bold text-slate-900 mt-1 block font-mono">
                  Usually 10% - 15% on FMCG
                </span>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Amazon platform fee per product category.
                </span>
              </div>
              <div className="p-3 bg-white rounded-md border border-slate-200">
                <span className="text-slate-500 block">FBA Fulfillment Fees</span>
                <span className="text-sm font-bold text-slate-900 mt-1 block font-mono">
                  Weight &amp; Dimensions based
                </span>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Includes warehousing in Riyadh/Jeddah and fast Prime delivery.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
