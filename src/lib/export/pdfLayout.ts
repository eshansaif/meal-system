/**
 * PDF layout engine.
 *
 * Reports are laid out HERE (positions, wrapping, column widths, page breaks)
 * and only then drawn with pdfkit as plain rectangles / lines / single lines of
 * text at exact coordinates. That means:
 *   - nothing depends on pdfkit's own text-flow, auto page-break or alignment
 *     behaviour (the source of misaligned / overflowing tables before);
 *   - column widths are computed from the real content, so numbers and names
 *     never run into each other;
 *   - the layout can be unit-tested without pdfkit.
 *
 * Money is written as plain numbers ("1,234.00") — the built-in PDF fonts have
 * no Taka glyph, so column headers / labels carry "(Tk)" instead of a symbol.
 */

export type Orientation = "portrait" | "landscape";

export interface Measurer {
  /** Width in points of `text` in Helvetica (bold or regular) at `size`. */
  width(text: string, bold: boolean, size: number): number;
}

export type Primitive =
  | { kind: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lineWidth?: number; radius?: number }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; color: string; lineWidth: number }
  | { kind: "text"; x: number; y: number; text: string; size: number; bold: boolean; color: string }
  | { kind: "image"; x: number; y: number; w: number };

export interface Plan {
  pageW: number;
  pageH: number;
  pages: Primitive[][];
}

export const COLORS = {
  navy: "#152257",
  brand: "#215BE7",
  ink: "#20222B",
  muted: "#64708A",
  faint: "#8992A3",
  line: "#D5D9E2",
  zebra: "#F6F8FB",
  totalBg: "#E8EEFC",
  white: "#FFFFFF",
  good: "#047857",
  bad: "#B91C1C",
  warn: "#B45309",
  violet: "#6D28D9"
} as const;

export type Tone = "good" | "bad" | "warn" | "brand" | "neutral";

const TONE_COLOR: Record<Tone, string> = {
  good: COLORS.good,
  bad: COLORS.bad,
  warn: COLORS.warn,
  brand: COLORS.brand,
  neutral: COLORS.ink
};

/** Colour a status word (Paid / Pending / Served / Not Served …) consistently across all reports. */
export function statusTone(text: string): Tone {
  const t = text.trim().toLowerCase();
  if (["paid", "served", "adjusted", "taking", "active", "received", "yes", "delivered", "confirmed"].includes(t)) return "good";
  if (["unpaid", "not served", "voided", "inactive"].includes(t)) return "bad";
  if (["partially paid", "pending", "no response", "cancelled", "sent"].includes(t)) return "warn";
  if (["overpaid", "extra", "returned"].includes(t)) return "brand";
  return "neutral";
}

// ---------------------------------------------------------------------------
// text helpers
// ---------------------------------------------------------------------------

const WINANSI_EXTRA = new Set(["—", "–", "·", "…", "‘", "’", "“", "”", "•", "€"]);

/**
 * The built-in PDF fonts only cover Latin-1 + a few punctuation marks. Anything
 * else (Taka sign, Bengali letters…) would render as garbage, so it is replaced
 * with "?" ("৳" becomes "Tk"). Newlines / tabs collapse to a single space.
 */
export function pdfSafe(input: string): string {
  const src = String(input ?? "").replace(/৳/g, "Tk ");
  let out = "";
  for (const ch of src) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || ch === "\u00a0") out += " ";
    else if (code <= 0xff || WINANSI_EXTRA.has(ch)) out += ch;
    else out += "?";
  }
  return out.replace(/ {2,}/g, " ").trim();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12 Oct 2026" from the UTC calendar date (report dates are stored as UTC midnight). */
