import { prisma } from "./db";
import { ApiError } from "./api";
import { isPastCutoff, normalizeDate, todayInOrgTz } from "./dates";
import { isWorkingDay } from "./orgSettings";
import { monthBounds } from "./expenses";

/**
 * Catering orders, extra (guest / recruitment) quantities and daily menus.
 *
 * The caterer only ever sees QUANTITIES — never an employee name, payment or
 * price. HR decides what is ordered; the caterer confirms and reports delivery.
 */

export const PURPOSE_LABEL: Record<string, string> = {
  GUEST: "Guest",
  RECRUITMENT: "Recruitment / interview",
  MEETING: "Meeting / event",
  OTHER: "Other"
};

const MAX_DAYS_AHEAD = 62;

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/** The meal type must exist and be one the caterer supplies. */
async function getCateredMealType(mealTypeId: string) {
  const mt = await prisma.mealType.findUnique({ where: { id: mealTypeId } });
  if (!mt) throw new ApiError("Meal type not found", "NOT_FOUND", 404);
  if (mt.supplyMode !== "CATERER") {
    throw new ApiError(`${mt.name} is bought by HR, not ordered from the caterer`, "NOT_CATERED", 409);
  }
  return mt;
}

/** Employees (active only) who have answered TAKING for this meal and date. */
export async function countEmployeesTaking(mealTypeId: string, date: Date): Promise<number> {
  return prisma.mealResponse.count({ where: { mealTypeId, date, status: "TAKING", employee: { status: "ACTIVE" } } });
}

// ---------------------------------------------------------------------------
// Planner (HR)
// ---------------------------------------------------------------------------

export async function getCateringPlan(mealTypeId: string, dateInput: Date) {
  const mealType = await getCateredMealType(mealTypeId);
  const date = normalizeDate(dateInput);

  const [taking, extras, order, menu, served, working, activeEmployees] = await Promise.all([
    countEmployeesTaking(mealTypeId, date),
    prisma.mealExtra.findMany({ where: { mealTypeId, date, status: "ACTIVE" }, orderBy: { createdAt: "asc" } }),
    prisma.cateringOrder.findUnique({ where: { mealTypeId_date: { mealTypeId, date } } }),
    prisma.dailyMenu.findUnique({ where: { mealTypeId_date: { mealTypeId, date } } }),
    prisma.mealConsumption.count({ where: { mealTypeId, date, servingStatus: { in: ["SERVED", "EXTRA"] } } }),
    isWorkingDay(date),
    prisma.employee.count({ where: { status: "ACTIVE" } })
  ]);

  const headcount = mealType.trackingMode === "HEADCOUNT";
  const extraTotal = sum(extras.map((e: any) => e.quantity as number));
  const liveEmployeeQty: number | null = headcount ? null : taking;
  const liveTotal: number | null = headcount ? null : taking + extraTotal;

  const outOfSync =
    order !== null &&
    (order.status === "SENT" || order.status === "CONFIRMED") &&
    (headcount ? order.extraQty !== extraTotal : liveTotal !== order.totalQty);

  return {
    mealType: {
      id: mealType.id,
      name: mealType.name,
      cutoffTime: mealType.cutoffTime,
      trackingMode: mealType.trackingMode as string,
      isEnabled: mealType.isEnabled
    },
    date,
    isWorkingDay: working,
    cutoffPassed: isPastCutoff(date, mealType.cutoffTime),
    activeEmployees,
    liveEmployeeQty,
    extraTotal,
    liveTotal,
    extras: extras.map((e: any) => ({
      id: e.id as string,
      quantity: e.quantity as number,
      purpose: e.purpose as string,
      purposeLabel: PURPOSE_LABEL[e.purpose as string] ?? (e.purpose as string),
      note: (e.note ?? null) as string | null
    })),
    order: order
      ? {
          id: order.id as string,
          status: order.status as string,
          employeeQty: order.employeeQty as number,
          extraQty: order.extraQty as number,
          totalQty: order.totalQty as number,
          previousQty: (order.previousQty ?? null) as number | null,
          revision: order.revision as number,
          sentAt: order.sentAt as Date,
          confirmedAt: (order.confirmedAt ?? null) as Date | null,
          deliveredQty: (order.deliveredQty ?? null) as number | null,
          deliveredAt: (order.deliveredAt ?? null) as Date | null,
          vendorRemarks: (order.vendorRemarks ?? null) as string | null,
          cancelReason: (order.cancelReason ?? null) as string | null
        }
      : null,
    outOfSync,
    servedCount: served,
    menu: menu ? { items: menu.items as string, status: menu.status as string, editedBy: menu.editedBy as string } : null
  };
}

