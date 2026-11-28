import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { getDailyReport, getDailyRoster, getMonthlyReport, getDepartmentReport, getEmployeeBill } from "@/lib/reports";
import { getExpenseReportData } from "@/lib/expenses";
import { getCateringStatement } from "@/lib/catering";
import type { ExpenseReportFilters } from "@/lib/expenses";
import { COMPANY_NAME } from "@/lib/brand";
import { SheetBuilder } from "./excelLayout";
import type { XCol } from "./excelLayout";
import { fmtDate, fmtMonth, humanize } from "./pdfLayout";

/**
 * Excel reports. Layout (column widths, borders, alignment, number formats,
 * frozen header, print setup) lives in ./excelLayout; this file decides WHAT
 * goes on each sheet. Amounts are real numbers (sortable / summable) shown as
 * 1,234.00 — column headers carry "(Tk)" instead of a currency symbol.
 */

function newWorkbook(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;
  wb.company = COMPANY_NAME;
  return wb;
}

async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// Daily report: Summary sheet + Roster sheet
// ---------------------------------------------------------------------------

export async function buildDailyExcel(mealTypeId: string, date: Date): Promise<Buffer> {
  const [report, roster] = await Promise.all([getDailyReport(mealTypeId, date), getDailyRoster(mealTypeId, date)]);
  const wb = newWorkbook();
  const subtitle = `${roster.mealTypeName}  |  ${fmtDate(report.date)}${report.isHoliday ? "  |  Holiday - office closed" : ""}`;

  const summary = new SheetBuilder(wb, "Summary", 2, false);
  summary.header("Daily Meal Report", subtitle);
  summary.section("Meal summary");
  summary.keyValues([
    { label: "Active Employees", value: report.activeEmployees, kind: "int" },
    { label: "Requested (Taking)", value: report.requested, kind: "int" },
    { label: "Not Requested", value: report.notRequested, kind: "int" },
    { label: "No Response", value: report.noResponse, kind: "int" },
    { label: "Expected Meals", value: report.expectedMeals, kind: "int" },
    { label: "Served", value: report.served, kind: "int" },
    { label: "Not Served", value: report.notServed, kind: "int" },
    { label: "Extra Meals", value: report.extra, kind: "int" },
    { label: "Meal Cost (Tk)", value: report.mealCost, kind: "money" },
    { label: "Collected Today (Tk)", value: report.collected, kind: "money" },
    { label: "Holiday", value: report.isHoliday ? "Yes" : "No", kind: "text" }
  ]);
  summary.finish();

  const sheet = new SheetBuilder(wb, "Roster", 6, false);
  sheet.header("Daily Meal Report - Employee Roster", subtitle);
  const columns: XCol[] = [
    { header: "Emp ID", kind: "text" },
    { header: "Name", kind: "text" },
    { header: "Department", kind: "text" },
    { header: "Response", kind: "status" },
    { header: "Serving", kind: "status" },
    { header: "Charge (Tk)", kind: "money" }
  ];
  const rows = roster.rows.map((r) => [r.employeeCode, r.name, r.department, humanize(r.response), humanize(r.serving), r.charge]);
  const taking = roster.rows.filter((r) => r.response === "TAKING").length;
  const served = roster.rows.filter((r) => r.serving === "SERVED" || r.serving === "EXTRA").length;
  sheet.table(columns, rows, {
    total: ["Total", "", "", `${taking} taking`, `${served} served`, sum(roster.rows.map((r) => r.charge))],
    filter: true,
    freeze: true,
    emptyText: "No active employees."
  });
  sheet.finish();

  return toBuffer(wb);
}

// ---------------------------------------------------------------------------
// Monthly report
// ---------------------------------------------------------------------------

