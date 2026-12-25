import * as XLSX from 'xlsx';
import {
  AmazonListingItem,
  AmazonTransaction,
  ListingSummaryMetrics,
  ProductCostRecord,
  ListingStatus,
  BuyBoxStatus,
  FulfillmentType,
} from '../types';

const KNOWN_MULTIWORD_BRANDS = [
  'Head & Shoulders',
  'Betty Crocker',
  'Al Walimah',
  'Al Shalan',
  'Al Kbous',
  'Abu Sumbulatein',
  'Orient Gardens',
  "Tim Horton's",
  'Arm & Hammer',
  'Golden Chair',
  'Sun White',
  'Sunwhite',
  'Baidar Real',
  'Al Nakhla',
  'Al Alali',
  'Al Douri',
  "Green's",
  'Lipton',
  'Johnson & Johnson',
  'Tresemme',
  'Natureland',
  'Nature Valley',
  'Lotus Biscoff',
];

export function extractBrand(productName: string): string {
  if (!productName) return 'Other';
  const clean = productName.trim();
  for (const b of KNOWN_MULTIWORD_BRANDS) {
    if (clean.toLowerCase().startsWith(b.toLowerCase())) return b;
  }
  const firstWord = clean.split(/[\s,.-]/)[0];
  if (firstWord && firstWord.length > 2) {
    return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
  }
  return 'Other';
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += c;
    }
  }
  result.push(current);
  return result;
}

