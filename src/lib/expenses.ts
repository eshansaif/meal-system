import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { ApiError } from "./api";
import { todayInOrgTz } from "./dates";
import { DEFAULT_EXPENSE_CATEGORIES } from "./expenseDefaults";

/**
 * HR Expenses & Funds — shared calculations.
 *
 * Accounting model (petty cash / imprest):
 *   Received (from Accounts) − Returned (to Accounts) − Spent (active expenses) = Cash in Hand
 *   Spent = Adjusted (cleared by Accounts) + Pending (bills not yet adjusted)
 *
 * Voided records are excluded from every figure. All sums are done with
 * Prisma.Decimal and only converted to plain numbers (2 decimals) at the edge.
 */

export { DEFAULT_EXPENSE_CATEGORIES };

const D = (v: Prisma.Decimal | number | string) => new Prisma.Decimal(v);

/** Decimal -> plain number rounded to 2 decimals (money never needs more). */
function n2(d: Prisma.Decimal): number {
  return Math.round(d.toNumber() * 100) / 100;
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

/** [gte, lt) UTC range covering a whole "YYYY-MM" month. */
export function monthBounds(month: string): { gte: Date; lt: Date } {
  const [y, m] = month.split("-").map(Number);
  return { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Trims text; returns null for empty/missing so the DB never stores blank strings. */
export function cleanText(v?: string | null): string | null {
  const t = v ? v.trim() : "";
  return t ? t : null;
}

/** Expense / fund dates describe things that already happened — a future date is almost always a typo. */
export function assertNotFuture(date: Date, label: string): void {
  if (date.getTime() > todayInOrgTz().getTime()) {
    throw new ApiError(`${label} cannot be in the future`, "FUTURE_DATE", 422);
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export interface CategoryBreakdownRow {
  categoryId: string;
  name: string;
  count: number;
  spent: number;
  adjusted: number;
  pending: number;
}

export interface ExpenseSummary {
  overall: {
    received: number;
    returned: number;
    spent: number;
    cashInHand: number;
    adjusted: number;
    pending: number;
  };
  month: {
    month: string;
    received: number;
    returned: number;
    spent: number;
    adjusted: number;
    pending: number;
  } | null;
  byCategory: CategoryBreakdownRow[];
}

async function sumExpenses(where: Prisma.ExpenseWhereInput): Promise<Prisma.Decimal> {
  const agg = await prisma.expense.aggregate({ where, _sum: { amount: true } });
  return D(agg._sum.amount ?? 0);
}

async function sumFunds(type: "RECEIVED" | "RETURNED", range?: { gte: Date; lt: Date }): Promise<Prisma.Decimal> {
  const agg = await prisma.fundTransaction.aggregate({
    where: { type, status: "ACTIVE", ...(range ? { txnDate: range } : {}) },
    _sum: { amount: true }
  });
  return D(agg._sum.amount ?? 0);
}

/** Cash currently in hand (all time). Can be negative if HR has paid out of pocket. */
export async function getCashInHand(): Promise<number> {
  const [received, returned, spent] = await Promise.all([
    sumFunds("RECEIVED"),
    sumFunds("RETURNED"),
    sumExpenses({ status: "ACTIVE" })
  ]);
  return n2(received.minus(returned).minus(spent));
}

/**
 * Overall (all-time) fund position, plus — when `month` is given — that
 * month's activity, plus a per-category breakdown (for the month, or all
 * time when no month is given). Month figures group expenses by the month
 * the expense happened in, not the month Accounts adjusted it.
 */
export async function getExpenseSummary(month?: string): Promise<ExpenseSummary> {
  const [received, returned, spent, adjusted, pending] = await Promise.all([
    sumFunds("RECEIVED"),
    sumFunds("RETURNED"),
    sumExpenses({ status: "ACTIVE" }),
    sumExpenses({ status: "ACTIVE", adjustmentStatus: "ADJUSTED" }),
    sumExpenses({ status: "ACTIVE", adjustmentStatus: "PENDING" })
  ]);

  let monthPart: ExpenseSummary["month"] = null;
  if (month) {
    const range = monthBounds(month);
    const [mReceived, mReturned, mSpent, mAdjusted, mPending] = await Promise.all([
      sumFunds("RECEIVED", range),
      sumFunds("RETURNED", range),
      sumExpenses({ status: "ACTIVE", expenseMonth: month }),
      sumExpenses({ status: "ACTIVE", expenseMonth: month, adjustmentStatus: "ADJUSTED" }),
      sumExpenses({ status: "ACTIVE", expenseMonth: month, adjustmentStatus: "PENDING" })
    ]);
    monthPart = {
      month,
      received: n2(mReceived),
      returned: n2(mReturned),
      spent: n2(mSpent),
      adjusted: n2(mAdjusted),
      pending: n2(mPending)
    };
  }

  const rows = await prisma.expense.findMany({
    where: { status: "ACTIVE", ...(month ? { expenseMonth: month } : {}) },
    select: { categoryId: true, amount: true, adjustmentStatus: true }
  });
  const categories = await prisma.expenseCategory.findMany({ select: { id: true, name: true } });
  const nameById = new Map<string, string>(
    categories.map((c: { id: string; name: string }) => [c.id, c.name] as [string, string])
  );

  const acc = new Map<string, { count: number; spent: Prisma.Decimal; adjusted: Prisma.Decimal; pending: Prisma.Decimal }>();
  for (const r of rows) {
    const cur = acc.get(r.categoryId) ?? { count: 0, spent: D(0), adjusted: D(0), pending: D(0) };
    const amt = D(r.amount);
    cur.count += 1;
    cur.spent = cur.spent.plus(amt);
    if (r.adjustmentStatus === "ADJUSTED") cur.adjusted = cur.adjusted.plus(amt);
    else cur.pending = cur.pending.plus(amt);
    acc.set(r.categoryId, cur);
  }

  const byCategory: CategoryBreakdownRow[] = Array.from(acc.entries())
    .map(([categoryId, v]) => ({
      categoryId,
      name: nameById.get(categoryId) ?? "Unknown",
      count: v.count,
      spent: n2(v.spent),
      adjusted: n2(v.adjusted),
      pending: n2(v.pending)
    }))
    .sort((a, b) => b.spent - a.spent);

  return {
    overall: {
      received: n2(received),
      returned: n2(returned),
      spent: n2(spent),
      cashInHand: n2(received.minus(returned).minus(spent)),
      adjusted: n2(adjusted),
      pending: n2(pending)
    },
    month: monthPart,
    byCategory
  };
}

// ---------------------------------------------------------------------------
// Report data (used by the Excel / PDF exports)
// ---------------------------------------------------------------------------

export interface ExpenseReportFilters {
  month?: string;
  categoryId?: string;
  adjustment?: "PENDING" | "ADJUSTED";
}

export interface ExpenseReportData {
  periodLabel: string;
  filterNote: string;
  summary: ExpenseSummary;
  expenses: {
    date: Date;
    category: string;
    paidTo: string;
    description: string;
    billNo: string;
    amount: number;
    adjustment: string;
    adjustmentRef: string;
    adjustedAt: Date | null;
  }[];
  expensesTotal: number;
  funds: {
    date: Date;
    type: string;
    amount: number;
    voucherNo: string;
    counterparty: string;
    remarks: string;
  }[];
}

export async function getExpenseReportData(filters: ExpenseReportFilters): Promise<ExpenseReportData> {
  const { month, categoryId, adjustment } = filters;
  const summary = await getExpenseSummary(month);

  const expensesRaw = await prisma.expense.findMany({
    where: {
      status: "ACTIVE",
      ...(month ? { expenseMonth: month } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(adjustment ? { adjustmentStatus: adjustment } : {})
    },
    include: { category: { select: { name: true } } },
    orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
    take: 5000
  });

  const fundsRaw = await prisma.fundTransaction.findMany({
    where: { status: "ACTIVE", ...(month ? { txnDate: monthBounds(month) } : {}) },
    orderBy: [{ txnDate: "asc" }, { createdAt: "asc" }],
    take: 5000
  });

  let categoryName: string | null = null;
  if (categoryId) {
    const cat = await prisma.expenseCategory.findUnique({ where: { id: categoryId }, select: { name: true } });
    categoryName = cat ? cat.name : null;
  }

  const notes: string[] = [];
  if (categoryName) notes.push(`Head: ${categoryName}`);
  if (adjustment) notes.push(`Adjustment: ${adjustment === "ADJUSTED" ? "Adjusted only" : "Pending only"}`);

  let total = D(0);
  const expenses = expensesRaw.map((e: any) => {
    total = total.plus(D(e.amount));
    return {
      date: e.expenseDate as Date,
      category: e.category.name as string,
      paidTo: (e.paidTo ?? "") as string,
      description: (e.description ?? "") as string,
      billNo: (e.billNo ?? "") as string,
      amount: n2(D(e.amount)),
      adjustment: e.adjustmentStatus as string,
      adjustmentRef: (e.adjustmentRef ?? "") as string,
      adjustedAt: (e.adjustedAt ?? null) as Date | null
    };
  });

  const funds = fundsRaw.map((f: any) => ({
    date: f.txnDate as Date,
    type: f.type as string,
    amount: n2(D(f.amount)),
    voucherNo: (f.voucherNo ?? "") as string,
    counterparty: (f.counterparty ?? "") as string,
    remarks: (f.remarks ?? "") as string
  }));

  return {
    periodLabel: month ? monthLabel(month) : "All time",
    filterNote: notes.join(" · "),
    summary,
    expenses,
    expensesTotal: n2(total),
    funds
  };
}
