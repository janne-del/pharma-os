"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, DataTable, Dialog, Field, Input, StatusBadge, Alert, useToast } from "@/components/ui";

export function BranchesTab() {
  const { t, can, errorText } = useApp();
  const toast = useToast();
  const { data, loading, reload } = useApi<{ id: string; code: string; name: string; nameAr: string | null; address: string | null; isActive: boolean }[]>("/api/branches");
  const [f, setF] = useState<{ code: string; name: string; nameAr: string; address: string } | null>(null);
  const save = async () => {
    try { await api("/api/branches", { body: f }); setF(null); reload(); toast.success(t("common.saved")); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Card>
      <CardHeader title={t("settings.tab_branches")} actions={can("settings.manage") && <Button size="sm" onClick={() => setF({ code: "", name: "", nameAr: "", address: "" })}>{t("common.add")}</Button>} />
      <div className="p-4"><Alert tone="blue">{t("branches.note")}</Alert></div>
      <DataTable loading={loading} rows={data} columns={[{ key: "c", header: t("col.code"), render: (r) => r.code }, { key: "n", header: t("col.name"), render: (r) => r.name }, { key: "a", header: t("col.name_ar"), render: (r) => r.nameAr ?? "—" }, { key: "ad", header: t("col.address"), render: (r) => r.address ?? "—" }, { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.isActive ? "ACTIVE" : "INACTIVE"} /> }]} />
      {f && (
        <Dialog open onClose={() => setF(null)} title={t("common.add")} footer={<Button disabled={!f.code || !f.name} onClick={save}>{t("common.save")}</Button>}>
          <div className="space-y-4">{(["code", "name", "nameAr", "address"] as const).map((k) => <Field key={k} label={t(`col.${k === "nameAr" ? "name_ar" : k}`)}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}</div>
        </Dialog>
      )}
    </Card>
  );
}
