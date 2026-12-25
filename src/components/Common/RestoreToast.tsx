import React from 'react';
import { RecoverySnapshot } from '../../services/storage';

interface RestoreToastProps {
  snapshot: RecoverySnapshot | null;
  onRestore: () => void;
  onDismiss: () => void;
}

export const RestoreToast: React.FC<RestoreToastProps> = ({ snapshot, onRestore, onDismiss }) => {
  if (!snapshot) return null;

  const d = new Date(snapshot.timestamp);
  const timeFormatted = !isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-md w-full bg-slate-900 text-white rounded-xl shadow-2xl p-4 border border-slate-700 animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Restore Point Available
            </span>
            <span className="text-[10px] text-slate-400 font-mono">{timeFormatted}</span>
          </div>
          <p className="text-xs text-slate-200 font-medium">{snapshot.label}</p>
          <p className="text-[11px] text-slate-400">
            {snapshot.transactionsCount} transactions · {snapshot.productsCount} catalog products in snapshot
          </p>
        </div>

        <button
          onClick={onDismiss}
          className="text-slate-400 hover:text-white text-base leading-none p-1 cursor-pointer"
        >
          &times;
        </button>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
        <button
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs text-slate-300 hover:text-white rounded-md cursor-pointer"
        >
          Dismiss
        </button>
        <button
          onClick={onRestore}
          className="px-4 py-1.5 text-xs font-semibold text-slate-900 bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors cursor-pointer shadow-xs"
        >
          Undo &amp; Restore Data
        </button>
      </div>
    </div>
  );
};
