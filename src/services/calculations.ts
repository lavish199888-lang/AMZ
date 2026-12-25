import {
  AmazonTransaction,
  FinancialMetrics,
  DailyFinancialData,
  WeeklyFinancialData,
  MonthlyFinancialData,
  SkuProfitabilityRecord,
  DateFilterPreset,
  FeesBreakdownSummary,
  TransactionTypeBreakdownItem,
  QuantityDailyData,
  ProductQuantityData,
} from '../types';

export function formatSAR(amount: number, options?: { showSign?: boolean; decimals?: number }): string {
  const decimals = options?.decimals ?? 2;
  const absVal = Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (amount < 0) {
    return `-SAR ${absVal}`;
  }
  if (options?.showSign && amount > 0) {
    return `+SAR ${absVal}`;
  }
  return `SAR ${absVal}`;
}

export function formatPercent(value: number): string {
  if (!isFinite(value) || isNaN(value)) return '0.0%';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

export function filterTransactionsByDate(
  transactions: AmazonTransaction[],
  preset: DateFilterPreset,
  customStart?: string,
  customEnd?: string
): AmazonTransaction[] {
  if (preset === 'all') return transactions;

  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  let fromDate: Date | null = null;
  let toDate: Date | null = null;

  switch (preset) {
    case 'today':
      fromDate = startOfDay(now);
      toDate = endOfDay(now);
      break;
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      fromDate = startOfDay(y);
      toDate = endOfDay(y);
      break;
    }
    case 'last7days': {
      const d7 = new Date(now);
      d7.setDate(d7.getDate() - 7);
      fromDate = startOfDay(d7);
      toDate = endOfDay(now);
      break;
    }
    case 'thisMonth':
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      toDate = endOfDay(now);
      break;
    case 'lastMonth': {
      const firstOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      fromDate = firstOfLastMonth;
      toDate = lastOfLastMonth;
      break;
    }
    case 'last30days': {
      const d30 = new Date(now);
      d30.setDate(d30.getDate() - 30);
      fromDate = startOfDay(d30);
      toDate = endOfDay(now);
      break;
    }
    case 'custom': {
      if (customStart) {
        const parts = customStart.split('-').map(Number);
        if (parts.length === 3 && !isNaN(parts[0])) {
          fromDate = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
        } else {
          fromDate = startOfDay(new Date(customStart));
        }
      }
      if (customEnd) {
        const parts = customEnd.split('-').map(Number);
        if (parts.length === 3 && !isNaN(parts[0])) {
          toDate = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
        } else {
          toDate = endOfDay(new Date(customEnd));
        }
      } else if (customStart) {
        // If only start date is provided, treat as single particular date
        const parts = customStart.split('-').map(Number);
        if (parts.length === 3 && !isNaN(parts[0])) {
          toDate = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
        } else {
          toDate = endOfDay(new Date(customStart));
        }
      }
      break;
    }
  }

  return transactions.filter((t) => {
    if (!t.dateTime) return false;
    const dateOnly = t.dateTime.slice(0, 10);
    // If single date filter matches exact day string:
    if (customStart && (!customEnd || customStart === customEnd) && preset === 'custom') {
      return dateOnly === customStart;
    }

    const txTime = new Date(t.dateTime).getTime();
    if (isNaN(txTime)) return true;
    if (fromDate && txTime < fromDate.getTime()) return false;
    if (toDate && txTime > toDate.getTime()) return false;
    return true;
  });
}

