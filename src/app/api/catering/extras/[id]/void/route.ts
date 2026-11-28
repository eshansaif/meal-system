import { ok, withRoute, requireRole } from "@/lib/api";
import { reasonSchema } from "@/lib/validation";
import { voidMealExtra } from "@/lib/catering";
import { writeAudit } from "@/lib/audit";

/** POST — remove an extra entry (reason required; the record is kept, marked voided). */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = reasonSchema.parse(await req.json());
  const { before, updated } = await voidMealExtra(params.id, body.reason, user.id);
  await writeAudit({ userId: user.id, action: "MEAL_EXTRA_VOID", entity: "MealExtra", entityId: params.id, previousValue: before, newValue: updated, reason: body.reason });
  return ok(updated, "Extra entry removed");
});
