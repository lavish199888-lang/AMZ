import * as XLSX from 'xlsx';

export interface ExcelWorkbookInfo {
  sheetNames: string[];
  defaultSheetName: string;
  getSheetCsv: (sheetName: string) => string;
}

/**
 * Parses an Excel ArrayBuffer into workbook info and provides CSV conversion for each sheet.
 */
export function readExcelFile(arrayBuffer: ArrayBuffer): ExcelWorkbookInfo {
  const workbook = XLSX.read(arrayBuffer, {
    type: 'array',
    cellDates: true,
  });

  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('The uploaded Excel workbook contains no sheets.');
  }

  // Heuristic: Find the best default sheet
  // If a sheet contains "transaction", "order", "report", or "settlement", prioritize it.
  let defaultSheetName = sheetNames[0];
  const priorityTerms = ['transaction', 'order', 'report', 'settlement', 'sale'];
  for (const name of sheetNames) {
    const lower = name.toLowerCase();
    if (priorityTerms.some((t) => lower.includes(t))) {
      defaultSheetName = name;
      break;
    }
  }

  // Helper to extract CSV string from a sheet
  const getSheetCsv = (sheetName: string): string => {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) {
      throw new Error(`Sheet "${sheetName}" not found in workbook.`);
    }

    // Convert sheet to CSV using comma separator and standardized date format
    return XLSX.utils.sheet_to_csv(worksheet, {
      FS: ',',
      blankrows: false,
      dateNF: 'yyyy-mm-dd hh:mm:ss',
    });
  };

  return {
    sheetNames,
    defaultSheetName,
    getSheetCsv,
  };
}

/**
 * Generates an Excel (.xlsx) file Blob containing sample Amazon.sa transaction data.
 */
export function generateSampleExcelBlob(): Blob {
  const headers = [
    'Date/Time',
    'Settlement ID',
    'Type',
    'Order ID',
    'SKU',
    'Description',
    'Quantity',
    'Marketplace',
    'Fulfillment',
    'Order City',
    'Order State',
    'Product Sales',
    'Shipping Credits',
    'Selling Fees',
    'FBA Fees',
    'Other Transaction Fees',
    'Total',
  ];

  const sampleRows = [
    [
      '2025-01-15 10:30:00',
      'SET-901823',
      'Order',
      '403-1289345-7890123',
      'SA-OUD-ROSE-50ML',
      'Arabian Oud & Rose Perfume 50ml EDP',
      1,
      'amazon.sa',
      'Amazon',
      'Riyadh',
      'Riyadh Region',
      189.0,
      0.0,
      -28.35,
      -14.5,
      0.0,
      146.15,
    ],
    [
      '2025-01-15 14:12:00',
      'SET-901823',
      'Order',
      '403-9988776-1122334',
      'SA-MUSK-PURE-100ML',
      'Pure White Musk Concentrated Oil 100ml',
      2,
      'amazon.sa',
      'Amazon',
      'Jeddah',
      'Makkah Region',
      298.0,
      0.0,
      -44.7,
      -22.0,
      0.0,
      231.3,
    ],
    [
      '2025-01-16 09:45:00',
      'SET-901823',
      'Refund',
      '403-8822114-6655443',
      'SA-AMBER-GOLD-30ML',
      'Royal Amber Gold Unisex Cologne',
      -1,
      'amazon.sa',
      'Amazon',
      'Dammam',
      'Eastern Province',
      -120.0,
      0.0,
      18.0,
      0.0,
      -3.0,
      -105.0,
    ],
    [
      '2025-01-16 18:20:00',
      'SET-901823',
      'Service Fee',
      '',
      '',
      'FBA Monthly Inbound Placement Fee',
      0,
      'amazon.sa',
      'Amazon',
      '',
      '',
      0.0,
      0.0,
      0.0,
      0.0,
      -45.0,
      -45.0,
    ],
  ];

  const wsData = [headers, ...sampleRows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Amazon Transactions');

  const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([excelBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