export function buildListingItem(
  raw: {
    asin: string;
    sku: string;
    fnsku: string;
    productName: string;
    yourPrice: number;
    status: ListingStatus;
    availableQty: number;
    fulfillment: FulfillmentType;
    buyBoxPrice: number | null;
    lowestPrice: number | null;
    dateCreated: string;
  },
  costMapBySku: Map<string, ProductCostRecord>,
  costMapByAsin?: Map<string, ProductCostRecord>,
  transactionCostMap?: Map<string, number>,
  targetMarginPct = 20,
  autoEstimateBenchmark = true
): AmazonListingItem {
  const yourPrice = Number.isFinite(raw.yourPrice) ? Math.max(0, raw.yourPrice) : 0;
  const buyBoxPrice = raw.buyBoxPrice !== null && Number.isFinite(raw.buyBoxPrice) && raw.buyBoxPrice > 0
    ? raw.buyBoxPrice
    : null;
  const lowestPrice = raw.lowestPrice !== null && Number.isFinite(raw.lowestPrice) && raw.lowestPrice > 0
    ? raw.lowestPrice
    : null;

  const brand = extractBrand(raw.productName);
  const skuNorm = raw.sku.trim().toLowerCase();
  const asinNorm = raw.asin.trim().toUpperCase();

  // 1. Check direct SKU match in Product Costs catalog
  let costRecord = costMapBySku.get(skuNorm);

  // 2. Fallback to ASIN match in Product Costs catalog
  if (!costRecord && costMapByAsin && asinNorm) {
    costRecord = costMapByAsin.get(asinNorm);
  }

  let cogs: number | undefined;
  let isEstimatedCost = false;
  let isMissingCost = false;

  if (costRecord && costRecord.unitPurchaseCost > 0) {
    cogs = costRecord.unitPurchaseCost;
    isEstimatedCost = false;
    isMissingCost = false;
  } else if (transactionCostMap && (transactionCostMap.has(skuNorm) || transactionCostMap.has(asinNorm))) {
    const txCost = transactionCostMap.get(skuNorm) ?? transactionCostMap.get(asinNorm);
    if (txCost && txCost > 0) {
      cogs = txCost;
      isEstimatedCost = false;
      isMissingCost = false;
    }
  }

  // 3. If still unset, apply standard wholesale purchase cost benchmark (65% of your selling price)
  if (cogs === undefined || cogs <= 0) {
    if (autoEstimateBenchmark && yourPrice > 0) {
      cogs = Number((yourPrice * 0.65).toFixed(2));
      isEstimatedCost = true;
      isMissingCost = true; // Still marked as missing explicit manual cost
    } else {
      isMissingCost = true;
    }
  }

  // Buy Box status & holder evaluation
  let buyBoxStatus: BuyBoxStatus = 'Suppressed';
  let buyBoxHolder: 'You' | 'Competitor' | 'None' = 'None';
  let hasBuyBox = false;

  if (buyBoxPrice === null) {
    buyBoxStatus = 'Suppressed';
    buyBoxHolder = 'None';
  } else if (Math.abs(yourPrice - buyBoxPrice) <= 0.05) {
    buyBoxStatus = 'Winning';
    buyBoxHolder = 'You';
    hasBuyBox = true;
  } else if (yourPrice > buyBoxPrice) {
    buyBoxStatus = 'Losing';
    buyBoxHolder = 'Competitor';
    hasBuyBox = false;
  } else {
    // yourPrice < buyBoxPrice (seller is priced below current BB)
    buyBoxStatus = 'Priced Below';
    buyBoxHolder = 'You';
    hasBuyBox = true;
  }

  // Price differences
  const diffVsLowestSAR = lowestPrice !== null ? Number((lowestPrice - yourPrice).toFixed(2)) : null;
  const diffVsLowestPct =
    lowestPrice !== null && yourPrice > 0
      ? Number((((lowestPrice - yourPrice) / yourPrice) * 100).toFixed(1))
      : null;

  const diffVsBuyBoxSAR = buyBoxPrice !== null ? Number((buyBoxPrice - yourPrice).toFixed(2)) : null;
  const diffVsBuyBoxPct =
    buyBoxPrice !== null && yourPrice > 0
      ? Number((((buyBoxPrice - yourPrice) / yourPrice) * 100).toFixed(1))
      : null;

  const isUndercutByCompetitor = lowestPrice !== null && lowestPrice < yourPrice;

  const statusNorm = (raw.status || '').toLowerCase();
  const isOutOfStock = statusNorm.includes('out of stock') || raw.availableQty <= 0;
  const isInactive = statusNorm.includes('inactive');
  const isMissingPrice = yourPrice <= 0;
  const isBuyBoxSuppressed = buyBoxPrice === null;

  // Profit Protection & Target Margin Math
  // Amazon.sa FMCG standard referral fee ~12% + estimated FBA fee SAR 6.50 (or SAR 3.50 for merchant)
  const isFba = (raw.fulfillment || '').toUpperCase().includes('AFN');
  const estimatedFbaFee = isFba ? 6.5 : 3.5;
  const referralRate = 0.12; // 12% referral fee
  const estimatedAmazonFee = yourPrice > 0 ? Number((yourPrice * referralRate + estimatedFbaFee).toFixed(2)) : undefined;

  let breakEvenPrice: number | undefined;
  let targetProfitPrice: number | undefined;
  let recommendedPrice: number | null = null;
  let recommendationReason = '';
  let recommendationType: AmazonListingItem['recommendationType'] = 'hold';

  if (cogs && cogs > 0) {
    // Break-even price = (cogs + fixedFee) / (1 - referralRate)
    breakEvenPrice = Number(((cogs + estimatedFbaFee) / (1 - referralRate)).toFixed(2));
    const targetProfitMargin = targetMarginPct / 100;
    targetProfitPrice = Number(((cogs * (1 + targetProfitMargin) + estimatedFbaFee) / (1 - referralRate)).toFixed(2));

    const effectiveCompetitorPrice = lowestPrice || buyBoxPrice;

    if (isOutOfStock) {
      recommendationType = 'out_of_stock';
      recommendationReason = 'Inventory depleted. Replenish stock before adjusting price.';
      recommendedPrice = yourPrice;
    } else if (effectiveCompetitorPrice && effectiveCompetitorPrice < breakEvenPrice) {
      recommendationType = 'protect_margin';
      recommendationReason = `Competitor selling at SAR ${effectiveCompetitorPrice.toFixed(2)}, below your break-even cost (SAR ${breakEvenPrice.toFixed(2)}). Do not match to prevent financial loss.`;
      recommendedPrice = Math.max(yourPrice, breakEvenPrice);
    } else if (effectiveCompetitorPrice && yourPrice > effectiveCompetitorPrice) {
      if (effectiveCompetitorPrice >= targetProfitPrice) {
        recommendationType = buyBoxPrice ? 'match_bb' : 'match_lowest';
        recommendationReason = `Match competitor at SAR ${effectiveCompetitorPrice.toFixed(2)} to reclaim Buy Box while securing ${targetMarginPct}%+ target margin.`;
        recommendedPrice = effectiveCompetitorPrice;
      } else {
        recommendationType = 'match_lowest';
        const expectedMargin = Math.round(
          (((effectiveCompetitorPrice * (1 - referralRate) - estimatedFbaFee - cogs) / effectiveCompetitorPrice) * 100)
        );
        recommendationReason = `Competitor undercuts at SAR ${effectiveCompetitorPrice.toFixed(2)}. Matching protects break-even with ~${expectedMargin}% margin.`;
        recommendedPrice = effectiveCompetitorPrice;
      }
    } else if (buyBoxPrice && yourPrice < buyBoxPrice) {
      recommendationType = 'increase_to_bb';
      recommendationReason = `Opportunity: Raise price by SAR ${(buyBoxPrice - yourPrice).toFixed(2)} to match Buy Box at SAR ${buyBoxPrice.toFixed(2)} and maximize profit.`;
      recommendedPrice = buyBoxPrice;
    } else if (hasBuyBox) {
      recommendationType = 'hold';
      recommendationReason = 'Winning Buy Box with healthy margin. Keep current price.';
      recommendedPrice = yourPrice;
    } else {
      recommendationType = 'hold';
      recommendationReason = 'Current pricing optimal for current market conditions.';
      recommendedPrice = yourPrice;
    }
  } else {
    // Missing cost record
    recommendationType = 'missing_cost';
    recommendationReason = 'Add purchase cost to calculate break-even and profit-protected pricing.';
    recommendedPrice = buyBoxPrice || lowestPrice || yourPrice;
  }

  return {
    id: `${raw.asin}-${raw.sku}`,
    asin: raw.asin,
    sku: raw.sku,
    fnsku: raw.fnsku,
    productName: raw.productName,
    brand,
    yourPrice,
    status: raw.status || 'Active',
    availableQty: raw.availableQty || 0,
    fulfillment: raw.fulfillment || 'AFN',
    buyBoxPrice,
    lowestPrice,
    dateCreated: raw.dateCreated || '',
    hasBuyBox,
    buyBoxStatus,
    buyBoxHolder,
    diffVsLowestSAR,
    diffVsLowestPct,
    diffVsBuyBoxSAR,
    diffVsBuyBoxPct,
    isUndercutByCompetitor,
    isMissingPrice,
    isOutOfStock,
    isInactive,
    isBuyBoxSuppressed,
    isMissingCost,
    cogs,
    isEstimatedCost,
    targetMarginPct,
    estimatedAmazonFee,
    breakEvenPrice,
    targetProfitPrice,
    recommendedPrice,
    recommendationReason,
    recommendationType,
  };
}

