"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/Shell";
import Badge from "@/components/Badge";
import { Skeleton, StatGridSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
function longDate(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
function money(n: number): string {
  return `৳${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface DayState {
  key: string;
  label: string;
  cls: string;
}

/** How one day looks on the calendar: what was served wins over what the employee answered. */
function stateOf(day: any, meal: any): DayState {
  if (day.holidayLabel) return { key: "holiday", label: "Holiday", cls: "bg-red-50 text-red-700 border-red-100" };
  if (!day.isWorkingDay) return { key: "off", label: "Off", cls: "bg-ink-50 text-ink-400 border-ink-100" };
  if (meal.serving === "SERVED" || meal.serving === "EXTRA") return { key: "served", label: "Served", cls: "bg-emerald-600 text-white border-emerald-600" };
  if (meal.serving === "NOT_SERVED") return { key: "notserved", label: "Not served", cls: "bg-red-100 text-red-700 border-red-200" };
  if (meal.serving === "CANCELLED") return { key: "cancelled", label: "Cancelled", cls: "bg-ink-100 text-ink-500 border-ink-200" };
  if (meal.status === "TAKING") return { key: "taking", label: "Yes", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  if (meal.status === "NOT_TAKING") return { key: "nottaking", label: "No", cls: "bg-ink-100 text-ink-600 border-ink-200" };
  return { key: "none", label: day.date < todayKey() ? "No reply" : "-", cls: "bg-white text-ink-400 border-ink-100" };
}

function Modal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="card w-full max-w-md p-5 sm:p-6 max-h-[90vh] overflow-y-auto">{children}</div>
    </div>
  );
}

export default function MyCalendarClient({ session }: { session: ServerSession }) {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState<any>(null);
  const [mealTypeId, setMealTypeId] = useState("");
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    apiGet(`/api/meal-response/calendar?month=${month}`).then((r) => {
      if (cancelled) return;
      if (r.success) {
        setData(r.data);
        setMealTypeId((prev) => (prev && r.data.mealTypes.some((m: any) => m.id === prev) ? prev : r.data.mealTypes.length > 0 ? (r.data.mealTypes.find((m: any) => m.code === "LUNCH") || r.data.mealTypes[0]).id : ""));
      } else toast(r.message, "error");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, refreshKey]);

  const mealIndex = data ? data.mealTypes.findIndex((m: any) => m.id === mealTypeId) : -1;
  const meal = data && mealIndex >= 0 ? data.mealTypes[mealIndex] : null;
  const days: any[] = data ? data.days : [];
  const mealOf = (day: any) => (mealIndex >= 0 ? day.meals[mealIndex] : null);

  // ---- month summary for the selected meal ----
  let taking = 0;
  let served = 0;
  let notTaking = 0;
  let charged = 0;
  if (meal) {
    for (const day of days) {
      const m = mealOf(day);
      if (!m || !day.isWorkingDay) continue;
      if (m.serving === "SERVED" || m.serving === "EXTRA") served += 1;
      else if (m.status === "TAKING") taking += 1;
      else if (m.status === "NOT_TAKING") notTaking += 1;
      charged += m.charge;
    }
  }

  const selectedDay = selected ? days.find((d) => d.date === selected) : null;
  const selectedMeal = selectedDay ? mealOf(selectedDay) : null;

  async function setAnswer(status: "TAKING" | "NOT_TAKING") {
    if (!selectedDay || !meal) return;
    setBusy(true);
    const res = await apiPost("/api/meal-response", { mealTypeId: meal.id, date: selectedDay.date, status });
    setBusy(false);
    if (!res.success) {
      toast(res.message, "error");
      return;
    }
    toast(status === "TAKING" ? "Marked as taking" : "Marked as not taking");
    setSelected(null);
    setRefreshKey((k) => k + 1);
  }

  // leading blanks so the 1st lands under its weekday
  const lead = days.length > 0 ? days[0].weekday : 0;

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <h1 className="text-xl font-semibold text-ink-900">Meal Calendar</h1>
        <div className="inline-flex rounded-lg border border-ink-200 bg-white p-0.5 text-sm">
          <button className={`px-3 py-1.5 rounded-md font-medium ${view === "calendar" ? "bg-brand-600 text-white" : "text-ink-600"}`} onClick={() => setView("calendar")}>
            Calendar
          </button>
          <button className={`px-3 py-1.5 rounded-md font-medium ${view === "list" ? "bg-brand-600 text-white" : "text-ink-600"}`} onClick={() => setView("list")}>
            List
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1">
          <button className="btn btn-secondary px-3" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
          <div className="min-w-[9.5rem] text-center font-semibold text-ink-900">{monthLabel(month)}</div>
          <button className="btn btn-secondary px-3" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
        </div>
        {month !== currentMonth() && (
          <button className="btn btn-ghost text-sm" onClick={() => setMonth(currentMonth())}>Today</button>
        )}
      </div>

      {data && data.mealTypes.length > 1 && (
        <div className="flex gap-2 mb-3 overflow-x-auto">
          {data.mealTypes.map((m: any) => (
            <button key={m.id} className={`btn whitespace-nowrap ${m.id === mealTypeId ? "btn-primary" : "btn-secondary"}`} onClick={() => setMealTypeId(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
      )}

      {!data ? (
        <>
          <StatGridSkeleton count={4} />
          <div className="card p-3">
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {WEEKDAYS.map((w) => <Skeleton key={w} className="h-3" />)}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 35 }).map((_, i) => <Skeleton key={i} className="aspect-square sm:h-20 sm:aspect-auto rounded-xl" />)}
            </div>
          </div>
        </>
      ) : !meal ? (
        <div className="card p-6 text-sm text-ink-500">No meal needs your response right now.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Summary label="Taking (upcoming)" value={String(taking)} accent="text-emerald-600" />
            <Summary label="Served" value={String(served)} accent="text-ink-900" />
            <Summary label="Not taking" value={String(notTaking)} accent="text-ink-600" />
            <Summary label={meal.employeeBilling === "FREE" ? "Cost to you" : "Charged this month"} value={meal.employeeBilling === "FREE" ? "Free" : money(charged)} accent="text-brand-600" />
          </div>

          {view === "calendar" ? (
            <div className="card p-2 sm:p-4">
              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="text-center text-[11px] font-semibold uppercase tracking-wide text-ink-400 py-1">{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: lead }).map((_, i) => <div key={`b${i}`} />)}
                {days.map((day) => {
                  const m = mealOf(day);
                  const st = stateOf(day, m);
                  const isToday = day.date === todayKey();
                  return (
                    <button
                      key={day.date}
                      onClick={() => setSelected(day.date)}
                      aria-label={`${longDate(day.date)}: ${st.label}`}
                      className={`relative aspect-square sm:aspect-auto sm:min-h-[5.5rem] rounded-xl border p-1.5 sm:p-2 text-left flex flex-col justify-between transition-transform active:scale-95 ${st.cls} ${isToday ? "ring-2 ring-brand-500 ring-offset-1" : ""}`}
                    >
                      <span className="text-sm font-semibold leading-none">{Number(day.date.slice(8))}</span>
                      <span className="text-[10px] sm:text-xs font-medium leading-tight truncate">{day.holidayLabel && day.holidayLabel.length < 14 ? day.holidayLabel : st.label}</span>
                      {m && m.menu && <span className="absolute top-1 right-1.5 text-[10px]" aria-hidden>🍴</span>}
                      {m && m.menu && <span className="hidden sm:block text-[11px] opacity-80 truncate">{m.menu}</span>}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-4 text-[11px] text-ink-500">
                <Legend cls="bg-emerald-600" text="Served" />
                <Legend cls="bg-emerald-200" text="Taking" />
                <Legend cls="bg-ink-300" text="Not taking" />
                <Legend cls="bg-red-200" text="Not served" />
                <Legend cls="bg-red-100" text="Holiday" />
                <Legend cls="bg-ink-100" text="Off day" />
                <span>🍴 Menu published</span>
              </div>
            </div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr><th>Date</th><th>Your answer</th><th>Served</th><th>Charge</th><th>Menu</th></tr>
                </thead>
                <tbody>
                  {days.filter((d) => d.isWorkingDay || d.holidayLabel).map((day) => {
                    const m = mealOf(day);
                    return (
                      <tr key={day.date} className="cursor-pointer" onClick={() => setSelected(day.date)}>
                        <td className="whitespace-nowrap">{new Date(`${day.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })}</td>
                        <td>{day.holidayLabel ? <span className="text-red-600">Holiday · {day.holidayLabel}</span> : <Badge status={m.status} />}</td>
                        <td>{m && m.serving ? <Badge status={m.serving} /> : <span className="text-ink-400">-</span>}</td>
                        <td>{m && m.serving ? (meal.employeeBilling === "FREE" ? "Free" : money(m.charge)) : "-"}</td>
                        <td className="max-w-[16rem]"><div className="truncate" title={m && m.menu ? m.menu : ""}>{m && m.menu ? m.menu : "-"}</div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {selectedDay && meal && selectedMeal && (
        <Modal title={longDate(selectedDay.date)}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-lg font-semibold text-ink-900">{longDate(selectedDay.date)}</div>
              <div className="text-sm text-ink-500">{meal.name}</div>
            </div>
            <button className="p-1 text-ink-400 hover:text-ink-700 text-xl leading-none" onClick={() => setSelected(null)} aria-label="Close">✕</button>
          </div>

          {selectedDay.holidayLabel ? (
            <div className="mt-4 rounded-lg bg-red-50 text-red-700 text-sm px-4 py-3">Holiday — {selectedDay.holidayLabel}. No meal today.</div>
          ) : !selectedDay.isWorkingDay ? (
            <div className="mt-4 rounded-lg bg-ink-100 text-ink-600 text-sm px-4 py-3">This is an off day — no meal is served.</div>
          ) : (
            <div className="mt-4 space-y-3 text-sm">
              <Row label="Your answer"><Badge status={selectedMeal.status} />{selectedMeal.isMonthlyDefault && <span className="ml-2 text-xs text-brand-600">(monthly plan)</span>}</Row>
              <Row label="Served">{selectedMeal.serving ? <Badge status={selectedMeal.serving} /> : <span className="text-ink-400">Not yet</span>}</Row>
              <Row label="Charge">{selectedMeal.serving ? (meal.employeeBilling === "FREE" ? "Free" : money(selectedMeal.charge)) : <span className="text-ink-400">-</span>}</Row>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-ink-400 mb-1">Menu</div>
                {selectedMeal.menu ? <div className="rounded-lg bg-ink-50 px-3 py-2 text-ink-800">{selectedMeal.menu}</div> : <div className="text-ink-400">Not published yet.</div>}
              </div>

              {selectedMeal.isLocked ? (
                <div className="rounded-lg bg-ink-100 text-ink-600 px-4 py-3">This day is locked — the answer can no longer be changed.</div>
              ) : (
                <div className="flex gap-2 pt-1">
                  <button className={`btn flex-1 ${selectedMeal.status === "TAKING" ? "btn-success" : "btn-outline-success"}`} disabled={busy} onClick={() => setAnswer("TAKING")}>
                    ✅ Take
                  </button>
                  <button className={`btn flex-1 ${selectedMeal.status === "NOT_TAKING" ? "btn-danger" : "btn-outline-danger"}`} disabled={busy} onClick={() => setAnswer("NOT_TAKING")}>
                    ✕ Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </Shell>
  );
}

function Summary({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="card p-3">
      <div className="text-[11px] text-ink-500">{label}</div>
      <div className={`text-xl font-semibold mt-0.5 ${accent}`}>{value}</div>
    </div>
  );
}

function Legend({ cls, text }: { cls: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block w-3 h-3 rounded ${cls}`} />
      {text}
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">{label}</span>
      <span className="text-ink-800 text-right">{children}</span>
    </div>
  );
}
