import React from 'react';
import { ExcelSelectionStats } from '../../hooks/useExcelCellSelection';

interface ExcelSelectionStatusBarProps {
  stats: ExcelSelectionStats;
  selectedCount: number;
  onClearSelection: () => void;
}

export const ExcelSelectionStatusBar: React.FC<ExcelSelectionStatusBarProps> = ({
  stats,
  selectedCount,
  onClearSelection,
}) => {
  if (!stats.hasSelection || selectedCount === 0) {
    return null;
  }

  // Format helpers
  const formatNum = (num: number) => {
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[95vw] animate-in fade-in slide-in-from-bottom-3 duration-200">
      <div className="bg-slate-900/95 text-white px-4 sm:px-6 py-2.5 sm:py-3 rounded-2xl shadow-2xl border border-slate-700/80 backdrop-blur-md flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-xs sm:text-sm font-mono tracking-tight">
        {/* Status Label Icon */}
        <div className="flex items-center gap-1.5 font-sans font-bold text-emerald-400 border-r border-slate-700 pr-3 mr-1 text-xs uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>Excel Selection</span>
        </div>

        {/* 1. Average */}
        <div className="flex items-center gap-1">
          <span className="text-slate-400 font-sans text-xs">Average:</span>
          <span className="font-bold text-white tabular-nums">
            {stats.numericalCount > 0 ? formatNum(stats.average) : '0.00'}
          </span>
        </div>

        <span className="text-slate-600 font-sans select-none hidden sm:inline">|</span>

        {/* 2. Count */}
        <div className="flex items-center gap-1">
          <span className="text-slate-400 font-sans text-xs">Count:</span>
          <span className="font-bold text-emerald-300 tabular-nums">{stats.count}</span>
        </div>

        <span className="text-slate-600 font-sans select-none hidden sm:inline">|</span>

        {/* 3. Sum */}
        <div className="flex items-center gap-1">
          <span className="text-slate-400 font-sans text-xs">Sum:</span>
          <span
            className={`font-bold tabular-nums ${
              stats.sum < 0 ? 'text-rose-400' : 'text-amber-300'
            }`}
          >
            {formatNum(stats.sum)}
          </span>
        </div>

        <span className="text-slate-600 font-sans select-none hidden sm:inline">|</span>

        {/* 4. Numerical Count */}
        <div className="flex items-center gap-1">
          <span className="text-slate-400 font-sans text-xs">Numerical Count:</span>
          <span className="font-bold text-sky-300 tabular-nums">{stats.numericalCount}</span>
        </div>

        {/* Dismiss / Clear Button */}
        <button
          onClick={onClearSelection}
          className="ml-2 text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 transition-colors cursor-pointer text-xs flex items-center gap-1 font-sans border border-slate-700/80"
          title="Clear cell selection (Esc)"
        >
          <span>✕</span>
          <span className="hidden md:inline text-[10px]">Clear</span>
        </button>
      </div>
    </div>
  );
};
