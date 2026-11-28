import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { reasonSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";

/** POST — revert an "adjusted" expense back to PENDING (e.g. Accounts rejected the bill). Needs a reason; fully audited. */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = reasonSchema.parse(await req.json());

  const before = await prisma.expense.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Expense not found", "NOT_FOUND", 404);
  if (before.status !== "ACTIVE") throw new ApiError("A voided expense has no adjustment to revert", "EXPENSE_VOIDED", 409);
  if (before.adjustmentStatus !== "ADJUSTED") throw new ApiError("This expense is not adjusted", "NOT_ADJUSTED", 409);

  const updated = await prisma.expense.update({
    where: { id: params.id },
    data: { adjustmentStatus: "PENDING", adjustedAt: null, adjustmentRef: null, adjustedByUserId: null }
  });

  await writeAudit({
    userId: user.id,
    action: "EXPENSE_UNADJUST",
    entity: "Expense",
    entityId: params.id,
    previousValue: before,
    newValue: updated,
    reason: body.reason
  });
  return ok(updated, "Adjustment reverted — expense is pending again");
});
