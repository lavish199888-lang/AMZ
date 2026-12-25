import React, { useState, useMemo } from 'react';
import {
  AmazonTransaction,
  ProductCostRecord,
  SkuProfitabilityRecord,
  SettlementSummary,
} from '../../types';
import { formatSAR, formatPercent } from '../../services/calculations';

interface ReportsViewProps {
  skuStats: SkuProfitabilityRecord[];
  transactions: AmazonTransaction[];
  products: ProductCostRecord[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ skuStats, transactions }) => {
  const [activeReportTab, setActiveReportTab] = useState<'sku' | 'settlement' | 'vat'>('sku');
  const [skuSortBy, setSkuSortBy] = useState<'profit' | 'sales' | 'units' | 'margin' | 'returns'>('profit');

  // Sorted SKU Matrix
  const sortedSkuStats = useMemo(() => {
    return [...skuStats].sort((a, b) => {
      if (skuSortBy === 'profit') return b.netProfit - a.netProfit;
      if (skuSortBy === 'sales') return b.totalSales - a.totalSales;
      if (skuSortBy === 'units') return b.unitsSold - a.unitsSold;
      if (skuSortBy === 'margin') return b.marginPercent - a.marginPercent;
      if (skuSortBy === 'returns') return b.returnRate - a.returnRate;
      return 0;
    });
  }, [skuStats, skuSortBy]);

  // Grouped Settlement Summaries
  const settlements = useMemo(() => {
    const map: Record<string, SettlementSummary> = {};

    for (const t of transactions) {
      const sId = t.settlementId || 'Unassigned / Pending';
      if (!map[sId]) {
        map[sId] = {
          settlementId: sId,
          startDate: t.dateTime,
          endDate: t.dateTime,
          orderCount: 0,
          refundCount: 0,
          totalSales: 0,
          totalFees: 0,
          totalSettlement: 0,
          totalPurchaseCost: 0,
          totalNetProfit: 0,
        };
      }

      if (t.dateTime < map[sId].startDate) map[sId].startDate = t.dateTime;
      if (t.dateTime > map[sId].endDate) map[sId].endDate = t.dateTime;

      if (t.type === 'Order') map[sId].orderCount += 1;
      if (t.type === 'Refund') map[sId].refundCount += 1;

      map[sId].totalSales += t.productSales || 0;
      map[sId].totalFees += (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0) + (t.other || 0);
      map[sId].totalSettlement += t.totalSettlement || 0;
      map[sId].totalPurchaseCost += t.totalPurchaseCost || 0;
      map[sId].totalNetProfit += t.netProfit || 0;
    }

    return Object.values(map).sort((a, b) => b.endDate.localeCompare(a.endDate));
  }, [transactions]);

  // VAT & Tax summary for Saudi sellers (ZATCA)
  const vatSummary = useMemo(() => {
    let grossSales = 0;
    let amazonFeeTotal = 0;

    for (const t of transactions) {
      grossSales += t.productSales || 0;
      amazonFeeTotal += (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0) + (t.other || 0);
    }

    // Saudi Standard VAT is 15%
    // If prices on Amazon.sa are VAT-inclusive: Sales without VAT = Gross / 1.15; VAT = Gross - Sales without VAT
    const netSalesExVat = grossSales / 1.15;
    const outputVatDue = grossSales - netSalesExVat;

    // Amazon fees in KSA are subject to 15% input VAT, deductible against output VAT
    const inputVatOnFees = Math.abs(amazonFeeTotal) * 0.15;
    const estimatedNetVatPayable = Math.max(0, outputVatDue - inputVatOnFees);

    return {
      grossSales: Number(grossSales.toFixed(2)),
      netSalesExVat: Number(netSalesExVat.toFixed(2)),
      outputVatDue: Number(outputVatDue.toFixed(2)),
      inputVatOnFees: Number(inputVatOnFees.toFixed(2)),
      estimatedNetVatPayable: Number(estimatedNetVatPayable.toFixed(2)),
    };
  }, [transactions]);

  const handleExportSkuReport = () => {
    const headers = [
      'SKU',
      'Product Title',
      'Units Sold',
      'Refunded Units',
      'Return Rate %',
      'Unit Cost (SAR)',
      'Gross Sales (SAR)',
      'Amazon Fees (SAR)',
      'Settlement (SAR)',
      'Total COGS (SAR)',
      'Net Profit (SAR)',
      'Margin %',
    ];

    const rows = sortedSkuStats.map((s) => [
      `"${s.sku}"`,
      `"${s.title.replace(/"/g, '""')}"`,
      s.unitsSold,
      s.refundedUnits,
      s.returnRate,
      s.unitCost,
      s.totalSales,
      s.totalAmazonFees,
      s.totalSettlement,
      s.totalPurchaseCost,
      s.netProfit,
      s.marginPercent,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `amazon_sa_sku_profit_report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Financial Reports &amp; Profit Analytics</h1>
          <p className="text-xs text-slate-500 mt-1">
            SKU-level profitability matrices, Amazon settlement reconciliation, and Saudi VAT tax estimation.
          </p>
        </div>

        <button
          onClick={handleExportSkuReport}
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-xs"
        >
          Export Profit Report (CSV)
        </button>
      </div>

      {/* Report Category Tabs */}
      <div className="bg-white p-1.5 rounded-xl border border-slate-200 inline-flex items-center gap-1">
        <button
          onClick={() => setActiveReportTab('sku')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeReportTab === 'sku' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          SKU Profitability Matrix
        </button>
        <button
          onClick={() => setActiveReportTab('settlement')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeReportTab === 'settlement'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Settlement Reconciliation
        </button>
        <button
          onClick={() => setActiveReportTab('vat')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeReportTab === 'vat' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Saudi VAT (ZATCA 15%)
        </button>
      </div>

      {transactions.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-lg mx-auto">
          <p className="font-semibold text-slate-800 text-sm">No transaction records to analyze yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Import your Amazon.sa Custom Transaction Report CSV via the <strong>Import CSV</strong> tab to generate SKU profitability, settlement reconciliation, and Saudi VAT reports.
          </p>
        </div>
      )}

      {/* Tab 1: SKU Profitability Matrix */}
      {transactions.length > 0 && activeReportTab === 'sku' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-500 font-medium">Sort SKUs by:</span>
            <div className="flex items-center gap-1.5">
              {[
                ['profit', 'Highest Net Profit'],
                ['sales', 'Gross Sales'],
                ['units', 'Volume Sold'],
                ['margin', 'Margin %'],
                ['returns', 'Return Rate'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setSkuSortBy(key as any)}
                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                    skuSortBy === key
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium whitespace-nowrap">
                    <th className="py-3 px-3.5">SKU</th>
                    <th className="py-3 px-3.5">Product Title</th>
                    <th className="py-3 px-3.5 text-right">Units Sold</th>
                    <th className="py-3 px-3.5 text-right">Returns</th>
                    <th className="py-3 px-3.5 text-right">Unit Cost</th>
                    <th className="py-3 px-3.5 text-right">Gross Sales</th>
                    <th className="py-3 px-3.5 text-right">Amazon Fees</th>
                    <th className="py-3 px-3.5 text-right">Settlement</th>
                    <th className="py-3 px-3.5 text-right">Total COGS</th>
                    <th className="py-3 px-3.5 text-right">Net Profit</th>
                    <th className="py-3 px-3.5 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedSkuStats.map((item) => {
                    const isPositive = item.netProfit >= 0;
                    return (
                      <tr key={item.sku} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {item.sku}
                        </td>
                        <td className="py-3 px-3.5 max-w-xs truncate text-slate-700">{item.title}</td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700">
                          {item.unitsSold}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-rose-600">
                          {item.refundedUnits > 0 ? `${item.refundedUnits} (${item.returnRate}%)` : '-'}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700">
                          {item.hasCost ? formatSAR(item.unitCost) : <span className="text-amber-700">Unset</span>}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-900 font-medium">
                          {formatSAR(item.totalSales)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-600">
                          {formatSAR(item.totalAmazonFees)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-800">
                          {formatSAR(item.totalSettlement)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700">
                          {formatSAR(item.totalPurchaseCost)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-bold">
                          <span className={isPositive ? 'text-emerald-700' : 'text-rose-600'}>
                            {formatSAR(item.netProfit)}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold">
                          <span className={isPositive ? 'text-emerald-700' : 'text-rose-600'}>
                            {formatPercent(item.marginPercent)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}

                  {sortedSkuStats.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-500">
                        No product transaction data available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Settlement Reconciliation */}
      {transactions.length > 0 && activeReportTab === 'settlement' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Amazon.sa Settlement Disbursement Cycles</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Each settlement corresponds to an Amazon bi-weekly or custom disbursement statement deposited to your bank account.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium whitespace-nowrap">
                    <th className="py-3 px-3.5">Settlement ID</th>
                    <th className="py-3 px-3.5">Date Range</th>
                    <th className="py-3 px-3.5 text-right">Orders</th>
                    <th className="py-3 px-3.5 text-right">Refunds</th>
                    <th className="py-3 px-3.5 text-right">Gross Sales</th>
                    <th className="py-3 px-3.5 text-right">Total Amazon Fees</th>
                    <th className="py-3 px-3.5 text-right">Amazon Bank Payout</th>
                    <th className="py-3 px-3.5 text-right">Total COGS</th>
                    <th className="py-3 px-3.5 text-right">Net Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {settlements.map((s) => (
                    <tr key={s.settlementId} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3.5 font-bold text-slate-900">{s.settlementId}</td>
                      <td className="py-3 px-3.5 text-slate-600 font-sans">
                        {s.startDate.slice(0, 10)} to {s.endDate.slice(0, 10)}
                      </td>
                      <td className="py-3 px-3.5 text-right tabular-nums text-slate-700">{s.orderCount}</td>
                      <td className="py-3 px-3.5 text-right tabular-nums text-rose-600">{s.refundCount}</td>
                      <td className="py-3 px-3.5 text-right tabular-nums text-slate-900 font-medium">
                        {formatSAR(s.totalSales)}
                      </td>
                      <td className="py-3 px-3.5 text-right tabular-nums text-slate-600">
                        {formatSAR(s.totalFees)}
                      </td>
                      <td className="py-3 px-3.5 text-right tabular-nums text-slate-900 font-bold">
                        {formatSAR(s.totalSettlement)}
                      </td>
                      <td className="py-3 px-3.5 text-right tabular-nums text-slate-700">
                        {formatSAR(s.totalPurchaseCost)}
                      </td>
                      <td className="py-3 px-3.5 text-right tabular-nums font-bold">
                        <span className={s.totalNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                          {formatSAR(s.totalNetProfit)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Saudi VAT (ZATCA 15%) */}
      {transactions.length > 0 && activeReportTab === 'vat' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900">Saudi Arabia VAT Overview (ZATCA 15%)</h3>
            <p className="text-xs text-slate-500 mt-1">
              Estimated tax reconciliation based on Saudi 15% Standard VAT. Amazon prices in KSA must be inclusive of VAT.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">Gross Sales (VAT-Inclusive)</span>
              <span className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
                {formatSAR(vatSummary.grossSales)}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">Total customer collected price</span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">Net Sales (Excluding VAT)</span>
              <span className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1 block">
                {formatSAR(vatSummary.netSalesExVat)}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">Taxable base supply (Gross / 1.15)</span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">Output VAT (15% on Sales)</span>
              <span className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-1 block">
                {formatSAR(vatSummary.outputVatDue)}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">VAT due to ZATCA on orders</span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="text-xs text-slate-500 block">Input VAT Claim on Amazon Fees</span>
              <span className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1 block">
                {formatSAR(vatSummary.inputVatOnFees)}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">Deductible input tax on fees</span>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
            <h4 className="font-semibold text-slate-800 mb-1">ZATCA Tax Filing Note for Amazon.sa Sellers</h4>
            <p>
              When filing your monthly or quarterly VAT return with ZATCA (Zakat, Tax and Customs Authority), report your
              total gross standard rated sales as Box 1. Amazon.sa issues monthly Tax Invoices for referral fees, FBA
              fees, and monthly subscriptions which contain the Seller Central VAT number.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
