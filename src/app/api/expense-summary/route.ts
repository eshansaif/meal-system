import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { getExpenseSummary, isValidMonth } from "@/lib/expenses";

/** GET /api/expense-summary?month=YYYY-MM — fund position, month activity and the per-head breakdown. Omit month for all time. */
export const GET = withRoute(async (req: Request) => {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month") || undefined;
  if (month && !isValidMonth(month)) throw new ApiError("Month must be in YYYY-MM format", "VALIDATION_ERROR", 422);
  return ok(await getExpenseSummary(month));
});
