import React, { useState, useMemo, useEffect } from 'react';
import { AmazonTransaction, TransactionType, DateFilterPreset } from '../../types';
import { formatSAR, formatPercent, filterTransactionsByDate } from '../../services/calculations';
import { DateRangeFilter } from '../Dashboard/DateRangeFilter';
import { ConfirmModal } from '../Common/ConfirmModal';
import { useExcelCellSelection } from '../../hooks/useExcelCellSelection';
import { ExcelSelectionStatusBar } from '../Common/ExcelSelectionStatusBar';

interface TransactionsViewProps {
  transactions: AmazonTransaction[];
  onSelectTransaction: (tx: AmazonTransaction) => void;
  onUpdateCost: (sku: string, cost: number, title?: string) => void;
  onBulkDeleteTransactions: (ids: string[]) => void;
  onClearAllTransactions: () => void;
  hasRecoverySnapshot: boolean;
  onRestoreLastSnapshot: () => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  onSelectTransaction,
  onUpdateCost: _onUpdateCost,
  onBulkDeleteTransactions,
  onClearAllTransactions,
  hasRecoverySnapshot,
  onRestoreLastSnapshot,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [profitFilter, setProfitFilter] = useState<'all' | 'profitable' | 'loss' | 'missingCost'>('all');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Row selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(100);

  // Excel-like cell multi-selection and calculation status bar
  const excelSelection = useExcelCellSelection();

