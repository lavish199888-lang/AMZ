import React from 'react';
import { RecoverySnapshot, getBackupHistory, getSampleFallbackSnapshot } from '../../services/storage';

interface RestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  lastSnapshot: RecoverySnapshot | null;
  onRestore: (snapshot: RecoverySnapshot) => void;
  currentTransactionsCount: number;
  currentProductsCount: number;
}

export const RestoreModal: React.FC<RestoreModalProps> = ({
  isOpen,
  onClose,
  lastSnapshot,
  onRestore,
  currentTransactionsCount,
  currentProductsCount,
}) => {
  if (!isOpen) return null;

  const history = getBackupHistory();
  const effectiveLast = lastSnapshot || (history.length > 0 ? history[0] : null) || getSampleFallbackSnapshot();

  const formatTime = (isoString?: string) => {
    if (!isoString) return '';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const handleRestoreCurrent = (snap: RecoverySnapshot) => {
    onRestore(snap);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-sm">
              ↩
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Restore Data (Last Backup Point)</h3>
              <p className="text-xs text-slate-500">Pura delete ya modify hua data wapas restore karein</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 text-lg p-1 leading-none cursor-pointer"
          >
            &times;
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* Current State Info */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-100 border border-slate-200">
            <span className="text-slate-600 font-medium">Current Active Database:</span>
            <span className="font-semibold text-slate-800 font-mono">
              {currentTransactionsCount} transactions · {currentProductsCount} product costs
            </span>
          </div>

          {/* Primary: The Last Backup (Last Wala) */}
          <div className="border-2 border-amber-300 bg-amber-50/70 rounded-xl p-4.5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-200 text-amber-900 uppercase tracking-wide">
                <span className="w-2 h-2 rounded-full bg-amber-600 animate-pulse"></span>
                Last Backup Point (Latest)
              </span>
              <span className="text-[11px] text-amber-800 font-mono font-medium">
                {formatTime(effectiveLast.timestamp)}
              </span>
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900">{effectiveLast.label}</h4>
              <p className="text-xs text-slate-600 mt-1">
                Contains <strong>{effectiveLast.transactionsCount}</strong> transaction records and{' '}
                <strong>{effectiveLast.productsCount}</strong> catalog product costs.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleRestoreCurrent(effectiveLast)}
              className="w-full py-2.5 px-4 text-xs font-bold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer shadow-sm text-center flex items-center justify-center gap-2"
            >
              <span>↩</span>
              <span>Restore Last Backup Now ({effectiveLast.transactionsCount} Orders)</span>
            </button>
          </div>

          {/* Backup History if multiple exist */}
          {history.length > 1 && (
            <div className="space-y-2 pt-2">
              <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px] text-slate-500">
                Previous Restore Points History
              </h4>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {history.slice(1, 6).map((snap, idx) => (
                  <div
                    key={snap.id || idx}
                    className="p-3 bg-white rounded-lg border border-slate-200 hover:border-slate-300 flex items-center justify-between gap-3 shadow-2xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 block truncate max-w-[240px]">
                        {snap.label}
                      </span>
                      <span className="text-slate-500 text-[10px]">
                        {formatTime(snap.timestamp)} · {snap.transactionsCount} txs · {snap.productsCount} prods
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreCurrent(snap)}
                      className="px-3 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Fallback to Default Sample Dataset */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
            <div>
              <span className="font-semibold text-slate-800 block">Default Sample Dataset</span>
              <span className="text-slate-500 text-[11px]">
                Reset to initial 23 verified Amazon.sa FMCG sample orders &amp; product costs.
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleRestoreCurrent(getSampleFallbackSnapshot())}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0 whitespace-nowrap shadow-xs"
            >
              Load Sample
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shadow-xs text-xs"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
