"use client";

import { useEffect, useState, useCallback } from "react";
import Shell from "@/components/Shell";
import Badge from "@/components/Badge";
import Pagination from "@/components/Pagination";
import ConfirmDialog from "@/components/ConfirmDialog";
import { StatGridSkeleton, TableSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost, apiPatch, downloadFile } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";

type Tab = "expenses" | "funds" | "categories";

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Today as YYYY-MM-DD in the browser's local time (used as default / max for date inputs). */
function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function money(n: number | string): string {
  return `৳${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

function Modal({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`card w-full ${wide ? "max-w-lg" : "max-w-md"} p-5 sm:p-6 max-h-[90vh] overflow-y-auto`}>
        <h3 className="text-lg font-semibold text-ink-900 mb-3">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  if (!message) return null;
  return <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{message}</div>;
}

function Stat({ label, value, accent, hint }: { label: string; value: string; accent?: string; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-ink-500">{label}</div>
      <div className={`text-xl font-semibold mt-1 ${accent || "text-ink-900"}`}>{value}</div>
      {hint && <div className="text-[11px] text-ink-400 mt-1 leading-snug">{hint}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// page
// ---------------------------------------------------------------------------

export default function ExpensesClient({ session }: { session: ServerSession }) {
  const [tab, setTab] = useState<Tab>("expenses");
  const [month, setMonth] = useState<string>(currentMonth());
  const [summary, setSummary] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  // Bumped after ANY change (new expense, adjustment, void, fund entry, category edit…)
  // so the summary cards, the head-wise table and the active tab all refetch together —
  // they load their data independently, so without this they would go stale.
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    apiGet(`/api/expense-summary${month ? `?month=${month}` : ""}`).then((r) => {
      if (!cancelled && r.success) setSummary(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    apiGet("/api/expense-categories?includeInactive=true").then((r) => {
      if (!cancelled && r.success) setCategories(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-xl font-semibold text-ink-900">Expenses &amp; Funds</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="w-44">
            <input type="month" className="input" value={month} onChange={(ev) => setMonth(ev.target.value)} aria-label="Month" />
          </div>
          {month ? (
            <button className="btn btn-secondary" onClick={() => setMonth("")}>All months</button>
          ) : (
            <button className="btn btn-secondary" onClick={() => setMonth(currentMonth())}>This month</button>
          )}
        </div>
      </div>
      <p className="text-sm text-ink-500 mb-5">
        Track the cash you take from Accounts, what it was spent on, and whether Accounts has adjusted each bill.
      </p>

      <SummarySection summary={summary} month={month} />

      <div className="flex gap-2 flex-wrap mb-4">
        {([
          ["expenses", "Expenses"],
          ["funds", "Funds from Accounts"],
          ["categories", "Categories (heads)"]
        ] as [Tab, string][]).map(([key, label]) => (
          <button key={key} className={`btn ${tab === key ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "expenses" && <ExpensesTab month={month} categories={categories} refreshKey={refreshKey} onChanged={reload} onGoToCategories={() => setTab("categories")} />}
      {tab === "funds" && <FundsTab month={month} refreshKey={refreshKey} onChanged={reload} />}
      {tab === "categories" && <CategoriesTab categories={categories} onChanged={reload} />}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Summary cards + head-wise breakdown
// ---------------------------------------------------------------------------

function SummarySection({ summary, month }: { summary: any; month: string }) {
  if (!summary) {
    return (
      <>
        <StatGridSkeleton count={6} />
        <TableSkeleton rows={4} cols={5} />
      </>
    );
  }
  const o = summary.overall;
  const m = summary.month;
  const cash = Number(o.cashInHand);
  const rows: any[] = summary.byCategory;
  const totalSpent = rows.reduce((s: number, r: any) => s + Number(r.spent), 0);

  return (
    <div className="mb-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-3">
        <Stat label="Taken from Accounts" value={money(o.received)} accent="text-brand-600" hint="All cash received so far" />
        <Stat label="Returned to Accounts" value={money(o.returned)} hint="Leftover cash handed back" />
        <Stat label="Total Spent" value={money(o.spent)} hint="All active expenses" />
        <Stat label="Cash in Hand" value={money(cash)} accent={cash < 0 ? "text-red-600" : "text-emerald-600"} hint="Taken - Returned - Spent" />
        <Stat label="Adjusted by Accounts" value={money(o.adjusted)} accent="text-emerald-600" hint="Bills cleared by Accounts" />
        <Stat label="Pending Adjustment" value={money(o.pending)} accent={Number(o.pending) > 0 ? "text-amber-600" : "text-ink-900"} hint="Spent, bills not yet adjusted" />
      </div>

      {cash < 0 && (
        <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2 mb-3">
          More has been spent than the cash received. Accounts owes you {money(Math.abs(cash))} — record the missing cash receipt or check the entries.
        </div>
      )}

      {m && (
        <div className="card p-4 mb-3">
          <div className="text-sm font-semibold text-ink-900 mb-2">{monthLabel(m.month)}</div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
            <div><div className="text-xs text-ink-500">Taken from Accounts</div><div className="font-semibold">{money(m.received)}</div></div>
            <div><div className="text-xs text-ink-500">Returned</div><div className="font-semibold">{money(m.returned)}</div></div>
            <div><div className="text-xs text-ink-500">Spent</div><div className="font-semibold">{money(m.spent)}</div></div>
            <div><div className="text-xs text-ink-500">Adjusted</div><div className="font-semibold text-emerald-600">{money(m.adjusted)}</div></div>
            <div><div className="text-xs text-ink-500">Pending</div><div className="font-semibold text-amber-600">{money(m.pending)}</div></div>
          </div>
        </div>
      )}

      <h2 className="text-sm font-semibold text-ink-500 uppercase tracking-wide mb-2 mt-5">
        Expense by head — {month ? monthLabel(month) : "All time"}
      </h2>
      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr><th>Head</th><th className="text-right">Entries</th><th className="text-right">Spent</th><th className="text-right">Adjusted</th><th className="text-right">Pending</th><th>Share</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="text-center text-ink-400 py-6">No expenses recorded for this period yet.</td></tr>
            ) : (
              <>
                {rows.map((r) => {
                  const pct = totalSpent > 0 ? Math.round((Number(r.spent) / totalSpent) * 100) : 0;
                  return (
                    <tr key={r.categoryId}>
                      <td className="font-medium">{r.name}</td>
                      <td className="text-right">{r.count}</td>
                      <td className="text-right whitespace-nowrap">{money(r.spent)}</td>
                      <td className="text-right whitespace-nowrap text-emerald-700">{money(r.adjusted)}</td>
                      <td className="text-right whitespace-nowrap text-amber-700">{money(r.pending)}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 rounded bg-ink-100"><div className="h-2 rounded bg-brand-500" style={{ width: `${pct}%` }} /></div>
                          <span className="text-xs text-ink-500">{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                <tr className="font-semibold bg-ink-50">
                  <td>Total</td>
                  <td className="text-right">{rows.reduce((s: number, r: any) => s + Number(r.count), 0)}</td>
                  <td className="text-right whitespace-nowrap">{money(totalSpent)}</td>
                  <td className="text-right whitespace-nowrap">{money(rows.reduce((s: number, r: any) => s + Number(r.adjusted), 0))}</td>
                  <td className="text-right whitespace-nowrap">{money(rows.reduce((s: number, r: any) => s + Number(r.pending), 0))}</td>
                  <td />
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Expenses tab
// ---------------------------------------------------------------------------

function ExpensesTab({
  month,
  categories,
  refreshKey,
  onChanged,
  onGoToCategories
}: {
  month: string;
  categories: any[];
  refreshKey: number;
  onChanged: () => void;
  onGoToCategories: () => void;
}) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [categoryId, setCategoryId] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<any[]>([]);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1, pageSize: 25, filteredTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [formState, setFormState] = useState<{ expense: any | null } | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [voidTarget, setVoidTarget] = useState<any>(null);
  const [revertTarget, setRevertTarget] = useState<any>(null);

  const activeCategories = categories.filter((c) => c.isActive);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "25",
      status,
      ...(month ? { month } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(adjustment ? { adjustment } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {})
    });
    const res = await apiGet(`/api/expenses?${params}`);
    if (res.success) {
      setRows(res.data.expenses);
      setMeta({ total: res.data.total, totalPages: res.data.totalPages, pageSize: res.data.pageSize, filteredTotal: res.data.filteredTotal });
      setSelected(new Set());
      // e.g. the month changed while on page 3 — fall back to the first page.
      if (res.data.expenses.length === 0 && page > 1) setPage(1);
    }
    setLoading(false);
  }, [page, status, month, categoryId, adjustment, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const selectable = rows.filter((r) => r.status === "ACTIVE" && r.adjustmentStatus === "PENDING");
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const selectedTotal = selectedRows.reduce((s, r) => s + Number(r.amount), 0);

  function toggleAll() {
    if (selected.size === selectable.length) setSelected(new Set());
    else setSelected(new Set(selectable.map((r) => r.id)));
  }
  function toggleOne(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  function exportQuery(): string {
    return new URLSearchParams({
      report: "expenses",
      month,
      ...(categoryId ? { categoryId } : {}),
      ...(adjustment ? { adjustment } : {})
    }).toString();
  }

  async function confirmVoid(reason?: string) {
    if (!voidTarget) return;
    const res = await apiPost(`/api/expenses/${voidTarget.id}/void`, { reason });
    if (!res.success) toast(res.message, "error");
    else toast("Expense voided");
    setVoidTarget(null);
    onChanged();
  }

  async function confirmRevert(reason?: string) {
    if (!revertTarget) return;
    const res = await apiPost(`/api/expenses/${revertTarget.id}/unadjust`, { reason });
    if (!res.success) toast(res.message, "error");
    else toast("Adjustment reverted — expense is pending again");
    setRevertTarget(null);
    onChanged();
  }

  const hasFilters = !!(search || categoryId || adjustment || status !== "ACTIVE");

  return (
    <div>
      {activeCategories.length === 0 && (
        <div className="rounded-lg bg-amber-50 text-amber-700 text-sm px-4 py-3 mb-4 flex items-center justify-between gap-3 flex-wrap">
          <span>No expense categories yet. Add your heads (snacks, bills, stationery…) before recording an expense.</span>
          <button className="btn btn-warning" onClick={onGoToCategories}>Set up categories</button>
        </div>
      )}

      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <button className="btn btn-success" onClick={() => setFormState({ expense: null })} disabled={activeCategories.length === 0}>
          + Add Expense
        </button>
        <div className="flex gap-2">
          <button className="btn btn-success" onClick={() => downloadFile(`/api/export/excel?${exportQuery()}`)}>⬇ Excel</button>
          <button className="btn btn-purple" onClick={() => downloadFile(`/api/export/pdf?${exportQuery()}`)}>⬇ PDF</button>
        </div>
      </div>

      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-end">
        <div className="w-full sm:w-64">
          <label className="label">Search (place, description, bill no, head)</label>
          <input className="input" value={search} onChange={(ev) => { setSearch(ev.target.value); setPage(1); }} placeholder="Search…" />
        </div>
        <div className="w-full sm:w-52">
          <label className="label">Head</label>
          <select className="input" value={categoryId} onChange={(ev) => { setCategoryId(ev.target.value); setPage(1); }}>
            <option value="">All heads</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isActive ? "" : " (inactive)"}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Adjustment</label>
          <select className="input" value={adjustment} onChange={(ev) => { setAdjustment(ev.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="PENDING">Pending</option>
            <option value="ADJUSTED">Adjusted</option>
          </select>
        </div>
        <div>
          <label className="label">Record status</label>
          <select className="input" value={status} onChange={(ev) => { setStatus(ev.target.value); setPage(1); }}>
            <option value="ACTIVE">Active</option>
            <option value="VOIDED">Voided</option>
            <option value="ALL">All</option>
          </select>
        </div>
        {hasFilters && (
          <button className="btn btn-ghost" onClick={() => { setSearch(""); setCategoryId(""); setAdjustment(""); setStatus("ACTIVE"); setPage(1); }}>
            Clear filters
          </button>
        )}
      </div>

      {selected.size > 0 && (
        <div className="card p-3 mb-4 flex items-center gap-3 flex-wrap bg-brand-50 border-brand-100">
          <span className="text-sm text-brand-800 font-medium">{selected.size} selected · {money(selectedTotal)}</span>
          <button className="btn btn-success" onClick={() => setAdjustOpen(true)}>✅ Mark as Adjusted by Accounts</button>
          <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>Clear selection</button>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={8} cols={8} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all pending expenses on this page"
                    checked={selectable.length > 0 && selected.size === selectable.length}
                    onChange={toggleAll}
                    disabled={selectable.length === 0}
                  />
                </th>
                <th>Date</th><th>Head</th><th>Paid to / place</th><th>Description</th><th>Bill no</th>
                <th className="text-right">Amount</th><th>Adjustment</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={9} className="text-center text-ink-400 py-8">No expenses found for these filters.</td></tr>
              ) : (
                rows.map((row) => {
                  const canSelect = row.status === "ACTIVE" && row.adjustmentStatus === "PENDING";
                  return (
                    <tr key={row.id} className={row.status === "VOIDED" ? "opacity-60" : ""}>
                      <td>{canSelect && <input type="checkbox" aria-label="Select expense" checked={selected.has(row.id)} onChange={() => toggleOne(row.id)} />}</td>
                      <td className="whitespace-nowrap">{fmtDate(row.expenseDate)}</td>
                      <td>{row.category.name}</td>
                      <td>{row.paidTo || "-"}</td>
                      <td className="max-w-[16rem]"><div className="truncate" title={row.description || ""}>{row.description || "-"}</div></td>
                      <td>{row.billNo || "-"}</td>
                      <td className="text-right whitespace-nowrap font-medium">{money(row.amount)}</td>
                      <td>
                        {row.status === "VOIDED" ? (
                          <div>
                            <Badge status="VOIDED" />
                            {row.voidReason && <div className="text-xs text-ink-400 mt-0.5 max-w-[12rem] truncate" title={row.voidReason}>{row.voidReason}</div>}
                          </div>
                        ) : (
                          <div>
                            <Badge status={row.adjustmentStatus} />
                            {row.adjustmentRef && <div className="text-xs text-ink-400 mt-0.5">Ref: {row.adjustmentRef}</div>}
                            {row.adjustedAt && <div className="text-xs text-ink-400">{fmtDate(row.adjustedAt)}</div>}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="flex gap-2">
                          {row.status === "ACTIVE" && row.adjustmentStatus === "PENDING" && (
                            <>
                              <button className="btn btn-secondary text-xs" onClick={() => setFormState({ expense: row })}>Edit</button>
                              <button className="btn btn-outline-danger text-xs" onClick={() => setVoidTarget(row)}>Void</button>
                            </>
                          )}
                          {row.status === "ACTIVE" && row.adjustmentStatus === "ADJUSTED" && (
                            <button className="btn btn-warning text-xs" onClick={() => setRevertTarget(row)}>Revert</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="font-semibold bg-ink-50">
                  <td colSpan={6} className="text-right">Total of all {meta.total} matching entries</td>
                  <td className="text-right whitespace-nowrap">{money(meta.filteredTotal)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
          <Pagination page={page} totalPages={meta.totalPages} total={meta.total} pageSize={meta.pageSize} onPageChange={setPage} />
        </div>
      )}

      {formState && (
        <ExpenseFormModal
          expense={formState.expense}
          categories={categories}
          onClose={() => setFormState(null)}
          onSaved={() => {
            const editing = !!formState.expense;
            setFormState(null);
            toast(editing ? "Expense updated" : "Expense recorded");
            onChanged();
          }}
        />
      )}

      {adjustOpen && (
        <AdjustModal
          ids={Array.from(selected)}
          count={selected.size}
          total={selectedTotal}
          onClose={() => setAdjustOpen(false)}
          onDone={(message: string) => {
            setAdjustOpen(false);
            toast(message);
            onChanged();
          }}
        />
      )}

      <ConfirmDialog
        open={!!voidTarget}
        title={voidTarget ? `Void this ${money(voidTarget.amount)} expense?` : "Void expense"}
        description="The entry stays visible (as voided) for the record but no longer counts toward any total."
        requireReason
        confirmLabel="Void Expense"
        danger
        onConfirm={confirmVoid}
        onCancel={() => setVoidTarget(null)}
      />
      <ConfirmDialog
        open={!!revertTarget}
        title="Revert this adjustment?"
        description="The expense goes back to Pending and its Accounts reference is cleared. Use this if Accounts rejected the bill or it was marked by mistake."
        requireReason
        confirmLabel="Revert Adjustment"
        danger
        onConfirm={confirmRevert}
        onCancel={() => setRevertTarget(null)}
      />
    </div>
  );
}

function ExpenseFormModal({
  expense,
  categories,
  onClose,
  onSaved
}: {
  expense: any | null;
  categories: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    categoryId: expense ? expense.category.id : "",
    expenseDate: expense ? String(expense.expenseDate).slice(0, 10) : todayStr(),
    amount: expense ? String(Number(expense.amount)) : "",
    paidTo: expense?.paidTo ?? "",
    billNo: expense?.billNo ?? "",
    description: expense?.description ?? ""
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Inactive heads can't take new entries — but keep the current one visible when editing an old expense.
  const options = categories.filter((c) => c.isActive || c.id === form.categoryId);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = expense ? await apiPatch(`/api/expenses/${expense.id}`, form) : await apiPost("/api/expenses", form);
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal title={expense ? "Edit Expense" : "Add Expense"} wide>
      <form onSubmit={submit} className="space-y-3">
        <ErrorBox message={error} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Head (category)</label>
            <select className="input" required value={form.categoryId} onChange={(ev) => setForm({ ...form, categoryId: ev.target.value })}>
              <option value="">Select a head…</option>
              {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" required max={todayStr()} value={form.expenseDate} onChange={(ev) => setForm({ ...form, expenseDate: ev.target.value })} />
          </div>
          <div>
            <label className="label">Amount (৳)</label>
            <input type="number" step="0.01" min="0.01" className="input" required value={form.amount} onChange={(ev) => setForm({ ...form, amount: ev.target.value })} />
          </div>
          <div>
            <label className="label">Bill / voucher no</label>
            <input className="input" maxLength={60} value={form.billNo} onChange={(ev) => setForm({ ...form, billNo: ev.target.value })} />
          </div>
        </div>
        <div>
          <label className="label">Paid to / place (shop, vendor, utility…)</label>
          <input className="input" maxLength={120} value={form.paidTo} onChange={(ev) => setForm({ ...form, paidTo: ev.target.value })} />
        </div>
        <div>
          <label className="label">Description</label>
          <textarea className="input" rows={2} maxLength={300} value={form.description} onChange={(ev) => setForm({ ...form, description: ev.target.value })} />
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving || !form.categoryId}>
            {saving ? "Saving…" : expense ? "Save Changes" : "Record Expense"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AdjustModal({
  ids,
  count,
  total,
  onClose,
  onDone
}: {
  ids: string[];
  count: number;
  total: number;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [adjustmentRef, setAdjustmentRef] = useState("");
  const [adjustedAt, setAdjustedAt] = useState(todayStr());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = await apiPost("/api/expenses/adjust", { ids, adjustmentRef, adjustedAt });
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onDone(res.message);
  }

  return (
    <Modal title="Mark as adjusted by Accounts">
      <form onSubmit={submit} className="space-y-3">
        <ErrorBox message={error} />
        <div className="rounded-lg bg-brand-50 text-brand-800 text-sm px-3 py-2">
          {count} expense(s) totalling <strong>{money(total)}</strong> will be marked as adjusted against your advance.
        </div>
        <div>
          <label className="label">Accounts voucher / reference no</label>
          <input className="input" required maxLength={80} value={adjustmentRef} onChange={(ev) => setAdjustmentRef(ev.target.value)} placeholder="e.g. JV-2026-0142" />
        </div>
        <div>
          <label className="label">Adjustment date</label>
          <input type="date" className="input" required max={todayStr()} value={adjustedAt} onChange={(ev) => setAdjustedAt(ev.target.value)} />
        </div>
        <p className="text-xs text-ink-400">Made a mistake later? Use Revert on the expense — it is audited and needs a reason.</p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving || !adjustmentRef.trim()}>
            {saving ? "Saving…" : "Confirm Adjustment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Funds tab (cash taken from / returned to Accounts)
// ---------------------------------------------------------------------------

function FundsTab({ month, refreshKey, onChanged }: { month: string; refreshKey: number; onChanged: () => void }) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [type, setType] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<any[]>([]);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1, pageSize: 25 });
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [voidTarget, setVoidTarget] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "25",
      status,
      ...(month ? { month } : {}),
      ...(type ? { type } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {})
    });
    const res = await apiGet(`/api/expense-funds?${params}`);
    if (res.success) {
      setRows(res.data.funds);
      setMeta({ total: res.data.total, totalPages: res.data.totalPages, pageSize: res.data.pageSize });
      if (res.data.funds.length === 0 && page > 1) setPage(1);
    }
    setLoading(false);
  }, [page, status, month, type, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function confirmVoid(reason?: string) {
    if (!voidTarget) return;
    const res = await apiPost(`/api/expense-funds/${voidTarget.id}/void`, { reason });
    if (!res.success) toast(res.message, "error");
    else toast("Fund entry voided");
    setVoidTarget(null);
    onChanged();
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <button className="btn btn-success" onClick={() => setShowForm(true)}>+ Record Cash In / Out</button>
        <p className="text-xs text-ink-400">Cash received from Accounts, and leftover cash returned to them.</p>
      </div>

      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-end">
        <div className="w-full sm:w-64">
          <label className="label">Search (voucher, person, remarks)</label>
          <input className="input" value={search} onChange={(ev) => { setSearch(ev.target.value); setPage(1); }} placeholder="Search…" />
        </div>
        <div>
          <label className="label">Type</label>
          <select className="input" value={type} onChange={(ev) => { setType(ev.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="RECEIVED">Received from Accounts</option>
            <option value="RETURNED">Returned to Accounts</option>
          </select>
        </div>
        <div>
          <label className="label">Record status</label>
          <select className="input" value={status} onChange={(ev) => { setStatus(ev.target.value); setPage(1); }}>
            <option value="ACTIVE">Active</option>
            <option value="VOIDED">Voided</option>
            <option value="ALL">All</option>
          </select>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={7} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr><th>Date</th><th>Type</th><th className="text-right">Amount</th><th>Voucher no</th><th>From / to (Accounts)</th><th>Remarks</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="text-center text-ink-400 py-8">No fund entries found.</td></tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className={row.status === "VOIDED" ? "opacity-60" : ""}>
                    <td className="whitespace-nowrap">{fmtDate(row.txnDate)}</td>
                    <td><Badge status={row.type} /></td>
                    <td className="text-right whitespace-nowrap font-medium">{money(row.amount)}</td>
                    <td>{row.voucherNo || "-"}</td>
                    <td>{row.counterparty || "-"}</td>
                    <td className="max-w-[16rem]"><div className="truncate" title={row.remarks || ""}>{row.remarks || "-"}</div></td>
                    <td>
                      <Badge status={row.status} />
                      {row.status === "VOIDED" && row.voidReason && <div className="text-xs text-ink-400 mt-0.5 max-w-[12rem] truncate" title={row.voidReason}>{row.voidReason}</div>}
                    </td>
                    <td>{row.status === "ACTIVE" && <button className="btn btn-outline-danger text-xs" onClick={() => setVoidTarget(row)}>Void</button>}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <Pagination page={page} totalPages={meta.totalPages} total={meta.total} pageSize={meta.pageSize} onPageChange={setPage} />
        </div>
      )}

      {showForm && (
        <FundFormModal
          onClose={() => setShowForm(false)}
          onSaved={(message: string) => {
            setShowForm(false);
            toast(message);
            onChanged();
          }}
        />
      )}

      <ConfirmDialog
        open={!!voidTarget}
        title={voidTarget ? `Void this ${money(voidTarget.amount)} entry?` : "Void entry"}
        description="Cash in Hand is recalculated immediately. The entry stays visible (as voided) for the record."
        requireReason
        confirmLabel="Void Entry"
        danger
        onConfirm={confirmVoid}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
}

function FundFormModal({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({
    type: "RECEIVED",
    txnDate: todayStr(),
    amount: "",
    voucherNo: "",
    counterparty: "",
    remarks: ""
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = await apiPost("/api/expense-funds", form);
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onSaved(res.message);
  }

  const receiving = form.type === "RECEIVED";

  return (
    <Modal title="Record cash in / out" wide>
      <form onSubmit={submit} className="space-y-3">
        <ErrorBox message={error} />
        <div>
          <label className="label">What happened?</label>
          <select className="input" value={form.type} onChange={(ev) => setForm({ ...form, type: ev.target.value })}>
            <option value="RECEIVED">Took cash from Accounts</option>
            <option value="RETURNED">Returned leftover cash to Accounts</option>
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" required max={todayStr()} value={form.txnDate} onChange={(ev) => setForm({ ...form, txnDate: ev.target.value })} />
          </div>
          <div>
            <label className="label">Amount (৳)</label>
            <input type="number" step="0.01" min="0.01" className="input" required value={form.amount} onChange={(ev) => setForm({ ...form, amount: ev.target.value })} />
          </div>
          <div>
            <label className="label">Voucher / reference no</label>
            <input className="input" maxLength={60} value={form.voucherNo} onChange={(ev) => setForm({ ...form, voucherNo: ev.target.value })} />
          </div>
          <div>
            <label className="label">{receiving ? "Received from (Accounts person)" : "Returned to (Accounts person)"}</label>
            <input className="input" maxLength={120} value={form.counterparty} onChange={(ev) => setForm({ ...form, counterparty: ev.target.value })} />
          </div>
        </div>
        <div>
          <label className="label">Remarks</label>
          <textarea className="input" rows={2} maxLength={300} value={form.remarks} onChange={(ev) => setForm({ ...form, remarks: ev.target.value })} />
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving}>{saving ? "Saving…" : "Save Entry"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Categories tab
// ---------------------------------------------------------------------------

function CategoriesTab({ categories, onChanged }: { categories: any[]; onChanged: () => void }) {
  const toast = useToast();
  const [formState, setFormState] = useState<{ category: any | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingDefaults, setLoadingDefaults] = useState(false);

  async function toggleActive(category: any) {
    setBusyId(category.id);
    const res = await apiPatch(`/api/expense-categories/${category.id}`, { isActive: !category.isActive });
    setBusyId(null);
    if (!res.success) toast(res.message, "error");
    else toast(category.isActive ? "Category deactivated" : "Category activated");
    onChanged();
  }

  async function loadDefaults() {
    setLoadingDefaults(true);
    const res = await apiPost("/api/expense-categories/defaults");
    setLoadingDefaults(false);
    if (!res.success) toast(res.message, "error");
    else toast(res.message);
    onChanged();
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <button className="btn btn-success" onClick={() => setFormState({ category: null })}>+ Add Category</button>
        <button className="btn btn-info" onClick={loadDefaults} disabled={loadingDefaults}>
          {loadingDefaults ? "Loading…" : "Load suggested heads"}
        </button>
      </div>
      <p className="text-xs text-ink-400 mb-3">
        Heads are the buckets you book costs against — regular snacks, tea, utility bills, stationery and so on. Heads are never deleted, only deactivated, so old expenses keep their head.
      </p>

      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead><tr><th>Head</th><th>Description</th><th className="text-right">Entries</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {categories.length === 0 ? (
              <tr><td colSpan={5} className="text-center text-ink-400 py-8">No heads yet — add one, or load the suggested list.</td></tr>
            ) : (
              categories.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.name}</td>
                  <td className="text-ink-500">{c.description || "-"}</td>
                  <td className="text-right">{c._count ? c._count.expenses : 0}</td>
                  <td><Badge status={c.isActive ? "ACTIVE" : "INACTIVE"} /></td>
                  <td>
                    <div className="flex gap-2">
                      <button className="btn btn-secondary text-xs" onClick={() => setFormState({ category: c })}>Edit</button>
                      <button
                        className={`btn text-xs ${c.isActive ? "btn-outline-danger" : "btn-outline-success"}`}
                        disabled={busyId === c.id}
                        onClick={() => toggleActive(c)}
                      >
                        {c.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {formState && (
        <CategoryFormModal
          category={formState.category}
          onClose={() => setFormState(null)}
          onSaved={() => {
            const editing = !!formState.category;
            setFormState(null);
            toast(editing ? "Category updated" : "Category created");
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function CategoryFormModal({ category, onClose, onSaved }: { category: any | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState<string>(category ? category.name : "");
  const [description, setDescription] = useState<string>(category?.description ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const payload = { name, description };
    const res = category ? await apiPatch(`/api/expense-categories/${category.id}`, payload) : await apiPost("/api/expense-categories", payload);
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal title={category ? "Edit Category" : "Add Category"}>
      <form onSubmit={submit} className="space-y-3">
        <ErrorBox message={error} />
        <div>
          <label className="label">Head name</label>
          <input className="input" required minLength={2} maxLength={60} value={name} onChange={(ev) => setName(ev.target.value)} placeholder="e.g. Snacks (Nasta)" />
        </div>
        <div>
          <label className="label">Description (optional)</label>
          <input className="input" maxLength={200} value={description} onChange={(ev) => setDescription(ev.target.value)} />
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving || name.trim().length < 2}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
