import { prisma } from "./db";
import { monthBounds } from "./expenses";

/**
 * Meal cost & subsidy for one month, per meal type.
 *
 *   Employee revenue = what employees were charged (served / extra meals)
 *   Company cost     = CATERER:      Σ (delivered, else ordered, quantity × the company rate that day)
 *                      HR_PURCHASE:  the linked expense head's spending for the month
 *   Subsidy          = Company cost − Employee revenue   (what the company carries)
 *
 * Guest / recruitment extras are part of the catering quantity, so they are
 * already inside the company cost — they are listed separately for information.
 */

export interface MealCostRow {
  mealTypeId: string;
  name: string;
  supplyMode: string;
  employeeBilling: string;
  employeeMeals: number;
  employeeRevenue: number;
  extraMeals: number;
  extraByPurpose: { purpose: string; quantity: number }[];
  orders: number;
  cateredQty: number;
  companyCost: number | null;
  subsidy: number | null;
  subsidyPercent: number | null;
  notes: string[];
}

function n2(x: number): number {
  return Math.round(x * 100) / 100;
}

export async function getMealCostReport(month: string) {
  const range = monthBounds(month);
  const mealTypes = await prisma.mealType.findMany({ orderBy: { name: "asc" } });
  const rows: MealCostRow[] = [];

  for (const mt of mealTypes) {
    const [consumptions, extras, orders, prices] = await Promise.all([
      prisma.mealConsumption.findMany({
        where: { mealTypeId: mt.id, date: { gte: range.gte, lt: range.lt }, servingStatus: { in: ["SERVED", "EXTRA"] } },
        select: { chargeAmount: true }
      }),
      prisma.mealExtra.findMany({ where: { mealTypeId: mt.id, status: "ACTIVE", date: { gte: range.gte, lt: range.lt } }, select: { quantity: true, purpose: true } }),
      prisma.cateringOrder.findMany({ where: { mealTypeId: mt.id, status: { in: ["SENT", "CONFIRMED", "DELIVERED"] }, date: { gte: range.gte, lt: range.lt } } }),
      prisma.mealPriceHistory.findMany({ where: { mealTypeId: mt.id }, orderBy: { effectiveFrom: "asc" } })
    ]);

    const rateOn = (date: Date): number | null => {
      let found: any = null;
      for (const p of prices) {
        if (p.effectiveFrom.getTime() <= date.getTime() && (!p.effectiveTo || p.effectiveTo.getTime() >= date.getTime())) found = p;
      }
      return found && found.unitCost !== null && found.unitCost !== undefined ? Number(found.unitCost.toString()) : null;
    };

    const employeeMeals = consumptions.length;
    const employeeRevenue = n2(consumptions.reduce((s: number, c: any) => s + Number(c.chargeAmount.toString()), 0));

    const byPurpose = new Map<string, number>();
    for (const e of extras) byPurpose.set(e.purpose as string, (byPurpose.get(e.purpose as string) ?? 0) + (e.quantity as number));
    const extraMeals = Array.from(byPurpose.values()).reduce((a, b) => a + b, 0);

    const notes: string[] = [];
    let companyCost: number | null = null;
    let cateredQty = 0;

    if (mt.supplyMode === "CATERER") {
      let cost = 0;
      let missingRate = 0;
      for (const o of orders) {
        const qty = (o.deliveredQty ?? o.totalQty) as number;
        cateredQty += qty;
        const rate = rateOn(o.date);
        if (rate === null) missingRate += 1;
        else cost += qty * rate;
      }
      if (orders.length === 0) {
        notes.push("No catering orders were sent this month, so the company cost is not available.");
      } else {
        companyCost = n2(cost);
        if (missingRate > 0) notes.push(`${missingRate} order(s) have no company cost per meal set, so they are not in the cost. Add it under Settings → Meal types → Price history.`);
      }
    } else if (mt.expenseCategoryId) {
      const agg = await prisma.expense.aggregate({ where: { categoryId: mt.expenseCategoryId, expenseMonth: month, status: "ACTIVE" }, _sum: { amount: true } });
      companyCost = n2(agg._sum.amount ? Number(agg._sum.amount.toString()) : 0);
    } else {
      notes.push("Link an expense head to this meal under Settings → Meal types to see its cost here.");
    }

    const hasActivity = employeeMeals > 0 || extraMeals > 0 || orders.length > 0 || (companyCost !== null && companyCost > 0);
    if (!mt.isEnabled && !hasActivity) continue;

    const subsidy = companyCost === null ? null : n2(companyCost - employeeRevenue);
    rows.push({
      mealTypeId: mt.id,
      name: mt.name as string,
      supplyMode: mt.supplyMode as string,
      employeeBilling: mt.employeeBilling as string,
      employeeMeals,
      employeeRevenue,
      extraMeals,
      extraByPurpose: Array.from(byPurpose.entries()).map(([purpose, quantity]) => ({ purpose, quantity })),
      orders: orders.length,
      cateredQty,
      companyCost,
      subsidy,
      subsidyPercent: subsidy !== null && companyCost !== null && companyCost > 0 ? Math.round((subsidy / companyCost) * 1000) / 10 : null,
      notes
    });
  }

  const known = rows.filter((r) => r.companyCost !== null);
  return {
    month,
    rows,
    totals: {
      employeeRevenue: n2(rows.reduce((s, r) => s + r.employeeRevenue, 0)),
      companyCost: n2(known.reduce((s, r) => s + (r.companyCost ?? 0), 0)),
      subsidy: n2(known.reduce((s, r) => s + (r.subsidy ?? 0), 0))
    }
  };
}
