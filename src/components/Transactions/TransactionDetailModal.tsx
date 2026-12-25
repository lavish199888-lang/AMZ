import React, { useState } from 'react';
import { AmazonTransaction } from '../../types';
import { formatSAR, formatPercent } from '../../services/calculations';

interface TransactionDetailModalProps {
  transaction: AmazonTransaction | null;
  onClose: () => void;
  onUpdateCost: (sku: string, cost: number, title?: string) => void;
  onUpdateTransactionCost?: (transactionId: string, sku: string, cost: number, title?: string) => void;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({
  transaction,
  onClose,
  onUpdateCost,
  onUpdateTransactionCost,
}) => {
  const initialQty = transaction ? (Math.abs(transaction.quantity) || 1) : 1;
  const [unitCostInput, setUnitCostInput] = useState<string>(
    transaction?.unitPurchaseCost !== undefined && transaction.unitPurchaseCost > 0
      ? String(transaction.unitPurchaseCost)
      : ''
  );
  const [totalCostInput, setTotalCostInput] = useState<string>(
    transaction?.unitPurchaseCost !== undefined && transaction.unitPurchaseCost > 0
      ? (transaction.unitPurchaseCost * initialQty).toFixed(2)
      : ''
  );
  const [skuInput, setSkuInput] = useState<string>(transaction?.sku || '');
  const [isSaved, setIsSaved] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [copiedSku, setCopiedSku] = useState(false);

  // Keep state synchronized whenever the selected transaction changes
  React.useEffect(() => {
    if (transaction) {
      const currentQty = Math.abs(transaction.quantity) || 1;
      if (transaction.unitPurchaseCost !== undefined && transaction.unitPurchaseCost > 0) {
        setUnitCostInput(transaction.unitPurchaseCost.toFixed(2));
        setTotalCostInput((transaction.unitPurchaseCost * currentQty).toFixed(2));
      } else {
        setUnitCostInput('');
        setTotalCostInput('');
      }
      setSkuInput(transaction.sku || '');
      setIsSaved(false);
    }
  }, [transaction]);

  if (!transaction) return null;

  const qty = Math.abs(transaction.quantity) || 1;

  // Bidirectional synchronization without infinite loops
  const handleUnitCostChange = (val: string) => {
    setUnitCostInput(val);
    const num = parseFloat(val);
    if (val.trim() === '' || isNaN(num) || num < 0) {
      setTotalCostInput('');
    } else {
      const calculatedTotal = num * qty;
      setTotalCostInput(calculatedTotal.toFixed(2));
    }
  };

  const handleTotalCostChange = (val: string) => {
    setTotalCostInput(val);
    const num = parseFloat(val);
    if (val.trim() === '' || isNaN(num) || num < 0) {
      setUnitCostInput('');
    } else {
      const calculatedUnit = num / qty;
      setUnitCostInput(calculatedUnit.toFixed(2));
    }
  };

  const copyToClipboard = (text: string, setCopied: (val: boolean) => void) => {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          },
          () => {
            fallbackCopy(text, setCopied);
          }
        );
      } else {
        fallbackCopy(text, setCopied);
      }
    } catch {
      fallbackCopy(text, setCopied);
    }
  };

  const fallbackCopy = (text: string, setCopied: (val: boolean) => void) => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-9999px';
      textArea.style.top = '-9999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      const successful = document.execCommand('copy');
      textArea.remove();
      if (successful) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (e) {
      console.warn('Copy failed:', e);
    }
  };

  const handleSaveCost = (e: React.FormEvent) => {
    e.preventDefault();
    let val = parseFloat(unitCostInput);
    if (isNaN(val) && totalCostInput) {
      const totalVal = parseFloat(totalCostInput);
      if (!isNaN(totalVal) && totalVal >= 0) {
        val = Number((totalVal / qty).toFixed(2));
      }
    }
    if (!isNaN(val) && val >= 0) {
      const targetSku = transaction.sku || skuInput.trim() || `ITEM-${transaction.orderId || 'GENERIC'}`;
      if (onUpdateTransactionCost) {
        onUpdateTransactionCost(transaction.id, targetSku, val, transaction.description || targetSku);
      } else {
        onUpdateCost(targetSku, val, transaction.description || targetSku);
      }
      setIsSaved(true);
      // Save purchase price and immediately close modal as requested
      onClose();
    }
  };

  const isPositive = transaction.netProfit >= 0;
  const d = new Date(transaction.dateTime);
  const formattedDate = !isNaN(d.getTime())
    ? d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
    : transaction.dateTime;

  // Calculate live preview metrics based on current input value (supporting either field input)
  const parsedUnitCost = parseFloat(unitCostInput);
  const parsedTotalCost = parseFloat(totalCostInput);
  const effectiveUnitCost = !isNaN(parsedUnitCost) && parsedUnitCost >= 0
    ? parsedUnitCost
    : (!isNaN(parsedTotalCost) && parsedTotalCost >= 0)
      ? (parsedTotalCost / qty)
      : (transaction.unitPurchaseCost || 0);

  const liveTotalCogs = effectiveUnitCost * qty;
  const liveNetProfit = transaction.totalSettlement - liveTotalCogs;
  const liveMarginPercent = transaction.productSales > 0
    ? (liveNetProfit / transaction.productSales) * 100
    : 0;
  const isLiveProfitPositive = liveNetProfit >= 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Amazon.sa Transaction Ledger
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-medium text-slate-700">{transaction.type}</span>
            </div>
            <h3 className="text-base font-bold text-slate-900 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{transaction.orderId || 'Amazon Account Charge'}</span>
              <button
                type="button"
                onClick={() => copyToClipboard(transaction.orderId || 'Amazon Account Charge', setCopiedOrderId)}
                title="Copy to clipboard"
                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-sans font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors cursor-pointer select-none"
              >
                {copiedOrderId ? (
                  <>
                    <span className="text-emerald-600 font-bold">✓</span>
                    <span className="text-emerald-700 text-[11px] font-semibold">Copied</span>
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
                      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                    </svg>
                    <span className="text-[11px]">Copy</span>
                  </>
                )}
              </button>
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 text-xl leading-none cursor-pointer p-1"
          >
            &times;
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* 1. Unit Cost & Net Profit Calculator - ALWAYS AT THE VERY TOP */}
          <div className="p-4 rounded-xl border-2 border-amber-300/80 bg-amber-50/40 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Product Purchase Price (COGS in SAR)
                </h4>
              </div>
              {isSaved ? (
                <span className="text-xs text-emerald-700 font-bold flex items-center gap-1">
                  <span>✓</span> Saved &amp; Recalculated!
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">
                  {transaction.sku ? `SKU: ${transaction.sku}` : 'Assign Purchase Price'}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveCost} className="space-y-3">
              {!transaction.sku && (
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">SKU Identifier</label>
                  <input
                    type="text"
                    placeholder="e.g. SKU-101"
                    value={skuInput}
                    onChange={(e) => setSkuInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                {/* Total Purchase Cost (SAR) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-800">
                      Total Purchase Cost (SAR)
                    </label>
                    <span className="text-[10px] font-semibold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded">
                      {qty} {qty > 1 ? 'units' : 'unit'}
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-500">
                      SAR
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={totalCostInput}
                      onChange={(e) => handleTotalCostChange(e.target.value)}
                      className="w-full pl-12 pr-3 py-1.5 text-xs font-mono font-medium tabular-nums border border-slate-300 rounded-lg text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-1">
                    Entire cost for all {qty} {qty > 1 ? 'units' : 'unit'}
                  </p>
                </div>

                {/* Unit Purchase Price (Cost per item in SAR) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-800">
                      Unit Purchase Price (Cost per item in SAR)
                    </label>
                    <span className="text-[10px] text-slate-500">
                      Per item
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-500">
                      SAR
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={unitCostInput}
                      onChange={(e) => handleUnitCostChange(e.target.value)}
                      className="w-full pl-12 pr-3 py-1.5 text-xs font-mono font-medium tabular-nums border border-slate-300 rounded-lg text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-1">
                    Auto-calculated: Total ÷ {qty}
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                >
                  Save Price &amp; Close
                </button>
              </div>
            </form>

            {/* Live Profit Calculation Preview */}
            <div className="pt-3 border-t border-amber-200/80 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">Total Purchase Cost ({qty} {qty > 1 ? 'units' : 'unit'})</span>
                <span className="text-sm font-mono font-semibold text-slate-900 mt-0.5 block">
                  {formatSAR(liveTotalCogs)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Amazon Payout</span>
                <span className="text-sm font-mono font-semibold text-slate-900 mt-0.5 block">
                  {formatSAR(transaction.totalSettlement)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 sm:text-right">
                <span className="text-slate-500 block">Net Profit / Margin</span>
                <span
                  className={`text-sm sm:text-base font-mono font-bold mt-0.5 block ${
                    isLiveProfitPositive ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatSAR(liveNetProfit)} {transaction.productSales > 0 ? `(${formatPercent(liveMarginPercent)})` : ''}
                </span>
              </div>
            </div>

            <div className="pt-2 text-[11px] text-slate-500 flex items-center gap-1.5 border-t border-amber-200/50">
              <span className="text-emerald-700 font-bold">🛡️</span>
              <span>
                Saving this price permanently locks it to this transaction and updates the future default. Older transactions remain 100% preserved.
              </span>
            </div>
          </div>

          {/* 2. Item details if SKU or description exists */}
          {(transaction.sku || transaction.description) && (
            <div className="p-3.5 rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center justify-between text-xs mb-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-semibold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                    SKU: {transaction.sku || 'No SKU'}
                  </span>
                  {transaction.sku && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(transaction.sku, setCopiedSku)}
                      title="Copy SKU"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-sans text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                    >
                      {copiedSku ? (
                        <span className="text-emerald-700 font-medium">✓ Copied</span>
                      ) : (
                        <span>Copy</span>
                      )}
                    </button>
                  )}
                </div>
                <span className="text-slate-500 font-mono">{transaction.quantity} unit(s)</span>
              </div>
              {transaction.description && (
                <p className="text-xs text-slate-700 font-medium mt-1 leading-snug">{transaction.description}</p>
              )}
            </div>
          )}

          {/* 3. Metadata Grid (Date & Time, Marketplace, Fulfillment) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200/80">
            <div>
              <span className="text-slate-400 block font-medium">Date &amp; Time</span>
              <span className="font-mono text-slate-900 mt-0.5 block">{formattedDate}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Marketplace</span>
              <span className="font-mono text-slate-900 mt-0.5 block">{transaction.marketplace || 'amazon.sa'}</span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Fulfillment Channel</span>
              <span className="font-medium text-slate-900 mt-0.5 block">{transaction.fulfillment}</span>
            </div>
            {transaction.city && (
              <div>
                <span className="text-slate-400 block font-medium">Destination City</span>
                <span className="text-slate-900 mt-0.5 block">
                  {transaction.city} {transaction.state ? `, ${transaction.state}` : ''}
                </span>
              </div>
            )}
            {transaction.settlementId && (
              <div>
                <span className="text-slate-400 block font-medium">Settlement ID</span>
                <span className="font-mono text-slate-900 mt-0.5 block">{transaction.settlementId}</span>
              </div>
            )}
          </div>

          {/* Amazon Settlement Ledger Breakdown */}
          <div>
            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider mb-2">
              Amazon Settlement Breakdown
            </h4>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between py-1.5 px-3 rounded bg-slate-50">
                <span className="text-slate-600">Product Sales (Gross Customer Price)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatSAR(transaction.productSales)}
                </span>
              </div>

              {transaction.promotionalRebates !== 0 && (
                <div className="flex items-center justify-between py-1.5 px-3 rounded bg-slate-50">
                  <span className="text-slate-600">Promotional Seller Rebates</span>
                  <span className="font-mono text-rose-600 tabular-nums">
                    {formatSAR(transaction.promotionalRebates)}
                  </span>
                </div>
              )}

              {transaction.sellingFees !== 0 && (
                <div className="flex items-center justify-between py-1.5 px-3 rounded bg-slate-50">
                  <span className="text-slate-600">Amazon Referral / Selling Commission</span>
                  <span className="font-mono text-rose-600 tabular-nums">
                    {formatSAR(transaction.sellingFees)}
                  </span>
                </div>
              )}

              {transaction.fbaFees !== 0 && (
                <div className="flex items-center justify-between py-1.5 px-3 rounded bg-slate-50">
                  <span className="text-slate-600">FBA Fulfillment Fee (Pick &amp; Pack, Weight)</span>
                  <span className="font-mono text-rose-600 tabular-nums">
                    {formatSAR(transaction.fbaFees)}
                  </span>
                </div>
              )}

              {transaction.otherTransactionFees !== 0 && (
                <div className="flex items-center justify-between py-1.5 px-3 rounded bg-slate-50">
                  <span className="text-slate-600">Other Transaction Fees</span>
                  <span className="font-mono text-rose-600 tabular-nums">
                    {formatSAR(transaction.otherTransactionFees)}
                  </span>
                </div>
              )}

              {transaction.other !== 0 && (
                <div className="flex items-center justify-between py-1.5 px-3 rounded bg-slate-50">
                  <span className="text-slate-600">Other Charges / Subscription</span>
                  <span className="font-mono text-rose-600 tabular-nums">
                    {formatSAR(transaction.other)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between py-2 px-3 rounded bg-slate-100 border border-slate-200 font-semibold mt-2">
                <span className="text-slate-800">Total Amazon Net Payout (Settlement)</span>
                <span className="font-mono text-slate-900 tabular-nums">
                  {formatSAR(transaction.totalSettlement)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
