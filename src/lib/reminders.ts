import * as webpush from "web-push";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "./db";
import { ORG_TZ, todayInOrgTz } from "./dates";
import { isWorkingDay } from "./orgSettings";

/**
 * Meal alarms.
 *
 * Every minute an external cron calls /api/cron/reminders, which runs
 * runReminders(). For each employee who has switched alarms on, has not yet
 * answered Yes / No for a meal today, and has a phone registered, it sends:
 *   - alarm 1  (default 30 minutes before the cutoff),
 *   - alarm 2  (default 10 minutes before),
 *   - then, if "keep alerting" is on, one alert EVERY minute for the final
 *     N minutes (default 5) — until they decide or the cutoff passes.
 * As soon as the employee answers, nothing more is sent.
 */

export interface ReminderPrefs {
  alarm1Minutes: number;
  alarm2Minutes: number;
  continuousMinutes: number;
}

export const DEFAULT_PREFS: ReminderPrefs & { enabled: boolean } = {
  enabled: true,
  alarm1Minutes: 30,
  alarm2Minutes: 10,
  continuousMinutes: 5
};

export type AlarmKind = "A1" | "A2" | "CONTINUOUS";

export interface DueSlot {
  slot: string;
  kind: AlarmKind;
  /** earlier slots that are no longer worth sending — recorded as done so they never fire late */
  skip: string[];
}

/**
 * Pure decision: which alert (if any) is due right now?
 * `logged` = slots already sent or skipped today for this employee and meal.
 * If a run is late (cron outage, alarms switched on mid-way) the employee gets
 * ONE alert for the situation they are in now — never a burst of old ones.
 */
export function pickSlot(minutesLeft: number, prefs: ReminderPrefs, logged: Set<string>): DueSlot | null {
  if (minutesLeft <= 0) return null;

  if (prefs.continuousMinutes > 0 && minutesLeft <= prefs.continuousMinutes) {
    const slot = `C${minutesLeft}`;
    if (logged.has(slot)) return null;
    return { slot, kind: "CONTINUOUS", skip: ["A1", "A2"] };
  }
  if (minutesLeft <= prefs.alarm2Minutes) {
    if (logged.has("A2")) return null;
    return { slot: "A2", kind: "A2", skip: ["A1"] };
  }
  if (minutesLeft <= prefs.alarm1Minutes) {
    if (logged.has("A1")) return null;
    return { slot: "A1", kind: "A1", skip: [] };
  }
  return null;
}

/** Whole minutes left until a "HH:mm" cutoff, from a "HH:mm:ss" clock reading (rounded up, so 29m40s counts as 30). */
export function minutesUntil(nowHms: string, cutoffHm: string): number {
  const [nh, nm, ns] = nowHms.split(":").map(Number);
  const [ch, cm] = cutoffHm.split(":").map(Number);
  const remainingSeconds = (ch * 60 + cm) * 60 - (nh * 3600 + nm * 60 + (ns || 0));
  return Math.ceil(remainingSeconds / 60);
}

export interface AlarmPayload {
  title: string;
  body: string;
  tag: string;
  mealTypeId: string | null;
  kind: AlarmKind | "TEST";
  url: string;
  urgent: boolean;
}

export function buildPayload(kind: AlarmKind, mealName: string, mealTypeId: string, minutesLeft: number): AlarmPayload {
  const title =
    kind === "A1" ? `⏰ ${mealName}: ${minutesLeft} min left` : kind === "A2" ? `⏰ Only ${minutesLeft} min left for ${mealName}` : `🚨 ${mealName}: ${minutesLeft} min left!`;
  const body = kind === "CONTINUOUS" ? "You have not decided yet — tap Yes or No now." : "Will you take it? Tap Yes or No.";
  return { title, body, tag: `meal-${mealTypeId}`, mealTypeId, kind, url: "/dashboard", urgent: kind !== "A1" };
}

export function isConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function configureWebPush(): void {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", process.env.VAPID_PUBLIC_KEY || "", process.env.VAPID_PRIVATE_KEY || "");
}

interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Sends one payload to one phone. Returns false (and removes the phone) when the browser says the subscription is gone. */
async function pushTo(sub: StoredSubscription, payload: AlarmPayload): Promise<boolean> {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
      TTL: 90, // an alarm is worthless a few minutes late
      urgency: "high"
    });
    await prisma.pushSubscription.update({ where: { id: sub.id }, data: { lastUsedAt: new Date() } });
    return true;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
    }
    return false;
  }
}

