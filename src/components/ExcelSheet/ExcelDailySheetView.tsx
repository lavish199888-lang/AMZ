import React, { useState, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import { DailyExcelEntry, AmazonTransaction } from '../../types';
import {
  getStoredExcelDailyEntries,
  saveStoredExcelDailyEntries,
  generateDatesForYear,
  syncDailyEntriesFromTransactions,
  MONTH_NAMES_SHORT,
  INITIAL_SAMPLE_EXCEL_ENTRIES,
} from '../../services/storage';

interface ExcelDailySheetViewProps {
  transactions?: AmazonTransaction[];
  onNavigateToTab?: (tab: any) => void;
}

export const ExcelDailySheetView: React.FC<ExcelDailySheetViewProps> = ({
  transactions = [],
  onNavigateToTab,
}) => {
  const [entries, setEntries] = useState<DailyExcelEntry[]>(() => getStoredExcelDailyEntries());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [activeCellCoord, setActiveCellCoord] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Cell Selection for Excel Status Bar calculation
  const [selectedCells, setSelectedCells] = useState<Array<{ id: string; field: string; val: number }>>([]);
  const tableContainerRef = useRef<HTMLDivElement>(null);

  // Save to localStorage automatically on entries change
  const saveEntries = (newEntries: DailyExcelEntry[]) => {
    setEntries(newEntries);
    saveStoredExcelDailyEntries(newEntries);
  };

  const showToast = (msg: string) => {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 3000);
  };

  // Extract available years from entries
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    entries.forEach((e) => {
      if (e.date) {
        const y = e.date.split('-')[0];
        if (y && y.length === 4) years.add(y);
      }
    });
    if (years.size === 0) years.add('2026');
    return Array.from(years).sort().reverse();
  }, [entries]);

  // Filtered rows based on search, month, and year
  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesDate = entry.displayDate.toLowerCase().includes(q) || entry.date.toLowerCase().includes(q);
        const matchesSale = (entry.grossSale ?? entry.sale ?? 0).toString().includes(q);
        const matchesFees = (entry.amazonFees ?? entry.totalAmazonFees ?? 0).toString().includes(q);
        const matchesSettlement = entry.netSettlement.toString().includes(q);
        const matchesPurchase = entry.purchase.toString().includes(q);
        const matchesProfit = entry.netProfit.toString().includes(q);
        if (!matchesDate && !matchesSale && !matchesPurchase && !matchesSettlement && !matchesFees && !matchesProfit) {
          return false;
        }
      }

      // 2. Year Filter
      if (selectedYear !== 'all') {
        const entryYear = entry.date.split('-')[0];
        if (entryYear !== selectedYear) return false;
      }

      // 3. Month Filter
      if (selectedMonth !== 'all') {
        const entryMonth = entry.displayDate.split('-')[1];
        const dateObj = new Date(entry.date);
        const monthIndex = !isNaN(dateObj.getTime()) ? MONTH_NAMES_SHORT[dateObj.getMonth()] : null;
        if (entryMonth !== selectedMonth && monthIndex !== selectedMonth) return false;
      }

      return true;
    });
  }, [entries, searchQuery, selectedMonth, selectedYear]);

  // Calculations for Top Summary Dashboard (exact alignment with table column order):
  // 1. G.TOTAL SALE
  // 2. AMAZON FEES
  // 3. NET SETTLEMENT
  // 4. PURCHASE
  // 5. NET PROFIT (Formula: NET PROFIT = NET SETTLEMENT − PURCHASE)
  const summary = useMemo(() => {
    let totalGrossSale = 0;
    let totalAmazonFees = 0;
    let totalNetSettlement = 0;
    let totalPurchase = 0;
    let totalNetProfit = 0;

    const targetEntries = filteredEntries.length > 0 || (searchQuery || selectedMonth !== 'all' || selectedYear !== 'all')
      ? filteredEntries
      : entries;

    targetEntries.forEach((e) => {
      const grossSale = Number(e.grossSale ?? e.sale ?? 0);
      const fees = Number(e.amazonFees ?? e.totalAmazonFees ?? 0);
      const settlement = Number(e.netSettlement ?? (grossSale > 0 && fees > 0 ? grossSale - fees : grossSale));
      const purchase = Number(e.purchase ?? 0);
      // Exact formula: NET PROFIT = NET SETTLEMENT − PURCHASE
      const profit = Number(e.netProfit ?? (settlement - purchase));

      totalGrossSale += grossSale;
      totalAmazonFees += fees;
      totalNetSettlement += settlement;
      totalPurchase += purchase;
      totalNetProfit += profit;
    });

    const profitMarginPercent = totalGrossSale > 0 ? (totalNetProfit / totalGrossSale) * 100 : 0;

    return {
      totalGrossSale,
      totalAmazonFees,
      totalNetSettlement,
      totalPurchase,
      totalNetProfit,
      profitMarginPercent,
      count: targetEntries.length,
    };
  }, [filteredEntries, entries, searchQuery, selectedMonth, selectedYear]);

  // Excel Status Bar calculations for selected cells
  const selectionStatusBar = useMemo(() => {
    if (selectedCells.length === 0) return null;
    const numericalCells = selectedCells.filter((c) => typeof c.val === 'number' && !isNaN(c.val));
    const sum = numericalCells.reduce((acc, c) => acc + c.val, 0);
    const count = selectedCells.length;
    const numericalCount = numericalCells.length;
    const avg = numericalCount > 0 ? sum / numericalCount : 0;

    return {
      sum: sum.toFixed(2),
      avg: avg.toFixed(2),
      count,
      numericalCount,
    };
  }, [selectedCells]);

  // In-cell edit handler:
  // Allows manual entry or editing of any value.
  // Formula: NET PROFIT = NET SETTLEMENT − PURCHASE
  const handleCellChange = (
    id: string,
    field: keyof DailyExcelEntry,
    value: string
  ) => {
    const updated = entries.map((item) => {
      if (item.id !== id) return item;

      if (field === 'date') {
        const d = new Date(value);
        let disp = item.displayDate;
        if (!isNaN(d.getTime())) {
          disp = `${d.getDate()}-${MONTH_NAMES_SHORT[d.getMonth()]}`;
        }
        return {
          ...item,
          date: value,
          displayDate: disp,
        };
      }

      if (field === 'displayDate' || field === 'notes') {
        return {
          ...item,
          [field]: value,
        };
      }

      // Numeric inputs
      const num = parseFloat(value);
      const parsedNum = isNaN(num) ? 0 : Math.max(0, Number(num.toFixed(2)));

      const nextItem = {
        ...item,
        [field]: parsedNum,
      };

      if (field === 'grossSale') {
        nextItem.sale = parsedNum;
        // If settlement was not manually entered, default to grossSale - amazonFees
        if (nextItem.netSettlement === 0) {
          nextItem.netSettlement = Number((parsedNum - (nextItem.amazonFees || 0)).toFixed(2));
        }
      }

      if (field === 'amazonFees') {
        nextItem.totalAmazonFees = parsedNum;
        nextItem.isFeeMissing = false;
        // If settlement was previously unset or identical to grossSale, update settlement
        if (nextItem.grossSale > 0 && (nextItem.netSettlement === 0 || nextItem.netSettlement === nextItem.grossSale)) {
          nextItem.netSettlement = Number((nextItem.grossSale - parsedNum).toFixed(2));
        }
      }

      // Recalculate NET PROFIT = NET SETTLEMENT − PURCHASE
      // (Amazon Fees are NOT deducted again if Net Settlement was entered/imported)
      const settlement = Number(nextItem.netSettlement || 0);
      const purchase = Number(nextItem.purchase || 0);
      nextItem.netProfit = Number((settlement - purchase).toFixed(2));

      return nextItem;
    });

    saveEntries(updated);
  };

  // Add new row with zeros and next date
  const handleAddNewRow = () => {
    let nextDateStr = '2026-01-01';
    let nextDisplay = '1-Jan';

    if (entries.length > 0) {
      const last = entries[entries.length - 1];
      const lastD = new Date(last.date);
      if (!isNaN(lastD.getTime())) {
        lastD.setDate(lastD.getDate() + 1);
        const yyyy = lastD.getFullYear();
        const mm = String(lastD.getMonth() + 1).padStart(2, '0');
        const dd = String(lastD.getDate()).padStart(2, '0');
        nextDateStr = `${yyyy}-${mm}-${dd}`;
        nextDisplay = `${lastD.getDate()}-${MONTH_NAMES_SHORT[lastD.getMonth()]}`;
      }
    }

    const newRow: DailyExcelEntry = {
      id: `custom-${Date.now()}`,
      date: nextDateStr,
      displayDate: nextDisplay,
      grossSale: 0,
      sale: 0,
      amazonFees: 0,
      totalAmazonFees: 0,
      netSettlement: 0,
      purchase: 0,
      netProfit: 0,
      isFeeMissing: false,
    };

    const next = [...entries, newRow];
    saveEntries(next);
    showToast(`Added new entry for ${nextDisplay}`);

    setTimeout(() => {
      if (tableContainerRef.current) {
        tableContainerRef.current.scrollTop = tableContainerRef.current.scrollHeight;
      }
    }, 100);
  };

  // Delete row
  const handleDeleteRow = (id: string, displayDate: string) => {
    const next = entries.filter((e) => e.id !== id);
    saveEntries(next);
    showToast(`Removed entry for ${displayDate}`);
  };

  // Generate Full Year Dates (2026)
  const handleGenerateYear = (yearNum: number = 2026) => {
    setConfirmModal({
      isOpen: true,
      title: `Generate Full Year Dates (${yearNum})?`,
      message: `This will initialize daily entries for all 365 days of ${yearNum}. Any existing dates will keep their entered sales, fees, and purchase costs.`,
      onConfirm: () => {
        const fullYear = generateDatesForYear(yearNum);
        const existingMap = new Map<string, DailyExcelEntry>();
        entries.forEach((e) => existingMap.set(e.date, e));

        const merged = fullYear.map((day) => {
          if (existingMap.has(day.date)) {
            const ex = existingMap.get(day.date)!;
            return {
              ...day,
              grossSale: ex.grossSale ?? ex.sale ?? 0,
              sale: ex.grossSale ?? ex.sale ?? 0,
              amazonFees: ex.amazonFees ?? ex.totalAmazonFees ?? 0,
              totalAmazonFees: ex.amazonFees ?? ex.totalAmazonFees ?? 0,
              netSettlement: ex.netSettlement ?? 0,
              purchase: ex.purchase ?? 0,
              netProfit: ex.netProfit ?? 0,
              isFeeMissing: ex.isFeeMissing ?? false,
            };
          }
          return day;
        });

        saveEntries(merged);
        setSelectedYear(String(yearNum));
        setConfirmModal({ isOpen: false, title: '', message: '', onConfirm: () => {} });
        showToast(`Generated full year ${yearNum} spreadsheet!`);
      },
    });
  };

  // Load / Sync from Amazon Orders & Settlement report (Exact data, no assumptions)
  const handleSyncFromAmazon = () => {
    if (!transactions || transactions.length === 0) {
      alert('No Amazon transactions found in database. Please import a CSV report first.');
      return;
    }

    const synced = syncDailyEntriesFromTransactions(transactions);
    if (synced.length === 0) {
      alert('Could not extract dated sales from current transactions.');
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Sync Amazon Transactions & Settlement Fees?',
      message: `Found ${synced.length} days of activity. This will import actual Gross Sales, Amazon Fees, Net Settlements, and Purchase Costs directly from your Amazon reports without assuming any arbitrary fee rates!`,
      onConfirm: () => {
        const map = new Map<string, DailyExcelEntry>();
        entries.forEach((e) => map.set(e.date, e));
        synced.forEach((s) => map.set(s.date, s));

        const sorted = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
        saveEntries(sorted);
        setConfirmModal({ isOpen: false, title: '', message: '', onConfirm: () => {} });
        showToast(`Loaded ${synced.length} days of Amazon sales, fees & settlement data!`);
      },
    });
  };

  // Reset to Sample Data
  const handleResetToSample = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Reset to Sample Data?',
      message: 'This will reset the spreadsheet entries to the default sample records with real Amazon fees and net profit values.',
      onConfirm: () => {
        saveEntries(INITIAL_SAMPLE_EXCEL_ENTRIES);
        setSearchQuery('');
        setSelectedMonth('all');
        setSelectedYear('all');
        setConfirmModal({ isOpen: false, title: '', message: '', onConfirm: () => {} });
        showToast('Reset spreadsheet to sample entries');
      },
    });
  };

  // Export to Excel (.xlsx) with exact column order:
  // DATE → G.TOTAL SALE → AMAZON FEES → NET SETTLEMENT → PURCHASE → NET PROFIT
  const handleExportXLSX = () => {
    try {
      const targetEntries = filteredEntries.length > 0 ? filteredEntries : entries;

      const exportRows = targetEntries.map((row, idx) => {
        const gross = Number(row.grossSale ?? row.sale ?? 0);
        const fees = Number(row.amazonFees ?? row.totalAmazonFees ?? 0);
        const settlement = Number(row.netSettlement ?? (gross > 0 && fees > 0 ? gross - fees : gross));
        const cost = Number(row.purchase ?? 0);
        const profit = Number((settlement - cost).toFixed(2));

        return {
          '#': idx + 1,
          'DATE': row.displayDate,
          'FULL DATE': row.date,
          'G.TOTAL SALE (SAR)': gross,
          'AMAZON FEES (SAR)': fees,
          'NET SETTLEMENT (SAR)': settlement,
          'PURCHASE (SAR)': cost,
          'NET PROFIT (SAR)': profit,
        };
      });

      // Add Total Row
      exportRows.push({
        '#': 'TOTAL',
        'DATE': 'G.TOTAL',
        'FULL DATE': '',
        'G.TOTAL SALE (SAR)': summary.totalGrossSale,
        'AMAZON FEES (SAR)': summary.totalAmazonFees,
        'NET SETTLEMENT (SAR)': summary.totalNetSettlement,
        'PURCHASE (SAR)': summary.totalPurchase,
        'NET PROFIT (SAR)': summary.totalNetProfit,
      } as any);

      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Daily_Sales_Profit');

      const fileName = `Amazon_SA_Sales_Fees_Profit_${new Date().toISOString().split('T')[0]}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      showToast(`Exported ${fileName}`);
    } catch (e) {
      console.error('Export failed:', e);
      alert('Export to Excel failed. Please check console for details.');
    }
  };

  // Export to CSV with exact column order
  const handleExportCSV = () => {
    const targetEntries = filteredEntries.length > 0 ? filteredEntries : entries;
    const header = [
      '#',
      'DATE',
      'FULL DATE',
      'G.TOTAL SALE (SAR)',
      'AMAZON FEES (SAR)',
      'NET SETTLEMENT (SAR)',
      'PURCHASE (SAR)',
      'NET PROFIT (SAR)',
    ];

    const rows = targetEntries.map((row, idx) => {
      const gross = Number(row.grossSale ?? row.sale ?? 0);
      const fees = Number(row.amazonFees ?? row.totalAmazonFees ?? 0);
      const settlement = Number(row.netSettlement ?? (gross > 0 && fees > 0 ? gross - fees : gross));
      const cost = Number(row.purchase ?? 0);
      const profit = Number((settlement - cost).toFixed(2));

      return [
        idx + 1,
        `"${row.displayDate}"`,
        `"${row.date}"`,
        gross.toFixed(2),
        fees.toFixed(2),
        settlement.toFixed(2),
        cost.toFixed(2),
        profit.toFixed(2),
      ];
    });

    // Totals
    rows.push([
      'TOTAL',
      '"G.TOTAL"',
      '""',
      summary.totalGrossSale.toFixed(2),
      summary.totalAmazonFees.toFixed(2),
      summary.totalNetSettlement.toFixed(2),
      summary.totalPurchase.toFixed(2),
      summary.totalNetProfit.toFixed(2),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Amazon_SA_Sales_Fees_Profit_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Exported CSV successfully!');
  };

  // Print Report
  const handlePrint = () => {
    window.print();
  };

  // Handle cell selection for Excel Status Bar
  const handleCellClick = (id: string, field: string, val: number, e: React.MouseEvent) => {
    setActiveCellCoord(`${field.toUpperCase()}: ${val.toFixed(2)} SAR`);
    if (e.ctrlKey || e.metaKey) {
      setSelectedCells((prev) => {
        const exists = prev.some((c) => c.id === id && c.field === field);
        if (exists) return prev.filter((c) => !(c.id === id && c.field === field));
        return [...prev, { id, field, val }];
      });
    } else if (e.shiftKey && selectedCells.length > 0) {
      setSelectedCells((prev) => [...prev, { id, field, val }]);
    } else {
      setSelectedCells([{ id, field, val }]);
    }
  };

  return (
    <div className="space-y-6 pb-20 font-sans">
      {/* Toast Notification */}
      {saveToast && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg shadow-2xl border border-slate-700 flex items-center gap-2 animate-in fade-in duration-200 text-xs font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span>{saveToast}</span>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-300 max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">{confirmModal.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{confirmModal.message}</p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmModal({ isOpen: false, title: '', message: '', onConfirm: () => {} })}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors shadow-xs"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header / Context Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2">
              <span>📊 Excel Daily Sales, Fees &amp; Net Profit Dashboard</span>
            </h1>
            <span className="text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full font-mono">
              SAR Currency
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Table Flow: <strong>DATE → G.TOTAL SALE → AMAZON FEES → NET SETTLEMENT → PURCHASE → NET PROFIT</strong> (Formula: <em>NET PROFIT = NET SETTLEMENT − PURCHASE</em>).
          </p>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleAddNewRow}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-lg shadow-xs cursor-pointer transition-colors"
            title="Add a new daily entry row"
          >
            <span className="text-base leading-none font-black">+</span>
            <span>Add Row</span>
          </button>

          <button
            onClick={() => handleGenerateYear(2026)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs cursor-pointer transition-colors"
            title="Pre-populate all dates for 2026"
          >
            <span>📅 Auto 2026 Dates</span>
          </button>

          {transactions.length > 0 && (
            <button
              onClick={handleSyncFromAmazon}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg shadow-xs cursor-pointer transition-colors"
              title="Populate G.TOTAL SALE, AMAZON FEES, NET SETTLEMENT, and PURCHASE directly from imported Amazon report"
            >
              <span>🔄 Sync Amazon Orders</span>
            </button>
          )}

          <div className="h-6 w-px bg-slate-300 mx-1 hidden sm:block"></div>

          <button
            onClick={handleExportXLSX}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg shadow-xs cursor-pointer transition-colors"
            title="Download Excel spreadsheet (.xlsx)"
          >
            <span>📗 Excel (.xlsx)</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs cursor-pointer transition-colors"
            title="Download CSV"
          >
            <span>📄 CSV</span>
          </button>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs cursor-pointer transition-colors"
            title="Print-friendly view"
          >
            <span>🖨️ Print</span>
          </button>

          <button
            onClick={handleResetToSample}
            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
            title="Reset to sample data"
          >
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 
        =======================================================================
        TOP SUMMARY DASHBOARD: 5 LARGE COLORED SUMMARY BOXES
        ALIGNED IN THE EXACT ORDER REQUESTED:
        1. G.TOTAL SALE – Red background (#E11D48)
        2. AMAZON FEES – Amber/Orange background (#D97706)
        3. NET SETTLEMENT – Indigo background (#4F46E5)
        4. PURCHASE – Blue background (#2563EB)
        5. NET PROFIT – Emerald Green background (#16A34A) (NET SETTLEMENT − PURCHASE)
        =======================================================================
      */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 print:grid-cols-5 print:gap-2">
        {/* BOX 1: G.TOTAL SALE (RED BACKGROUND) */}
        <div className="bg-[#E11D48] text-white px-5 py-4 rounded-md shadow-md border border-red-700/60 flex items-center justify-between transition-transform duration-150 hover:scale-[1.01]">
          <div className="flex flex-col">
            <span className="text-base sm:text-lg md:text-xl font-black uppercase tracking-wider font-mono drop-shadow-xs">
              G.TOTAL SALE
            </span>
            <span className="text-[10px] font-medium text-red-100/90 tracking-wide mt-0.5">
              Customer Sales ({summary.count} days)
            </span>
          </div>
          <div className="text-right">
            <span className="text-xl sm:text-2xl md:text-3xl font-black font-mono tracking-tight text-white block drop-shadow-sm">
              {summary.totalGrossSale.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] font-bold text-red-200 font-mono tracking-wider">
              SAR
            </span>
          </div>
        </div>

        {/* BOX 2: AMAZON FEES (AMBER/ORANGE BACKGROUND) */}
        <div className="bg-[#D97706] text-white px-5 py-4 rounded-md shadow-md border border-amber-700/60 flex items-center justify-between transition-transform duration-150 hover:scale-[1.01]">
          <div className="flex flex-col">
            <span className="text-base sm:text-lg md:text-xl font-black uppercase tracking-wider font-mono drop-shadow-xs">
              AMAZON FEES
            </span>
            <span className="text-[10px] font-medium text-amber-100/90 tracking-wide mt-0.5">
              Amazon Fees &amp; Charges
            </span>
          </div>
          <div className="text-right">
            <span className="text-xl sm:text-2xl md:text-3xl font-black font-mono tracking-tight text-white block drop-shadow-sm">
              {summary.totalAmazonFees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] font-bold text-amber-200 font-mono tracking-wider">
              SAR
            </span>
          </div>
        </div>

        {/* BOX 3: NET SETTLEMENT (INDIGO BACKGROUND) */}
        <div className="bg-[#4F46E5] text-white px-5 py-4 rounded-md shadow-md border border-indigo-700/60 flex items-center justify-between transition-transform duration-150 hover:scale-[1.01]">
          <div className="flex flex-col">
            <span className="text-base sm:text-lg md:text-xl font-black uppercase tracking-wider font-mono drop-shadow-xs">
              NET SETTLEMENT
            </span>
            <span className="text-[10px] font-medium text-indigo-100/90 tracking-wide mt-0.5">
              Actual Amazon Payout
            </span>
          </div>
          <div className="text-right">
            <span className="text-xl sm:text-2xl md:text-3xl font-black font-mono tracking-tight text-white block drop-shadow-sm">
              {summary.totalNetSettlement.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] font-bold text-indigo-200 font-mono tracking-wider">
              SAR
            </span>
          </div>
        </div>

        {/* BOX 4: PURCHASE (BLUE BACKGROUND) */}
        <div className="bg-[#2563EB] text-white px-5 py-4 rounded-md shadow-md border border-blue-700/60 flex items-center justify-between transition-transform duration-150 hover:scale-[1.01]">
          <div className="flex flex-col">
            <span className="text-base sm:text-lg md:text-xl font-black uppercase tracking-wider font-mono drop-shadow-xs">
              PURCHASE
            </span>
            <span className="text-[10px] font-medium text-blue-100/90 tracking-wide mt-0.5">
              Total Purchase Cost
            </span>
          </div>
          <div className="text-right">
            <span className="text-xl sm:text-2xl md:text-3xl font-black font-mono tracking-tight text-white block drop-shadow-sm">
              {summary.totalPurchase.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] font-bold text-blue-200 font-mono tracking-wider">
              SAR
            </span>
          </div>
        </div>

        {/* BOX 5: NET PROFIT (EMERALD GREEN BACKGROUND) */}
        <div className="bg-[#16A34A] text-white px-5 py-4 rounded-md shadow-md border border-emerald-700/60 flex items-center justify-between transition-transform duration-150 hover:scale-[1.01]">
          <div className="flex flex-col">
            <span className="text-base sm:text-lg md:text-xl font-black uppercase tracking-wider font-mono drop-shadow-xs">
              NET PROFIT
            </span>
            <span className="text-[10px] font-medium text-emerald-100/90 tracking-wide mt-0.5">
              NET SETTLEMENT − PURCHASE
            </span>
          </div>
          <div className="text-right">
            <span className="text-xl sm:text-2xl md:text-3xl font-black font-mono tracking-tight text-white block drop-shadow-sm">
              {summary.totalNetProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[10px] font-bold text-emerald-200 font-mono tracking-wider">
              SAR
            </span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-3.5 rounded-lg border border-slate-300 shadow-xs flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search by date */}
          <div className="relative min-w-[200px]">
            <input
              type="text"
              placeholder="Search date e.g. 1-Jan, Jan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-yellow-400 bg-white"
            />
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
              >
                &times;
              </button>
            )}
          </div>

          {/* Year Filter */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600">Year:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400 cursor-pointer"
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          {/* Month Filter */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600">Month:</span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400 cursor-pointer"
            >
              <option value="all">All Months</option>
              {MONTH_NAMES_SHORT.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick info */}
        <div className="text-xs text-slate-500 font-mono flex items-center gap-3">
          <span>
            Showing <strong className="text-slate-900">{filteredEntries.length}</strong> of {entries.length} days
          </span>
          {(searchQuery || selectedMonth !== 'all' || selectedYear !== 'all') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedMonth('all');
                setSelectedYear('all');
              }}
              className="text-[11px] text-blue-600 hover:underline cursor-pointer font-sans"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* 
        =======================================================================
        EXCEL-STYLE SPREADSHEET TABLE
        EXACT REQUIRED COLUMN ORDER:
        1. DATE
        2. G.TOTAL SALE (SAR)
        3. AMAZON FEES (SAR)
        4. NET SETTLEMENT (SAR)
        5. PURCHASE (SAR)
        6. NET PROFIT (SAR)
        Formula: NET PROFIT = NET SETTLEMENT − PURCHASE
        =======================================================================
      */}
      <div className="bg-white border-2 border-black rounded-xs shadow-md overflow-hidden">
        {/* Excel Formula & Status Bar Header */}
        <div className="bg-slate-100 border-b border-black px-4 py-2 flex flex-wrap items-center justify-between text-xs font-mono select-none gap-2">
          <div className="flex items-center gap-3">
            <span className="font-bold text-slate-700 bg-white px-2 py-0.5 border border-slate-300 rounded">
              Sheet1
            </span>
            <span className="text-slate-600">
              {activeCellCoord ? `Active Cell: ${activeCellCoord}` : 'Click any cell to edit or select'}
            </span>
          </div>
          <div className="text-slate-700 text-xs font-semibold bg-emerald-50 border border-emerald-200 px-3 py-1 rounded">
            Formula: <span className="text-emerald-900 font-bold">NET PROFIT = NET SETTLEMENT − PURCHASE</span>
          </div>
        </div>

        {/* Table Container with Horizontal & Vertical Scroll */}
        <div
          ref={tableContainerRef}
          className="max-h-[620px] overflow-x-auto overflow-y-auto select-text"
        >
          <table className="w-full border-collapse text-xs font-mono text-slate-900 min-w-[900px]">
            {/* 
              Bright Yellow Header Row (#FFFF00)
              EXACT COLUMN ORDER:
              1. DATE
              2. G.TOTAL SALE (SAR)
              3. AMAZON FEES (SAR)
              4. NET SETTLEMENT (SAR)
              5. PURCHASE (SAR)
              6. NET PROFIT (SAR)
            */}
            <thead className="sticky top-0 z-10 bg-[#FFFF00] text-black">
              <tr>
                <th className="w-12 px-2 py-3 text-center font-black border border-black uppercase tracking-wider text-[11px] bg-[#FFFF00]">
                  #
                </th>
                <th className="w-36 px-4 py-3 text-left font-black border border-black uppercase tracking-wider text-xs sm:text-sm bg-[#FFFF00]">
                  DATE
                </th>
                <th className="w-48 px-4 py-3 text-right font-black border border-black uppercase tracking-wider text-xs sm:text-sm bg-[#FFFF00] text-red-950">
                  G.TOTAL SALE (SAR)
                </th>
                <th className="w-44 px-4 py-3 text-right font-black border border-black uppercase tracking-wider text-xs sm:text-sm bg-[#FFFF00] text-amber-950">
                  AMAZON FEES (SAR)
                </th>
                <th className="w-48 px-4 py-3 text-right font-black border border-black uppercase tracking-wider text-xs sm:text-sm bg-[#FFFF00] text-indigo-950">
                  NET SETTLEMENT (SAR)
                </th>
                <th className="w-44 px-4 py-3 text-right font-black border border-black uppercase tracking-wider text-xs sm:text-sm bg-[#FFFF00] text-blue-950">
                  PURCHASE (SAR)
                </th>
                <th className="w-48 px-4 py-3 text-right font-black border border-black uppercase tracking-wider text-xs sm:text-sm bg-[#FFFF00] text-emerald-950">
                  NET PROFIT (SAR)
                </th>
                <th className="w-16 px-2 py-3 text-center font-black border border-black uppercase tracking-wider text-[11px] bg-[#FFFF00] print:hidden">
                  Del
                </th>
              </tr>
            </thead>

            <tbody>
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-500 border border-black font-sans">
                    <p className="text-sm font-semibold">No entries found matching your filter</p>
                    <button
                      onClick={handleAddNewRow}
                      className="mt-3 px-3 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-md cursor-pointer"
                    >
                      + Add New Row
                    </button>
                  </td>
                </tr>
              ) : (
                filteredEntries.map((row, idx) => {
                  const gross = Number(row.grossSale ?? row.sale ?? 0);
                  const fees = Number(row.amazonFees ?? row.totalAmazonFees ?? 0);
                  const settlement = Number(row.netSettlement ?? (gross > 0 && fees > 0 ? gross - fees : gross));
                  const cost = Number(row.purchase ?? 0);
                  // Exact formula: NET PROFIT = NET SETTLEMENT − PURCHASE
                  const profit = Number((settlement - cost).toFixed(2));
                  const isProfitPositive = profit >= 0;
                  const isMissingFee = row.isFeeMissing || (fees === 0 && gross > 0 && !row.amazonFees);

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-amber-50/50 transition-colors group"
                    >
                      {/* 1. Row Number */}
                      <td className="px-2 py-2 text-center font-bold text-slate-500 border border-black bg-slate-50/80 select-none">
                        {idx + 1}
                      </td>

                      {/* 2. DATE (editable displayDate + date picker) */}
                      <td className="px-3 py-1.5 border border-black">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={row.displayDate}
                            onChange={(e) => handleCellChange(row.id, 'displayDate', e.target.value)}
                            onFocus={() => setActiveCellCoord(`DATE [Row ${idx + 1}]: ${row.displayDate}`)}
                            className="w-full px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-transparent border-none focus:outline-none focus:bg-amber-100 rounded"
                            title="Edit date e.g. 1-Jan"
                          />
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) => handleCellChange(row.id, 'date', e.target.value)}
                            className="w-4 h-4 p-0 opacity-40 hover:opacity-100 cursor-pointer print:hidden shrink-0 border-none bg-transparent"
                            title="Pick exact calendar date"
                          />
                        </div>
                      </td>

                      {/* 3. G.TOTAL SALE (SAR) (Editable, Right-Aligned) */}
                      <td
                        onClick={(e) => handleCellClick(row.id, 'grossSale', gross, e)}
                        className="px-3 py-1.5 border border-black text-right cursor-cell"
                      >
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={gross === 0 ? '0.00' : gross}
                          onChange={(e) => handleCellChange(row.id, 'grossSale', e.target.value)}
                          onFocus={() => setActiveCellCoord(`G.TOTAL SALE [Row ${idx + 1}]: ${gross.toFixed(2)} SAR`)}
                          className="w-full text-right px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-transparent border-none focus:outline-none focus:bg-yellow-100 focus:ring-1 focus:ring-yellow-500 rounded tabular-nums"
                          placeholder="0.00"
                        />
                      </td>

                      {/* 4. AMAZON FEES (SAR) (Editable / Imported, with Missing indicator) */}
                      <td
                        onClick={(e) => handleCellClick(row.id, 'amazonFees', fees, e)}
                        className={`px-3 py-1.5 border border-black text-right cursor-cell ${
                          isMissingFee ? 'bg-amber-100/70' : 'bg-amber-50/20'
                        }`}
                      >
                        <div className="flex flex-col items-end">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={fees === 0 && isMissingFee ? '' : fees}
                            onChange={(e) => handleCellChange(row.id, 'amazonFees', e.target.value)}
                            onFocus={() => setActiveCellCoord(`AMAZON FEES [Row ${idx + 1}]: ${fees.toFixed(2)} SAR`)}
                            className="w-full text-right px-2 py-1 text-xs font-bold font-mono text-amber-950 bg-transparent border-none focus:outline-none focus:bg-amber-100 focus:ring-1 focus:ring-amber-500 rounded tabular-nums"
                            placeholder="0.00"
                          />
                          {isMissingFee && (
                            <span
                              className="text-[9px] font-bold text-amber-800 bg-amber-200/80 px-1.5 py-0.2 rounded mt-0.5 whitespace-nowrap cursor-pointer"
                              title="Fee data missing from report. Click cell to enter manually."
                            >
                              ⚠️ Missing Fee
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 5. NET SETTLEMENT (SAR) (Editable / Imported, Right-Aligned) */}
                      <td
                        onClick={(e) => handleCellClick(row.id, 'netSettlement', settlement, e)}
                        className="px-3 py-1.5 border border-black text-right cursor-cell bg-indigo-50/20"
                      >
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={settlement === 0 ? '0.00' : settlement}
                          onChange={(e) => handleCellChange(row.id, 'netSettlement', e.target.value)}
                          onFocus={() => setActiveCellCoord(`NET SETTLEMENT [Row ${idx + 1}]: ${settlement.toFixed(2)} SAR`)}
                          className="w-full text-right px-2 py-1 text-xs font-bold font-mono text-indigo-950 bg-transparent border-none focus:outline-none focus:bg-indigo-100 focus:ring-1 focus:ring-indigo-500 rounded tabular-nums"
                          placeholder="0.00"
                        />
                      </td>

                      {/* 6. PURCHASE (SAR) (Editable, Right-Aligned) */}
                      <td
                        onClick={(e) => handleCellClick(row.id, 'purchase', cost, e)}
                        className="px-3 py-1.5 border border-black text-right cursor-cell"
                      >
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={cost === 0 ? '0.00' : cost}
                          onChange={(e) => handleCellChange(row.id, 'purchase', e.target.value)}
                          onFocus={() => setActiveCellCoord(`PURCHASE [Row ${idx + 1}]: ${cost.toFixed(2)} SAR`)}
                          className="w-full text-right px-2 py-1 text-xs font-bold font-mono text-slate-900 bg-transparent border-none focus:outline-none focus:bg-blue-100 focus:ring-1 focus:ring-blue-500 rounded tabular-nums"
                          placeholder="0.00"
                        />
                      </td>

                      {/* 7. NET PROFIT (SAR) (Auto-calculated: NET SETTLEMENT − PURCHASE) */}
                      <td
                        onClick={(e) => handleCellClick(row.id, 'netProfit', profit, e)}
                        className={`px-4 py-2 border border-black text-right font-black tabular-nums cursor-cell text-xs sm:text-sm ${
                          isProfitPositive ? 'text-emerald-700 bg-emerald-50/50' : 'text-rose-600 bg-rose-50/60'
                        }`}
                      >
                        {profit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      {/* 8. Action: Delete Row */}
                      <td className="px-2 py-2 border border-black text-center print:hidden">
                        <button
                          onClick={() => handleDeleteRow(row.id, row.displayDate)}
                          title="Delete this row"
                          className="text-slate-400 hover:text-red-600 p-1 text-xs rounded hover:bg-red-50 cursor-pointer transition-colors"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* 
              Table Total Row (Excel Footer):
              Sticky at bottom, bright yellow background with black borders
              Order: Σ | G.TOTAL | SUM(G.TOTAL SALE) | SUM(AMAZON FEES) | SUM(NET SETTLEMENT) | SUM(PURCHASE) | SUM(NET PROFIT)
            */}
            <tfoot className="sticky bottom-0 z-10 bg-[#FFE600] text-black font-black border-t-2 border-black">
              <tr>
                <td className="px-2 py-3 text-center border border-black bg-[#FFE600] font-black">
                  Σ
                </td>
                <td className="px-4 py-3 border border-black uppercase text-xs sm:text-sm tracking-wider">
                  G.TOTAL / TOTAL
                </td>
                <td className="px-4 py-3 border border-black text-right text-xs sm:text-sm tabular-nums text-red-950 font-black">
                  {summary.totalGrossSale.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td className="px-4 py-3 border border-black text-right text-xs sm:text-sm tabular-nums text-amber-950 font-black">
                  {summary.totalAmazonFees.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td className="px-4 py-3 border border-black text-right text-xs sm:text-sm tabular-nums text-indigo-950 font-black">
                  {summary.totalNetSettlement.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td className="px-4 py-3 border border-black text-right text-xs sm:text-sm tabular-nums text-blue-950 font-black">
                  {summary.totalPurchase.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td
                  className={`px-4 py-3 border border-black text-right text-xs sm:text-sm tabular-nums font-black ${
                    summary.totalNetProfit >= 0 ? 'text-black' : 'text-rose-800'
                  }`}
                >
                  {summary.totalNetProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td className="px-2 py-3 border border-black text-center print:hidden text-[10px]">
                  {summary.count} rows
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* 
          EXCEL-STYLE SELECTION STATUS BAR AT THE BOTTOM:
          Average | Count | Numerical Count | Sum
        */}
        <div className="bg-slate-800 text-white px-4 py-2 flex flex-wrap items-center justify-between text-xs font-mono border-t border-black select-none print:hidden">
          <div className="flex items-center gap-4 text-slate-300">
            <span>
              Total Days: <strong className="text-white">{filteredEntries.length}</strong>
            </span>
            <span className="text-slate-500">|</span>
            <span>
              Formula: <span className="text-emerald-300 font-bold">NET PROFIT = NET SETTLEMENT − PURCHASE</span>
            </span>
          </div>

          {selectionStatusBar ? (
            <div className="flex items-center gap-4 text-amber-300 font-bold bg-slate-900 px-3 py-1 rounded border border-slate-700">
              <span>Average: <span className="text-white font-mono">{selectionStatusBar.avg}</span></span>
              <span className="text-slate-600">|</span>
              <span>Count: <span className="text-white font-mono">{selectionStatusBar.count}</span></span>
              <span className="text-slate-600">|</span>
              <span>Numerical Count: <span className="text-white font-mono">{selectionStatusBar.numericalCount}</span></span>
              <span className="text-slate-600">|</span>
              <span>Sum: <span className="text-emerald-400 font-mono font-black">{selectionStatusBar.sum} SAR</span></span>
            </div>
          ) : (
            <div className="text-slate-400 text-[11px]">
              Click any numeric cell to calculate Sum, Average &amp; Count
            </div>
          )}
        </div>
      </div>

      {/* Clean Accounting Formula Card */}
      <div className="bg-white border border-slate-300 rounded-lg p-4 text-xs text-slate-700 space-y-2 shadow-xs print:hidden">
        <div className="font-bold text-slate-900 flex items-center justify-between">
          <span>🧾 Accounting Calculation Standard &amp; Flow:</span>
          <span className="text-[11px] font-mono text-slate-500">SAR Currency</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
          <div className="p-3 bg-red-50/70 border border-red-200 rounded-md">
            <span className="font-bold text-red-900 block mb-0.5">1. G.TOTAL SALE</span>
            <p className="text-[11px] text-slate-600">Customer purchase price paid for orders.</p>
          </div>
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-md">
            <span className="font-bold text-amber-900 block mb-0.5">2. AMAZON FEES</span>
            <p className="text-[11px] text-slate-600">Directly from Amazon reports (Referral, FBA, Storage &amp; other charges).</p>
          </div>
          <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-md">
            <span className="font-bold text-indigo-900 block mb-0.5">3. NET SETTLEMENT</span>
            <p className="text-[11px] text-slate-600">Actual payout deposited to your bank. (Fees are not deducted twice).</p>
          </div>
          <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-md">
            <span className="font-bold text-emerald-900 block mb-0.5">4. NET PROFIT</span>
            <p className="text-[11px] text-emerald-900 font-mono font-bold">= NET SETTLEMENT − PURCHASE</p>
            <p className="text-[10px] text-slate-500 mt-0.5">Real take-home profit after all Amazon fees and product cost.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
