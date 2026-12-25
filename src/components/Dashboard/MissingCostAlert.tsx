import React, { useState } from 'react';
import { ProductCostRecord, AmazonTransaction } from '../../types';
import { formatSAR } from '../../services/calculations';

interface MissingCostAlertProps {
  transactions: AmazonTransaction[];
  products: ProductCostRecord[];
  onSaveCost: (sku: string, cost: number, title?: string) => void;
}

export const MissingCostAlert: React.FC<MissingCostAlertProps> = ({
  transactions,
  products,
  onSaveCost,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [editingCosts, setEditingCosts] = useState<Record<string, string>>({});

  // Collect unique SKUs from transactions that are missing purchase costs
  const missingSkuMap = new Map<string, { sku: string; title: string; orderCount: number; sales: number }>();

  for (const t of transactions) {
    if (t.type === 'Order' && t.sku && !t.hasPurchaseCost) {
      const key = t.sku.toLowerCase();
      const existing = missingSkuMap.get(key);
      if (existing) {
        existing.orderCount += 1;
        existing.sales += t.productSales || 0;
      } else {
        const prod = products.find((p) => p.sku.toLowerCase() === key);
        missingSkuMap.set(key, {
          sku: t.sku,
          title: prod?.title || t.description || t.sku,
          orderCount: 1,
          sales: t.productSales || 0,
        });
      }
    }
  }

  const missingList = Array.from(missingSkuMap.values());

  if (missingList.length === 0) {
    return null;
  }

  const totalAffectedOrders = missingList.reduce((acc, curr) => acc + curr.orderCount, 0);

  const handleInputChange = (sku: string, val: string) => {
    setEditingCosts((prev) => ({ ...prev, [sku]: val }));
  };

  const handleSaveSingle = (sku: string, title: string) => {
    const val = parseFloat(editingCosts[sku] || '0');
    if (val > 0) {
      onSaveCost(sku, val, title);
    }
  };

  const handleSaveAll = () => {
    for (const item of missingList) {
      const val = parseFloat(editingCosts[item.sku] || '0');
      if (val > 0) {
        onSaveCost(item.sku, val, item.title);
      }
    }
    setIsOpen(false);
  };

  return (
    <>
      <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center shrink-0 text-amber-800 font-bold text-sm">
            !
          </div>
          <div>
            <h4 className="text-sm font-semibold text-amber-900">
              {missingList.length} {missingList.length === 1 ? 'Product has' : 'Products have'} missing purchase prices
            </h4>
            <p className="text-xs text-amber-800/90 mt-0.5">
              Affecting {totalAffectedOrders} Amazon orders. Enter your unit cost to calculate true net profit and profit margins.
            </p>
          </div>
        </div>

        <button
          onClick={() => setIsOpen(true)}
          className="px-4 py-2 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          Enter Purchase Prices
        </button>
      </div>

      {/* Modal Dialog */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Set Missing Unit Purchase Costs</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assigns initial purchase cost to unpriced transactions and saves future default. Transactions with existing saved prices remain preserved.
                </p>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer p-1"
              >
                &times;
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {missingList.map((item) => {
                const currentVal = editingCosts[item.sku] ?? '';
                return (
                  <div
                    key={item.sku}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {item.sku}
                        </span>
                        <span className="text-xs text-slate-500">
                          {item.orderCount} {item.orderCount === 1 ? 'order' : 'orders'} ({formatSAR(item.sales)})
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 font-medium truncate mt-1">{item.title}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                          SAR
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={currentVal}
                          onChange={(e) => handleInputChange(item.sku, e.target.value)}
                          className="w-28 pl-10 pr-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSaveSingle(item.sku, item.title)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                You can also update product purchase prices anytime in the <strong>Product Costs</strong> tab.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSaveAll}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer shadow-xs"
                >
                  Apply All Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
