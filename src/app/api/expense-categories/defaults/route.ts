import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { DEFAULT_EXPENSE_CATEGORIES } from "@/lib/expenses";

/** POST — one-click "load suggested heads" (snacks, tea, bills, stationery…). Existing names are skipped, so it is safe to click twice. */
export const POST = withRoute(async () => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const result = await prisma.expenseCategory.createMany({ data: DEFAULT_EXPENSE_CATEGORIES, skipDuplicates: true });
  await writeAudit({
    userId: user.id,
    action: "EXPENSE_CATEGORY_LOAD_DEFAULTS",
    entity: "ExpenseCategory",
    newValue: { created: result.count }
  });
  return ok({ created: result.count }, result.count > 0 ? `${result.count} categories added` : "All suggested categories already exist");
});