/** One row per day for the next `days` days — the "what is coming" table. */
export async function getUpcoming(mealTypeId: string, fromInput: Date, days: number) {
  const mealType = await getCateredMealType(mealTypeId);
  const from = normalizeDate(fromInput);
  const to = new Date(from);
  to.setUTCDate(to.getUTCDate() + days);
  const range = { gte: from, lt: to };

  const [responses, extras, orders, menus] = await Promise.all([
    mealType.trackingMode === "HEADCOUNT"
      ? Promise.resolve([] as any[])
      : prisma.mealResponse.findMany({ where: { mealTypeId, date: range, status: "TAKING", employee: { status: "ACTIVE" } }, select: { date: true } }),
    prisma.mealExtra.findMany({ where: { mealTypeId, date: range, status: "ACTIVE" }, select: { date: true, quantity: true } }),
    prisma.cateringOrder.findMany({ where: { mealTypeId, date: range } }),
    prisma.dailyMenu.findMany({ where: { mealTypeId, date: range } })
  ]);

  const takingBy = new Map<string, number>();
  for (const r of responses) takingBy.set(dayKey(r.date), (takingBy.get(dayKey(r.date)) ?? 0) + 1);
  const extraBy = new Map<string, number>();
  for (const e of extras) extraBy.set(dayKey(e.date), (extraBy.get(dayKey(e.date)) ?? 0) + (e.quantity as number));
  const orderBy = new Map<string, any>(orders.map((o: any) => [dayKey(o.date), o] as [string, any]));
  const menuBy = new Map<string, any>(menus.map((m: any) => [dayKey(m.date), m] as [string, any]));

  const rows = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setUTCDate(d.getUTCDate() + i);
    const key = dayKey(d);
    const working = await isWorkingDay(d);
    const order = orderBy.get(key);
    const menu = menuBy.get(key);
    const taking = takingBy.get(key) ?? 0;
    const extra = extraBy.get(key) ?? 0;
    rows.push({
      date: key,
      isWorkingDay: working,
      employeesPlanned: mealType.trackingMode === "HEADCOUNT" ? null : taking,
      extras: extra,
      orderStatus: order ? (order.status as string) : null,
      orderQty: order ? (order.totalQty as number) : null,
      menuStatus: menu ? (menu.status as string) : null
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export async function sendCateringOrder(p: { mealTypeId: string; date: Date; baseQty?: number; userId: string }) {
  const mealType = await getCateredMealType(p.mealTypeId);
  if (!mealType.isEnabled) throw new ApiError(`${mealType.name} is not enabled`, "MEAL_TYPE_DISABLED", 409);

  const date = normalizeDate(p.date);
  const today = todayInOrgTz();
  if (date.getTime() < today.getTime()) throw new ApiError("You cannot send an order for a past date", "PAST_DATE", 422);
  if (!(await isWorkingDay(date))) throw new ApiError("That date is a holiday or a non-working day", "NON_WORKING_DAY", 409);

  const extras = await prisma.mealExtra.findMany({ where: { mealTypeId: p.mealTypeId, date, status: "ACTIVE" }, select: { quantity: true } });
  const extraQty = sum(extras.map((e: any) => e.quantity as number));

  let employeeQty: number;
  if (mealType.trackingMode === "PER_EMPLOYEE") {
    employeeQty = await countEmployeesTaking(p.mealTypeId, date);
  } else {
    if (p.baseQty === undefined) throw new ApiError("Enter the headcount to order", "VALIDATION_ERROR", 422);
    employeeQty = p.baseQty;
  }

  const totalQty = employeeQty + extraQty;
  if (totalQty <= 0) throw new ApiError("The total quantity is zero — there is nothing to order", "NOTHING_TO_ORDER", 422);

  const existing = await prisma.cateringOrder.findUnique({ where: { mealTypeId_date: { mealTypeId: p.mealTypeId, date } } });
  if (existing && existing.status === "DELIVERED") {
    throw new ApiError("This order has already been delivered and can no longer be changed", "ALREADY_DELIVERED", 409);
  }
  if (existing && existing.status !== "CANCELLED" && existing.employeeQty === employeeQty && existing.extraQty === extraQty) {
    throw new ApiError("Nothing has changed since this order was last sent", "NO_CHANGE", 409);
  }

  if (!existing) {
    const order = await prisma.cateringOrder.create({
      data: { mealTypeId: p.mealTypeId, date, employeeQty, extraQty, totalQty, sentByUserId: p.userId }
    });
    return { order, revised: false, previous: existing };
  }

  const order = await prisma.cateringOrder.update({
    where: { id: existing.id },
    data: {
      employeeQty,
      extraQty,
      totalQty,
      previousQty: existing.status === "CANCELLED" ? null : existing.totalQty,
      revision: existing.revision + 1,
      status: "SENT",
      sentAt: new Date(),
      sentByUserId: p.userId,
      confirmedAt: null,
      confirmedByUserId: null,
      cancelReason: null,
      cancelledAt: null,
      cancelledByUserId: null
    }
  });
  return { order, revised: existing.status !== "CANCELLED", previous: existing };
}

export async function cancelCateringOrder(id: string, reason: string, userId: string) {
  const before = await prisma.cateringOrder.findUnique({ where: { id } });
  if (!before) throw new ApiError("Order not found", "NOT_FOUND", 404);
  if (before.status !== "SENT" && before.status !== "CONFIRMED") {
    throw new ApiError(`A ${String(before.status).toLowerCase()} order cannot be cancelled`, "INVALID_STATE", 409);
  }
  const order = await prisma.cateringOrder.update({
    where: { id },
    data: { status: "CANCELLED", cancelReason: reason, cancelledAt: new Date(), cancelledByUserId: userId }
  });
  return { before, order };
}

export async function confirmCateringOrder(id: string, userId: string) {
  const before = await prisma.cateringOrder.findUnique({ where: { id } });
  if (!before) throw new ApiError("Order not found", "NOT_FOUND", 404);
  if (before.status !== "SENT") {
    throw new ApiError(
      before.status === "CONFIRMED" ? "You have already confirmed this order" : `A ${String(before.status).toLowerCase()} order cannot be confirmed`,
      "INVALID_STATE",
      409
    );
  }
  const order = await prisma.cateringOrder.update({
    where: { id },
    data: { status: "CONFIRMED", confirmedAt: new Date(), confirmedByUserId: userId }
  });
  return { before, order };
}

export async function deliverCateringOrder(id: string, deliveredQty: number, remarks: string | null, userId: string) {
  const before = await prisma.cateringOrder.findUnique({ where: { id } });
  if (!before) throw new ApiError("Order not found", "NOT_FOUND", 404);
  if (before.status !== "SENT" && before.status !== "CONFIRMED") {
    throw new ApiError(`A ${String(before.status).toLowerCase()} order cannot be marked delivered`, "INVALID_STATE", 409);
  }
  const order = await prisma.cateringOrder.update({
    where: { id },
    data: { status: "DELIVERED", deliveredQty, deliveredAt: new Date(), deliveredByUserId: userId, vendorRemarks: remarks }
  });
  return { before, order };
}

/** Orders in a date range, as the caterer sees them: quantities, status, delivery and the menu — nothing else. */
export async function listOrders(fromInput: Date, toInput: Date, mealTypeId?: string) {
  const from = normalizeDate(fromInput);
  const to = normalizeDate(toInput);
  const orders = await prisma.cateringOrder.findMany({
    where: { date: { gte: from, lte: to }, ...(mealTypeId ? { mealTypeId } : {}) },
    include: { mealType: { select: { name: true } } },
    orderBy: [{ date: "asc" }]
  });
  const menus = await prisma.dailyMenu.findMany({ where: { date: { gte: from, lte: to }, ...(mealTypeId ? { mealTypeId } : {}) } });
  const menuBy = new Map<string, any>(menus.map((m: any) => [`${m.mealTypeId}|${dayKey(m.date)}`, m] as [string, any]));

  return orders.map((o: any) => {
    const menu = menuBy.get(`${o.mealTypeId}|${dayKey(o.date)}`);
    return {
      id: o.id as string,
      mealTypeId: o.mealTypeId as string,
      mealTypeName: o.mealType.name as string,
      date: o.date as Date,
      status: o.status as string,
      totalQty: o.totalQty as number,
      previousQty: (o.previousQty ?? null) as number | null,
      revision: o.revision as number,
      sentAt: o.sentAt as Date,
      confirmedAt: (o.confirmedAt ?? null) as Date | null,
      deliveredQty: (o.deliveredQty ?? null) as number | null,
      deliveredAt: (o.deliveredAt ?? null) as Date | null,
      vendorRemarks: (o.vendorRemarks ?? null) as string | null,
      cancelReason: (o.cancelReason ?? null) as string | null,
      menu: menu ? { items: menu.items as string, status: menu.status as string } : null
    };
  });
}

/** Month statement of orders vs deliveries (quantities only) for the caterer / HR. */
export async function getCateringStatement(month: string, mealTypeId?: string) {
  const range = monthBounds(month);
  const orders = await prisma.cateringOrder.findMany({
    where: { date: { gte: range.gte, lt: range.lt }, ...(mealTypeId ? { mealTypeId } : {}) },
    include: { mealType: { select: { name: true } } },
    orderBy: [{ date: "asc" }]
  });
  const rows = orders.map((o: any) => ({
    date: o.date as Date,
    meal: o.mealType.name as string,
    ordered: o.totalQty as number,
    revision: o.revision as number,
    delivered: (o.deliveredQty ?? null) as number | null,
    status: o.status as string,
    remarks: (o.vendorRemarks ?? o.cancelReason ?? "") as string
  }));
  const live = rows.filter((r: { status: string }) => r.status !== "CANCELLED");
  return {
    rows,
    totals: {
      ordered: sum(live.map((r: { ordered: number }) => r.ordered)),
      delivered: sum(live.map((r: { delivered: number | null }) => r.delivered ?? 0)),
      orders: live.length,
      cancelled: rows.length - live.length
    }
  };
}

// ---------------------------------------------------------------------------
// Extras (guests / recruitment / meetings)
// ---------------------------------------------------------------------------

export async function addMealExtra(p: { mealTypeId: string; date: Date; quantity: number; purpose: "GUEST" | "RECRUITMENT" | "MEETING" | "OTHER"; note: string | null; userId: string }) {
  const mealType = await prisma.mealType.findUnique({ where: { id: p.mealTypeId } });
  if (!mealType) throw new ApiError("Meal type not found", "NOT_FOUND", 404);
  const date = normalizeDate(p.date);
  const max = new Date(todayInOrgTz());
  max.setUTCDate(max.getUTCDate() + MAX_DAYS_AHEAD);
  if (date.getTime() > max.getTime()) throw new ApiError(`You can plan extras up to ${MAX_DAYS_AHEAD} days ahead`, "TOO_FAR_AHEAD", 422);

  return prisma.mealExtra.create({
    data: { mealTypeId: p.mealTypeId, date, quantity: p.quantity, purpose: p.purpose, note: p.note, recordedByUserId: p.userId }
  });
}

export async function voidMealExtra(id: string, reason: string, userId: string) {
  const before = await prisma.mealExtra.findUnique({ where: { id } });
  if (!before) throw new ApiError("Extra entry not found", "NOT_FOUND", 404);
  if (before.status === "VOIDED") throw new ApiError("This entry is already removed", "ALREADY_VOIDED", 409);
  const updated = await prisma.mealExtra.update({
    where: { id },
    data: { status: "VOIDED", voidReason: reason, voidedAt: new Date(), voidedByUserId: userId }
  });
  return { before, updated };
}

// ---------------------------------------------------------------------------
// Menus — the caterer proposes, HR approves and decides whether employees see it
// ---------------------------------------------------------------------------

export async function saveMenu(p: {
  mealTypeId: string;
  date: Date;
  items: string;
  role: "HR" | "CATERER";
  userId: string;
  publish?: boolean;
}) {
  const mealType = await prisma.mealType.findUnique({ where: { id: p.mealTypeId } });
  if (!mealType) throw new ApiError("Meal type not found", "NOT_FOUND", 404);
  const date = normalizeDate(p.date);
  if (date.getTime() < todayInOrgTz().getTime() && p.role === "CATERER") {
    throw new ApiError("You cannot change the menu of a past date", "PAST_DATE", 422);
  }

  const existing = await prisma.dailyMenu.findUnique({ where: { mealTypeId_date: { mealTypeId: p.mealTypeId, date } } });
  if (existing && existing.status === "PUBLISHED" && p.role === "CATERER") {
    throw new ApiError("HR has already published this menu. Ask HR to change it.", "MENU_PUBLISHED", 409);
  }

  let status: "DRAFT" | "PUBLISHED" = existing ? (existing.status as "DRAFT" | "PUBLISHED") : "DRAFT";
  let publishedAt: Date | null = existing ? (existing.publishedAt ?? null) : null;
  let publishedByUserId: string | null = existing ? (existing.publishedByUserId ?? null) : null;
  if (p.role === "HR" && p.publish === true) {
    status = "PUBLISHED";
    publishedAt = new Date();
    publishedByUserId = p.userId;
  } else if (p.role === "HR" && p.publish === false) {
    status = "DRAFT";
    publishedAt = null;
    publishedByUserId = null;
  }

  const menu = await prisma.dailyMenu.upsert({
    where: { mealTypeId_date: { mealTypeId: p.mealTypeId, date } },
    create: { mealTypeId: p.mealTypeId, date, items: p.items, status, editedBy: p.role, updatedByUserId: p.userId, publishedAt, publishedByUserId },
    update: { items: p.items, status, editedBy: p.role, updatedByUserId: p.userId, publishedAt, publishedByUserId }
  });
  return { menu, before: existing };
}

/** Menus HR has chosen to show employees, keyed by YYYY-MM-DD, for one meal type. */
export async function getPublishedMenus(mealTypeId: string, from: Date, to: Date): Promise<Map<string, string>> {
  const menus = await prisma.dailyMenu.findMany({
    where: { mealTypeId, status: "PUBLISHED", date: { gte: normalizeDate(from), lte: normalizeDate(to) } },
    select: { date: true, items: true }
  });
  return new Map<string, string>(menus.map((m: any) => [dayKey(m.date), m.items as string] as [string, string]));
}

export async function getMenusForHrOrCaterer(mealTypeId: string, from: Date, to: Date) {
  return prisma.dailyMenu.findMany({
    where: { mealTypeId, date: { gte: normalizeDate(from), lte: normalizeDate(to) } },
    orderBy: { date: "asc" }
  });
}
