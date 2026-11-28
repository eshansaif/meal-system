import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { getCateringPlan } from "@/lib/catering";
import { todayInOrgTz, normalizeDate } from "@/lib/dates";

/** GET /api/catering/plan?mealTypeId=&date= — HR's planner for one day: live employee count, extras, order, menu. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const mealTypeId = searchParams.get("mealTypeId");
  if (!mealTypeId) throw new ApiError("mealTypeId is required", "VALIDATION_ERROR", 422);
  const date = searchParams.get("date") ? normalizeDate(searchParams.get("date")!) : todayInOrgTz();
  return ok(await getCateringPlan(mealTypeId, date));
});
