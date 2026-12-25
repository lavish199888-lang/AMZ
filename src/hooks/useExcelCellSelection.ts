import { useState, useCallback, useEffect, useRef, useMemo } from 'react';

export interface CellData {
  rowIdx: number;
  colIdx: number;
  rawValue?: any;
  textValue: string;
}

export interface ExcelSelectionStats {
  count: number;
  numericalCount: number;
  sum: number;
  average: number;
  min: number | null;
  max: number | null;
  hasSelection: boolean;
}

/**
 * Robustly parses a cell's value into a numeric value if possible.
 * Excludes empty strings, '-', 'N/A', pure text (SKUs, titles, status),
 * Amazon Order IDs (e.g. 123-4567890-1234567), and date strings.
 * Correctly parses decimal numbers, negative numbers (-SAR 15.00, (15.00)),
 * percentages (15.5%), and currency amounts (SAR 1,234.56).
 */
export function parseCellNumericValue(val: any, text: string): { isNumeric: boolean; num: number } {
  // 1. If explicit number passed in rawValue
  if (typeof val === 'number') {
    if (!isNaN(val) && isFinite(val)) {
      return { isNumeric: true, num: val };
    }
    return { isNumeric: false, num: 0 };
  }

  // 2. Parse from text
  const rawStr = (typeof val === 'string' && val.trim() ? val : text || '').trim();
  if (!rawStr) return { isNumeric: false, num: 0 };

  // Explicit non-numeric placeholders
  if (
    rawStr === '-' ||
    rawStr === '—' ||
    rawStr === 'N/A' ||
    rawStr === 'null' ||
    rawStr === 'undefined' ||
    rawStr.toLowerCase() === 'missing cost' ||
    rawStr.toLowerCase() === 'needs cost' ||
    rawStr.toLowerCase() === 'set cost'
  ) {
    return { isNumeric: false, num: 0 };
  }

  // Amazon Order ID pattern (e.g. 123-4567890-1234567) is an identifier, not a numeric calculation
  if (/^\d{3}-\d{7}-\d{7}$/.test(rawStr)) {
    return { isNumeric: false, num: 0 };
  }

  // Date formats (e.g. 2026-10-25 or 10/25/2026 or Oct 25, 26) are not numeric calculations
  if (/^\d{4}-\d{2}-\d{2}/.test(rawStr) || /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(rawStr)) {
    return { isNumeric: false, num: 0 };
  }

  // Strip currency prefixes and suffixes
  const textWithoutCurrency = rawStr.replace(/SAR|sar|ر.س/g, '').trim();

  // If text contains alphabetic characters (other than currency), it is pure text (e.g. SKU, Title, Status)
  if (/[a-zA-Z]/.test(textWithoutCurrency)) {
    return { isNumeric: false, num: 0 };
  }

  // Validate numeric structure (allowing optional leading/trailing parenthesis for negative, minus, commas, decimal, and optional %)
  const validNumFormat = /^[-+]?\(?[-+]?[0-9,]+(\.[0-9]+)?\)?%?$/;
  if (!validNumFormat.test(textWithoutCurrency)) {
    return { isNumeric: false, num: 0 };
  }

  // Check negative sign
  const isNegative =
    rawStr.includes('-') ||
    (rawStr.startsWith('(') && rawStr.endsWith(')'));

  // Strip all non-digit and non-decimal characters
  const cleanNum = textWithoutCurrency.replace(/[^0-9.]/g, '');
  if (!cleanNum || cleanNum === '.') {
    return { isNumeric: false, num: 0 };
  }

  const parsed = parseFloat(cleanNum);
  if (isNaN(parsed) || !isFinite(parsed)) {
    return { isNumeric: false, num: 0 };
  }

  return { isNumeric: true, num: isNegative ? -parsed : parsed };
}

export function isCellNonEmpty(val: any, text: string): boolean {
  if (val !== null && val !== undefined && val !== '') {
    if (typeof val === 'number') return true;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return (
        trimmed !== '' &&
        trimmed !== '-' &&
        trimmed !== '—' &&
        trimmed !== 'N/A' &&
        trimmed !== 'null' &&
        trimmed !== 'undefined'
      );
    }
    return true;
  }
  const trimmedText = (text || '').trim();
  return (
    trimmedText !== '' &&
    trimmedText !== '-' &&
    trimmedText !== '—' &&
    trimmedText !== 'N/A' &&
    trimmedText !== 'null' &&
    trimmedText !== 'undefined'
  );
}

