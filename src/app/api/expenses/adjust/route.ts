import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { expenseAdjustSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { normalizeDate } from "@/lib/dates";
import { assertNotFuture } from "@/lib/expenses";

/**
 * POST — mark a batch of pending expenses as ADJUSTED by Accounts, with the
 * Accounts voucher / reference number and the adjustment date. Expenses that
 * are already adjusted or voided are skipped (and reported), not errored.
 */
export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = expenseAdjustSchema.parse(await req.json());

  const adjustedAt = normalizeDate(body.adjustedAt);
  assertNotFuture(adjustedAt, "Adjustment date");
  const ids: string[] = Array.from(new Set<string>(body.ids));

  const result = await prisma.expense.updateMany({
    where: { id: { in: ids }, status: "ACTIVE", adjustmentStatus: "PENDING" },
    data: { adjustmentStatus: "ADJUSTED", adjustedAt, adjustmentRef: body.adjustmentRef, adjustedByUserId: user.id }
  });

  if (result.count === 0) {
    throw new ApiError("None of the selected expenses can be adjusted (already adjusted or voided)", "NOTHING_TO_ADJUST", 409);
  }

  const skipped = ids.length - result.count;
  await writeAudit({
    userId: user.id,
    action: "EXPENSE_ADJUST",
    entity: "Expense",
    newValue: { ids, adjustmentRef: body.adjustmentRef, adjustedAt, adjusted: result.count, skipped }
  });

  return ok(
    { adjusted: result.count, skipped },
    skipped > 0 ? `${result.count} marked adjusted, ${skipped} skipped (already adjusted or voided)` : `${result.count} expense(s) marked as adjusted`
  );
});
