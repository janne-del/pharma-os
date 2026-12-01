"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, StatusBadge, type Column } from "@/components/ui";
import { EmployeeForm } from "@/components/forms/employee-form";

type Row = { id: string; code: string; fullName: string; jobTitle: string; phone: string | null; status: string; hireDate: string; baseSalary: string | null; salaryPeriod: string | null; defaultShift: { name: string; nameAr: string | null; startTime: string; endTime: string } | null; user: { username: string; role: { name: string; nameAr: string } } | null };

export default function EmployeesPage() {
  const { t, money, date, name, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/employees");
  const [open, setOpen] = useState(false);
  const cols: Column<Row>[] = [
    { key: "code", header: t("col.code"), sortable: true, render: (r) => <span className="font-mono text-xs">{r.code}</span> },
    { key: "fullName", header: t("col.name"), sortable: true, render: (r) => <div><p className="font-medium">{r.fullName}</p>{r.user && <p className="text-xs text-ink-500">@{r.user.username} · {name(r.user.role)}</p>}</div> },
    { key: "jobTitle", header: t("col.job_title"), render: (r) => r.jobTitle },
    { key: "phone", header: t("col.phone"), render: (r) => <span dir="ltr">{r.phone ?? "—"}</span> },
    { key: "shift", header: t("employees.default_shift"), render: (r) => (r.defaultShift ? `${name(r.defaultShift)} (${r.defaultShift.startTime}–${r.defaultShift.endTime})` : "—") },
    { key: "hireDate", header: t("col.hire_date"), sortable: true, render: (r) => date(r.hireDate, true) },
    { key: "salary", header: t("col.base_salary"), align: "end", hidden: !can("employees.salary_view"), render: (r) => (r.baseSalary !== null ? `${money(r.baseSalary)} / ${t(`period.${r.salaryPeriod}`)}` : "—") },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.employees")} subtitle={t("employees.subtitle")} actions={<>
        <ExportMenu url={list.exportUrl} perm="employees.export" />
        {can("employees.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("employees.new")}</Button>}
      </>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-72" />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["ACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/employees/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {open && <EmployeeForm onClose={() => setOpen(false)} onSaved={(e) => router.push(`/employees/${e.id}`)} />}
    </div>
  );
}
