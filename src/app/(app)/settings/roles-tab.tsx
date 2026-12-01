"use client";
import { useState } from "react";
import clsx from "clsx";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, Field, Input, Alert, Badge, useToast, useConfirm, Dialog } from "@/components/ui";

type Role = { id: string; key: string; name: string; nameAr: string; description: string | null; isSystem: boolean; maxDiscountPercent: string; permissions: string[]; _count: { users: number } };

/** Permission matrix: modules × actions per role. Server prevents self-escalation and owner-role edits. */
export function RolesTab() {
  const { t, name, can, user, errorText } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, reload } = useApi<{ roles: Role[]; catalog: Record<string, string[]> }>("/api/roles");
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Role | null>(null);
  const [create, setCreate] = useState(false);
  const [nr, setNr] = useState({ key: "", name: "", nameAr: "" });
  if (!data) return null;
  const role = draft ?? data.roles.find((r) => r.id === (selId ?? data.roles[0]?.id)) ?? null;
  const locked = !role || role.key === "owner" || role.id === user.roleId || !can("roles.manage");
  const toggle = (k: string) => {
    if (!role || locked) return;
    const has = role.permissions.includes(k);
    setDraft({ ...role, permissions: has ? role.permissions.filter((x) => x !== k) : [...role.permissions, k] });
  };
  const toggleModule = (mod: string, actions: string[]) => {
    if (!role || locked) return;
    const keys = actions.map((a) => `${mod}.${a}`);
    const all = keys.every((k) => role.permissions.includes(k));
    setDraft({ ...role, permissions: all ? role.permissions.filter((p) => !keys.includes(p)) : [...new Set([...role.permissions, ...keys])] });
  };
  const save = async () => {
    if (!role) return;
    try { await api(`/api/roles/${role.id}`, { method: "PUT", body: { name: role.name, nameAr: role.nameAr, description: role.description, maxDiscountPercent: Number(role.maxDiscountPercent), permissions: role.permissions } }); toast.success(t("common.saved")); setDraft(null); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const del = async () => {
    if (!role || !(await confirm({ title: t("roles.delete"), danger: true }))) return;
    try { await api(`/api/roles/${role.id}`, { method: "DELETE" }); setSelId(null); setDraft(null); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const add = async () => {
    try { const r = await api<{ id: string }>("/api/roles", { body: { ...nr, maxDiscountPercent: 0, permissions: [] } }); setCreate(false); setSelId(r.id); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const allActions = [...new Set(Object.values(data.catalog).flat())];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {data.roles.map((r) => <button key={r.id} onClick={() => { setSelId(r.id); setDraft(null); }} className={clsx("rounded-lg border px-3 py-1.5 text-sm", role?.id === r.id ? "border-brand-600 bg-brand-50 text-brand-800" : "border-ink-200 bg-white hover:bg-ink-50")}>{name(r)} <span className="text-xs text-ink-400">({r._count.users})</span></button>)}
        {can("roles.manage") && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreate(true)}>{t("roles.new")}</Button>}
      </div>
      {role && (
        <Card>
          <CardHeader title={name(role)} subtitle={role.key} actions={!locked && <>{!role.isSystem && <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={del}>{t("common.delete")}</Button>}<Button size="sm" disabled={!draft} onClick={save}>{t("common.save")}</Button></>} />
          <CardBody className="space-y-4">
            {role.key === "owner" && <Alert tone="blue">{t("roles.owner_locked")}</Alert>}
            {role.id === user.roleId && role.key !== "owner" && <Alert tone="amber">{t("errors.cannot_modify_self")}</Alert>}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("col.name")}><Input value={role.name} disabled={locked} onChange={(e) => setDraft({ ...role, name: e.target.value })} /></Field>
              <Field label={t("col.name_ar")}><Input value={role.nameAr} disabled={locked} onChange={(e) => setDraft({ ...role, nameAr: e.target.value })} /></Field>
              <Field label={t("roles.max_discount")}><Input type="number" min={0} max={100} value={String(role.maxDiscountPercent)} disabled={locked} onChange={(e) => setDraft({ ...role, maxDiscountPercent: e.target.value })} /></Field>
            </div>
            <div className="overflow-x-auto rounded-lg border border-ink-200">
              <table className="min-w-full text-xs">
                <thead><tr className="bg-ink-50"><th className="sticky start-0 bg-ink-50 px-3 py-2 text-start">{t("roles.module")}</th>{allActions.map((a) => <th key={a} className="px-2 py-2 font-medium text-ink-500">{t(`permact.${a}`)}</th>)}</tr></thead>
                <tbody className="divide-y divide-ink-100">
                  {Object.entries(data.catalog).map(([mod, actions]) => (
                    <tr key={mod}>
                      <td className="sticky start-0 bg-white px-3 py-1.5"><button className="font-medium hover:text-brand-700 disabled:hover:text-inherit" disabled={locked} onClick={() => toggleModule(mod, actions)}>{t(`permmod.${mod}`)}</button></td>
                      {allActions.map((a) => {
                        const k = `${mod}.${a}`;
                        if (!actions.includes(a)) return <td key={a} className="text-center text-ink-200">·</td>;
                        return <td key={a} className="text-center"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={role.permissions.includes(k)} disabled={locked} onChange={() => toggle(k)} aria-label={`${mod} ${a}`} /></td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-500">{t("roles.matrix_note")} <Badge tone="gray">{role.permissions.length}</Badge></p>
          </CardBody>
        </Card>
      )}
      {create && (
        <Dialog open onClose={() => setCreate(false)} title={t("roles.new")} size="sm" footer={<Button disabled={!/^[a-z0-9_]{2,40}$/.test(nr.key) || !nr.name || !nr.nameAr} onClick={add}>{t("common.add")}</Button>}>
          <div className="space-y-4">
            <Field label={t("roles.key")} hint="a-z, 0-9, _"><Input value={nr.key} onChange={(e) => setNr({ ...nr, key: e.target.value })} dir="ltr" /></Field>
            <Field label={t("col.name")}><Input value={nr.name} onChange={(e) => setNr({ ...nr, name: e.target.value })} /></Field>
            <Field label={t("col.name_ar")}><Input value={nr.nameAr} onChange={(e) => setNr({ ...nr, nameAr: e.target.value })} /></Field>
          </div>
        </Dialog>
      )}
    </div>
  );
}
