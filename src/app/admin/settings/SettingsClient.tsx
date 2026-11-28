"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Shell from "@/components/Shell";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost, apiPatch } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";
import { TableSkeleton } from "@/components/Skeleton";

function money(n: number | string | null | undefined): string {
  return `৳${Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Preset {
  label: string;
  hint: string;
  supplyMode: string;
  employeeBilling: string;
  trackingMode: string;
}

const PRESETS: Preset[] = [
  { label: "Paid meal", hint: "e.g. half-subsidised lunch from the caterer", supplyMode: "CATERER", employeeBilling: "CHARGED", trackingMode: "PER_EMPLOYEE" },
  { label: "Free meal from caterer", hint: "fully subsidised, employees still respond", supplyMode: "CATERER", employeeBilling: "FREE", trackingMode: "PER_EMPLOYEE" },
  { label: "Free, bought in bulk", hint: "e.g. nasta HR buys; no daily responses", supplyMode: "HR_PURCHASE", employeeBilling: "FREE", trackingMode: "HEADCOUNT" },
  { label: "Free, bought by HR, per employee", hint: "free, but you track who took it", supplyMode: "HR_PURCHASE", employeeBilling: "FREE", trackingMode: "PER_EMPLOYEE" }
];

/** One plain-language sentence describing how a meal currently works. */
function describeProgram(mt: any): string {
  const parts: string[] = [];
  parts.push(mt.supplyMode === "CATERER" ? "Ordered from the caterer" : "Bought by HR");
  parts.push(mt.trackingMode === "PER_EMPLOYEE" ? "employees respond each day and HR marks who was served" : "quantity only, no individual responses");
  if (mt.employeeBilling === "FREE") parts.push("free for employees (fully subsidised)");
  else {
    const price = mt.currentUnitPrice !== null && mt.currentUnitPrice !== undefined ? Number(mt.currentUnitPrice) : null;
    const cost = mt.currentUnitCost !== null && mt.currentUnitCost !== undefined ? Number(mt.currentUnitCost) : null;
    if (price === null) parts.push("employee price not set yet");
    else if (cost !== null && cost > 0) {
      const sub = cost - price;
      parts.push(`employee pays ${money(price)}, company pays the caterer ${money(cost)} (company carries ${money(sub)}, ${Math.round((sub / cost) * 100)}%)`);
    } else parts.push(`employee pays ${money(price)}`);
  }
  return parts.join(" · ");
}

export default function SettingsClient({ session }: { session: ServerSession }) {
  const toast = useToast();
  const [mealTypes, setMealTypes] = useState<any[]>([]);
  const [heads, setHeads] = useState<any[]>([]);
  const [priceFor, setPriceFor] = useState<string | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [newPrice, setNewPrice] = useState({ unitPrice: "", unitCost: "", effectiveFrom: todayStr() });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [mt, ex] = await Promise.all([apiGet("/api/meal-types"), apiGet("/api/expense-categories")]);
    if (mt.success) setMealTypes(mt.data);
    if (ex.success) setHeads(ex.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(id: string, body: Record<string, unknown>, okMessage = "Saved") {
    const res = await apiPatch(`/api/meal-types/${id}`, body);
    if (!res.success) toast(res.message, "error");
    else toast(okMessage);
    load();
  }

  async function openPriceHistory(id: string) {
    setPriceFor(id);
    const res = await apiGet(`/api/meal-types/${id}/price`);
    if (res.success) setHistory(res.data);
  }

  async function submitPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!priceFor) return;
    const mt = mealTypes.find((m) => m.id === priceFor);
    const free = mt && mt.employeeBilling === "FREE";
    const payload: Record<string, unknown> = {
      unitPrice: free ? 0 : newPrice.unitPrice,
      effectiveFrom: newPrice.effectiveFrom
    };
    if (newPrice.unitCost.trim() !== "") payload.unitCost = newPrice.unitCost;
    const res = await apiPost(`/api/meal-types/${priceFor}/price`, payload);
    if (!res.success) {
      toast(res.message, "error");
      return;
    }
    toast("New price period created");
    setNewPrice({ unitPrice: "", unitCost: "", effectiveFrom: todayStr() });
    openPriceHistory(priceFor);
    load();
  }

  const priceMeal = mealTypes.find((m) => m.id === priceFor);
  const priceMealFree = !!priceMeal && priceMeal.employeeBilling === "FREE";

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-2">
        <h1 className="text-xl font-semibold text-ink-900">Settings</h1>
        <Link href="/admin/calendar" className="btn btn-secondary">
          📅 Manage Calendar &amp; Holidays
        </Link>
      </div>
      <p className="text-sm text-ink-500 mb-5">
        Set up how each meal works in your company: who supplies it, whether employees pay, and how it is tracked. Pick a ready-made
        preset, or choose each option yourself.
      </p>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : (
        <div className="space-y-4 mb-8">
          {mealTypes.map((mt) => (
            <div key={mt.id} className="card p-4 sm:p-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-base font-semibold text-ink-900">{mt.name}</h2>
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={mt.isEnabled} onChange={() => patch(mt.id, { isEnabled: !mt.isEnabled }, mt.isEnabled ? "Meal disabled" : "Meal enabled")} />
                    {mt.isEnabled ? "Enabled" : "Disabled"}
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-ink-500">Cutoff time</label>
                  <input
                    type="time"
                    className="input w-32"
                    defaultValue={mt.cutoffTime}
                    onBlur={(ev) => ev.target.value && ev.target.value !== mt.cutoffTime && patch(mt.id, { cutoffTime: ev.target.value }, "Cutoff updated")}
                  />
                </div>
              </div>

              <p className="text-sm text-ink-600 mt-3 rounded-lg bg-ink-50 px-3 py-2">{describeProgram(mt)}</p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
                <div>
                  <label className="label">Who supplies it?</label>
                  <select className="input" value={mt.supplyMode} onChange={(ev) => patch(mt.id, { supplyMode: ev.target.value })}>
                    <option value="CATERER">Ordered from the caterer</option>
                    <option value="HR_PURCHASE">Bought by HR (bulk purchase)</option>
                  </select>
                </div>
                <div>
                  <label className="label">Do employees pay?</label>
                  <select className="input" value={mt.employeeBilling} onChange={(ev) => patch(mt.id, { employeeBilling: ev.target.value })}>
                    <option value="CHARGED">Employee pays the unit price</option>
                    <option value="FREE">Free for employees (fully subsidised)</option>
                  </select>
                </div>
                <div>
                  <label className="label">How is it tracked?</label>
                  <select className="input" value={mt.trackingMode} onChange={(ev) => patch(mt.id, { trackingMode: ev.target.value })}>
                    <option value="PER_EMPLOYEE">Each employee responds</option>
                    <option value="HEADCOUNT">Headcount only</option>
                  </select>
                </div>
              </div>

              {mt.supplyMode === "HR_PURCHASE" && (
                <div className="mt-3 md:w-1/2">
                  <label className="label">Expense head that records this meal&apos;s cost</label>
                  <select
                    className="input"
                    value={mt.expenseCategoryId || ""}
                    onChange={(ev) => patch(mt.id, { expenseCategoryId: ev.target.value || null }, "Expense head linked")}
                  >
                    <option value="">Not linked</option>
                    {heads.map((h) => (
                      <option key={h.id} value={h.id}>{h.name}</option>
                    ))}
                  </select>
                  <p className="text-xs text-ink-400 mt-1">Bulk purchases are recorded under Expenses &amp; Funds; linking the head lets the Meal Costs report show what this meal costs.</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2 items-center">
                <span className="text-xs text-ink-500 mr-1">Quick set-up:</span>
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    className="btn btn-secondary text-xs"
                    title={p.hint}
                    onClick={() => patch(mt.id, { supplyMode: p.supplyMode, employeeBilling: p.employeeBilling, trackingMode: p.trackingMode }, `${mt.name} set to "${p.label}"`)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between flex-wrap gap-2 border-t border-ink-100 pt-3">
                <div className="text-sm text-ink-600">
                  {mt.employeeBilling === "FREE" ? (
                    <span>Employees pay nothing.</span>
                  ) : (
                    <span>Employee price: <strong>{mt.currentUnitPrice !== null && mt.currentUnitPrice !== undefined ? money(mt.currentUnitPrice) : "not set"}</strong></span>
                  )}
                  {mt.currentUnitCost !== null && mt.currentUnitCost !== undefined && (
                    <span className="ml-3">Company cost per meal: <strong>{money(mt.currentUnitCost)}</strong></span>
                  )}
                </div>
                <button className="btn btn-info text-xs" onClick={() => openPriceHistory(mt.id)}>Price history &amp; change price</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {priceFor && priceMeal && (
        <div className="card p-4 sm:p-5 mb-8">
          <h3 className="font-semibold text-ink-900 mb-3">Price history — {priceMeal.name}</h3>
          <div className="overflow-x-auto mb-4">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Effective from</th><th>Effective to</th>
                  <th className="text-right">Employee pays</th><th className="text-right">Company pays</th><th className="text-right">Company carries</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr><td colSpan={6} className="text-center text-ink-400 py-4">No price periods yet.</td></tr>
                ) : (
                  history.map((h) => {
                    const price = Number(h.unitPrice);
                    const cost = h.unitCost !== null && h.unitCost !== undefined ? Number(h.unitCost) : null;
                    return (
                      <tr key={h.id}>
                        <td>{fmtDate(h.effectiveFrom)}</td>
                        <td>{h.effectiveTo ? fmtDate(h.effectiveTo) : "Ongoing"}</td>
                        <td className="text-right">{price === 0 && priceMealFree ? "Free" : money(price)}</td>
                        <td className="text-right">{cost === null ? "-" : money(cost)}</td>
                        <td className="text-right">{cost === null ? "-" : `${money(cost - price)} (${cost > 0 ? Math.round(((cost - price) / cost) * 100) : 0}%)`}</td>
                        <td>{h.effectiveTo ? "Closed" : "Active"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <form onSubmit={submitPrice} className="flex flex-wrap items-end gap-3">
            {!priceMealFree && (
              <div>
                <label className="label">Employee pays (৳)</label>
                <input type="number" step="0.01" min="0.01" required className="input w-36" value={newPrice.unitPrice} onChange={(ev) => setNewPrice({ ...newPrice, unitPrice: ev.target.value })} />
              </div>
            )}
            <div>
              <label className="label">Company pays the caterer (৳, optional)</label>
              <input type="number" step="0.01" min="0" className="input w-44" value={newPrice.unitCost} onChange={(ev) => setNewPrice({ ...newPrice, unitCost: ev.target.value })} />
            </div>
            <div>
              <label className="label">Effective from</label>
              <input type="date" required className="input" value={newPrice.effectiveFrom} onChange={(ev) => setNewPrice({ ...newPrice, effectiveFrom: ev.target.value })} />
            </div>
            <button className="btn btn-success" type="submit">Set new price</button>
          </form>
          <p className="text-xs text-ink-400 mt-2">
            A new price automatically closes the previous period the day before, and meals already served keep the price of their own day.
            Entering what the company pays the caterer lets the Meal Costs report show the subsidy (what the company carries per meal).
          </p>
        </div>
      )}
    </Shell>
  );
}
