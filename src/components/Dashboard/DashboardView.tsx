import React, { useMemo } from 'react';
import {
  AmazonTransaction,
  ProductCostRecord,
  FinancialMetrics,
  DailyFinancialData,
  MonthlyFinancialData,
  SkuProfitabilityRecord,
  DateFilterPreset,
} from '../../types';
import { DateRangeFilter } from './DateRangeFilter';
import { KPIGrid } from './KPIGrid';
import { MissingCostAlert } from './MissingCostAlert';
import { DailyNetProfitChart } from './DailyNetProfitChart';
import { DailyPurchaseDetailsWidget } from './DailyPurchaseDetailsWidget';
import { SalesVsProfitChart } from './SalesVsProfitChart';
import { AmazonFeesBreakdownChart } from './AmazonFeesBreakdownChart';
import { TopProfitableProductsWidget } from './TopProfitableProductsWidget';
import { LossMakingProductsWidget } from './LossMakingProductsWidget';
import { QuantitySoldChart } from './QuantitySoldChart';
import { TransactionTypeBreakdownChart } from './TransactionTypeBreakdownChart';
import {
  formatSAR,
  groupWeeklyFinancials,
  calculateAmazonFeesBreakdown,
  calculateTransactionTypeBreakdown,
  calculateQuantityTrends,
} from '../../services/calculations';

