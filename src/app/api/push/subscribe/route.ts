import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { pushSubscribeSchema } from "@/lib/validation";
import { DEFAULT_PREFS } from "@/lib/reminders";

/**
 * POST /api/push/subscribe — this phone agrees to receive meal alarms.
 * A phone is identified by its push endpoint; if a colleague logs in on the
 * same phone later, the subscription simply moves to them.
 */
export const POST = withRoute(async (req: Request) => {
  const user = await requireRole("EMPLOYEE");
  if (!user.employee) throw new ApiError("Only employee accounts have meal alarms", "NOT_AN_EMPLOYEE", 400);
  const body = pushSubscribeSchema.parse(await req.json());
  const employeeId = user.employee.id;

  await prisma.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    create: { employeeId, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent: body.userAgent ?? null },
    update: { employeeId, p256dh: body.keys.p256dh, auth: body.keys.auth, userAgent: body.userAgent ?? null }
  });

  // First time: alarms start switched on with the default schedule; afterwards leave their choices alone.
  const existing = await prisma.reminderPreference.findUnique({ where: { employeeId } });
  if (!existing) {
    await prisma.reminderPreference.create({
      data: { employeeId, enabled: true, alarm1Minutes: DEFAULT_PREFS.alarm1Minutes, alarm2Minutes: DEFAULT_PREFS.alarm2Minutes, continuousMinutes: DEFAULT_PREFS.continuousMinutes }
    });
  } else if (!existing.enabled) {
    await prisma.reminderPreference.update({ where: { employeeId }, data: { enabled: true } });
  }

  const devices = await prisma.pushSubscription.count({ where: { employeeId } });
  return ok({ devices }, "Meal alarms are on for this phone");
});
