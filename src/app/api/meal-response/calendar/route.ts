import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { getEmployeeCalendar } from "@/lib/employeeCalendar";
import { isValidMonth } from "@/lib/expenses";
import { currentSettlementMonth } from "@/lib/dates";

/** GET /api/meal-response/calendar?month=YYYY-MM — the logged-in employee's own month as a calendar. */
export const GET = withRoute(async (req: Request) => {
  const user = await requireRole("EMPLOYEE");
  if (!user.employee) throw new ApiError("Only employee accounts have a meal calendar", "NOT_AN_EMPLOYEE", 400);
  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month") || currentSettlementMonth();
  if (!isValidMonth(month)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);
  return ok(await getEmployeeCalendar(user.employee.id, month));
});
