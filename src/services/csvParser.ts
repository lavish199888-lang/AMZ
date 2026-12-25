import Papa from 'papaparse';
import {
  AmazonTransaction,
  TransactionType,
  ProductCostRecord,
  ImportDeduplicationPreview,
} from '../types';

export interface ColumnMapping {
  dateTime: string;
  transactionId?: string;
  settlementId?: string;
  type: string;
  orderId: string;
  sku: string;
  description: string;
  quantity: string;
  marketplace?: string;
  fulfillment?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  productSales: string;
  shippingCredits?: string;
  giftWrapCredits?: string;
  promotionalRebates?: string;
  salesTaxCollected?: string;
  marketplaceFacilitatorTax?: string;
  sellingFees: string;
  fbaFees: string;
  otherTransactionFees?: string;
  other?: string;
  totalSettlement: string;
}

export interface ParseResult {
  headers: string[];
  detectedMapping: Partial<ColumnMapping>;
  transactions: AmazonTransaction[];
  invalidRows: { rowNumber: number; reason: string; raw: Record<string, string> }[];
  totalRows: number;
  newSkus: string[];
  totalSalesPreview: number;
  totalSettlementPreview: number;
}

export function cleanNumber(val: any): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  let str = String(val).trim();
  if (!str) return 0;

  // Handle accounting negatives e.g. (15.50) -> -15.50
  let isNegative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    isNegative = true;
    str = str.substring(1, str.length - 1);
  }

  // Strip currency prefixes, commas, spaces, SAR, ﷼, etc.
  str = str.replace(/[SARsar﷼,\s$€£]/g, '');

  let num = parseFloat(str);
  if (isNaN(num)) return 0;
  if (isNegative && num > 0) num = -num;
  return Number(num.toFixed(2));
}

export function parseAmazonDate(dateStr: string): string | null {
  if (!dateStr || !dateStr.trim()) return null;
  const str = dateStr.trim();

  // Try direct Date constructor
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    return d.toISOString();
  }

  // Try replacing common Amazon formats like "2024-10-21 14:22:10 UTC"
  const cleanUtc = str.replace(' UTC', 'Z').replace(' ', 'T');
  const dUtc = new Date(cleanUtc);
  if (!isNaN(dUtc.getTime())) {
    return dUtc.toISOString();
  }

  // Try DD/MM/YYYY or DD-MM-YYYY
  const parts = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (parts) {
    const day = parseInt(parts[1], 10);
    const month = parseInt(parts[2], 10) - 1;
    const year = parseInt(parts[3], 10);
    const hour = parts[4] ? parseInt(parts[4], 10) : 0;
    const min = parts[5] ? parseInt(parts[5], 10) : 0;
    const sec = parts[6] ? parseInt(parts[6], 10) : 0;
    const dParsed = new Date(Date.UTC(year, month, day, hour, min, sec));
    if (!isNaN(dParsed.getTime())) {
      return dParsed.toISOString();
    }
  }

  return null;
}

