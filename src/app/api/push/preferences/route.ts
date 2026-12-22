import { prisma } from "@/lib/db";
import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { reminderPrefsSchema } from "@/lib/validation";
import { DEFAULT_PREFS } from "@/lib/reminders";

/** PATCH /api/push/preferences — change when the alarms ring (first / second alarm, and the "keep alerting every minute" window). */
export const PATCH = withRoute(async (req: Request) => {
  const user = await requireRole("EMPLOYEE");
  if (!user.employee) throw new ApiError("Only employee accounts have meal alarms", "NOT_AN_EMPLOYEE", 400);
  const body = reminderPrefsSchema.parse(await req.json());
  const employeeId = user.employee.id;

  const current = await prisma.reminderPreference.findUnique({ where: { employeeId } });
  const next = {
    enabled: body.enabled ?? (current ? current.enabled : DEFAULT_PREFS.enabled),
    alarm1Minutes: body.alarm1Minutes ?? (current ? current.alarm1Minutes : DEFAULT_PREFS.alarm1Minutes),
    alarm2Minutes: body.alarm2Minutes ?? (current ? current.alarm2Minutes : DEFAULT_PREFS.alarm2Minutes),
    continuousMinutes: body.continuousMinutes ?? (current ? current.continuousMinutes : DEFAULT_PREFS.continuousMinutes)
  };

  // The three times must be in order: first alarm, then second alarm, then the every-minute window.
  if (next.alarm2Minutes >= next.alarm1Minutes) {
    throw new ApiError("The second alarm must be closer to the cutoff than the first alarm", "VALIDATION_ERROR", 422);
  }
  if (next.continuousMinutes > next.alarm2Minutes) {
    throw new ApiError("The every-minute alerts must start at or after the second alarm", "VALIDATION_ERROR", 422);
  }

  const saved = await prisma.reminderPreference.upsert({ where: { employeeId }, create: { employeeId, ...next }, update: next });
  return ok(
    { enabled: saved.enabled, alarm1Minutes: saved.alarm1Minutes, alarm2Minutes: saved.alarm2Minutes, continuousMinutes: saved.continuousMinutes },
    "Alarm settings saved"
  );
});