export function parseListingsCsv(
  csvText: string,
  productCosts: ProductCostRecord[],
  targetMarginPct = 20,
  transactions?: AmazonTransaction[],
  autoEstimateBenchmark = true
): AmazonListingItem[] {
  const costMapBySku = new Map<string, ProductCostRecord>();
  const costMapByAsin = new Map<string, ProductCostRecord>();

  for (const p of productCosts) {
    if (p.sku) costMapBySku.set(p.sku.trim().toLowerCase(), p);
    if (p.asin) costMapByAsin.set(p.asin.trim().toUpperCase(), p);
  }

  // Fallback map from transaction history
  const transactionCostMap = new Map<string, number>();
  if (transactions && transactions.length > 0) {
    for (const t of transactions) {
      if (t.unitPurchaseCost !== undefined && t.unitPurchaseCost > 0) {
        if (t.sku) transactionCostMap.set(t.sku.trim().toLowerCase(), t.unitPurchaseCost);
      }
    }
  }

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Parse header
  const headerLine = lines[0].replace(/^\uFEFF/, '').trim();
  const headers = parseCSVLine(headerLine).map((h) => h.trim().toLowerCase());

  const asinIdx = headers.findIndex((h) => h.includes('asin'));
  const skuIdx = headers.findIndex((h) => h === 'sku');
  const fnskuIdx = headers.findIndex((h) => h.includes('fnsku'));
  const nameIdx = headers.findIndex((h) => h.includes('product name') || h.includes('title') || h.includes('item'));
  const priceIdx = headers.findIndex((h) => h.includes('your price') || h.includes('price (sar)'));
  const statusIdx = headers.findIndex((h) => h.includes('status'));
  const qtyIdx = headers.findIndex((h) => h.includes('available qty') || h.includes('quantity') || h.includes('qty'));
  const fulfillmentIdx = headers.findIndex((h) => h.includes('fulfillment'));
  const bbPriceIdx = headers.findIndex((h) => h.includes('buy box') || h.includes('buybox'));
  const lowestPriceIdx = headers.findIndex((h) => h.includes('lowest price') || h.includes('lowest offer'));
  const dateIdx = headers.findIndex((h) => h.includes('date'));

  const items: AmazonListingItem[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    if (cols.length < 4) continue;

    const asin = (cols[asinIdx >= 0 ? asinIdx : 0] || '').trim();
    const sku = (cols[skuIdx >= 0 ? skuIdx : 1] || '').trim();
    if (!asin && !sku) continue;

    const fnsku = (cols[fnskuIdx >= 0 ? fnskuIdx : 2] || '').trim();
    const productName = (cols[nameIdx >= 0 ? nameIdx : 3] || '').trim();
    const yourPrice = parseFloat(cols[priceIdx >= 0 ? priceIdx : 4]) || 0;
    const status = (cols[statusIdx >= 0 ? statusIdx : 5] || 'Active').trim();
    const availableQty = parseInt(cols[qtyIdx >= 0 ? qtyIdx : 6], 10) || 0;
    const fulfillment = (cols[fulfillmentIdx >= 0 ? fulfillmentIdx : 7] || 'AFN').trim();

    const rawBB = bbPriceIdx >= 0 && cols[bbPriceIdx] ? cols[bbPriceIdx].trim() : '';
    const buyBoxPrice = rawBB !== '' && !isNaN(parseFloat(rawBB)) ? parseFloat(rawBB) : null;

    const rawLowest = lowestPriceIdx >= 0 && cols[lowestPriceIdx] ? cols[lowestPriceIdx].trim() : '';
    const lowestPrice = rawLowest !== '' && !isNaN(parseFloat(rawLowest)) ? parseFloat(rawLowest) : null;

    const dateCreated = (cols[dateIdx >= 0 ? dateIdx : 10] || '').trim();

    items.push(
      buildListingItem(
        {
          asin,
          sku,
          fnsku,
          productName,
          yourPrice,
          status,
          availableQty,
          fulfillment,
          buyBoxPrice,
          lowestPrice,
          dateCreated,
        },
        costMapBySku,
        costMapByAsin,
        transactionCostMap,
        targetMarginPct,
        autoEstimateBenchmark
      )
    );
  }

  return items;
}

