"use client";

import { useEffect, useState } from "react";
import Shell from "@/components/Shell";
import Badge from "@/components/Badge";
import Pagination from "@/components/Pagination";
import { TableSkeleton } from "@/components/Skeleton";
import type { ServerSession } from "@/lib/serverSession";
import { apiGet, apiPost, apiPatch } from "@/lib/apiClient";
import { useToast } from "@/components/Toast";

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  HR_ADMIN: "HR / Admin",
  CATERING: "Catering vendor",
  EMPLOYEE: "Employee"
};

/** 12 characters, no look-alike letters — easy to read out or type. */
function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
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

export default function UsersClient({ session }: { session: ServerSession }) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("STAFF");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<any[]>([]);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1, pageSize: 25 });
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [resetTarget, setResetTarget] = useState<any>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: "25", ...(search ? { search } : {}), ...(role ? { role } : {}) });
    apiGet(`/api/users?${params}`).then((res) => {
      if (cancelled) return;
      if (res.success) {
        setRows(res.data.users);
        setMeta({ total: res.data.total, totalPages: res.data.totalPages, pageSize: res.data.pageSize });
      } else toast(res.message, "error");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, role, refreshKey]);

  async function toggleActive(u: any) {
    setBusyId(u.id);
    const res = await apiPatch(`/api/users/${u.id}`, { isActive: !u.isActive });
    setBusyId(null);
    if (!res.success) toast(res.message, "error");
    else toast(u.isActive ? "Account deactivated" : "Account activated");
    setRefreshKey((k) => k + 1);
  }

  return (
    <Shell role={session.role} name={session.name}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-xl font-semibold text-ink-900">Users &amp; Access</h1>
        <button className="btn btn-success" onClick={() => setShowCreate(true)}>+ Add Account</button>
      </div>
      <p className="text-sm text-ink-500 mb-5">
        Create logins for HR, the catering vendor and other staff, deactivate them, and reset a forgotten password. Employee logins are created from the Employees page.
      </p>

      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-end">
        <div className="w-full sm:w-64">
          <label className="label">Search (name or email)</label>
          <input className="input" value={search} onChange={(ev) => { setSearch(ev.target.value); setPage(1); }} placeholder="Search…" />
        </div>
        <div>
          <label className="label">Show</label>
          <select className="input" value={role} onChange={(ev) => { setRole(ev.target.value); setPage(1); }}>
            <option value="STAFF">Staff &amp; vendors</option>
            <option value="HR_ADMIN">HR / Admin</option>
            <option value="CATERING">Catering vendor</option>
            <option value="SUPER_ADMIN">Super Admin</option>
            <option value="EMPLOYEE">Employees</option>
            <option value="">Everyone</option>
          </select>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={5} className="text-center text-ink-400 py-8">No accounts found.</td></tr>
              ) : (
                rows.map((u) => (
                  <tr key={u.id}>
                    <td className="font-medium">{u.employee ? u.employee.name : u.name || "-"}{u.employee && <div className="text-xs text-ink-400">{u.employee.employeeCode}</div>}</td>
                    <td>{u.email}</td>
                    <td>{ROLE_LABEL[u.role] || u.role}</td>
                    <td><Badge status={u.isActive ? "ACTIVE" : "INACTIVE"} /></td>
                    <td>
                      <div className="flex gap-2 flex-wrap">
                        <button className="btn btn-warning text-xs" onClick={() => setResetTarget(u)}>Reset password</button>
                        {!u.employee && u.email !== session.email && (
                          <button className={`btn text-xs ${u.isActive ? "btn-outline-danger" : "btn-outline-success"}`} disabled={busyId === u.id} onClick={() => toggleActive(u)}>
                            {u.isActive ? "Deactivate" : "Activate"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <Pagination page={page} totalPages={meta.totalPages} total={meta.total} pageSize={meta.pageSize} onPageChange={setPage} />
        </div>
      )}

      {showCreate && (
        <CreateModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            toast("Account created — share the password securely");
            setRefreshKey((k) => k + 1);
          }}
        />
      )}
      {resetTarget && (
        <ResetModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={(message: string) => {
            setResetTarget(null);
            toast(message);
          }}
        />
      )}
    </Shell>
  );
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", role: "CATERING", password: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = await apiPost("/api/users", form);
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onCreated();
  }

  return (
    <Modal title="Add account">
      <form onSubmit={submit} className="space-y-3">
        {error && <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}
        <div>
          <label className="label">Name</label>
          <input className="input" required minLength={2} maxLength={80} value={form.name} onChange={(ev) => setForm({ ...form, name: ev.target.value })} placeholder="e.g. Star Catering (Kitchen desk)" />
        </div>
        <div>
          <label className="label">Email (used to log in)</label>
          <input className="input" type="email" required value={form.email} onChange={(ev) => setForm({ ...form, email: ev.target.value })} />
        </div>
        <div>
          <label className="label">Role</label>
          <select className="input" value={form.role} onChange={(ev) => setForm({ ...form, role: ev.target.value })}>
            <option value="CATERING">Catering vendor</option>
            <option value="HR_ADMIN">HR / Admin</option>
            <option value="SUPER_ADMIN">Super Admin</option>
          </select>
        </div>
        <div>
          <label className="label">Temporary password (min 8 characters)</label>
          <div className="flex gap-2">
            <input className="input" required minLength={8} value={form.password} onChange={(ev) => setForm({ ...form, password: ev.target.value })} />
            <button type="button" className="btn btn-secondary whitespace-nowrap" onClick={() => setForm({ ...form, password: generatePassword() })}>Generate</button>
          </div>
          <p className="text-xs text-ink-400 mt-1">They can change it themselves after logging in (Change Password).</p>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-success" disabled={saving}>{saving ? "Saving…" : "Create account"}</button>
        </div>
      </form>
    </Modal>
  );
}

function ResetModal({ user, onClose, onDone }: { user: any; onClose: () => void; onDone: (message: string) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError("");
    const res = await apiPost(`/api/users/${user.id}/reset-password`, { newPassword: password });
    setSaving(false);
    if (!res.success) {
      setError(res.message);
      return;
    }
    onDone(res.message);
  }

  return (
    <Modal title="Reset password">
      <form onSubmit={submit} className="space-y-3">
        {error && <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}
        <p className="text-sm text-ink-600">Set a new password for <strong>{user.email}</strong>. Tell them the new password securely; they can change it after logging in.</p>
        <div className="flex gap-2">
          <input className="input" required minLength={8} value={password} onChange={(ev) => setPassword(ev.target.value)} placeholder="New password (min 8 characters)" />
          <button type="button" className="btn btn-secondary whitespace-nowrap" onClick={() => setPassword(generatePassword())}>Generate</button>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-warning" disabled={saving || password.length < 8}>{saving ? "Saving…" : "Reset password"}</button>
        </div>
      </form>
    </Modal>
  );
}
