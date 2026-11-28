import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { reasonSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";

/** POST — void a fund entry (never deleted). Needs a reason; the cash-in-hand figure updates immediately. */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = reasonSchema.parse(await req.json());

  const before = await prisma.fundTransaction.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError("Fund entry not found", "NOT_FOUND", 404);
  if (before.status === "VOIDED") throw new ApiError("This entry is already voided", "ALREADY_VOIDED", 409);

  const updated = await prisma.fundTransaction.update({
    where: { id: params.id },
    data: { status: "VOIDED", voidReason: body.reason, voidedAt: new Date(), voidedByUserId: user.id }
  });

  await writeAudit({
    userId: user.id,
    action: "FUND_VOID",
    entity: "FundTransaction",
    entityId: params.id,
    previousValue: before,
    newValue: updated,
    reason: body.reason
  });
  return ok(updated, "Fund entry voided");
});
