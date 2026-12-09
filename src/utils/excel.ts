import writeXlsxFile, { type Row, type CellObject } from 'write-excel-file/browser';
import { readSheet } from 'read-excel-file/browser';

const FORMULA_INJECTION_REGEX = /^[=+\-@\t\r]/;

export function sanitizeSpreadsheetValue(value: unknown): string | number | boolean | Date | null {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;

  const str = String(value);
  if (FORMULA_INJECTION_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

function toCell(value: unknown, bold = false): CellObject {
  const safe = sanitizeSpreadsheetValue(value);
  if (safe === null || safe === undefined) {
    return { value: '', type: String };
  }
  if (typeof safe === 'number') {
    return { value: safe, type: Number, ...(bold ? { fontWeight: 'bold' as const } : {}) };
  }
  if (typeof safe === 'boolean') {
    return { value: safe, type: Boolean, ...(bold ? { fontWeight: 'bold' as const } : {}) };
  }
  if (safe instanceof Date) {
    return { value: safe, type: Date, ...(bold ? { fontWeight: 'bold' as const } : {}) };
  }
  return { value: safe, type: String, ...(bold ? { fontWeight: 'bold' as const } : {}) };
}

export function buildRowsFromObjects(objects: Record<string, unknown>[]): {
  rows: Row[];
  headers: string[];
} {
  if (!objects || objects.length === 0) {
    return { rows: [], headers: [] };
  }
  const headerSet = new Set<string>();
  for (const obj of objects) {
    if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) {
        headerSet.add(k);
      }
    }
  }
  const headers = Array.from(headerSet);
  const rows: Row[] = [
    headers.map((h) => toCell(h, true)),
    ...objects.map((obj) => headers.map((h) => toCell(obj?.[h]))),
  ];
  return { rows, headers };
}

export async function exportObjectsToXlsx(
  objects: Record<string, unknown>[],
  sheetName: string,
  fileName: string,
  columnWidths?: number[]
): Promise<void> {
  const { rows, headers } = buildRowsFromObjects(objects);
  const safeName = sheetName.slice(0, 31) || 'Sheet1';
  const columns = headers.map((h, idx) => ({
    width: columnWidths?.[idx] ?? Math.max(14, Math.min(42, h.length + 6)),
  }));

  await writeXlsxFile(
    rows.length > 0 ? rows : [[]],
    {
      sheet: safeName,
      columns: columns.length > 0 ? columns : undefined,
      rightToLeft: true,
    },
    { worker: false }
  ).toFile(fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export interface WorkbookSheetInput {
  name: string;
  objects?: Record<string, unknown>[];
  aoa?: unknown[][];
}

export async function exportWorkbookSheetsToXlsx(
  sheets: WorkbookSheetInput[],
  fileName: string
): Promise<void> {
  const prepared = sheets.map((sheet) => {
    let dataRows: Row[] = [];
    let colCount = 0;

    if (sheet.objects && sheet.objects.length > 0) {
      const built = buildRowsFromObjects(sheet.objects);
      dataRows = built.rows;
      colCount = built.headers.length;
    } else if (sheet.aoa && sheet.aoa.length > 0) {
      dataRows = sheet.aoa.map((row, rowIdx) =>
        (Array.isArray(row) ? row : []).map((cell) => toCell(cell, rowIdx === 0))
      );
      colCount = Math.max(...sheet.aoa.map((r) => (Array.isArray(r) ? r.length : 0)), 0);
    }

    return {
      sheet: sheet.name.slice(0, 31) || 'Sheet1',
      data: dataRows.length > 0 ? dataRows : [[]],
      rightToLeft: true,
      columns: Array.from({ length: colCount }, () => ({ width: 20 })),
    };
  });

  await writeXlsxFile(prepared as any, { worker: false }).toFile(
    fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`
  );
}

function parseCsvText(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current);
      current = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
    } else if (ch === '\n') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export async function readSpreadsheetToObjects(file: File): Promise<Record<string, any>[]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
    throw new Error('فرمت قدیمی .xls پشتیبانی نمی‌شود؛ لطفاً فایل را با فرمت .xlsx یا .csv ذخیره کنید.');
  }

  let matrix: unknown[][];
  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    matrix = parseCsvText(text);
  } else {
    matrix = await readSheet(file);
  }

  if (!matrix || matrix.length < 2) {
    return [];
  }

  const headers = matrix[0].map((h, idx) => {
    const key = h === null || h === undefined ? '' : String(h).trim();
    return key || `column_${idx + 1}`;
  });

  const objects: Record<string, any>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!rawRow || rawRow.every((cell) => cell === null || cell === undefined || String(cell).trim() === '')) {
      continue;
    }
    const obj: Record<string, any> = {};
    for (let c = 0; c < headers.length; c++) {
      const val = rawRow[c];
      obj[headers[c]] = val === null || val === undefined ? '' : val;
    }
    objects.push(obj);
  }
  return objects;
}
