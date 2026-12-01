"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, Input, Drawer, KV, Badge, DateRangeFilter, presetRange, Alert, type Column, type Range } from "@/components/ui";

type Row = { id: string; createdAt: string; action: string; entityType: string | null; entityId: string | null; description: string | null; ip: string | null; user: { displayName: string; username: string } | null };
type Det = Row & { before: unknown; after: unknown; metadata: unknown; approver: string | null; branchId: string | null };

export default function AuditPage() {
  const { t, dateTime } = useApp();
  const [range, setRange] = useState<Range>(presetRange("7d"));
  const list = useList<Row>("/api/audit", { filters: { from: range.from, to: range.to } });
  const lookups = useApi<{ users: { id: string; displayName: string }[] }>("/api/lookups");
  const [sel, setSel] = useState<string | null>(null);
  const entityTypes = (list.data?.entityTypes as string[]) ?? [];
  const cols: Column<Row>[] = [
    { key: "createdAt", header: t("col.date"), render: (r) => <span className="whitespace-nowrap">{dateTime(r.createdAt)}</span> },
    { key: "user", header: t("col.user"), render: (r) => r.user?.displayName ?? <span className="text-ink-400">{t("audit.system")}</span> },
    { key: "action", header: t("col.action"), render: (r) => <Badge tone={r.action.includes("FAIL") || r.action.includes("VOID") || r.action.includes("LOCK") ? "red" : r.action.includes("APPROVE") ? "green" : "gray"}>{t(`audit.${r.action}`)}</Badge> },
    { key: "entity", header: t("col.entity"), render: (r) => <span className="text-xs">{r.entityType ?? "—"}</span> },
    { key: "description", header: t("col.description"), render: (r) => <span className="text-xs">{r.description ?? ""}</span> },
    { key: "ip", header: t("col.ip"), render: (r) => <span className="font-mono text-xs" dir="ltr">{r.ip ?? ""}</span> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.audit")} subtitle={t("audit.subtitle")} actions={<ExportMenu url={list.exportUrl} perm="audit.export" />} />
      <Alert tone="blue">{t("audit.immutable_note")}</Alert>
      <Card className="mt-4">
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-56" />
          <DateRangeFilter value={range} onChange={(r) => { setRange(r); list.setFilters({ from: r.from, to: r.to }); }} />
          <Select value={list.filters.userId ?? ""} onChange={(e) => list.setFilter("userId", e.target.value)} className="w-auto" aria-label={t("col.user")}><option value="">{t("common.all_users")}</option>{lookups.data?.users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}</Select>
          <Select value={list.filters.entityType ?? ""} onChange={(e) => list.setFilter("entityType", e.target.value)} className="w-auto" aria-label={t("col.entity")}><option value="">{t("audit.all_entities")}</option>{entityTypes.map((e) => <option key={e} value={e}>{e}</option>)}</Select>
          <Input value={list.filters.action ?? ""} onChange={(e) => list.setFilter("action", e.target.value)} placeholder={t("audit.action_filter")} aria-label={t("col.action")} className="h-10 w-44" dir="ltr" />
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} dense onRowClick={(r) => setSel(r.id)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {sel && <AuditDetail id={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

function AuditDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, dateTime } = useApp();
  const { data: a } = useApi<Det>(`/api/audit/${id}`);
  const pre = (v: unknown) => (v ? <pre className="max-h-72 overflow-auto rounded-lg bg-ink-50 p-3 text-xs" dir="ltr">{JSON.stringify(v, null, 2)}</pre> : <span className="text-ink-400">—</span>);
  return (
    <Drawer open onClose={onClose} width="lg" title={a ? t(`audit.${a.action}`) : t("common.loading")}>
      {a && (
        <div className="space-y-5">
          <KV items={[[t("col.date"), dateTime(a.createdAt)], [t("col.user"), a.user ? `${a.user.displayName} (@${a.user.username})` : t("audit.system")], [t("col.action"), <span key="a" className="font-mono text-xs">{a.action}</span>], [t("col.entity"), `${a.entityType ?? "—"} ${a.entityId ?? ""}`], [t("col.approved_by"), a.approver], [t("col.ip"), a.ip], [t("col.description"), a.description]]} />
          <div><p className="mb-1 text-xs font-semibold text-ink-500">{t("audit.before")}</p>{pre(a.before)}</div>
          <div><p className="mb-1 text-xs font-semibold text-ink-500">{t("audit.after")}</p>{pre(a.after)}</div>
          {a.metadata ? <div><p className="mb-1 text-xs font-semibold text-ink-500">{t("audit.metadata")}</p>{pre(a.metadata)}</div> : null}
        </div>
      )}
    </Drawer>
  );
}
