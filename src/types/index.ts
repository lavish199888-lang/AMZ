export type TransactionType =
  | 'Order'
  | 'Refund'
  | 'Adjustment'
  | 'Service Fee'
  | 'FBA Inventory Fee'
  | 'Transfer'
  | 'Other';

export interface AmazonTransaction {
  id: string; // unique internal ID or hash
  transactionId?: string; // explicit Amazon Transaction ID / reference ID if present
  dateTime: string; // ISO string e.g. 2024-10-14T14:30:00Z
  settlementId?: string;
  type: TransactionType;
  orderId: string; // e.g. 405-1234567-8901234
  sku: string;
  description: string;
  quantity: number;
  marketplace: string; // e.g. amazon.sa
  fulfillment: 'Amazon' | 'Merchant' | string; // FBA vs FBM
  city?: string;
  state?: string;
  postalCode?: string;

  // Revenue & Credits
  productSales: number; // Gross price paid by buyer (positive on order, negative on refund)
  shippingCredits: number;
  giftWrapCredits: number;
  promotionalRebates: number; // usually negative or 0

  // Taxes
  salesTaxCollected: number;
  marketplaceFacilitatorTax: number;

  // Amazon Fees (usually negative)
  sellingFees: number; // Referral fee, closing fee
  fbaFees: number; // Pick & Pack, weight handling
  otherTransactionFees: number;
  other: number; // storage, subscriptions, etc.

  // Total Amazon Settlement payout for this row
  totalSettlement: number;

  // Cost & Profit (Calculated / Enriched)
  unitPurchaseCost?: number; // COGS per unit in SAR
  totalPurchaseCost: number; // quantity * unitPurchaseCost (0 if missing)
  hasPurchaseCost: boolean;
  netProfit: number; // totalSettlement - totalPurchaseCost
  profitMarginPercent: number; // (netProfit / productSales) * 100
  isProfitable: boolean;
}

export interface ProductCostRecord {
  sku: string;
  asin?: string;
  title: string;
  category: string;
  unitPurchaseCost: number; // in SAR
  packagingCost?: number; // optional in SAR
  supplier?: string;
  notes?: string;
  imageUrl?: string;
  updatedAt: string;
}

export interface SettlementSummary {
  settlementId: string;
  startDate: string;
  endDate: string;
  orderCount: number;
  refundCount: number;
  totalSales: number;
  totalFees: number;
  totalSettlement: number;
  totalPurchaseCost: number;
  totalNetProfit: number;
}

export type DateFilterPreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'thisMonth'
  | 'lastMonth'
  | 'last30days'
  | 'all'
  | 'custom';

export interface FilterState {
  datePreset: DateFilterPreset;
  customStartDate?: string;
  customEndDate?: string;
  searchQuery: string;
  transactionType: string;
  profitFilter: 'all' | 'profitable' | 'loss' | 'missingCost';
  fulfillment: 'all' | 'Amazon' | 'Merchant';
}

export interface FinancialMetrics {
  totalTransactions: number;
  totalOrders: number;
  totalRefunds: number;
  totalQuantitySold: number;
  totalProductSales: number;
  totalShippingCredits: number;
  totalPromotionalRebates: number;
  totalSellingFees: number;
  totalFbaFees: number;
  totalOtherFees: number;
  totalAmazonFees: number;
  totalSettlement: number;
  totalPurchaseCost: number;
  netProfit: number;
  profitMarginPercent: number;
  profitableTransactionsCount: number;
  lossMakingTransactionsCount: number;
  missingCostTransactionsCount: number;
  missingCostSkusCount: number;
  averageOrderValue: number;
  averageProfitPerOrder: number;
}

export interface DailyFinancialData {
  date: string; // YYYY-MM-DD
  label: string; // Oct 14
  sales: number;
  settlement: number;
  purchaseCost: number;
  netProfit: number;
  fees: number;
  orderCount: number;
}

export interface MonthlyFinancialData {
  month: string; // YYYY-MM
  label: string; // Oct 2024
  sales: number;
  settlement: number;
  purchaseCost: number;
  netProfit: number;
  marginPercent: number;
}

export interface SkuProfitabilityRecord {
  sku: string;
  title: string;
  category: string;
  unitsSold: number;
  refundedUnits: number;
  returnRate: number;
  unitCost: number;
  totalSales: number;
  totalAmazonFees: number;
  totalSettlement: number;
  totalPurchaseCost: number;
  netProfit: number;
  marginPercent: number;
  hasCost: boolean;
}

export interface WeeklyFinancialData {
  week: string; // e.g. 2024-W42
  label: string; // e.g. Oct 14 - Oct 20
  sales: number;
  settlement: number;
  purchaseCost: number;
  netProfit: number;
  fees: number;
  orderCount: number;
  marginPercent: number;
}

export interface FeesBreakdownItem {
  id: string;
  name: string;
  description: string;
  amount: number; // positive absolute SAR value for charts
  rawAmount: number; // actual negative/positive from ledger
  percentOfTotalFees: number;
  percentOfSales: number;
  color: string;
}

export interface FeesBreakdownSummary {
  items: FeesBreakdownItem[];
  totalFees: number;
  totalSales: number;
  feeToSalesRatio: number;
}

export interface TransactionTypeBreakdownItem {
  type: string;
  count: number;
  totalSales: number;
  totalSettlement: number;
  totalPurchaseCost: number;
  netProfit: number;
  percentageOfCount: number;
  color: string;
}

export interface QuantityDailyData {
  date: string;
  label: string;
  units: number;
  orders: number;
}

export interface ProductQuantityData {
  sku: string;
  title: string;
  unitsSold: number;
  refundedUnits: number;
  netUnits: number;
  percentageOfTotal: number;
}

