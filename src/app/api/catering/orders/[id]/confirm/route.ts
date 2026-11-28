import { ok, withRoute, requireRole } from "@/lib/api";
import { confirmCateringOrder } from "@/lib/catering";
import { writeAudit } from "@/lib/audit";

/** POST — the caterer confirms it will supply the ordered quantity. */
export const POST = withRoute(async (_req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("CATERING");
  const { before, order } = await confirmCateringOrder(params.id, user.id);
  await writeAudit({ userId: user.id, action: "CATERING_ORDER_CONFIRMED", entity: "CateringOrder", entityId: params.id, previousValue: before, newValue: order });
  return ok(order, "Order confirmed");
});
