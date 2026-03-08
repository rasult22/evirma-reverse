/**
 * SheetJS (XLSX) spreadsheet library wrapper.
 * Deobfuscated from 2uAT3mg1.js
 *
 * This file is a bundled copy of the SheetJS Community Edition (version 0.18.5),
 * which provides reading and writing of Excel (.xlsx, .xls), CSV, ODS, and
 * other spreadsheet formats.
 *
 * The original minified code is ~425KB and contains the full SheetJS library.
 * Rather than deobfuscating the entire library (which is third-party code),
 * we re-export the relevant API surface that the extension uses.
 *
 * Original exports from 2uAT3mg1.js:
 *   - `es` as `r` — likely the internal read function
 *   - `yg` as `u` — the `XLSX.utils` object (sheet utilities)
 *   - `pg` as `w` — the `XLSX.write` / `XLSX.writeFile` function
 *
 * In production, this should be replaced with a proper `import * as XLSX from 'xlsx'`
 * dependency from npm.
 */

// ---------------------------------------------------------------------------
// Type definitions for the SheetJS API surface used by the extension
// ---------------------------------------------------------------------------

export interface CellAddress {
  r: number;
  c: number;
}

export interface CellRange {
  s: CellAddress;
  e: CellAddress;
}

export interface CellObject {
  t: string;  // cell type: b (boolean), n (number), s (string), d (date), z (stub)
  v?: any;    // raw value
  w?: string; // formatted text
  f?: string; // formula
  F?: string; // array formula range
  D?: boolean;
  h?: string; // HTML
  r?: any;    // rich text
  z?: string; // number format
  l?: { Target: string; Tooltip?: string }; // hyperlink
  c?: any[];  // comments
  s?: any;    // style
}

export interface WorkSheet {
  [cell: string]: CellObject | any;
  '!ref'?: string;
  '!merges'?: CellRange[];
  '!cols'?: any[];
  '!rows'?: any[];
  '!autofilter'?: { ref: string };
}

export interface WorkBook {
  SheetNames: string[];
  Sheets: Record<string, WorkSheet>;
  Workbook?: any;
}

export interface WritingOptions {
  type?: 'base64' | 'binary' | 'buffer' | 'file' | 'array' | 'string';
  bookType?: string;
  bookSST?: boolean;
  sheet?: string;
  compression?: boolean;
  Props?: any;
  cellDates?: boolean;
  [key: string]: any;
}

export interface ParsingOptions {
  type?: 'base64' | 'binary' | 'buffer' | 'file' | 'array' | 'string';
  raw?: boolean;
  cellDates?: boolean;
  cellNF?: boolean;
  cellStyles?: boolean;
  cellHTML?: boolean;
  cellText?: boolean;
  sheetRows?: number;
  sheetStubs?: boolean;
  sheets?: string | string[] | number;
  WTF?: boolean;
  dense?: boolean;
  dateNF?: string;
  [key: string]: any;
}

export interface Sheet2JSONOptions {
  header?: number | string | string[];
  range?: string | number | CellRange;
  blankrows?: boolean;
  defval?: any;
  raw?: boolean;
  dateNF?: string;
  skipHidden?: boolean;
  UTC?: boolean;
}

export interface JSON2SheetOptions {
  header?: string[];
  dateNF?: string;
  cellDates?: boolean;
  skipHeader?: boolean;
  origin?: string | CellAddress;
}

// ---------------------------------------------------------------------------
// SheetJS Utils interface
// ---------------------------------------------------------------------------

export interface XLSXUtils {
  encode_col: (col: number) => string;
  encode_row: (row: number) => string;
  encode_cell: (cell: CellAddress) => string;
  encode_range: (range: CellRange | string) => string;
  decode_col: (col: string) => number;
  decode_row: (row: string) => number;
  split_cell: (cell: string) => [string, string];
  decode_cell: (cell: string) => CellAddress;
  decode_range: (range: string) => CellRange;
  format_cell: (cell: CellObject, v?: any, opts?: any) => string;
  sheet_add_aoa: (ws: WorkSheet, data: any[][], opts?: any) => WorkSheet;
  sheet_add_json: (ws: WorkSheet, data: any[], opts?: JSON2SheetOptions) => WorkSheet;
  sheet_add_dom: (ws: WorkSheet, table: HTMLElement, opts?: any) => WorkSheet;
  aoa_to_sheet: (data: any[][], opts?: any) => WorkSheet;
  json_to_sheet: (data: any[], opts?: JSON2SheetOptions) => WorkSheet;
  table_to_sheet: (table: HTMLElement, opts?: any) => WorkSheet;
  table_to_book: (table: HTMLElement, opts?: any) => WorkBook;
  sheet_to_csv: (ws: WorkSheet, opts?: any) => string;
  sheet_to_txt: (ws: WorkSheet, opts?: any) => string;
  sheet_to_json: <T = any>(ws: WorkSheet, opts?: Sheet2JSONOptions) => T[];
  sheet_to_html: (ws: WorkSheet, opts?: any) => string;
  sheet_to_formulae: (ws: WorkSheet) => string[];
  sheet_to_row_object_array: <T = any>(ws: WorkSheet, opts?: Sheet2JSONOptions) => T[];
  sheet_get_cell: (ws: WorkSheet, row: number, col: number) => CellObject;
  book_new: () => WorkBook;
  book_append_sheet: (wb: WorkBook, ws: WorkSheet, name?: string, roll?: boolean) => string;
  book_set_sheet_visibility: (wb: WorkBook, sheet: string | number, visibility: number) => void;
  cell_set_number_format: (cell: CellObject, fmt: string) => CellObject;
  cell_set_hyperlink: (cell: CellObject, target?: string, tooltip?: string) => CellObject;
  cell_set_internal_link: (cell: CellObject, target: string, tooltip?: string) => CellObject;
  cell_add_comment: (cell: CellObject, text: string, author?: string) => void;
  sheet_set_array_formula: (
    ws: WorkSheet,
    range: string | CellRange,
    formula: string,
    dynamic?: boolean
  ) => WorkSheet;
  consts: {
    SHEET_VISIBLE: 0;
    SHEET_HIDDEN: 1;
    SHEET_VERY_HIDDEN: 2;
  };
}

// ---------------------------------------------------------------------------
// Re-export placeholder
// ---------------------------------------------------------------------------

/**
 * In production, replace this with:
 *   import * as XLSX from 'xlsx';
 *   export const xlsxRead = XLSX.read;
 *   export const xlsxUtils = XLSX.utils;
 *   export const xlsxWrite = XLSX.write;
 *
 * The original bundle exports:
 *   - `r` (read) — reads a spreadsheet from binary/base64/buffer
 *   - `u` (utils) — the full XLSX.utils object
 *   - `w` (write) — writes a workbook to binary/base64/buffer
 */

// These would be initialized from the bundled SheetJS code.
// For now, we declare them as typed placeholders.
export let xlsxRead: (data: any, opts?: ParsingOptions) => WorkBook;
export let xlsxUtils: XLSXUtils;
export let xlsxWrite: (wb: WorkBook, opts?: WritingOptions) => any;

/**
 * Initialize the SheetJS exports. Called once during module load in the
 * original bundle. In a proper build, this is unnecessary — just import XLSX.
 */
export function initializeSheetJS(
  read: typeof xlsxRead,
  utils: typeof xlsxUtils,
  write: typeof xlsxWrite
): void {
  xlsxRead = read;
  xlsxUtils = utils;
  xlsxWrite = write;
}