export async function buildMonthlyExcel(month: string, departmentId?: string): Promise<Buffer> {
  const [{ rows }, dept] = await Promise.all([
    getMonthlyReport(month, departmentId),
    departmentId ? prisma.department.findUnique({ where: { id: departmentId }, select: { name: true } }) : Promise.resolve(null)
  ]);
  const wb = newWorkbook();
  const sheet = new SheetBuilder(wb, `Monthly ${month}`, 14, true);
  sheet.header("Monthly Meal & Cost Report", `${fmtMonth(month)}  |  ${dept ? dept.name : "All departments"}  |  ${rows.length} employees`);

  const columns: XCol[] = [
    { header: "Emp ID", kind: "text" },
    { header: "Name", kind: "text" },
    { header: "Department", kind: "text" },
    { header: "Eligible Days", kind: "int" },
    { header: "Requested", kind: "int" },
    { header: "Served", kind: "int" },
    { header: "Not Served", kind: "int" },
    { header: "Not Taken", kind: "int" },
    { header: "No Response", kind: "int" },
    { header: "Meal Cost (Tk)", kind: "money" },
    { header: "Paid (Tk)", kind: "money" },
    { header: "Outstanding (Tk)", kind: "money" },
    { header: "Credit (Tk)", kind: "money" },
    { header: "Status", kind: "status" }
  ];
  const body = rows.map((r) => [
    r.employeeCode, r.name, r.department, r.eligibleDays, r.requested, r.served, r.notServed, r.notTaken, r.noResponse,
    r.mealCost, r.paid, r.outstanding, r.credit, humanize(r.paymentStatus)
  ]);
  sheet.table(columns, body, {
    total: [
      "Total", "", "",
      sum(rows.map((r) => r.eligibleDays)), sum(rows.map((r) => r.requested)), sum(rows.map((r) => r.served)),
      sum(rows.map((r) => r.notServed)), sum(rows.map((r) => r.notTaken)), sum(rows.map((r) => r.noResponse)),
      sum(rows.map((r) => r.mealCost)), sum(rows.map((r) => r.paid)), sum(rows.map((r) => r.outstanding)), sum(rows.map((r) => r.credit)), ""
    ],
    filter: true,
    freeze: true,
    emptyText: "No employees for this selection."
  });
  sheet.finish();
  return toBuffer(wb);
}

// ---------------------------------------------------------------------------
// Department report
// ---------------------------------------------------------------------------

export async function buildDepartmentExcel(month: string): Promise<Buffer> {
  const rows = await getDepartmentReport(month);
  const wb = newWorkbook();
  const sheet = new SheetBuilder(wb, `Department ${month}`, 9, true);
  sheet.header("Department-wise Meal & Cost Report", `${fmtMonth(month)}  |  ${rows.length} departments`);

  const requested = sum(rows.map((r) => r.requested));
  const served = sum(rows.map((r) => r.served));
  const columns: XCol[] = [
    { header: "Department", kind: "text" },
    { header: "Employees", kind: "int" },
    { header: "Requested", kind: "int" },
    { header: "Served", kind: "int" },
    { header: "Not Served", kind: "int" },
    { header: "Meal Cost (Tk)", kind: "money" },
    { header: "Paid (Tk)", kind: "money" },
    { header: "Outstanding (Tk)", kind: "money" },
    { header: "Consumption", kind: "percent" }
  ];
  sheet.table(
    columns,
    rows.map((r) => [r.department, r.totalEmployees, r.requested, r.served, r.notServed, r.mealCost, r.paid, r.outstanding, r.consumptionPercentage]),
    {
      total: [
        "Total", sum(rows.map((r) => r.totalEmployees)), requested, served, sum(rows.map((r) => r.notServed)),
        sum(rows.map((r) => r.mealCost)), sum(rows.map((r) => r.paid)), sum(rows.map((r) => r.outstanding)),
        requested > 0 ? Math.round((served / requested) * 1000) / 10 : 0
      ],
      filter: true,
      emptyText: "No department data for this month."
    }
  );
  sheet.finish();
  return toBuffer(wb);
}

// ---------------------------------------------------------------------------
// Employee statement
// ---------------------------------------------------------------------------

