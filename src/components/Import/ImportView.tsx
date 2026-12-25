import React, { useState, useRef } from 'react';
import { ProductCostRecord, AmazonTransaction, ImportSummary, ImportDeduplicationPreview } from '../../types';
import {
  parseAmazonCsv,
  ParseResult,
  ColumnMapping,
  analyzeIncomingTransactions,
  getTransactionSignatures,
} from '../../services/csvParser';
import { formatSAR } from '../../services/calculations';
import { SAMPLE_CSV_CONTENT } from '../../services/sampleData';
import { readExcelFile, generateSampleExcelBlob, ExcelWorkbookInfo } from '../../services/excelParser';

interface ImportViewProps {
  products: ProductCostRecord[];
  existingTransactions: AmazonTransaction[];
  onCommitImport: (transactions: AmazonTransaction[], newSkus: string[], fileName?: string) => ImportSummary;
  onNavigateToTab: (tab: any) => void;
}

export const ImportView: React.FC<ImportViewProps> = ({
  products,
  existingTransactions,
  onCommitImport,
  onNavigateToTab,
}) => {
  const [activeTab, setActiveTab] = useState<'upload' | 'paste'>('upload');
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState<'csv' | 'excel' | 'text'>('csv');
  const [excelInfo, setExcelInfo] = useState<ExcelWorkbookInfo | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [dedupPreview, setDedupPreview] = useState<ImportDeduplicationPreview | null>(null);
  const [showMappingAdjust, setShowMappingAdjust] = useState(false);
  const [customMapping, setCustomMapping] = useState<Partial<ColumnMapping>>({});
  const [previewFilter, setPreviewFilter] = useState<'all' | 'new' | 'duplicate'>('all');
  const [completedSummary, setCompletedSummary] = useState<ImportSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pre-compute existing transaction signatures for fast duplicate matching in table preview
  const existingSignaturesSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const tx of existingTransactions) {
      for (const sig of getTransactionSignatures(tx)) {
        set.add(sig);
      }
    }
    return set;
  }, [existingTransactions]);

  const processCsvText = (text: string, currentMapping?: Partial<ColumnMapping>) => {
    try {
      setErrorMessage(null);
      const res = parseAmazonCsv(text, products, currentMapping);
      const preview = analyzeIncomingTransactions(
        res.transactions,
        existingTransactions,
        products,
        res.newSkus
      );
      setParseResult(res);
      setDedupPreview(preview);
      setCustomMapping(res.detectedMapping);
      setCompletedSummary(null);
    } catch (e: any) {
      setErrorMessage(`Error parsing data: ${e.message}`);
    }
  };

  const handleProcessFile = (file: File) => {
    setFileName(file.name);
    setErrorMessage(null);
    setCompletedSummary(null);

    const isExcel = /\.(xlsx|xls)$/i.test(file.name);

    if (isExcel) {
      setFileType('excel');
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer;
          const info = readExcelFile(buffer);
          setExcelInfo(info);
          const initialSheet = info.defaultSheetName;
          setSelectedSheet(initialSheet);
          const csvText = info.getSheetCsv(initialSheet);
          setRawText(csvText);
          processCsvText(csvText);
        } catch (err: any) {
          setErrorMessage(`Failed to read Excel file: ${err.message || 'Unknown error'}`);
        }
      };
      reader.onerror = () => {
        setErrorMessage('Failed to read the file.');
      };
      reader.readAsArrayBuffer(file);
    } else {
      setFileType(file.name.endsWith('.txt') ? 'text' : 'csv');
      setExcelInfo(null);
      setSelectedSheet('');
      const reader = new FileReader();
      reader.onload = (evt) => {
        const content = evt.target?.result as string;
        setRawText(content);
        processCsvText(content);
      };
      reader.onerror = () => {
        setErrorMessage('Failed to read the file.');
      };
      reader.readAsText(file);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handleProcessFile(file);
    if (e.target) {
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    handleProcessFile(file);
  };

  const handleSheetChange = (sheetName: string) => {
    if (!excelInfo) return;
    setSelectedSheet(sheetName);
    try {
      const csvText = excelInfo.getSheetCsv(sheetName);
      setRawText(csvText);
      processCsvText(csvText);
    } catch (err: any) {
      setErrorMessage(`Failed to parse sheet "${sheetName}": ${err.message}`);
    }
  };

  const handlePasteSubmit = () => {
    if (!rawText.trim()) return;
    setFileName('pasted_report.csv');
    setFileType('csv');
    setExcelInfo(null);
    setSelectedSheet('');
    processCsvText(rawText);
  };

  const handleDownloadSampleCsv = () => {
    const element = document.createElement('a');
    const file = new Blob([SAMPLE_CSV_CONTENT], { type: 'text/csv' });
    element.href = URL.createObjectURL(file);
    element.download = 'amazon_sa_sample_transaction_report.csv';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const handleDownloadSampleExcel = () => {
    try {
      const blob = generateSampleExcelBlob();
      const element = document.createElement('a');
      element.href = URL.createObjectURL(blob);
      element.download = 'amazon_sa_sample_transactions.xlsx';
      document.body.appendChild(element);
      element.click();
      document.body.removeChild(element);
    } catch (e: any) {
      setErrorMessage(`Failed to generate Excel template: ${e.message}`);
    }
  };

  const handleMappingFieldChange = (field: keyof ColumnMapping, colName: string) => {
    const updated = { ...customMapping, [field]: colName };
    setCustomMapping(updated);
    if (rawText) {
      processCsvText(rawText, updated);
    }
  };

  const handleCommit = () => {
    if (!parseResult || parseResult.transactions.length === 0) return;
    const summary = onCommitImport(parseResult.transactions, parseResult.newSkus, fileName);
    setCompletedSummary(summary);
    setParseResult(null);
    setDedupPreview(null);
    setRawText('');
    setFileName('');
    setExcelInfo(null);
    setSelectedSheet('');
  };

  const handleCancel = () => {
    setParseResult(null);
    setDedupPreview(null);
    setRawText('');
    setFileName('');
    setExcelInfo(null);
    setSelectedSheet('');
    setShowMappingAdjust(false);
  };

  const handleResetForNewUpload = () => {
    setCompletedSummary(null);
    setParseResult(null);
    setDedupPreview(null);
    setRawText('');
    setFileName('');
    setExcelInfo(null);
    setSelectedSheet('');
  };

  // Helper to determine if a specific row in the preview is new or duplicate
  const isRowDuplicate = (t: AmazonTransaction): boolean => {
    const sigs = getTransactionSignatures(t);
    return sigs.some((s) => existingSignaturesSet.has(s));
  };

  // Filter preview list
  const visiblePreviewRows = React.useMemo(() => {
    if (!parseResult) return [];
    if (previewFilter === 'all') return parseResult.transactions;
    if (previewFilter === 'new') {
      return parseResult.transactions.filter((t) => !isRowDuplicate(t));
    }
    return parseResult.transactions.filter((t) => isRowDuplicate(t));
  }, [parseResult, previewFilter, existingSignaturesSet]);

  return (
    <div className="space-y-6 pb-12">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Amazon Transaction CSV Upload &amp; Sync</h1>
          <p className="text-xs text-slate-500 mt-1">
            Automatic deduplication against database: Purani transactions dobara add nahi hongi, sirf new transactions add hongi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadSampleExcel}
            className="px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap cursor-pointer shadow-xs flex items-center gap-1.5"
          >
            <span>📊</span>
            <span>Sample Excel (.xlsx)</span>
          </button>
          <button
            onClick={handleDownloadSampleCsv}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
          >
            CSV Template
          </button>
        </div>
      </div>

      {/* Completed Import Summary Card */}
      {completedSummary && (
        <div className="bg-white rounded-2xl border-2 border-emerald-500/80 p-6 shadow-lg space-y-6 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-100 pb-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center text-2xl font-bold shadow-xs">
                ✓
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Upload &amp; Deduplication Complete
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  Amazon Transactions Synced Successfully
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  File: <strong className="font-mono text-slate-900">{completedSummary.fileName || 'Uploaded CSV'}</strong>
                  {completedSummary.dateRange && (
                    <span> · Date Range: <strong className="font-mono text-slate-900">{completedSummary.dateRange.start}</strong> to <strong className="font-mono text-slate-900">{completedSummary.dateRange.end}</strong></span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleResetForNewUpload}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
              >
                Upload Another File
              </button>
              <button
                onClick={() => onNavigateToTab('dashboard')}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer transition-colors shadow-xs"
              >
                Go to Dashboard
              </button>
              <button
                onClick={() => onNavigateToTab('transactions')}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors shadow-xs"
              >
                View Transactions
              </button>
            </div>
          </div>

          {/* 4 Required Metric KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Total Uploaded Rows */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Total Uploaded Rows</span>
                <span className="text-xs p-1 rounded bg-slate-200 text-slate-700 font-mono">📁 File</span>
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-2">
                {completedSummary.totalUploadedRows}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                CSV file mein detected total rows
              </p>
            </div>

            {/* 2. New Transactions Added */}
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-800">New Transactions Added</span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900 font-mono font-bold">✓ Added</span>
              </div>
              <div className="text-2xl font-bold font-mono text-emerald-800 mt-2">
                +{completedSummary.newTransactionsAdded}
              </div>
              <p className="text-[11px] text-emerald-700 mt-1">
                Genuinely new orders saved to database
              </p>
            </div>

            {/* 3. Duplicate Transactions Skipped */}
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-900">Duplicate Skipped</span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 font-mono font-bold">🚫 Skipped</span>
              </div>
              <div className="text-2xl font-bold font-mono text-amber-900 mt-2">
                {completedSummary.duplicateTransactionsSkipped}
              </div>
              <p className="text-[11px] text-amber-800 mt-1">
                Database mein pehle se available thin
              </p>
            </div>

            {/* 4. Total Unique Transactions */}
            <div className="p-4 rounded-xl bg-sky-50 border border-sky-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-900">Total Unique Transactions</span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-sky-200 text-sky-950 font-mono font-bold">📊 DB Total</span>
              </div>
              <div className="text-2xl font-bold font-mono text-sky-900 mt-2">
                {completedSummary.totalUniqueTransactions}
              </div>
              <p className="text-[11px] text-sky-800 mt-1">
                Database ka current total unique count
              </p>
            </div>
          </div>

          {/* Safety & Preservation Notice */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-3">
            <span className="text-emerald-600 text-base leading-none">🛡️</span>
            <div>
              <strong className="text-slate-900 block font-semibold mb-0.5">
                Existing Data &amp; Purchase Prices Protected
              </strong>
              <span>
                Pehle se saved transactions, purchase prices (COGS), quantities aur calculated profit records bilkul mehfooz hain. Koi existing record overwrite ya duplicate nahi hua.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Error Notification */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-rose-900">
          <div>
            <h4 className="text-sm font-semibold">Import / Parsing Issue</h4>
            <p className="text-xs text-rose-800 mt-0.5">{errorMessage}</p>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-600 hover:text-rose-800 font-bold text-sm px-2 py-1 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* Upload or Paste Container */}
      {!parseResult && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-4 border-b border-slate-100 pb-3">
            <button
              onClick={() => setActiveTab('upload')}
              className={`text-xs font-semibold pb-1 cursor-pointer transition-colors ${
                activeTab === 'upload'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Upload Excel or CSV File
            </button>
            <button
              onClick={() => setActiveTab('paste')}
              className={`text-xs font-semibold pb-1 cursor-pointer transition-colors ${
                activeTab === 'paste'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Paste CSV / Text Data
            </button>
          </div>

          {activeTab === 'upload' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 rounded-xl p-10 text-center hover:bg-slate-50/50 hover:border-slate-400 transition-colors cursor-pointer group"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={handleFileUpload}
              />
              <div className="max-w-md mx-auto space-y-3">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-3xl p-2.5 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-100">📊</span>
                  <span className="text-3xl p-2.5 bg-sky-50 text-sky-700 rounded-xl border border-sky-100">📄</span>
                </div>
                <h4 className="text-sm font-semibold text-slate-800">
                  Click to browse or drag and drop your Amazon Excel or CSV file
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Supports daily Amazon.sa transaction reports, custom date ranges, and settlement summaries in Excel (<span className="font-mono font-medium text-emerald-700">.xlsx</span>, <span className="font-mono font-medium text-emerald-700">.xls</span>), CSV (<span className="font-mono font-medium text-slate-700">.csv</span>), and Text (<span className="font-mono font-medium text-slate-700">.txt</span>).
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-100 text-emerald-800">
                    Excel .xlsx / .xls
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-800">
                    CSV .csv
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                    Text .txt
                  </span>
                </div>
                <div className="pt-2 text-[11px] text-emerald-700 font-medium flex items-center justify-center gap-1.5">
                  <span>🛡️</span>
                  <span>Automatic deduplication active: Purani transactions skip hongi, duplicate nahi banengi.</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="text-xs font-medium text-slate-700 block">
                Paste raw CSV / Tab-separated text (including headers)
              </label>
              <textarea
                rows={8}
                placeholder="Paste rows from Amazon.sa Date Range Report or Excel..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                className="w-full p-3 font-mono text-xs border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={handlePasteSubmit}
                  disabled={!rawText.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-40 cursor-pointer shadow-xs"
                >
                  Analyze &amp; Compare Records
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Parse Preview & Deduplication Review */}
      {parseResult && dedupPreview && (
        <div className="space-y-5">
          {/* Deduplication Summary KPI Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded uppercase ${
                    fileType === 'excel' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-800'
                  }`}>
                    {fileType === 'excel' ? 'Excel File' : fileType.toUpperCase()}
                  </span>
                  <span className="text-base font-bold text-slate-900 font-mono">{fileName || 'Uploaded Report'}</span>
                  {dedupPreview.dateRange && (
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-mono">
                      {dedupPreview.dateRange.start} ➔ {dedupPreview.dateRange.end}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Gross Sales in File: <strong className="text-slate-900 font-mono">{formatSAR(dedupPreview.totalSalesPreview)}</strong> ·
                  Settlement Amount: <strong className="text-slate-900 font-mono">{formatSAR(dedupPreview.totalSettlementPreview)}</strong>
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setShowMappingAdjust((prev) => !prev)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  {showMappingAdjust ? 'Hide Column Mapping' : 'Review Column Mapping'}
                </button>

                <button
                  onClick={handleCancel}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  onClick={handleCommit}
                  className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <span>✓</span>
                  <span>
                    {dedupPreview.newTransactions.length > 0
                      ? `Import ${dedupPreview.newTransactions.length} New Transactions`
                      : 'File Processed (0 New Transactions)'}
                  </span>
                </button>
              </div>
            </div>

            {/* 4 Cards Pre-Commit Comparison Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2">
              {/* 1. Total Rows in File */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[11px] font-medium text-slate-500 block">Total Uploaded Rows</span>
                <span className="text-xl font-bold font-mono text-slate-900 mt-0.5 block">
                  {dedupPreview.totalRows}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Detected in uploaded file</span>
              </div>

              {/* 2. New Transactions to Add */}
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-emerald-800">New Transactions</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 bg-emerald-200 text-emerald-900 rounded font-mono">
                    Will Add
                  </span>
                </div>
                <span className="text-xl font-bold font-mono text-emerald-800 mt-0.5 block">
                  +{dedupPreview.newTransactions.length}
                </span>
                <span className="text-[10px] text-emerald-700 mt-0.5 block">Unique new records for database</span>
              </div>

              {/* 3. Duplicate Transactions Skipped */}
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-amber-900">Duplicate Transactions</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 bg-amber-200 text-amber-950 rounded font-mono">
                    Will Skip
                  </span>
                </div>
                <span className="text-xl font-bold font-mono text-amber-900 mt-0.5 block">
                  {dedupPreview.duplicateTransactions.length}
                </span>
                <span className="text-[10px] text-amber-800 mt-0.5 block">Already present in database</span>
              </div>

              {/* 4. Total DB Count After Import */}
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-sky-900">Total Unique After Sync</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 bg-sky-200 text-sky-950 rounded font-mono">
                    DB State
                  </span>
                </div>
                <span className="text-xl font-bold font-mono text-sky-900 mt-0.5 block">
                  {dedupPreview.projectedDbCount}
                </span>
                <span className="text-[10px] text-sky-800 mt-0.5 block">
                  Current: {dedupPreview.currentDbCount} ➔ New: {dedupPreview.projectedDbCount}
                </span>
              </div>
            </div>

            {/* Zero Duplicates Reassurance Banner */}
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-emerald-700 font-bold text-sm">🛡️</span>
                <span>
                  <strong>Database Integrity Guarantee:</strong> Existing transactions aur unke purchase prices bilkul safe rahenge. Sirf genuinely new transactions add hongi.
                </span>
              </div>
              {dedupPreview.newTransactions.length === 0 && (
                <span className="text-xs font-semibold px-2.5 py-1 bg-amber-100 text-amber-900 rounded-lg whitespace-nowrap">
                  All transactions already up to date!
                </span>
              )}
            </div>

            {/* Multi-Sheet Selector for Excel workbooks */}
            {excelInfo && excelInfo.sheetNames.length > 1 && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Select Sheet:</span>
                {excelInfo.sheetNames.map((sheet) => (
                  <button
                    key={sheet}
                    onClick={() => handleSheetChange(sheet)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      selectedSheet === sheet
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {sheet} {selectedSheet === sheet && '✓'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* New SKUs Notice */}
          {dedupPreview.newSkus.length > 0 && (
            <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-4 text-xs text-amber-900">
              <span className="font-semibold block mb-0.5">
                {dedupPreview.newSkus.length} New SKUs detected in uploaded file:
              </span>
              <span className="font-mono text-amber-800">{dedupPreview.newSkus.slice(0, 8).join(', ')}</span>
              {dedupPreview.newSkus.length > 8 && <span> and {dedupPreview.newSkus.length - 8} more</span>}
              <span className="block text-slate-500 mt-1">
                Ye SKUs automatic aapke Product Costs catalog mein register ho jayenge taake aap inke purchase prices enter kar sakein.
              </span>
            </div>
          )}

          {/* Invalid Rows Warning */}
          {parseResult.invalidRows.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-900">
              <span className="font-semibold block mb-1">
                {parseResult.invalidRows.length} Rows skipped due to invalid date formatting:
              </span>
              <ul className="list-disc pl-5 space-y-0.5 text-rose-800">
                {parseResult.invalidRows.slice(0, 3).map((r, i) => (
                  <li key={i}>
                    Row {r.rowNumber}: {r.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Optional Column Mapping Drawer */}
          {showMappingAdjust && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Amazon CSV Column Mapping
              </h4>
              <p className="text-xs text-slate-500">
                Verify or adjust which CSV column maps to each Amazon finance field.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                {(
                  [
                    ['dateTime', 'Date / Time', true],
                    ['transactionId', 'Transaction ID / Reference', false],
                    ['orderId', 'Order ID', true],
                    ['type', 'Transaction Type', true],
                    ['sku', 'Product SKU', true],
                    ['description', 'Product Title', false],
                    ['quantity', 'Quantity', false],
                    ['productSales', 'Product Sales', true],
                    ['sellingFees', 'Selling / Referral Fees', true],
                    ['fbaFees', 'FBA Fulfillment Fees', false],
                    ['promotionalRebates', 'Promotional Rebates', false],
                    ['totalSettlement', 'Net Total Settlement', true],
                  ] as [keyof ColumnMapping, string, boolean][]
                ).map(([key, label, isRequired]) => (
                  <div key={key}>
                    <label className="text-slate-600 block mb-1 font-medium">
                      {label} {isRequired && <span className="text-rose-500">*</span>}
                    </label>
                    <select
                      value={customMapping[key] || ''}
                      onChange={(e) => handleMappingFieldChange(key, e.target.value)}
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900"
                    >
                      <option value="">-- None / Default --</option>
                      {parseResult.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Preview Table with Filter Pills */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Transaction Records Preview
                </h3>
                <span className="text-xs text-slate-500">
                  (Showing {Math.min(visiblePreviewRows.length, 12)} of {visiblePreviewRows.length})
                </span>
              </div>

              {/* View filter pills */}
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    previewFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Rows ({dedupPreview.totalRows})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('new')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                    previewFilter === 'new'
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-emerald-800'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  <span>New ({dedupPreview.newTransactions.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('duplicate')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1 ${
                    previewFilter === 'duplicate'
                      ? 'bg-white text-amber-900 shadow-xs'
                      : 'text-slate-600 hover:text-amber-900'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                  <span>Duplicates ({dedupPreview.duplicateTransactions.length})</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Order / Txn ID</th>
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Product Sales</th>
                    <th className="py-2.5 px-3 text-right">Settlement</th>
                    <th className="py-2.5 px-3 text-right">Action Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {visiblePreviewRows.slice(0, 12).map((t, idx) => {
                    const isDupe = isRowDuplicate(t);
                    return (
                      <tr key={idx} className={isDupe ? 'bg-amber-50/30 hover:bg-amber-50/60' : 'hover:bg-slate-50/80'}>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {isDupe ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-900 border border-amber-200 font-sans">
                              <span>🟡</span>
                              <span>DUPLICATE</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-900 border border-emerald-200 font-sans">
                              <span>🟢</span>
                              <span>NEW</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {t.dateTime.slice(0, 10)}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{t.type}</td>
                        <td className="py-2 px-3 text-slate-900 font-medium">
                          {t.transactionId || t.orderId || '-'}
                        </td>
                        <td className="py-2 px-3 text-slate-800">{t.sku || '-'}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{t.quantity}</td>
                        <td className="py-2 px-3 text-right tabular-nums font-medium text-slate-900">
                          {formatSAR(t.productSales)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-900">
                          {formatSAR(t.totalSettlement)}
                        </td>
                        <td className="py-2 px-3 text-right font-sans text-[11px]">
                          {isDupe ? (
                            <span className="text-amber-800 font-medium">Skip (Exists in DB)</span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">Insert into DB</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600">
                {dedupPreview.newTransactions.length > 0 ? (
                  <>
                    Ready to add <strong className="text-emerald-800">{dedupPreview.newTransactions.length} new transactions</strong>.{' '}
                    {dedupPreview.duplicateTransactions.length} existing transactions will be automatically skipped.
                  </>
                ) : (
                  <>
                    All <strong className="text-slate-900">{dedupPreview.totalRows} transactions</strong> in this file already exist in your database. Zero duplicates will be added.
                  </>
                )}
              </span>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleCancel}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCommit}
                  className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs cursor-pointer"
                >
                  {dedupPreview.newTransactions.length > 0
                    ? `Confirm & Import ${dedupPreview.newTransactions.length} New Transactions`
                    : 'Acknowledge & Sync'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