  // Filter transactions
  const filtered = useMemo(() => {
    let result = filterTransactionsByDate(transactions, datePreset, customStart, customEnd);

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (t) =>
          t.orderId.toLowerCase().includes(q) ||
          (t.transactionId && t.transactionId.toLowerCase().includes(q)) ||
          t.id.toLowerCase().includes(q) ||
          t.sku.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.city && t.city.toLowerCase().includes(q)) ||
          (t.settlementId && t.settlementId.toLowerCase().includes(q))
      );
    }

    // Type filter
    if (selectedType !== 'all') {
      result = result.filter((t) => t.type === selectedType);
    }

    // Profit filter
    if (profitFilter === 'profitable') {
      result = result.filter((t) => t.type === 'Order' && t.hasPurchaseCost && t.netProfit > 0);
    } else if (profitFilter === 'loss') {
      result = result.filter((t) => t.type === 'Order' && t.hasPurchaseCost && t.netProfit <= 0);
    } else if (profitFilter === 'missingCost') {
      result = result.filter((t) => t.type === 'Order' && t.sku && !t.hasPurchaseCost);
    }

    return result;
  }, [transactions, searchQuery, selectedType, profitFilter, datePreset, customStart, customEnd]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Pre-register all visible cells on current page for instant keyboard selection & calculation
  useEffect(() => {
    excelSelection.clearRegistry();
    paginated.forEach((t, index) => {
      const serialNumber = (currentPage - 1) * pageSize + index + 1;
      const d = new Date(t.dateTime);
      const dateStr = !isNaN(d.getTime())
        ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
        : t.dateTime;
      const totalFees = (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0) + (t.other || 0);

      excelSelection.registerCell(index, 0, serialNumber, String(serialNumber));
      excelSelection.registerCell(index, 1, t.dateTime, dateStr);
      excelSelection.registerCell(index, 2, t.orderId, t.orderId || '-');
      excelSelection.registerCell(index, 3, t.type, t.type);
      excelSelection.registerCell(index, 4, t.sku, `${t.sku || ''} ${t.description || ''}`);
      excelSelection.registerCell(index, 5, t.hasPurchaseCost ? t.totalPurchaseCost : null, t.hasPurchaseCost ? formatSAR(t.totalPurchaseCost) : '');
      excelSelection.registerCell(index, 6, t.quantity, String(t.quantity));
      excelSelection.registerCell(index, 7, t.productSales, formatSAR(t.productSales));
      excelSelection.registerCell(index, 8, totalFees, formatSAR(totalFees));
      excelSelection.registerCell(index, 9, t.totalSettlement, formatSAR(t.totalSettlement));
      excelSelection.registerCell(index, 10, t.netProfit, formatSAR(t.netProfit));
      excelSelection.registerCell(index, 11, t.productSales !== 0 ? t.profitMarginPercent : null, t.productSales !== 0 ? formatPercent(t.profitMarginPercent) : '');
      excelSelection.registerCell(
        index,
        12,
        null,
        !t.hasPurchaseCost && t.sku && t.type === 'Order' ? 'Needs Cost' : t.netProfit >= 0 ? 'Profitable' : 'Loss'
      );
    });
  }, [paginated, currentPage, pageSize]);

  // Reset selection on filter or page changes
  useEffect(() => {
    excelSelection.clearSelection();
  }, [currentPage, searchQuery, selectedType, profitFilter, datePreset, customStart, customEnd]);

  // Selection handlers
  const handleToggleSelectAllOnPage = () => {
    const pageIds = paginated.map((t) => t.id);
    const allSelected = pageIds.every((id) => selectedIds.has(id));
    const next = new Set(selectedIds);
    if (allSelected) {
      pageIds.forEach((id) => next.delete(id));
    } else {
      pageIds.forEach((id) => next.add(id));
    }
    setSelectedIds(next);
  };

  const handleToggleSelectRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const handleSelectAllFiltered = () => {
    const next = new Set(filtered.map((t) => t.id));
    setSelectedIds(next);
  };

  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    subMessage?: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Delete',
    onConfirm: () => {},
  });

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    setConfirmModalConfig({
      isOpen: true,
      title: `Delete ${count} Selected Transaction${count > 1 ? 's' : ''}?`,
      message: `Are you sure you want to delete ${count} selected transaction record(s) from your active database?`,
      subMessage: 'An automatic restore point is created immediately so you can undo anytime.',
      confirmLabel: `Delete ${count} Record${count > 1 ? 's' : ''}`,
      onConfirm: () => {
        onBulkDeleteTransactions(Array.from(selectedIds));
        setSelectedIds(new Set());
        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const handleClearAll = () => {
    if (transactions.length === 0) return;
    const count = transactions.length;
    setConfirmModalConfig({
      isOpen: true,
      title: `Delete All ${count} Transactions?`,
      message: `Are you sure you want to delete ALL ${count} transactions from the database? Your saved product purchase costs will remain completely intact.`,
      subMessage: 'A complete restore point is created automatically before deletion so you can undo anytime.',
      confirmLabel: `Delete All ${count} Transactions`,
      onConfirm: () => {
        onClearAllTransactions();
        setSelectedIds(new Set());
        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Date/Time',
      'Order ID',
      'Settlement ID',
      'Type',
      'SKU',
      'Description',
      'Quantity',
      'Product Sales',
      'Promotional Rebates',
      'Selling Fees',
      'FBA Fees',
      'Other Fees',
      'Total Settlement',
      'Unit Purchase Cost',
      'Total Purchase Cost',
      'Net Profit',
      'Profit Margin %',
    ];

    const rows = filtered.map((t) => [
      `"${t.dateTime}"`,
      `"${t.orderId}"`,
      `"${t.settlementId || ''}"`,
      `"${t.type}"`,
      `"${t.sku}"`,
      `"${t.description.replace(/"/g, '""')}"`,
      t.quantity,
      t.productSales,
      t.promotionalRebates,
      t.sellingFees,
      t.fbaFees,
      (t.otherTransactionFees || 0) + (t.other || 0),
      t.totalSettlement,
      t.unitPurchaseCost ?? '',
      t.totalPurchaseCost,
      t.netProfit,
      t.profitMarginPercent,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `amazon_sa_transactions_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const isAllOnPageSelected = paginated.length > 0 && paginated.every((t) => selectedIds.has(t.id));

  return (
    <div className="space-y-5 pb-12">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Amazon Transactions &amp; Orders</h1>
          <p className="text-xs text-slate-500 mt-1">
            Search orders by Amazon Order ID, inspect fees, verify settlement amounts, and manage transaction records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRestoreLastSnapshot && (
            <button
              onClick={onRestoreLastSnapshot}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-xs flex items-center gap-1.5 ${
                hasRecoverySnapshot
                  ? 'text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200'
                  : 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
              }`}
              title="Restore last backup point or recently deleted data"
            >
              <span>↩</span>
              <span>{hasRecoverySnapshot ? 'Restore Deleted Data' : 'Restore Last Backup'}</span>
            </button>
          )}

          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
          >
            Export Filtered CSV
          </button>

          {transactions.length > 0 && (
            <button
              onClick={handleClearAll}
              className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
              title="Delete all transactions with restore backup"
            >
              Bulk Delete All ({transactions.length})
            </button>
          )}
        </div>
      </div>

      {/* Date preset bar */}
      <DateRangeFilter
        currentPreset={datePreset}
        onSelectPreset={(p) => {
          setDatePreset(p);
          setCurrentPage(1);
        }}
        customStartDate={customStart}
        customEndDate={customEnd}
        onChangeCustomDates={(s, e) => {
          setCustomStart(s);
          setCustomEnd(e);
          setCurrentPage(1);
        }}
      />

      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Instant Order ID / SKU Search */}
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            placeholder="Search Amazon Order ID (e.g. 405-...), SKU, or Product..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-3 pr-8 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
            >
              &times;
            </button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {/* Type Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Type:</span>
            <select
              value={selectedType}
              onChange={(e) => {
                setSelectedType(e.target.value);
                setCurrentPage(1);
              }}
              className="border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
            >
              <option value="all">All Types</option>
              <option value="Order">Orders</option>
              <option value="Refund">Refunds</option>
              <option value="Service Fee">Service Fees</option>
              <option value="FBA Inventory Fee">FBA Inventory Fees</option>
              <option value="Transfer">Transfers</option>
            </select>
          </div>

          {/* Profit Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Profit:</span>
            <select
              value={profitFilter}
              onChange={(e) => {
                setProfitFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              className="border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
            >
              <option value="all">All Statuses</option>
              <option value="profitable">Profitable Only</option>
              <option value="loss">Loss-Making Only</option>
              <option value="missingCost">Missing Purchase Price</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedIds.size > 0 && (
        <div className="bg-slate-900 text-white p-3 rounded-xl flex items-center justify-between text-xs shadow-lg animate-in fade-in duration-150">
          <div className="flex items-center gap-3">
            <span className="font-semibold">{selectedIds.size} transaction(s) selected</span>
            {selectedIds.size < filtered.length && (
              <button
                onClick={handleSelectAllFiltered}
                className="text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Select all {filtered.length} filtered records
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleClearSelection}
              className="px-3 py-1.5 text-slate-300 hover:text-white rounded cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleDeleteSelected}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 font-semibold text-white rounded-lg transition-colors cursor-pointer shadow-xs"
            >
              Delete Selected ({selectedIds.size})
            </button>
          </div>
        </div>
      )}

      {/* Transactions Data Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium whitespace-nowrap select-none">
                <th className="py-3 px-2.5 w-12 text-center text-slate-500 font-mono text-[11px] font-semibold border-r border-slate-200/60">
                  S.No.
                </th>
                <th className="py-3 px-3 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={isAllOnPageSelected}
                    onChange={handleToggleSelectAllOnPage}
                    className="rounded border-slate-300 cursor-pointer"
                    title="Select all on page"
                  />
                </th>
                <th className="py-3 px-3.5">Date &amp; Time</th>
                <th className="py-3 px-3.5">Order ID</th>
                <th className="py-3 px-3.5">Type</th>
                <th className="py-3 px-3.5">SKU &amp; Product</th>
                <th className="py-3 px-3.5 text-right">Purchase Cost</th>
                <th className="py-3 px-3.5 text-right">Qty</th>
                <th className="py-3 px-3.5 text-right">Sales</th>
                <th className="py-3 px-3.5 text-right">Amazon Fees</th>
                <th className="py-3 px-3.5 text-right">Settlement</th>
                <th className="py-3 px-3.5 text-right">Net Profit</th>
                <th className="py-3 px-3.5 text-right">Margin</th>
                <th className="py-3 px-3.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.map((t, index) => {
                const serialNumber = (currentPage - 1) * pageSize + index + 1;
                const isPositive = t.netProfit >= 0;
                const isSelected = selectedIds.has(t.id);
                const d = new Date(t.dateTime);
                const dateStr = !isNaN(d.getTime())
                  ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
                  : t.dateTime;

                const totalFees = (t.sellingFees || 0) + (t.fbaFees || 0) + (t.otherTransactionFees || 0) + (t.other || 0);

                const getCellClass = (colIdx: number, extra = '') => {
                  const isCellActive = excelSelection.isCellSelected(index, colIdx);
                  const isLead = excelSelection.isCellLead(index, colIdx);
                  return `${extra} transition-colors select-none ${
                    isCellActive
                      ? isLead
                        ? 'bg-blue-200/90 text-blue-950 font-bold ring-2 ring-blue-600 ring-inset shadow-xs'
                        : 'bg-blue-100/90 text-blue-950 font-bold ring-1 ring-blue-500 ring-inset shadow-2xs'
                      : ''
                  }`;
                };

                return (
                  <tr
                    key={t.id}
                    onDoubleClick={() => onSelectTransaction(t)}
                    className={`transition-colors ${
                      isSelected ? 'bg-amber-50/60 hover:bg-amber-100/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    {/* S.No. (Col 0) */}
                    <td
                      data-excel-cell={`${index}:0`}
                      className={getCellClass(0, 'py-3 px-2.5 text-center font-mono text-[11px] text-slate-500 border-r border-slate-100')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 0, serialNumber, String(serialNumber), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 0, serialNumber, String(serialNumber))}
                    >
                      {serialNumber}
                    </td>

                    {/* Row Select Checkbox (Excluded from calculations) */}
                    <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => handleToggleSelectRow(t.id, e as any)}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </td>

                    {/* Date & Time (Col 1) */}
                    <td
                      data-excel-cell={`${index}:1`}
                      className={getCellClass(1, 'py-3 px-3.5 text-slate-500 font-mono whitespace-nowrap')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 1, t.dateTime, dateStr, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 1, t.dateTime, dateStr)}
                    >
                      {dateStr}
                    </td>

                    {/* Order ID (Col 2) */}
                    <td
                      data-excel-cell={`${index}:2`}
                      className={getCellClass(2, 'py-3 px-3.5 font-mono font-medium whitespace-nowrap')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 2, t.orderId, t.orderId || '-', e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 2, t.orderId, t.orderId || '-')}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTransaction(t);
                        }}
                        className="hover:underline text-slate-900 cursor-pointer"
                        title="Click to inspect order details"
                      >
                        {t.orderId || '-'}
                      </button>
                    </td>

                    {/* Type (Col 3) */}
                    <td
                      data-excel-cell={`${index}:3`}
                      className={getCellClass(3, 'py-3 px-3.5 text-slate-600 whitespace-nowrap')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 3, t.type, t.type, e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 3, t.type, t.type)}
                    >
                      <span>{t.type}</span>
                    </td>

                    {/* SKU & Product (Col 4) */}
                    <td
                      data-excel-cell={`${index}:4`}
                      className={getCellClass(4, 'py-3 px-3.5 max-w-xs')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(index, 4, t.sku, `${t.sku || ''} ${t.description || ''}`, e)
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(index, 4, t.sku, `${t.sku || ''} ${t.description || ''}`)
                      }
                    >
                      <div className="truncate">
                        <span className="font-mono font-semibold text-slate-900 mr-1.5">{t.sku || '-'}</span>
                        <span className="text-slate-500">{t.description}</span>
                      </div>
                    </td>

                    {/* Purchase Cost (Col 5) */}
                    <td
                      data-excel-cell={`${index}:5`}
                      className={getCellClass(5, 'py-3 px-3.5 text-right font-mono tabular-nums')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(
                          index,
                          5,
                          t.hasPurchaseCost ? t.totalPurchaseCost : null,
                          t.hasPurchaseCost ? formatSAR(t.totalPurchaseCost) : '',
                          e
                        )
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(
                          index,
                          5,
                          t.hasPurchaseCost ? t.totalPurchaseCost : null,
                          t.hasPurchaseCost ? formatSAR(t.totalPurchaseCost) : ''
                        )
                      }
                    >
                      {t.hasPurchaseCost ? (
                        <span className="text-slate-700">{formatSAR(t.totalPurchaseCost)}</span>
                      ) : t.sku ? (
                        <span className="text-amber-700 font-medium">Missing Cost</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>

                    {/* Qty (Col 6) */}
                    <td
                      data-excel-cell={`${index}:6`}
                      className={getCellClass(6, 'py-3 px-3.5 text-right font-mono tabular-nums text-slate-700')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 6, t.quantity, String(t.quantity), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 6, t.quantity, String(t.quantity))}
                    >
                      {t.quantity}
                    </td>

                    {/* Sales (Col 7) */}
                    <td
                      data-excel-cell={`${index}:7`}
                      className={getCellClass(7, 'py-3 px-3.5 text-right font-mono tabular-nums text-slate-900 font-medium')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 7, t.productSales, formatSAR(t.productSales), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 7, t.productSales, formatSAR(t.productSales))}
                    >
                      {formatSAR(t.productSales)}
                    </td>

                    {/* Amazon Fees (Col 8) */}
                    <td
                      data-excel-cell={`${index}:8`}
                      className={getCellClass(8, 'py-3 px-3.5 text-right font-mono tabular-nums text-slate-600')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 8, totalFees, formatSAR(totalFees), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 8, totalFees, formatSAR(totalFees))}
                    >
                      {formatSAR(totalFees)}
                    </td>

                    {/* Settlement (Col 9) */}
                    <td
                      data-excel-cell={`${index}:9`}
                      className={getCellClass(9, 'py-3 px-3.5 text-right font-mono tabular-nums text-slate-900 font-medium')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 9, t.totalSettlement, formatSAR(t.totalSettlement), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 9, t.totalSettlement, formatSAR(t.totalSettlement))}
                    >
                      {formatSAR(t.totalSettlement)}
                    </td>

                    {/* Net Profit (Col 10) */}
                    <td
                      data-excel-cell={`${index}:10`}
                      className={getCellClass(10, 'py-3 px-3.5 text-right font-mono tabular-nums font-semibold')}
                      onMouseDown={(e) => excelSelection.handleCellMouseDown(index, 10, t.netProfit, formatSAR(t.netProfit), e)}
                      onMouseEnter={() => excelSelection.handleCellMouseEnter(index, 10, t.netProfit, formatSAR(t.netProfit))}
                    >
                      <span className={isPositive ? 'text-emerald-700' : 'text-rose-600'}>
                        {formatSAR(t.netProfit)}
                      </span>
                    </td>

                    {/* Margin (Col 11) */}
                    <td
                      data-excel-cell={`${index}:11`}
                      className={getCellClass(11, 'py-3 px-3.5 text-right font-mono tabular-nums text-slate-600')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(
                          index,
                          11,
                          t.productSales !== 0 ? t.profitMarginPercent : null,
                          t.productSales !== 0 ? formatPercent(t.profitMarginPercent) : '',
                          e
                        )
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(
                          index,
                          11,
                          t.productSales !== 0 ? t.profitMarginPercent : null,
                          t.productSales !== 0 ? formatPercent(t.profitMarginPercent) : ''
                        )
                      }
                    >
                      {t.productSales !== 0 ? formatPercent(t.profitMarginPercent) : '-'}
                    </td>

                    {/* Status (Col 12) */}
                    <td
                      data-excel-cell={`${index}:12`}
                      className={getCellClass(12, 'py-3 px-3.5 text-center whitespace-nowrap')}
                      onMouseDown={(e) =>
                        excelSelection.handleCellMouseDown(
                          index,
                          12,
                          null,
                          !t.hasPurchaseCost && t.sku && t.type === 'Order'
                            ? 'Needs Cost'
                            : isPositive
                            ? 'Profitable'
                            : 'Loss',
                          e
                        )
                      }
                      onMouseEnter={() =>
                        excelSelection.handleCellMouseEnter(
                          index,
                          12,
                          null,
                          !t.hasPurchaseCost && t.sku && t.type === 'Order'
                            ? 'Needs Cost'
                            : isPositive
                            ? 'Profitable'
                            : 'Loss'
                        )
                      }
                    >
                      {!t.hasPurchaseCost && t.sku && t.type === 'Order' ? (
                        <span className="text-[11px] font-medium text-amber-700">Needs Cost</span>
                      ) : isPositive ? (
                        <span className="text-[11px] font-medium text-emerald-700">Profitable</span>
                      ) : (
                        <span className="text-[11px] font-medium text-rose-600">Loss</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {paginated.length === 0 && (
                <tr>
                  <td colSpan={14} className="py-12 text-center text-slate-500">
                    <div className="max-w-md mx-auto space-y-3">
                      <p className="font-semibold text-slate-800 text-sm">
                        {transactions.length === 0 ? 'Database is currently empty' : 'No transactions match your search/filter'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {transactions.length === 0
                          ? 'Did you bulk delete your data? You can restore the last backup point or load sample data.'
                          : 'Try adjusting your search query, type filter, or date range.'}
                      </p>
                      {transactions.length === 0 && onRestoreLastSnapshot && (
                        <div className="pt-2 flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={onRestoreLastSnapshot}
                            className="px-4 py-2 text-xs font-semibold text-slate-900 bg-amber-300 hover:bg-amber-200 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                          >
                            <span>↩</span>
                            <span>Restore Last Backup Point</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-3 flex-wrap">
            <span>
              Showing {filtered.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} -{' '}
              {Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} transactions
            </span>
            <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
              <label htmlFor="pageSizeSelect" className="text-slate-500 font-medium">
                Rows per page:
              </label>
              <select
                id="pageSizeSelect"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="border border-slate-300 rounded px-2 py-0.5 bg-white text-slate-800 text-xs font-mono font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 cursor-pointer shadow-2xs"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100 (Default)</option>
                <option value={200}>200</option>
                <option value={500}>500</option>
                <option value={1000}>1,000</option>
                <option value={999999}>All ({filtered.length})</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
            >
              Previous
            </button>
            <span className="px-2 font-mono tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Bulk Actions */}
      <ConfirmModal
        isOpen={confirmModalConfig.isOpen}
        title={confirmModalConfig.title}
        message={confirmModalConfig.message}
        subMessage={confirmModalConfig.subMessage}
        confirmLabel={confirmModalConfig.confirmLabel}
        onConfirm={confirmModalConfig.onConfirm}
        onCancel={() => setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Excel-Like Selection Status Bar */}
      <ExcelSelectionStatusBar
        stats={excelSelection.stats}
        selectedCount={excelSelection.selectedCellKeys.size}
        onClearSelection={excelSelection.clearSelection}
      />
    </div>
  );
};