export async function buildEmployeeBillExcel(employeeId: string, month: string): Promise<Buffer> {
  const bill = await getEmployeeBill(employeeId, month);
  const wb = newWorkbook();
  const sheet = new SheetBuilder(wb, "Statement", 5, false);
  sheet.header(
    "Meal & Payment Statement",
    `${bill.employee.name}  |  ${bill.employee.employeeCode}  |  ${bill.employee.department.name}  |  ${fmtMonth(month)}`
  );

  sheet.section("Summary");
  const s = bill.settlement;
  if (s) {
    sheet.keyValues([
      { label: "Meals Served", value: s.mealsServed, kind: "int" },
      { label: "Meal Cost (Tk)", value: Number(s.mealCost.toString()), kind: "money" },
      { label: "Previous Outstanding (Tk)", value: Number(s.previousOutstanding.toString()), kind: "money" },
      { label: "Paid This Month (Tk)", value: Number(s.paymentsThisMonth.toString()), kind: "money" },
      { label: "Outstanding (Tk)", value: Number(s.outstanding.toString()), kind: "money" },
      { label: "Credit (Tk)", value: Number(s.credit.toString()), kind: "money" },
      { label: "Payment Status", value: humanize(s.paymentStatus), kind: "status" }
    ]);
  } else {
    sheet.table([{ header: "", kind: "text" }], [], { emptyText: "No settlement has been calculated for this month yet." });
  }

  sheet.section(`Meal history (${bill.consumptions.length} records)`);
  sheet.table(
    [
      { header: "Date", kind: "date" },
      { header: "Meal", kind: "text" },
      { header: "Status", kind: "status" },
      { header: "Unit Price (Tk)", kind: "money" },
      { header: "Charge (Tk)", kind: "money" }
    ],
    bill.consumptions.map((c) => [
      c.date,
      c.mealType.name,
      humanize(c.servingStatus),
      c.unitPriceApplied ? Number(c.unitPriceApplied.toString()) : null,
      Number(c.chargeAmount.toString())
    ]),
    {
      total: ["Total", "", "", "", sum(bill.consumptions.map((c) => Number(c.chargeAmount.toString())))],
      emptyText: "No meal records for this month."
    }
  );

  sheet.section(`Payment history (${bill.payments.length} payments)`);
  sheet.table(
    [
      { header: "Date", kind: "date" },
      { header: "Amount (Tk)", kind: "money" },
      { header: "Method", kind: "text" },
      { header: "Reference", kind: "text" },
      { header: "Remarks", kind: "text", maxWidth: 40 }
    ],
    bill.payments.map((p) => [p.paymentDate, Number(p.amount.toString()), humanize(p.method), p.referenceNo || "", p.remarks || ""]),
    {
      total: ["Total", sum(bill.payments.map((p) => Number(p.amount.toString()))), "", "", ""],
      emptyText: "No payments recorded for this month."
    }
  );

  sheet.finish();
  return toBuffer(wb);
}

// ---------------------------------------------------------------------------
// HR Expenses & Funds: Summary / Expenses / Funds sheets
// ---------------------------------------------------------------------------