export function detectColumnMapping(headers: string[]): Partial<ColumnMapping> {
  const mapping: Partial<ColumnMapping> = {};

  const normalize = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

  const candidates: Record<keyof ColumnMapping, string[]> = {
    dateTime: ['datetime', 'date', 'orderdate', 'transactiondate', 'posteddate', 'time'],
    transactionId: [
      'transactionid',
      'transaction id',
      'transid',
      'transaction_id',
      'txnid',
      'referenceid',
      'transactionnumber',
    ],
    settlementId: ['settlementid', 'settlement', 'disbursementid'],
    type: ['type', 'transactiontype', 'recordtype'],
    orderId: ['orderid', 'amazonorderid', 'ordernumber'],
    sku: ['sku', 'msku', 'sellersku', 'productsku'],
    description: ['description', 'title', 'producttitle', 'itemdescription', 'productname'],
    quantity: ['quantity', 'qty', 'units'],
    marketplace: ['marketplace', 'marketplacename'],
    fulfillment: ['fulfillment', 'fulfillmenttype', 'fulfillmentchannel', 'channel'],
    city: ['ordercity', 'city', 'shippingcity', 'shiptocity'],
    state: ['orderstate', 'state', 'province', 'region', 'shippingstate'],
    postalCode: ['orderpostal', 'postal', 'zip', 'shippingpostalcode'],
    productSales: ['productsales', 'itemsales', 'sales', 'itemprice', 'principal', 'productcharges'],
    shippingCredits: ['shippingcredits', 'shipping', 'shippingcharge'],
    giftWrapCredits: ['giftwrapcredits', 'giftwrap'],
    promotionalRebates: ['promotionalrebates', 'promorebates', 'promotiondiscount', 'promotions'],
    salesTaxCollected: ['salestaxcollected', 'tax', 'producttax', 'vat'],
    marketplaceFacilitatorTax: ['marketplacefacilitatortax', 'facilitatortax', 'vatcollectedbyamazon'],
    sellingFees: [
      'sellingfees',
      'sellingfee',
      'referralfee',
      'referralfees',
      'commission',
      'amazonfees',
      'amazonfee',
      'fees',
      'fee',
      'totalfees',
      'charges',
      'sellingfeesamount',
      'basefee',
    ],
    fbaFees: [
      'fbafees',
      'fbafee',
      'fbaperunitfulfillmentfee',
      'fbaweightbasedfee',
      'fbadeliveryfee',
      'fulfillmentfee',
      'fulfillmentfees',
      'deliveryfee',
      'pickpackfee',
    ],
    otherTransactionFees: [
      'othertransactionfees',
      'closingfee',
      'variableclosingfee',
      'transactionfee',
      'transactionfees',
    ],
    other: ['other', 'otherfees', 'miscellaneous', 'othercharges', 'servicefee', 'accountfee'],
    totalSettlement: ['total', 'netamount', 'settlementamount', 'nettotal', 'amount', 'disbursementamount'],
  };

  for (const [key, aliases] of Object.entries(candidates)) {
    const found = headers.find((h) => {
      const norm = normalize(h);
      return aliases.some((a) => norm === a || norm.includes(a));
    });
    if (found) {
      (mapping as any)[key] = found;
    }
  }

  return mapping;
}

/**
 * Strips preamble metadata headers from Amazon reports and returns pure CSV text.
 */
export function extractCleanCsv(rawText: string): { cleanText: string; skippedLines: number } {
  const lines = rawText.split(/\r?\n/);
  let headerIndex = -1;

  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const line = lines[i].toLowerCase();
    // Amazon transaction reports typically have "date/time" or "date" and "order id" or "type" in the header line
    if (
      (line.includes('date') || line.includes('settlement')) &&
      (line.includes('order') || line.includes('sku') || line.includes('type') || line.includes('total'))
    ) {
      headerIndex = i;
      break;
    }
  }

  if (headerIndex <= 0) {
    return { cleanText: rawText, skippedLines: 0 };
  }

  return {
    cleanText: lines.slice(headerIndex).join('\n'),
    skippedLines: headerIndex,
  };
}

/**
 * Generates a stable, deterministic unique transaction ID.
 * The same transaction row uploaded multiple times across different files/dates
 * will consistently produce the exact same ID.
 */