interface DashboardViewProps {
  metrics: FinancialMetrics;
  dailyData: DailyFinancialData[];
  monthlyData: MonthlyFinancialData[];
  skuStats: SkuProfitabilityRecord[];
  transactions: AmazonTransaction[];
  products: ProductCostRecord[];
  datePreset: DateFilterPreset;
  customStartDate?: string;
  customEndDate?: string;
  onSelectDatePreset: (preset: DateFilterPreset) => void;
  onChangeCustomDates?: (start: string, end: string) => void;
  onSaveProductCost: (sku: string, cost: number, title?: string) => void;
  onSelectTransaction: (tx: AmazonTransaction) => void;
  onNavigateToTab: (tab: any) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  metrics,
  dailyData,
  monthlyData,
  skuStats,
  transactions,
  products,
  datePreset,
  customStartDate,
  customEndDate,
  onSelectDatePreset,
  onChangeCustomDates,
  onSaveProductCost,
  onSelectTransaction,
  onNavigateToTab,
}) => {
  // Weekly financial data for the Sales vs Profit chart
  const weeklyData = useMemo(() => {
    return groupWeeklyFinancials(transactions);
  }, [transactions]);

  // Amazon Fees breakdown (Referral, Fulfillment, Other charges)
  const feesSummary = useMemo(() => {
    return calculateAmazonFeesBreakdown(transactions);
  }, [transactions]);

  // Transaction type distribution (Order, Refund, Adjustment, Service Fee, etc.)
  const transactionTypeData = useMemo(() => {
    return calculateTransactionTypeBreakdown(transactions);
  }, [transactions]);

  // Quantity velocity & product breakdown
  const quantityTrends = useMemo(() => {
    return calculateQuantityTrends(transactions);
  }, [transactions]);

  // Recent 6 transactions for quick preview ledger
  const recentOrders = useMemo(() => {
    return transactions
      .filter((t) => t.type === 'Order' || t.type === 'Refund')
      .slice(0, 6);
  }, [transactions]);

  // Handle single-date drilldown from Daily Purchase Details
  const handleFilterBySpecificDate = (dateStr: string) => {
    onSelectDatePreset('custom');
    if (onChangeCustomDates) {
      onChangeCustomDates(dateStr, dateStr);
    }
  };

  return (
    <div className="space-y-6 pb-14">
      {/* Top Controls Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Amazon.sa Seller Dashboard</h1>
            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md font-mono">
              SAR Currency
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time financial performance, product margins, Amazon fee reconciliation &amp; settlement analytics.
          </p>
        </div>

        <DateRangeFilter
          currentPreset={datePreset}
          onSelectPreset={onSelectDatePreset}
          customStartDate={customStartDate}
          customEndDate={customEndDate}
          onChangeCustomDates={onChangeCustomDates}
        />
      </div>

      {/* Empty State Banner if no real data has been imported yet */}
      {transactions.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-xs text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-700 text-xl font-bold">
            📥
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">No Transactions in Database Yet</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 leading-relaxed">
              Import your Amazon.sa Custom Transaction Report or Date Range Report CSV. All 7 interactive charts will automatically calculate your daily net profit, sales vs profit comparison, Amazon fees breakdown, top products, loss products, and quantity sold.
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => onNavigateToTab('import')}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
            >
              Import Amazon.sa CSV File
            </button>
            <button
              onClick={() => onNavigateToTab('products')}
              className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Add Product Costs (COGS)
            </button>
          </div>

          <div className="pt-2 text-[11px] text-slate-400">
            How to generate report: Amazon Seller Central &rarr; Reports &rarr; Payments &rarr; Date Range Reports &rarr; Generate Report (Transaction)
          </div>
        </div>
      )}

      {/* Missing Cost Banner */}
      <MissingCostAlert
        transactions={transactions}
        products={products}
        onSaveCost={onSaveProductCost}
      />

      {/* Primary Financial Metric Cards: Total Sales, Total Net Profit, Total Units Sold, Average Profit Margin */}
      <KPIGrid
        metrics={metrics}
        onOpenMissingCosts={() => onNavigateToTab('products')}
      />

      {/* Chart Section 1: Daily Net Profit (Green & Red Bars) */}
      <section aria-label="Daily Net Profit">
        <DailyNetProfitChart dailyData={dailyData} />
      </section>

      {/* Daily Purchase Cost & Product Ledger (Daily / Particular Date details) */}
      <section aria-label="Daily Purchase Cost & Product Ledger">
        <DailyPurchaseDetailsWidget
          dailyData={dailyData}
          transactions={transactions}
          products={products}
          onSaveProductCost={onSaveProductCost}
          onSelectTransaction={onSelectTransaction}
          onFilterBySpecificDate={handleFilterBySpecificDate}
        />
      </section>

      {/* Chart Section 2: Sales vs Net Profit (Daily, Weekly, Monthly comparison) */}
      <section aria-label="Sales vs Net Profit">
        <SalesVsProfitChart
          dailyData={dailyData}
          weeklyData={weeklyData}
          monthlyData={monthlyData}
        />
      </section>

      {/* Chart Section 3 & 4: Amazon Fees Breakdown & Transaction Type Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section aria-label="Amazon Fees Breakdown">
          <AmazonFeesBreakdownChart feesSummary={feesSummary} />
        </section>

        <section aria-label="Transaction Type Breakdown">
          <TransactionTypeBreakdownChart
            typeData={transactionTypeData}
            totalTransactionsCount={transactions.length}
          />
        </section>
      </div>

      {/* Chart Section 5: Quantity Sold (Daily Trend & Product Breakdown) */}
      <section aria-label="Quantity Sold Analytics">
        <QuantitySoldChart
          dailyQuantities={quantityTrends.daily}
          productQuantities={quantityTrends.products}
          totalUnits={quantityTrends.totalUnits}
        />
      </section>

      {/* Chart Section 6 & 7: Top 10 Profitable Products & Loss-Making Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section aria-label="Top 10 Profitable Products">
          <TopProfitableProductsWidget
            products={skuStats}
            onSelectSku={(sku) => {
              onNavigateToTab('transactions');
            }}
          />
        </section>

        <section aria-label="Loss-Making Products">
          <LossMakingProductsWidget
            products={skuStats}
            onSelectSku={(sku) => {
              onNavigateToTab('transactions');
            }}
          />
        </section>
      </div>

      {/* Recent Transactions Strip */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Recent Amazon Transactions</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any Amazon Order ID to inspect complete fee breakdown &amp; locked purchase cost
            </p>
          </div>
          <button
            onClick={() => onNavigateToTab('transactions')}
            className="text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
          >
            View All ({transactions.length}) &rarr;
          </button>
        </div>

        <div className="overflow-x-auto mt-2">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 font-medium">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Order ID</th>
                <th className="py-2.5 px-3">SKU &amp; Product</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3 text-right">Gross Sales</th>
                <th className="py-2.5 px-3 text-right">Settlement</th>
                <th className="py-2.5 px-3 text-right">Purchase Cost</th>
                <th className="py-2.5 px-3 text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentOrders.map((t) => {
                const isPositive = t.netProfit >= 0;
                const d = new Date(t.dateTime);
                const dateFormatted = !isNaN(d.getTime())
                  ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                  : t.dateTime;

                return (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTransaction(t)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-3 text-slate-500 font-mono whitespace-nowrap">{dateFormatted}</td>
                    <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap hover:underline">
                      {t.orderId || (t.type === 'Refund' ? 'Refund' : t.type)}
                    </td>
                    <td className="py-2.5 px-3 max-w-xs truncate">
                      <span className="font-mono text-slate-900 mr-2 font-medium">{t.sku || 'N/A'}</span>
                      <span className="text-slate-500">{t.description}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">{t.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {formatSAR(t.productSales)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatSAR(t.totalSettlement)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {t.hasPurchaseCost ? (
                        <span className="text-slate-700">{formatSAR(t.totalPurchaseCost)}</span>
                      ) : (
                        <span className="text-amber-700 font-medium">Unset</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      <span className={isPositive ? 'text-emerald-700' : 'text-rose-600'}>
                        {formatSAR(t.netProfit, { showSign: true })}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {recentOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-slate-500">
                    No transactions match the current criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
