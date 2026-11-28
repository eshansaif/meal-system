import { ok, withRoute, requireRole } from "@/lib/api";
import { cateringSendSchema } from "@/lib/validation";
import { sendCateringOrder } from "@/lib/catering";
import { writeAudit } from "@/lib/audit";

/**
 * POST /api/catering/orders — HR sends (or re-sends after a change) the quantity for one day.
 * The quantity is the employees taking the meal plus the extras, computed on the server.
 */
export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const body = cateringSendSchema.parse(await req.json());
  const { order, revised, previous } = await sendCateringOrder({ mealTypeId: body.mealTypeId, date: body.date, baseQty: body.baseQty, userId: user.id });

  await writeAudit({
    userId: user.id,
    action: revised ? "CATERING_ORDER_REVISED" : "CATERING_ORDER_SENT",
    entity: "CateringOrder",
    entityId: order.id,
    previousValue: previous,
    newValue: order
  });
  return ok(order, revised ? `Order revised to ${order.totalQty} — the caterer must confirm again` : `Order for ${order.totalQty} sent to the caterer`, 201);
});
