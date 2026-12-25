import React from 'react';
import { DateFilterPreset } from '../../types';

interface DateRangeFilterProps {
  currentPreset: DateFilterPreset;
  onSelectPreset: (preset: DateFilterPreset) => void;
  customStartDate?: string;
  customEndDate?: string;
  onChangeCustomDates?: (start: string, end: string) => void;
}

export const DateRangeFilter: React.FC<DateRangeFilterProps> = ({
  currentPreset,
  onSelectPreset,
  customStartDate = '',
  customEndDate = '',
  onChangeCustomDates,
}) => {
  const [mode, setMode] = React.useState<'single' | 'range'>('single');

  const presets: { id: DateFilterPreset; label: string }[] = [
    { id: 'all', label: 'All Time' },
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'last7days', label: 'Last 7 Days' },
    { id: 'last30days', label: 'Last 30 Days' },
    { id: 'thisMonth', label: 'This Month' },
    { id: 'custom', label: '📅 Particular Date' },
  ];

  const handleSingleDateChange = (val: string) => {
    if (onChangeCustomDates) {
      onChangeCustomDates(val, val);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-2 rounded-xl border border-slate-200 shadow-xs">
      {/* Segmented Preset Controls */}
      <div className="flex items-center gap-1 overflow-x-auto py-0.5 no-scrollbar">
        {presets.map((p) => {
          const isActive = currentPreset === p.id;
          return (
            <button
              key={p.id}
              onClick={() => onSelectPreset(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Custom Date Pickers */}
      {currentPreset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 bg-slate-50 p-1.5 rounded-lg border border-slate-200">
          <div className="inline-flex rounded-md p-0.5 bg-slate-200 text-[11px] font-semibold">
            <button
              onClick={() => {
                setMode('single');
                if (customStartDate && onChangeCustomDates) {
                  onChangeCustomDates(customStartDate, customStartDate);
                }
              }}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                mode === 'single' ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-600'
              }`}
            >
              Single Date
            </button>
            <button
              onClick={() => setMode('range')}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                mode === 'range' ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-600'
              }`}
            >
              Date Range
            </button>
          </div>

          {mode === 'single' ? (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">Pick Date:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => handleSingleDateChange(e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1 text-slate-900 bg-white font-mono font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 text-xs"
              />
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => onChangeCustomDates && onChangeCustomDates(e.target.value, customEndDate)}
                className="border border-slate-300 rounded px-2.5 py-1 text-slate-900 bg-white font-mono text-xs focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => onChangeCustomDates && onChangeCustomDates(customStartDate, e.target.value)}
                className="border border-slate-300 rounded px-2.5 py-1 text-slate-900 bg-white font-mono text-xs focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