/** A test alert to all of one employee's phones. */
export async function sendTestAlert(employeeId: string): Promise<{ devices: number; delivered: number }> {
  if (!isConfigured()) return { devices: 0, delivered: 0 };
  configureWebPush();
  const subs: StoredSubscription[] = await prisma.pushSubscription.findMany({ where: { employeeId } });
  const payload: AlarmPayload = {
    title: "🔔 Smile Meals test alert",
    body: "This is how your meal alarm will look and sound.",
    tag: "meal-test",
    mealTypeId: null,
    kind: "TEST",
    url: "/account/alerts",
    urgent: true
  };
  const results = await Promise.all(subs.map((s) => pushTo(s, payload)));
  return { devices: subs.length, delivered: results.filter((r) => r).length };
}

export interface ReminderRunResult {
  ok: boolean;
  reason?: string;
  meals: number;
  candidates: number;
  alertsSent: number;
  deviceDeliveries: number;
}

/** One cron tick. Safe to run more than once a minute — duplicates are blocked by ReminderLog. */
export async function runReminders(now: Date = new Date()): Promise<ReminderRunResult> {
  const result: ReminderRunResult = { ok: true, meals: 0, candidates: 0, alertsSent: 0, deviceDeliveries: 0 };
  if (!isConfigured()) return { ...result, ok: false, reason: "VAPID keys are not configured" };

  const today = todayInOrgTz();
  if (!(await isWorkingDay(today))) return { ...result, reason: "not a working day" };

  const prefsRows = await prisma.reminderPreference.findMany({ where: { enabled: true } });
  if (prefsRows.length === 0) return { ...result, reason: "nobody has alarms on" };
  const employeeIds: string[] = prefsRows.map((p: { employeeId: string }) => p.employeeId);

  const subRows = await prisma.pushSubscription.findMany({ where: { employeeId: { in: employeeIds } } });
  const subsBy = new Map<string, StoredSubscription[]>();
  for (const s of subRows as (StoredSubscription & { employeeId: string })[]) {
    const list = subsBy.get(s.employeeId) ?? [];
    list.push(s);
    subsBy.set(s.employeeId, list);
  }

  const activeRows = await prisma.employee.findMany({ where: { id: { in: employeeIds }, status: "ACTIVE" }, select: { id: true } });
  const active = new Set<string>(activeRows.map((e: { id: string }) => e.id));

  const nowHms = formatInTimeZone(now, ORG_TZ, "HH:mm:ss");
  configureWebPush();

  const mealTypes = await prisma.mealType.findMany({ where: { isEnabled: true, trackingMode: "PER_EMPLOYEE" } });
  for (const mt of mealTypes) {
    const minutesLeft = minutesUntil(nowHms, mt.cutoffTime);
    if (minutesLeft <= 0 || minutesLeft > 180) continue;
    result.meals += 1;

    const answered = await prisma.mealResponse.findMany({
      where: { mealTypeId: mt.id, date: today, employeeId: { in: employeeIds }, status: { in: ["TAKING", "NOT_TAKING"] } },
      select: { employeeId: true }
    });
    const decided = new Set<string>(answered.map((r: { employeeId: string }) => r.employeeId));

    const logRows = await prisma.reminderLog.findMany({ where: { mealTypeId: mt.id, date: today, employeeId: { in: employeeIds } }, select: { employeeId: true, slot: true } });
    const loggedBy = new Map<string, Set<string>>();
    for (const l of logRows as { employeeId: string; slot: string }[]) {
      const set = loggedBy.get(l.employeeId) ?? new Set<string>();
      set.add(l.slot);
      loggedBy.set(l.employeeId, set);
    }

    for (const p of prefsRows as (ReminderPrefs & { employeeId: string })[]) {
      if (!active.has(p.employeeId) || decided.has(p.employeeId)) continue;
      const subs = subsBy.get(p.employeeId);
      if (!subs || subs.length === 0) continue;
      result.candidates += 1;

      const due = pickSlot(minutesLeft, p, loggedBy.get(p.employeeId) ?? new Set<string>());
      if (!due) continue;

      // Claim the slot first (unique key) — if another run already took it, do nothing.
      try {
        await prisma.reminderLog.create({ data: { employeeId: p.employeeId, mealTypeId: mt.id, date: today, slot: due.slot } });
      } catch {
        continue;
      }
      if (due.skip.length > 0) {
        await prisma.reminderLog.createMany({
          data: due.skip.map((slot) => ({ employeeId: p.employeeId, mealTypeId: mt.id, date: today, slot })),
          skipDuplicates: true
        });
      }

      const payload = buildPayload(due.kind, mt.name as string, mt.id as string, minutesLeft);
      const outcomes = await Promise.all(subs.map((s) => pushTo(s, payload)));
      result.alertsSent += 1;
      result.deviceDeliveries += outcomes.filter((o) => o).length;
    }
  }
  return result;
}
