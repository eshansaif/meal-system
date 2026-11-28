"use client";

import { useEffect, useState, useCallback } from "react";
import Shell from "@/components/Shell";
import Badge from "@/components/Badge";
import { CardSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost, downloadFile } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
}
function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function Modal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="card w-full max-w-md p-5 sm:p-6 max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-semibold text-ink-900 mb-3">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export default function VendorOrdersClient({ session }: { session: ServerSession }) {
  const toast = useToast();
  const [orders, setOrders] = useState<any[] | null>(null);
  const [mealTypes, setMealTypes] = useState<any[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);
  const [deliverTarget, setDeliverTarget] = useState<any>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonth());
  const today = todayStr();

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiGet("/api/catering/vendor-orders"), apiGet("/api/meal-types")]).then(([o, m]) => {
      if (cancelled) return;
      if (o.success) setOrders(o.data);
      else toast(o.message, "error");
      if (m.success) setMealTypes(m.data);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  async function confirmOrder(order: any) {
    setBusyId(order.id);
    const res = await apiPost(`/api/catering/orders/${order.id}/confirm`);
    setBusyId(null);
    if (!res.success) toast(res.message, "error");
    else toast("Order confirmed");
    reload();
  }

  const list = orders ?? [];
  const upcoming = list.filter((o) => dayKey(o.date) >= today && o.status !== "DELIVERED");
  const recent = list.filter((o) => dayKey(o.date) < today || o.status === "DELIVERED").slice().reverse();
  const todays = list.filter((o) => dayKey(o.date) === today && o.status !== "CANCELLED");

  return (
    <Shell role={session.role} name={session.name}>
      <h1 className="text-xl font-semibold text-ink-900 mb-1">Orders &amp; Delivery</h1>
      <p className="text-sm text-ink-500 mb-5">Quantities sent by HR, your confirmation and delivery, and the menu you propose.</p>

      {orders === null ? (
        <CardSkeleton lines={3} />
      ) : (
        <>
          {todays.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              {todays.map((o) => (
                <div key={o.id} className="card p-5 border-brand-200">
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-ink-500">Today · {o.mealTypeName}</div>
                    <Badge status={o.status} />
                  </div>
                  <div className="text-4xl font-bold text-ink-900 mt-2">{o.totalQty}</div>
                  <div className="text-sm text-ink-500">meals to deliver{o.previousQty !== null && o.revision > 0 ? ` (revised from ${o.previousQty})` : ""}</div>
                  {o.menu && <div className="text-sm text-ink-700 mt-2">Menu: {o.menu.items}</div>}
                  <div className="flex gap-2 mt-3 flex-wrap">
                    {o.status === "SENT" && <button className="btn btn-primary" disabled={busyId === o.id} onClick={() => confirmOrder(o)}>Confirm order</button>}
                    {(o.status === "SENT" || o.status === "CONFIRMED") && <button className="btn btn-success" onClick={() => setDeliverTarget(o)}>Mark delivered</button>}
                  </div>
                </div>
              ))}
            </div>
          )}

          <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2">Upcoming orders</h2>
          <div className="card overflow-x-auto mb-6">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Meal</th><th className="text-right">Quantity</th><th>Status</th><th>Menu</th><th>Actions</th></tr></thead>
              <tbody>
                {upcoming.length === 0 ? (
                  <tr><td colSpan={6} className="text-center text-ink-400 py-6">No upcoming orders yet. HR will send the quantity here.</td></tr>
                ) : (
                  upcoming.map((o) => (
                    <tr key={o.id} className={o.status === "CANCELLED" ? "opacity-60" : ""}>
                      <td className="whitespace-nowrap">{fmtDay(o.date)}</td>
                      <td>{o.mealTypeName}</td>
                      <td className="text-right whitespace-nowrap font-medium">
                        {o.totalQty}
                        {o.previousQty !== null && o.revision > 0 && o.status !== "CANCELLED" && <div className="text-xs text-amber-600">revised from {o.previousQty}</div>}
                      </td>
                      <td><Badge status={o.status} />{o.status === "CANCELLED" && o.cancelReason && <div className="text-xs text-ink-400 max-w-[12rem] truncate" title={o.cancelReason}>{o.cancelReason}</div>}</td>
                      <td className="max-w-[16rem]"><div className="truncate" title={o.menu ? o.menu.items : ""}>{o.menu ? o.menu.items : "-"}</div></td>
                      <td>
                        <div className="flex gap-2">
                          {o.status === "SENT" && <button className="btn btn-primary text-xs" disabled={busyId === o.id} onClick={() => confirmOrder(o)}>Confirm</button>}
                          {(o.status === "SENT" || o.status === "CONFIRMED") && <button className="btn btn-success text-xs" onClick={() => setDeliverTarget(o)}>Delivered</button>}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2">Recent deliveries</h2>
          <div className="card overflow-x-auto mb-6">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Meal</th><th className="text-right">Ordered</th><th className="text-right">Delivered</th><th className="text-right">Difference</th><th>Status</th><th>Remarks</th></tr></thead>
              <tbody>
                {recent.length === 0 ? (
                  <tr><td colSpan={7} className="text-center text-ink-400 py-6">Nothing delivered yet.</td></tr>
                ) : (
                  recent.map((o) => {
                    const diff = o.deliveredQty === null ? null : o.deliveredQty - o.totalQty;
                    return (
                      <tr key={o.id} className={o.status === "CANCELLED" ? "opacity-60" : ""}>
                        <td className="whitespace-nowrap">{fmtDay(o.date)}</td>
                        <td>{o.mealTypeName}</td>
                        <td className="text-right">{o.totalQty}</td>
                        <td className="text-right">{o.deliveredQty === null ? "-" : o.deliveredQty}</td>
                        <td className={`text-right ${diff !== null && diff < 0 ? "text-red-600 font-medium" : ""}`}>{diff === null ? "-" : diff > 0 ? `+${diff}` : diff}</td>
                        <td><Badge status={o.status} /></td>
                        <td className="max-w-[16rem]"><div className="truncate" title={o.vendorRemarks || ""}>{o.vendorRemarks || "-"}</div></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <MenuProposal mealTypes={mealTypes} onSaved={reload} />

      <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2 mt-8">Monthly statement</h2>
      <div className="card p-4 flex items-end gap-3 flex-wrap">
        <div className="w-44">
          <label className="label">Month</label>
          <input type="month" className="input" value={month} onChange={(ev) => setMonth(ev.target.value)} />
        </div>
        <button className="btn btn-success" onClick={() => downloadFile(`/api/export/excel?report=catering&month=${month}`)}>⬇ Excel</button>
        <button className="btn btn-purple" onClick={() => downloadFile(`/api/export/pdf?report=catering&month=${month}`)}>⬇ PDF</button>
      </div>

      {deliverTarget && (
        <DeliverModal
          order={deliverTarget}
          onClose={() => setDeliverTarget(null)}
          onDone={(message: string) => {
            setDeliverTarget(null);
            toast(message);
            reload();
          }}
        />
      )}
    </Shell>
  );
}

function DeliverModal({ order, onClose, onDone }: { order: any; onClose: () => void; onDone: (message: string) => void }) {
  const [qty, setQty] = useState(String(order.totalQty));
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = await apiPost(`/api/catering/orders/${order.id}/deliver`, { deliveredQty: qty, remarks });
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onDone(res.message);
  }

  const short = Number(qty) < order.totalQty;
  return (
    <Modal title={`Mark delivered — ${order.mealTypeName}, ${fmtDay(order.date)}`}>
      <form onSubmit={submit} className="space-y-3">
        {error && <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}
        <div>
          <label className="label">Quantity delivered (ordered: {order.totalQty})</label>
          <input type="number" min="0" step="1" required className="input" value={qty} onChange={(ev) => setQty(ev.target.value)} />
        </div>
        {short && qty !== "" && <div className="rounded-lg bg-amber-50 text-amber-700 text-sm px-3 py-2">This is {order.totalQty - Number(qty)} less than ordered. Add a note so HR knows why.</div>}
        <div>
          <label className="label">Remarks (optional)</label>
          <input className="input" maxLength={300} value={remarks} onChange={(ev) => setRemarks(ev.target.value)} placeholder="e.g. 5 packets short, will send tomorrow" />
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving || qty === ""}>{saving ? "Saving…" : "Confirm delivery"}</button>
        </div>
      </form>
    </Modal>
  );
}

function MenuProposal({ mealTypes, onSaved }: { mealTypes: any[]; onSaved: () => void }) {
  const toast = useToast();
  const [mealTypeId, setMealTypeId] = useState("");
  const [date, setDate] = useState(todayStr());
  const [items, setItems] = useState("");
  const [existing, setExisting] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mealTypes.length > 0) setMealTypeId((prev) => prev || mealTypes[0].id);
  }, [mealTypes]);

  useEffect(() => {
    if (!mealTypeId) return;
    let cancelled = false;
    apiGet(`/api/catering/menu?mealTypeId=${mealTypeId}&from=${date}&to=${date}`).then((r) => {
      if (cancelled || !r.success) return;
      const m = r.data.length > 0 ? r.data[0] : null;
      setExisting(m);
      setItems(m ? m.items : "");
    });
    return () => {
      cancelled = true;
    };
  }, [mealTypeId, date]);

  const locked = !!existing && existing.status === "PUBLISHED";

  async function save() {
    setSaving(true);
    const res = await fetch("/api/catering/menu", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mealTypeId, date, items })
    }).then((r) => r.json());
    setSaving(false);
    if (!res.success) toast(res.message, "error");
    else {
      toast("Menu saved — HR will review it");
      onSaved();
    }
  }

  return (
    <div>
      <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2">Propose a menu</h2>
      <div className="card p-4">
        <div className="flex flex-wrap gap-3 mb-3">
          {mealTypes.length > 1 && (
            <div>
              <label className="label">Meal</label>
              <select className="input" value={mealTypeId} onChange={(ev) => setMealTypeId(ev.target.value)}>
                {mealTypes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
          )}
          <div className="w-44">
            <label className="label">Date</label>
            <input type="date" className="input" value={date} min={todayStr()} onChange={(ev) => setDate(ev.target.value)} />
          </div>
          {existing && <div className="self-end pb-2"><Badge status={existing.status} /></div>}
        </div>
        <textarea className="input" rows={2} maxLength={500} value={items} disabled={locked} onChange={(ev) => setItems(ev.target.value)} placeholder="e.g. Rice, chicken curry, dal, salad" />
        {locked ? (
          <p className="text-sm text-ink-500 mt-2">HR has approved and published this menu. Please ask HR if it needs to change.</p>
        ) : (
          <div className="mt-3">
            <button className="btn btn-primary" disabled={saving || items.trim().length < 2 || !mealTypeId} onClick={save}>{saving ? "Saving…" : "Save menu"}</button>
            <span className="text-xs text-ink-400 ml-3">HR decides whether employees see it.</span>
          </div>
        )}
      </div>
    </div>
  );
}
