"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/Shell";
import { TableSkeleton, StatGridSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet } from "@/lib/apiClient";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function money(n: number | null | undefined): string {
  if (n === null || n === undefined) return "-";
  return `৳${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
const PURPOSE: Record<string, string> = { GUEST: "Guest", RECRUITMENT: "Recruitment", MEETING: "Meeting / event", OTHER: "Other" };

function Stat({ label, value, accent, hint }: { label: string; value: string; accent?: string; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-ink-500">{label}</div>
      <div className={`text-xl font-semibold mt-1 ${accent || "text-ink-900"}`}>{value}</div>
      {hint && <div className="text-[11px] text-ink-400 mt-1">{hint}</div>}
    </div>
  );
}

export default function MealCostsClient({ session }: { session: ServerSession }) {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    apiGet(`/api/meal-costs?month=${month}`).then((r) => {
      if (!cancelled && r.success) setData(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [month]);

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-xl font-semibold text-ink-900">Meal Costs &amp; Subsidy</h1>
        <div className="w-44">
          <input type="month" className="input" value={month} onChange={(ev) => ev.target.value && setMonth(ev.target.value)} aria-label="Month" />
        </div>
      </div>
      <p className="text-sm text-ink-500 mb-5">
        What the company spends on each meal, what employees pay back, and the subsidy the company carries — for {monthLabel(month)}.
      </p>

      {!data ? (
        <>
          <StatGridSkeleton count={3} />
          <TableSkeleton rows={4} cols={7} />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <Stat label="Paid by employees" value={money(data.totals.employeeRevenue)} accent="text-emerald-600" hint="Charges for served meals" />
            <Stat label="Company cost" value={money(data.totals.companyCost)} hint="Caterer orders and bulk purchases" />
            <Stat label="Company carries (subsidy)" value={money(data.totals.subsidy)} accent="text-brand-600" hint="Company cost minus employee payments" />
          </div>

          <div className="card overflow-x-auto mb-4">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Meal</th><th>How it works</th>
                  <th className="text-right">Employee meals</th><th className="text-right">Paid by employees</th>
                  <th className="text-right">Extra meals</th><th className="text-right">Company cost</th><th className="text-right">Company carries</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 ? (
                  <tr><td colSpan={7} className="text-center text-ink-400 py-8">No meal activity this month.</td></tr>
                ) : (
                  data.rows.map((r: any) => (
                    <tr key={r.mealTypeId}>
                      <td className="font-medium">{r.name}</td>
                      <td className="text-xs text-ink-500">
                        {r.supplyMode === "CATERER" ? "Caterer" : "HR purchase"} · {r.employeeBilling === "FREE" ? "Free for employees" : "Employee pays"}
                      </td>
                      <td className="text-right">{r.employeeMeals}</td>
                      <td className="text-right whitespace-nowrap">{money(r.employeeRevenue)}</td>
                      <td className="text-right">
                        {r.extraMeals}
                        {r.extraByPurpose.length > 0 && (
                          <div className="text-[11px] text-ink-400">{r.extraByPurpose.map((x: any) => `${PURPOSE[x.purpose] || x.purpose} ${x.quantity}`).join(" · ")}</div>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">{money(r.companyCost)}</td>
                      <td className="text-right whitespace-nowrap font-medium">
                        {money(r.subsidy)}
                        {r.subsidyPercent !== null && <div className="text-[11px] text-ink-400">{r.subsidyPercent}% of cost</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {data.rows.some((r: any) => r.notes.length > 0) && (
            <div className="space-y-2">
              {data.rows.map((r: any) => r.notes.map((n: string, i: number) => (
                <div key={`${r.mealTypeId}-${i}`} className="rounded-lg bg-amber-50 text-amber-700 text-sm px-3 py-2"><strong>{r.name}:</strong> {n}</div>
              )))}
            </div>
          )}
          <p className="text-xs text-ink-400 mt-4">
            Guest and recruitment meals are part of the catering quantity, so they are already inside the company cost; they are listed under Extra meals for information.
            Employee-wise charges and balances are in Settlement.
          </p>
        </>
      )}
    </Shell>
  );
}
