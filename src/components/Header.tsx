import React from 'react';

export type NavTab = 'dashboard' | 'transactions' | 'products' | 'import' | 'reports';

interface HeaderProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings: () => void;
  onOpenRestoreModal?: () => void;
  hasPendingRestore?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onSelectTab,
  onOpenSettings,
  onOpenRestoreModal,
  hasPendingRestore = false,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-8 h-16">
          {/* Zone 1: Single text element wordmark */}
          <button
            onClick={() => onSelectTab('dashboard')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left hover:text-slate-700 transition-colors cursor-pointer"
          >
            Amazon.sa Profit Tracker
          </button>

          {/* Zone 2: Navigation links */}
          <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
            <button
              onClick={() => onSelectTab('dashboard')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                currentTab === 'dashboard'
                  ? 'text-slate-900 border-b-2 border-slate-900 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dashboard
            </button>
            <button
              onClick={() => onSelectTab('transactions')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                currentTab === 'transactions'
                  ? 'text-slate-900 border-b-2 border-slate-900 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Transactions
            </button>
            <button
              onClick={() => onSelectTab('products')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                currentTab === 'products'
                  ? 'text-slate-900 border-b-2 border-slate-900 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Product Costs
            </button>
            <button
              onClick={() => onSelectTab('import')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                currentTab === 'import'
                  ? 'text-slate-900 border-b-2 border-slate-900 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Import CSV
            </button>
            <button
              onClick={() => onSelectTab('reports')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer ${
                currentTab === 'reports'
                  ? 'text-slate-900 border-b-2 border-slate-900 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Reports
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-2.5 shrink-0">
            {onOpenRestoreModal && (
              <button
                onClick={onOpenRestoreModal}
                className={`text-xs font-semibold px-3 py-2 border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 shadow-2xs ${
                  hasPendingRestore
                    ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200 animate-pulse'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:text-slate-900'
                }`}
                title="Restore deleted data / last backup point"
              >
                <span>↩</span>
                <span>Restore Last</span>
              </button>
            )}
            <button
              onClick={onOpenSettings}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Store &amp; Data
            </button>
            <button
              onClick={() => onSelectTab('import')}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              Import Report
            </button>
          </div>
        </div>
      </div>

      {/* Mobile nav strip */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-100 py-2 px-2 bg-slate-50 text-xs font-medium overflow-x-auto">
        <button
          onClick={() => onSelectTab('dashboard')}
          className={`px-2 py-1 whitespace-nowrap ${currentTab === 'dashboard' ? 'text-slate-900 font-bold' : 'text-slate-600'}`}
        >
          Dashboard
        </button>
        <button
          onClick={() => onSelectTab('transactions')}
          className={`px-2 py-1 ${currentTab === 'transactions' ? 'text-slate-900 font-bold' : 'text-slate-600'}`}
        >
          Transactions
        </button>
        <button
          onClick={() => onSelectTab('products')}
          className={`px-2 py-1 ${currentTab === 'products' ? 'text-slate-900 font-bold' : 'text-slate-600'}`}
        >
          Costs
        </button>
        <button
          onClick={() => onSelectTab('import')}
          className={`px-2 py-1 ${currentTab === 'import' ? 'text-slate-900 font-bold' : 'text-slate-600'}`}
        >
          Import
        </button>
        <button
          onClick={() => onSelectTab('reports')}
          className={`px-2 py-1 ${currentTab === 'reports' ? 'text-slate-900 font-bold' : 'text-slate-600'}`}
        >
          Reports
        </button>
      </div>
    </header>
  );
};