export interface ImportSummary {
  totalUploadedRows: number;
  newTransactionsAdded: number;
  duplicateTransactionsSkipped: number;
  totalUniqueTransactions: number;
  newSkusFound: string[];
  dateRange: { start: string; end: string } | null;
  timestamp: string;
  fileName?: string;
}

export interface ImportDeduplicationPreview {
  totalRows: number;
  newTransactions: AmazonTransaction[];
  duplicateTransactions: AmazonTransaction[];
  newSkus: string[];
  totalSalesPreview: number;
  totalSettlementPreview: number;
  currentDbCount: number;
  projectedDbCount: number;
  dateRange: { start: string; end: string } | null;
}

export type ListingStatus = 'Active' | 'Out of stock' | 'Inactive' | string;
export type BuyBoxStatus = 'Winning' | 'Losing' | 'Suppressed' | 'Priced Below' | 'No Offer';
export type FulfillmentType = 'AFN' | 'MFN' | string;

export interface AmazonListingItem {
  id: string; // ASIN + '-' + SKU
  asin: string;
  sku: string;
  fnsku: string;
  productName: string;
  brand: string;
  yourPrice: number; // My Selling Price in SAR
  status: ListingStatus;
  availableQty: number;
  fulfillment: FulfillmentType;
  buyBoxPrice: number | null; // Buy Box Price in SAR (null if missing / suppressed)
  lowestPrice: number | null; // Lowest Offer Price in SAR (null if missing)
  dateCreated: string;

  // Analysis & Comparative fields
  hasBuyBox: boolean;
  buyBoxStatus: BuyBoxStatus;
  buyBoxHolder: 'You' | 'Competitor' | 'None';

  // Price differences
  diffVsLowestSAR: number | null; // lowestPrice - yourPrice (negative = competitor is cheaper than you)
  diffVsLowestPct: number | null; // ((lowestPrice - yourPrice) / yourPrice) * 100
  diffVsBuyBoxSAR: number | null; // buyBoxPrice - yourPrice
  diffVsBuyBoxPct: number | null;

  isUndercutByCompetitor: boolean; // lowestPrice !== null && lowestPrice < yourPrice

  // Health & issues flags
  isMissingPrice: boolean; // yourPrice <= 0
  isOutOfStock: boolean;
  isInactive: boolean;
  isBuyBoxSuppressed: boolean;
  isMissingCost: boolean; // Not in product cost catalog

  // Profit Protection & Recommendations
  cogs?: number; // from ProductCostRecord
  isEstimatedCost?: boolean;
  targetMarginPct?: number;
  estimatedAmazonFee?: number; // Estimated referral & fulfillment fee
  breakEvenPrice?: number;
  targetProfitPrice?: number;
  recommendedPrice: number | null;
  recommendationReason: string;
  recommendationType:
    | 'hold'
    | 'match_bb'
    | 'match_lowest'
    | 'increase_to_bb'
    | 'reduce_price'
    | 'protect_margin'
    | 'missing_cost'
    | 'out_of_stock';
}

export interface ListingFilterState {
  searchQuery: string;
  brand: string;
  status: 'all' | 'Active' | 'Out of stock' | 'Inactive';
  buyBoxStatus: 'all' | 'Winning' | 'Losing' | 'Suppressed' | 'Priced Below';
  fulfillment: 'all' | 'AFN' | 'MFN';
  issueFilter: 'all' | 'undercut' | 'suppressed' | 'out_of_stock' | 'inactive' | 'missing_cost' | 'margin_risk';
  costFilter?: 'all' | 'verified' | 'estimated' | 'missing' | 'under20' | '20to50' | 'over50';
  minCost?: string;
  maxCost?: string;
  sortBy:
    | 'priceDiffAsc'
    | 'priceDiffDesc'
    | 'yourPriceDesc'
    | 'yourPriceAsc'
    | 'costDesc'
    | 'costAsc'
    | 'qtyDesc'
    | 'productName'
    | 'status';
}

export interface ListingSummaryMetrics {
  totalListings: number;
  activeListings: number;
  outOfStockListings: number;
  inactiveListings: number;

  buyBoxAvailableCount: number;
  buyBoxWinningCount: number;
  buyBoxLosingCount: number;
  buyBoxSuppressedCount: number;
  buyBoxPricedBelowCount: number;
  buyBoxWinRate: number; // (winning / available) * 100

  undercutCount: number; // Competitors selling below your price
  totalInventoryUnits: number;

  missingCostCount: number;
  marginRiskCount: number;
  avgYourPrice: number;
  avgLowestPrice: number;
  avgBuyBoxPrice: number;
  avgPurchaseCost: number;
  itemsWithCostCount: number;
}

export interface DailyExcelEntry {
  id: string;
  date: string; // ISO date YYYY-MM-DD e.g. "2026-01-01"
  displayDate: string; // e.g. "1-Jan", "2-Jan"
  grossSale: number; // G.TOTAL SALE in SAR
  sale?: number; // Backward-compatible alias
  amazonFees: number; // AMAZON FEES in SAR
  totalAmazonFees?: number; // Alias for amazonFees
  netSettlement: number; // NET SETTLEMENT (Amazon Payout in SAR)
  purchase: number; // PURCHASE (Product Cost in SAR)
  netProfit: number; // NET PROFIT = NET SETTLEMENT - PURCHASE
  isFeeMissing?: boolean; // True if fee data is missing from report and pending user input
  notes?: string;
}

export interface DailyExcelSummary {
  totalGrossSale: number;
  totalPurchase: number;
  totalNetSettlement: number;
  totalAmazonFees: number;
  totalNetProfit: number;
  profitMarginPercent: number;
  rowCount: number;
}
