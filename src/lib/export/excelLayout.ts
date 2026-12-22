import ExcelJS from "exceljs";
import { getLogoBuffer, COMPANY_NAME, FOOTER_CREDIT_LINES } from "@/lib/brand";
import { statusTone, fmtDate, fmtMoney, fmtInt } from "./pdfLayout";
import { Buffer } from "node:buffer";

/**
 * Excel layout helper.
 *
 * Every report workbook is built with this so they all look the same and none
 * of them end up with cramped columns:
 *   - column widths come from the real content (header + every value) plus
 *     padding, never from a guess;
 *   - every cell is bordered, vertically centred and indented, numbers are
 *     right-aligned with a proper number format (they stay real numbers, so
 *     sorting / SUM / pivot tables work), dates are real dates;
 *   - the header row is frozen, filterable and repeats on every printed page.
 *
 * Money is shown without a currency symbol; headers carry "(Tk)".
 */

export type CellKind = "text" | "int" | "money" | "percent" | "date" | "status";
export type XValue = string | number | Date | null | undefined;

export interface XCol {
  header: string;
  kind: CellKind;
  align?: "left" | "center" | "right";
  /** Text longer than this (in Excel width units) wraps instead of widening the column. */
  maxWidth?: number;
  minWidth?: number;
}

const NAVY = "FF152257";
const BRAND = "FF215BE7";
const INK = "FF20222B";
const MUTED = "FF64708A";
const FAINT = "FF8992A3";
const LINE = "FFD5D9E2";
const ZEBRA = "FFF6F8FB";
const TOTAL = "FFE8EEFC";
const WHITE = "FFFFFFFF";
const TONE_ARGB = { good: "FF047857", bad: "FFB91C1C", warn: "FFB45309", brand: "FF215BE7", neutral: INK } as const;

const THIN = { style: "thin" as const, color: { argb: LINE } };
const MEDIUM_BRAND = { style: "medium" as const, color: { argb: BRAND } };

export const NUM_FMT = {
  money: "#,##0.00",
  int: "#,##0",
  percent: '0.0"%"',
  date: "dd mmm yyyy"
} as const;

const MIN_WIDTH: Record<CellKind, number> = { text: 12, int: 10, money: 14, percent: 12, date: 15, status: 15 };

/**
 * Approximate width of a string in Excel column units (one unit = width of "0"
 * in Calibri 11). Deliberately a little generous so text never touches the
 * next column; bold text is wider.
 */
export function textUnits(s: string, bold = false): number {
  let u = 0;
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (ch === " ") u += 0.6;
    else if (ch >= "0" && ch <= "9") u += 1.0;
    else if (ch >= "A" && ch <= "Z") u += 1.25;
    else if (ch >= "a" && ch <= "z") u += 1.0;
    else if (".,:;'|!iIl".includes(ch)) u += 0.6;
    else if (code > 0x7f) u += 1.6; // Bengali and other wide scripts
    else u += 1.15;
  }
  return bold ? u * 1.1 : u;
}

function displayText(kind: CellKind, v: XValue): string {
  if (v === null || v === undefined || v === "") return "";
  if (kind === "money") return fmtMoney(Number(v));
  if (kind === "int") return fmtInt(Number(v));
  if (kind === "percent") return `${Number(v).toFixed(1)}%`;
  if (kind === "date") return fmtDate(v instanceof Date ? v : new Date(String(v)));
  return String(v);
}

function defaultAlign(kind: CellKind): "left" | "center" | "right" {
  if (kind === "int" || kind === "money" || kind === "percent") return "right";
  if (kind === "date" || kind === "status") return "center";
  return "left";
}

