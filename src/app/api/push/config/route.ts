import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { DEFAULT_PREFS, isConfigured } from "@/lib/reminders";

/** GET /api/push/config — what the alarms page needs: the public key, this employee's settings, device count and the cutoffs. */
export const GET = withRoute(async () => {
  const user = await requireRole("EMPLOYEE");
  if (!user.employee) throw new ApiError("Only employee accounts have meal alarms", "NOT_AN_EMPLOYEE", 400);

  const [prefs, devices, mealTypes] = await Promise.all([
    prisma.reminderPreference.findUnique({ where: { employeeId: user.employee.id } }),
    prisma.pushSubscription.count({ where: { employeeId: user.employee.id } }),
    prisma.mealType.findMany({ where: { isEnabled: true, trackingMode: "PER_EMPLOYEE" }, orderBy: { name: "asc" }, select: { id: true, name: true, cutoffTime: true } })
  ]);

  return ok({
    configured: isConfigured(),
    publicKey: isConfigured() ? (process.env.VAPID_PUBLIC_KEY as string) : null,
    preferences: prefs
      ? { enabled: prefs.enabled, alarm1Minutes: prefs.alarm1Minutes, alarm2Minutes: prefs.alarm2Minutes, continuousMinutes: prefs.continuousMinutes }
      : { ...DEFAULT_PREFS, enabled: false },
    devices,
    mealTypes
  });
});