export function calculateMetrics(transactions: AmazonTransaction[]): FinancialMetrics {
  let totalOrders = 0;
  let totalRefunds = 0;
  let totalQuantitySold = 0;
  let totalProductSales = 0;
  let totalShippingCredits = 0;
  let totalPromotionalRebates = 0;
  let totalSellingFees = 0;
  let totalFbaFees = 0;
  let totalOtherFees = 0;
  let totalSettlement = 0;
  let totalPurchaseCost = 0;
  let netProfit = 0;
  let profitableTransactionsCount = 0;
  let lossMakingTransactionsCount = 0;
  let missingCostTransactionsCount = 0;

  const missingSkus = new Set<string>();

  for (const t of transactions) {
    if (t.type === 'Order') {
      totalOrders += 1;
      if (t.quantity > 0) {
        totalQuantitySold += t.quantity;
      }
      if (t.hasPurchaseCost) {
        if (t.netProfit > 0) {
          profitableTransactionsCount += 1;
        } else if (t.netProfit < 0) {
          lossMakingTransactionsCount += 1;
        }
      } else if (t.sku) {
        missingCostTransactionsCount += 1;
        missingSkus.add(t.sku);
      }
    } else if (t.type === 'Refund') {
      totalRefunds += 1;
    }

    totalProductSales += t.productSales || 0;
    totalShippingCredits += t.shippingCredits || 0;
    totalPromotionalRebates += t.promotionalRebates || 0;
    totalSellingFees += t.sellingFees || 0;
    totalFbaFees += t.fbaFees || 0;
    totalOtherFees += (t.otherTransactionFees || 0) + (t.other || 0);
    totalSettlement += t.totalSettlement || 0;
    totalPurchaseCost += t.totalPurchaseCost || 0;
    netProfit += t.netProfit || 0;
  }

  const totalAmazonFees = totalSellingFees + totalFbaFees + totalOtherFees;
  const profitMarginPercent = totalProductSales !== 0 ? (netProfit / totalProductSales) * 100 : 0;
  const averageOrderValue = totalOrders > 0 ? totalProductSales / totalOrders : 0;
  const averageProfitPerOrder = totalOrders > 0 ? netProfit / totalOrders : 0;

  return {
    totalTransactions: transactions.length,
    totalOrders,
    totalRefunds,
    totalQuantitySold,
    totalProductSales: Number(totalProductSales.toFixed(2)),
    totalShippingCredits: Number(totalShippingCredits.toFixed(2)),
    totalPromotionalRebates: Number(totalPromotionalRebates.toFixed(2)),
    totalSellingFees: Number(totalSellingFees.toFixed(2)),
    totalFbaFees: Number(totalFbaFees.toFixed(2)),
    totalOtherFees: Number(totalOtherFees.toFixed(2)),
    totalAmazonFees: Number(totalAmazonFees.toFixed(2)),
    totalSettlement: Number(totalSettlement.toFixed(2)),
    totalPurchaseCost: Number(totalPurchaseCost.toFixed(2)),
    netProfit: Number(netProfit.toFixed(2)),
    profitMarginPercent: Number(profitMarginPercent.toFixed(2)),
    profitableTransactionsCount,
    lossMakingTransactionsCount,
    missingCostTransactionsCount,
    missingCostSkusCount: missingSkus.size,
    averageOrderValue: Number(averageOrderValue.toFixed(2)),
    averageProfitPerOrder: Number(averageProfitPerOrder.toFixed(2)),
  };
}

export function groupDailyFinancials(transactions: AmazonTransaction[]): DailyFinancialData[] {
  const map: Record<string, DailyFinancialData> = {};

  for (const t of transactions) {
    if (!t.dateTime) continue;
    const dateStr = t.dateTime.slice(0, 10); // YYYY-MM-DD
    if (!map[dateStr]) {
      const d = new Date(dateStr);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      map[dateStr] = {
        date: dateStr,
        label,
        sales: 0,
        settlement: 0,
        purchaseCost: 0,
        netProfit: 0,
        fees: 0,
        orderCount: 0,
      };
    }

    if (t.type === 'Order') {
      map[dateStr].orderCount += 1;
    }

    map[dateStr].sales += t.productSales || 0;
    map[dateStr].settlement += t.totalSettlement || 0;
    map[dateStr].purchaseCost += t.totalPurchaseCost || 0;
    map[dateStr].netProfit += t.netProfit || 0;
    map[dateStr].fees += (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0) + (t.other || 0);
  }

  // Sort ascending by date
  return Object.values(map)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => ({
      ...item,
      sales: Number(item.sales.toFixed(2)),
      settlement: Number(item.settlement.toFixed(2)),
      purchaseCost: Number(item.purchaseCost.toFixed(2)),
      netProfit: Number(item.netProfit.toFixed(2)),
      fees: Number(Math.abs(item.fees).toFixed(2)),
    }));
}

