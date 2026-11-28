import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { listOrders } from "@/lib/catering";
import { todayInOrgTz, normalizeDate } from "@/lib/dates";

/**
 * GET /api/catering/vendor-orders?from=&to=&mealTypeId= — orders as the caterer sees them:
 * quantities, status, delivery and menu. No employee, payment or price information.
 */
export const GET = withRoute(async (req: Request) => {
  await requireRole("CATERING", "SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const today = todayInOrgTz();
  const defFrom = new Date(today);
  defFrom.setUTCDate(defFrom.getUTCDate() - 30);
  const defTo = new Date(today);
  defTo.setUTCDate(defTo.getUTCDate() + 14);
  const from = searchParams.get("from") ? normalizeDate(searchParams.get("from")!) : defFrom;
  const to = searchParams.get("to") ? normalizeDate(searchParams.get("to")!) : defTo;
  if (to.getTime() - from.getTime() > 1000 * 60 * 60 * 24 * 93) throw new ApiError("Please ask for 93 days or fewer", "RANGE_TOO_LARGE", 422);
  return ok(await listOrders(from, to, searchParams.get("mealTypeId") || undefined));
});