export function colLetter(n: number): string {
  let s = "";
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

export class SheetBuilder {
  readonly ws: ExcelJS.Worksheet;
  private r = 1;
  private widths: number[];
  private titleNeed = 0;
  private filterUsed = false;
  private freezeRow = 0;
  private printTitleRow = 0;

  /** `span` = number of columns the widest block on this sheet uses. */
  constructor(private wb: ExcelJS.Workbook, name: string, private span: number, private landscape: boolean) {
    this.ws = wb.addWorksheet(name, { views: [{ showGridLines: false }] });
    this.widths = new Array<number>(span).fill(0);
  }

  private need(col: number, units: number): void {
    if (col >= 1 && col <= this.span) this.widths[col - 1] = Math.max(this.widths[col - 1], units);
  }

  private mergeAcross(row: number): void {
    if (this.span > 1) this.ws.mergeCells(row, 1, row, this.span);
  }

  /** Logo + company name, report title and subtitle. Call once, first. */
  header(title: string, subtitle?: string): void {
    const ws = this.ws;
    ws.getRow(1).height = 34;
    try {
  const logoBuffer = getLogoBuffer();

  const imageId = this.wb.addImage({
    buffer: Buffer.from(logoBuffer) as unknown as ExcelJS.Buffer,
    extension: "png",
  });

  ws.addImage(imageId, {
    tl: { col: 0.15, row: 0.08 },
    ext: { width: 30, height: 30 },
  });
} catch {
  // The logo is decoration — never let it stop a report from downloading.
}
    if (this.span > 2) ws.mergeCells(1, 2, 1, this.span);
    const company = ws.getCell(1, 2);
    company.value = COMPANY_NAME;
    company.font = { bold: true, size: 13, color: { argb: NAVY } };
    company.alignment = { vertical: "middle", horizontal: "left" };

    ws.getRow(2).height = 26;
    this.mergeAcross(2);
    const t = ws.getCell(2, 1);
    t.value = title;
    t.font = { bold: true, size: 16, color: { argb: NAVY } };
    t.alignment = { vertical: "middle", horizontal: "left" };
    this.titleNeed = Math.max(this.titleNeed, textUnits(title, true) * 1.5 + 2);

    ws.getRow(3).height = 18;
    if (subtitle) {
      this.mergeAcross(3);
      const s = ws.getCell(3, 1);
      s.value = subtitle;
      s.font = { size: 10, color: { argb: MUTED } };
      s.alignment = { vertical: "middle", horizontal: "left" };
      this.titleNeed = Math.max(this.titleNeed, textUnits(subtitle) * 0.95 + 2);
    }
    ws.getRow(4).height = 8;
    this.r = 5;
  }

  /** Bold heading with a rule under it, spanning the sheet. */
  section(text: string): void {
    const ws = this.ws;
    ws.getRow(this.r).height = 24;
    this.mergeAcross(this.r);
    for (let c = 1; c <= this.span; c++) ws.getCell(this.r, c).border = { bottom: MEDIUM_BRAND };
    const cell = ws.getCell(this.r, 1);
    cell.value = text;
    cell.font = { bold: true, size: 11.5, color: { argb: NAVY } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    this.titleNeed = Math.max(this.titleNeed, textUnits(text, true) * 1.15 + 2);
    this.r += 1;
    ws.getRow(this.r).height = 6;
    this.r += 1;
  }

  /** Two-column "label | value" block. */
  keyValues(items: { label: string; value: XValue; kind: CellKind }[]): void {
    const ws = this.ws;
    for (const it of items) {
      ws.getRow(this.r).height = 20;
      const label = ws.getCell(this.r, 1);
      label.value = it.label;
      label.font = { bold: true, color: { argb: INK } };
      label.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } };
      label.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      label.border = { top: THIN, left: THIN, bottom: THIN, right: THIN };
      this.need(1, textUnits(it.label, true) + 4);

      const align = it.kind === "status" || it.kind === "text" ? "right" : defaultAlign(it.kind);
      this.styledValue(this.r, 2, it.kind, it.value, { align, bold: true });
      this.need(2, textUnits(displayText(it.kind, it.value), true) + 4);
      this.r += 1;
    }
    this.r += 1;
  }

  /**
   * Bordered table. Returns nothing; the optional `total` row is bold on a tinted
   * background. `freeze` pins the header (and everything above it) while
   * scrolling and repeats it on every printed page — use it for the main,
   * long table of a sheet only.
   */
  table(columns: XCol[], rows: XValue[][], opts: { total?: XValue[]; filter?: boolean; freeze?: boolean; emptyText?: string } = {}): void {
    const ws = this.ws;
    const n = columns.length;

    // ---- column widths from the real content --------------------------------
    const wrap: boolean[] = [];
    for (let j = 0; j < n; j++) {
      const col = columns[j];
      let units = textUnits(col.header, true) + (opts.filter ? 3.2 : 0);
      for (const r of rows) units = Math.max(units, textUnits(displayText(col.kind, r[j])));
      if (opts.total) units = Math.max(units, textUnits(displayText(col.kind, opts.total[j]), true));
      let width = units + 4.5;
      width = Math.max(width, col.minWidth ?? MIN_WIDTH[col.kind]);
      const cap = col.maxWidth ?? (col.kind === "text" ? 46 : 60);
      wrap.push(width > cap);
      this.need(j + 1, Math.min(width, cap));
    }

    // ---- empty table ----------------------------------------------------------
    if (rows.length === 0 && !opts.total) {
      this.mergeAcross(this.r);
      const cell = ws.getCell(this.r, 1);
      cell.value = opts.emptyText ?? "No records for this period.";
      cell.font = { italic: true, color: { argb: MUTED } };
      cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(this.r).height = 22;
      this.r += 2;
      return;
    }

    // ---- header ---------------------------------------------------------------
    const headerRow = this.r;
    ws.getRow(headerRow).height = 30;
    for (let j = 0; j < n; j++) {
      const cell = ws.getCell(headerRow, j + 1);
      cell.value = columns[j].header;
      cell.font = { bold: true, color: { argb: WHITE } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
      cell.alignment = { vertical: "middle", horizontal: columns[j].kind === "text" ? "left" : "center", wrapText: true, indent: columns[j].kind === "text" ? 1 : 0 };
      cell.border = { top: THIN, left: THIN, bottom: THIN, right: THIN };
    }
    this.r += 1;

    // ---- body -----------------------------------------------------------------
    const anyWrap = wrap.some((w) => w);
    rows.forEach((row, i) => {
      if (!anyWrap) ws.getRow(this.r).height = 19;
      for (let j = 0; j < n; j++) {
        this.styledValue(this.r, j + 1, columns[j].kind, row[j], {
          align: columns[j].align ?? defaultAlign(columns[j].kind),
          wrap: wrap[j],
          fill: i % 2 === 1 ? ZEBRA : undefined
        });
      }
      this.r += 1;
    });

    // ---- total ----------------------------------------------------------------
    if (opts.total) {
      ws.getRow(this.r).height = 22;
      for (let j = 0; j < n; j++) {
        this.styledValue(this.r, j + 1, columns[j].kind, opts.total[j], {
          align: columns[j].align ?? defaultAlign(columns[j].kind),
          bold: true,
          fill: TOTAL,
          topRule: true,
          plainText: columns[j].kind === "status" || columns[j].kind === "date"
        });
      }
      this.r += 1;
    }

    if (opts.filter && !this.filterUsed) {
      ws.autoFilter = `A${headerRow}:${colLetter(n)}${headerRow}`;
      this.filterUsed = true;
    }
    if (opts.freeze && this.freezeRow === 0) {
      this.freezeRow = headerRow;
      this.printTitleRow = headerRow;
    }
    this.r += 1; // breathing space after the table
  }

  private styledValue(
    row: number,
    col: number,
    kind: CellKind,
    value: XValue,
    o: { align: "left" | "center" | "right"; bold?: boolean; wrap?: boolean; fill?: string; topRule?: boolean; plainText?: boolean }
  ): void {
    const cell = this.ws.getCell(row, col);
    const empty = value === null || value === undefined || value === "";
    const asText = o.plainText === true;

    if (empty) {
      cell.value = null;
    } else if (!asText && kind === "date") {
      cell.value = value instanceof Date ? value : new Date(String(value));
      cell.numFmt = NUM_FMT.date;
    } else if (!asText && (kind === "money" || kind === "int" || kind === "percent")) {
      cell.value = Number(value);
      cell.numFmt = NUM_FMT[kind];
    } else {
      cell.value = value instanceof Date ? fmtDate(value) : typeof value === "number" ? String(value) : (value as string);
    }

    let color: string = INK;
    let bold = !!o.bold;
    if (kind === "status" && !empty && !o.topRule) {
      color = TONE_ARGB[statusTone(String(value))];
      bold = true;
    }
    cell.font = { bold, color: { argb: color } };
    cell.alignment = {
      vertical: "middle",
      horizontal: o.align,
      indent: o.align === "center" ? 0 : 1,
      wrapText: !!o.wrap
    };
    cell.border = {
      top: o.topRule ? MEDIUM_BRAND : THIN,
      left: THIN,
      bottom: THIN,
      right: THIN
    };
    if (o.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
  }

  /** Empty row. */
  gap(): void {
    this.r += 1;
  }

  /** Credit lines, column widths, freeze panes and print setup. Call once, last. */
  finish(): void {
    const ws = this.ws;
    this.r += 1;
    FOOTER_CREDIT_LINES.slice(0, 2).forEach((line) => {
      this.mergeAcross(this.r);
      const c = ws.getCell(this.r, 1);
      c.value = line;
      c.font = { italic: true, size: 9, color: { argb: FAINT } };
      c.alignment = { vertical: "middle", horizontal: "left" };
      this.r += 1;
    });

    // The title/subtitle rows are merged across the sheet, so the sheet must be at least that wide.
    const have = this.widths.reduce((a, b) => a + b, 0);
    if (have < this.titleNeed) this.widths[this.span - 1] += this.titleNeed - have;
    this.widths.forEach((w, i) => {
      ws.getColumn(i + 1).width = Math.max(w, 8);
    });

    ws.pageSetup = {
      paperSize: 9,
      orientation: this.landscape ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
      ...(this.printTitleRow > 0 ? { printTitlesRow: `${this.printTitleRow}:${this.printTitleRow}` } : {})
    };
    ws.headerFooter = { oddFooter: `&L&8${FOOTER_CREDIT_LINES[0]}&R&8Page &P of &N` };
    if (this.freezeRow > 0) {
      ws.views = [{ state: "frozen", ySplit: this.freezeRow, showGridLines: false }];
    }
  }
}