export function groupMonthlyFinancials(transactions: AmazonTransaction[]): MonthlyFinancialData[] {
  const map: Record<string, MonthlyFinancialData> = {};

  for (const t of transactions) {
    if (!t.dateTime) continue;
    const monthStr = t.dateTime.slice(0, 7); // YYYY-MM
    if (!map[monthStr]) {
      const [year, month] = monthStr.split('-');
      const d = new Date(Number(year), Number(month) - 1, 1);
      const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      map[monthStr] = {
        month: monthStr,
        label,
        sales: 0,
        settlement: 0,
        purchaseCost: 0,
        netProfit: 0,
        marginPercent: 0,
      };
    }

    map[monthStr].sales += t.productSales || 0;
    map[monthStr].settlement += t.totalSettlement || 0;
    map[monthStr].purchaseCost += t.totalPurchaseCost || 0;
    map[monthStr].netProfit += t.netProfit || 0;
  }

  return Object.values(map)
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((item) => {
      const margin = item.sales !== 0 ? (item.netProfit / item.sales) * 100 : 0;
      return {
        ...item,
        sales: Number(item.sales.toFixed(2)),
        settlement: Number(item.settlement.toFixed(2)),
        purchaseCost: Number(item.purchaseCost.toFixed(2)),
        netProfit: Number(item.netProfit.toFixed(2)),
        marginPercent: Number(margin.toFixed(1)),
      };
    });
}

export function calculateSkuProfitability(
  transactions: AmazonTransaction[],
  productCosts: Record<string, number>
): SkuProfitabilityRecord[] {
  const map: Record<string, SkuProfitabilityRecord> = {};

  for (const t of transactions) {
    if (!t.sku) continue;
    const sku = t.sku.trim();
    if (!map[sku]) {
      const cost = productCosts[sku] ?? (t.unitPurchaseCost ?? 0);
      map[sku] = {
        sku,
        title: t.description || sku,
        category: 'Grocery & FMCG',
        unitsSold: 0,
        refundedUnits: 0,
        returnRate: 0,
        unitCost: cost,
        totalSales: 0,
        totalAmazonFees: 0,
        totalSettlement: 0,
        totalPurchaseCost: 0,
        netProfit: 0,
        marginPercent: 0,
        hasCost: cost > 0,
      };
    }

    if (t.type === 'Order') {
      map[sku].unitsSold += Math.max(0, t.quantity);
    } else if (t.type === 'Refund') {
      map[sku].refundedUnits += Math.abs(t.quantity || 1);
    }

    map[sku].totalSales += t.productSales || 0;
    map[sku].totalAmazonFees += (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0);
    map[sku].totalSettlement += t.totalSettlement || 0;
    map[sku].totalPurchaseCost += t.totalPurchaseCost || 0;
    map[sku].netProfit += t.netProfit || 0;
  }

  return Object.values(map).map((item) => {
    const totalHandled = item.unitsSold + item.refundedUnits;
    const returnRate = totalHandled > 0 ? (item.refundedUnits / totalHandled) * 100 : 0;
    const margin = item.totalSales !== 0 ? (item.netProfit / item.totalSales) * 100 : 0;
    return {
      ...item,
      totalSales: Number(item.totalSales.toFixed(2)),
      totalAmazonFees: Number(item.totalAmazonFees.toFixed(2)),
      totalSettlement: Number(item.totalSettlement.toFixed(2)),
      totalPurchaseCost: Number(item.totalPurchaseCost.toFixed(2)),
      netProfit: Number(item.netProfit.toFixed(2)),
      returnRate: Number(returnRate.toFixed(1)),
      marginPercent: Number(margin.toFixed(1)),
    };
  });
}