export function parseListingsExcel(
  buffer: ArrayBuffer,
  productCosts: ProductCostRecord[],
  targetMarginPct = 20,
  transactions?: AmazonTransaction[],
  autoEstimateBenchmark = true
): AmazonListingItem[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const csvText = XLSX.utils.sheet_to_csv(worksheet);
  return parseListingsCsv(csvText, productCosts, targetMarginPct, transactions, autoEstimateBenchmark);
}

export function calculateListingMetrics(items: AmazonListingItem[]): ListingSummaryMetrics {
  let activeListings = 0;
  let outOfStockListings = 0;
  let inactiveListings = 0;

  let buyBoxAvailableCount = 0;
  let buyBoxWinningCount = 0;
  let buyBoxLosingCount = 0;
  let buyBoxSuppressedCount = 0;
  let buyBoxPricedBelowCount = 0;

  let undercutCount = 0;
  let totalInventoryUnits = 0;
  let missingCostCount = 0;
  let marginRiskCount = 0;

  let sumYourPrice = 0;
  let countYourPrice = 0;

  let sumLowestPrice = 0;
  let countLowestPrice = 0;

  let sumBuyBoxPrice = 0;
  let countBuyBoxPrice = 0;

  let sumPurchaseCost = 0;
  let itemsWithCostCount = 0;

  for (const item of items) {
    totalInventoryUnits += Math.max(0, item.availableQty);

    const s = item.status.toLowerCase();
    if (s.includes('active') && !s.includes('inactive')) {
      activeListings++;
    } else if (s.includes('out of stock')) {
      outOfStockListings++;
    } else if (s.includes('inactive')) {
      inactiveListings++;
    }

    if (item.yourPrice > 0) {
      sumYourPrice += item.yourPrice;
      countYourPrice++;
    }

    if (item.lowestPrice !== null && item.lowestPrice > 0) {
      sumLowestPrice += item.lowestPrice;
      countLowestPrice++;
    }

    if (item.buyBoxPrice !== null && item.buyBoxPrice > 0) {
      buyBoxAvailableCount++;
      sumBuyBoxPrice += item.buyBoxPrice;
      countBuyBoxPrice++;

      if (item.buyBoxStatus === 'Winning') {
        buyBoxWinningCount++;
      } else if (item.buyBoxStatus === 'Losing') {
        buyBoxLosingCount++;
      } else if (item.buyBoxStatus === 'Priced Below') {
        buyBoxPricedBelowCount++;
      }
    } else {
      buyBoxSuppressedCount++;
    }

    if (item.isUndercutByCompetitor) {
      undercutCount++;
    }

    if (item.cogs && item.cogs > 0) {
      sumPurchaseCost += item.cogs;
      itemsWithCostCount++;
    }

    if (item.isMissingCost) {
      missingCostCount++;
    }

    if (item.recommendationType === 'protect_margin') {
      marginRiskCount++;
    }
  }

  const buyBoxWinRate =
    buyBoxAvailableCount > 0
      ? Number(((buyBoxWinningCount / buyBoxAvailableCount) * 100).toFixed(1))
      : 0;

  return {
    totalListings: items.length,
    activeListings,
    outOfStockListings,
    inactiveListings,
    buyBoxAvailableCount,
    buyBoxWinningCount,
    buyBoxLosingCount,
    buyBoxSuppressedCount,
    buyBoxPricedBelowCount,
    buyBoxWinRate,
    undercutCount,
    totalInventoryUnits,
    missingCostCount,
    marginRiskCount,
    avgYourPrice: countYourPrice > 0 ? Number((sumYourPrice / countYourPrice).toFixed(2)) : 0,
    avgLowestPrice: countLowestPrice > 0 ? Number((sumLowestPrice / countLowestPrice).toFixed(2)) : 0,
    avgBuyBoxPrice: countBuyBoxPrice > 0 ? Number((sumBuyBoxPrice / countBuyBoxPrice).toFixed(2)) : 0,
    avgPurchaseCost: itemsWithCostCount > 0 ? Number((sumPurchaseCost / itemsWithCostCount).toFixed(2)) : 0,
    itemsWithCostCount,
  };
}

