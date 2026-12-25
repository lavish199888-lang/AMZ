import React, { useState } from 'react';
import { AmazonListingItem } from '../../types';

interface ListingDetailModalProps {
  item: AmazonListingItem;
  onClose: () => void;
  onUpdateCost: (sku: string, cost: number, title?: string) => void;
}

export const ListingDetailModal: React.FC<ListingDetailModalProps> = ({
  item,
  onClose,
  onUpdateCost,
}) => {
  const [costInput, setCostInput] = useState<string>(
    item.cogs ? item.cogs.toString() : ''
  );
  const [targetMarginInput, setTargetMarginInput] = useState<number>(20);
  const [isSavedNotice, setIsSavedNotice] = useState(false);

  const numericCost = parseFloat(costInput) || 0;
  const isFba = (item.fulfillment || '').toUpperCase().includes('AFN');
  const estimatedFixedFee = isFba ? 6.5 : 3.5;
  const referralRate = 0.12;

  // Simulator math
  const effectiveBreakEven = numericCost > 0 ? Number(((numericCost + estimatedFixedFee) / (1 - referralRate)).toFixed(2)) : 0;
  const effectiveTargetPrice = numericCost > 0
    ? Number(((numericCost * (1 + targetMarginInput / 100) + estimatedFixedFee) / (1 - referralRate)).toFixed(2))
    : 0;

  // Potential profit if matching lowest competitor
  const matchPrice = item.lowestPrice || item.buyBoxPrice || item.yourPrice;
  const referralFeeOnMatch = matchPrice * referralRate;
  const netPayoutOnMatch = matchPrice - referralFeeOnMatch - estimatedFixedFee;
  const profitOnMatch = numericCost > 0 ? netPayoutOnMatch - numericCost : 0;
  const marginPctOnMatch = matchPrice > 0 && numericCost > 0 ? (profitOnMatch / matchPrice) * 100 : 0;

  const handleSaveCost = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericCost >= 0) {
      onUpdateCost(item.sku, numericCost, item.productName);
      setIsSavedNotice(true);
      setTimeout(() => setIsSavedNotice(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full p-6 animate-in fade-in zoom-in-95 duration-150 my-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-slate-900 text-white rounded">
                {item.brand}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  item.status.toLowerCase().includes('active')
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {item.status}
              </span>
              <span className="text-[10px] font-mono font-medium text-slate-500">
                {item.fulfillment === 'AFN' ? 'Amazon FBA (AFN)' : 'Merchant (MFN)'}
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900 leading-snug">
              {item.productName}
            </h2>
            <div className="mt-1 flex items-center gap-3 text-xs font-mono text-slate-500">
              <span>ASIN: <strong className="text-slate-800">{item.asin}</strong></span>
              <span>•</span>
              <span>SKU: <strong className="text-slate-800">{item.sku}</strong></span>
              {item.fnsku && (
                <>
                  <span>•</span>
                  <span>FNSKU: <strong>{item.fnsku}</strong></span>
                </>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-xl leading-none p-1 cursor-pointer"
          >
            &times;
          </button>
        </div>

        {/* 4-Way Pricing & Cost Comparison Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
          {/* Card 1: My Price */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              My Selling Price
            </div>
            <div className="text-lg font-bold font-mono text-slate-900">
              SAR {item.yourPrice.toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              Stock: {item.availableQty} units
            </div>
          </div>

          {/* Card 2: Purchase Cost */}
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-center">
            <div className="text-[10px] font-semibold text-amber-900 uppercase tracking-wider mb-1">
              Purchase Cost (COGS)
            </div>
            <div className="text-lg font-bold font-mono text-amber-950">
              {item.cogs ? `SAR ${item.cogs.toFixed(2)}` : 'Not Set'}
            </div>
            <div className="text-[10px] text-amber-800 font-medium mt-1">
              {item.isEstimatedCost ? 'Estimated Benchmark' : item.cogs ? 'Verified Invoice Cost' : 'Missing Cost'}
            </div>
          </div>

          {/* Card 3: Lowest Offer */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Lowest Offer Price
            </div>
            <div className="text-lg font-bold font-mono text-slate-900">
              {item.lowestPrice !== null ? `SAR ${item.lowestPrice.toFixed(2)}` : 'None'}
            </div>
            <div className="text-[10px] font-mono mt-1">
              {item.diffVsLowestSAR !== null ? (
                <span className={item.diffVsLowestSAR < 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'}>
                  {item.diffVsLowestSAR > 0 ? `+${item.diffVsLowestSAR.toFixed(2)}` : item.diffVsLowestSAR.toFixed(2)} SAR ({item.diffVsLowestPct}%)
                </span>
              ) : (
                <span className="text-slate-400">No competitor</span>
              )}
            </div>
          </div>

          {/* Card 4: Buy Box */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              Buy Box Price
            </div>
            <div className="text-lg font-bold font-mono text-slate-900">
              {item.buyBoxPrice !== null ? `SAR ${item.buyBoxPrice.toFixed(2)}` : 'Suppressed'}
            </div>
            <div className="text-[10px] mt-1">
              {item.buyBoxStatus === 'Winning' ? (
                <span className="text-emerald-700 font-bold">You are winning</span>
              ) : item.buyBoxStatus === 'Losing' ? (
                <span className="text-rose-600 font-bold">Competitor winning</span>
              ) : (
                <span className="text-slate-500">No Buy Box</span>
              )}
            </div>
          </div>
        </div>

        {/* Pricing & Margin Analysis Box */}
        <div className="bg-slate-50/80 rounded-xl p-4 border border-slate-200 mb-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Profit Protection &amp; Simulation
            </h3>
            {isSavedNotice && (
              <span className="text-xs font-bold text-emerald-700 animate-in fade-in">
                ✓ Cost saved permanently!
              </span>
            )}
          </div>

          <form onSubmit={handleSaveCost} className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Product Purchase Cost (COGS in SAR)
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-xs text-slate-400">
                  SAR
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 24.50"
                  value={costInput}
                  onChange={(e) => setCostInput(e.target.value)}
                  className="w-full pl-11 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Target Profit Margin (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={targetMarginInput}
                  onChange={(e) => setTargetMarginInput(Number(e.target.value))}
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shrink-0 cursor-pointer shadow-xs transition-colors"
              >
                Save Cost
              </button>
            </div>
          </form>

          {numericCost > 0 ? (
            <div className="pt-2 border-t border-slate-200/70 text-xs space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-slate-700">
                <div className="p-2 bg-white rounded-lg border border-slate-200">
                  <div className="text-[10px] text-slate-500">Break-Even Selling Price</div>
                  <div className="font-mono font-bold text-slate-900">SAR {effectiveBreakEven.toFixed(2)}</div>
                </div>
                <div className="p-2 bg-white rounded-lg border border-slate-200">
                  <div className="text-[10px] text-slate-500">Target Margin Price ({targetMarginInput}%)</div>
                  <div className="font-mono font-bold text-emerald-800">SAR {effectiveTargetPrice.toFixed(2)}</div>
                </div>
                <div className="p-2 bg-white rounded-lg border border-slate-200 col-span-2 sm:col-span-1">
                  <div className="text-[10px] text-slate-500">Est. Amazon Fees (~12% + Pick/Pack)</div>
                  <div className="font-mono font-medium text-slate-700">
                    SAR {(item.yourPrice * referralRate + estimatedFixedFee).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Simulation Callout */}
              <div
                className={`p-3 rounded-lg border text-xs ${
                  profitOnMatch < 0
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : profitOnMatch === 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {profitOnMatch < 0 ? (
                  <div>
                    <div className="font-bold flex items-center gap-1.5">
                      <span>⚠️ High Loss Warning:</span>
                      <span>Competitor price is SAR {matchPrice.toFixed(2)}, below your break-even of SAR {effectiveBreakEven.toFixed(2)}</span>
                    </div>
                    <div className="mt-1 text-[11px]">
                      Matching this offer would generate a <strong>loss of SAR {Math.abs(profitOnMatch).toFixed(2)}</strong> per unit sold. Recommendation: <strong>DO NOT MATCH</strong>. Maintain your current price or request supplier rebate.
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="font-bold flex items-center gap-1.5">
                      <span>✓ Profit-Protected Opportunity:</span>
                      <span>Matching at SAR {matchPrice.toFixed(2)}</span>
                    </div>
                    <div className="mt-1 text-[11px]">
                      Net payout would be <strong>SAR {netPayoutOnMatch.toFixed(2)}</strong>, earning <strong>SAR {profitOnMatch.toFixed(2)} profit/unit ({marginPctOnMatch.toFixed(1)}% margin)</strong> while regaining Buy Box placement.
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-amber-800 bg-amber-50 p-3 rounded-lg border border-amber-200">
              Enter your purchase cost above to unlock exact break-even calculations and live margin risk simulation.
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigator.clipboard?.writeText(item.asin)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
            >
              Copy ASIN
            </button>
            <button
              onClick={() => navigator.clipboard?.writeText(item.sku)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
            >
              Copy SKU
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer shadow-xs"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
