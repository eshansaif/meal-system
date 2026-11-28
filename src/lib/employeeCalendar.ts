import { prisma } from "./db";
import { isPastCutoff } from "./dates";
import { getWorkingDays } from "./orgSettings";
import { monthBounds } from "./expenses";

/**
 * One employee's whole month as a calendar: for every day — is it a working
 * day / holiday, and for every enabled meal their answer, whether it is
 * locked, what was served and charged, and the menu HR has published.
 * Everything is loaded in a handful of queries (not one per day).
 */
export async function getEmployeeCalendar(employeeId: string, month: string) {
  const range = monthBounds(month);
  const mealTypes = await prisma.mealType.findMany({
    where: { isEnabled: true, trackingMode: "PER_EMPLOYEE" },
    orderBy: { name: "asc" }
  });
  const mealIds: string[] = mealTypes.map((m: { id: string }) => m.id);

  const [responses, consumptions, exceptions, workingDays, menus] = await Promise.all([
    prisma.mealResponse.findMany({ where: { employeeId, mealTypeId: { in: mealIds }, date: { gte: range.gte, lt: range.lt } } }),
    prisma.mealConsumption.findMany({
      where: { employeeId, mealTypeId: { in: mealIds }, date: { gte: range.gte, lt: range.lt } },
      select: { mealTypeId: true, date: true, servingStatus: true, chargeAmount: true }
    }),
    prisma.calendarException.findMany({ where: { date: { gte: range.gte, lt: range.lt } } }),
    getWorkingDays(),
    prisma.dailyMenu.findMany({
      where: { mealTypeId: { in: mealIds }, status: "PUBLISHED", date: { gte: range.gte, lt: range.lt } },
      select: { mealTypeId: true, date: true, items: true }
    })
  ]);

  const key = (d: Date) => d.toISOString().slice(0, 10);
  const respBy = new Map<string, any>(responses.map((r: any) => [`${r.mealTypeId}|${key(r.date)}`, r] as [string, any]));
  const consBy = new Map<string, any>(consumptions.map((c: any) => [`${c.mealTypeId}|${key(c.date)}`, c] as [string, any]));
  const menuBy = new Map<string, string>(menus.map((m: any) => [`${m.mealTypeId}|${key(m.date)}`, m.items as string] as [string, string]));
  const exceptionBy = new Map<string, any>(exceptions.map((e: any) => [key(e.date), e] as [string, any]));

  const days = [];
  for (let d = new Date(range.gte); d.getTime() < range.lt.getTime(); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = new Date(d);
    const k = key(date);
    const exception = exceptionBy.get(k);
    const working = exception
      ? exception.type === "HOLIDAY"
        ? false
        : exception.type === "SPECIAL_WORKING_DAY"
          ? true
          : workingDays.includes(date.getUTCDay())
      : workingDays.includes(date.getUTCDay());

    const meals = mealTypes.map((mt: any) => {
      const response = respBy.get(`${mt.id}|${k}`);
      const consumption = consBy.get(`${mt.id}|${k}`);
      return {
        mealTypeId: mt.id as string,
        status: (working ? (response ? response.status : "NO_RESPONSE") : "NO_RESPONSE") as string,
        isLocked: working ? isPastCutoff(date, mt.cutoffTime) || !!(response && response.isLocked) : true,
        isMonthlyDefault: !!(response && response.isMonthlyDefault),
        serving: (consumption ? consumption.servingStatus : null) as string | null,
        charge: consumption ? Number(consumption.chargeAmount.toString()) : 0,
        menu: working ? menuBy.get(`${mt.id}|${k}`) ?? null : null
      };
    });

    days.push({
      date: k,
      weekday: date.getUTCDay(),
      isWorkingDay: working,
      holidayLabel: exception && exception.type === "HOLIDAY" ? ((exception.label ?? "Holiday") as string) : null,
      isSpecialWorkingDay: !!exception && exception.type === "SPECIAL_WORKING_DAY",
      meals
    });
  }

  return {
    month,
    mealTypes: mealTypes.map((m: any) => ({
      id: m.id as string,
      name: m.name as string,
      code: m.code as string,
      employeeBilling: m.employeeBilling as string,
      cutoffTime: m.cutoffTime as string
    })),
    days
  };
}
