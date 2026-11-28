"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/Shell";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet } from "@/lib/apiClient";
import { StatGridSkeleton } from "@/components/Skeleton";

export default function HrDashboard({ session }: { session: ServerSession }) {
  const [data, setData] = useState<any>(null);
  const [mealTypes, setMealTypes] = useState<any[]>([]);
  const [mealTypeId, setMealTypeId] = useState("");

  useEffect(() => {
    apiGet("/api/meal-types?onlyEnabled=true").then((r) => {
      const tracked = r.success ? r.data.filter((m: any) => m.trackingMode === "PER_EMPLOYEE") : [];
      setMealTypes(tracked);
      setMealTypeId((prev) => prev || (tracked.find((m: any) => m.code === "LUNCH") || tracked[0] || { id: "" }).id);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    apiGet(`/api/dashboard/hr${mealTypeId ? `?mealTypeId=${mealTypeId}` : ""}`).then((r) => {
      if (!cancelled && r.success) setData(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [mealTypeId]);

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-xl font-semibold text-ink-900">Daily HR Dashboard</h1>
        {mealTypes.length > 1 && (
          <select className="input w-auto" value={mealTypeId} onChange={(e) => setMealTypeId(e.target.value)} aria-label="Meal">
            {mealTypes.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
      </div>
      <p className="text-sm text-ink-500 mb-6">{data ? new Date(data.date).toDateString() : "\u00A0"} · {data?.mealType?.name}</p>

      {!data ? (
        <>
          <StatGridSkeleton count={8} />
          <StatGridSkeleton count={4} />
        </>
      ) : (
        <>
          <SectionTitle>Today’s {data.mealType ? data.mealType.name : "Meal"} — Operational</SectionTitle>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <Stat label="Active Employees" value={data.operational.totalActiveEmployees} />
            <Stat label="Taking Lunch" value={data.operational.taking} accent="text-emerald-600" />
            <Stat label="Not Taking" value={data.operational.notTaking} />
            <Stat label="No Response" value={data.operational.noResponse} accent="text-amber-600" />
            <Stat label="Expected Meals" value={data.operational.expectedMeals} accent="text-brand-600" />
            <Stat label="Served" value={data.operational.served} accent="text-emerald-600" />
            <Stat label="Not Served" value={data.operational.notServed} accent="text-red-600" />
            <Stat label="Extra Meals" value={data.operational.extra} />
          </div>

          <SectionTitle>Financial Summary</SectionTitle>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Stat label="Today's Meal Cost" value={`৳${data.financial.todaysMealCost.toFixed(2)}`} />
            <Stat label="Collected Today" value={`৳${data.financial.collectedToday.toFixed(2)}`} accent="text-emerald-600" />
            <Stat label="Month Outstanding" value={`৳${data.financial.monthOutstanding.toFixed(2)}`} accent="text-red-600" />
            <Stat label="Month Meal Cost" value={`৳${data.financial.monthMealCost.toFixed(2)}`} />
          </div>
        </>
      )}
    </Shell>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-3">{children}</h2>;
}

function Stat({ label, value, accent }: { label: string; value: any; accent?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-ink-500">{label}</div>
      <div className={`text-2xl font-semibold mt-1 ${accent || "text-ink-900"}`}>{value}</div>
    </div>
  );
}
