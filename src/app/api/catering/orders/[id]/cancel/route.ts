import { ok, withRoute, requireRole } from "@/lib/api";
import { reasonSchema } from "@/lib/validation";
import { cancelCateringOrder } from "@/lib/catering";
import { writeAudit } from "@/lib/audit";

/** POST — HR cancels a sent order (reason required). A delivered order cannot be cancelled. */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = reasonSchema.parse(await req.json());
  const { before, order } = await cancelCateringOrder(params.id, body.reason, user.id);
  await writeAudit({ userId: user.id, action: "CATERING_ORDER_CANCELLED", entity: "CateringOrder", entityId: params.id, previousValue: before, newValue: order, reason: body.reason });
  return ok(order, "Order cancelled");
});
