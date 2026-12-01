"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, KeyRound } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { useList } from "@/lib/client/use-list";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, DataTable, Pagination, FilterBar, SearchInput, StatusBadge, Drawer, Field, Input, Select, Checkbox, Alert, Tabs, Badge, useToast, Dialog, type Column } from "@/components/ui";
import { PERMISSION_CATALOG } from "@/lib/permissions";

type U = { id: string; username: string; email: string | null; displayName: string; status: string; roleId: string; employeeId: string | null; lastLoginAt: string | null; allBranches: boolean; lockedUntil: string | null; role: { key: string; name: string; nameAr: string }; employee: { fullName: string } | null; branches: { branchId: string }[] };
type Role = { id: string; key: string; name: string; nameAr: string; permissions: string[] };

export function UsersTab() {
  const { t, dateTime, name, can } = useApp();
  const sp = useSearchParams();
  const list = useList<U>("/api/users");
  const [sel, setSel] = useState<string | "new" | null>(sp.get("user") ?? (sp.get("newFor") ? "new" : null));
  const cols: Column<U>[] = [
    { key: "displayName", header: t("col.name"), sortable: true, render: (r) => <div><p className="font-medium">{r.displayName}</p><p className="text-xs text-ink-500" dir="ltr">@{r.username}</p></div> },
    { key: "role", header: t("col.role"), render: (r) => <Badge tone="blue">{name(r.role)}</Badge> },
    { key: "employee", header: t("col.employee"), render: (r) => r.employee?.fullName ?? "—" },
    { key: "lastLoginAt", header: t("employees.last_login"), sortable: true, render: (r) => dateTime(r.lastLoginAt) },
    { key: "status", header: t("col.status"), render: (r) => <span className="flex gap-1"><StatusBadge status={r.status} />{r.lockedUntil && new Date(r.lockedUntil) > new Date() && <StatusBadge status="LOCKED" />}</span> },
  ];
  return (
    <Card>
      <CardHeader title={t("settings.tab_users")} actions={can("users.manage") && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setSel("new")}>{t("users.new")}</Button>} />
      <FilterBar><SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-64" /></FilterBar>
      <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => setSel(r.id)} />
      {list.pagination && <Pagination {...list.pagination} />}
      {sel && <UserDrawer id={sel} employeeFor={sp.get("newFor")} onClose={() => setSel(null)} onSaved={() => { setSel(null); list.reload(); }} />}
    </Card>
  );
}

