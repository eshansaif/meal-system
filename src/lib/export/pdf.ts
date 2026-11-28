import PDFDocument from "pdfkit";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/db";
import { ORG_TZ } from "@/lib/dates";
import { getDailyReport, getDailyRoster, getMonthlyReport, getDepartmentReport, getEmployeeBill } from "@/lib/reports";
import { getExpenseReportData } from "@/lib/expenses";
import { getCateringStatement } from "@/lib/catering";
import type { ExpenseReportFilters } from "@/lib/expenses";
import { getLogoBuffer, FOOTER_CREDIT_LINES, COMPANY_NAME } from "@/lib/brand";
import { PdfPlanner, pdfKitMeasurer, drawPlan, fmtDate, fmtMoney, fmtInt, fmtMonth, humanize } from "./pdfLayout";
import type { Orientation, PdfKitLike, StatItem, TableCol } from "./pdfLayout";

/**
 * PDF reports. Layout (column widths, wrapping, alignment, page breaks) is done
 * by ./pdfLayout; this file only decides WHAT goes on each report.
 *
 * Currency: amounts are plain numbers ("1,234.00") and every money column /
 * label says "(Tk)" — the built-in PDF fonts cannot draw the Taka sign.
 */

function startPdf(orientation: Orientation, title: string) {
  // margin: 0 on purpose — every coordinate is placed by the layout engine, so
  // pdfkit must never decide to add a page or re-flow text on its own.
  const doc = new PDFDocument({
    size: "A4",
    layout: orientation,
    margin: 0,
    info: { Title: title, Author: COMPANY_NAME, Creator: COMPANY_NAME }
  });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", (err: Error) => reject(err));
  });
  const like = doc as unknown as PdfKitLike;
  const planner = new PdfPlanner(pdfKitMeasurer(like), orientation);
  return { doc, like, planner, done };
}

type PdfContext = ReturnType<typeof startPdf>;

function stamp(): string {
  return formatInTimeZone(new Date(), ORG_TZ, "dd MMM yyyy, hh:mm a");
}

