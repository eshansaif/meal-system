import { ok, withRoute, requireRole } from "@/lib/api";
import { cateringDeliverSchema } from "@/lib/validation";
import { deliverCateringOrder } from "@/lib/catering";
import { writeAudit } from "@/lib/audit";

/** POST — mark an order delivered with the actual quantity. The caterer does this; HR may record it on their behalf. */
export const POST = withRoute(async (req: Request, { params }: { params: { id: string } }) => {
  const user = await requireRole("CATERING", "SUPER_ADMIN", "HR_ADMIN");
  const body = cateringDeliverSchema.parse(await req.json());
  const remarks = body.remarks && body.remarks.trim() ? body.remarks.trim() : null;
  const { before, order } = await deliverCateringOrder(params.id, body.deliveredQty, remarks, user.id);
  await writeAudit({
    userId: user.id,
    action: "CATERING_ORDER_DELIVERED",
    entity: "CateringOrder",
    entityId: params.id,
    previousValue: before,
    newValue: order,
    reason: user.role === "CATERING" ? undefined : "Recorded by HR on behalf of the caterer"
  });
  return ok(order, body.deliveredQty < order.totalQty ? `Delivered ${body.deliveredQty} of ${order.totalQty} — short by ${order.totalQty - body.deliveredQty}` : "Marked as delivered");
});