function UserDrawer({ id, employeeFor, onClose, onSaved }: { id: string; employeeFor: string | null; onClose: () => void; onSaved: () => void }) {
  const { t, name, can, user, errorText, dateTime } = useApp();
  const toast = useToast();
  const isNew = id === "new";
  const roles = useApi<{ roles: Role[] }>("/api/roles");
  const lookups = useApi<{ employees: { id: string; fullName: string }[]; branches: { id: string; name: string; nameAr: string | null }[] }>("/api/lookups");
  const det = useApi<U & { permissions: { permissionKey: string; granted: boolean }[]; sessions: { id: string; ip: string | null; userAgent: string | null; lastSeenAt: string }[] }>(isNew ? null : `/api/users/${id}`);
  const [tab, setTab] = useState<"account" | "permissions">("account");
  const [f, setF] = useState({ username: "", email: "", displayName: "", password: "", roleId: "", employeeId: employeeFor ?? "", status: "ACTIVE", allBranches: false, branchIds: [] as string[], locale: "ar" });
  const [ov, setOv] = useState<Record<string, boolean | undefined>>({});
  const [pw, setPw] = useState<string | null>(null);
  useEffect(() => {
    const u = det.data;
    if (!u) return;
    setF({ username: u.username, email: u.email ?? "", displayName: u.displayName, password: "", roleId: u.roleId, employeeId: u.employeeId ?? "", status: u.status, allBranches: u.allBranches, branchIds: u.branches.map((b) => b.branchId), locale: "ar" });
    setOv(Object.fromEntries(u.permissions.map((p) => [p.permissionKey, p.granted])));
  }, [det.data]);
  const self = det.data?.id === user.id;
  const save = async () => {
    try {
      if (isNew) await api("/api/users", { body: { ...f, employeeId: f.employeeId || null } });
      else await api(`/api/users/${id}`, { method: "PATCH", body: { displayName: f.displayName, email: f.email, roleId: f.roleId, status: f.status, employeeId: f.employeeId || null, branchIds: f.branchIds, allBranches: f.allBranches } });
      toast.success(t("common.saved"));
      onSaved();
    } catch (e) { toast.error(errorText(e)); }
  };
  const savePerms = async () => {
    try { await api(`/api/users/${id}`, { method: "PUT", body: { overrides: Object.entries(ov).filter(([, g]) => g !== undefined).map(([permissionKey, granted]) => ({ permissionKey, granted })) } }); toast.success(t("common.saved")); det.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const action = async (body: Record<string, unknown>) => {
    try { await api(`/api/users/${id}`, { method: "PATCH", body: { displayName: f.displayName, email: f.email, roleId: f.roleId, status: f.status, employeeId: f.employeeId || null, branchIds: f.branchIds, allBranches: f.allBranches, ...body } }); toast.success(t("common.saved")); det.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const resetPw = async () => {
    if (!pw) return;
    try { await api(`/api/users/${id}/reset-password`, { body: { password: pw } }); toast.success(t("users.password_reset_done")); setPw(null); } catch (e) { toast.error(errorText(e)); }
  };
  const rolePerms = new Set(roles.data?.roles.find((r) => r.id === f.roleId)?.permissions ?? []);
  const editable = can("users.manage");
  return (
    <Drawer open onClose={onClose} width="xl" title={isNew ? t("users.new") : f.displayName}
      footer={tab === "account" ? editable && <Button onClick={save}>{t("common.save")}</Button> : can("roles.manage") && !self && <Button onClick={savePerms}>{t("users.save_overrides")}</Button>}>
      {!isNew && <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ key: "account", label: t("users.account") }, { key: "permissions", label: t("users.permissions") }]} /></div>}
      {tab === "account" && (
        <div className="space-y-5">
          {self && <Alert tone="blue">{t("users.self_note")}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("auth.username")} required><Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })} disabled={!isNew} dir="ltr" /></Field>
            <Field label={t("col.name")} required><Input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
            <Field label={t("col.email")}><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" /></Field>
            {isNew && <Field label={t("users.temp_password")} required hint={t("users.temp_password_hint")}><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>}
            <Field label={t("col.role")} required><Select value={f.roleId} onChange={(e) => setF({ ...f, roleId: e.target.value })} disabled={self}><option value="">{t("common.select")}</option>{roles.data?.roles.filter((r) => r.key !== "owner" || user.roleKey === "owner").map((r) => <option key={r.id} value={r.id}>{name(r)}</option>)}</Select></Field>
            <Field label={t("col.employee")}><Select value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}><option value="">—</option>{lookups.data?.employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}</Select></Field>
            {!isNew && <Field label={t("col.status")}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} disabled={self}>{["ACTIVE", "INACTIVE"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Select></Field>}
          </div>
          {(lookups.data?.branches.length ?? 0) > 1 && (
            <Field label={t("users.branches")}>
              <div className="flex flex-wrap gap-4"><Checkbox label={t("users.all_branches")} checked={f.allBranches} disabled={self} onChange={(e) => setF({ ...f, allBranches: e.target.checked })} />{lookups.data?.branches.map((b) => <Checkbox key={b.id} label={name(b)} checked={f.branchIds.includes(b.id)} onChange={(e) => setF({ ...f, branchIds: e.target.checked ? [...f.branchIds, b.id] : f.branchIds.filter((x) => x !== b.id) })} />)}</div>
            </Field>
          )}
          {!isNew && editable && !self && (
            <div className="flex flex-wrap gap-2 border-t border-ink-100 pt-4">
              <Button size="sm" variant="secondary" icon={<KeyRound className="h-4 w-4" />} onClick={() => setPw("")}>{t("users.reset_password")}</Button>
              {det.data?.lockedUntil && <Button size="sm" variant="secondary" onClick={() => action({ unlock: true })}>{t("users.unlock")}</Button>}
              <Button size="sm" variant="secondary" onClick={() => action({ revokeSessions: true })}>{t("users.revoke_sessions")}</Button>
            </div>
          )}
          {det.data && det.data.sessions.length > 0 && (
            <div><p className="mb-1 text-xs font-semibold text-ink-500">{t("users.active_sessions")}</p><ul className="space-y-1 text-xs text-ink-600">{det.data.sessions.map((s) => <li key={s.id}>{dateTime(s.lastSeenAt)} · <span dir="ltr">{s.ip ?? "—"}</span> · {s.userAgent?.slice(0, 60)}</li>)}</ul></div>
          )}
        </div>
      )}
      {tab === "permissions" && (
        <div className="space-y-4">
          <Alert tone="blue">{t("users.override_note")}</Alert>
          {self && <Alert tone="amber">{t("errors.cannot_modify_self")}</Alert>}
          <div className="space-y-3">
            {Object.entries(PERMISSION_CATALOG).map(([mod, actions]) => (
              <div key={mod} className="rounded-lg border border-ink-200 p-3">
                <p className="mb-2 text-sm font-medium">{t(`permmod.${mod}`)}</p>
                <div className="flex flex-wrap gap-2">
                  {actions.map((a) => {
                    const k = `${mod}.${a}`;
                    const o = ov[k];
                    const eff = o === undefined ? rolePerms.has(k) : o;
                    return (
                      <button key={k} disabled={self || !can("roles.manage")} onClick={() => setOv({ ...ov, [k]: o === undefined ? !rolePerms.has(k) : undefined })}
                        className={`rounded-md border px-2 py-1 text-xs ${eff ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-ink-200 text-ink-500"} ${o !== undefined ? "ring-2 ring-amber-400" : ""}`}>
                        {t(`permact.${a}`)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {pw !== null && (
        <Dialog open onClose={() => setPw(null)} title={t("users.reset_password")} size="sm" footer={<Button disabled={pw.length < 8} onClick={resetPw}>{t("common.save")}</Button>}>
          <Field label={t("users.temp_password")} hint={t("users.temp_password_hint")}><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
        </Dialog>
      )}
    </Drawer>
  );
}