export function useExcelCellSelection() {
  const [selectedCellKeys, setSelectedCellKeys] = useState<Set<string>>(new Set());
  const cellRegistry = useRef<Map<string, CellData>>(new Map());
  const isDraggingRef = useRef<boolean>(false);
  const anchorCellRef = useRef<{ rowIdx: number; colIdx: number } | null>(null);
  const leadCellRef = useRef<{ rowIdx: number; colIdx: number } | null>(null);

  // Helper to register single cell data
  const registerCell = useCallback((rowIdx: number, colIdx: number, rawValue: any, textValue: string) => {
    const key = `${rowIdx}:${colIdx}`;
    cellRegistry.current.set(key, { rowIdx, colIdx, rawValue, textValue: String(textValue ?? '') });
  }, []);

  // Helper to register a whole grid of cells
  const registerGrid = useCallback(
    (cells: Array<{ rowIdx: number; colIdx: number; rawValue?: any; textValue: string }>) => {
      for (const cell of cells) {
        const key = `${cell.rowIdx}:${cell.colIdx}`;
        cellRegistry.current.set(key, {
          rowIdx: cell.rowIdx,
          colIdx: cell.colIdx,
          rawValue: cell.rawValue,
          textValue: String(cell.textValue ?? ''),
        });
      }
    },
    []
  );

  const clearRegistry = useCallback(() => {
    cellRegistry.current.clear();
  }, []);

  // Compute rectangular bounding box range between two coordinates
  const selectRange = useCallback((r1: number, c1: number, r2: number, c2: number, isToggle = false) => {
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    const minC = Math.min(c1, c2);
    const maxC = Math.max(c1, c2);

    // Get valid columns from registry if available
    const registeredCols = Array.from(new Set(Array.from(cellRegistry.current.values()).map((d) => d.colIdx)));
    const validCols = registeredCols.length > 0 ? registeredCols : null;

    setSelectedCellKeys((prev) => {
      const next = isToggle ? new Set(prev) : new Set<string>();
      for (let r = minR; r <= maxR; r++) {
        if (validCols) {
          for (const c of validCols) {
            if (c >= minC && c <= maxC) {
              next.add(`${r}:${c}`);
            }
          }
        } else {
          for (let c = minC; c <= maxC; c++) {
            next.add(`${r}:${c}`);
          }
        }
      }
      return next;
    });
  }, []);

  // Handle MouseDown on cell
  const handleCellMouseDown = useCallback(
    (rowIdx: number, colIdx: number, rawValue: any, textValue: string, e: React.MouseEvent) => {
      // If clicking interactive buttons, links, or inputs, do not hijack
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'BUTTON' ||
        target.tagName === 'A' ||
        target.closest('button') ||
        target.closest('input') ||
        target.closest('select')
      ) {
        return;
      }

      // Register this cell
      registerCell(rowIdx, colIdx, rawValue, textValue);
      const key = `${rowIdx}:${colIdx}`;

      if (e.shiftKey && anchorCellRef.current) {
        // Shift + Click: Select rectangular range from anchor to this cell
        leadCellRef.current = { rowIdx, colIdx };
        selectRange(anchorCellRef.current.rowIdx, anchorCellRef.current.colIdx, rowIdx, colIdx);
      } else if (e.ctrlKey || e.metaKey) {
        // Ctrl/Cmd + Click: Toggle individual cell
        anchorCellRef.current = { rowIdx, colIdx };
        leadCellRef.current = { rowIdx, colIdx };
        isDraggingRef.current = true;
        setSelectedCellKeys((prev) => {
          const next = new Set(prev);
          if (next.has(key)) {
            next.delete(key);
          } else {
            next.add(key);
          }
          return next;
        });
      } else {
        // Standard Click & Drag Start: Clear previous selection and start new range
        anchorCellRef.current = { rowIdx, colIdx };
        leadCellRef.current = { rowIdx, colIdx };
        isDraggingRef.current = true;
        setSelectedCellKeys(new Set([key]));
      }
    },
    [registerCell, selectRange]
  );

  // Handle MouseEnter on cell while dragging
  const handleCellMouseEnter = useCallback(
    (rowIdx: number, colIdx: number, rawValue: any, textValue: string) => {
      registerCell(rowIdx, colIdx, rawValue, textValue);
      if (isDraggingRef.current && anchorCellRef.current) {
        leadCellRef.current = { rowIdx, colIdx };
        selectRange(anchorCellRef.current.rowIdx, anchorCellRef.current.colIdx, rowIdx, colIdx);
      }
    },
    [registerCell, selectRange]
  );

  // Excel-Style Keyboard Navigation & Range Selection
  useEffect(() => {
    const handleMouseUp = () => {
      isDraggingRef.current = false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. Escape key clears selection
      if (e.key === 'Escape') {
        setSelectedCellKeys(new Set());
        anchorCellRef.current = null;
        leadCellRef.current = null;
        return;
      }

      // 2. Only handle Arrow keys
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        return;
      }

      // 3. Do not interfere with text inputs, search fields, dropdowns, or contenteditable elements
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName ? target.tagName.toLowerCase() : '';
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target.isContentEditable ||
          target.closest('input, textarea, select, [contenteditable="true"]')
        ) {
          return;
        }
      }

      // 4. If no cell is selected, let default browser scrolling behave normally
      if (!anchorCellRef.current || !leadCellRef.current || selectedCellKeys.size === 0) {
        return;
      }

      // 5. Gather all registered cell coordinates to know bounds and valid column list
      const allCells = Array.from(cellRegistry.current.values());
      if (allCells.length === 0) return;

      const validRows = Array.from(new Set(allCells.map((c) => c.rowIdx))).sort((a, b) => a - b);
      const validCols = Array.from(new Set(allCells.map((c) => c.colIdx))).sort((a, b) => a - b);

      if (validRows.length === 0 || validCols.length === 0) return;

      const minRow = validRows[0];
      const maxRow = validRows[validRows.length - 1];

      // Prevent arrow keys from scrolling the webpage during cell navigation
      e.preventDefault();

      if (e.shiftKey) {
        // ==========================================
        // SHIFT + ARROW: Extend Range from Anchor
        // ==========================================
        const currentLead = leadCellRef.current;
        let nextLeadRow = currentLead.rowIdx;
        let nextLeadCol = currentLead.colIdx;

        if (e.key === 'ArrowDown') {
          nextLeadRow = Math.min(maxRow, currentLead.rowIdx + 1);
        } else if (e.key === 'ArrowUp') {
          nextLeadRow = Math.max(minRow, currentLead.rowIdx - 1);
        } else if (e.key === 'ArrowRight') {
          const idx = validCols.indexOf(currentLead.colIdx);
          if (idx !== -1 && idx < validCols.length - 1) {
            nextLeadCol = validCols[idx + 1];
          }
        } else if (e.key === 'ArrowLeft') {
          const idx = validCols.indexOf(currentLead.colIdx);
          if (idx > 0) {
            nextLeadCol = validCols[idx - 1];
          }
        }

        // Anchor cell stays fixed, only lead moves!
        leadCellRef.current = { rowIdx: nextLeadRow, colIdx: nextLeadCol };

        const anchor = anchorCellRef.current;
        const minR = Math.min(anchor.rowIdx, nextLeadRow);
        const maxR = Math.max(anchor.rowIdx, nextLeadRow);
        const minC = Math.min(anchor.colIdx, nextLeadCol);
        const maxC = Math.max(anchor.colIdx, nextLeadCol);

        const nextSet = new Set<string>();
        for (let r = minR; r <= maxR; r++) {
          for (const c of validCols) {
            if (c >= minC && c <= maxC) {
              nextSet.add(`${r}:${c}`);
            }
          }
        }

        setSelectedCellKeys(nextSet);

        // Ensure newly focused cell scrolls smoothly into view if needed
        const cellEl = document.querySelector(`[data-excel-cell="${nextLeadRow}:${nextLeadCol}"]`);
        if (cellEl && typeof cellEl.scrollIntoView === 'function') {
          cellEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      } else {
        // ==========================================
        // ARROW WITHOUT SHIFT: Move Active Cell
        // ==========================================
        const currentLead = leadCellRef.current;
        let nextRow = currentLead.rowIdx;
        let nextCol = currentLead.colIdx;

        if (e.key === 'ArrowDown') {
          nextRow = Math.min(maxRow, currentLead.rowIdx + 1);
        } else if (e.key === 'ArrowUp') {
          nextRow = Math.max(minRow, currentLead.rowIdx - 1);
        } else if (e.key === 'ArrowRight') {
          const idx = validCols.indexOf(currentLead.colIdx);
          if (idx !== -1 && idx < validCols.length - 1) {
            nextCol = validCols[idx + 1];
          }
        } else if (e.key === 'ArrowLeft') {
          const idx = validCols.indexOf(currentLead.colIdx);
          if (idx > 0) {
            nextCol = validCols[idx - 1];
          }
        }

        // Both anchor and lead move together to the new single cell
        anchorCellRef.current = { rowIdx: nextRow, colIdx: nextCol };
        leadCellRef.current = { rowIdx: nextRow, colIdx: nextCol };
        setSelectedCellKeys(new Set([`${nextRow}:${nextCol}`]));

        // Ensure cell scrolls into view if needed
        const cellEl = document.querySelector(`[data-excel-cell="${nextRow}:${nextCol}"]`);
        if (cellEl && typeof cellEl.scrollIntoView === 'function') {
          cellEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
    };

    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedCellKeys]);

  const clearSelection = useCallback(() => {
    setSelectedCellKeys(new Set());
    anchorCellRef.current = null;
    leadCellRef.current = null;
  }, []);

  const isCellSelected = useCallback(
    (rowIdx: number, colIdx: number) => {
      return selectedCellKeys.has(`${rowIdx}:${colIdx}`);
    },
    [selectedCellKeys]
  );

  const isCellLead = useCallback((rowIdx: number, colIdx: number) => {
    return leadCellRef.current?.rowIdx === rowIdx && leadCellRef.current?.colIdx === colIdx;
  }, []);

  const isCellAnchor = useCallback((rowIdx: number, colIdx: number) => {
    return anchorCellRef.current?.rowIdx === rowIdx && anchorCellRef.current?.colIdx === colIdx;
  }, []);

  // Compute Excel statistics from selected cells
  const stats = useMemo<ExcelSelectionStats>(() => {
    if (selectedCellKeys.size === 0) {
      return {
        count: 0,
        numericalCount: 0,
        sum: 0,
        average: 0,
        min: null,
        max: null,
        hasSelection: false,
      };
    }

    let count = 0;
    let numericalCount = 0;
    let sum = 0;
    let min: number | null = null;
    let max: number | null = null;

    for (const key of selectedCellKeys) {
      const data = cellRegistry.current.get(key);
      if (!data) continue;

      // Count all non-empty selected cells
      if (isCellNonEmpty(data.rawValue, data.textValue)) {
        count++;
      }

      // Check numeric
      const { isNumeric, num } = parseCellNumericValue(data.rawValue, data.textValue);
      if (isNumeric) {
        numericalCount++;
        sum += num;
        if (min === null || num < min) min = num;
        if (max === null || num > max) max = num;
      }
    }

    const average = numericalCount > 0 ? sum / numericalCount : 0;

    return {
      count,
      numericalCount,
      sum: Number(sum.toFixed(2)),
      average: Number(average.toFixed(2)),
      min: min !== null ? Number(min.toFixed(2)) : null,
      max: max !== null ? Number(max.toFixed(2)) : null,
      hasSelection: selectedCellKeys.size > 0,
    };
  }, [selectedCellKeys]);

  return {
    selectedCellKeys,
    isCellSelected,
    isCellLead,
    isCellAnchor,
    handleCellMouseDown,
    handleCellMouseEnter,
    clearSelection,
    clearRegistry,
    registerCell,
    registerGrid,
    stats,
  };
}