function finishPdf(ctx: PdfContext): Promise<Buffer> {
  const plan = ctx.planner.finalize(FOOTER_CREDIT_LINES);
  drawPlan(ctx.like, plan, getLogoBuffer());
  ctx.doc.end();
  return ctx.done;
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const R = "right" as const;

/** Outstanding > 0 is bad news (red), nothing owed is good news (green). */
function owedTone(n: number): "bad" | "good" {
  return n > 0.004 ? "bad" : "good";
}

// ---------------------------------------------------------------------------
// Daily report (portrait): summary boxes + the who-is-eating roster
// ---------------------------------------------------------------------------

export async function buildDailyPdf(mealTypeId: string, date: Date): Promise<Buffer> {
  const [report, roster] = await Promise.all([getDailyReport(mealTypeId, date), getDailyRoster(mealTypeId, date)]);
  const ctx = startPdf("portrait", "Daily Meal Report");
  const p = ctx.planner;

  p.header({
    company: COMPANY_NAME,
    title: "Daily Meal Report",
    subtitle: `${roster.mealTypeName}  |  ${fmtDate(report.date)}${report.isHoliday ? "  |  Holiday - office closed" : ""}`,
    generated: stamp()
  });

  p.section("Summary");
  const items: StatItem[] = [
    { label: "Active Employees", value: fmtInt(report.activeEmployees) },
    { label: "Requested (Taking)", value: fmtInt(report.requested), tone: "good" },
    { label: "Not Requested", value: fmtInt(report.notRequested) },
    { label: "No Response", value: fmtInt(report.noResponse), tone: "warn" },
    { label: "Expected Meals", value: fmtInt(report.expectedMeals), tone: "brand" },
    { label: "Served", value: fmtInt(report.served), tone: "good" },
    { label: "Not Served", value: fmtInt(report.notServed), tone: report.notServed > 0 ? "bad" : "neutral" },
    { label: "Extra Meals", value: fmtInt(report.extra), tone: "brand" },
    { label: "Meal Cost (Tk)", value: fmtMoney(report.mealCost) },
    { label: "Collected Today (Tk)", value: fmtMoney(report.collected), tone: "good" }
  ];
  p.statGrid(items, 4);

  p.section("Employee roster", `${roster.rows.length} active employees`);
  const cols: TableCol[] = [
    { header: "Emp ID", nowrap: true },
    { header: "Name", bold: true },
    { header: "Department" },
    { header: "Response", status: true },
    { header: "Serving", status: true },
    { header: "Charge (Tk)", align: R }
  ];
  const rows = roster.rows.map((r) => [r.employeeCode, r.name, r.department, humanize(r.response), humanize(r.serving), fmtMoney(r.charge)]);
  const taking = roster.rows.filter((r) => r.response === "TAKING").length;
  const served = roster.rows.filter((r) => r.serving === "SERVED" || r.serving === "EXTRA").length;
  p.table(cols, rows, {
    total: ["Total", "", "", `${taking} taking`, `${served} served`, fmtMoney(sum(roster.rows.map((r) => r.charge)))],
    emptyText: "No active employees."
  });

  return finishPdf(ctx);
}

// ---------------------------------------------------------------------------
// Monthly report (landscape): every employee, all 14 columns
// ---------------------------------------------------------------------------

export async function buildMonthlyPdf(month: string, departmentId?: string): Promise<Buffer> {
  const [{ rows }, dept] = await Promise.all([
    getMonthlyReport(month, departmentId),
    departmentId ? prisma.department.findUnique({ where: { id: departmentId }, select: { name: true } }) : Promise.resolve(null)
  ]);
  const ctx = startPdf("landscape", "Monthly Meal & Cost Report");
  const p = ctx.planner;

  p.header({
    company: COMPANY_NAME,
    title: "Monthly Meal & Cost Report",
    subtitle: `${fmtMonth(month)}  |  ${dept ? dept.name : "All departments"}  |  ${rows.length} employees`,
    generated: stamp()
  });

  const t = {
    eligible: sum(rows.map((r) => r.eligibleDays)),
    requested: sum(rows.map((r) => r.requested)),
    served: sum(rows.map((r) => r.served)),
    notServed: sum(rows.map((r) => r.notServed)),
    notTaken: sum(rows.map((r) => r.notTaken)),
    noResponse: sum(rows.map((r) => r.noResponse)),
    cost: sum(rows.map((r) => r.mealCost)),
    paid: sum(rows.map((r) => r.paid)),
    outstanding: sum(rows.map((r) => r.outstanding)),
    credit: sum(rows.map((r) => r.credit))
  };

  p.section("Totals");
  p.statGrid(
    [
      { label: "Meals Requested", value: fmtInt(t.requested) },
      { label: "Meals Served", value: fmtInt(t.served), tone: "good" },
      { label: "Not Served", value: fmtInt(t.notServed), tone: t.notServed > 0 ? "bad" : "neutral" },
      { label: "Meal Cost (Tk)", value: fmtMoney(t.cost) },
      { label: "Paid (Tk)", value: fmtMoney(t.paid), tone: "good" },
      { label: "Outstanding (Tk)", value: fmtMoney(t.outstanding), tone: owedTone(t.outstanding) }
    ],
    6
  );

  p.section("Employee-wise details");
  const cols: TableCol[] = [
    { header: "Emp ID", nowrap: true },
    { header: "Name", bold: true },
    { header: "Department" },
    { header: "Eligible Days", align: R },
    { header: "Requested", align: R },
    { header: "Served", align: R },
    { header: "Not Served", align: R },
    { header: "Not Taken", align: R },
    { header: "No Response", align: R },
    { header: "Meal Cost (Tk)", align: R },
    { header: "Paid (Tk)", align: R },
    { header: "Outstanding (Tk)", align: R },
    { header: "Credit (Tk)", align: R },
    { header: "Status", status: true }
  ];
  const body = rows.map((r) => [
    r.employeeCode,
    r.name,
    r.department,
    fmtInt(r.eligibleDays),
    fmtInt(r.requested),
    fmtInt(r.served),
    fmtInt(r.notServed),
    fmtInt(r.notTaken),
    fmtInt(r.noResponse),
    fmtMoney(r.mealCost),
    fmtMoney(r.paid),
    fmtMoney(r.outstanding),
    fmtMoney(r.credit),
    humanize(r.paymentStatus)
  ]);
  p.table(cols, body, {
    fontSize: 8,
    total: [
      "Total", "", "", fmtInt(t.eligible), fmtInt(t.requested), fmtInt(t.served), fmtInt(t.notServed), fmtInt(t.notTaken),
      fmtInt(t.noResponse), fmtMoney(t.cost), fmtMoney(t.paid), fmtMoney(t.outstanding), fmtMoney(t.credit), ""
    ],
    emptyText: "No employees for this selection."
  });

  return finishPdf(ctx);
}

// ---------------------------------------------------------------------------
// Department report (landscape)
// ---------------------------------------------------------------------------

export async function buildDepartmentPdf(month: string): Promise<Buffer> {
  const rows = await getDepartmentReport(month);
  const ctx = startPdf("landscape", "Department-wise Meal & Cost Report");
  const p = ctx.planner;

  p.header({
    company: COMPANY_NAME,
    title: "Department-wise Meal & Cost Report",
    subtitle: `${fmtMonth(month)}  |  ${rows.length} departments`,
    generated: stamp()
  });

  const t = {
    employees: sum(rows.map((r) => r.totalEmployees)),
    requested: sum(rows.map((r) => r.requested)),
    served: sum(rows.map((r) => r.served)),
    notServed: sum(rows.map((r) => r.notServed)),
    cost: sum(rows.map((r) => r.mealCost)),
    paid: sum(rows.map((r) => r.paid)),
    outstanding: sum(rows.map((r) => r.outstanding))
  };
  const pct = t.requested > 0 ? Math.round((t.served / t.requested) * 1000) / 10 : 0;

  p.section("Totals");
  p.statGrid(
    [
      { label: "Employees", value: fmtInt(t.employees) },
      { label: "Meals Served", value: fmtInt(t.served), tone: "good" },
      { label: "Consumption", value: `${pct.toFixed(1)}%`, tone: "brand" },
      { label: "Meal Cost (Tk)", value: fmtMoney(t.cost) },
      { label: "Paid (Tk)", value: fmtMoney(t.paid), tone: "good" },
      { label: "Outstanding (Tk)", value: fmtMoney(t.outstanding), tone: owedTone(t.outstanding) }
    ],
    6
  );

  p.section("Department-wise details");
  const cols: TableCol[] = [
    { header: "Department", bold: true },
    { header: "Employees", align: R },
    { header: "Requested", align: R },
    { header: "Served", align: R },
    { header: "Not Served", align: R },
    { header: "Meal Cost (Tk)", align: R },
    { header: "Paid (Tk)", align: R },
    { header: "Outstanding (Tk)", align: R },
    { header: "Consumption", align: R }
  ];
  const body = rows.map((r) => [
    r.department,
    fmtInt(r.totalEmployees),
    fmtInt(r.requested),
    fmtInt(r.served),
    fmtInt(r.notServed),
    fmtMoney(r.mealCost),
    fmtMoney(r.paid),
    fmtMoney(r.outstanding),
    `${r.consumptionPercentage.toFixed(1)}%`
  ]);
  p.table(cols, body, {
    total: ["Total", fmtInt(t.employees), fmtInt(t.requested), fmtInt(t.served), fmtInt(t.notServed), fmtMoney(t.cost), fmtMoney(t.paid), fmtMoney(t.outstanding), `${pct.toFixed(1)}%`],
    emptyText: "No department data for this month."
  });

  return finishPdf(ctx);
}

// ---------------------------------------------------------------------------
// Employee statement (portrait): summary boxes, meal history, payment history
// ---------------------------------------------------------------------------

export async function buildEmployeeBillPdf(employeeId: string, month: string): Promise<Buffer> {
  const bill = await getEmployeeBill(employeeId, month);
  const ctx = startPdf("portrait", "Meal & Payment Statement");
  const p = ctx.planner;

  p.header({
    company: COMPANY_NAME,
    title: "Meal & Payment Statement",
    subtitle: `${bill.employee.name}  |  ${bill.employee.employeeCode}  |  ${bill.employee.department.name}  |  ${fmtMonth(month)}`,
    generated: stamp()
  });

  p.section("Summary");
  const s = bill.settlement;
  if (s) {
    const outstanding = Number(s.outstanding.toString());
    const credit = Number(s.credit.toString());
    p.statGrid(
      [
        { label: "Meals Served", value: fmtInt(s.mealsServed) },
        { label: "Meal Cost (Tk)", value: fmtMoney(s.mealCost) },
        { label: "Previous Outstanding (Tk)", value: fmtMoney(s.previousOutstanding) },
        { label: "Paid This Month (Tk)", value: fmtMoney(s.paymentsThisMonth), tone: "good" },
        { label: "Outstanding (Tk)", value: fmtMoney(s.outstanding), tone: owedTone(outstanding) },
        { label: "Credit (Tk)", value: fmtMoney(s.credit), tone: credit > 0 ? "brand" : "neutral" },
        {
          label: "Payment Status",
          value: humanize(s.paymentStatus),
          tone: s.paymentStatus === "PAID" ? "good" : s.paymentStatus === "UNPAID" ? "bad" : s.paymentStatus === "PARTIALLY_PAID" ? "warn" : "brand"
        }
      ],
      4
    );
  } else {
    p.note("No settlement has been calculated for this month yet, so there is no summary to show.");
  }

  p.section("Meal history", `${bill.consumptions.length} records`);
  const mealRows = bill.consumptions.map((c) => [
    fmtDate(c.date),
    c.mealType.name,
    humanize(c.servingStatus),
    c.unitPriceApplied ? fmtMoney(c.unitPriceApplied) : "-",
    fmtMoney(c.chargeAmount)
  ]);
  const mealTotal = sum(bill.consumptions.map((c) => Number(c.chargeAmount.toString())));
  p.table(
    [
      { header: "Date", nowrap: true },
      { header: "Meal" },
      { header: "Status", status: true },
      { header: "Unit Price (Tk)", align: R },
      { header: "Charge (Tk)", align: R }
    ],
    mealRows,
    { total: ["Total", "", "", "", fmtMoney(mealTotal)], emptyText: "No meal records for this month." }
  );

  p.section("Payment history", `${bill.payments.length} payments`);
  const payRows = bill.payments.map((x) => [fmtDate(x.paymentDate), fmtMoney(x.amount), humanize(x.method), x.referenceNo || "-", x.remarks || "-"]);
  const payTotal = sum(bill.payments.map((x) => Number(x.amount.toString())));
  p.table(
    [
      { header: "Date", nowrap: true },
      { header: "Amount (Tk)", align: R },
      { header: "Method" },
      { header: "Reference", nowrap: true },
      { header: "Remarks", maxW: 170 }
    ],
    payRows,
    { total: ["Total", fmtMoney(payTotal), "", "", ""], emptyText: "No payments recorded for this month." }
  );

  return finishPdf(ctx);
}

// ---------------------------------------------------------------------------
// HR Expenses & Funds report (landscape)
// ---------------------------------------------------------------------------

export async function buildExpensesPdf(filters: ExpenseReportFilters): Promise<Buffer> {
  const data = await getExpenseReportData(filters);
  const ctx = startPdf("landscape", "HR Expenses & Funds Report");
  const p = ctx.planner;

  p.header({
    company: COMPANY_NAME,
    title: "HR Expenses & Funds Report",
    subtitle: [data.periodLabel, data.filterNote].filter((x) => x).join("  |  "),
    generated: stamp()
  });

  const o = data.summary.overall;
  p.section("Fund position (all time)");
  p.statGrid(
    [
      { label: "Taken from Accounts (Tk)", value: fmtMoney(o.received), tone: "brand" },
      { label: "Returned to Accounts (Tk)", value: fmtMoney(o.returned) },
      { label: "Total Spent (Tk)", value: fmtMoney(o.spent) },
      { label: "Cash in Hand (Tk)", value: fmtMoney(o.cashInHand), tone: o.cashInHand < 0 ? "bad" : "good" },
      { label: "Adjusted by Accounts (Tk)", value: fmtMoney(o.adjusted), tone: "good" },
      { label: "Pending Adjustment (Tk)", value: fmtMoney(o.pending), tone: o.pending > 0 ? "warn" : "neutral" }
    ],
    6
  );

  const m = data.summary.month;
  if (m) {
    p.section(`${data.periodLabel} activity`);
    p.statGrid(
      [
        { label: "Taken from Accounts (Tk)", value: fmtMoney(m.received), tone: "brand" },
        { label: "Returned to Accounts (Tk)", value: fmtMoney(m.returned) },
        { label: "Spent (Tk)", value: fmtMoney(m.spent) },
        { label: "Adjusted (Tk)", value: fmtMoney(m.adjusted), tone: "good" },
        { label: "Pending (Tk)", value: fmtMoney(m.pending), tone: m.pending > 0 ? "warn" : "neutral" }
      ],
      6
    );
  }

  const cats = data.summary.byCategory;
  const catSpent = sum(cats.map((c) => c.spent));
  p.section(`Expense by head - ${data.periodLabel}`);
  p.table(
    [
      { header: "Head", bold: true },
      { header: "Entries", align: R },
      { header: "Spent (Tk)", align: R },
      { header: "Adjusted (Tk)", align: R },
      { header: "Pending (Tk)", align: R },
      { header: "Share", align: R }
    ],
    cats.map((c) => [c.name, fmtInt(c.count), fmtMoney(c.spent), fmtMoney(c.adjusted), fmtMoney(c.pending), catSpent > 0 ? `${((c.spent / catSpent) * 100).toFixed(1)}%` : "-"]),
    cats.length > 0
      ? { total: ["Total", fmtInt(sum(cats.map((c) => c.count))), fmtMoney(catSpent), fmtMoney(sum(cats.map((c) => c.adjusted))), fmtMoney(sum(cats.map((c) => c.pending))), catSpent > 0 ? "100.0%" : "-"] }
      : { emptyText: "No expenses recorded for this period." }
  );

  p.section("Expense details", `${data.expenses.length} entries`);
  p.table(
    [
      { header: "Date", nowrap: true },
      { header: "Head", bold: true },
      { header: "Paid to / place" },
      { header: "Description", maxW: 230 },
      { header: "Bill no", nowrap: true },
      { header: "Amount (Tk)", align: R },
      { header: "Adjustment", status: true },
      { header: "Accounts ref", nowrap: true },
      { header: "Adjusted on", nowrap: true }
    ],
    data.expenses.map((e) => [
      fmtDate(e.date),
      e.category,
      e.paidTo || "-",
      e.description || "-",
      e.billNo || "-",
      fmtMoney(e.amount),
      humanize(e.adjustment),
      e.adjustmentRef || "-",
      e.adjustedAt ? fmtDate(e.adjustedAt) : "-"
    ]),
    data.expenses.length > 0
      ? { total: ["Total", "", "", "", "", fmtMoney(data.expensesTotal), "", "", ""] }
      : { emptyText: "No expenses match these filters." }
  );

  p.section("Funds - cash from / to Accounts", `${data.funds.length} entries`);
  p.table(
    [
      { header: "Date", nowrap: true },
      { header: "Type", status: true },
      { header: "Amount (Tk)", align: R },
      { header: "Voucher no", nowrap: true },
      { header: "From / to (Accounts)" },
      { header: "Remarks", maxW: 260 }
    ],
    data.funds.map((f) => [fmtDate(f.date), humanize(f.type), fmtMoney(f.amount), f.voucherNo || "-", f.counterparty || "-", f.remarks || "-"]),
    { emptyText: "No cash received or returned in this period." }
  );

  return finishPdf(ctx);
}

// ---------------------------------------------------------------------------
// Catering order & delivery statement (portrait, quantities only)
// ---------------------------------------------------------------------------

export async function buildCateringPdf(month: string, mealTypeId?: string): Promise<Buffer> {
  const { rows, totals } = await getCateringStatement(month, mealTypeId);
  const ctx = startPdf("portrait", "Catering Order & Delivery Statement");
  const p = ctx.planner;

  p.header({
    company: COMPANY_NAME,
    title: "Catering Order & Delivery Statement",
    subtitle: `${fmtMonth(month)}  |  quantities only`,
    generated: stamp()
  });

  const delivered = rows.filter((r) => r.status !== "CANCELLED" && r.delivered !== null);
  const shortOrders = delivered.filter((r) => (r.delivered ?? 0) < r.ordered).length;
  const shortBy = sum(delivered.map((r) => (r.delivered ?? 0) - r.ordered));

  p.section("Summary");
  p.statGrid(
    [
      { label: "Orders", value: fmtInt(totals.orders) },
      { label: "Total Ordered", value: fmtInt(totals.ordered), tone: "brand" },
      { label: "Total Delivered", value: fmtInt(totals.delivered), tone: "good" },
      { label: "Short Deliveries", value: fmtInt(shortOrders), tone: shortOrders > 0 ? "bad" : "neutral" }
    ],
    4
  );

  p.section("Day by day", `${rows.length} entries`);
  p.table(
    [
      { header: "Date", nowrap: true },
      { header: "Meal" },
      { header: "Ordered", align: R },
      { header: "Delivered", align: R },
      { header: "Difference", align: R },
      { header: "Status", status: true },
      { header: "Remarks", maxW: 170 }
    ],
    rows.map((r) => [
      fmtDate(r.date),
      r.meal,
      fmtInt(r.ordered),
      r.delivered === null ? "-" : fmtInt(r.delivered),
      r.delivered === null ? "-" : r.delivered - r.ordered > 0 ? `+${r.delivered - r.ordered}` : String(r.delivered - r.ordered),
      humanize(r.status),
      r.remarks || "-"
    ]),
    {
      total: ["Total", "", fmtInt(totals.ordered), fmtInt(totals.delivered), shortBy > 0 ? `+${shortBy}` : String(shortBy), `${totals.orders} orders`, totals.cancelled > 0 ? `${totals.cancelled} cancelled` : ""],
      emptyText: "No catering orders in this month."
    }
  );

  return finishPdf(ctx);
}
