import React from 'react';
import { FinancialMetrics } from '../../types';
import { formatSAR, formatPercent } from '../../services/calculations';

interface KPIGridProps {
  metrics: FinancialMetrics;
  onOpenMissingCosts?: () => void;
}

export const KPIGrid: React.FC<KPIGridProps> = ({ metrics, onOpenMissingCosts }) => {
  const isNetProfitPositive = metrics.netProfit >= 0;

  return (
    <div className="space-y-4">
      {/* Primary KPI Hero Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card 1: Total Sales */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Sales</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
              Gross Revenue
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
              {formatSAR(metrics.totalProductSales)}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{metrics.totalOrders} total orders</span>
            <span className="font-mono tabular-nums">AOV: {formatSAR(metrics.averageOrderValue)}</span>
          </div>
        </div>

        {/* Card 2: Total Purchase Cost (COGS) */}
        <div className="bg-white rounded-xl border border-amber-200 bg-linear-to-b from-amber-50/40 to-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1">
              <span>🏷️</span>
              <span>Purchase Cost</span>
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
              COGS
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-950">
              {formatSAR(metrics.totalPurchaseCost)}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-amber-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {metrics.totalProductSales > 0
                ? `${((metrics.totalPurchaseCost / metrics.totalProductSales) * 100).toFixed(1)}% of Sales`
                : '0% of Sales'}
            </span>
            {metrics.missingCostSkusCount > 0 ? (
              <button
                onClick={onOpenMissingCosts}
                className="text-amber-700 font-semibold hover:underline cursor-pointer text-[11px]"
                title="Click to assign missing purchase costs"
              >
                ⚠️ {metrics.missingCostSkusCount} Missing
              </button>
            ) : (
              <span className="text-emerald-700 font-semibold text-[11px]">✓ All Costs Set</span>
            )}
          </div>
        </div>

        {/* Card 3: Total Net Profit */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Net Profit</span>
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                isNetProfitPositive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                  : 'bg-rose-50 text-rose-700 border border-rose-200/60'
              }`}
            >
              {isNetProfitPositive ? 'Profitable' : 'Loss'}
            </span>
          </div>
          <div className="mt-3">
            <span
              className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                isNetProfitPositive ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {formatSAR(metrics.netProfit, { showSign: true })}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              <strong className="text-emerald-600 font-semibold">{metrics.profitableTransactionsCount}</strong> profit
              {' · '}
              <strong className="text-rose-600 font-semibold">{metrics.lossMakingTransactionsCount}</strong> loss
            </span>
            <span className="font-mono tabular-nums">Avg {formatSAR(metrics.averageProfitPerOrder)}/ord</span>
          </div>
        </div>

        {/* Card 3: Total Units Sold */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Units Sold</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/60">
              FMCG Volume
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
              {metrics.totalQuantitySold.toLocaleString('en-US')}{' '}
              <span className="text-lg font-normal text-slate-500">units</span>
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{metrics.totalOrders} shipped orders</span>
            <span className="font-mono tabular-nums">
              {metrics.totalRefunds > 0 ? `${metrics.totalRefunds} refunds` : '0 returns'}
            </span>
          </div>
        </div>

        {/* Card 4: Average Profit Margin */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Average Profit Margin</span>
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                isNetProfitPositive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                  : 'bg-rose-50 text-rose-700 border border-rose-200/60'
              }`}
            >
              Net Return
            </span>
          </div>
          <div className="mt-3">
            <span
              className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                isNetProfitPositive ? 'text-slate-900' : 'text-rose-600'
              }`}
            >
              {formatPercent(metrics.profitMarginPercent)}
            </span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>After COGS &amp; Amazon Fees</span>
            {metrics.missingCostSkusCount > 0 ? (
              <button
                onClick={onOpenMissingCosts}
                className="text-amber-700 font-semibold hover:underline cursor-pointer"
              >
                {metrics.missingCostSkusCount} SKUs Missing Cost
              </button>
            ) : (
              <span className="text-emerald-700 font-medium">All Costs Set</span>
            )}
          </div>
        </div>
      </div>

      {/* Secondary Financial Ledger Breakdown Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <span className="text-xs text-slate-500 block">Total Transactions</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-800 mt-1 block">
            {metrics.totalTransactions}
          </span>
          <span className="text-xs text-slate-500 mt-1 block">
            {metrics.totalOrders} ord · {metrics.totalRefunds} ref
          </span>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <span className="text-xs text-slate-500 block">Promo Rebates</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-800 mt-1 block">
            {formatSAR(metrics.totalPromotionalRebates)}
          </span>
          <span className="text-xs text-slate-500 mt-1 block">Discounts funded</span>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <span className="text-xs text-slate-500 block">Amazon Referral Fees</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-800 mt-1 block">
            {formatSAR(metrics.totalSellingFees)}
          </span>
          <span className="text-xs text-slate-500 mt-1 block">Selling commission</span>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <span className="text-xs text-slate-500 block">FBA Fulfillment Fees</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-800 mt-1 block">
            {formatSAR(metrics.totalFbaFees)}
          </span>
          <span className="text-xs text-slate-500 mt-1 block">Pick, pack &amp; weight</span>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <span className="text-xs text-slate-500 block">Other Charges &amp; Sub</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-800 mt-1 block">
            {formatSAR(metrics.totalOtherFees)}
          </span>
          <span className="text-xs text-slate-500 mt-1 block">Storage &amp; Monthly sub</span>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-3">
          <span className="text-xs text-slate-500 block">Total Amazon Fees</span>
          <span className="text-lg font-bold font-mono tabular-nums text-rose-700 mt-1 block">
            {formatSAR(metrics.totalAmazonFees)}
          </span>
          <span className="text-xs text-slate-500 mt-1 block">
            {metrics.totalProductSales > 0
              ? ((Math.abs(metrics.totalAmazonFees) / metrics.totalProductSales) * 100).toFixed(1)
              : 0}
            % fee load
          </span>
        </div>
      </div>
    </div>
  );
};
