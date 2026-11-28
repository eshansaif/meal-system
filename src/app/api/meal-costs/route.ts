import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { getMealCostReport } from "@/lib/mealCosts";
import { isValidMonth } from "@/lib/expenses";
import { currentSettlementMonth } from "@/lib/dates";

/** GET /api/meal-costs?month=YYYY-MM — employee revenue vs company cost vs subsidy, per meal type. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month") || currentSettlementMonth();
  if (!isValidMonth(month)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);
  return ok(await getMealCostReport(month));
});
