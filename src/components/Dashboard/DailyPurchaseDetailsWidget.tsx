import React, { useState, useMemo } from 'react';
import {
  AmazonTransaction,
  ProductCostRecord,
  DailyFinancialData,
} from '../../types';
import { formatSAR, formatPercent } from '../../services/calculations';

interface DailyPurchaseDetailsWidgetProps {
  dailyData: DailyFinancialData[];
  transactions: AmazonTransaction[];
  products: ProductCostRecord[];
  onSaveProductCost: (sku: string, cost: number, title?: string) => void;
  onSelectTransaction: (tx: AmazonTransaction) => void;
  onFilterBySpecificDate?: (dateStr: string) => void;
}

export const DailyPurchaseDetailsWidget: React.FC<DailyPurchaseDetailsWidgetProps> = ({
  dailyData,
  transactions,
  products,
  onSaveProductCost,
  onSelectTransaction,
  onFilterBySpecificDate,
}) => {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [searchDateQuery, setSearchDateQuery] = useState('');
  const [sortKey, setSortKey] = useState<'dateDesc' | 'dateAsc' | 'costDesc' | 'costAsc' | 'profitDesc'>('dateDesc');
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [inlineCostVal, setInlineCostVal] = useState<string>('');

  // Suffix/weekday lookup helper
  const getDayDetails = (dateStr: string) => {
    try {
      const parts = dateStr.split('-').map(Number);
      if (parts.length === 3) {
        const d = new Date(parts[0], parts[1] - 1, parts[2]);
        const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
        const formatted = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        return { weekday, formatted };
      }
    } catch {}
    return { weekday: '', formatted: dateStr };
  };

  // 1. Filtered and sorted daily data
  const sortedDailyData = useMemo(() => {
    let list = [...dailyData];

    if (searchDateQuery.trim()) {
      const q = searchDateQuery.trim().toLowerCase();
      list = list.filter((d) => {
        const { weekday, formatted } = getDayDetails(d.date);
        return (
          d.date.toLowerCase().includes(q) ||
          d.label.toLowerCase().includes(q) ||
          weekday.toLowerCase().includes(q) ||
          formatted.toLowerCase().includes(q)
        );
      });
    }

    list.sort((a, b) => {
      switch (sortKey) {
        case 'dateDesc':
          return b.date.localeCompare(a.date);
        case 'dateAsc':
          return a.date.localeCompare(b.date);
        case 'costDesc':
          return b.purchaseCost - a.purchaseCost;
        case 'costAsc':
          return a.purchaseCost - b.purchaseCost;
        case 'profitDesc':
          return b.netProfit - a.netProfit;
        default:
          return 0;
      }
    });

    return list;
  }, [dailyData, searchDateQuery, sortKey]);

  // 2. High-level summary metrics for daily purchases
  const summary = useMemo(() => {
    let totalCost = 0;
    let totalSales = 0;
    let totalProfit = 0;
    let maxCostDay: { date: string; cost: number } | null = null;

    for (const d of dailyData) {
      totalCost += d.purchaseCost;
      totalSales += d.sales;
      totalProfit += d.netProfit;
      if (!maxCostDay || d.purchaseCost > maxCostDay.cost) {
        maxCostDay = { date: d.date, cost: d.purchaseCost };
      }
    }

    const avgDailyCost = dailyData.length > 0 ? totalCost / dailyData.length : 0;
    const costSharePercent = totalSales > 0 ? (totalCost / totalSales) * 100 : 0;

    return {
      totalCost,
      totalSales,
      totalProfit,
      avgDailyCost,
      costSharePercent,
      daysCount: dailyData.length,
      maxCostDay,
    };
  }, [dailyData]);

  // 3. Transactions for the selected single particular date
  const selectedDayTransactions = useMemo(() => {
    if (!selectedDate) return [];
    return transactions.filter((t) => {
      if (!t.dateTime) return false;
      return t.dateTime.slice(0, 10) === selectedDate;
    });
  }, [selectedDate, transactions]);

  // 4. Product-level aggregation for the selected date
  const selectedDayProductBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        sku: string;
        title: string;
        unitsSold: number;
        productSales: number;
        unitPurchaseCost: number;
        totalPurchaseCost: number;
        fees: number;
        netSettlement: number;
        netProfit: number;
        hasCost: boolean;
        orderIds: string[];
      }
    >();

    for (const t of selectedDayTransactions) {
      const skuKey = t.sku ? t.sku.toLowerCase() : 'unknown';
      let entry = map.get(skuKey);
      if (!entry) {
        entry = {
          sku: t.sku || 'No SKU',
          title: t.description || 'Unknown Product',
          unitsSold: 0,
          productSales: 0,
          unitPurchaseCost: t.unitPurchaseCost || 0,
          totalPurchaseCost: 0,
          fees: 0,
          netSettlement: 0,
          netProfit: 0,
          hasCost: t.hasPurchaseCost,
          orderIds: [],
        };
        map.set(skuKey, entry);
      }

      if (t.type === 'Order') {
        entry.unitsSold += Math.max(1, t.quantity || 1);
      }
      entry.productSales += t.productSales || 0;
      entry.totalPurchaseCost += t.totalPurchaseCost || 0;
      entry.fees += (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0);
      entry.netSettlement += t.totalSettlement || 0;
      entry.netProfit += t.netProfit || 0;
      if (t.orderId && !entry.orderIds.includes(t.orderId)) {
        entry.orderIds.push(t.orderId);
      }
      if (t.hasPurchaseCost) {
        entry.hasCost = true;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.totalPurchaseCost - a.totalPurchaseCost);
  }, [selectedDayTransactions]);

  // Selected date overall summary
  const selectedDaySummary = useMemo(() => {
    if (!selectedDate) return null;
    let sales = 0;
    let cost = 0;
    let fees = 0;
    let settlement = 0;
    let profit = 0;
    let units = 0;
    let missingCostSkus = 0;

    for (const p of selectedDayProductBreakdown) {
      sales += p.productSales;
      cost += p.totalPurchaseCost;
      fees += p.fees;
      settlement += p.netSettlement;
      profit += p.netProfit;
      units += p.unitsSold;
      if (!p.hasCost || p.unitPurchaseCost <= 0) {
        missingCostSkus++;
      }
    }

    return {
      sales,
      cost,
      fees,
      settlement,
      profit,
      units,
      missingCostSkus,
      marginPercent: sales > 0 ? (profit / sales) * 100 : 0,
    };
  }, [selectedDate, selectedDayProductBreakdown]);

  // Inline cost saving
  const handleSaveInlineCost = (sku: string, title?: string) => {
    const cost = parseFloat(inlineCostVal);
    if (!isNaN(cost) && cost >= 0) {
      onSaveProductCost(sku, cost, title);
    }
    setEditingSku(null);
  };

  // Export selected day or daily ledger to CSV
  const handleExportDailyLedger = () => {
    if (dailyData.length === 0) return;
    const rows = dailyData.map((d) => ({
      Date: d.date,
      Label: d.label,
      'Orders Count': d.orderCount,
      'Gross Sales (SAR)': d.sales,
      'Purchase Cost COGS (SAR)': d.purchaseCost,
      'Amazon Fees (SAR)': d.fees,
      'Net Settlement (SAR)': d.settlement,
      'Net Profit (SAR)': d.netProfit,
      'Margin (%)': d.sales > 0 ? `${((d.netProfit / d.sales) * 100).toFixed(1)}%` : '0%',
    }));

    const header = Object.keys(rows[0]).join(',');
    const csvContent =
      header +
      '\n' +
      rows
        .map((r) =>
          Object.values(r)
            .map((v) => `"${v}"`)
            .join(',')
        )
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Amazon_SA_Daily_Purchase_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Top Banner & Header */}
      <div className="p-6 border-b border-slate-200 bg-linear-to-r from-amber-50/70 via-slate-50 to-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-amber-600 text-white">
                Daily Ledger
              </span>
              <span className="text-xs font-semibold text-amber-950 font-mono">
                COGS &amp; Cost Analysis
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Daily Purchase Cost &amp; Profit Details
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Inspect purchase costs day-by-day or select a particular date to analyze product-level inventory costs, margins, and settlements.
            </p>
          </div>

          {/* Quick Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Direct Particular Date Picker */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs shadow-2xs">
              <span className="text-amber-900 font-bold flex items-center gap-1">
                <span>📅</span>
                <span>Select Date:</span>
              </span>
              <input
                type="date"
                value={selectedDate || ''}
                onChange={(e) => setSelectedDate(e.target.value || null)}
                className="px-2 py-0.5 bg-slate-50 border border-slate-200 rounded font-mono text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-amber-600 cursor-pointer"
                title="Select a specific date to view itemized product purchase costs"
              />
              {selectedDate && (
                <button
                  onClick={() => setSelectedDate(null)}
                  className="text-slate-400 hover:text-slate-700 p-0.5 font-bold cursor-pointer text-xs ml-1"
                  title="Show all days"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Export Button */}
            <button
              onClick={handleExportDailyLedger}
              disabled={dailyData.length === 0}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 shadow-2xs"
            >
              <span>📊</span>
              <span>Export Daily CSV</span>
            </button>
          </div>
        </div>

        {/* 4 Mini KPI Pills for Purchase Costs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-200/80 text-xs">
          <div className="bg-white/90 p-3 rounded-xl border border-amber-200/80 shadow-2xs">
            <span className="text-slate-500 font-medium block text-[11px]">Total Purchase Cost</span>
            <span className="text-lg font-bold font-mono text-amber-950 mt-0.5 block">
              {formatSAR(summary.totalCost)}
            </span>
            <span className="text-[11px] text-amber-700 font-semibold block mt-0.5">
              {summary.costSharePercent.toFixed(1)}% of Gross Sales
            </span>
          </div>

          <div className="bg-white/90 p-3 rounded-xl border border-slate-200 shadow-2xs">
            <span className="text-slate-500 font-medium block text-[11px]">Daily Average Cost</span>
            <span className="text-lg font-bold font-mono text-slate-900 mt-0.5 block">
              {formatSAR(summary.avgDailyCost)}
            </span>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Across {summary.daysCount} active days
            </span>
          </div>

          <div className="bg-white/90 p-3 rounded-xl border border-slate-200 shadow-2xs">
            <span className="text-slate-500 font-medium block text-[11px]">Highest Cost Day</span>
            <span className="text-lg font-bold font-mono text-slate-900 mt-0.5 block truncate">
              {summary.maxCostDay ? formatSAR(summary.maxCostDay.cost) : 'SAR 0.00'}
            </span>
            <span className="text-[11px] text-slate-500 block mt-0.5 font-mono truncate">
              {summary.maxCostDay ? getDayDetails(summary.maxCostDay.date).formatted : 'N/A'}
            </span>
          </div>

          <div className="bg-white/90 p-3 rounded-xl border border-emerald-200/80 shadow-2xs">
            <span className="text-slate-500 font-medium block text-[11px]">Period Net Profit</span>
            <span
              className={`text-lg font-bold font-mono mt-0.5 block ${
                summary.totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatSAR(summary.totalProfit, { showSign: true })}
            </span>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Net return after COGS &amp; fees
            </span>
          </div>
        </div>
      </div>

      {/* VIEW A: IF A PARTICULAR DATE IS SELECTED -> SHOW DEEP DIVE PRODUCT BREAKDOWN */}
      {selectedDate && selectedDaySummary ? (
        <div className="p-6 space-y-5 animate-in fade-in duration-200">
          {/* Selected Date Header Banner */}
          <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-amber-600 text-white rounded text-[11px] font-bold font-mono">
                  {getDayDetails(selectedDate).weekday}
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {getDayDetails(selectedDate).formatted} ({selectedDate})
                </h3>
              </div>
              <p className="text-xs text-amber-900/80 mt-1">
                Showing all product purchase costs and financial margins incurred on this specific date.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onFilterBySpecificDate && (
                <button
                  onClick={() => onFilterBySpecificDate(selectedDate)}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-2xs transition-colors"
                  title="Filter the entire dashboard graphs and KPIs to this date"
                >
                  ⚡ Filter Entire Dashboard to This Date
                </button>
              )}
              <button
                onClick={() => setSelectedDate(null)}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              >
                &larr; View All Days Table
              </button>
            </div>
          </div>

          {/* Selected Date Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">Gross Sales</span>
              <span className="text-base font-bold font-mono text-slate-900 block mt-0.5">
                {formatSAR(selectedDaySummary.sales)}
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                {selectedDaySummary.units} units sold
              </span>
            </div>

            <div className="p-3 bg-amber-50/80 rounded-lg border border-amber-300">
              <span className="text-amber-900 font-bold block text-[11px]">Total Purchase Cost</span>
              <span className="text-base font-bold font-mono text-amber-950 block mt-0.5">
                {formatSAR(selectedDaySummary.cost)}
              </span>
              <span className="text-[11px] text-amber-800 block mt-0.5 font-semibold">
                {selectedDaySummary.sales > 0
                  ? `${((selectedDaySummary.cost / selectedDaySummary.sales) * 100).toFixed(1)}% of Sales`
                  : 'COGS'}
              </span>
            </div>

            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">Amazon Fees</span>
              <span className="text-base font-bold font-mono text-rose-700 block mt-0.5">
                {formatSAR(selectedDaySummary.fees)}
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5">Referral &amp; FBA</span>
            </div>

            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">Net Settlement</span>
              <span className="text-base font-bold font-mono text-slate-900 block mt-0.5">
                {formatSAR(selectedDaySummary.settlement)}
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5">Amazon Payout</span>
            </div>

            <div className="p-3 bg-emerald-50/70 rounded-lg border border-emerald-200">
              <span className="text-emerald-900 font-bold block text-[11px]">Day Net Profit</span>
              <span
                className={`text-base font-bold font-mono block mt-0.5 ${
                  selectedDaySummary.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatSAR(selectedDaySummary.profit, { showSign: true })}
              </span>
              <span className="text-[11px] text-emerald-800 block mt-0.5 font-semibold">
                {formatPercent(selectedDaySummary.marginPercent)} Margin
              </span>
            </div>
          </div>

          {/* Missing Cost Notice if any */}
          {selectedDaySummary.missingCostSkus > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span>⚠️</span>
                <span>
                  <strong>{selectedDaySummary.missingCostSkus} product(s)</strong> sold on this date do not have a purchase cost set. Net profit for those items is calculated at 0 COGS.
                </span>
              </div>
              <span className="text-[11px] font-semibold text-amber-800">
                Click "+ Add Cost" in the table below to set it instantly
              </span>
            </div>
          )}

          {/* Product Items Table for this Particular Date */}
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="bg-slate-100/90 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800">
                Itemized Products Sold on {getDayDetails(selectedDate).formatted} ({selectedDayProductBreakdown.length} unique SKUs)
              </span>
              <span className="text-slate-500 font-mono text-[11px]">
                {selectedDayTransactions.length} total orders/events
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[11px] border-b border-slate-200">
                    <th className="py-2.5 px-4 w-72">Product Name &amp; SKU</th>
                    <th className="py-2.5 px-3 text-center w-20">Units</th>
                    <th className="py-2.5 px-3 text-right w-28">Gross Sales</th>
                    <th className="py-2.5 px-3 text-right w-36 bg-amber-50/80 text-amber-950 font-bold border-x border-amber-200/60">
                      Unit Purchase Cost
                    </th>
                    <th className="py-2.5 px-3 text-right w-36 bg-amber-50/80 text-amber-950 font-bold border-r border-amber-200/60">
                      Total Purchase Cost
                    </th>
                    <th className="py-2.5 px-3 text-right w-28">Amazon Fees</th>
                    <th className="py-2.5 px-3 text-right w-28">Net Profit</th>
                    <th className="py-2.5 px-3 text-center w-24">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedDayProductBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No transactions recorded for this date.
                      </td>
                    </tr>
                  ) : (
                    selectedDayProductBreakdown.map((item) => {
                      const isLoss = item.netProfit < 0;
                      const marginPct = item.productSales > 0 ? (item.netProfit / item.productSales) * 100 : 0;

                      return (
                        <tr key={item.sku} className="hover:bg-slate-50/80 transition-colors">
                          {/* Product & SKU */}
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900 line-clamp-1" title={item.title}>
                              {item.title}
                            </div>
                            <div className="mt-0.5 text-[11px] font-mono text-slate-500 flex items-center gap-2">
                              <span className="font-semibold text-slate-700">{item.sku}</span>
                              {item.orderIds.length > 0 && (
                                <span className="text-slate-400">
                                  ({item.orderIds.length} {item.orderIds.length === 1 ? 'order' : 'orders'})
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Units Sold */}
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800">
                            {item.unitsSold}
                          </td>

                          {/* Gross Sales */}
                          <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-900">
                            {formatSAR(item.productSales)}
                          </td>

                          {/* Unit Purchase Cost (SAR) - Inline Editable */}
                          <td className="py-2.5 px-3 text-right font-mono bg-amber-50/40 border-x border-amber-200/60">
                            {editingSku === item.sku ? (
                              <div className="flex items-center justify-end gap-1">
                                <span className="text-[10px] text-slate-400">SAR</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  autoFocus
                                  value={inlineCostVal}
                                  onChange={(e) => setInlineCostVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveInlineCost(item.sku, item.title);
                                    if (e.key === 'Escape') setEditingSku(null);
                                  }}
                                  className="w-16 px-1.5 py-0.5 text-xs bg-white border border-slate-400 rounded font-mono text-right focus:outline-none focus:ring-1 focus:ring-amber-600"
                                />
                                <button
                                  onClick={() => handleSaveInlineCost(item.sku, item.title)}
                                  className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer font-bold text-xs"
                                  title="Save purchase cost"
                                >
                                  ✓
                                </button>
                                <button
                                  onClick={() => setEditingSku(null)}
                                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer text-xs"
                                  title="Cancel"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : item.hasCost && item.unitPurchaseCost > 0 ? (
                              <div className="flex items-center justify-end gap-1.5 group/edit">
                                <span className="font-bold text-slate-900">
                                  {formatSAR(item.unitPurchaseCost)}
                                </span>
                                <button
                                  onClick={() => {
                                    setEditingSku(item.sku);
                                    setInlineCostVal(item.unitPurchaseCost.toString());
                                  }}
                                  className="opacity-0 group-hover/edit:opacity-100 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer text-xs transition-opacity"
                                  title="Edit unit purchase cost"
                                >
                                  ✏️
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setEditingSku(item.sku);
                                  setInlineCostVal('');
                                }}
                                className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 hover:bg-amber-200 text-amber-900 cursor-pointer border border-amber-300"
                              >
                                + Add Cost
                              </button>
                            )}
                          </td>

                          {/* Total Purchase Cost on this Date */}
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-950 bg-amber-50/40 border-r border-amber-200/60">
                            {formatSAR(item.totalPurchaseCost)}
                          </td>

                          {/* Amazon Fees */}
                          <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                            {formatSAR(item.fees)}
                          </td>

                          {/* Net Profit */}
                          <td
                            className={`py-2.5 px-3 text-right font-mono font-bold ${
                              isLoss ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatSAR(item.netProfit, { showSign: true })}
                          </td>

                          {/* Margin */}
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                isLoss
                                  ? 'bg-rose-100 text-rose-800'
                                  : marginPct >= 20
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {formatPercent(marginPct)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* VIEW B: ALL DAYS OVERVIEW TABLE */
        <div className="p-6 space-y-4">
          {/* Table Controls Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            {/* Search Date Input */}
            <div className="relative flex-1 max-w-xs">
              <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 text-xs">
                🔍
              </span>
              <input
                type="text"
                placeholder="Search date (e.g. 2024-10-14, Mon)..."
                value={searchDateQuery}
                onChange={(e) => setSearchDateQuery(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              {searchDateQuery && (
                <button
                  onClick={() => setSearchDateQuery('')}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Sort Selector */}
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Sort by:</span>
              <select
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as any)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-slate-900"
              >
                <option value="dateDesc">Date: Newest First</option>
                <option value="dateAsc">Date: Oldest First</option>
                <option value="costDesc">Highest Purchase Cost First</option>
                <option value="costAsc">Lowest Purchase Cost First</option>
                <option value="profitDesc">Highest Net Profit First</option>
              </select>
            </div>
          </div>

          {/* Daily Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100/80 text-slate-700 font-semibold uppercase tracking-wider text-[11px] border-b border-slate-200">
                    <th className="py-3 px-4 w-44">Date &amp; Day</th>
                    <th className="py-3 px-3 text-center w-20">Orders</th>
                    <th className="py-3 px-3 text-right w-28">Gross Sales</th>
                    <th className="py-3 px-3 text-right w-36 bg-amber-50/90 text-amber-950 font-bold border-x border-amber-200/70">
                      Purchase Cost (COGS)
                    </th>
                    <th className="py-3 px-3 text-right w-24">Cost / Sales</th>
                    <th className="py-3 px-3 text-right w-28">Amazon Fees</th>
                    <th className="py-3 px-3 text-right w-28">Net Settlement</th>
                    <th className="py-3 px-3 text-right w-28">Net Profit</th>
                    <th className="py-3 px-3 text-center w-24">Margin</th>
                    <th className="py-3 px-3 text-center w-32">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedDailyData.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-500">
                        <div className="text-2xl mb-1">📅</div>
                        <div className="font-semibold text-slate-700">No daily data found for current filters</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Try adjusting your date range preset or clear your search term.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    sortedDailyData.map((d) => {
                      const { weekday, formatted } = getDayDetails(d.date);
                      const isProfit = d.netProfit >= 0;
                      const costShare = d.sales > 0 ? (d.purchaseCost / d.sales) * 100 : 0;
                      const marginPct = d.sales > 0 ? (d.netProfit / d.sales) * 100 : 0;

                      return (
                        <tr
                          key={d.date}
                          onClick={() => setSelectedDate(d.date)}
                          className="hover:bg-amber-50/30 transition-colors cursor-pointer group"
                        >
                          {/* Date & Weekday */}
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-2 group-hover:text-amber-800">
                              <span>{formatted}</span>
                              <span className="text-[10px] font-mono px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded">
                                {weekday}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">{d.date}</div>
                          </td>

                          {/* Orders */}
                          <td className="py-3 px-3 text-center font-mono font-medium text-slate-800">
                            {d.orderCount}
                          </td>

                          {/* Gross Sales */}
                          <td className="py-3 px-3 text-right font-mono font-medium text-slate-900">
                            {formatSAR(d.sales)}
                          </td>

                          {/* Purchase Cost (COGS) */}
                          <td className="py-3 px-3 text-right font-mono font-bold text-amber-950 bg-amber-50/50 border-x border-amber-200/60">
                            <span className="px-2 py-0.5 rounded bg-amber-100/80 text-amber-950">
                              {formatSAR(d.purchaseCost)}
                            </span>
                          </td>

                          {/* Cost / Sales */}
                          <td className="py-3 px-3 text-right font-mono text-slate-600 text-[11px]">
                            {costShare.toFixed(1)}%
                          </td>

                          {/* Amazon Fees */}
                          <td className="py-3 px-3 text-right font-mono text-rose-700">
                            {formatSAR(d.fees)}
                          </td>

                          {/* Settlement */}
                          <td className="py-3 px-3 text-right font-mono font-medium text-slate-900">
                            {formatSAR(d.settlement)}
                          </td>

                          {/* Net Profit */}
                          <td
                            className={`py-3 px-3 text-right font-mono font-bold ${
                              isProfit ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {formatSAR(d.netProfit, { showSign: true })}
                          </td>

                          {/* Margin */}
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isProfit ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {formatPercent(marginPct)}
                            </span>
                          </td>

                          {/* Action Button */}
                          <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => setSelectedDate(d.date)}
                              className="px-2.5 py-1 bg-white hover:bg-amber-600 hover:text-white text-slate-700 border border-slate-300 hover:border-amber-600 rounded text-[11px] font-semibold transition-all cursor-pointer shadow-2xs flex items-center gap-1 mx-auto"
                            >
                              <span>Inspect</span>
                              <span>🔍</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
