"use client";

import { useEffect, useState, useCallback } from "react";
import Shell from "@/components/Shell";
import Badge from "@/components/Badge";
import ConfirmDialog from "@/components/ConfirmDialog";
import { TableSkeleton, CardSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost, downloadFile } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";

const PURPOSES = [
  ["GUEST", "Guest"],
  ["RECRUITMENT", "Recruitment / interview"],
  ["MEETING", "Meeting / event"],
  ["OTHER", "Other"]
];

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
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
}
function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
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

export default function CateringClient({ session }: { session: ServerSession }) {
  const toast = useToast();
  const [mealTypes, setMealTypes] = useState<any[] | null>(null);
  const [mealTypeId, setMealTypeId] = useState("");
  const [date, setDate] = useState(todayStr());
  const [plan, setPlan] = useState<any>(null);
  const [upcoming, setUpcoming] = useState<any[] | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  // One refresh key for everything on this page: the planner and the upcoming table fetch
  // separately, so after ANY change (extra added, order sent, menu saved) both must reload.
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  const [baseQty, setBaseQty] = useState("");
  const [menuText, setMenuText] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<any>(null);
  const [sending, setSending] = useState(false);
  const [month, setMonth] = useState(currentMonth());

  useEffect(() => {
    apiGet("/api/meal-types?onlyEnabled=true").then((r) => {
      const catered = r.success ? r.data.filter((m: any) => m.supplyMode === "CATERER") : [];
      setMealTypes(catered);
      if (catered.length > 0) setMealTypeId((prev) => prev || (catered.find((m: any) => m.code === "LUNCH") || catered[0]).id);
    });
  }, []);

  useEffect(() => {
    if (!mealTypeId) return;
    let cancelled = false;
    setLoadingPlan(true);
    Promise.all([
      apiGet(`/api/catering/plan?mealTypeId=${mealTypeId}&date=${date}`),
      apiGet(`/api/catering/upcoming?mealTypeId=${mealTypeId}&from=${date}&days=10`)
    ]).then(([p, u]) => {
      if (cancelled) return;
      if (p.success) {
        setPlan(p.data);
        setMenuText(p.data.menu ? p.data.menu.items : "");
        setBaseQty((prev) => (prev !== "" ? prev : String(p.data.order ? p.data.order.employeeQty : p.data.activeEmployees)));
      } else toast(p.message, "error");
      if (u.success) setUpcoming(u.data);
      setLoadingPlan(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mealTypeId, date, refreshKey]);

  const headcount = !!plan && plan.mealType.trackingMode === "HEADCOUNT";
  const employeeQty = !plan ? 0 : headcount ? Number(baseQty) || 0 : plan.liveEmployeeQty;
  const total = !plan ? 0 : employeeQty + plan.extraTotal;
  const order = plan ? plan.order : null;
  const activeOrder = !!order && (order.status === "SENT" || order.status === "CONFIRMED");

  async function sendOrder() {
    if (!plan) return;
    setSending(true);
    const payload: Record<string, unknown> = { mealTypeId, date };
    if (headcount) payload.baseQty = Number(baseQty) || 0;
    const res = await apiPost("/api/catering/orders", payload);
    setSending(false);
    if (!res.success) toast(res.message, "error");
    else toast(res.message);
    reload();
  }

  async function cancelOrder(reason?: string) {
    if (!order) return;
    const res = await apiPost(`/api/catering/orders/${order.id}/cancel`, { reason });
    if (!res.success) toast(res.message, "error");
    else toast("Order cancelled");
    setCancelOpen(false);
    reload();
  }

  async function removeExtra(reason?: string) {
    if (!removeTarget) return;
    const res = await apiPost(`/api/catering/extras/${removeTarget.id}/void`, { reason });
    if (!res.success) toast(res.message, "error");
    else toast("Extra entry removed");
    setRemoveTarget(null);
    reload();
  }

  function putMenu(publish: boolean | undefined) {
    return fetch("/api/catering/menu", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mealTypeId, date, items: menuText, ...(publish === undefined ? {} : { publish }) })
    }).then((r) => r.json());
  }

  async function saveMenu(publish: boolean | undefined) {
    const res = await putMenu(publish);
    if (!res.success) toast(res.message, "error");
    else toast(res.message);
    reload();
  }

  if (mealTypes !== null && mealTypes.length === 0) {
    return (
      <Shell role={session.role} name={session.name}>
        <h1 className="text-xl font-semibold text-ink-900 mb-3">Catering &amp; Menu</h1>
        <div className="card p-5 text-sm text-ink-600">
          No enabled meal is set to be <strong>ordered from the caterer</strong>. Open Settings and choose &ldquo;Ordered from the caterer&rdquo; for the meal (for example Lunch), then come back here.
        </div>
      </Shell>
    );
  }

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-xl font-semibold text-ink-900">Catering &amp; Menu</h1>
        <div className="flex items-center gap-2 flex-wrap">
          {mealTypes && mealTypes.length > 1 && (
            <select className="input w-auto" value={mealTypeId} onChange={(ev) => { setMealTypeId(ev.target.value); setBaseQty(""); }}>
              {mealTypes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <div className="w-44">
            <input type="date" className="input" value={date} onChange={(ev) => { setDate(ev.target.value); setBaseQty(""); }} aria-label="Date" />
          </div>
        </div>
      </div>
      <p className="text-sm text-ink-500 mb-5">
        Decide the quantity, add guest / recruitment meals, send the order to the caterer and choose the menu. The caterer only ever sees quantities.
      </p>

      {loadingPlan && !plan ? (
        <CardSkeleton lines={4} />
      ) : plan ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
          {/* ---------------- quantity + order ---------------- */}
          <div className="card p-5 lg:col-span-2">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <div className="font-semibold text-ink-900">{plan.mealType.name} · {fmtDay(date)}</div>
              {plan.isWorkingDay ? (
                <span className={`badge ${plan.cutoffPassed ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                  {plan.cutoffPassed ? "Employee responses are final" : `Provisional until ${plan.mealType.cutoffTime}`}
                </span>
              ) : (
                <span className="badge bg-red-100 text-red-700">Holiday / non-working day</span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="rounded-lg bg-ink-50 p-3">
                <div className="text-xs text-ink-500">{headcount ? "Headcount" : "Employees taking"}</div>
                {headcount ? (
                  <input type="number" min="0" className="input mt-1" value={baseQty} onChange={(ev) => setBaseQty(ev.target.value)} aria-label="Headcount" />
                ) : (
                  <div className="text-2xl font-semibold text-ink-900 mt-1">{plan.liveEmployeeQty}</div>
                )}
              </div>
              <div className="rounded-lg bg-ink-50 p-3">
                <div className="text-xs text-ink-500">Extra meals</div>
                <div className="text-2xl font-semibold text-ink-900 mt-1">{plan.extraTotal}</div>
              </div>
              <div className="rounded-lg bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Total to order</div>
                <div className="text-2xl font-semibold text-brand-700 mt-1">{total}</div>
              </div>
            </div>

            {plan.outOfSync && order && (
              <div className="rounded-lg bg-amber-50 text-amber-700 text-sm px-3 py-2 mb-3">
                The quantity changed after you sent the order: sent <strong>{order.totalQty}</strong>, now <strong>{total}</strong>. Re-send so the caterer prepares the right amount.
              </div>
            )}

            {!order || order.status === "CANCELLED" ? (
              <div className="flex items-center gap-3 flex-wrap">
                <button className="btn btn-success" disabled={sending || total <= 0 || !plan.isWorkingDay} onClick={sendOrder}>
                  🚚 Send {total} to the caterer
                </button>
                {order && order.status === "CANCELLED" && <span className="text-sm text-ink-500">Previous order cancelled{order.cancelReason ? `: ${order.cancelReason}` : ""}.</span>}
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3 flex-wrap mb-2">
                  <Badge status={order.status} />
                  <span className="text-sm text-ink-600">
                    Ordered <strong>{order.totalQty}</strong> ({order.employeeQty} employees + {order.extraQty} extra) · sent {fmtDateTime(order.sentAt)}
                    {order.revision > 0 && order.previousQty !== null ? ` · revised from ${order.previousQty}` : ""}
                  </span>
                </div>
                {activeOrder && (
                  <div className="flex gap-2 flex-wrap">
                    {plan.outOfSync && (
                      <button className="btn btn-warning" disabled={sending} onClick={sendOrder}>↻ Re-send revised order ({total})</button>
                    )}
                    <button className="btn btn-outline-danger" onClick={() => setCancelOpen(true)}>Cancel order</button>
                    {order.status === "CONFIRMED" && order.confirmedAt && <span className="text-sm text-ink-500 self-center">Confirmed {fmtDateTime(order.confirmedAt)}</span>}
                  </div>
                )}
                {order.status === "DELIVERED" && (
                  <div className="grid grid-cols-3 gap-3 mt-2">
                    <div className="rounded-lg bg-ink-50 p-3"><div className="text-xs text-ink-500">Ordered</div><div className="text-xl font-semibold">{order.totalQty}</div></div>
                    <div className="rounded-lg bg-ink-50 p-3">
                      <div className="text-xs text-ink-500">Delivered</div>
                      <div className={`text-xl font-semibold ${order.deliveredQty < order.totalQty ? "text-red-600" : "text-emerald-600"}`}>{order.deliveredQty}</div>
                    </div>
                    <div className="rounded-lg bg-ink-50 p-3"><div className="text-xs text-ink-500">Served to employees</div><div className="text-xl font-semibold">{plan.servedCount}</div></div>
                  </div>
                )}
                {order.vendorRemarks && <p className="text-sm text-ink-600 mt-2">Caterer&apos;s note: {order.vendorRemarks}</p>}
              </div>
            )}
          </div>

          {/* ---------------- extras ---------------- */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="font-semibold text-ink-900">Extra meals</div>
              <button className="btn btn-success text-xs" onClick={() => setShowExtra(true)}>+ Add</button>
            </div>
            <p className="text-xs text-ink-400 mb-2">For guests, recruitment interviews, meetings — not charged to any employee.</p>
            {plan.extras.length === 0 ? (
              <div className="text-sm text-ink-400 py-2">No extra meals for this day.</div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {plan.extras.map((x: any) => (
                  <li key={x.id} className="py-2 flex items-start justify-between gap-2">
                    <div className="text-sm">
                      <div className="font-medium text-ink-900">{x.quantity} · {x.purposeLabel}</div>
                      {x.note && <div className="text-xs text-ink-500">{x.note}</div>}
                    </div>
                    <button className="btn btn-outline-danger text-xs" onClick={() => setRemoveTarget(x)}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* ---------------- menu ---------------- */}
          <div className="card p-5 lg:col-span-3">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
              <div className="font-semibold text-ink-900">Menu for {fmtDay(date)}</div>
              <div className="flex items-center gap-2">
                {plan.menu ? <Badge status={plan.menu.status} /> : <span className="text-xs text-ink-400">No menu yet</span>}
                {plan.menu && <span className="text-xs text-ink-400">last edited by {plan.menu.editedBy === "CATERER" ? "the caterer" : "HR"}</span>}
              </div>
            </div>
            <textarea className="input" rows={2} maxLength={500} value={menuText} onChange={(ev) => setMenuText(ev.target.value)} placeholder="e.g. Rice, chicken curry, dal, salad" />
            <div className="flex gap-2 flex-wrap mt-3">
              <button className="btn btn-primary" disabled={menuText.trim().length < 2} onClick={() => saveMenu(true)}>Save &amp; show to employees</button>
              <button className="btn btn-secondary" disabled={menuText.trim().length < 2} onClick={() => saveMenu(false)}>Save as draft (hidden)</button>
              {plan.menu && plan.menu.status === "PUBLISHED" && (
                <button className="btn btn-outline-danger" onClick={() => saveMenu(false)}>Hide from employees</button>
              )}
            </div>
            <p className="text-xs text-ink-400 mt-2">The caterer can propose a menu; employees only see it after you choose &ldquo;Show to employees&rdquo;.</p>
          </div>
        </div>
      ) : null}

      {/* ---------------- upcoming ---------------- */}
      <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2">Next 10 days</h2>
      {upcoming === null ? (
        <TableSkeleton rows={5} cols={6} />
      ) : (
        <div className="card overflow-x-auto mb-8">
          <table className="data-table">
            <thead>
              <tr><th>Day</th><th className="text-right">Employees planned</th><th className="text-right">Extras</th><th>Order</th><th>Menu</th></tr>
            </thead>
            <tbody>
              {upcoming.map((u) => (
                <tr key={u.date} className={`cursor-pointer ${u.date === date ? "bg-brand-50/50" : ""} ${u.isWorkingDay ? "" : "opacity-50"}`} onClick={() => { setDate(u.date); setBaseQty(""); }}>
                  <td className="whitespace-nowrap">{fmtDay(u.date)}{!u.isWorkingDay && <span className="text-xs text-ink-400"> · off</span>}</td>
                  <td className="text-right">{u.employeesPlanned === null ? "-" : u.employeesPlanned}</td>
                  <td className="text-right">{u.extras}</td>
                  <td>{u.orderStatus ? <span><Badge status={u.orderStatus} /> <span className="text-xs text-ink-500">{u.orderQty}</span></span> : <span className="text-xs text-ink-400">Not sent</span>}</td>
                  <td>{u.menuStatus ? <Badge status={u.menuStatus} /> : <span className="text-xs text-ink-400">-</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---------------- statement ---------------- */}
      <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2">Monthly order &amp; delivery statement</h2>
      <div className="card p-4 flex items-end gap-3 flex-wrap">
        <div className="w-44">
          <label className="label">Month</label>
          <input type="month" className="input" value={month} onChange={(ev) => setMonth(ev.target.value)} />
        </div>
        <button className="btn btn-success" onClick={() => downloadFile(`/api/export/excel?report=catering&month=${month}&mealTypeId=${mealTypeId}`)}>⬇ Excel</button>
        <button className="btn btn-purple" onClick={() => downloadFile(`/api/export/pdf?report=catering&month=${month}&mealTypeId=${mealTypeId}`)}>⬇ PDF</button>
        <p className="text-xs text-ink-400 w-full">Quantities only: ordered, delivered and the difference, day by day.</p>
      </div>

      {showExtra && (
        <ExtraModal
          mealTypeId={mealTypeId}
          date={date}
          onClose={() => setShowExtra(false)}
          onSaved={(message: string) => {
            setShowExtra(false);
            toast(message);
            reload();
          }}
        />
      )}

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        description="The caterer will see it as cancelled. You can send a new order for the day later."
        requireReason
        confirmLabel="Cancel Order"
        danger
        onConfirm={cancelOrder}
        onCancel={() => setCancelOpen(false)}
      />
      <ConfirmDialog
        open={!!removeTarget}
        title="Remove this extra entry?"
        description="If the order was already sent, re-send it afterwards so the caterer gets the new quantity."
        requireReason
        confirmLabel="Remove"
        danger
        onConfirm={removeExtra}
        onCancel={() => setRemoveTarget(null)}
      />
    </Shell>
  );
}

function ExtraModal({ mealTypeId, date, onClose, onSaved }: { mealTypeId: string; date: string; onClose: () => void; onSaved: (message: string) => void }) {
  const [quantity, setQuantity] = useState("");
  const [purpose, setPurpose] = useState("GUEST");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = await apiPost("/api/catering/extras", { mealTypeId, date, quantity, purpose, note });
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onSaved(res.message);
  }

  return (
    <Modal title="Add extra meals">
      <form onSubmit={submit} className="space-y-3">
        {error && <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Quantity</label>
            <input type="number" min="1" step="1" required className="input" value={quantity} onChange={(ev) => setQuantity(ev.target.value)} />
          </div>
          <div>
            <label className="label">Purpose</label>
            <select className="input" value={purpose} onChange={(ev) => setPurpose(ev.target.value)}>
              {PURPOSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="label">Note (optional)</label>
          <input className="input" maxLength={200} value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="e.g. Visitors from head office" />
        </div>
        <p className="text-xs text-ink-400">Extra meals are added to the order total and are never charged to an employee.</p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving || !quantity}>{saving ? "Saving…" : "Add"}</button>
        </div>
      </form>
    </Modal>
  );
}