export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "";
  return `${String(date.getUTCDate()).padStart(2, "0")} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function fmtMoney(n: number | string | { toString(): string } | null | undefined): string {
  const v = Number(n === null || n === undefined ? 0 : n.toString());
  return (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtInt(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

/** "2026-09" -> "September 2026" */
export function fmtMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** "PARTIALLY_PAID" -> "Partially Paid" */
export function humanize(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

class CachedMeasurer implements Measurer {
  private cache = new Map<string, number>();
  constructor(private inner: Measurer) {}
  width(text: string, bold: boolean, size: number): number {
    const key = `${bold ? "b" : "r"}|${size}|${text}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const w = this.inner.width(text, bold, size);
    this.cache.set(key, w);
    return w;
  }
}

/** Greedy word-wrap; words wider than the cell are broken by characters. Never returns an empty list. */
export function wrapText(m: Measurer, text: string, bold: boolean, size: number, maxW: number): string[] {
  const words = text.split(" ").filter((w) => w.length > 0);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let cur = "";
  for (let word of words) {
    while (word.length > 1 && m.width(word, bold, size) > maxW) {
      let n = word.length - 1;
      while (n > 1 && m.width(word.slice(0, n), bold, size) > maxW) n--;
      if (cur) {
        lines.push(cur);
        cur = "";
      }
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    const candidate = cur ? `${cur} ${word}` : word;
    if (m.width(candidate, bold, size) <= maxW) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Largest font size (<= start, >= min) at which `text` fits on one line of width `maxW`. */
function fitFontSize(m: Measurer, text: string, bold: boolean, maxW: number, start: number, min: number): number {
  let size = start;
  while (size > min && m.width(text, bold, size) > maxW) size -= 0.5;
  return size;
}

// ---------------------------------------------------------------------------
// planner
// ---------------------------------------------------------------------------

export interface TableCol {
  header: string;
  align?: "left" | "right" | "center";
  /** Upper bound for the "natural" width of this column (long text wraps beyond it). */
  maxW?: number;
  /** Colour the cell text by status (Paid / Pending …). */
  status?: boolean;
  bold?: boolean;
  /**
   * Keep every body cell of this column on one line (IDs, dates, references).
   * Right-aligned (number) and status columns are always kept on one line;
   * only free-text columns (names, descriptions, remarks) wrap.
   */
  nowrap?: boolean;
}

export interface StatItem {
  label: string;
  value: string;
  tone?: Tone;
}

export class PdfPlanner {
  readonly pageW: number;
  readonly pageH: number;
  readonly margin = 36;
  readonly contentW: number;
  readonly pages: Primitive[][] = [[]];
  y: number;
  private readonly bottom: number;
  private readonly m: Measurer;

  constructor(measurer: Measurer, orientation: Orientation) {
    this.m = new CachedMeasurer(measurer);
    const a4 = { w: 595.28, h: 841.89 };
    this.pageW = orientation === "landscape" ? a4.h : a4.w;
    this.pageH = orientation === "landscape" ? a4.w : a4.h;
    this.contentW = this.pageW - this.margin * 2;
    this.bottom = this.pageH - 58; // leave room for the footer
    this.y = this.margin;
  }

  private get page(): Primitive[] {
    return this.pages[this.pages.length - 1];
  }

  private newPage(): void {
    this.pages.push([]);
    this.y = this.margin;
  }

  /** Start a new page unless `h` more points still fit on this one. */
  private ensure(h: number): void {
    if (this.y + h > this.bottom) this.newPage();
  }

  private text(x: number, y: number, text: string, size: number, bold: boolean, color: string): void {
    if (!text) return;
    this.page.push({ kind: "text", x, y, text, size, bold, color });
  }

  private textRight(rightX: number, y: number, text: string, size: number, bold: boolean, color: string): void {
    this.text(rightX - this.m.width(text, bold, size), y, text, size, bold, color);
  }

  /** Single line, shortened with "..." if it would not fit. */
  private ellipsize(text: string, bold: boolean, size: number, maxW: number): string {
    if (this.m.width(text, bold, size) <= maxW) return text;
    let t = text;
    while (t.length > 1 && this.m.width(`${t}...`, bold, size) > maxW) t = t.slice(0, -1);
    return `${t}...`;
  }

  /** Logo + company name + title + subtitle + generated timestamp, then a divider. First page only. */
  header(opts: { company: string; title: string; subtitle?: string; generated: string }): void {
    const x = this.margin;
    const top = this.y;
    const logoW = 40;
    this.page.push({ kind: "image", x, y: top, w: logoW });

    const tx = x + logoW + 12;
    const right = this.pageW - this.margin;
    const genW = Math.max(this.m.width(opts.generated, false, 8), 90);
    const textMaxW = right - tx - genW - 16;

    this.text(tx, top, pdfSafe(opts.company), 8.5, true, COLORS.muted);
    const title = this.ellipsize(pdfSafe(opts.title), true, 17, right - tx);
    this.text(tx, top + 12, title, 17, true, COLORS.navy);

    let bottom = top + 12 + 17 * 1.2;
    if (opts.subtitle) {
      const lines = wrapText(this.m, pdfSafe(opts.subtitle), false, 9.5, Math.max(textMaxW, 120));
      lines.slice(0, 3).forEach((ln, i) => this.text(tx, bottom + 2 + i * 12.5, ln, 9.5, false, COLORS.muted));
      bottom += 2 + Math.min(lines.length, 3) * 12.5;
    }
    this.textRight(right, top + 1, "Generated", 7.5, false, COLORS.faint);
    this.textRight(right, top + 11, opts.generated, 8, false, COLORS.muted);

    const lineY = Math.max(bottom, top + logoW) + 9;
    this.page.push({ kind: "line", x1: x, y1: lineY, x2: right, y2: lineY, color: COLORS.line, lineWidth: 1 });
    this.y = lineY + 14;
  }

  /** Section heading (kept together with whatever follows it). */
  section(title: string, note?: string): void {
    this.ensure(70);
    this.y += 4;
    this.text(this.margin, this.y, pdfSafe(title), 11, true, COLORS.navy);
    if (note) {
      this.textRight(this.pageW - this.margin, this.y + 2, pdfSafe(note), 8, false, COLORS.faint);
    }
    this.y += 19;
  }

  /** Small grey paragraph. */
  note(text: string): void {
    const lines = wrapText(this.m, pdfSafe(text), false, 8.5, this.contentW);
    this.ensure(lines.length * 11 + 6);
    lines.forEach((ln, i) => this.text(this.margin, this.y + i * 11, ln, 8.5, false, COLORS.muted));
    this.y += lines.length * 11 + 8;
  }

  /** Grid of bordered "stat" boxes: small label on top, large value below, coloured accent bar on the left. */
  statGrid(items: StatItem[], cols: number): void {
    if (items.length === 0) return;
    const gap = 10;
    const boxW = (this.contentW - gap * (cols - 1)) / cols;
    const padX = 11;
    const padY = 8;
    const labelSize = 8;
    const labelLH = 10.5;
    const valueMax = 14;

    for (let start = 0; start < items.length; start += cols) {
      const row = items.slice(start, start + cols);
      const labelLines = row.map((it) => wrapText(this.m, pdfSafe(it.label), false, labelSize, boxW - padX * 2 - 4));
      const maxLabel = Math.max(...labelLines.map((l) => l.length));
      const boxH = padY + maxLabel * labelLH + 3 + valueMax * 1.2 + padY;
      this.ensure(boxH + gap);

      row.forEach((it, i) => {
        const x = this.margin + i * (boxW + gap);
        const y = this.y;
        const tone = it.tone ?? "neutral";
        this.page.push({ kind: "rect", x, y, w: boxW, h: boxH, fill: COLORS.white, stroke: COLORS.line, lineWidth: 0.8, radius: 5 });
        this.page.push({ kind: "rect", x, y: y + 6, w: 3, h: boxH - 12, fill: tone === "neutral" ? COLORS.line : TONE_COLOR[tone] });
        labelLines[i].forEach((ln, li) => this.text(x + padX, y + padY + li * labelLH, ln, labelSize, false, COLORS.muted));
        const value = pdfSafe(it.value);
        const size = fitFontSize(this.m, value, true, boxW - padX * 2 - 4, valueMax, 8);
        this.text(x + padX, y + padY + maxLabel * labelLH + 3, value, size, true, TONE_COLOR[tone]);
      });
      this.y += boxH + gap;
    }
    this.y += 2;
  }

  /**
   * Table with content-driven column widths, wrapped text, right-aligned
   * numbers, zebra rows, an optional bold total row and the header repeated on
   * every page.
   */
  table(cols: TableCol[], rows: string[][], opts: { total?: string[]; fontSize?: number; emptyText?: string } = {}): void {
    const size = opts.fontSize ?? 8.5;
    const padX = 6;
    const padY = 4.5;
    const lineH = size * 1.32;
    const clean = (s: string) => pdfSafe(s);
    const body = rows.map((r) => r.map(clean));
    const total = opts.total ? opts.total.map(clean) : null;

    if (body.length === 0 && !total) {
      this.ensure(34);
      this.page.push({ kind: "rect", x: this.margin, y: this.y, w: this.contentW, h: 26, fill: COLORS.zebra, stroke: COLORS.line, lineWidth: 0.6, radius: 4 });
      this.text(this.margin + 12, this.y + 8, opts.emptyText ?? "No records for this period.", 9, false, COLORS.muted);
      this.y += 38;
      return;
    }

    const widths = this.columnWidths(cols, body, total, size, padX);
    const xs: number[] = [];
    let acc = this.margin;
    widths.forEach((w) => {
      xs.push(acc);
      acc += w;
    });
    const tableW = this.contentW;

    const cellLines = (text: string, bold: boolean, w: number) => wrapText(this.m, text, bold, size, w - padX * 2);
    const headerLines = cols.map((c, j) => cellLines(clean(c.header), true, widths[j]));
    const headerH = Math.max(...headerLines.map((l) => l.length)) * lineH + padY * 2 + 1;

    const alignX = (j: number, line: string, bold: boolean): number => {
      const a = cols[j].align ?? "left";
      const lw = this.m.width(line, bold, size);
      if (a === "right") return xs[j] + widths[j] - padX - lw;
      if (a === "center") return xs[j] + (widths[j] - lw) / 2;
      return xs[j] + padX;
    };

    const drawHeader = () => {
      this.page.push({ kind: "rect", x: this.margin, y: this.y, w: tableW, h: headerH, fill: COLORS.brand });
      cols.forEach((_, j) => {
        headerLines[j].forEach((ln, li) => this.text(alignX(j, ln, true), this.y + padY + 0.5 + li * lineH, ln, size, true, COLORS.white));
      });
      this.y += headerH;
    };

    const prepared = body.map((r) => {
      const lines = r.map((cell, j) => cellLines(cell, !!cols[j].bold, widths[j]));
      return { cells: r, lines, h: Math.max(...lines.map((l) => l.length)) * lineH + padY * 2 };
    });
    const totalPrepared = total
      ? (() => {
          const lines = total.map((cell, j) => cellLines(cell, true, widths[j]));
          return { cells: total, lines, h: Math.max(...lines.map((l) => l.length)) * lineH + padY * 2 + 1 };
        })()
      : null;

    // header must not be stranded at the bottom of a page without its first row
    this.ensure(headerH + (prepared[0]?.h ?? totalPrepared?.h ?? 20));
    drawHeader();

    const drawRow = (r: { cells: string[]; lines: string[][]; h: number }, index: number, isTotal: boolean) => {
      if (this.y + r.h > this.bottom) {
        this.newPage();
        drawHeader();
      }
      const y = this.y;
      if (isTotal) {
        this.page.push({ kind: "rect", x: this.margin, y, w: tableW, h: r.h, fill: COLORS.totalBg });
        this.page.push({ kind: "line", x1: this.margin, y1: y, x2: this.margin + tableW, y2: y, color: COLORS.brand, lineWidth: 1 });
      } else if (index % 2 === 1) {
        this.page.push({ kind: "rect", x: this.margin, y, w: tableW, h: r.h, fill: COLORS.zebra });
      }
      cols.forEach((col, j) => {
        const bold = isTotal || !!col.bold;
        const tone = col.status && !isTotal ? statusTone(r.cells[j]) : "neutral";
        const color = tone === "neutral" ? COLORS.ink : TONE_COLOR[tone];
        r.lines[j].forEach((ln, li) => this.text(alignX(j, ln, bold), y + padY + 0.5 + li * lineH, ln, size, bold || tone !== "neutral", color));
      });
      this.page.push({ kind: "line", x1: this.margin, y1: y + r.h, x2: this.margin + tableW, y2: y + r.h, color: COLORS.line, lineWidth: 0.5 });
      this.y += r.h;
    };

    prepared.forEach((r, i) => drawRow(r, i, false));
    if (totalPrepared) drawRow(totalPrepared, 0, true);
    this.y += 14;
  }

  /**
   * Natural (single-line) width per column, capped by `maxW`. If everything fits
   * the spare space is shared out in proportion; if not, every column keeps at
   * least the width of its longest word and the rest is shared by how much each
   * column still wants.
   */
  private columnWidths(cols: TableCol[], body: string[][], total: string[] | null, size: number, padX: number): number[] {
    const n = cols.length;
    const minW: number[] = [];
    const prefW: number[] = [];
    const pad = padX * 2 + 1;

    for (let j = 0; j < n; j++) {
      const col = cols[j];
      const oneLine = !!col.nowrap || col.align === "right" || !!col.status;

      const headText = pdfSafe(col.header);
      const headNatural = this.m.width(headText, true, size);
      let headLongest = 0;
      for (const word of headText.split(" ")) headLongest = Math.max(headLongest, this.m.width(word, true, size));

      let bodyNatural = 0;
      let bodyLongest = 0;
      const measure = (text: string, bold: boolean) => {
        bodyNatural = Math.max(bodyNatural, this.m.width(text, bold, size));
        for (const word of text.split(" ")) bodyLongest = Math.max(bodyLongest, this.m.width(word, bold, size));
      };
      body.forEach((r) => measure(r[j] ?? "", !!col.bold));
      if (total) measure(total[j] ?? "", true);

      if (oneLine) {
        // body text never wraps; the header may wrap word by word
        minW.push(Math.min(Math.max(bodyNatural, headLongest), 260) + pad);
        prefW.push(Math.min(Math.max(bodyNatural, headNatural), 260) + pad);
      } else {
        const cap = col.maxW ?? 190;
        minW.push(Math.min(Math.max(bodyLongest, headLongest), cap) + pad);
        prefW.push(Math.min(Math.max(bodyNatural, headNatural), cap) + pad);
      }
    }

    const avail = this.contentW;
    const sumMin = minW.reduce((a, b) => a + b, 0);
    const sumPref = prefW.reduce((a, b) => a + b, 0);

    if (sumPref <= avail) {
      const extra = avail - sumPref;
      return prefW.map((w) => w + (extra * w) / sumPref);
    }
    if (sumMin >= avail) {
      return minW.map((w) => (w * avail) / sumMin);
    }
    const spare = avail - sumMin;
    const want = sumPref - sumMin;
    return minW.map((w, j) => w + (spare * (prefW[j] - minW[j])) / want);
  }

  /** Spacing between blocks. */
  gap(h = 8): void {
    this.y += h;
  }

  /** Adds the divider + credit lines + "Page x of y" to every page and returns the finished plan. */
  finalize(credit: string[]): Plan {
    const total = this.pages.length;
    const right = this.pageW - this.margin;
    this.pages.forEach((p, i) => {
      const lineY = this.pageH - 46;
      p.push({ kind: "line", x1: this.margin, y1: lineY, x2: right, y2: lineY, color: COLORS.line, lineWidth: 0.6 });
      credit.slice(0, 2).forEach((ln, li) =>
        p.push({ kind: "text", x: this.margin, y: lineY + 6 + li * 9.5, text: pdfSafe(ln), size: 7, bold: false, color: COLORS.faint })
      );
      const label = `Page ${i + 1} of ${total}`;
      p.push({ kind: "text", x: right - this.m.width(label, false, 8), y: lineY + 6, text: label, size: 8, bold: false, color: COLORS.muted });
    });
    return { pageW: this.pageW, pageH: this.pageH, pages: this.pages };
  }
}

// ---------------------------------------------------------------------------
// drawing (pdfkit) — the only pdfkit-specific part, deliberately tiny
// ---------------------------------------------------------------------------

/** Minimal slice of the pdfkit document API used for drawing and measuring. */
export interface PdfKitLike {
  addPage(): unknown;
  font(name: string): PdfKitLike;
  fontSize(size: number): PdfKitLike;
  fillColor(color: string): PdfKitLike;
  text(text: string, x: number, y: number, options?: { lineBreak?: boolean }): PdfKitLike;
  widthOfString(text: string): number;
  save(): PdfKitLike;
  restore(): PdfKitLike;
  lineWidth(w: number): PdfKitLike;
  rect(x: number, y: number, w: number, h: number): PdfKitLike;
  roundedRect(x: number, y: number, w: number, h: number, r: number): PdfKitLike;
  fill(color: string): PdfKitLike;
  fillAndStroke(fill: string, stroke: string): PdfKitLike;
  moveTo(x: number, y: number): PdfKitLike;
  lineTo(x: number, y: number): PdfKitLike;
  strokeColor(color: string): PdfKitLike;
  stroke(): PdfKitLike;
  image(src: unknown, x: number, y: number, options?: { width?: number }): PdfKitLike;
}

export function pdfKitMeasurer(doc: PdfKitLike): Measurer {
  return {
    width(text: string, bold: boolean, size: number): number {
      return doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).widthOfString(text);
    }
  };
}

export function drawPlan(doc: PdfKitLike, plan: Plan, logo: unknown | null): void {
  plan.pages.forEach((prims, pageIndex) => {
    if (pageIndex > 0) doc.addPage();
    for (const p of prims) {
      if (p.kind === "text") {
        doc.font(p.bold ? "Helvetica-Bold" : "Helvetica").fontSize(p.size).fillColor(p.color).text(p.text, p.x, p.y, { lineBreak: false });
      } else if (p.kind === "rect") {
        doc.save();
        doc.lineWidth(p.lineWidth ?? 1);
        if (p.radius) doc.roundedRect(p.x, p.y, p.w, p.h, p.radius);
        else doc.rect(p.x, p.y, p.w, p.h);
        if (p.fill && p.stroke) doc.fillAndStroke(p.fill, p.stroke);
        else if (p.fill) doc.fill(p.fill);
        else if (p.stroke) doc.strokeColor(p.stroke).stroke();
        doc.restore();
      } else if (p.kind === "line") {
        doc.save();
        doc.lineWidth(p.lineWidth).moveTo(p.x1, p.y1).lineTo(p.x2, p.y2).strokeColor(p.color).stroke();
        doc.restore();
      } else if (p.kind === "image" && logo) {
        try {
          doc.image(logo, p.x, p.y, { width: p.w });
        } catch {
          // The logo is decoration — a bad image must never stop a report from downloading.
        }
      }
    }
  });
}
