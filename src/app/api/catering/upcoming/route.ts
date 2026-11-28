import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { getUpcoming } from "@/lib/catering";
import { todayInOrgTz, normalizeDate } from "@/lib/dates";

/** GET /api/catering/upcoming?mealTypeId=&from=&days= — one row per day: planned employees, extras, order status. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const mealTypeId = searchParams.get("mealTypeId");
  if (!mealTypeId) throw new ApiError("mealTypeId is required", "VALIDATION_ERROR", 422);
  const from = searchParams.get("from") ? normalizeDate(searchParams.get("from")!) : todayInOrgTz();
  const days = Math.min(31, Math.max(1, parseInt(searchParams.get("days") || "10", 10)));
  return ok(await getUpcoming(mealTypeId, from, days));
});