export async function buildExpensesExcel(filters: ExpenseReportFilters): Promise<Buffer> {
  const data = await getExpenseReportData(filters);
  const wb = newWorkbook();
  const subtitle = [data.periodLabel, data.filterNote].filter((x) => x).join("  |  ");

  // ---- Summary -------------------------------------------------------------
  const summary = new SheetBuilder(wb, "Summary", 6, false);
  summary.header("HR Expenses & Funds Report", subtitle);
  const o = data.summary.overall;
  summary.section("Fund position (all time)");
  summary.keyValues([
    { label: "Taken from Accounts (Tk)", value: o.received, kind: "money" },
    { label: "Returned to Accounts (Tk)", value: o.returned, kind: "money" },
    { label: "Total Spent (Tk)", value: o.spent, kind: "money" },
    { label: "Cash in Hand (Tk)", value: o.cashInHand, kind: "money" },
    { label: "Adjusted by Accounts (Tk)", value: o.adjusted, kind: "money" },
    { label: "Pending Adjustment (Tk)", value: o.pending, kind: "money" }
  ]);

  const m = data.summary.month;
  if (m) {
    summary.section(`${data.periodLabel} activity`);
    summary.keyValues([
      { label: "Taken from Accounts (Tk)", value: m.received, kind: "money" },
      { label: "Returned to Accounts (Tk)", value: m.returned, kind: "money" },
      { label: "Spent (Tk)", value: m.spent, kind: "money" },
      { label: "Adjusted (Tk)", value: m.adjusted, kind: "money" },
      { label: "Pending (Tk)", value: m.pending, kind: "money" }
    ]);
  }

  const cats = data.summary.byCategory;
  const catSpent = sum(cats.map((c) => c.spent));
  summary.section(`Expense by head - ${data.periodLabel}`);
  summary.table(
    [
      { header: "Head", kind: "text" },
      { header: "Entries", kind: "int" },
      { header: "Spent (Tk)", kind: "money" },
      { header: "Adjusted (Tk)", kind: "money" },
      { header: "Pending (Tk)", kind: "money" },
      { header: "Share", kind: "percent" }
    ],
    cats.map((c) => [c.name, c.count, c.spent, c.adjusted, c.pending, catSpent > 0 ? (c.spent / catSpent) * 100 : 0]),
    cats.length > 0
      ? { total: ["Total", sum(cats.map((c) => c.count)), catSpent, sum(cats.map((c) => c.adjusted)), sum(cats.map((c) => c.pending)), catSpent > 0 ? 100 : 0] }
      : { emptyText: "No expenses recorded for this period." }
  );
  summary.finish();

  // ---- Expenses ------------------------------------------------------------
  const exp = new SheetBuilder(wb, "Expenses", 9, true);
  exp.header("Expenses", subtitle);
  exp.table(
    [
      { header: "Date", kind: "date" },
      { header: "Head", kind: "text" },
      { header: "Paid to / place", kind: "text" },
      { header: "Description", kind: "text", maxWidth: 44 },
      { header: "Bill no", kind: "text" },
      { header: "Amount (Tk)", kind: "money" },
      { header: "Adjustment", kind: "status" },
      { header: "Accounts ref", kind: "text" },
      { header: "Adjusted on", kind: "date" }
    ],
    data.expenses.map((e) => [e.date, e.category, e.paidTo, e.description, e.billNo, e.amount, humanize(e.adjustment), e.adjustmentRef, e.adjustedAt]),
    data.expenses.length > 0
      ? { total: ["Total", "", "", "", "", data.expensesTotal, "", "", ""], filter: true, freeze: true }
      : { emptyText: "No expenses match these filters." }
  );
  exp.finish();

  // ---- Funds ---------------------------------------------------------------
  const funds = new SheetBuilder(wb, "Funds", 6, false);
  funds.header("Funds - cash from / to Accounts", subtitle);
  funds.table(
    [
      { header: "Date", kind: "date" },
      { header: "Type", kind: "status" },
      { header: "Amount (Tk)", kind: "money" },
      { header: "Voucher no", kind: "text" },
      { header: "From / to (Accounts)", kind: "text" },
      { header: "Remarks", kind: "text", maxWidth: 44 }
    ],
    data.funds.map((f) => [f.date, humanize(f.type), f.amount, f.voucherNo, f.counterparty, f.remarks]),
    { filter: true, freeze: data.funds.length > 12, emptyText: "No cash received or returned in this period." }
  );
  funds.finish();

  return toBuffer(wb);
}

// ---------------------------------------------------------------------------
// Catering order & delivery statement (quantities only — safe to give the caterer)
// ---------------------------------------------------------------------------

export async function buildCateringExcel(month: string, mealTypeId?: string): Promise<Buffer> {
  const { rows, totals } = await getCateringStatement(month, mealTypeId);
  const wb = newWorkbook();
  const sheet = new SheetBuilder(wb, `Catering ${month}`, 7, false);
  sheet.header("Catering Order & Delivery Statement", `${fmtMonth(month)}  |  quantities only`);

  const delivered = rows.filter((r) => r.status !== "CANCELLED" && r.delivered !== null);
  const shortBy = sum(delivered.map((r) => (r.delivered ?? 0) - r.ordered));
  sheet.table(
    [
      { header: "Date", kind: "date" },
      { header: "Meal", kind: "text" },
      { header: "Ordered", kind: "int" },
      { header: "Delivered", kind: "int" },
      { header: "Difference", kind: "int" },
      { header: "Status", kind: "status" },
      { header: "Remarks", kind: "text", maxWidth: 40 }
    ],
    rows.map((r) => [r.date, r.meal, r.ordered, r.delivered, r.delivered === null ? null : r.delivered - r.ordered, humanize(r.status), r.remarks]),
    {
      total: ["Total", "", totals.ordered, totals.delivered, shortBy, `${totals.orders} orders`, totals.cancelled > 0 ? `${totals.cancelled} cancelled (not counted)` : ""],
      filter: true,
      freeze: rows.length > 12,
      emptyText: "No catering orders in this month."
    }
  );
  sheet.finish();
  return toBuffer(wb);
}
