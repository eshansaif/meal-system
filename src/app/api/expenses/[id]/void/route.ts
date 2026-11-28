import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { reasonSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";

/** POST — void an expense (never deleted). Needs a reason; an adjusted expense must be reverted first. */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = reasonSchema.parse(await req.json());

  const before = await prisma.expense.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Expense not found", "NOT_FOUND", 404);
  if (before.status === "VOIDED") throw new ApiError("This expense is already voided", "ALREADY_VOIDED", 409);
  if (before.adjustmentStatus === "ADJUSTED") {
    throw new ApiError("This expense is adjusted with Accounts — revert the adjustment before voiding it", "EXPENSE_ADJUSTED", 409);
  }

  const updated = await prisma.expense.update({
    where: { id: params.id },
    data: { status: "VOIDED", voidReason: body.reason, voidedAt: new Date(), voidedByUserId: user.id }
  });

  await writeAudit({
    userId: user.id,
    action: "EXPENSE_VOID",
    entity: "Expense",
    entityId: params.id,
    previousValue: before,
    newValue: updated,
    reason: body.reason
  });
  return ok(updated, "Expense voided");
});