export function exportListingsToExcel(items: AmazonListingItem[], filename = 'Amazon_SA_Listing_BuyBox_Analysis.xlsx'): void {
  const rows = items.map((item) => ({
    'ASIN': item.asin,
    'SKU': item.sku,
    'FNSKU': item.fnsku,
    'Product Name': item.productName,
    'Brand': item.brand,
    'Status': item.status,
    'Available Qty': item.availableQty,
    'Fulfillment': item.fulfillment,
    'My Selling Price (SAR)': item.yourPrice,
    'Lowest Offer Price (SAR)': item.lowestPrice ?? 'N/A',
    'Buy Box Price (SAR)': item.buyBoxPrice ?? 'Suppressed / None',
    'Buy Box Status': item.buyBoxStatus,
    'Buy Box Winner': item.buyBoxHolder === 'You' ? 'You' : item.buyBoxHolder === 'Competitor' ? 'Competitor' : 'None',
    'Competitor Price Diff (SAR)': item.diffVsLowestSAR !== null ? item.diffVsLowestSAR : 'N/A',
    'Competitor Price Diff (%)': item.diffVsLowestPct !== null ? `${item.diffVsLowestPct}%` : 'N/A',
    'Purchase Cost COGS (SAR)': item.cogs ?? 'Not Set',
    'Estimated Break-Even (SAR)': item.breakEvenPrice ?? 'N/A',
    'Target Profit Price (SAR)': item.targetProfitPrice ?? 'N/A',
    'Recommended Price (SAR)': item.recommendedPrice ?? item.yourPrice,
    'Recommendation Type': item.recommendationType,
    'Recommendation Details': item.recommendationReason,
    'Date Created': item.dateCreated,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Buy Box Analysis');

  XLSX.writeFile(workbook, filename);
}

export function exportListingsToCsv(items: AmazonListingItem[], filename = 'Amazon_SA_Listing_BuyBox_Analysis.csv'): void {
  const rows = items.map((item) => ({
    ASIN: item.asin,
    SKU: item.sku,
    FNSKU: item.fnsku,
    'Product Name': item.productName,
    Brand: item.brand,
    Status: item.status,
    'Available Qty': item.availableQty,
    Fulfillment: item.fulfillment,
    'My Selling Price (SAR)': item.yourPrice,
    'Lowest Offer Price (SAR)': item.lowestPrice ?? '',
    'Buy Box Price (SAR)': item.buyBoxPrice ?? '',
    'Buy Box Status': item.buyBoxStatus,
    'Buy Box Holder': item.buyBoxHolder,
    'Price Diff SAR': item.diffVsLowestSAR ?? '',
    'Price Diff %': item.diffVsLowestPct ?? '',
    'Purchase Cost SAR': item.cogs ?? '',
    'Break Even SAR': item.breakEvenPrice ?? '',
    'Recommended Price SAR': item.recommendedPrice ?? '',
    'Recommendation Note': item.recommendationReason,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csvContent = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
