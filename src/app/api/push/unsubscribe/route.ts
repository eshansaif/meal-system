import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { pushUnsubscribeSchema } from "@/lib/validation";

/** POST /api/push/unsubscribe — this phone stops receiving meal alarms. */
export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("EMPLOYEE");
  if (!user.employee) throw new ApiError("Only employee accounts have meal alarms", "NOT_AN_EMPLOYEE", 400);
  const body = pushUnsubscribeSchema.parse(await req.json());
  await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, employeeId: user.employee.id } });
  const devices = await prisma.pushSubscription.count({ where: { employeeId: user.employee.id } });
  return ok({ devices }, "Meal alarms are off for this phone");
});