function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function groupWeeklyFinancials(transactions: AmazonTransaction[]): WeeklyFinancialData[] {
  const map: Record<string, WeeklyFinancialData> = {};

  for (const t of transactions) {
    if (!t.dateTime) continue;
    const dateObj = new Date(t.dateTime);
    if (isNaN(dateObj.getTime())) continue;

    // Get Monday of that week
    const d = new Date(dateObj);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.getFullYear(), d.getMonth(), diff);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const weekNum = getWeekNumber(monday);
    const weekKey = `${monday.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;

    if (!map[weekKey]) {
      const mLabel = monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const sLabel = sunday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      map[weekKey] = {
        week: weekKey,
        label: `${mLabel} - ${sLabel}`,
        sales: 0,
        settlement: 0,
        purchaseCost: 0,
        netProfit: 0,
        fees: 0,
        orderCount: 0,
        marginPercent: 0,
      };
    }

    if (t.type === 'Order') {
      map[weekKey].orderCount += 1;
    }

    map[weekKey].sales += t.productSales || 0;
    map[weekKey].settlement += t.totalSettlement || 0;
    map[weekKey].purchaseCost += t.totalPurchaseCost || 0;
    map[weekKey].netProfit += t.netProfit || 0;
    map[weekKey].fees += (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0) + (t.other || 0);
  }

  return Object.values(map)
    .sort((a, b) => a.week.localeCompare(b.week))
    .map((item) => {
      const margin = item.sales !== 0 ? (item.netProfit / item.sales) * 100 : 0;
      return {
        ...item,
        sales: Number(item.sales.toFixed(2)),
        settlement: Number(item.settlement.toFixed(2)),
        purchaseCost: Number(item.purchaseCost.toFixed(2)),
        netProfit: Number(item.netProfit.toFixed(2)),
        fees: Number(Math.abs(item.fees).toFixed(2)),
        marginPercent: Number(margin.toFixed(1)),
      };
    });
}

export function calculateAmazonFeesBreakdown(transactions: AmazonTransaction[]): FeesBreakdownSummary {
  let referralTotal = 0;
  let fulfillmentTotal = 0;
  let otherTotal = 0;
  let promotionalTotal = 0;
  let grossSales = 0;

  for (const t of transactions) {
    referralTotal += Math.abs(t.sellingFees || 0);
    fulfillmentTotal += Math.abs(t.fbaFees || 0);
    otherTotal += Math.abs((t.otherTransactionFees || 0) + (t.other || 0));
    promotionalTotal += Math.abs(t.promotionalRebates || 0);
    grossSales += t.productSales || 0;
  }

  const totalFees = referralTotal + fulfillmentTotal + otherTotal + promotionalTotal;

  const items = [
    {
      id: 'referral',
      name: 'Referral Fees (Selling Commission)',
      description: 'Amazon category commission (typically 10% - 15% on FMCG)',
      amount: Number(referralTotal.toFixed(2)),
      rawAmount: -referralTotal,
      percentOfTotalFees: totalFees > 0 ? Number(((referralTotal / totalFees) * 100).toFixed(1)) : 0,
      percentOfSales: grossSales > 0 ? Number(((referralTotal / grossSales) * 100).toFixed(1)) : 0,
      color: '#f59e0b', // amber-500
    },
    {
      id: 'fulfillment',
      name: 'FBA Fulfillment Fees',
      description: 'Pick, pack, weight handling & Riyadh/Jeddah warehousing',
      amount: Number(fulfillmentTotal.toFixed(2)),
      rawAmount: -fulfillmentTotal,
      percentOfTotalFees: totalFees > 0 ? Number(((fulfillmentTotal / totalFees) * 100).toFixed(1)) : 0,
      percentOfSales: grossSales > 0 ? Number(((fulfillmentTotal / grossSales) * 100).toFixed(1)) : 0,
      color: '#3b82f6', // blue-500
    },
    {
      id: 'other',
      name: 'Other Transaction & Account Charges',
      description: 'Monthly Pro subscription, inventory adjustments & closing fees',
      amount: Number(otherTotal.toFixed(2)),
      rawAmount: -otherTotal,
      percentOfTotalFees: totalFees > 0 ? Number(((otherTotal / totalFees) * 100).toFixed(1)) : 0,
      percentOfSales: grossSales > 0 ? Number(((otherTotal / grossSales) * 100).toFixed(1)) : 0,
      color: '#8b5cf6', // purple-500
    },
  ];

  if (promotionalTotal > 0) {
    items.push({
      id: 'promotional',
      name: 'Promotional Rebates',
      description: 'Seller-funded discounts and vouchers',
      amount: Number(promotionalTotal.toFixed(2)),
      rawAmount: -promotionalTotal,
      percentOfTotalFees: totalFees > 0 ? Number(((promotionalTotal / totalFees) * 100).toFixed(1)) : 0,
      percentOfSales: grossSales > 0 ? Number(((promotionalTotal / grossSales) * 100).toFixed(1)) : 0,
      color: '#ec4899', // pink-500
    });
  }

  return {
    items,
    totalFees: Number(totalFees.toFixed(2)),
    totalSales: Number(grossSales.toFixed(2)),
    feeToSalesRatio: grossSales > 0 ? Number(((totalFees / grossSales) * 100).toFixed(1)) : 0,
  };
}

export function calculateTransactionTypeBreakdown(
  transactions: AmazonTransaction[]
): TransactionTypeBreakdownItem[] {
  const map: Record<string, {
    count: number;
    sales: number;
    settlement: number;
    cost: number;
    profit: number;
  }> = {};

  const typeColors: Record<string, string> = {
    Order: '#10b981', // emerald-500
    Refund: '#ef4444', // rose-500
    Adjustment: '#f59e0b', // amber-500
    'Service Fee': '#8b5cf6', // violet-500
    Transfer: '#06b6d4', // cyan-500
    'FBA Inventory Fee': '#6366f1', // indigo-500
    Other: '#64748b', // slate-500
  };

  for (const t of transactions) {
    const rawType = t.type || 'Other';
    if (!map[rawType]) {
      map[rawType] = { count: 0, sales: 0, settlement: 0, cost: 0, profit: 0 };
    }
    map[rawType].count += 1;
    map[rawType].sales += t.productSales || 0;
    map[rawType].settlement += t.totalSettlement || 0;
    map[rawType].cost += t.totalPurchaseCost || 0;
    map[rawType].profit += t.netProfit || 0;
  }

  const totalCount = transactions.length || 1;

  // Order priority list
  const priority = ['Order', 'Refund', 'Adjustment', 'Service Fee', 'FBA Inventory Fee', 'Transfer', 'Other'];

  return Object.keys(map)
    .sort((a, b) => {
      const idxA = priority.indexOf(a);
      const idxB = priority.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return map[b].count - map[a].count;
    })
    .map((typeName) => {
      const data = map[typeName];
      return {
        type: typeName,
        count: data.count,
        totalSales: Number(data.sales.toFixed(2)),
        totalSettlement: Number(data.settlement.toFixed(2)),
        totalPurchaseCost: Number(data.cost.toFixed(2)),
        netProfit: Number(data.profit.toFixed(2)),
        percentageOfCount: Number(((data.count / totalCount) * 100).toFixed(1)),
        color: typeColors[typeName] || '#94a3b8',
      };
    });
}

export function calculateQuantityTrends(transactions: AmazonTransaction[]): {
  daily: QuantityDailyData[];
  products: ProductQuantityData[];
  totalUnits: number;
} {
  const dailyMap: Record<string, { units: number; orders: number }> = {};
  const productMap: Record<string, { title: string; sold: number; refunded: number }> = {};
  let totalUnits = 0;

  for (const t of transactions) {
    if (t.dateTime) {
      const dateStr = t.dateTime.slice(0, 10);
      if (!dailyMap[dateStr]) {
        dailyMap[dateStr] = { units: 0, orders: 0 };
      }
      if (t.type === 'Order') {
        const qty = Math.max(0, t.quantity || 0);
        dailyMap[dateStr].units += qty;
        dailyMap[dateStr].orders += 1;
        totalUnits += qty;
      }
    }

    if (t.sku) {
      const sku = t.sku.trim();
      if (!productMap[sku]) {
        productMap[sku] = {
          title: t.description || sku,
          sold: 0,
          refunded: 0,
        };
      }
      if (t.type === 'Order') {
        productMap[sku].sold += Math.max(0, t.quantity || 0);
      } else if (t.type === 'Refund') {
        productMap[sku].refunded += Math.abs(t.quantity || 1);
      }
    }
  }

  const daily: QuantityDailyData[] = Object.keys(dailyMap)
    .sort()
    .map((dateStr) => {
      const d = new Date(dateStr);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return {
        date: dateStr,
        label,
        units: dailyMap[dateStr].units,
        orders: dailyMap[dateStr].orders,
      };
    });

  const products: ProductQuantityData[] = Object.keys(productMap)
    .map((sku) => {
      const p = productMap[sku];
      return {
        sku,
        title: p.title,
        unitsSold: p.sold,
        refundedUnits: p.refunded,
        netUnits: p.sold - p.refunded,
        percentageOfTotal: totalUnits > 0 ? Number(((p.sold / totalUnits) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.unitsSold - a.unitsSold);

  return { daily, products, totalUnits };
}

export function getTopProfitableProducts(
  skuStats: SkuProfitabilityRecord[],
  limit = 10
): SkuProfitabilityRecord[] {
  return [...skuStats]
    .filter((p) => p.netProfit > 0)
    .sort((a, b) => b.netProfit - a.netProfit)
    .slice(0, limit);
}

export function getLossMakingProducts(
  skuStats: SkuProfitabilityRecord[]
): SkuProfitabilityRecord[] {
  return [...skuStats]
    .filter((p) => p.netProfit < 0)
    .sort((a, b) => a.netProfit - b.netProfit);
}

