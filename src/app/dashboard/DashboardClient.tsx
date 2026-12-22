"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Shell from "@/components/Shell";
import Badge from "@/components/Badge";
import { apiGet, apiPost } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import { StatGridSkeleton, TableSkeleton, CardSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";

interface MealTypeInfo {
  id: string;
  name: string;
  code: string;
  employeeBilling: string;
  currentUnitPrice: string | null;
}

interface TodayStatus {
  date: string;
  status: "TAKING" | "NOT_TAKING" | "NO_RESPONSE";
  isLocked: boolean;
  cutoffTime: string;
  isHoliday: boolean;
  holidayLabel: string | null;
  menu: string | null;
}

function useCountdown(cutoffTime: string) {
  const [remaining, setRemaining] = useState("");
  useEffect(() => {
    const [h, m] = cutoffTime.split(":").map(Number);
    const tick = () => {
      const now = new Date();
      const cutoff = new Date();
      cutoff.setHours(h, m, 0, 0);
      const diff = cutoff.getTime() - now.getTime();
      if (diff <= 0) {
        setRemaining("closed");
        return;
      }
      const mins = Math.floor(diff / 60000);
      const hrs = Math.floor(mins / 60);
      setRemaining(`${hrs}h ${mins % 60}m`);
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [cutoffTime]);
  return remaining;
}

function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function DashboardClient({ session }: { session: ServerSession }) {
  const [mealTypes, setMealTypes] = useState<MealTypeInfo[] | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [alarmHint, setAlarmHint] = useState(false);

  const loadSummary = useCallback(async () => {
    const dashRes = await apiGet("/api/dashboard/employee");
    if (dashRes.success) setSummary(dashRes.data);
  }, []);

  useEffect(() => {
    apiGet<MealTypeInfo[]>("/api/meal-types?onlyEnabled=true").then((r) => setMealTypes(r.success && r.data ? r.data : []));
    loadSummary();
    // Offer meal alarms to anyone who has none set up yet (only when the server is ready for them).
    apiGet("/api/push/config").then((r) => {
      if (r.success && r.data && r.data.configured && r.data.devices === 0) setAlarmHint(true);
    });
  }, [loadSummary]);

  return (
    <Shell role={session.role} name={session.name}>
      <h1 className="text-xl font-semibold text-ink-900 mb-4">
        {mealTypes && mealTypes.length === 1 ? `Today’s ${mealTypes[0].name}` : "Today’s Meals"}
      </h1>

      {alarmHint && (
        <div className="card p-4 mb-4 bg-brand-50/60 border-brand-100 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-sm text-ink-700">
            <span className="font-semibold text-ink-900">🔔 Get an alarm before the cutoff.</span> Never forget to answer — you can reply Yes / No right from the notification.
          </div>
          <Link href="/account/alerts" className="btn btn-primary whitespace-nowrap">Turn on alarms</Link>
        </div>
      )}

      {mealTypes === null ? (
        <CardSkeleton lines={2} />
      ) : mealTypes.length === 0 ? (
        <div className="card p-6 mb-6 text-sm text-ink-500">No meal needs your response right now.</div>
      ) : (
        mealTypes.map((mt) => <MealSection key={mt.id} mealType={mt} showName={mealTypes.length > 1} onChanged={loadSummary} />)
      )}

      {summary ? (
        <>
          <h2 className="text-lg font-semibold text-ink-900 mb-3 mt-8">Monthly Summary ({summary.month})</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Meals Taken" value={summary.monthlySummary.mealsServed} />
            <StatCard label="Meal Cost" value={`৳${Number(summary.monthlySummary.mealCost).toFixed(2)}`} />
            <StatCard label="Paid" value={`৳${Number(summary.lifetime.totalPaid).toFixed(2)}`} />
            <StatCard
              label="Outstanding"
              value={`৳${Number(summary.lifetime.currentOutstanding).toFixed(2)}`}
              accent={Number(summary.lifetime.currentOutstanding) > 0 ? "text-red-600" : "text-emerald-600"}
            />
          </div>

          <h2 className="text-lg font-semibold text-ink-900 mb-3">Recent Meal History</h2>
          <div className="card overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Meal</th>
                  <th>Status</th>
                  <th>Charge</th>
                </tr>
              </thead>
              <tbody>
                {summary.recentHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center text-ink-400 py-6">
                      No meal history yet.
                    </td>
                  </tr>
                ) : (
                  summary.recentHistory.map((h: any) => (
                    <tr key={h.id}>
                      <td>{new Date(h.date).toDateString()}</td>
                      <td>{h.mealType.name}</td>
                      <td><Badge status={h.servingStatus} /></td>
                      <td>{h.mealType.employeeBilling === "FREE" ? "Free" : `৳${Number(h.chargeAmount).toFixed(2)}`}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <StatGridSkeleton />
          <TableSkeleton rows={5} cols={4} />
        </>
      )}
    </Shell>
  );
}

/** Everything about ONE meal for the employee: today's answer, the whole-month shortcut, and the day-by-day plan. */
function MealSection({ mealType, showName, onChanged }: { mealType: MealTypeInfo; showName: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [today, setToday] = useState<TodayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmMonthPlan, setConfirmMonthPlan] = useState(false);
  // Bumped after any action that changes responses, so the day-by-day list (which fetches its own
  // data) refetches too — otherwise it would show stale statuses until the page was reloaded.
  const [planRefreshKey, setPlanRefreshKey] = useState(0);

  const load = useCallback(async () => {
    const res = await apiGet<TodayStatus>(`/api/meal-response/today?mealTypeId=${mealType.id}`);
    if (res.success) setToday(res.data!);
    setLoading(false);
  }, [mealType.id]);

  useEffect(() => {
    load();
  }, [load]);

  const countdown = useCountdown(today?.cutoffTime || "10:30");

  async function respond(status: "TAKING" | "NOT_TAKING") {
    setSubmitting(true);
    const res = await apiPost("/api/meal-response", { mealTypeId: mealType.id, status });
    setSubmitting(false);
    if (!res.success) {
      toast(res.message, "error");
      return;
    }
    toast("Response saved");
    load();
    setPlanRefreshKey((k) => k + 1);
    onChanged();
  }

  async function planWholeMonth() {
    setConfirmMonthPlan(false);
    const res = await apiPost("/api/meal-response/monthly", { mealTypeId: mealType.id, month: currentMonthStr() });
    if (!res.success) {
      toast(res.message, "error");
      return;
    }
    toast(res.message);
    load();
    setPlanRefreshKey((k) => k + 1);
    onChanged();
  }

  const price =
    mealType.employeeBilling === "FREE"
      ? "Free for employees"
      : mealType.currentUnitPrice !== null
        ? `You pay ৳${Number(mealType.currentUnitPrice).toFixed(2)} per meal`
        : "";

  if (loading) return <CardSkeleton lines={2} />;

  return (
    <div className="mb-6">
      <div className="card p-6 mb-4">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            {showName && <div className="text-base font-semibold text-ink-900 mb-1">{mealType.name}</div>}
            <div className="text-sm text-ink-500">{today ? new Date(today.date).toDateString() : ""}</div>
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              {today && <Badge status={today.isHoliday ? "NO_RESPONSE" : today.status} />}
              {price && <span className="text-xs text-ink-500">{price}</span>}
            </div>
          </div>
          {today && !today.isLocked && !today.isHoliday && (
            <div className="text-sm text-ink-500">
              Response closes at <span className="font-semibold text-ink-800">{today.cutoffTime}</span>
              {countdown !== "closed" && <span className="ml-2 text-brand-600 font-semibold">({countdown} left)</span>}
            </div>
          )}
        </div>

        {today && today.menu && (
          <div className="mt-4 rounded-lg bg-ink-50 px-4 py-3 text-sm">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">Today’s menu</span>
            <div className="text-ink-800 mt-0.5">{today.menu}</div>
          </div>
        )}

        {today?.isHoliday ? (
          <div className="mt-4 rounded-lg bg-amber-50 text-amber-700 text-sm px-4 py-3">
            Today is a holiday ({today.holidayLabel}) — no response is required.
          </div>
        ) : today?.isLocked ? (
          <div className="mt-4 rounded-lg bg-ink-100 text-ink-600 text-sm px-4 py-3">
            Your response for today is locked and can no longer be changed.
          </div>
        ) : (
          <div className="mt-5 flex flex-col sm:flex-row gap-3">
            <button
              disabled={submitting}
              onClick={() => respond("TAKING")}
              className={`btn flex-1 py-3 text-base ${today?.status === "TAKING" ? "btn-success" : "btn-outline-success"}`}
            >
              ✅ YES, I WILL TAKE IT
            </button>
            <button
              disabled={submitting}
              onClick={() => respond("NOT_TAKING")}
              className={`btn flex-1 py-3 text-base ${today?.status === "NOT_TAKING" ? "btn-danger" : "btn-outline-danger"}`}
            >
              ❌ NO, I WILL NOT TAKE IT
            </button>
          </div>
        )}
      </div>

      <div className="card p-5 mb-4 bg-brand-50/50 border-brand-100">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="font-medium text-ink-900">Planning to take {mealType.name.toLowerCase()} all month?</div>
            <p className="text-sm text-ink-500 mt-0.5">
              {'Set every remaining working day this month to "Taking" in one tap. You can still cancel any individual day below, any time before that day\u2019s cutoff.'}
            </p>
          </div>
          <button className="btn btn-primary whitespace-nowrap" onClick={() => setConfirmMonthPlan(true)}>
            📅 Set Whole Month
          </button>
        </div>
      </div>

      <MonthPlan mealTypeId={mealType.id} mealName={mealType.name} onChanged={() => { load(); onChanged(); }} refreshKey={planRefreshKey} />

      <ConfirmDialog
        open={confirmMonthPlan}
        title={`Set the whole month to "Taking ${mealType.name}"?`}
        description="Every remaining working day this month (excluding holidays and any day you have already cancelled yourself) will be set to Taking. You can still cancel individual days afterward, any time before that day’s cutoff."
        confirmLabel="Yes, Plan the Month"
        onConfirm={planWholeMonth}
        onCancel={() => setConfirmMonthPlan(false)}
      />
    </div>
  );
}

function MonthPlan({
  mealTypeId,
  mealName,
  onChanged,
  refreshKey
}: {
  mealTypeId: string;
  mealName: string;
  onChanged: () => void;
  refreshKey: number;
}) {
  const toast = useToast();
  const [days, setDays] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyDate, setBusyDate] = useState<string | null>(null);

  const load = useCallback(async () => {
    const today = new Date();
    const from = today.toISOString().slice(0, 10);
    const monthEnd = new Date(Date.UTC(today.getFullYear(), today.getMonth() + 1, 0));
    const to = monthEnd.toISOString().slice(0, 10);
    const res = await apiGet(`/api/meal-response/range?mealTypeId=${mealTypeId}&from=${from}&to=${to}`);
    if (res.success) setDays(res.data);
    setLoading(false);
  }, [mealTypeId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function setDay(date: string, status: "TAKING" | "NOT_TAKING") {
    setBusyDate(date);
    const res = await apiPost("/api/meal-response", { mealTypeId, date, status });
    setBusyDate(null);
    if (!res.success) {
      toast(res.message, "error");
      return;
    }
    load();
    onChanged();
  }

  const workingDays = days.filter((d) => d.isWorkingDay);

  return (
    <div className="card overflow-x-auto">
      <div className="px-4 py-3 border-b border-ink-100 flex items-center justify-between gap-3">
        <span className="font-medium text-ink-900">This Month’s {mealName} Plan</span>
        <Link href="/my-calendar" className="btn btn-secondary text-xs whitespace-nowrap">📅 Calendar view</Link>
      </div>
      {loading ? (
        <div className="p-2"><TableSkeleton rows={4} cols={3} /></div>
      ) : workingDays.length === 0 ? (
        <div className="p-6 text-center text-ink-400">No remaining working days this month.</div>
      ) : (
        <table className="data-table">
          <thead>
            <tr><th>Date</th><th>Status</th><th>Set as</th></tr>
          </thead>
          <tbody>
            {workingDays.map((d) => (
              <tr key={d.date}>
                <td>
                  {new Date(d.date + "T00:00:00Z").toDateString()}
                  {d.isMonthlyDefault && <span className="ml-2 text-xs text-brand-600">(monthly plan)</span>}
                  {d.menu && <div className="text-xs text-ink-500 mt-0.5 max-w-[18rem] truncate" title={d.menu}>Menu: {d.menu}</div>}
                </td>
                <td><Badge status={d.status} /></td>
                <td>
                  {d.isLocked ? (
                    <span className="text-xs text-ink-400">Locked</span>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        className="btn btn-outline-success text-xs"
                        disabled={busyDate === d.date || d.status === "TAKING"}
                        onClick={() => setDay(d.date, "TAKING")}
                      >
                        ✅ Take
                      </button>
                      <button
                        className="btn btn-outline-danger text-xs"
                        disabled={busyDate === d.date || d.status === "NOT_TAKING"}
                        onClick={() => setDay(d.date, "NOT_TAKING")}
                      >
                        ✕ Cancel
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function StatCard({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-ink-500">{label}</div>
      <div className={`text-xl font-semibold mt-1 ${accent || "text-ink-900"}`}>{value}</div>
    </div>
  );
}