export function generateDeterministicTransactionId(t: {
  transactionId?: string;
  orderId?: string;
  sku?: string;
  type?: string;
  dateTime?: string;
  totalSettlement?: number;
  productSales?: number;
  quantity?: number;
  description?: string;
}): string {
  // 1. Explicit Transaction ID if present
  if (t.transactionId && t.transactionId.trim()) {
    return `txn_${t.transactionId.trim().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }

  const orderId = (t.orderId || '').trim();
  const sku = (t.sku || '').trim().toUpperCase();
  const type = (t.type || 'Order').trim();
  const dateDay = (t.dateTime || '').slice(0, 10);
  const settlement = Number((t.totalSettlement ?? 0).toFixed(2));
  const qty = t.quantity ?? 1;

  // 2. Order records with Amazon Order ID
  if (orderId && orderId !== '-') {
    const cleanOrderId = orderId.replace(/\s+/g, '');
    return `amz_${cleanOrderId}_${sku || 'NOSKU'}_${type}_q${qty}_s${settlement}_d${dateDay}`;
  }

  // 3. Non-order records (fees, adjustments, transfers, service charges)
  const cleanDesc = (t.description || '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 32);
  return `fee_${type}_d${dateDay}_s${settlement}_${cleanDesc || 'fee'}`;
}

/**
 * Extracts multiple identity signatures for a transaction to guarantee
 * robust duplicate detection against existing database records.
 */
export function getTransactionSignatures(t: Partial<AmazonTransaction>): string[] {
  const signatures: string[] = [];

  if (t.id && t.id.trim()) {
    signatures.push(`id:${t.id.trim()}`);
  }

  if (t.transactionId && t.transactionId.trim()) {
    signatures.push(`txn:${t.transactionId.trim().toLowerCase()}`);
  }

  const orderId = (t.orderId || '').trim();
  const sku = (t.sku || '').trim().toLowerCase();
  const type = (t.type || 'order').trim().toLowerCase();
  const dateDay = (t.dateTime || '').slice(0, 10);
  const settlement = Number((t.totalSettlement ?? 0).toFixed(2));
  const qty = t.quantity ?? 1;

  if (orderId && orderId !== '-') {
    // Exact compound signature: Order ID + SKU + Type + Qty + Settlement Amount + Date Day
    signatures.push(
      `ord:${orderId.toLowerCase()}|sku:${sku}|type:${type}|qty:${qty}|amt:${settlement}|day:${dateDay}`
    );
    // Loose signature: Order ID + SKU + Type + Settlement Amount (matches across timezone shifts)
    signatures.push(
      `ord_loose:${orderId.toLowerCase()}|sku:${sku}|type:${type}|amt:${settlement}`
    );
  } else {
    const cleanDesc = (t.description || '').trim().toLowerCase().slice(0, 40);
    signatures.push(`fee:${type}|day:${dateDay}|amt:${settlement}|desc:${cleanDesc}`);
  }

  return signatures;
}

export function parseAmazonCsv(
  csvContent: string,
  existingProducts: ProductCostRecord[],
  customMapping?: Partial<ColumnMapping>
): ParseResult {
  const { cleanText } = extractCleanCsv(csvContent);

  const parsed = Papa.parse<Record<string, string>>(cleanText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });

  const headers = parsed.meta.fields || [];
  const mapping: Partial<ColumnMapping> = customMapping || detectColumnMapping(headers);

  const productCostMap = new Map<string, number>();
  for (const p of existingProducts) {
    if (p.unitPurchaseCost > 0) {
      productCostMap.set(p.sku.toLowerCase(), p.unitPurchaseCost);
    }
  }

  const transactions: AmazonTransaction[] = [];
  const invalidRows: ParseResult['invalidRows'] = [];
  const newSkusSet = new Set<string>();

  let totalSalesPreview = 0;
  let totalSettlementPreview = 0;

  parsed.data.forEach((row, idx) => {
    const rowNum = idx + 2; // account for header line

    // Resolve fields using mapping or direct keys
    const rawDate = mapping.dateTime
      ? row[mapping.dateTime]
      : (row['date/time'] || row['Date/Time'] || row['Date'] || row['date']);
    const rawTransactionId = mapping.transactionId
      ? row[mapping.transactionId]
      : (row['transaction id'] ||
        row['Transaction ID'] ||
        row['transaction_id'] ||
        row['Transaction Id'] ||
        row['Transaction-Id'] ||
        row['Reference ID'] ||
        '');
    const rawOrderId = mapping.orderId
      ? row[mapping.orderId]
      : (row['order id'] || row['Order ID'] || row['Order id'] || '');
    const rawSku = mapping.sku
      ? row[mapping.sku]
      : (row['sku'] || row['SKU'] || '');
    const rawType = mapping.type
      ? row[mapping.type]
      : (row['type'] || row['Type'] || 'Order');
    const rawTotal = mapping.totalSettlement
      ? row[mapping.totalSettlement]
      : (row['total'] || row['Total'] || '0');

    // Skip empty lines or summary rows
    if (!rawDate && !rawOrderId && !rawTotal) {
      return;
    }

    const parsedDate = parseAmazonDate(rawDate);
    if (!parsedDate) {
      invalidRows.push({
        rowNumber: rowNum,
        reason: `Invalid or missing date: "${rawDate || ''}"`,
        raw: row,
      });
      return;
    }

    // Determine transaction type
    let txType: TransactionType = 'Other';
    const normType = (rawType || '').toLowerCase();
    if (normType.includes('order')) txType = 'Order';
    else if (normType.includes('refund')) txType = 'Refund';
    else if (normType.includes('adjust')) txType = 'Adjustment';
    else if (normType.includes('service')) txType = 'Service Fee';
    else if (normType.includes('storage') || normType.includes('fba inventory')) txType = 'FBA Inventory Fee';
    else if (normType.includes('transfer')) txType = 'Transfer';

    const getVal = (fieldKey: keyof ColumnMapping, fallbackKeys: string[]): number => {
      if (mapping[fieldKey] && row[mapping[fieldKey]!]) {
        return cleanNumber(row[mapping[fieldKey]!]);
      }
      for (const fb of fallbackKeys) {
        if (row[fb] !== undefined) return cleanNumber(row[fb]);
      }
      return 0;
    };

    const productSales = getVal('productSales', ['product sales', 'Product Sales', 'item price']);
    const shippingCredits = getVal('shippingCredits', ['shipping credits', 'Shipping Credits']);
    const giftWrapCredits = getVal('giftWrapCredits', ['gift wrap credits', 'Gift Wrap Credits']);
    const promotionalRebates = getVal('promotionalRebates', ['promotional rebates', 'Promotional Rebates']);
    const salesTaxCollected = getVal('salesTaxCollected', ['sales tax collected', 'Sales Tax Collected']);
    const marketplaceFacilitatorTax = getVal('marketplaceFacilitatorTax', [
      'Marketplace Facilitator Tax',
      'marketplace facilitator tax',
    ]);
    let sellingFees = getVal('sellingFees', ['selling fees', 'Selling Fees', 'fees', 'Fees', 'Fee', 'fee', 'amazon fees', 'Amazon Fees']);
    const fbaFees = getVal('fbaFees', ['fba fees', 'FBA Fees', 'fulfillment fees', 'Fulfillment Fees']);
    const otherTransactionFees = getVal('otherTransactionFees', ['other transaction fees', 'Other Transaction Fees']);
    let other = getVal('other', ['other', 'Other', 'other fees', 'Other Fees']);
    const totalSettlement = cleanNumber(rawTotal);

    // If explicit fee columns returned 0, scan headers for any fee/charge column or deduce from (productSales - totalSettlement)
    if (sellingFees === 0 && fbaFees === 0 && otherTransactionFees === 0 && other === 0) {
      for (const k of Object.keys(row)) {
        const normK = k.toLowerCase().replace(/[^a-z]/g, '');
        if (normK.includes('fee') || normK.includes('charge') || normK.includes('commission')) {
          const val = cleanNumber(row[k]);
          if (val !== 0) {
            sellingFees = val;
            break;
          }
        }
      }
      if (sellingFees === 0 && txType === 'Order' && productSales > 0 && totalSettlement > 0 && totalSettlement < productSales) {
        sellingFees = -Math.abs(Number((productSales - totalSettlement).toFixed(2)));
      }
    }

    const quantity = parseInt(String(mapping.quantity ? row[mapping.quantity] : (row['quantity'] || row['Quantity'] || '1')), 10) || 1;
    const description = mapping.description ? (row[mapping.description] || '') : (row['description'] || row['Description'] || '');
    const fulfillment = mapping.fulfillment ? (row[mapping.fulfillment] || 'Amazon') : (row['fulfillment'] || 'Amazon');
    const marketplace = mapping.marketplace ? (row[mapping.marketplace] || 'amazon.sa') : (row['marketplace'] || 'amazon.sa');
    const city = mapping.city ? row[mapping.city] : (row['order city'] || row['city'] || '');
    const state = mapping.state ? row[mapping.state] : (row['order state'] || row['state'] || '');
    const postalCode = mapping.postalCode ? row[mapping.postalCode] : (row['order postal'] || '');

    const cleanTransactionId = (rawTransactionId || '').trim();
    const cleanOrderId = (rawOrderId || '').trim();
    const cleanSku = (rawSku || '').trim();

    if (cleanSku && !productCostMap.has(cleanSku.toLowerCase())) {
      newSkusSet.add(cleanSku);
    }

    const unitPurchaseCost = cleanSku ? productCostMap.get(cleanSku.toLowerCase()) : undefined;
    const hasPurchaseCost = unitPurchaseCost !== undefined && unitPurchaseCost > 0;
    const totalPurchaseCost = hasPurchaseCost && txType === 'Order' ? Number((Math.max(0, quantity) * unitPurchaseCost).toFixed(2)) : 0;
    const netProfit = Number((totalSettlement - totalPurchaseCost).toFixed(2));
    const profitMarginPercent = productSales !== 0 ? Number(((netProfit / productSales) * 100).toFixed(2)) : 0;

    // Use deterministic unique ID across all future uploads
    const id = generateDeterministicTransactionId({
      transactionId: cleanTransactionId,
      orderId: cleanOrderId,
      sku: cleanSku,
      type: txType,
      dateTime: parsedDate,
      totalSettlement,
      productSales,
      quantity,
      description,
    });

    transactions.push({
      id,
      transactionId: cleanTransactionId || undefined,
      dateTime: parsedDate,
      settlementId: mapping.settlementId ? row[mapping.settlementId] : (row['settlement id'] || ''),
      type: txType,
      orderId: cleanOrderId,
      sku: cleanSku,
      description: description.trim(),
      quantity,
      marketplace,
      fulfillment,
      city,
      state,
      postalCode,
      productSales,
      shippingCredits,
      giftWrapCredits,
      promotionalRebates,
      salesTaxCollected,
      marketplaceFacilitatorTax,
      sellingFees,
      fbaFees,
      otherTransactionFees,
      other,
      totalSettlement,
      unitPurchaseCost,
      totalPurchaseCost,
      hasPurchaseCost,
      netProfit,
      profitMarginPercent,
      isProfitable: netProfit > 0,
    });

    totalSalesPreview += productSales;
    totalSettlementPreview += totalSettlement;
  });

  return {
    headers,
    detectedMapping: mapping,
    transactions,
    invalidRows,
    totalRows: parsed.data.length,
    newSkus: Array.from(newSkusSet),
    totalSalesPreview: Number(totalSalesPreview.toFixed(2)),
    totalSettlementPreview: Number(totalSettlementPreview.toFixed(2)),
  };
}

/**
 * Pre-analyzes incoming transactions against the existing database transactions
 * to provide a live preview of new vs duplicate records before committing.
 */
export function analyzeIncomingTransactions(
  incomingTransactions: AmazonTransaction[],
  existingTransactions: AmazonTransaction[],
  existingProducts: ProductCostRecord[],
  detectedNewSkus: string[]
): ImportDeduplicationPreview {
  const existingSignatures = new Set<string>();
  for (const existing of existingTransactions) {
    for (const sig of getTransactionSignatures(existing)) {
      existingSignatures.add(sig);
    }
  }

  const newTransactions: AmazonTransaction[] = [];
  const duplicateTransactions: AmazonTransaction[] = [];
  const seenBatchSignatures = new Set<string>();

  let totalSales = 0;
  let totalSettlement = 0;

  for (const t of incomingTransactions) {
    totalSales += t.productSales;
    totalSettlement += t.totalSettlement;

    const sigs = getTransactionSignatures(t);
    const isExisting = sigs.some((s) => existingSignatures.has(s));
    const isBatchDupe = sigs.some((s) => seenBatchSignatures.has(s));

    if (isExisting || isBatchDupe) {
      duplicateTransactions.push(t);
    } else {
      for (const s of sigs) {
        seenBatchSignatures.add(s);
      }
      newTransactions.push(t);
    }
  }

  let dateRange: { start: string; end: string } | null = null;
  if (incomingTransactions.length > 0) {
    const dates = incomingTransactions
      .map((t) => t.dateTime)
      .filter(Boolean)
      .sort();
    if (dates.length > 0) {
      dateRange = {
        start: dates[0].slice(0, 10),
        end: dates[dates.length - 1].slice(0, 10),
      };
    }
  }

  return {
    totalRows: incomingTransactions.length,
    newTransactions,
    duplicateTransactions,
    newSkus: detectedNewSkus,
    totalSalesPreview: Number(totalSales.toFixed(2)),
    totalSettlementPreview: Number(totalSettlement.toFixed(2)),
    currentDbCount: existingTransactions.length,
    projectedDbCount: existingTransactions.length + newTransactions.length,
    dateRange,
  };
}

