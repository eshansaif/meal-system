import { ok, withRoute, requireRole, ApiError } from "@/lib/api";
import { isConfigured, sendTestAlert } from "@/lib/reminders";

/** POST /api/push/test — sends a test alert to the employee's own phones, so they can hear and see how it will look. */
export const POST = withRoute(async () => {
  const user = await requireRole("EMPLOYEE");
  if (!user.employee) throw new ApiError("Only employee accounts have meal alarms", "NOT_AN_EMPLOYEE", 400);
  if (!isConfigured()) throw new ApiError("Meal alarms are not set up on the server yet", "PUSH_NOT_CONFIGURED", 503);
  const result = await sendTestAlert(user.employee.id);
  if (result.devices === 0) throw new ApiError("No phone is registered yet — switch the alarms on first", "NO_DEVICE", 409);
  return ok(result, result.delivered > 0 ? `Test alert sent to ${result.delivered} phone(s)` : "The alert could not be delivered — switch the alarms off and on again");
});
